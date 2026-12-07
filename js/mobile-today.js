/* File: js/mobile-today.js
   Brief description: Phone-first Today dashboard, field sync-health authority,
   PWA install helper, and presentation-only desktop Jobs workbench controls.
*/

'use strict';

(function () {
  const CREW_LIVE_TTL_MS = 5 * 60 * 1000;
  const CREW_CACHE_STALE_MS = 4 * 60 * 60 * 1000;
  const MOBILE_RELIABILITY_RELEASE_HISTORY = Object.freeze([
    Object.freeze({ build:361, business_read_ceiling:13, payload_budget_bytes:180000, live_ttl_ms:300000, cache_stale_ms:14400000, replay_batch_max:12, admin_read_coalesce_ms:3000 }),
    Object.freeze({ build:374, business_read_ceiling:13, payload_budget_bytes:180000, live_ttl_ms:300000, cache_stale_ms:14400000, replay_batch_max:12, admin_read_coalesce_ms:3000 })
  ]);
  const MOBILE_RELIABILITY_BASELINE = MOBILE_RELIABILITY_RELEASE_HISTORY[0];
  const MOBILE_RELIABILITY_CURRENT = MOBILE_RELIABILITY_RELEASE_HISTORY[MOBILE_RELIABILITY_RELEASE_HISTORY.length - 1];
  const CREW_PREP_STEPS = Object.freeze([
    Object.freeze({ id:'task', label:'Review task and scheduled visit' }),
    Object.freeze({ id:'access', label:'Review access, parking and property instructions' }),
    Object.freeze({ id:'hazards', label:'Review site hazards and follow required safety procedures' }),
    Object.freeze({ id:'equipment', label:'Review equipment condition and any lockout warnings' })
  ]);

  const state = {
    bound: false,
    deferredInstallPrompt: null,
    lastRenderKey: '',
    jobsObserver: null,
    crewContext: null,
    crewLoading: false,
    crewError: '',
    crewLoadedAt: 0,
    crewTab: 'route',
    crewSearch: '',
    crewSiteCautionsOnly: false,
    crewPrepByAssignment: Object.create(null),
    crewDetailsOpen: Object.create(null),
    crewCloseoutOpen: Object.create(null),
    crewAuthEpoch: 0,
    crewPendingAction: '',
    crewActionStatus: '',
    crewIntentKeys: Object.create(null),
    crewAcknowledgement: null,
    crewPhotoDrafts: Object.create(null),
    crewPhotoReview: Object.create(null),
    crewReworkHistory: Object.create(null)
  };

  function authState() {
    return window.YWI_AUTH?.getState?.() || {};
  }

  function security() {
    return window.YWISecurity || null;
  }

  function router() {
    return window.YWIRouter || null;
  }

  function outbox() {
    return window.YWIOutbox || null;
  }

  function normalizeRole(role) {
    return security()?.normalizeRole?.(role) || String(role || 'employee').trim().toLowerCase() || 'employee';
  }

  function roleLabel(role) {
    return security()?.getRoleLabel?.(role) || 'Employee';
  }

  function canView(section) {
    const role = currentRole();
    return security()?.canViewSection ? security().canViewSection(section, role) : true;
  }

  function currentRole() {
    const stateRole = authState().role || authState().profile?.role || 'employee';
    return normalizeRole(stateRole);
  }

  function countOutboxItems() {
    try { return outbox()?.getItems?.()?.length || 0; } catch { return 0; }
  }

  function actionSummary() {
    try {
      if (typeof outbox()?.getActionSummary === 'function') return outbox().getActionSummary() || {};
      const items = outbox()?.getActionItems?.() || [];
      return {
        total: items.length,
        conflicts: items.filter((item) => item?.status === 'conflict').length,
        pending: items.filter((item) => item?.status !== 'conflict').length,
        items
      };
    } catch {
      return { total: 0, conflicts: 0, pending: 0, items: [] };
    }
  }

  function countActionItems() {
    return Number(actionSummary().total || 0);
  }

  function countConflictItems() {
    return Number(actionSummary().conflicts || 0);
  }

  function mobileReliabilityEvidence(payload = state.crewContext, snapshot = syncSnapshot()) {
    const readBudget = payload?.meta?.read_budget || {};
    const baseline = MOBILE_RELIABILITY_BASELINE;
    const current = MOBILE_RELIABILITY_CURRENT;
    const readCeiling = Number(readBudget.business_read_budget_max ?? current.business_read_ceiling);
    const payloadBudgetBytes = Number(readBudget.payload_budget_bytes ?? current.payload_budget_bytes);
    const payloadBytes = Math.max(0, Number(readBudget.payload_bytes_estimate || 0));
    const actions = Math.max(0, Number(snapshot?.actions || 0));
    const conflicts = Math.max(0, Number(snapshot?.conflicts || 0));
    const conflictRatePercent = actions ? Math.round((conflicts / actions) * 1000) / 10 : 0;
    const payloadRatio = payloadBudgetBytes > 0 ? payloadBytes / payloadBudgetBytes : null;
    const payloadBand = payloadBytes <= 0 ? 'not_sampled'
      : payloadRatio <= 0.6 ? 'healthy'
      : payloadRatio <= 0.8 ? 'watch'
      : payloadRatio <= 1 ? 'near_ceiling'
      : 'over_budget';
    const regressions = [];
    if (readCeiling > baseline.business_read_ceiling) regressions.push('business read ceiling increased');
    if (payloadBudgetBytes > baseline.payload_budget_bytes) regressions.push('payload budget ceiling increased');
    if (payloadBytes > baseline.payload_budget_bytes) regressions.push('observed payload exceeded the retained release budget');
    if (current.live_ttl_ms < baseline.live_ttl_ms) regressions.push('automatic live refresh became more frequent');
    if (current.cache_stale_ms > baseline.cache_stale_ms) regressions.push('signed-in session cache stale window increased');
    if (current.replay_batch_max > baseline.replay_batch_max) regressions.push('offline replay batch ceiling increased');
    if (current.admin_read_coalesce_ms < baseline.admin_read_coalesce_ms) regressions.push('admin read coalescing window decreased');
    return {
      state: regressions.length ? 'regression_hold' : 'within_guardrails',
      baseline_build: baseline.build,
      current_build: current.build,
      business_read_ceiling: readCeiling,
      payload_budget_bytes: payloadBudgetBytes,
      payload_bytes_estimate: payloadBytes,
      payload_band: payloadBand,
      live_ttl_ms: current.live_ttl_ms,
      cache_stale_ms: current.cache_stale_ms,
      replay_batch_max: current.replay_batch_max,
      admin_read_coalesce_ms: current.admin_read_coalesce_ms,
      queued_action_count: actions,
      conflict_count: conflicts,
      conflict_rate_percent: conflictRatePercent,
      refresh_contract: 'auth/route/visibility/reconnect or explicit Refresh after the five-minute live TTL; the 30-second local render loop never performs a server read',
      privacy_contract: 'aggregate counts and release contracts only; no customer data, notes, queued payload bodies or device identifiers are retained by this evidence view',
      regressions
    };
  }

  function mobileReliabilityEvidenceMarkup(payload = state.crewContext, snapshot = syncSnapshot()) {
    const r = mobileReliabilityEvidence(payload, snapshot);
    const stateLabel = r.state === 'regression_hold' ? 'REGRESSION / RELEASE HOLD' : 'Within retained guardrails';
    const regressionCopy = r.regressions.length
      ? '<p><strong>Release hold:</strong> ' + crewEscape(r.regressions.join('; ')) + '. Fix the regression; do not raise the retained budgets to clear this signal.</p>'
      : '<p><strong>Outcome:</strong> the current release stays at or inside the retained mobile/offline guardrails.</p>';
    return '<details class="mobile-reliability-v374"' + (r.state === 'regression_hold' ? ' open' : '') + '>' +
      '<summary><strong>Reliability evidence · ' + crewEscape('item ' + r.baseline_build + ' → ' + r.current_build + ' · ' + stateLabel) + '</strong></summary>' +
      '<div style="display:grid;gap:4px;margin-top:8px;">' +
        '<span>' + crewEscape('Read ceiling: ' + MOBILE_RELIABILITY_BASELINE.business_read_ceiling + ' → ' + r.business_read_ceiling + ' business reads') + '</span>' +
        '<span>' + crewEscape('Payload: ' + (r.payload_bytes_estimate ? Math.max(1, Math.round(r.payload_bytes_estimate / 1024)) + ' KB' : 'not sampled') + ' · band ' + r.payload_band.replaceAll('_',' ') + ' · retained ceiling ' + Math.round(r.payload_budget_bytes / 1024) + ' KB') + '</span>' +
        '<span>' + crewEscape('Refresh: ≥' + Math.round(r.live_ttl_ms / 60000) + ' min live TTL · local 30-second renders do not reread') + '</span>' +
        '<span>' + crewEscape('Offline replay: ≤' + r.replay_batch_max + ' actions/batch · local conflict rate ' + r.conflict_rate_percent.toFixed(1) + '% (' + r.conflict_count + '/' + r.queued_action_count + ')') + '</span>' +
        '<span>' + crewEscape('Cache/coalescing: signed-in session snapshot ≤' + Math.round(r.cache_stale_ms / 3600000) + ' h · Admin duplicate reads coalesce ≥' + (r.admin_read_coalesce_ms / 1000).toFixed(0) + ' s') + '</span>' +
        regressionCopy +
        '<p class="muted">' + crewEscape(r.privacy_contract) + '</p>' +
      '</div></details>';
  }


  function deviceSafeReliabilityMarkup() {
    const evidence = outbox()?.getDeviceSafeReliabilityCohorts?.();
    if(!evidence) return '<details class="mobile-reliability-v388"><summary>Offline conflict closure · local evidence unavailable</summary><p class="muted">This device has no compatible recovery evidence provider.</p></details>';
    const s=evidence.summary||{};
    if(evidence.state==='permission_hidden')return '<details class="mobile-reliability-v388"><summary>Offline conflict closure · sign-in required</summary><p class="muted">'+crewEscape(evidence.reason||'Permission withheld')+'</p></details>';
    const age=evidence.queue_age;
    const ageCopy=age ? '<p class="field-sync-note" data-offline388-age>'+
      crewEscape('Conflicts awaiting deliberate review: '+age.current_conflicts+' · ≤1 day '+age.within_day+' · 1–7 days '+age.days_1_to_7+' · >7 days '+age.over_7_days+' · undated '+age.unknown_age+'. Pending local actions '+age.pending_actions+'.')+'</p>' : '';
    const windows=(evidence.cohorts||[]).map(w=>'<div class="owner350-row" data-offline388-cohort="'+crewEscape(w.window_key)+'"><strong>'+crewEscape(w.label)+'</strong><small>'+
      crewEscape(w.decision_events+' recovery choices · '+w.local_removal_choices+' local removal choices · '+w.replay_preparation_choices+' prepared for replay')+'</small><small>'+
      crewEscape(w.sufficient_sample?'Local removal-choice share '+w.local_removal_share_percent+'% · '+w.decision_events_per_7_days+' choices per seven days':'Rate withheld — fewer than five decisions or incomplete history')+'</small></div>').join('');
    return '<details class="mobile-reliability-v388"'+(age?.current_conflicts?' open':'')+'><summary><strong>Build 388 · Offline conflict closure &amp; device-safe reliability</strong></summary>'+
      '<p class="field-sync-note">'+crewEscape('This browser, current signed-in profile only · '+(s.local_recovery_decisions||0)+' retained recovery choices. No device-fleet comparison is available.')+'</p>'+
      ageCopy+'<p class="field-sync-note">'+crewEscape(evidence.reason||'')+'</p>'+
      (age?.current_conflicts?'<p><a href="#offlineConflictRecovery348">Review the conflict cards below before selecting an action</a></p>':'')+
      '<div class="owner350-list">'+windows+'</div>'+
      '<details><summary>Evidence and authority boundaries</summary><p class="muted">'+
      [evidence.comparison_basis,evidence.closure_boundary,evidence.authority_boundary].map(x=>crewEscape(x||'')).join('</p><p class="muted">')+'</p></details></details>';
  }

  function countDraftForms() {
    try { return window.YWIMobileFormAssist?.countDrafts?.() || 0; } catch { return 0; }
  }

  function firstDraftRoute() {
    try { return window.YWIMobileFormAssist?.draftSummaries?.()?.[0]?.route || '#today'; } catch { return '#today'; }
  }

  function isStandalonePwa() {
    return window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true;
  }

  function syncSnapshot() {
    const summary = actionSummary();
    return {
      online: navigator.onLine !== false,
      forms: countOutboxItems(),
      drafts: countDraftForms(),
      actions: Number(summary.total || 0),
      conflicts: Number(summary.conflicts || 0),
      pendingActions: Number(summary.pending || 0)
    };
  }

  function syncState(snapshot = syncSnapshot()) {
    if (!snapshot.online) return 'offline';
    if (snapshot.conflicts > 0) return 'conflict';
    if (snapshot.forms > 0 || snapshot.drafts > 0 || snapshot.actions > 0) return 'pending';
    return 'current';
  }

  function syncLabel(snapshot = syncSnapshot()) {
    const value = syncState(snapshot);
    if (value === 'offline') return 'Offline — local work retained';
    if (value === 'conflict') return 'Review required — sync conflict';
    if (value === 'pending') return 'Pending local work';
    return 'Current with server';
  }

  function statusText() {
    const snapshot = syncSnapshot();
    const chunks = [];
    chunks.push(snapshot.online ? 'Online' : 'Offline mode');
    chunks.push(`${snapshot.forms} form submission${snapshot.forms === 1 ? '' : 's'} queued`);
    chunks.push(`${snapshot.drafts} saved form draft${snapshot.drafts === 1 ? '' : 's'}`);
    chunks.push(`${snapshot.actions} admin/action item${snapshot.actions === 1 ? '' : 's'} queued`);
    if (snapshot.conflicts) chunks.push(`${snapshot.conflicts} conflict${snapshot.conflicts === 1 ? '' : 's'} need review`);
    return chunks.join(' • ');
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
  }

  function prettyPayload(value) {
    try { return JSON.stringify(value ?? {}, null, 2); } catch { return String(value ?? ''); }
  }

  function recoveryItems() {
    try { return outbox()?.getRecoveryItems?.() || []; } catch { return []; }
  }

  function renderConflictRecovery(host) {
    host?.querySelector?.('#offlineConflictRecovery348')?.remove?.();
    const items = recoveryItems();
    if (!host || !items.length) return;

    const section = document.createElement('div');
    section.id = 'offlineConflictRecovery348';
    section.className = 'offline-conflict-recovery';
    section.setAttribute('aria-label', 'Offline and conflict recovery');
    section.innerHTML = `
      <div class="offline-recovery-head">
        <div><strong>Build 348 — Offline &amp; Conflict Recovery</strong><p>Compare what is still on this device with the server snapshot when the record contract supplied one. Nothing is overwritten automatically.</p></div>
        <span class="field-sync-state">${items.length} review</span>
      </div>
      <div class="offline-recovery-list">
        ${items.map((item) => {
          const comparison = outbox()?.getRecoveryComparison?.(item) || { local_payload:item?.payload || {}, server_payload:item?.server_payload || null, server_snapshot_available:Boolean(item?.server_payload), merge_available:Boolean(item?.server_payload) };
          const local = escapeHtml(prettyPayload(comparison.local_payload));
          const server = comparison.server_snapshot_available ? escapeHtml(prettyPayload(comparison.server_payload)) : 'Not supplied by this record contract.';
          return `<article class="offline-recovery-card" data-recovery-id="${escapeHtml(item.id)}">
            <div class="offline-recovery-card-head"><strong>${escapeHtml(comparison.label || item.label || item.action_type || 'Queued action')}</strong><small>${escapeHtml(item.scope || 'general')} · ${escapeHtml(item.action_type || 'unknown')}</small></div>
            ${comparison.error ? `<p class="offline-recovery-error">${escapeHtml(comparison.error)}</p>` : ''}
            <div class="offline-recovery-compare">
              <div><span>Mine — retained locally</span><pre>${local}</pre></div>
              <div><span>Server — authoritative snapshot</span><pre>${server}</pre></div>
            </div>
            <p class="field-sync-note">Keep Mine, Merge and Retry return the local item to its normal replay path; server conflict checks still apply. Keep Server or Discard removes the queued local mutation only after this explicit choice.</p>
            <div class="offline-recovery-actions">
              <button type="button" class="secondary" data-recovery-action="keep_mine">Keep Mine</button>
              <button type="button" class="secondary" data-recovery-action="keep_server">Keep Server</button>
              <button type="button" class="secondary" data-recovery-action="merge" ${comparison.merge_available ? '' : 'disabled title="No server snapshot is available for a deliberate merge."'}>Merge</button>
              <button type="button" class="secondary" data-recovery-action="retry">Retry</button>
              <button type="button" class="secondary" data-recovery-action="discard">Discard</button>
            </div>
          </article>`;
        }).join('')}
      </div>`;

    section.addEventListener('click', (event) => {
      const button = event.target?.closest?.('[data-recovery-action]');
      if (!button) return;
      const card = button.closest('[data-recovery-id]');
      const id = card?.dataset?.recoveryId || '';
      const action = button.dataset.recoveryAction || '';
      if (!id || !action) return;
      try {
        if ((action === 'keep_server' || action === 'discard') && !window.confirm(`Confirm ${action === 'keep_server' ? 'Keep Server' : 'Discard'}? The queued local mutation will be removed from the active outbox.`)) return;
        if (action === 'merge') {
          const comparison = outbox()?.getRecoveryComparison?.(id);
          const draft = window.prompt('Edit the merged JSON deliberately. Automatic merge is disabled.', prettyPayload(comparison?.local_payload || {}));
          if (draft === null) return;
          let merged;
          try { merged = JSON.parse(draft); } catch { throw new Error('Merged value must be valid JSON.'); }
          outbox()?.applyRecoveryAction?.(id, 'merge', { merged_payload: merged, note:'Manual merge prepared from Build 348 recovery.' });
        } else {
          outbox()?.applyRecoveryAction?.(id, action, { note:`Build 348 explicit ${action} decision.` });
        }
        render();
      } catch (error) {
        window.alert(error?.message || 'Conflict recovery action failed.');
      }
    });

    host.appendChild(section);
  }

  function ensureReliabilityStyles() {
    if (document.getElementById('fieldUxReliabilityStyles')) return;
    const style = document.createElement('style');
    style.id = 'fieldUxReliabilityStyles';
    style.textContent = `
      .field-sync-health{margin:0 0 14px;padding:14px;border:1px solid rgba(148,163,184,.22);border-radius:14px;background:rgba(15,23,42,.72)}
      .field-sync-health-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
      .field-sync-health-head strong{font-size:1rem}.field-sync-state{display:inline-flex;align-items:center;min-height:32px;padding:5px 10px;border-radius:999px;border:1px solid rgba(148,163,184,.28);font-size:.82rem;font-weight:700}
      .field-sync-health[data-sync-state="current"] .field-sync-state{border-color:rgba(52,211,153,.35);color:#d7ffe9}.field-sync-health[data-sync-state="pending"] .field-sync-state{border-color:rgba(251,191,36,.38);color:#fff3c4}.field-sync-health[data-sync-state="conflict"] .field-sync-state,.field-sync-health[data-sync-state="offline"] .field-sync-state{border-color:rgba(248,113,113,.4);color:#ffd4d4}
      .field-sync-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:10px}.field-sync-metric{min-width:0;padding:9px 10px;border-radius:11px;background:rgba(148,163,184,.07)}.field-sync-metric span{display:block;font-size:.75rem;color:var(--text-faint,#94a3b8)}.field-sync-metric strong{display:block;margin-top:2px;font-size:1.05rem}
      .field-sync-note{margin:10px 0 0;color:var(--text-soft,#cbd5e1);line-height:1.45}.field-sync-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
      .offline-conflict-recovery{margin-top:14px;padding-top:14px;border-top:1px solid rgba(148,163,184,.22)}.offline-recovery-head{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap}.offline-recovery-head p{margin:5px 0 0;color:var(--text-soft,#cbd5e1);line-height:1.45}.offline-recovery-list{display:grid;gap:10px;margin-top:10px}.offline-recovery-card{padding:12px;border:1px solid rgba(251,191,36,.28);border-radius:12px;background:rgba(15,23,42,.52)}.offline-recovery-card-head{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}.offline-recovery-card-head small{color:var(--text-faint,#94a3b8)}.offline-recovery-error{margin:8px 0;color:#ffd4d4}.offline-recovery-compare{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}.offline-recovery-compare>div{min-width:0}.offline-recovery-compare span{display:block;font-size:.78rem;font-weight:700;margin-bottom:4px}.offline-recovery-compare pre{margin:0;max-height:220px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;padding:9px;border-radius:9px;background:rgba(2,6,23,.55);font-size:.75rem}.offline-recovery-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}.offline-recovery-actions button{min-height:42px}
      .mobile-crew-v2{margin:0 0 16px;padding:14px;border:1px solid rgba(148,163,184,.22);border-radius:16px;background:rgba(15,23,42,.78)}
      .mobile-crew-v2-head{display:flex;gap:10px;justify-content:space-between;align-items:flex-start;flex-wrap:wrap}.mobile-crew-v2-head h2{margin:0;font-size:1.15rem}.mobile-crew-v2-head p{margin:4px 0 0;color:var(--text-soft,#cbd5e1)}
      .mobile-crew-v2-tabs,.mobile-crew-v2-actions{display:flex;gap:8px;flex-wrap:wrap}.mobile-crew-v2-tabs{margin:12px 0}.mobile-crew-v2-tabs button[aria-selected="true"]{outline:2px solid currentColor}
      .mobile-crew-v2-list{display:grid;gap:10px}.mobile-crew-v2-card{padding:12px;border:1px solid rgba(148,163,184,.2);border-radius:14px;background:rgba(148,163,184,.06)}
      .mobile-crew-v2-card-head{display:flex;gap:8px;justify-content:space-between;align-items:flex-start}.mobile-crew-v2-card h3{margin:0;font-size:1rem}.mobile-crew-v2-card p{margin:5px 0;line-height:1.4}
      .mobile-crew-v2-meta{display:flex;gap:6px;flex-wrap:wrap;margin:7px 0}.mobile-crew-v2-chip{display:inline-flex;padding:4px 8px;border-radius:999px;background:rgba(148,163,184,.1);font-size:.78rem}
      .mobile-crew-v2-notes{margin:8px 0;padding:9px;border-radius:10px;background:rgba(148,163,184,.07)}.mobile-crew-v2-notes strong{display:block;margin-bottom:3px}
      .mobile-crew-v2-actions button{min-height:42px}.mobile-crew-v2-empty{padding:12px;border-radius:12px;background:rgba(148,163,184,.06);color:var(--text-soft,#cbd5e1)}
      .mobile-crew-v2-finder{display:flex;align-items:end;gap:10px;flex-wrap:wrap;margin:12px 0}.mobile-crew-v2-finder label{flex:1 1 210px;min-width:0;display:grid;gap:5px;font-weight:650}.mobile-crew-v2-finder input{width:100%;max-width:100%;min-height:44px;padding:10px 12px;border-radius:10px;border:1px solid rgba(148,163,184,.45);background:var(--surface,#111827);color:var(--text,#f8fafc);font:inherit}.mobile-crew-v2-finder .mobile-crew-v2-cautions{min-height:44px;display:inline-flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid rgba(148,163,184,.4);border-radius:10px;font-weight:650}.mobile-crew-v2-cautions input{width:18px;height:18px;min-height:18px;accent-color:#d4af37}.mobile-crew-v2-count{margin:4px 0 10px;color:var(--text-soft,#cbd5e1)}
      .mobile-crew-v2-details{margin:12px 0;border:1px solid rgba(148,163,184,.28);border-radius:12px;overflow:hidden}.mobile-crew-v2-details summary{cursor:pointer;min-height:44px;padding:11px 12px;font-weight:700;background:rgba(148,163,184,.08)}.mobile-crew-v2-details summary:focus-visible{outline:3px solid #d4af37;outline-offset:-3px}.mobile-crew-v2-details[open] summary{border-bottom:1px solid rgba(148,163,184,.25)}.mobile-crew-v2-detail-body{padding:12px}.mobile-crew-v2-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:0 0 12px}.mobile-crew-v2-facts div{min-width:0;padding:8px;border-radius:9px;background:rgba(148,163,184,.07)}.mobile-crew-v2-facts dt{font-size:.78rem;color:var(--text-soft,#cbd5e1)}.mobile-crew-v2-facts dd{margin:2px 0 0;font-weight:650;overflow-wrap:anywhere}.mobile-crew-v2-prep{margin:0;padding:0;border:0;min-width:0}.mobile-crew-v2-prep legend{font-weight:750}.mobile-crew-v2-prep label{display:flex;align-items:flex-start;gap:10px;min-height:44px;padding:9px 0;line-height:1.35}.mobile-crew-v2-prep input{width:20px;height:20px;flex:none;accent-color:#d4af37}.mobile-crew-v2-prep-note{margin:8px 0 0;color:var(--text-soft,#cbd5e1);font-size:.85rem;line-height:1.5}@media(max-width:520px){.mobile-crew-v2-facts{grid-template-columns:1fr}}
      .mobile-crew-v2-closeout{margin:12px 0;border:1px solid rgba(212,175,55,.4);border-radius:12px;overflow:hidden}.mobile-crew-v2-closeout summary{cursor:pointer;min-height:44px;padding:11px 12px;font-weight:750;background:rgba(212,175,55,.09)}.mobile-crew-v2-closeout summary:focus-visible{outline:3px solid #d4af37;outline-offset:-3px}.mobile-crew-v2-closeout-list{display:grid;gap:10px;list-style:none;margin:0;padding:12px}.mobile-crew-v2-closeout-item{min-width:0;display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px;border:1px solid rgba(148,163,184,.22);border-radius:10px;background:rgba(148,163,184,.06)}.mobile-crew-v2-closeout-item>div{flex:1 1 180px;min-width:0}.mobile-crew-v2-closeout-item strong,.mobile-crew-v2-closeout-item small{display:block;line-height:1.4}.mobile-crew-v2-closeout-item small{margin-top:3px;color:var(--text-soft,#cbd5e1)}.mobile-crew-v2-closeout-item button{min-height:44px}.mobile-crew-v2-closeout-tag{font-size:.72rem;font-weight:750;text-transform:uppercase;letter-spacing:.04em}.mobile-crew-v2-closeout-item[data-closeout-kind="attention"] .mobile-crew-v2-closeout-tag{color:#ffd4d4}.mobile-crew-v2-closeout-item[data-closeout-kind="confirmed"] .mobile-crew-v2-closeout-tag{color:#d7ffe9}.mobile-crew-v2-closeout-note{margin:0;padding:0 12px 12px;color:var(--text-soft,#cbd5e1);font-size:.85rem;line-height:1.45}
      .mobile-crew-v2-rework{margin:12px 0;padding:12px;border:1px solid rgba(251,191,36,.64);border-radius:12px;background:rgba(251,191,36,.08);overflow-wrap:anywhere}.mobile-crew-v2-rework>strong{display:block;color:var(--text,#f8fafc);font-size:1rem}.mobile-crew-v2-rework>p{white-space:pre-wrap;overflow-wrap:anywhere}.mobile-crew-v2-rework>small{display:block;margin-top:10px;color:var(--text-soft,#cbd5e1);line-height:1.45}.mobile-crew-v2-rework .mobile-crew-v2-actions{margin-top:12px}.mobile-crew-v2-rework button{min-height:44px}
      .mobile-crew-v2-photo-editor{display:grid;gap:10px;min-width:0;margin-top:14px;padding:10px;border:1px solid var(--line,#64748b);border-radius:10px}.mobile-crew-v2-photo-editor label{display:grid;gap:4px;min-width:0;font-weight:600}.mobile-crew-v2-photo-editor textarea,.mobile-crew-v2-photo-editor input[type=file]{width:100%;min-width:0;box-sizing:border-box;font:inherit}.mobile-crew-v2-photo-editor>small{font-weight:400;line-height:1.4}.mobile-crew-v2-photo-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr));gap:8px;min-width:0;margin-top:10px}.mobile-crew-v2-photo-grid figure{margin:0;min-width:0;border:1px solid var(--line,#64748b);border-radius:8px;overflow:hidden}.mobile-crew-v2-photo-grid img{display:block;width:100%;height:135px;object-fit:cover}.mobile-crew-v2-photo-grid figcaption{padding:6px;overflow-wrap:anywhere;font-size:.8rem}.mobile-crew-v2-photo-grid button{display:block;width:100%;margin-top:5px}.mobile-crew-v2-photo-confirm{padding:8px;border-radius:8px;border:1px solid rgba(34,197,94,.6);overflow-wrap:anywhere}.mobile-crew-v2-photo-confirm p{white-space:pre-wrap}
      .jobs-desktop-workbench{display:none}.jobs-sync-health{margin:12px 0}.job-workbench-result{align-self:end;min-height:42px;display:flex;align-items:center;color:var(--text-soft,#cbd5e1)}
      @media(max-width:520px){.field-sync-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.field-sync-actions>*{flex:1 1 145px}.offline-recovery-compare{grid-template-columns:1fr}.offline-recovery-actions button{flex:1 1 120px}}
      @media(min-width:900px){.jobs-desktop-workbench{display:grid;grid-template-columns:minmax(220px,1.5fr) minmax(170px,.7fr) auto auto;gap:10px;align-items:end;padding:12px;margin:10px 0 12px;border:1px solid rgba(148,163,184,.18);border-radius:14px;background:rgba(15,23,42,.48)}.jobs-desktop-workbench label{min-width:0}.jobs-desktop-workbench button{min-height:44px}}
    `;
    document.head.appendChild(style);
  }

  function renderSyncHealth() {
    ensureReliabilityStyles();
    const today = document.getElementById('today');
    if (!today) return;
    let panel = document.getElementById('fieldSyncHealth');
    if (!panel) {
      panel = document.createElement('section');
      panel.id = 'fieldSyncHealth';
      panel.className = 'field-sync-health';
      panel.setAttribute('aria-live', 'polite');
      const grid = document.getElementById('mobileTodayGrid');
      if (grid?.parentElement === today) today.insertBefore(panel, grid);
      else today.prepend(panel);
    }
    const snapshot = syncSnapshot();
    panel.dataset.syncState = syncState(snapshot);
    const conflictCopy = snapshot.conflicts > 0
      ? '<p class="field-sync-note"><strong>Review conflict before retrying.</strong> Compare the queued local action with the current server state; this screen never overwrites either copy automatically.</p>'
      : snapshot.online
        ? '<p class="field-sync-note">Queued work stays visible until the server confirms it. A green connection alone does not mean every local change has synchronized.</p>'
        : '<p class="field-sync-note">Keep working only in forms that support local drafts/outbox storage. Sign-in, uploads and live reads may remain unavailable until connectivity returns.</p>';
    panel.innerHTML = `
      <div class="field-sync-health-head"><strong>Field sync health</strong><span class="field-sync-state">${syncLabel(snapshot)}</span></div>
      <div class="field-sync-metrics">
        <div class="field-sync-metric"><span>Queued forms</span><strong>${snapshot.forms}</strong></div>
        <div class="field-sync-metric"><span>Saved drafts</span><strong>${snapshot.drafts}</strong></div>
        <div class="field-sync-metric"><span>Queued actions</span><strong>${snapshot.actions}</strong></div>
        <div class="field-sync-metric"><span>Conflicts</span><strong>${snapshot.conflicts}</strong></div>
      </div>
      ${conflictCopy}
      <div class="field-sync-actions">
        ${snapshot.drafts ? '<button type="button" class="secondary" data-field-sync-action="draft">Resume newest draft</button>' : ''}
        ${snapshot.conflicts ? '<button type="button" class="secondary" data-field-sync-action="review">Review conflicts</button>' : ''}
        <button type="button" class="secondary" data-field-sync-action="jobs">Open Jobs</button>
      </div>`;
    panel.querySelector('[data-field-sync-action="draft"]')?.addEventListener('click', () => router()?.showSection?.(firstDraftRoute().replace(/^#/, '')));
    panel.querySelector('[data-field-sync-action="review"]')?.addEventListener('click', () => {
      const recovery = document.getElementById('offlineConflictRecovery348');
      if (recovery) {
        recovery.scrollIntoView?.({ block:'start', behavior:'smooth' });
        recovery.querySelector('button:not([disabled])')?.focus?.();
      } else {
        router()?.showSection?.(canView('admin') ? 'admin' : 'today');
      }
    });
    panel.querySelector('[data-field-sync-action="jobs"]')?.addEventListener('click', () => router()?.showSection?.('jobs'));
    renderConflictRecovery(panel);
  }

  function baseCards() {
    return [
      { key: 'toolbox', title: 'Toolbox Talk', body: 'Open the daily talk and capture the required signoff while on site.', href: '#toolbox', roles: ['employee','onsite_admin','site_leader','supervisor','hse','job_admin','admin'], badge: 'Start' },
      { key: 'incident', title: 'Incident / Near Miss', body: 'Record a safety event quickly from the phone, even before the admin review work happens.', href: '#incident', roles: ['employee','onsite_admin','site_leader','supervisor','hse','job_admin','admin'], badge: 'Fast' },
      { key: 'jobs', title: 'Jobs', body: 'Check job notes, operations work, and field status from a mobile-friendly screen.', href: '#jobs', roles: ['employee','onsite_admin','site_leader','supervisor','hse','job_admin','admin'], badge: 'Field' },
      { key: 'hseops', title: 'Ontario Safety Ops', body: 'Review Ontario OHSA-aware safety queues, evidence, corrective actions, training, and SDS records.', href: '#hseops', roles: ['employee','onsite_admin','site_leader','supervisor','hse','job_admin','admin'], badge: 'Safety' },
      { key: 'ppe', title: 'PPE Check', body: 'Complete a quick PPE check with large touch targets and offline fallback.', href: '#ppe', roles: ['employee','onsite_admin','site_leader','supervisor','hse','job_admin','admin'], badge: 'Check' },
      { key: 'inspect', title: 'Site Inspection', body: 'Capture an inspection, photo evidence, and follow-up notes from the field.', href: '#inspect', roles: ['employee','onsite_admin','site_leader','supervisor','hse','job_admin','admin'], badge: 'Inspect' },
      { key: 'crew', title: 'Crew Review', body: 'Supervisors can jump into crew records and open review work without a long desktop table first.', href: '#crew', roles: ['supervisor','hse','job_admin','admin'], badge: 'Supervisor' },
      { key: 'admin', title: 'Admin Retry Center', body: 'Review staged Admin panel status, retries, permissions, and production readiness checks.', href: '#admin', roles: ['admin'], badge: 'Admin' }
    ];
  }

  function visibleCards() {
    const role = currentRole();
    const draftCount = countDraftForms();
    const cards = baseCards()
      .filter((card) => card.roles.includes(role) || canView(card.key))
      .filter((card, index, list) => list.findIndex((item) => item.key === card.key) === index);

    if (draftCount > 0) {
      cards.unshift({
        key: 'drafts', title: 'Resume Saved Drafts',
        body: `${draftCount} phone form draft${draftCount === 1 ? '' : 's'} saved on this device. Open the newest draft and use Resume Draft.`,
        href: firstDraftRoute(), roles: ['employee','onsite_admin','site_leader','supervisor','hse','job_admin','admin'],
        badge: `${draftCount} draft${draftCount === 1 ? '' : 's'}`
      });
    }
    return cards.slice(0, 6);
  }

  function renderCard(card) {
    return `
      <article class="mobile-today-card" data-today-card="${card.key}">
        <div class="mobile-today-card-head"><strong>${card.title}</strong><span>${card.badge}</span></div>
        <p>${card.body}</p>
        <a class="primary mobile-today-action" href="${card.href}" data-mobile-today-link="${card.key}">Open ${card.title}</a>
      </article>`;
  }

  function renderInstallCard() {
    const card = document.getElementById('mobileInstallCard');
    if (!card) return;
    if (isStandalonePwa()) {
      card.hidden = true;
      card.innerHTML = '';
      return;
    }
    card.hidden = false;
    const canInstall = !!state.deferredInstallPrompt;
    card.innerHTML = `
      <div><strong>Install on this phone</strong><p>Use the app like a field tool: faster launch, offline shell, and quicker access to Today actions.</p><small>Android/Chrome may show an install button. On iPhone/Safari, use Share → Add to Home Screen.</small></div>
      <button id="mobileInstallBtn" class="secondary" type="button" ${canInstall ? '' : 'disabled'}>${canInstall ? 'Install App' : 'Use browser install menu'}</button>`;
    card.querySelector('#mobileInstallBtn')?.addEventListener('click', async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      try { await state.deferredInstallPrompt.userChoice; } catch {}
      state.deferredInstallPrompt = null;
      renderInstallCard();
    });
  }

  function updateStatus() {
    const status = document.getElementById('mobileTodayStatus');
    if (!status) return;
    status.style.display = 'block';
    status.textContent = `${roleLabel(currentRole())} • ${statusText()}`;
  }

  function jobsRows() {
    return Array.from(document.querySelectorAll('#job_list_table tbody tr[data-job-row], #job_list_table tbody tr')).filter((row) => row.cells?.length > 1);
  }

  function jobRowStatus(row) {
    return String(row?.cells?.[8]?.textContent || '').trim();
  }

  function refreshJobStatusOptions(select) {
    if (!select) return;
    const selected = select.value || 'all';
    const statuses = [...new Set(jobsRows().map(jobRowStatus).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    select.innerHTML = '<option value="all">All statuses</option>' + statuses.map((value) => `<option value="${value.replaceAll('&','&amp;').replaceAll('"','&quot;')}">${value}</option>`).join('');
    if ([...select.options].some((option) => option.value === selected)) select.value = selected;
  }

  function applyJobsWorkbenchFilter() {
    const workbench = document.getElementById('jobsDesktopWorkbench');
    if (!workbench) return;
    const query = String(workbench.querySelector('.job-workbench-search')?.value || '').trim().toLowerCase();
    const status = String(workbench.querySelector('.job-workbench-status')?.value || 'all');
    const rows = jobsRows();
    let visible = 0;
    rows.forEach((row) => {
      const textMatch = !query || String(row.textContent || '').toLowerCase().includes(query);
      const statusMatch = status === 'all' || jobRowStatus(row) === status;
      row.hidden = !(textMatch && statusMatch);
      if (!row.hidden) visible += 1;
    });
    const result = workbench.querySelector('.job-workbench-result');
    if (result) result.textContent = `${visible} of ${rows.length} jobs shown`;
  }

  function crewEscape(value) {
    return String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  }

  function crewCacheKey() {
    const profileId = authState().profile?.id || authState().user?.id || 'anonymous';
    return 'ywi_mobile_crew_v2_' + profileId;
  }

  function readCrewCache() {
    try {
      const raw = sessionStorage.getItem(crewCacheKey());
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.payload?.build !== 326) return null;
      const ageMs = Date.now() - Date.parse(String(parsed?.saved_at || ''));
      return Number.isFinite(ageMs) && ageMs <= CREW_CACHE_STALE_MS ? parsed : null;
    } catch { return null; }
  }

  function writeCrewCache(payload) {
    try { sessionStorage.setItem(crewCacheKey(), JSON.stringify({ saved_at: new Date().toISOString(), payload })); } catch {}
  }

  function crewApi() { return window.YWIAPI || null; }

  async function loadMobileCrewContext(force = false) {
    const signedIn = !!authState().isAuthenticated;
    if (!signedIn || state.crewLoading) return;
    if (!force && state.crewContext && Date.now() - state.crewLoadedAt < CREW_LIVE_TTL_MS) return;
    const authEpoch = state.crewAuthEpoch;
    if (navigator.onLine === false) {
      const cached = readCrewCache();
      if (cached?.payload) {
        state.crewContext = cached.payload;
        state.crewError = 'Offline — showing the last crew snapshot from this signed-in browser session.';
      } else {
        state.crewError = 'Offline — no crew snapshot is cached in this signed-in browser session yet.';
      }
      renderMobileCrewApp();
      return;
    }
    if (!crewApi()?.fetchMobileCrewContext) return;
    state.crewLoading = true;
    state.crewError = '';
    renderMobileCrewApp();
    try {
      const payload = await crewApi().fetchMobileCrewContext({ days: 7 });
      if (authEpoch !== state.crewAuthEpoch || !authState().isAuthenticated) return;
      if (!payload?.ok) throw new Error(payload?.error || 'Mobile crew context did not load.');
      state.crewContext = payload;
      state.crewLoadedAt = Date.now();
      pruneCrewPrepState(payload);
      writeCrewCache(payload);
    } catch (error) {
      if (authEpoch !== state.crewAuthEpoch || !authState().isAuthenticated) return;
      const cached = readCrewCache();
      if (cached?.payload) state.crewContext = cached.payload;
      state.crewError = (error?.message || 'Mobile crew context failed.') + (cached?.payload ? ' Showing the last signed-in-session snapshot.' : '');
    } finally {
      if (authEpoch === state.crewAuthEpoch) {
        state.crewLoading = false;
        renderMobileCrewApp();
      }
    }
  }

  function crewDateTime(value) {
    if (!value) return 'Unscheduled';
    const date = new Date(value);
    if (Number.isNaN(date.valueOf())) return String(value);
    return date.toLocaleString([], { weekday:'short', month:'short', day:'numeric', hour:'numeric', minute:'2-digit' });
  }

  function crewTitle(row) {
    return row?.job?.job_name || row?.work_order?.work_type || row?.job?.job_code || row?.work_order?.work_order_number || 'Assigned work';
  }

  function crewSiteLine(row) {
    const site = row?.site || {};
    return [site.site_name, site.service_address, site.city].filter(Boolean).join(' · ') || 'Site details unavailable';
  }

  function crewPropertyNotes(row) {
    const site = row?.site || {};
    const access = [site.access_notes,site.gate_fence_summary,site.parking_trailer_limits,site.pet_notes,site.recurring_property_instructions].filter(Boolean).join(' • ');
    const hazard = [site.hazard_notes,site.slope_notes,site.drainage_wet_area_notes,site.utility_locate_notes,site.tree_brush_notes].filter(Boolean).join(' • ');
    return { access, hazard };
  }

  // Review ticks are personal, session-only reminders, never a Safety/Jobs approval or write.
  function crewAssignmentKey(row) {
    const dispatchId = String(row?.dispatch?.id || '').trim();
    const workOrderId = String(row?.work_order?.id || '').trim();
    return dispatchId ? 'dispatch:' + dispatchId : workOrderId ? 'work_order:' + workOrderId : '';
  }

  function pruneCrewPrepState(payload) {
    const keys = new Set([...(payload?.my_route || []), ...(payload?.my_jobs || [])].map(crewAssignmentKey).filter(Boolean));
    for (const key of Object.keys(state.crewPrepByAssignment)) if (!keys.has(key)) delete state.crewPrepByAssignment[key];
    for (const key of Object.keys(state.crewDetailsOpen)) if (!keys.has(key)) delete state.crewDetailsOpen[key];
    for (const key of Object.keys(state.crewCloseoutOpen)) if (!keys.has(key)) delete state.crewCloseoutOpen[key];
  }

  function crewPrepCount(key) {
    return CREW_PREP_STEPS.filter((step) => state.crewPrepByAssignment[key]?.[step.id] === true).length;
  }

  function crewDetailsMarkup(row, index) {
    const key = crewAssignmentKey(row);
    const dispatch = row?.dispatch || {};
    const workOrder = row?.work_order || {};
    const job = row?.job || {};
    const facts = [
      ['Work order',workOrder.work_order_number || 'Not provided'],
      ['Job reference',job.job_code || 'Not provided'],
      ['Service',workOrder.work_type || 'Not provided'],
      ['Workability',dispatch.workability_state || 'Not reported']
    ];
    const checked = key ? crewPrepCount(key) : 0;
    return '<details class="mobile-crew-v2-details" data-crew-details="' + index + '"' + (key && state.crewDetailsOpen[key] ? ' open' : '') + '>' +
      '<summary>Job details & on-site prep · <span data-crew-prep-count>' + checked + ' of ' + CREW_PREP_STEPS.length + ' reviewed</span></summary>' +
      '<div class="mobile-crew-v2-detail-body">' +
        '<dl class="mobile-crew-v2-facts">' + facts.map(([label,value]) => '<div><dt>' + crewEscape(label) + '</dt><dd>' + crewEscape(value) + '</dd></div>').join('') + '</dl>' +
        '<fieldset class="mobile-crew-v2-prep"><legend>Personal arrival review</legend>' +
        CREW_PREP_STEPS.map((step) => '<label><input type="checkbox" data-crew-prep="' + step.id + '" data-crew-index="' + index + '"' + (key && state.crewPrepByAssignment[key]?.[step.id] ? ' checked' : '') + (key ? '' : ' disabled') + '> ' + crewEscape(step.label) + '</label>').join('') +
        '</fieldset><p class="mobile-crew-v2-prep-note">Personal reminders only — not saved to the server or a completed safety inspection, PPE signoff, work approval or lockout clearance. Use Safety / Inspection and the assigned job actions for official records.</p>' +
        (key ? '' : '<p class="mobile-crew-v2-prep-note">Review tracking is unavailable until a stable assignment ID is supplied.</p>') +
      '</div></details>';
  }

  // Advisory only. The service decides whether a real completion or closeout is valid.
  // Zero counts are observations, not proof that every job requires a quantity or photo.
  function crewCloseoutGuidance(row, capabilities = state.crewContext?.capabilities || {}) {
    const session = row?.latest_session || null;
    const sessionStatus = String(session?.session_status || '').toLowerCase();
    const quantities = Number(row?.production?.quantity_count ?? row?.production?.quantities?.length ?? -1);
    const proofs = Number(row?.evidence?.proof_count ?? row?.evidence?.proofs?.length ?? -1);
    const assignedEquipment = Array.isArray(row?.equipment) ? row.equipment : [];
    const equipmentProblem = assignedEquipment.some((item) => item?.is_locked_out || (item?.defect_status && !['clear','none'].includes(item.defect_status)));
    const closeoutStatus = String(row?.closeout?.closeout_status || '').trim();
    const items = [
      sessionStatus === 'completed'
        ? { kind:'confirmed', title:'Visit completion', note:'The server reports a completed visit session.' }
        : sessionStatus === 'in_progress'
          ? { kind:'attention', title:'Finish visit', note:'The latest server session is in progress. Finish the visit and wait for acknowledgement.', action:capabilities.production_capture ? 'finish_visit' : '' }
          : { kind:'attention', title:'Visit completion not confirmed', note:'No completed visit is shown. Verify the assigned session before requesting closeout.', action:!session && capabilities.production_capture ? 'start_visit' : '' },
      quantities > 0
        ? { kind:'confirmed', title:'Production quantity', note:'The server reports ' + quantities + ' recorded quantity item(s).' }
        : { kind:'review', title:'Production quantity', note:quantities === 0 ? 'No quantity is recorded. Add one if this service requires it.' : 'Quantity status is unavailable. Refresh or check the job.', action:capabilities.production_capture && !!session?.id ? 'quantity' : '' },
      proofs > 0
        ? { kind:'confirmed', title:'Execution proof', note:'The server reports ' + proofs + ' proof item(s).' }
        : { kind:'review', title:'Execution proof', note:proofs === 0 ? 'No execution proof is recorded. Add one if this service requires it.' : 'Proof status is unavailable. Refresh or check the job.', action:capabilities.execution_proof ? 'execution_proof' : '' },
      equipmentProblem
        ? { kind:'attention', title:'Equipment caution', note:'Equipment has a defect or lockout flag. Follow the equipment and safety process; a closeout does not clear it.', action:capabilities.equipment_scan ? 'equipment' : '' }
        : assignedEquipment.length
          ? { kind:'confirmed', title:'Equipment flags', note:'No defect or lockout flag is shown on the returned equipment. Verify its actual condition.' }
          : { kind:'review', title:'Equipment details unavailable', note:'No assigned equipment detail is shown. Confirm actual equipment condition if applicable.', action:capabilities.equipment_scan ? 'equipment' : '' },
      { kind:'review', title:'Safety signoffs', note:'Official Safety / PPE approval status is not included in this crew snapshot. Check the Safety workflow if required.', action:capabilities.safety_create ? 'safety' : '' },
      { kind:'status', title:'Server closeout status', note:closeoutStatus ? 'Current closeout status: ' + closeoutStatus : 'No closeout request is shown in this snapshot.', action:!closeoutStatus && capabilities.closeout_request ? 'closeout' : '' }
    ];
    return items;
  }

  function crewCloseoutMarkup(row, index) {
    const key = crewAssignmentKey(row);
    const items = crewCloseoutGuidance(row);
    const reminders = items.filter((item) => item.kind === 'attention' || item.kind === 'review').length;
    const online = navigator.onLine !== false;
    return '<details class="mobile-crew-v2-closeout" data-crew-closeout-index="' + index + '"' + (key && state.crewCloseoutOpen[key] ? ' open' : '') + '>' +
      '<summary>Guided visit closeout · ' + reminders + ' review prompt' + (reminders === 1 ? '' : 's') + '</summary>' +
      '<ol class="mobile-crew-v2-closeout-list">' + items.map((item) =>
        '<li class="mobile-crew-v2-closeout-item" data-closeout-kind="' + crewEscape(item.kind) + '"><div><span class="mobile-crew-v2-closeout-tag">' + crewEscape(item.kind) + '</span><strong>' + crewEscape(item.title) + '</strong><small>' + crewEscape(item.note) + '</small></div>' +
        (item.action ? '<button type="button" class="secondary" data-crew-guide-action="' + crewEscape(item.action) + '" data-crew-index="' + index + '"' + ((online || ['safety','equipment'].includes(item.action)) && !state.crewPendingAction ? '' : ' disabled') + '>Open ' + crewEscape(item.title) + '</button>' : '') + '</li>'
      ).join('') + '</ol>' +
      '<p class="mobile-crew-v2-closeout-note">Review prompts are not mandatory for every service and do not certify readiness. Offline and cached counts can be stale. The existing Safety, production and server-controlled closeout actions remain authoritative; nothing here dispatches work or contacts customers.</p>' +
    '</details>';
  }

  function crewReworkRequired(row) {
    return ['rework_required','rejected'].includes(String(row?.closeout?.closeout_status || ''));
  }

  function crewCorrectionProof(row, profileId = state.crewContext?.profile?.id) {
    if (!crewReworkRequired(row)) return null;
    const rejectedAt = Date.parse(String(row?.closeout?.rejected_at || ''));
    if (!Number.isFinite(rejectedAt)) return null;
    const proofs = row?.evidence?.correction_proofs || (row?.evidence?.proofs || []).filter((proof) =>
      proof.title === 'Crew rework correction' && proof.captured_by_profile_id === profileId);
    return (Array.isArray(proofs) ? proofs : []).filter((proof) =>
      proof?.id && ['submitted','approved'].includes(String(proof.proof_status || '')) &&
      Date.parse(String(proof.created_at || '')) > rejectedAt
    ).sort((a,b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0] || null;
  }

  // Notes alone are recovered from this signed-in browser session. File objects and
  // private signed URLs never enter Web Storage or the offline action queue.
  function crewPhotoDraftKey(row) {
    const profile=String(authState().profile?.id || authState().user?.id || '');
    const workOrder=String(row?.work_order?.id || row?.dispatch?.work_order_id || '');
    const rejected=String(row?.closeout?.rejected_at || '');
    return profile && workOrder && rejected ? `ywi547:rework:${profile}:${workOrder}:${rejected}` : '';
  }

  function crewPhotoDraft(row) {
    const key=crewPhotoDraftKey(row);
    if (!key) return null;
    if (!state.crewPhotoDrafts[key]) {
      let recovered={};
      try {
        const value=JSON.parse(sessionStorage.getItem(key)||'null');
        if (value?.saved_at && Date.now()-Date.parse(value.saved_at)<24*60*60*1000 && typeof value.notes==='string') recovered=value;
      } catch {}
      state.crewPhotoDrafts[key]={notes:recovered.notes||'',files:[],assets:[],open:!!recovered.notes,review:false};
    }
    return state.crewPhotoDrafts[key];
  }

  function persistCrewPhotoDraft(row) {
    const key=crewPhotoDraftKey(row);
    const draft=key && state.crewPhotoDrafts[key];
    if (!draft) return;
    try {
      if (draft.notes) sessionStorage.setItem(key,JSON.stringify({notes:draft.notes.slice(0,4000),saved_at:new Date().toISOString()}));
      else sessionStorage.removeItem(key);
    } catch {}
  }

  function discardCrewPhotoDraft(row) {
    const key=crewPhotoDraftKey(row);
    const draft=key && state.crewPhotoDrafts[key];
    for (const item of draft?.files||[]) try {URL.revokeObjectURL(item.url);}catch{}
    if (key) {
      delete state.crewPhotoDrafts[key];
      try {sessionStorage.removeItem(key);}catch{}
    }
  }

  function crewPhotoEditorMarkup(row, index) {
    const draft=crewPhotoDraft(row);
    if (!draft?.open) return '';
    const ready=draft.notes.trim().length>=12 && navigator.onLine!==false && !state.crewPendingAction;
    return '<div class="mobile-crew-v2-photo-editor" data-crew-photo-editor>' +
      '<label for="crew547Notes'+index+'">What did we correct? (staff-only)<textarea id="crew547Notes'+index+'" rows="3" maxlength="4000" data-crew-photo-notes="'+index+'">'+crewEscape(draft.notes)+'</textarea></label>'+
      '<label>Correction photos (optional; up to four JPEG, PNG or WebP, 5 MB each)<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple data-crew-photo-files="'+index+'"'+(state.crewPendingAction?' disabled':'')+'></label>'+
      '<small>Photo selections stay in this open page only. If we reload, the note is recoverable for 24 hours in this signed-in browser session, but photos must be reselected. Nothing uploads until confirmed.</small>'+
      (draft.files.length ? '<div class="mobile-crew-v2-photo-grid">'+draft.files.map((item,i)=>'<figure><img src="'+crewEscape(item.url)+'" alt="Selected correction photo '+(i+1)+'"><figcaption>'+crewEscape(item.file.name)+' · '+Math.round(item.file.size/1024)+' KB <button type="button" class="secondary" data-crew-photo-remove="'+index+'" data-crew-photo-file="'+i+'">Remove</button></figcaption></figure>').join('')+'</div>':'<p class="field-sync-note">No new photos selected. Existing correction evidence can still be recorded as staff-only notes.</p>')+
      (draft.review ? '<div class="mobile-crew-v2-photo-confirm" role="status"><strong>Review before saving</strong><p>'+crewEscape(draft.notes)+'</p><p>'+draft.files.length+' private correction photo(s) selected. Upload and proof creation require online confirmation; supervisor closeout remains on HOLD.</p></div>' : '')+
      '<div class="mobile-crew-v2-actions"><button type="button" class="secondary" data-crew-photo-review="'+index+'"'+(ready?'':' disabled')+'>Review evidence</button>'+
        (draft.review?'<button type="button" data-crew-photo-save="'+index+'"'+(ready?'':' disabled')+'>Confirm and save proof</button>':'')+
        '<button type="button" class="secondary" data-crew-photo-cancel="'+index+'">Keep draft and close</button>'+
        '<button type="button" class="secondary" data-crew-photo-discard="'+index+'">Discard draft</button></div>'+
    '</div>';
  }

  function crewReworkMarkup(row, index) {
    if (!crewReworkRequired(row)) return '';
    const note = String(row?.closeout?.rejection_reason || '').trim();
    const proof = crewCorrectionProof(row);
    const capabilities = state.crewContext?.capabilities || {};
    const enabled = navigator.onLine !== false && !state.crewPendingAction;
    const workOrderId=String(row?.work_order?.id||row?.dispatch?.work_order_id||'');
    const history=state.crewReworkHistory[workOrderId];
    const currentHistory=history?.closeout_id===row?.closeout?.id && history?.rejected_at===row?.closeout?.rejected_at ? history : null;
    const acknowledgement=currentHistory?.acknowledgement;
    return '<section class="mobile-crew-v2-rework" aria-label="Supervisor rework instructions">' +
      '<strong>Supervisor requested corrections · Rework inbox</strong>' +
      '<p>' + (note ? crewEscape(note) : 'Supervisor instructions are not in this snapshot. Refresh before changing work; ask the supervisor if instructions are still missing.') + '</p>' +
      '<p class="field-sync-note">' + (proof ? 'Correction proof recorded ' + crewEscape(crewDateTime(proof.created_at)) + '. Ready to send a staff-only review request.' : 'No post-rejection correction proof from this crew member is confirmed yet.') + '</p>' +
      '<div class="mobile-crew-v2-actions">' +
        crewActionButton('Review instruction acknowledgement','rework_history',index,enabled && !!note) +
        crewActionButton('Record correction evidence + photos','rework_photo',index,!!capabilities.execution_proof && !!note && !state.crewPendingAction) +
        crewActionButton('Resubmit corrections for supervisor','rework_resubmit',index,enabled && !!capabilities.execution_proof && !!proof && !!note) +
        (proof ? crewActionButton('Review saved correction photos','rework_photo_review',index,enabled) : '') +
      '</div>' + (currentHistory ? '<div class="mobile-crew-v2-rework-ack" aria-live="polite"><strong>Current supervisor instruction receipt</strong><p>'+crewEscape(currentHistory.instructions||'')+'</p>'+
        (acknowledgement ? '<small>Acknowledged by this signed-in crew member '+crewEscape(crewDateTime(acknowledgement.at))+'. This is not proof of completion or closeout approval.</small>' :
        '<small>Not yet acknowledged by this signed-in crew member. Read the instructions carefully before confirming.</small>'+crewActionButton('I have read these instructions','rework_ack',index,enabled))+
        '</div>' : '') + crewPhotoEditorMarkup(row,index) +
      (state.crewPhotoReview[row?.work_order?.id]?.length ? '<div class="mobile-crew-v2-photo-grid">'+state.crewPhotoReview[row.work_order.id].map((photo,i)=>'<figure><img src="'+crewEscape(photo.url)+'" alt="Private saved correction photo '+(i+1)+'"><figcaption>'+crewEscape(photo.name)+'</figcaption></figure>').join('')+'</div>':'')+
      '<small>Supervisor still decides the closeout. Rework, customer signoff and invoicing remain on HOLD until that decision. Nothing is sent to the customer.</small>' +
    '</section>';
  }

  function crewRows() {
    return state.crewTab === 'route' ? state.crewContext?.my_route : state.crewContext?.my_jobs;
  }

  function bindCrewDetails(panel) {
    panel.querySelectorAll('[data-crew-details]').forEach((details) => details.addEventListener('toggle', () => {
      const index = Number(details.dataset.crewDetails);
      const row = crewRows()?.[index];
      const key = crewAssignmentKey(row);
      if (key) state.crewDetailsOpen[key] = details.open;
    }));
    panel.querySelectorAll('[data-crew-prep]').forEach((input) => input.addEventListener('change', () => {
      const index = Number(input.dataset.crewIndex);
      const row = crewRows()?.[index];
      const key = crewAssignmentKey(row);
      if (!key || !CREW_PREP_STEPS.some((step) => step.id === input.dataset.crewPrep)) return;
      const reviews = state.crewPrepByAssignment[key] || (state.crewPrepByAssignment[key] = Object.create(null));
      reviews[input.dataset.crewPrep] = input.checked;
      const count = input.closest('[data-crew-details]')?.querySelector('[data-crew-prep-count]');
      if (count) count.textContent = crewPrepCount(key) + ' of ' + CREW_PREP_STEPS.length + ' reviewed';
    }));
  }

  function bindCrewCloseout(panel) {
    panel.querySelectorAll('[data-crew-closeout-index]').forEach((details) => details.addEventListener('toggle', () => {
      // A filter render may detach the old <details> before its queued toggle
      // fires. A stale event must never overwrite the new card's open state.
      if (!details.isConnected || !panel.contains(details)) return;
      const index = Number(details.dataset.crewCloseoutIndex);
      const row = crewRows()?.[index];
      const key = crewAssignmentKey(row);
      if (key) state.crewCloseoutOpen[key] = details.open;
    }));
  }

  // Presentation-only: the server's assignment-filtered response is the sole source of rows.
  // Keep the original array index so every field action targets the displayed assignment.
  function crewVisibleRows(rows, query = state.crewSearch, cautionsOnly = state.crewSiteCautionsOnly) {
    const needle = String(query || '').trim().toLocaleLowerCase();
    return (Array.isArray(rows) ? rows : []).map((row, index) => ({ row, index })).filter(({ row }) => {
      if (state.crewTab === 'rework' && !crewReworkRequired(row)) return false;
      const notes = crewPropertyNotes(row);
      const equipmentCaution = (row?.equipment || []).some((item) => item?.is_locked_out || (item?.defect_status && !['clear','none'].includes(item.defect_status)));
      if (cautionsOnly && !notes.hazard && !equipmentCaution) return false;
      if (!needle) return true;
      return [crewTitle(row),crewSiteLine(row),row?.job?.job_code,row?.work_order?.work_order_number,
        row?.work_order?.work_type,row?.dispatch?.dispatch_notes,notes.access,notes.hazard]
        .some((value) => String(value || '').toLocaleLowerCase().includes(needle));
    });
  }

  function renderCrewFilteredList(panel) {
    const rows = crewRows();
    const total = Array.isArray(rows) ? rows.length : 0;
    const visible = crewVisibleRows(rows);
    const count = panel.querySelector('[data-crew-match-count]');
    if (count) count.textContent = state.crewTab === 'rework' ? `${visible.length} assigned rework job(s) shown` : `${visible.length} of ${total} assigned ${state.crewTab === 'jobs' ? 'jobs' : 'route stops'} shown`;
    const list = panel.querySelector('.mobile-crew-v2-list');
    if (!list) return;
    // Capture the live DOM state synchronously before replacing filtered cards:
    // <details> toggle events are asynchronous, but search input is immediate.
    list.querySelectorAll('[data-crew-closeout-index]').forEach((details) => {
      const row = rows?.[Number(details.dataset.crewCloseoutIndex)];
      const key = crewAssignmentKey(row);
      if (key) state.crewCloseoutOpen[key] = details.open;
    });
    list.innerHTML = state.crewLoading && !state.crewContext
      ? '<div class="mobile-crew-v2-empty">Loading assigned field work…</div>'
      : !state.crewContext && state.crewError
        ? '<div class="mobile-crew-v2-empty">Assigned work unavailable. Refresh when the server is reachable.</div>'
        : visible.length ? visible.map(({ row, index }) => crewCard(row, index)).join('')
          : '<div class="mobile-crew-v2-empty">' + (state.crewTab === 'rework' ? 'No assigned rework is in this seven-day window, or the active filters exclude it.' : total ? 'No assigned work matches these filters. Clear the search or site cautions filter.' : 'No assigned work is in the current seven-day crew window.') + '</div>';
    list.querySelectorAll('[data-crew-action]').forEach((button) => button.addEventListener('click', () => runCrewAction(button.dataset.crewAction, Number(button.dataset.crewIndex || 0))));
    list.querySelectorAll('[data-crew-guide-action]').forEach((button) => button.addEventListener('click', () => runCrewAction(button.dataset.crewGuideAction, Number(button.dataset.crewIndex || 0))));
    const rowAt=(element)=>crewRows()?.[Number(element.dataset.crewPhotoNotes||element.dataset.crewPhotoFiles||element.dataset.crewPhotoReview||element.dataset.crewPhotoSave||element.dataset.crewPhotoCancel||element.dataset.crewPhotoDiscard||element.dataset.crewPhotoRemove||0)];
    list.querySelectorAll('[data-crew-photo-notes]').forEach((input)=>input.addEventListener('input',()=>{
      const row=rowAt(input),draft=row&&crewPhotoDraft(row);
      if (!draft) return;
      draft.notes=input.value.slice(0,4000);draft.review=false;persistCrewPhotoDraft(row);
      const editor=input.closest('[data-crew-photo-editor]');
      editor?.querySelectorAll('[data-crew-photo-review],[data-crew-photo-save]').forEach((button)=>button.disabled=draft.notes.trim().length<12 || navigator.onLine===false);
    }));
    list.querySelectorAll('[data-crew-photo-files]').forEach((input)=>input.addEventListener('change',()=>{
      const row=rowAt(input),draft=row&&crewPhotoDraft(row);
      if (!draft) return;
      const files=Array.from(input.files||[]);
      if (files.length>4 || files.some((file)=>!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024||!file.size)) {
        state.crewActionStatus='Choose up to four JPEG, PNG or WebP photos, no larger than 5 MB each.';
        input.value='';renderCrewFilteredList(panel);return;
      }
      for (const item of draft.files) try{URL.revokeObjectURL(item.url);}catch{}
      draft.files=files.map((file)=>({file,url:URL.createObjectURL(file)}));draft.assets=[];draft.review=false;
      renderCrewFilteredList(panel);
    }));
    list.querySelectorAll('[data-crew-photo-remove]').forEach((button)=>button.addEventListener('click',()=>{
      const row=rowAt(button),draft=row&&crewPhotoDraft(row);
      if (!draft) return;
      const removed=draft.files.splice(Number(button.dataset.crewPhotoFile),1)[0];
      if (removed) URL.revokeObjectURL(removed.url);
      draft.assets=[];draft.review=false;renderCrewFilteredList(panel);
    }));
    list.querySelectorAll('[data-crew-photo-review]').forEach((button)=>button.addEventListener('click',()=>{
      const row=rowAt(button),draft=row&&crewPhotoDraft(row);
      if (!draft || draft.notes.trim().length<12) return;
      draft.review=true;renderCrewFilteredList(panel);
    }));
    list.querySelectorAll('[data-crew-photo-save]').forEach((button)=>button.addEventListener('click',()=>saveCrewPhotoProof(rowAt(button))));
    list.querySelectorAll('[data-crew-photo-cancel]').forEach((button)=>button.addEventListener('click',()=>{
      const row=rowAt(button),draft=row&&crewPhotoDraft(row);if(!draft)return;
      draft.open=false;persistCrewPhotoDraft(row);renderCrewFilteredList(panel);
    }));
    list.querySelectorAll('[data-crew-photo-discard]').forEach((button)=>button.addEventListener('click',()=>{
      const row=rowAt(button);if(!row)return;
      if (!window.confirm('Discard this device draft and selected photos? Already uploaded private photos cannot be undone here.'))return;
      discardCrewPhotoDraft(row);renderCrewFilteredList(panel);
    }));
    bindCrewDetails(list);
    bindCrewCloseout(list);
  }

  function crewActionButton(label, action, index, enabled = true) {
    return '<button type="button" class="secondary" data-crew-action="' + crewEscape(action) + '" data-crew-index="' + index + '"' + (enabled ? '' : ' disabled') + '>' + crewEscape(label) + '</button>';
  }

  const protectionReceipts611=new Map();
  function crewActionMarkup(row, index) {
    const caps = state.crewContext?.capabilities || {};
    const online = navigator.onLine !== false;
    const session = row?.latest_session || null;
    const pending = !!state.crewPendingAction;
    const inProgress = session?.session_status === 'in_progress';
    const buttons = [
      crewActionButton('Clock / Break','clock',index,true),
      crewActionButton('Safety / Inspection','safety',index,true),
      crewActionButton('Equipment Scan','equipment',index,!!caps.equipment_scan)
    ];
    if (caps.production_capture) {
      buttons.push(crewActionButton(pending && state.crewPendingAction.includes(String(row?.dispatch?.id||'')) ? 'Saving…' : (inProgress ? 'Finish Visit' : 'Start Visit'),inProgress ? 'finish_visit' : 'start_visit',index,online && !pending));
      buttons.push(crewActionButton('Production Qty','quantity',index,online && !pending && !!session?.id));
    }
    if (window.YW611Protection && row?.dispatch?.id) buttons.push(crewActionButton('Check protected zones','protection_check',index,online && !pending));
    if (caps.live_update) buttons.push(crewActionButton('Live Update','live_update',index,online));
    if (caps.execution_proof) buttons.push(crewActionButton('Execution Proof','execution_proof',index,online));
    if (caps.deficiency_rework) buttons.push(crewActionButton('Deficiency / Rework','deficiency',index,online));
    if (caps.closeout_request) buttons.push(crewActionButton('Closeout Request','closeout',index,online));
    return buttons.join('');
  }

  function crewCard(row, index) {
    const notes = crewPropertyNotes(row);
    const dispatch = row?.dispatch || {};
    const production = row?.production || {};
    const evidence = row?.evidence || {};
    const routeOrder = dispatch.route_order || row?.route?.stop?.stop_order || '';
    const equipmentProblems = (row?.equipment || []).filter((item) => item?.is_locked_out || (item?.defect_status && item.defect_status !== 'clear' && item.defect_status !== 'none'));
    const materialCount = Number(production.material_issue_count ?? production.material_issues?.length ?? 0);
    const quantityCount = Number(production.quantity_count ?? production.quantities?.length ?? 0);
    const proofCount = Number(evidence.proof_count ?? evidence.proofs?.length ?? 0);
    const closeoutStatus = row?.closeout?.closeout_status || 'not submitted';
    return '<article class="mobile-crew-v2-card" data-crew-card="' + index + '">' +
      '<div class="mobile-crew-v2-card-head"><div><h3>' + crewEscape(crewTitle(row)) + '</h3><p>' + crewEscape(crewSiteLine(row)) + '</p></div><span class="mobile-crew-v2-chip">' + crewEscape(dispatch.schedule_status || row?.work_order?.status || 'scheduled') + '</span></div>' +
      '<div class="mobile-crew-v2-meta">' +
        (routeOrder ? '<span class="mobile-crew-v2-chip">Stop ' + crewEscape(routeOrder) + '</span>' : '') +
        '<span class="mobile-crew-v2-chip">' + crewEscape(crewDateTime(dispatch.scheduled_start || row?.work_order?.scheduled_start)) + '</span>' +
        '<span class="mobile-crew-v2-chip">' + materialCount + ' material use</span>' +
        '<span class="mobile-crew-v2-chip">' + quantityCount + ' production qty</span>' +
        '<span class="mobile-crew-v2-chip">' + proofCount + ' proof</span>' +
        '<span class="mobile-crew-v2-chip">Closeout: ' + crewEscape(closeoutStatus) + '</span>' +
      '</div>' +
      (notes.access ? '<div class="mobile-crew-v2-notes"><strong>Property access</strong>' + crewEscape(notes.access) + '</div>' : '') +
      (notes.hazard ? '<div class="mobile-crew-v2-notes"><strong>Hazards / site notes</strong>' + crewEscape(notes.hazard) + '</div>' : '') +
      (dispatch.dispatch_notes ? '<div class="mobile-crew-v2-notes"><strong>Dispatch notes</strong>' + crewEscape(dispatch.dispatch_notes) + '</div>' : '') +
      (equipmentProblems.length ? '<div class="mobile-crew-v2-notes"><strong>Equipment attention</strong>' + equipmentProblems.map((item) => crewEscape(item.equipment_name || item.equipment_code || item.id) + (item.is_locked_out ? ' — LOCKED OUT' : ' — ' + crewEscape(item.defect_status))).join('<br>') + '</div>' : '') +
      crewReworkMarkup(row, index) +
      crewDetailsMarkup(row, index) +
      crewCloseoutMarkup(row, index) +
      '<div class="mobile-crew-v2-actions">' + crewActionMarkup(row,index) + '</div>' +
    '</article>';
  }

  function renderMobileCrewApp() {
    const today = document.getElementById('today');
    if (!today) return;
    let panel = document.getElementById('mobileCrewAppV2');
    if (!panel) {
      panel = document.createElement('section');
      panel.id = 'mobileCrewAppV2';
      panel.className = 'mobile-crew-v2';
      panel.setAttribute('aria-live','polite');
      const grid = document.getElementById('mobileTodayGrid');
      if (grid?.parentElement === today) today.insertBefore(panel, grid);
      else today.appendChild(panel);
    }
    const payload = state.crewContext;
    const snapshot = syncSnapshot();
    const readBudget = payload?.meta?.read_budget || null;
    const reliabilityMarkup = mobileReliabilityEvidenceMarkup(payload, snapshot);
    const budgetCopy = readBudget && snapshot.online
      ? ` Read budget ≤${Number(readBudget.business_read_budget_max || 0)} business reads; payload ≈${Math.max(1, Math.round(Number(readBudget.payload_bytes_estimate || 0) / 1024))} KB.`
      : '';
    const syncCopy = state.crewError || (snapshot.online ? 'Assignment-filtered live field context.' + budgetCopy : 'Offline — server writes are disabled; local supported forms retain their own drafts/outbox.');
    const finderFocused = panel.querySelector('[data-crew-search]') === document.activeElement;
    const selectionStart = finderFocused ? panel.querySelector('[data-crew-search]').selectionStart : null;
    panel.innerHTML =
      '<div class="mobile-crew-v2-head"><div><h2>Mobile Crew App v2</h2><p>My Jobs, My Route and field actions for 390/430-width phones.</p></div><span class="field-sync-state">' + crewEscape(syncLabel(snapshot)) + '</span></div>' +
      '<div class="mobile-crew-v2-tabs"><button type="button" class="secondary" data-crew-tab="route" aria-selected="' + (state.crewTab === 'route') + '">My Route</button><button type="button" class="secondary" data-crew-tab="jobs" aria-selected="' + (state.crewTab === 'jobs') + '">My Jobs</button><button type="button" class="secondary" data-crew-tab="rework" aria-selected="' + (state.crewTab === 'rework') + '">Rework (' + (payload?.my_jobs || []).filter(crewReworkRequired).length + ')</button><button type="button" class="secondary" data-crew-refresh="1"' + (state.crewLoading || !snapshot.online ? ' disabled' : '') + '>' + (state.crewLoading ? 'Refreshing…' : 'Refresh') + '</button></div>' +
      '<p class="field-sync-note">' + crewEscape(syncCopy) + '</p>' +
      '<p class="field-sync-note" data-crew-save-state role="status" aria-live="polite">' + crewEscape(state.crewActionStatus || 'Job start/finish needs an acknowledged online save.') + '</p>' +
      '<div class="mobile-crew-v2-finder"><label for="crew542Search">Find assigned job or property<input id="crew542Search" type="search" data-crew-search autocomplete="off" placeholder="Job, property, address or notes" value="' + crewEscape(state.crewSearch) + '"></label>' +
      '<label class="mobile-crew-v2-cautions"><input type="checkbox" data-crew-cautions' + (state.crewSiteCautionsOnly ? ' checked' : '') + '>Site cautions only</label>' +
      '<button type="button" class="secondary" data-crew-clear>Clear</button></div>' +
      '<p class="mobile-crew-v2-count" data-crew-match-count role="status" aria-live="polite"></p>' +
      reliabilityMarkup +
      deviceSafeReliabilityMarkup() +
      '<div class="mobile-crew-v2-list"></div>';
    panel.querySelectorAll('[data-crew-tab]').forEach((button) => button.addEventListener('click', () => { state.crewTab = button.dataset.crewTab || 'route'; renderMobileCrewApp(); }));
    panel.querySelector('[data-crew-refresh]')?.addEventListener('click', () => loadMobileCrewContext(true));
    panel.querySelector('[data-crew-search]')?.addEventListener('input', (event) => { state.crewSearch = event.target.value; renderCrewFilteredList(panel); });
    panel.querySelector('[data-crew-cautions]')?.addEventListener('change', (event) => { state.crewSiteCautionsOnly = event.target.checked; renderCrewFilteredList(panel); });
    panel.querySelector('[data-crew-clear]')?.addEventListener('click', () => {
      state.crewSearch = ''; state.crewSiteCautionsOnly = false;
      renderMobileCrewApp(); panel.querySelector('[data-crew-search]')?.focus();
    });
    renderCrewFilteredList(panel);
    if (finderFocused) {
      const search = panel.querySelector('[data-crew-search]');
      search?.focus();
      if (selectionStart !== null) search?.setSelectionRange(selectionStart, selectionStart);
    }
  }

  async function crewOperation(payload) {
    if (navigator.onLine === false) throw new Error('This server action needs a connection. Supported Safety forms and drafts can still be used offline.');
    if (!crewApi()?.manageOperations) throw new Error('Operations service is unavailable.');
    return crewApi().manageOperations(payload);
  }

  async function saveCrewPhotoProof(row) {
    const draft=row&&crewPhotoDraft(row);
    const workOrderId=row?.work_order?.id||row?.dispatch?.work_order_id;
    if (!draft?.review || draft.notes.trim().length<12 || !crewReworkRequired(row) || !workOrderId ||
        state.crewPendingAction || navigator.onLine===false) return;
    if (!window.confirm('Upload selected photos privately and record staff-only correction proof? Supervisor closeout remains on HOLD.'))return;
    const epoch=state.crewAuthEpoch;
    state.crewPendingAction='photo:'+workOrderId;
    state.crewActionStatus='Saving private correction evidence…';renderMobileCrewApp();
    try {
      if (draft.files.length && !crewApi()?.mobileReworkPhoto) throw new Error('Private correction photo service is unavailable.');
      for (let i=0;i<draft.files.length;i++) {
        if (epoch!==state.crewAuthEpoch) throw new Error('Signed-in session changed. Reopen the assigned job.');
        if (!draft.assets[i]) {
          const form=new FormData();form.set('work_order_id',workOrderId);form.set('file',draft.files[i].file);
          const response=await crewApi().mobileReworkPhoto(form);
          if (!response?.review_only || !response?.asset_id) throw new Error('Private photo acknowledgement missing.');
          draft.assets[i]=response.asset_id;
        }
      }
      if (epoch!==state.crewAuthEpoch) throw new Error('Signed-in session changed.');
      const result=await crewOperation({action:'work_order_rework_proof_submit',work_order_id:workOrderId,
        staff_notes:draft.notes.trim(),asset_ids:draft.assets.filter(Boolean)});
      if (!result?.ok || !result?.proof?.execution_proof_id) throw new Error(result?.error||'Correction proof was not acknowledged.');
      discardCrewPhotoDraft(row);
      state.crewActionStatus='Private correction evidence saved. Refresh the rework card, then resubmit to the supervisor.';
      state.crewError='';
      await loadMobileCrewContext(true);
    } catch(error) {
      state.crewActionStatus='Correction evidence not confirmed: '+(error?.message||'Retry when connected.')+' The device draft remains available.';
    } finally {state.crewPendingAction='';renderMobileCrewApp();}
  }

  async function runCrewAction(action, index) {
    const row = crewRows()?.[index] || null;
    if (!row && !['clock','safety','equipment'].includes(action)) return;
    if (action === 'clock') return router()?.showSection?.('me');
    if (action === 'safety') return router()?.showSection?.('inspect');
    if (action === 'equipment') return router()?.showSection?.('equipment');
    const workOrderId = row?.work_order?.id || row?.dispatch?.work_order_id || '';
    try {
      if(action==='protection_check'){
        if(state.crewPendingAction) return;
        const dispatchId=row?.dispatch?.id,epoch=state.crewAuthEpoch;
        if(!window.YW611Protection||!dispatchId||navigator.onLine===false)throw new Error('Reconnect and refresh the current protected zones before starting.');
        state.crewPendingAction='protection:'+dispatchId;renderMobileCrewApp();
        try{
          const receipt=await window.YW611Protection.crewCheck(window.YWI_SB||window._sb,dispatchId,protectionReceipts611.get(dispatchId));
          if(epoch!==state.crewAuthEpoch)return;
          protectionReceipts611.set(dispatchId,receipt.revision_token);
          const restrictions=receipt.restrictions.filter(x=>x.applies===true).map(x=>String(x.zone)+' (revision '+x.revision+'): '+String(x.reason)+(x.layout_revision!==x.current_layout_revision?' — boundary changed':''));
          state.crewActionStatus=(receipt.changed?'Protection revision changed. Discard prior instructions. ':'Current protection verified. ')+(receipt.visit_on_hold?'HOLD — '+(restrictions.join('; ')||'Owner review required'):'No current restriction on this visit. Other safety and release checks still apply.');
          state.crewError='';
        }finally{if(epoch===state.crewAuthEpoch){state.crewPendingAction='';renderMobileCrewApp();}}
        return;
      }
      if (action==='rework_history' || action==='rework_ack') {
        if (!crewReworkRequired(row) || !row?.closeout?.id || !row.closeout.rejected_at || !row.closeout.rejection_reason)
          throw new Error('Refresh the current supervisor instructions before acknowledging.');
        if (navigator.onLine===false || !crewApi()?.mobileReworkPhoto) throw new Error('An online private supervisor instruction read is required.');
        if (state.crewPendingAction) return;
        const existing=state.crewReworkHistory[workOrderId];
        if (action==='rework_ack') {
          if (!existing || existing.closeout_id!==row.closeout.id || existing.rejected_at!==row.closeout.rejected_at)
            throw new Error('Review the current instructions from the server before acknowledging.');
          if (existing.acknowledgement) return;
          if (!window.confirm('Confirm only that you have read these supervisor instructions? This does not approve or close the job.')) return;
        }
        const epoch=state.crewAuthEpoch;
        state.crewPendingAction=action+':'+workOrderId;
        renderMobileCrewApp();
        try {
          const result=await crewApi().mobileReworkPhoto({action:action==='rework_ack'?'crew_acknowledge':'crew_history',
            work_order_id:workOrderId,closeout_package_id:row.closeout.id,rejected_at:row.closeout.rejected_at,
            ...(action==='rework_ack'?{confirmed:true}:{})});
          if (epoch!==state.crewAuthEpoch) return;
          if (result?.staff_only!==true || result?.closeout_id!==row.closeout.id ||
            (action==='rework_history' && result.rejected_at!==row.closeout.rejected_at) ||
            (action==='rework_ack' && !result.acknowledgement?.id))
            throw new Error('Current instruction acknowledgement was not verified. Refresh before retrying.');
          state.crewReworkHistory[workOrderId]=action==='rework_ack'
            ? {...existing,acknowledgement:result.acknowledgement}
            : result;
          state.crewActionStatus=action==='rework_ack'
            ? 'Your instruction receipt is confirmed. Crew correction and supervisor approval remain separate.'
            : 'Current supervisor instructions loaded privately. Read and acknowledge only if understood.';
        } finally {state.crewPendingAction='';renderMobileCrewApp();}
        return;
      }
      if (action==='rework_photo') {
        if (!crewReworkRequired(row) || !row?.closeout?.rejection_reason || !state.crewContext?.capabilities?.execution_proof) return;
        const draft=crewPhotoDraft(row);if(!draft)return;
        draft.open=true;draft.review=false;renderMobileCrewApp();return;
      }
      if (action==='rework_photo_review') {
        if (navigator.onLine===false || !crewReworkRequired(row)) return;
        const proof=crewCorrectionProof(row);
        if (!proof || !crewApi()?.mobileReworkPhoto) return;
        const result=await crewApi().mobileReworkPhoto({action:'review',work_order_id:workOrderId,proof_id:proof.id});
        if (!result?.ok) throw new Error('Private photo review not authorized.');
        state.crewPhotoReview[workOrderId]=result.photos||[];
        state.crewActionStatus=(result.photos||[]).length+' saved private correction photo(s) available for five minutes.';
        renderMobileCrewApp();return;
      }
      if (action === 'rework_proof' || action === 'rework_resubmit') {
        if (state.crewPendingAction) return;
        if (!crewReworkRequired(row) || !row?.closeout?.rejection_reason || !state.crewContext?.capabilities?.execution_proof)
          throw new Error('A current assigned rework request and proof permission are required.');
        if (navigator.onLine === false) throw new Error('Rework submissions require an online server acknowledgement.');
        let payload;
        if (action === 'rework_proof') {
          const notes = window.prompt('Describe precisely what was corrected (staff-only; minimum 12 characters)','');
          if (notes === null) return;
          if (notes.trim().length < 12) throw new Error('Correction details need at least 12 characters.');
          payload = {action:'work_order_rework_proof_submit',work_order_id:workOrderId,staff_notes:notes.trim()};
        } else {
          const proof = crewCorrectionProof(row);
          if (!proof) throw new Error('Record and refresh a current correction proof before resubmitting.');
          const notes = window.prompt('What should the supervisor recheck? (staff-only; minimum 12 characters)','');
          if (notes === null) return;
          if (notes.trim().length < 12) throw new Error('Review guidance needs at least 12 characters.');
          if (!window.confirm('Send the correction proof and staff-only review request to the supervisor? Closeout will remain on rework HOLD.')) return;
          payload = {action:'work_order_rework_resubmit',work_order_id:workOrderId,execution_proof_id:proof.id,resubmission_note:notes.trim()};
        }
        state.crewPendingAction = action + ':' + workOrderId;
        state.crewActionStatus = 'Submitting staff-only correction to the server…';
        renderMobileCrewApp();
        try {
          const answer = await crewOperation(payload);
          if (!answer?.ok || (action === 'rework_proof' ? !answer.proof?.execution_proof_id : !answer.update_id))
            throw new Error(answer?.error || 'The server did not confirm the correction.');
          state.crewActionStatus = action === 'rework_proof'
            ? 'Correction proof saved. Refresh the assigned rework card to resubmit.'
            : (answer.replayed ? 'Previously submitted correction confirmed.' : 'Corrections sent to supervisor for review.') + ' Closeout remains on rework HOLD.';
          state.crewError = '';
        } finally { state.crewPendingAction = ''; renderMobileCrewApp(); }
        await loadMobileCrewContext(true);
        return;
      }
      if (action === 'start_visit' || action === 'finish_visit') {
        if (state.crewPendingAction) return;
        if (navigator.onLine === false) throw new Error('Start/Finish needs an online server acknowledgement.');
        if (!crewApi()?.mobileProductionTransition) throw new Error('Production transition service is unavailable.');
        const dispatchId = row?.dispatch?.id || '';
        const sessionId = row?.latest_session?.id || '';
        if (!workOrderId || !dispatchId) throw new Error('An assigned work order and dispatch are required.');
        if (action === 'finish_visit' && !sessionId) throw new Error('Refresh the server session before finishing.');
        if (action === 'start_visit' && row?.latest_session?.session_status === 'in_progress')
          throw new Error('This visit is already started; refresh before another action.');
        const transition = action === 'start_visit' ? 'start' : 'finish';
        let completionNote = '';
        if (transition === 'finish') {
          const note = window.prompt('Completion / production note (optional):','');
          if (note === null) return;
          completionNote = note.trim();
        }
        const retryKey = [transition,workOrderId,dispatchId,sessionId].join(':');
        const intentKey = state.crewIntentKeys[retryKey] ||
          (globalThis.crypto?.randomUUID?.() || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
            const n = Math.floor(Math.random()*16); return (c==='x'?n:(n&3|8)).toString(16);
          }));
        state.crewIntentKeys[retryKey] = intentKey;
        state.crewPendingAction = transition + ':' + dispatchId;
        state.crewActionStatus = 'Saving ' + transition + '… Please do not repeat the action.';
        renderMobileCrewApp();
        try {
          const answer = await crewApi().mobileProductionTransition({
            transition, intent_key:intentKey,work_order_id:workOrderId,
            dispatch_schedule_item_id:dispatchId,session_id:sessionId || null,
            completion_note:completionNote
          });
          if (!answer?.ok || !answer.session_id ||
              answer.session_status !== (transition === 'start' ? 'in_progress' : 'completed'))
            throw new Error(answer?.error || 'Server did not confirm the expected session state.');
          delete state.crewIntentKeys[retryKey];
          state.crewAcknowledgement = {session_id:answer.session_id,transition,work_order_id:workOrderId};
          state.crewActionStatus = (answer.replayed ? 'Confirmed prior save: ' : 'Saved: ') +
            (transition === 'start' ? 'visit started' : 'visit completed') +
            '. Session ' + answer.session_id + '. ' +
            (transition === 'finish' ? 'Completion note is linked to the session; use Execution Proof for supporting evidence.' : 'Production quantities and proof can be linked to this session.');
          state.crewError = '';
        } catch (error) {
          state.crewActionStatus = 'Not confirmed: ' + (error?.message || 'Unknown error') +
            '. Retry the same action; the original action key is retained.';
          state.crewError = error?.message || 'Start/Finish not acknowledged.';
          return;
        } finally {
          state.crewPendingAction = '';
          renderMobileCrewApp();
        }
        await loadMobileCrewContext(true);
        return;
      } else if (action === 'quantity') {
        if (!row?.latest_session?.id) throw new Error('Start the visit before recording production quantity.');
        const metric = window.prompt('What did we measure? (example: Mowing area, Mulch installed)','');
        if (!metric) return;
        const actual = window.prompt('Actual quantity','0');
        if (actual === null) return;
        const unit = window.prompt('Unit (example: sq ft, bags, loads, each)','') || '';
        await crewOperation({ action:'landscape_production_quantity_save', job_session_id:row.latest_session.id, record_type:'production', activity_type:'other', metric_label:metric, actual_quantity:Number(actual || 0), unit_label:unit, is_active:true });
      } else if (action === 'live_update') {
        const message = window.prompt('Staff live update','');
        if (!message) return;
        await crewOperation({ action:'work_order_live_update_create', work_order_id:workOrderId, job_session_id:row?.latest_session?.id || null, visibility:'staff', update_type:'progress', title:'Mobile field update', message, occurred_at:new Date().toISOString(), customer_notification_requested:false });
      } else if (action === 'execution_proof') {
        const notes = window.prompt('Execution proof notes','');
        if (!notes) return;
        await crewOperation({ action:'work_order_execution_proof_submit', work_order_id:workOrderId, job_session_id:row?.latest_session?.id || null, dispatch_schedule_item_id:row?.dispatch?.id || null, proof_type:'progress', title:'Mobile execution proof', staff_notes:notes, customer_visible:false, occurred_at:new Date().toISOString(), asset_ids:[] });
      } else if (action === 'deficiency') {
        const message = window.prompt('Describe deficiency, rework or follow-up needed','');
        if (!message) return;
        await crewOperation({ action:'work_order_live_update_create', work_order_id:workOrderId, job_session_id:row?.latest_session?.id || null, visibility:'staff', update_type:'deficiency', title:'Deficiency / rework', message, occurred_at:new Date().toISOString(), customer_notification_requested:false });
      } else if (action === 'closeout') {
        if (!state.crewContext?.capabilities?.closeout_request) throw new Error('Closeout request permission is required.');
        const reviewPrompts = crewCloseoutGuidance(row).filter((item) => ['attention','review'].includes(item.kind));
        if (reviewPrompts.length) {
          const message = 'Review before requesting closeout:\n' + reviewPrompts.map((item) => '• ' + item.title + ': ' + item.note).join('\n') +
            '\n\nThese are advisory prompts, not approval. The server still validates the request. Continue to enter a customer-safe summary?';
          if (!window.confirm(message)) {
            const key = crewAssignmentKey(row);
            if (key) state.crewCloseoutOpen[key] = true;
            state.crewActionStatus = 'Closeout was not submitted. Review the guided items and refresh server status before trying again.';
            renderMobileCrewApp();
            return;
          }
        }
        const summary = window.prompt('Customer-safe closeout summary','');
        if (!summary) return;
        await crewOperation({ action:'work_order_closeout_submit', work_order_id:workOrderId, customer_summary:summary, staff_closeout_notes:'Submitted from Mobile Crew App v2.', invoice_ready_requested:false, review_request_requested:false, before_asset_ids:[], after_asset_ids:[] });
      }
      state.crewError = '';
      await loadMobileCrewContext(true);
    } catch (error) {
      state.crewError = error?.message || 'Field action failed.';
      renderMobileCrewApp();
    }
  }

  function renderJobsSyncHealth() {
    const jobs = document.getElementById('jobs');
    if (!jobs) return;
    let panel = document.getElementById('jobsSyncHealth');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'jobsSyncHealth';
      panel.className = 'field-sync-health jobs-sync-health';
      const heading = jobs.querySelector('.section-heading');
      heading?.insertAdjacentElement('afterend', panel);
    }
    const snapshot = syncSnapshot();
    panel.dataset.syncState = syncState(snapshot);
    panel.innerHTML = `<div class="field-sync-health-head"><strong>Jobs sync state</strong><span class="field-sync-state">${syncLabel(snapshot)}</span></div><p class="field-sync-note">${snapshot.conflicts ? 'Review conflicts before retrying queued job/admin actions. Server and local copies are not replaced automatically.' : snapshot.online ? 'Use the desktop filters below for review only; filtering never changes job records.' : 'Jobs shown from the current page may be stale while offline. Local drafts/outbox items remain separate until confirmed by the server.'}</p>`;
  }

  function ensureJobsDesktopWorkbench() {
    ensureReliabilityStyles();
    const jobs = document.getElementById('jobs');
    const table = document.getElementById('job_list_table');
    if (!jobs || !table) return;
    jobs.dataset.desktopWorkbenchReady = '1';
    let workbench = document.getElementById('jobsDesktopWorkbench');
    if (!workbench) {
      workbench = document.createElement('div');
      workbench.id = 'jobsDesktopWorkbench';
      workbench.className = 'jobs-desktop-workbench';
      workbench.innerHTML = `
        <label>Find jobs<input class="job-workbench-search" type="search" placeholder="Code, client, invoice, job name…" autocomplete="off"></label>
        <label>Status<select class="job-workbench-status"><option value="all">All statuses</option></select></label>
        <div class="job-workbench-result" aria-live="polite">0 jobs shown</div>
        <button class="secondary job-workbench-clear" type="button">Clear filters</button>`;
      const tableWrap = table.closest('.table-scroll') || table.parentElement;
      tableWrap?.insertAdjacentElement('beforebegin', workbench);
      const search = workbench.querySelector('.job-workbench-search');
      const status = workbench.querySelector('.job-workbench-status');
      search?.addEventListener('input', applyJobsWorkbenchFilter);
      status?.addEventListener('change', applyJobsWorkbenchFilter);
      workbench.querySelector('.job-workbench-clear')?.addEventListener('click', () => {
        if (search) search.value = '';
        if (status) status.value = 'all';
        applyJobsWorkbenchFilter();
        search?.focus();
      });
    }
    const select = workbench.querySelector('.job-workbench-status');
    refreshJobStatusOptions(select);
    applyJobsWorkbenchFilter();
    renderJobsSyncHealth();

    const body = table.tBodies?.[0];
    if (body && !state.jobsObserver) {
      state.jobsObserver = new MutationObserver(() => {
        refreshJobStatusOptions(document.querySelector('#jobsDesktopWorkbench .job-workbench-status'));
        applyJobsWorkbenchFilter();
      });
      state.jobsObserver.observe(body, { childList: true, subtree: true, characterData: true });
    }
  }

  function render() {
    ensureReliabilityStyles();
    const grid = document.getElementById('mobileTodayGrid');
    const snapshot = syncSnapshot();
    const renderKey = JSON.stringify({ role: currentRole(), ...snapshot });
    if (grid) {
      if (state.lastRenderKey !== renderKey || !grid.innerHTML.trim()) {
        state.lastRenderKey = renderKey;
        grid.innerHTML = visibleCards().map(renderCard).join('') || '<div class="notice">No Today actions are available for this role yet.</div>';
        grid.querySelectorAll('[data-mobile-today-link]').forEach((link) => {
          link.addEventListener('click', (event) => {
            event.preventDefault();
            const href = link.getAttribute('href') || '#today';
            router()?.showSection?.(href.slice(1));
          });
        });
      }
    }
    updateStatus();
    renderSyncHealth();
    renderInstallCard();
    renderMobileCrewApp();
    ensureJobsDesktopWorkbench();
    document.dispatchEvent(new CustomEvent('ywi:mobile-today-rendered', {
      detail: { role: currentRole(), outbox_count: snapshot.forms, action_count: snapshot.actions, conflict_count: snapshot.conflicts }
    }));
  }

  function bind() {
    if (state.bound) return;
    state.bound = true;
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      state.deferredInstallPrompt = event;
      renderInstallCard();
    });
    window.addEventListener('online', () => { render(); loadMobileCrewContext(true); });
    window.addEventListener('offline', render);
    document.addEventListener('ywi:auth-changed', () => {
      state.crewAuthEpoch += 1;
      protectionReceipts611.clear();
      for (const draft of Object.values(state.crewPhotoDrafts)) for (const item of draft.files||[]) try{URL.revokeObjectURL(item.url);}catch{}
      state.crewPhotoDrafts=Object.create(null);state.crewPhotoReview=Object.create(null);state.crewReworkHistory=Object.create(null);
      state.crewContext=null; state.crewLoadedAt=0; state.crewLoading=false;
      state.crewTab='route'; state.crewSearch=''; state.crewSiteCautionsOnly=false;
      state.crewPrepByAssignment=Object.create(null); state.crewDetailsOpen=Object.create(null); state.crewCloseoutOpen=Object.create(null);
      render(); loadMobileCrewContext(true);
    });
    document.addEventListener('ywi:route-shown', (event) => {
      render();
      if (String(event?.detail?.allowed || event?.detail?.section || '') === 'today' && authState().isAuthenticated) loadMobileCrewContext(false);
    });
    document.addEventListener('ywi:mobile-badges-updated', render);
    document.addEventListener('ywi:mobile-drafts-updated', render);
    document.addEventListener('ywi:outbox-changed', render);
    document.addEventListener('ywi:conflict-recovery', render);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      render();
      if (document.getElementById('today') && authState().isAuthenticated) loadMobileCrewContext(false);
    });
    window.setInterval(render, 30000);
    render();
    if (authState().isAuthenticated) loadMobileCrewContext(false);
  }

  window.YWIMobileToday = {
    bind, render, countOutboxItems, countActionItems, countConflictItems, countDraftForms,
    syncSnapshot, mobileReliabilityEvidence, mobileReliabilityEvidenceMarkup, deviceSafeReliabilityMarkup, applyJobsWorkbenchFilter, ensureJobsDesktopWorkbench, loadMobileCrewContext, renderMobileCrewApp, renderConflictRecovery, crewVisibleRows, crewAssignmentKey, crewPrepCount, crewDetailsMarkup, crewCloseoutGuidance, crewCloseoutMarkup, crewReworkRequired, crewCorrectionProof, crewReworkMarkup,
    crewPhotoDraftKey, crewPhotoDraft, persistCrewPhotoDraft, discardCrewPhotoDraft, crewPhotoEditorMarkup,
    reliabilityReleaseHistory: () => MOBILE_RELIABILITY_RELEASE_HISTORY.map((row) => ({ ...row }))
  };
  document.addEventListener('DOMContentLoaded', bind);
})();
