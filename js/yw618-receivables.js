/* YW618 private simulation only; no payment or reminder delivery. */
(()=>{'use strict';
const C='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
const el=(t,v)=>{const n=document.createElement(t);if(v!==undefined)n.textContent=String(v);return n;};
const money=n=>Number.isSafeInteger(n)&&n>=0?(n/100).toFixed(2)+' CAD':'invalid amount';
const cents=s=>{if(!/^\d{1,8}(\.\d{1,2})?$/.test(s))throw Error('Enter a nonnegative amount with at most two decimals');const [a,b='']=s.split('.');return Number(a)*100+Number(b.padEnd(2,'0'));};
function mount(host,{getClient,allowed,companyId}){
 const refresh=el('button','Refresh simulated receivables'),select=el('select'),review=el('button','Review selected invoice'),status=el('p'),out=el('div');
 const search=el('input'),only=el('input'),filter=el('label'),matches=el('span');
 search.type='search';search.autocomplete='off';search.placeholder='Invoice or customer reference';
 search.setAttribute('aria-label','Search simulated invoices by invoice or customer reference');
 only.type='checkbox';filter.append(only,el('span','Disputed invoices only'));
 matches.setAttribute('aria-live','polite');
 select.setAttribute('aria-label','Simulated receivable invoice');status.setAttribute('role','status');refresh.type=review.type='button';
 host.replaceChildren(el('h3','Disputed invoice lines and receivables — private simulation'),el('p','Review the staged invoice balances, aging and disputed amounts. Source disputes are invoice-level only. An explicitly confirmed simulated line allocation is not a customer decision, a credit, a payment or a real reminder.'),refresh,search,filter,matches,select,review,status,out);
 const roster=new Map();
 let epoch=0,busy=false;
 const active=g=>g===epoch&&allowed()&&companyId()===C&&host.isConnected;
 function controls(){search.disabled=only.disabled=busy||!roster.size;refresh.disabled=select.disabled=busy;review.disabled=busy||!select.value;}
 function reset(){roster.clear();search.value='';only.checked=false;matches.textContent='';epoch++;busy=false;select.replaceChildren(new Option('Choose original invoice',''));out.replaceChildren();status.textContent='Refresh private receivables to begin.';controls();}
 async function request(g,name,args){const sb=getClient();if(!active(g)||!sb?.rpc||!sb?.auth?.getUser)throw Error('Rosevear Landscaping owner required');const u=await sb.auth.getUser();if(!active(g)||u.error||!u.data?.user?.id)throw Error('Session unavailable');const r=await sb.rpc(name,args);if(!active(g))throw Error('Workspace changed');const d=r.data;if(r.error||d?.company_id!==C||d.posting_authorized!==false||d.external_actions_authorized!==false)throw Error(r.error?.message||'Invalid private receipt');return d;}
 function run(fn){if(busy)return;const g=++epoch;busy=true;controls();Promise.resolve().then(()=>fn(g)).catch(e=>{if(active(g))status.textContent='HOLD · '+String(e.message||'Review unavailable');}).finally(()=>{if(g===epoch){busy=false;controls();}});}
 const amounts=(d,keys)=>keys.every(k=>Number.isSafeInteger(d[k])&&d[k]>=0);
 const unique=(rows,key)=>rows.every(x=>typeof x?.[key]==='string'&&x[key].trim())&&new Set(rows.map(x=>x[key])).size===rows.length;
 const sum=(rows,key)=>rows.reduce((total,x)=>total+x[key],0);
 function verifyAllocation(rows,lines,total){
  const caps=new Map(lines.map(x=>[x.line_ref,x.simulated_gross_cap_cents]));
  if(!Array.isArray(rows)||!rows.length||rows.length>lines.length||!unique(rows,'line_ref')||
     rows.some(x=>!caps.has(x.line_ref)||!amounts(x,['amount_cents'])||!x.amount_cents||x.amount_cents>caps.get(x.line_ref))||
     sum(rows,'amount_cents')!==total)throw Error('Invalid allocation or line limit exceeded');
 }
 refresh.addEventListener('click',()=>run(async g=>{roster.clear();search.value='';only.checked=false;matches.textContent='';out.replaceChildren();select.replaceChildren(new Option('Choose original invoice',''));const d=await request(g,'ywi_618_demo_receivables',{p_invoice:null});
 if(d.state!=='private_receivable_roster'||d.reminder_delivery_allowed!==false||d.discrepancies!==0||!Array.isArray(d.invoices)||d.invoices.length>500||d.invoice_count!==d.invoices.length||!amounts(d,['outstanding_cents','disputed_cents','undisputed_cents'])||d.outstanding_cents!==d.disputed_cents+d.undisputed_cents||d.invoices.some(x=>typeof x.customer_ref!=='string'||!x.customer_ref.trim()||x.customer_ref!==x.customer_ref.trim()||!/^RL-DEMO-INV-[0-9]{4}$/.test(x.invoice_ref)||!amounts(x,['balance_cents','disputed_cents'])||x.disputed_cents>x.balance_cents))throw Error('Receivable totals or roster do not reconcile');
 if(!unique(d.invoices,'invoice_ref')||sum(d.invoices,'balance_cents')!==d.outstanding_cents||
    sum(d.invoices,'disputed_cents')!==d.disputed_cents)throw Error('Invoice rows do not reconcile');
 out.append(el('p','Outstanding: '+money(d.outstanding_cents)+' · Disputed: '+money(d.disputed_cents)+' · Undisputed: '+money(d.undisputed_cents)));
 for(const row of d.invoices)roster.set(row.invoice_ref,row);
 renderOptions();
 status.textContent=d.invoice_count+' simulated invoices · all external reminders disabled.';}));
 function renderOptions(){
  const ref=select.value,query=search.value.trim().toLowerCase();
  const rows=[...roster.values()].filter(x=>(!only.checked||x.disputed_cents>0)&&
   (x.invoice_ref.toLowerCase().includes(query)||x.customer_ref.toLowerCase().includes(query)));
  select.replaceChildren(new Option('Choose original invoice',''));
  for(const x of rows.sort((a,b)=>b.disputed_cents-a.disputed_cents||a.invoice_ref.localeCompare(b.invoice_ref)))select.append(new Option(x.invoice_ref+' · '+x.customer_ref+' · balance '+money(x.balance_cents)+(x.disputed_cents?' · DISPUTED':''),x.invoice_ref));
  matches.textContent=rows.length+' of '+roster.size+' invoices';
  if(ref&&rows.some(x=>x.invoice_ref===ref))select.value=ref;
  else if(ref){out.replaceChildren();status.textContent='Selection cleared. Choose a matching invoice.';}
  controls();
 }
 function applyFilter(){
  if(!active(epoch)){reset();return;}
  if(!busy)renderOptions();
 }
 search.addEventListener('input',applyFilter);
 only.addEventListener('change',applyFilter);
 select.addEventListener('change',()=>{out.replaceChildren();status.textContent='Review selected original invoice.';controls();});
 review.addEventListener('click',()=>run(async g=>{out.replaceChildren();const ref=select.value,d=await request(g,'ywi_618_demo_receivables',{p_invoice:ref});
 if(d.state!=='private_receivable_review'||d.invoice_ref!==ref||d.reminder_delivery_allowed!==false||!amounts(d,['outstanding_cents','disputed_cents','undisputed_cents'])||d.outstanding_cents!==d.disputed_cents+d.undisputed_cents||!Array.isArray(d.lines)||d.lines.length>100||!Array.isArray(d.disputes)||d.tax_allocation_method!=='simulated_proportional_invoice_tax'||d.dispute_reminder_suppressed!==(d.disputed_cents>0))throw Error('Invalid invoice review');
 const selected=roster.get(ref);
 if(!selected||selected.customer_ref!==d.customer_ref||selected.balance_cents!==d.outstanding_cents||
    selected.disputed_cents!==d.disputed_cents)throw Error('Invoice changed. Refresh simulated receivables before review.');
 if(!unique(d.lines,'line_ref')||!unique(d.disputes,'dispute_ref')||
    d.lines.some(x=>!amounts(x,['subtotal_cents','simulated_gross_cap_cents']))||
    d.disputes.some(x=>!amounts(x,['disputed_cents']))||sum(d.disputes,'disputed_cents')!==d.disputed_cents)
   throw Error('Invoice lines or disputes do not reconcile');
 if(d.allocation!=null)verifyAllocation(d.allocation,d.lines,d.disputed_cents);
 const invoices=[...roster.values()].filter(x=>x.customer_ref===selected.customer_ref)
   .sort((a,b)=>a.invoice_ref.localeCompare(b.invoice_ref));
 const balance=sum(invoices,'balance_cents'),disputed=sum(invoices,'disputed_cents');
 const statement=el('details'),list=el('ul');
 statement.append(el('summary','Simulated payer statement · '+selected.customer_ref+' · '+invoices.length+' invoice(s)'),
   el('p','Private roster snapshot. No payment or delivery.'),
   el('p','Balance '+money(balance)+' · Disputed '+money(disputed)+' · Undisputed '+money(balance-disputed)));
 for(const row of invoices)list.append(el('li',row.invoice_ref+' · balance '+money(row.balance_cents)+
   ' · disputed '+money(row.disputed_cents)+' · undisputed '+money(row.balance_cents-row.disputed_cents)));
 statement.append(list);
 out.append(statement);
 out.append(el('h4',ref+' · '+d.customer_ref),el('p','Aging snapshot '+d.as_of+' · due '+d.due_on+' · '+d.aging_bucket),el('p','Outstanding: '+money(d.outstanding_cents)+' · Disputed: '+money(d.disputed_cents)+' · Undisputed payment preview: '+money(d.undisputed_cents)),el('p',d.dispute_reminder_suppressed?'Dispute reminder suppressed. No external delivery.':'No open source dispute. External delivery remains disabled.'));
 for(const x of d.disputes)out.append(el('p',x.dispute_ref+' · '+x.reason+' · '+money(x.disputed_cents)));
 const entries=[];for(const x of d.lines){if(!amounts(x,['subtotal_cents','simulated_gross_cap_cents']))throw Error('Invalid line capacity');const row=el('div'),label=el('label'),input=el('input');input.type='text';input.inputMode='decimal';input.value='0.00';input.setAttribute('aria-label','Allocation '+x.line_ref);label.append(el('span',x.line_ref+' · '+x.description+' · simulated gross cap '+money(x.simulated_gross_cap_cents)),input);row.append(label);out.append(row);entries.push({x,input});if(d.allocation){const a=d.allocation.find(a=>a.line_ref===x.line_ref);input.value=((a?.amount_cents||0)/100).toFixed(2);input.disabled=true;}}
 if(d.allocation){status.textContent='Existing immutable simulated allocation recorded. No real customer approval.';return;}
 if(d.disputed_cents===0){for(const e of entries)e.input.disabled=true;status.textContent='No open dispute to allocate.';return;}
 const label=el('label'),confirm=el('input'),save=el('button','Record simulated line allocation');confirm.type='checkbox';confirm.setAttribute('aria-label','Confirm simulated dispute allocation');label.append(confirm,el('span','Confirm simulation only; no real customer decision'));save.type='button';out.append(label,save);
 save.addEventListener('click',()=>run(async h=>{if(!confirm.checked)throw Error('Explicit simulated allocation required');const allocations=entries.map(({x,input})=>({line_ref:x.line_ref,amount_cents:cents(input.value.trim())})).filter(x=>x.amount_cents>0);if(allocations.reduce((s,x)=>s+x.amount_cents,0)!==d.disputed_cents)throw Error('Allocation must equal original disputed amount');verifyAllocation(allocations,d.lines,d.disputed_cents);const r=await request(h,'ywi_618_allocate_demo_dispute',{p_invoice:ref,p_allocations:allocations,p_confirm_simulation:true});if(r.state!=='simulated_dispute_allocation'||r.invoice_ref!==ref||!Array.isArray(r.allocations))throw Error('Invalid allocation receipt');verifyAllocation(r.allocations,d.lines,d.disputed_cents);
 const saved=new Map(r.allocations.map(x=>[x.line_ref,x.amount_cents]));
 if(allocations.some(x=>saved.get(x.line_ref)!==x.amount_cents))throw Error('Allocation receipt differs from request. Refresh before retrying.');
 for(const e of entries){e.input.value=((saved.get(e.x.line_ref)||0)/100).toFixed(2);e.input.disabled=true;}confirm.disabled=save.disabled=true;status.textContent='Simulated line allocation recorded. No payment, credit or reminder delivered.';}));
 status.textContent='Review original invoice lines; tax caps are simulated, not original line tax.';}));
 reset();return {reset};
}
window.YW618Receivables={mount};
})();
