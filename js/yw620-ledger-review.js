/* YW620 owner-only private ledger review. */
(()=>{'use strict';
const C='03bcf48e-a4f5-4427-9aba-b0f91f39b16b',el=(t,v)=>{const n=document.createElement(t);if(v!==undefined)n.textContent=String(v);return n;};
const money=v=>v!==null&&v!==''&&Number.isFinite(Number(v))?Number(v).toLocaleString('en-CA',{style:'currency',currency:'CAD'}):'not recorded';
function mount(host,{getClient,allowed,companyId}){
 const refresh=el('button','Reconcile simulated ledger'),status=el('p'),result=el('div');refresh.type='button';status.setAttribute('role','status');
 host.replaceChildren(el('h3','General ledger, taxation and bank reconciliation — private simulation'),el('p','Uploaded fictional journals only. Tax results are fixture calculations, not a filing. Bank statements were generated from the same ledger, not independently obtained from a bank.'),refresh,status,result);
 let epoch=0;function reset(){epoch++;refresh.disabled=false;result.replaceChildren();status.textContent='Reconcile the uploaded source records.';}
 const table=(heading,columns,rows)=>{const section=el('section'),t=el('table'),head=el('thead'),tr=el('tr');section.append(el('h4',heading));for(const [label] of columns){const th=el('th',label);th.scope='col';tr.append(th);}head.append(tr);t.append(head);const body=el('tbody');for(const row of rows){const line=el('tr');for(const [,key,amount] of columns)line.append(el('td',amount?money(row[key]):row[key]??'not recorded'));body.append(line);}t.append(body);section.append(t);result.append(section);};
 refresh.addEventListener('click',async()=>{const g=++epoch;refresh.disabled=true;result.replaceChildren();status.textContent='Reconciling source records…';const active=()=>g===epoch&&allowed()&&companyId()===C&&host.isConnected;
 try{const sb=getClient();if(!active()||!sb?.auth?.getUser||!sb?.rpc)throw Error('Verified owner required');const u=await sb.auth.getUser();if(!active())return;if(u.error||!u.data?.user?.id)throw Error('Session unavailable');const r=await sb.rpc('ywi_620_demo_ledger_review');if(!active())return;const d=r.data;if(r.error||d?.state!=='private_ledger_review'||d.company_id!==C||d.posting_authorized!==false||d.external_actions_authorized!==false||d.tax_filing_authorized!==false||d.independent_bank_verified!==false||!['journal_count','line_count','journal_errors','account_errors','tax_errors','bank_errors','bank_line_count'].every(k=>Number.isSafeInteger(d[k])&&d[k]>=0)||!['accounts','tax_periods','bank_periods'].every(k=>Array.isArray(d[k])&&d[k].length<=100))throw Error(r.error?.message||'Invalid ledger evidence');
 result.append(el('p',d.journal_count+' journals · '+d.line_count+' lines · Debits '+money(d.debits_cad)+' · Credits '+money(d.credits_cad)),el('p','Journal discrepancies: '+d.journal_errors+' · Accounts: '+d.account_errors+' · Tax: '+d.tax_errors+' · Bank: '+d.bank_errors));
 table('Trial balance',[['Account','code'],['Name','name'],['Calculated balance','balance',true],['Recorded balance','recorded',true]],d.accounts);
 table('Fixture tax periods',[['Period','period'],['Output tax','output_tax',true],['Input tax','input_tax',true],['Net tax','net_tax',true]],d.tax_periods);
 table('Ledger-derived bank reconciliation',[['Period','period'],['Opening','opening',true],['Movement','movement',true],['Ending','ledger_ending',true],['Difference','difference',true]],d.bank_periods);
 status.textContent=(d.journal_errors+d.account_errors+d.tax_errors+d.bank_errors>0?'HOLD · Source discrepancies require review.':d.journal_count>0&&d.accounts.length>0?'Fixture arithmetic reconciles.':'No source evidence.')+' No tax filing, independent bank verification or live posting.';
 }catch(e){if(g===epoch){result.replaceChildren();status.textContent='HOLD · '+String(e.message||'Review unavailable');}}finally{if(g===epoch)refresh.disabled=false;}});
 reset();return {reset};
}
window.YW620Ledger={mount};
})();
