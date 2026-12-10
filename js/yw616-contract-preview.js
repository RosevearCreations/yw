/* YW616: scoped recurring service review and hypothetical progress plan. */
(()=>{'use strict';
const el=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);return n;};
const input=(type,label)=>{const n=el('input');n.type=type;n.setAttribute('aria-label',label);return n;};
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v);
const cents=v=>{if(!/^\d{1,8}(\.\d{1,2})?$/.test(v))throw Error('Enter a positive amount with no more than two decimal places');const [a,b='']=v.split('.');const n=Number(a)*100+Number(b.padEnd(2,'0'));if(!Number.isSafeInteger(n)||n<1||n>1000000000)throw Error('Amount outside draft range');return n;};
const groups=[['visits','Recurring visit preview',['original_date','effective_date','visit_state','event_type','workability_state','billing_authorized']],['documents','Existing contract records',['document_number','document_status','effective_date','expiry_date','signature_recorded']],['deposits','Existing deposit evidence',['requested_amount','currency_code','deposit_status','paid_amount']],['invoices','Existing agreement invoices',['invoice_number','invoice_status','invoice_date','total_amount','balance_due']]];
function mount(host,{getClient,allowed,companyId}){
 const status=el('p'),agreements=el('select'),refresh=el('button','Refresh recurring contracts'),more=el('button','Load more recurring contracts'),review=el('button','Preview contract and visits'),result=el('div');
 const from=input('date','Visit preview start'),to=input('date','Visit preview end'),target=input('text','Hypothetical progress target'),rows=el('div'),add=el('button','Add milestone'),plan=el('button','Validate progress allocation');
 agreements.setAttribute('aria-label','Recurring contract');status.setAttribute('role','status');for(const b of [refresh,more,review,add,plan])b.type='button';
 const wrap=(label,n)=>{const d=el('label');d.append(el('span',label),n);return d;};
 const planBox=el('section');planBox.append(el('h4','Hypothetical progress billing allocation'),el('p','Use the agreed currency. This is an unsaved calculation only: it does not approve milestone completion, issue invoices, apply deposits or renew contracts.'),wrap('Target amount',target),rows,add,plan);
 host.replaceChildren(el('h3','Recurring contracts and progress billing'),el('p','Read existing company agreements and preview recorded recurrence, hold, cancellation and makeup rules. Two-factor owner session required. No scheduler, payment, invoice, renewal or notification is triggered.'),refresh,more,agreements,wrap('Preview from',from),wrap('Preview through',to),review,planBox,status,result);
 let epoch=0,busy=false,actor=null,company=null,cursor=null,entries=[];
 function addRow(){if(entries.length>=24)return;const row=el('div'),day=input('date','Milestone date'),label=input('text','Milestone description'),amount=input('text','Milestone amount'),remove=el('button','Remove milestone');label.maxLength=100;remove.type='button';row.append(wrap('Date',day),wrap('Description',label),wrap('Amount',amount),remove);const item={row,day,label,amount};entries.push(item);rows.append(row);remove.addEventListener('click',()=>{entries=entries.filter(x=>x!==item);row.remove();});}
 const fmt=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 function reset(){epoch++;busy=false;actor=null;company=null;cursor=null;agreements.replaceChildren(new Option('Choose linked agreement',''));more.hidden=true;refresh.disabled=more.disabled=false;review.disabled=plan.disabled=true;result.replaceChildren();target.value='';entries=[];rows.replaceChildren();addRow();const d=new Date();from.value=fmt(d);d.setDate(d.getDate()+30);to.value=fmt(d);status.textContent='Refresh authorized agreements to begin.';}
 function clear(){epoch++;busy=false;result.replaceChildren();refresh.disabled=more.disabled=false;review.disabled=plan.disabled=!agreements.value;}
 async function load(id,append=false,withPlan=false){
  if(busy)return;
  const g=++epoch,c=companyId();busy=true;refresh.disabled=more.disabled=review.disabled=plan.disabled=true;result.replaceChildren();
  const active=()=>g===epoch&&allowed()&&companyId()===c&&host.isConnected&&(!id||agreements.value===id);
  try{
   const sb=getClient();if(!allowed()||!uuid(c)||!sb?.auth?.getUser||!sb?.rpc)throw Error('Verified company owner required');
   const u=await sb.auth.getUser();if(!active())return;if(u.error||!uuid(u.data?.user?.id))throw Error('Verify signed-in account');
   if(actor&&(actor!==u.data.user.id||company!==c))throw Error('Workspace changed; refresh');
   actor=u.data.user.id;company=c;
   let draft=null;
   if(id&&(!date(from.value)||!date(to.value)||to.value<from.value))throw Error('Choose a valid date range');
   if(withPlan){if(!entries.length)throw Error('Add at least one milestone');draft={target_cents:cents(target.value.trim()),milestones:entries.map(x=>{if(!date(x.day.value)||!x.label.value.trim())throw Error('Every milestone needs a date and description');return {date:x.day.value,label:x.label.value.trim(),amount_cents:cents(x.amount.value.trim())};})};}
   const r=await sb.rpc('ywi_616_owner_contract_preview',{p_company:c,p_agreement:id||null,p_after:append?cursor:null,p_from:from.value,p_to:to.value,p_plan:draft});
   if(!active())return;
   const d=r.data;if(r.error||d?.company_id!==c||d.posting_authorized!==false||d.external_actions_authorized!==false)throw Error(r.error?.message||'Invalid agreement receipt');
   if(!id){
    if(d.state!=='choose_agreement'||!Array.isArray(d.agreements)||d.agreements.length>100||d.agreements.some(x=>!uuid(x.id))||(d.next_cursor!=null&&(!uuid(d.next_cursor)||d.next_cursor===cursor)))throw Error('Invalid agreement roster');
    if(!append)agreements.replaceChildren(new Option('Choose linked agreement',''));
    const known=new Set(Array.from(agreements.options,o=>o.value));for(const x of d.agreements){if(!known.has(x.id)){agreements.append(new Option(x.agreement_code+' · '+x.service_name+' · '+x.agreement_status,x.id));known.add(x.id);}}
    cursor=d.next_cursor||null;more.hidden=!cursor;status.textContent=(agreements.options.length-1)+' original company agreement(s) loaded.';return;
   }
   if(d.state!=='contract_preview'||d.agreement_id!==id||d.renewal_authorized!==false||d.acceptance_certified!==false||!d.agreement||!groups.every(([k])=>Array.isArray(d[k])&&d[k].length<=100)||d.visits.some(x=>x.billing_authorized!==false))throw Error('Invalid contract preview');
   if(withPlan){const p=d.progress_preview;if(!p||p.draft_only!==true||p.target_cents!==draft.target_cents||p.allocated_cents!==draft.target_cents||!Array.isArray(p.milestones)||p.milestones.length!==draft.milestones.length||p.milestones.some(x=>x.billing_authorized!==false||!Number.isSafeInteger(x.amount_cents)||x.amount_cents<1)||p.milestones.reduce((s,x)=>s+x.amount_cents,0)!==draft.target_cents)throw Error('Invalid progress allocation receipt');}
   else if(d.progress_preview!==null)throw Error('Unexpected progress plan');
   const a=d.agreement;result.append(el('h4','Agreement: '+a.code),el('p',['status: '+a.status,'billing: '+a.billing_method,'recurrence: '+a.frequency,'start: '+a.start_date,'end: '+(a.end_date??'not recorded'),'stored visit charge: '+(a.visit_charge_total??'not recorded')].join(' · ')));
   for(const [key,title,fields] of groups){const section=el('section');section.append(el('h4',title+' ('+d[key].length+')'));if(!d[key].length)section.append(el('p','No linked evidence in this review.'));for(const row of d[key])section.append(el('p',fields.map(k=>k.replaceAll('_',' ')+': '+(row[k]??'not recorded')).join(' · ')));result.append(section);}
   if(withPlan){const p=d.progress_preview;const section=el('section');section.append(el('h4','Balanced hypothetical progress allocation'),el('p','Target: '+(p.target_cents/100).toFixed(2)+' · Allocated: '+(p.allocated_cents/100).toFixed(2)));for(const m of p.milestones)section.append(el('p',m.date+' · '+m.label+' · '+(m.amount_cents/100).toFixed(2)));result.append(section);}
   status.textContent='Review only · No renewal, invoice, payment or posting authorized.';
  }catch(e){if(g===epoch){result.replaceChildren();status.textContent='HOLD · '+String(e.message||'Contract preview unavailable');}}
  finally{if(g===epoch){busy=false;refresh.disabled=more.disabled=false;review.disabled=plan.disabled=!agreements.value;}}
 }
 agreements.addEventListener('change',()=>{clear();status.textContent='Select preview dates and review.';});from.addEventListener('change',clear);to.addEventListener('change',clear);
 refresh.addEventListener('click',()=>{reset();load(null);});more.addEventListener('click',()=>{if(cursor)load(null,true);});review.addEventListener('click',()=>load(agreements.value));plan.addEventListener('click',()=>load(agreements.value,false,true));add.addEventListener('click',addRow);
 reset();return {reset};
}
window.YW616Contracts={mount};
})();
