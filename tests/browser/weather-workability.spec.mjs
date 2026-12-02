import { test, expect } from '@playwright/test';import fs from 'node:fs';import path from 'node:path';
const source=fs.readFileSync(path.join(process.cwd(),'js/admin-weather-workability-ui.js'),'utf8');
async function boot(page){await page.setContent('<!doctype html><html><body><section id="admin"></section></body></html>');await page.evaluate(()=>{window.__wk342=[];const data={ok:true,workability_rules:[{id:'r1',rule_name:'Freezing rain / ice review',service_context:'snow_clearing_removal',season_context:'winter',condition_type:'freezing_rain_ice',guidance_level:'restriction',operator_guidance:'Review traction and treatment plan.'}],workability_queue:[{id:'o1',observation_code:'WK-1',service_date:'2026-12-01',service_context:'snow_clearing_removal',season_context:'winter',site_name:'Snow Site',weather_condition:'Freezing rain and snow',rain_state:'light',ground_state:'icy',freezing_rain_ice_state:'observed',lightning_storm_state:'none',workability_queue_status:'decision_required'}],workability_guidance:[{observation_id:'o1',rule_name:'Freezing rain / ice review',guidance_level:'restriction',operator_guidance:'Review traction and treatment plan.'}],workability_decisions:[],workability_dispatch:[{id:'d1',work_order_number:'WO-1',scheduled_start:'2026-12-01T06:00:00Z'}],workability_properties:[{id:'s1',site_name:'Snow Site',city:'Tillsonburg'}],workability_agreements:[],workability_routes:[{route_id:'rt1',route_name:'Winter Route',season_context:'winter'}],workability_hse_packets:[]};window.YWIAPI={loadAdminDirectory:async(q)=>{window.__wk342.push({kind:'load',q});return structuredClone(data);},manageOperations:async(q)=>{window.__wk342.push({kind:'manage',q});return {ok:true,record:{id:q.action==='workability_decision_save'?'dec1':(q.action==='workability_observation_save'?'o2':'x1'),...q},schedule_mutated:false,customer_notified:false};}};});await page.addScriptTag({content:source});await page.evaluate(()=>window.YWIWeatherWorkabilityUI.mount({api:window.YWIAPI}));}
test('Build 342 renders four-season supervisor workability controls',async({page})=>{await boot(page);const panel=page.locator('#weatherWorkability342');await expect(panel).toHaveAttribute('data-admin-hub-groups','operations');await expect(panel).toContainText('Four-season Ontario model');await expect(panel).toContainText('winter snow clearing/removal');await expect(panel).toContainText('Freezing rain / ice review');await expect(panel).toContainText('Decision boundary');});
test('Build 342 records winter observation without automatic decision',async({page})=>{await boot(page);await page.fill('#wk342Date','2026-12-01');await page.selectOption('#wk342Service','snow_clearing_removal');await page.selectOption('#wk342Season','winter');await page.selectOption('#wk342Property','s1');await page.selectOption('#wk342Dispatch','d1');await page.selectOption('#wk342Route','rt1');await page.fill('#wk342Weather','Snow with freezing rain');await page.check('[data-wk-tag="snowfall"]');await page.check('[data-wk-tag="freezing_rain_ice"]');await page.click('#wk342SaveObservation');await expect.poll(async()=>page.evaluate(()=>window.__wk342.filter(x=>x.kind==='manage').length)).toBeGreaterThan(0);const calls=await page.evaluate(()=>window.__wk342.filter(x=>x.kind==='manage').map(x=>x.q));expect(calls.some(x=>x.action==='workability_observation_save'&&x.service_context==='snow_clearing_removal'&&x.condition_tags.includes('freezing_rain_ice'))).toBeTruthy();expect(calls.some(x=>x.action==='dispatch_schedule'||x.action==='recurring_service_visit_event')).toBeFalsy();});
test('Build 342 reschedule decision stays pending operator dispatch',async({page})=>{await boot(page);await page.selectOption('#wk342Decision','reschedule');await page.fill('#wk342Reason','Freezing rain requires a later operator-reviewed window.');await page.fill('#wk342Start','2026-12-01T10:00');await page.fill('#wk342End','2026-12-01T12:00');await page.selectOption('#wk342Notify','ready');await page.click('#wk342SaveDecision');await expect.poll(async()=>page.evaluate(()=>window.__wk342.filter(x=>x.kind==='manage').length)).toBeGreaterThan(0);const calls=await page.evaluate(()=>window.__wk342.filter(x=>x.kind==='manage').map(x=>x.q));expect(calls.some(x=>x.action==='workability_decision_save'&&x.decision_state==='reschedule')).toBeTruthy();expect(calls.some(x=>x.action==='dispatch_schedule'||x.action==='recurring_service_visit_event'||x.action==='notification_send')).toBeFalsy();});
test('YW609 recorded evidence is advisory and winter restrictions are never cleared',async({page})=>{
  await boot(page);
  await expect(page.locator('#yw609Plan')).toContainText('restriction review');
  await expect(page.locator('#yw609Plan')).toContainText('older-than-six-hour evidence');
  await expect(page.locator('#yw609Plan')).toContainText('fire lanes');
  await expect(page.locator('#yw609Plan')).toContainText('This advisory cannot clear it');
  expect(await page.evaluate(()=>window.__wk342.filter(x=>x.kind==='manage').length)).toBe(0);
});
test('YW609 freshness, absent metrics, exact observation and seasonal boundaries',async({page})=>{
  await boot(page);
  const cases=await page.evaluate(()=>{
    const assess=window.YWIWeatherWorkabilityUI.yw609Plan;
    const now=Date.parse('2026-12-02T14:00:00Z');
    const row={id:'same',observed_at:'2026-12-02T13:00:00Z',service_date:'2026-12-02',observation_source:'supervisor',temperature_c:0,snowfall_cm:null,service_context:'snow_clearing_removal',season_context:'winter'};
    return {
      current:assess(row,[],now),
      stale:assess({...row,observed_at:'2026-12-01T13:00:00Z'},[],now),
      future:assess({...row,observed_at:'2026-12-02T14:01:00Z'},[],now),
      wrongDate:assess({...row,service_date:'2026-12-03'},[],now),
      missing:assess(null,[],now),
      hold:assess({...row,decision_state:'blocked'},[],now),
      matching:assess(row,[{observation_id:'same',guidance_level:'restriction'}],now),
      foreign:assess(row,[{observation_id:'other',guidance_level:'restriction'}],now),
      summer:assess({...row,service_context:'mowing_landscaping',season_context:'spring_summer',ground_state:'saturated'},[],now),
      specialty:assess({...row,service_context:'general_outdoor',season_context:'fall'},[],now)
    };
  });
  expect(cases.current.state).toBe('REVIEW_REQUIRED');
  expect(cases.current.metrics).toContainEqual(['Temperature (°C)',0]);
  expect(cases.current.metrics).toContainEqual(['Snowfall (cm)',null]);
  for(const k of ['stale','future','wrongDate'])expect(cases[k].state).toBe('EVIDENCE_MISSING_OR_STALE');
  expect(cases.missing.state).toBe('EVIDENCE_MISSING');
  expect(cases.hold.state).toBe('RESTRICTION_REVIEW');
  expect(cases.matching.state).toBe('RESTRICTION_REVIEW');
  expect(cases.foreign.state).toBe('REVIEW_REQUIRED');
  expect(cases.summer.state).toBe('RESTRICTION_REVIEW');
  expect(cases.summer.actions.join(' ')).toContain('turf');
  expect(cases.specialty.actions.join(' ')).toContain('septic');
  expect(cases.specialty.actions.join(' ')).toContain('Autumn');
});
