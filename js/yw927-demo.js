(()=>{'use strict';
const C='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
function trialContract(c,rows,allowed,saved){
 const check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const day=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
 const money=x=>Number.isSafeInteger(x)&&x>0&&x<=1e10;
 const guard=()=>check(allowed()===true,'Workspace changed');
 guard();
 check(c.synthetic===true&&c.auto_renew===false&&day(c.contract_start)&&day(c.contract_end)&&c.contract_start<c.contract_end,'Invalid term');
 const recurring=['per_visit','per_event'].includes(c.billing_model);
 const dates=new Set(),items=new Map();
 let total=0;
 if(recurring)check(c.status==='active_fixture'&&c.external_notice_allowed===false&&!rows.length,'Invalid visit agreement');
 else{
  check(c.status==='draft_fixture'&&c.currency==='CAD'&&c.automatic_charge===false&&c.posting_allowed===false&&c.external_actions_allowed===false&&['seasonal_fixed','milestone'].includes(c.billing_model)&&rows.length>0&&money(c.contract_subtotal_cents),'Invalid billing agreement');
  for(const m of rows){
   check(m.synthetic===true&&m.contract_ref===c.fixture_id&&m.fixture_id&&!items.has(m.fixture_id)&&m.approval_required===true&&m.posting_allowed===false&&m.external_actions_allowed===false&&m.invoice_state==='not_issued'&&m.billing_trigger===(c.billing_model==='milestone'?'approved_milestone':'approved_period'),'Invalid installment');
   check(day(m.due_on)&&m.due_on>=c.contract_start&&m.due_on<=c.contract_end&&!dates.has(m.due_on),'Invalid or duplicate due date');
   check(money(m.subtotal_cents)&&m.tax_cents_fixture===Math.round(m.subtotal_cents*13/100)&&m.gross_cents===m.subtotal_cents+m.tax_cents_fixture,'Tax or amount mismatch');
   total+=m.subtotal_cents;dates.add(m.due_on);
   items.set(m.fixture_id,{id:m.fixture_id,date:m.due_on,gross:m.gross_cents,state:'pending',applied:0,refunded:0});
  }
  check(total===c.contract_subtotal_cents,'Allocation mismatch');
 }
 let status='active',term=null;
 if(saved){
  check(saved.rows.length===items.size,'Schedule changed');
  dates.clear();
  for(const r of saved.rows){
   check(items.get(r.id)?.gross===r.gross&&day(r.date)&&!dates.has(r.date),'Schedule changed');
   dates.add(r.date);items.set(r.id,{...r});
  }
  status=saved.status;term=saved.term;
 }
 const read=()=>{guard();return {status,term:term&&{...term},rows:Array.from(items.values(),r=>({...r}))}};
 function act(action,id,arg){
  guard();
  check(status==='active','Agreement cancelled');
  if(action==='cancel'){status='cancelled';term=null;for(const x of items.values())if(!x.invoice)x.state='cancelled';return read()}
  if(action==='renew'){
   check(!term&&arg?.approved===true&&day(arg.start)&&day(arg.end)&&arg.start>c.contract_end&&arg.end>arg.start,'Approve a new non-overlapping term');
   term={start:arg.start,end:arg.end};return read();
  }
  const r=items.get(id);check(r,'Unknown installment');
  if(action==='issue'&&r.invoice)return read();
  if(action==='deposit'){
   check(r.invoice&&!r.transaction&&arg?.approved===true&&money(arg.available)&&money(arg.amount)&&arg.amount<=Math.min(arg.available,r.gross),'Deposit exceeds available funds or balance');
   r.applied=arg.amount;r.transaction='TRIAL-PAY-'+id;
  }else if(action==='refund'){
   check(r.transaction&&arg?.source===r.transaction&&money(arg.amount)&&arg.amount<=r.applied-r.refunded,'Check original payment and amount');
   r.refunded+=arg.amount;r.credit='TRIAL-CREDIT-'+r.transaction;
  }else{
   check(!r.invoice&&r.state!=='cancelled','Closed installment');
   if(action==='defer')r.state='deferred';
   else if(action==='stop')r.state='cancelled';
   else if(action==='reschedule'){
    check(r.state==='deferred'&&arg?.approved===true&&day(arg.date)&&arg.date>=c.contract_start&&arg.date<=c.contract_end&&!dates.has(arg.date),'Choose a different unused date within the contract');
    dates.delete(r.date);dates.add(arg.date);r.date=arg.date;r.state='pending';
   }else if(action==='approve'){check(r.state==='pending','Reschedule first');r.state='approved'}
   else if(action==='issue'){check(r.state==='approved','Approval required');r.invoice='TRIAL-'+id;r.state='issued'}
   else throw Error('Unknown action');
  }
  return read();
 }
 return {act,read};
}
function trialQualifications(employee,credentials,on){
 const rows=credentials.filter(q=>q.employee_ref===employee.fixture_id);
 const valid=rows.filter(q=>q.status==='current_fixture'&&q.legal_credential===false&&q.issued_on<=on&&q.expires_on>on);
 return {hold:!rows.length||valid.length!==rows.length||employee.status!=='active_fixture'||employee.hire_date>on,rows,valid};
}
function reviewCrew(crew,members,people,qualifications,on){
 const roster=members.filter(m=>m.crew_ref===crew.fixture_id&&m.status==='active_fixture'&&m.effective_from<=on&&(!m.effective_to||m.effective_to>=on));
 const unique=new Set(roster.map(m=>m.employee_ref));
 const rows=roster.map(m=>{
  const person=people.find(p=>p.fixture_id===m.employee_ref);
  const q=person&&trialQualifications(person,qualifications.filter(x=>x.service_key===crew.service_key),on);
  const reason=!person?'Employee missing':person.service_key!==crew.service_key?'Review service assignment':!q.rows.length?'No qualification records':q.hold?'Review qualification dates or employment':'Dates current';
  return {id:m.employee_ref,name:person?.display_name||m.employee_ref,role:m.membership_role,reason,hold:reason!=='Dates current'};
 });
 const problems=[];
 if(!on||crew.status!=='active_fixture')problems.push('Check the date and crew status');
 if(!rows.some(r=>r.role==='lead'))problems.push('No active crew lead');
 if(unique.size!==rows.length)problems.push('Duplicate assignment');
 if(rows.length>crew.capacity_workers)problems.push('Over crew capacity');
 const held=rows.filter(r=>r.hold).length;
 if(held)problems.push(held+' member(s) need review');
 return {rows,problems};
}
function stockReplay(source){
 const {material:m,balance:b,quotes,line:l,purchase:p,deliveries,issues,adjustments}=source;
 const check=(ok,reason)=>{if(!ok)throw Error(reason)};
 const cents=x=>{check(/^\d+\.\d{2}$/.test(x),'Invalid amount');return Math.round(Number(x)*100)};
 const qty=x=>Number.isSafeInteger(x)&&x>0;
 const id=m.fixture_id;
 check(b.material_ref===id&&b.unit===m.unit&&b.actual_stock_posting===false&&b.opening_quantity===m.opening_quantity,'Stock identity');
 check(l.material_ref===id&&l.purchase_order_ref===p.fixture_id&&p.external_order_allowed===false&&qty(l.quantity),'Purchase identity');
 const chosen=quotes.find(x=>x.fixture_id===p.supplier_quote_ref);
 check(chosen&&chosen.status==='selected_fixture'&&chosen.supplier_ref===p.supplier_ref&&chosen.quoted_on<=p.ordered_on&&chosen.expires_on>=p.ordered_on,'Quote expired or missing');
 check(quotes.length>=2&&quotes.every(x=>x.quantity===l.quantity&&x.material_ref===id&&x.external_order_allowed===false&&x.currency==='CAD'&&
 cents(x.unit_cost_cad)*x.quantity+cents(x.freight_cad)===cents(x.subtotal_cad)&&cents(x.subtotal_cad)+cents(x.tax_cad)===cents(x.total_cad)),'Quote totals');
 check(cents(chosen.total_cad)===Math.min(...quotes.map(x=>cents(x.total_cad)))&&chosen.total_cad===p.total_cad&&chosen.unit_cost_cad===l.unit_cost_cad&&chosen.freight_cad===l.freight_cad,'Selected price');
 let received=0,issued=0,delta=0;
 const seen=new Map();
 function receive({line:x,receipt:h}){
  check(h&&x.receipt_ref===h.fixture_id&&h.purchase_order_ref===p.fixture_id&&h.status==='received_fixture'&&h.supplier_ref===p.supplier_ref&&x.material_ref===id&&x.purchase_order_line_ref===l.fixture_id&&qty(x.quantity)&&x.unit_cost_cad===l.unit_cost_cad&&cents(x.line_total_cad)===x.quantity*cents(x.unit_cost_cad),'Receipt mismatch');
  if(seen.has(x.fixture_id)){check(seen.get(x.fixture_id)===x.quantity,'Changed receipt');return false}
  check(received+x.quantity<=l.quantity,'Excess receipt');
  seen.set(x.fixture_id,x.quantity);received+=x.quantity;return true;
 }
 for(const delivery of deliveries)receive(delivery);
 check(received===b.received_quantity&&received===l.quantity,'Receipt total');
 for(const x of issues){check(qty(x.quantity)&&x.unit===m.unit&&x.job,'Issue mismatch');issued+=x.quantity}
 for(const x of adjustments){check(x.status==='approved_fixture'&&x.posting_allowed===false&&Number.isSafeInteger(x.quantity_delta),'Adjustment approval');delta+=x.quantity_delta}
 const available=b.opening_quantity+received-issued+delta;
 check(available>=0&&available===b.expected_on_hand&&issued===b.issued_quantity&&delta===b.adjustment_quantity,'Stock variance');
 return {available,received,issued,delta,receive,project(n){check(qty(n)&&n<=available,'Insufficient stock or invalid quantity');return available-n}};
}
// All trial amounts use cents. No persistence or external actions.
function trialCents(value){
 if(!['string','number'].includes(typeof value)||!/^\d{1,9}(?:\.\d{1,2})?$/.test(String(value)))throw Error('Enter a CAD amount with up to two decimals.');
 return Math.round(Number(value)*100);
}
function costPlan(d,minutes,rate,subcontract,overhead,burden,budget){
 const revenue=trialCents(d.revenue),labour=trialCents(d.labour),materials=trialCents(d.materials);
 if(!/^\d{1,6}$/.test(String(minutes))||(+minutes>0)!==(trialCents(rate)>0))throw Error('Enter both equipment minutes and rate, or zero for both.');
 if(!Number.isFinite(d.contribution)||Math.round(d.contribution*100)!==revenue-labour-materials)throw Error('Refresh job costs.');
 const equipment=Math.round(minutes*trialCents(rate)/60);
 const extra=equipment+trialCents(subcontract)+trialCents(overhead)+trialCents(burden);
 const total=labour+materials+extra,net=revenue-total;
 return {equipment,extra,total,net,variance:trialCents(budget)-total,margin:revenue?(net*100/revenue).toFixed(2)+'%':'Unavailable'};
}
function paymentPlan(s,amount){
 const date=v=>{
  if(typeof v!=='string'||!/^\d{4}-\d\d-\d\d$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw Error('Invalid statement date.');
  return Date.parse(v)/86400000;
 };
 const day=date(s.as_of),seen=new Set(),buckets=[0,0,0,0,0],lines=[];
 let available=0,held=0,left=trialCents(amount);
 for(const e of [...s.entries].sort((a,b)=>date(a.due)-date(b.due)||String(a.invoice).localeCompare(String(b.invoice)))){
  const age=day-date(e.due),open=trialCents(e.available),blocked=trialCents(e.held);
  if(typeof e.invoice!=='string'||!e.invoice.trim()||seen.has(e.invoice)||open+blocked!==trialCents(e.remaining))throw Error('Check invoice balances.');
  seen.add(e.invoice);
  available+=open;held+=blocked;
  buckets[age<=0?0:age<=30?1:age<=60?2:age<=90?3:4]+=open;
  const applied=Math.min(open,left);
  if(applied)lines.push({invoice:e.invoice,applied,remaining:open-applied});
  left-=applied;
 }
 if(!seen.size||held!==trialCents(s.held)||available!==trialCents(s.available)||held+available!==trialCents(s.outstanding))throw Error('Refresh statement totals.');
 if(left)throw Error('Amount exceeds the undisputed balance.');
 return {lines,buckets,held,after:available-trialCents(amount)};
}
// Single-event sandbox per statement. Replaying the reference cannot apply it twice.
function receiptTrial(s){
 const initial=paymentPlan(s,0);
 let recorded=null;
 return (ref,amount,outcome)=>{
  const cash=trialCents(amount);
  if(!cash||!/^TRIAL-[A-Z0-9-]{1,32}$/.test(ref)||!['success','failed'].includes(outcome))throw Error('Choose a positive amount and a valid trial outcome.');
  if(recorded){
   if(ref!==recorded.ref||cash!==recorded.requested||outcome!==recorded.outcome)throw Error('Reset the trial before changing the event.');
   return {...recorded,replay:true};
  }
  const received=outcome==='success'?cash:0;
  const applied=Math.min(received,initial.after),credit=received-applied;
  const allocation=paymentPlan(s,(applied/100).toFixed(2));
  const journal=received?[{debitCash:received,creditReceivables:applied,creditUnapplied:credit}]:[];
  recorded={ref,outcome,requested:cash,receipts:journal.length,journal,allocation,replay:false,notify:false,posting:false};
  return recorded;
 };
}
function mount(host,{getClient,companyId,allowed}){
 const el=(tag,title)=>{const e=document.createElement(tag);if(title)e.textContent=title;return e};
 const button=(title,fn)=>{const e=el('button',title);e.type='button';e.onclick=fn;return e};
 function calculator(title,description,fields,render){
  const box=el('fieldset'),out=el('div'),inputs=[];
  box.style.minWidth='0';out.setAttribute('role','status');
  box.append(el('legend',title),el('p',description+' This preview resets when you reload. Nothing is saved or sent.'));
  for(const [name,value] of fields){
   const label=el('label',name+' '),input=el('input');
   label.style.display='block';input.style.maxWidth='100%';
   input.inputMode=name.includes('minutes')?'numeric':'decimal';input.value=String(value);
   input.oninput=()=>out.replaceChildren();label.append(input);box.append(label);inputs.push(input);
  }
  function calculate(){
   out.replaceChildren();
   try{for(const line of render(...inputs.map(x=>x.value.trim())))out.append(el('p',line))}
   catch(e){out.textContent=e.message}
  }
  box.append(button('Calculate preview',calculate),out);calculate();return box;
 }
 const money=c=>(c/100).toFixed(2)+' CAD';
 const label=s=>s.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());
 const kind=el('select'),svc=el('select'),query=el('input'),controls=el('fieldset'),rows=el('div'),status=el('p');
 for(const [e,name] of [[kind,'Demo records'],[svc,'Demo service'],[query,'Search demo records']])e.setAttribute('aria-label',name);
 query.type='search';query.maxLength=100;query.placeholder='Reference, name or status';
 status.setAttribute('role','status');
 let epoch=0,page=0;
 const trail=[];
 const back=button('Back to previous results',()=>{const last=trail.pop();if(!last)return;kind.value=last.kind;svc.value=last.service;query.value=last.query;run(last.page)});
 const prev=button('Previous',()=>run(page-1)),next=button('Next',()=>run(page+1));
 const open=button('Open demonstration records',()=>run(0,true));
 controls.append(el('legend','Browse simulation'),back,kind,svc,query,button('Search',()=>run(0)),prev,next);
 kind.onchange=()=>{svc.value=query.value='';run(0)};
 svc.onchange=()=>run(0);
 query.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();run(0)}};
 host.replaceChildren(el('h3','Rosevear Landscaping demonstration'),el('p','Private simulation · no dispatch, delivery or real payments. Service filters match direct service tags. Live service settings are separate.'),open,controls,status,rows);
 host.style.overflowWrap='anywhere';controls.style.minWidth='0';kind.style.maxWidth='100%';
 function reset(){trail.length=0;back.hidden=true;epoch++;controls.hidden=true;open.disabled=false;rows.replaceChildren();kind.replaceChildren();svc.replaceChildren();query.value=status.textContent='';}
 const active=g=>g===epoch&&companyId()===C&&allowed()&&host.isConnected;
 async function run(index,init=false,settle=null){
  if(init)reset();
  const g=++epoch;
  if(!active(g)){reset();return;}
  controls.disabled=open.disabled=true;rows.replaceChildren();status.textContent='Loading simulation…';
  const sb=getClient();
  async function call(args){
   const {data:d,error}=await sb.rpc('ywi_927_demo',{p_company:C,...args});
   if(!active(g)||error||d?.company!==C||d.simulation!==true||d.posting!==false)throw Error();
   return d;
  }
  try{
   if(init){
    const d=await call({});
    for(const [k,n] of d.kinds)kind.append(new Option(label(k)+' ('+n+')',k));
    kind.value='work_orders';svc.append(new Option('All services',''));
    for(const k of d.services)svc.append(new Option(label(k),k));
    controls.hidden=false;
   }
   const d=await call({p_kind:kind.value,p_query:query.value.trim(),p_service:svc.value,p_page:index,p_settle:settle});
   if(!active(g))return;
   back.hidden=!trail.length;page=index;prev.disabled=!page;next.disabled=(page+1)*20>=d.count;
   status.textContent=d.count+' matching records · page '+(page+1)+' · simulation only';
   for(const x of d.rows){
    const item=el('details'),b=x.data;
    item.append(el('summary',[x.ref,b.crew_name||b.title||b.item_name||b.supplier_name||b.asset_name||b.display_name||b.description||b.service_key,b.status,b.total_cad||b.gross_total_cad].filter(Boolean).join(' · ')));
    const dl=el('dl');
    for(const [k,v] of Object.entries(b)){
     if(v==null||['object_path','fixture_id','synthetic'].includes(k))continue;
     dl.append(el('dt',label(k)),el('dd',typeof v==='object'?JSON.stringify(v):String(v)));
    }
    item.append(dl);
    const visit=(k,ref)=>{if(!active(g)||!item.isConnected)return;
     trail.push({kind:kind.value,service:svc.value,query:query.value,page});if(trail.length>20)trail.shift();kind.value=k;svc.value='';query.value=ref;run(0)};
    for(const [field,k] of Object.entries({booking_ref:'bookings',quotation_ref:'quotations',work_order_ref:'work_orders',invoice_ref:'invoices',crew_ref:'crews',material_ref:'materials',supplier_ref:'suppliers',equipment_ref:'equipment_inventory',property_ref:'property_references'})){
     if(b[field])item.append(button('Find '+b[field],()=>visit(k,b[field])));
    }
    if(['materials','inventory_balances'].includes(kind.value)){
     const out=el('div');out.setAttribute('aria-live','polite');
     const inspect=button('Reconcile receipts and stock',async()=>{
      if(!active(g)||!item.isConnected)return;
      inspect.disabled=true;out.replaceChildren(el('p','Checking stock…'));
      try{
       const {data,error}=await sb.rpc('ywi_927_stock',{p_company:C,p_material:x.ref});
       if(!active(g)||!item.isConnected)return;
       if(error||data?.company!==C||data.simulation!==true||data.posting!==false||data.stock?.material?.fixture_id!==x.ref)throw Error();
       const src=data.stock,r=stockReplay(src),m=src.material;
       const list=el('ul'),log=el('p'),qty=el('input');
       qty.type='number';qty.min='1';qty.max=String(r.available);qty.step='1';qty.value='1';qty.setAttribute('aria-label','Trial quantity in '+m.unit);
       for(const q of src.quotes)list.append(el('li',q.supplier_ref+' · '+q.total_cad+' CAD including freight and tax · expiry '+q.expires_on+(q.fixture_id===src.purchase.supplier_quote_ref?' · selected at purchase':'')));
       for(const d of src.deliveries)list.append(el('li',d.receipt.received_on+' · '+d.receipt.fixture_id+' · '+d.line.quantity+' '+m.unit));
       out.replaceChildren(el('h4',m.item_name+' · '+src.purchase.fixture_id),list,
        el('p','Opening '+m.opening_quantity+' · Received '+r.received+' · Issued '+r.issued+' · Adjustments '+r.delta+' · On hand '+r.available+' '+m.unit),
        el('p','Try a single issue. Each trial starts from the original balance and leaves stock unchanged.'),qty,
        button('Test issue',()=>{try{log.textContent='Remaining after trial · '+r.project(Number(qty.value))+' '+m.unit}catch{log.textContent='Held. Enter a positive whole quantity within available stock.'}}),
        button('Retry first delivery',()=>{if(!r.receive(src.deliveries[0]))log.textContent='Duplicate delivery rejected. No additional stock received.'}),
        button('View job issues',()=>visit('material_issues',x.ref)),log);
      }catch{if(active(g)&&item.isConnected)out.replaceChildren(el('p','Stock review held. Check the owner session and original purchase and receipt records.'))}
      finally{inspect.disabled=false}
     });
     item.append(inspect,out);
    }
    if(['employees','recurring_contracts','supplemental_contracts'].includes(kind.value)){
     const employee=kind.value==='employees',supplemental=kind.value==='supplemental_contracts';
     const out=el('section'),notice=el('p');
     notice.setAttribute('role','status');
     const valid=()=>active(g)&&item.isConnected;
     const field=(name,type='date')=>{const v=el('input');v.type=type;v.setAttribute('aria-label',name);v.placeholder=name;return v};
     const start=button(employee?'Check qualifications':'Open saved contract trial',async()=>{
      if(!valid())return;
      start.disabled=true;out.replaceChildren();notice.textContent='Loading…';
      try{
       const result=employee||supplemental?await call({p_kind:employee?'qualifications':'progress_billing_milestones',p_query:x.ref,p_page:0}):{count:0,rows:[]};
       if(!valid())return;
       if(result.count!==result.rows.length||b.fixture_id!==x.ref)throw Error('Incomplete source records');
       const records=result.rows.map(z=>z.data);
       notice.textContent='';
       if(employee){
        const on=field('Review date'),report=el('div');
        on.value=new Date().toISOString().slice(0,10);
        const show=()=>{
         if(!valid())return;
         const t=trialQualifications(b,records,on.value);
         report.replaceChildren(el('p',(!on.value||t.hold?'Hold for review':'Dates current')+' · Simulation only. No field clearance.'));
         if(!t.rows.length)report.append(el("p","No qualification records found."));
         for(const q of t.rows)report.append(el('p',q.qualification_name+' · expires '+q.expires_on+(on.value&&t.valid.includes(q)?' · current':' · review')));
        };
        on.onchange=show;out.append(el('span','Review date '),on,report);show();return;
       }
       let saved,busy=false;
       const cad=n=>(n/100).toFixed(2)+' CAD';
       const amount=v=>{if(!/^\d{1,8}(\.\d{1,2})?$/.test(v.value))throw Error('Enter CAD with up to two decimal places');return Math.round(Number(v.value)*100)};
       const sync=async command=>{
        const {data,error}=await sb.rpc('ywi_927_contract',{p_company:C,p_contract:x.ref,p_expected:saved?.revision??null,p_command:command??null});
        if(!valid())return;
        if(error||data?.company!==C||data.simulation!==true||data.posting!==false||data.contract!==x.ref||!Number.isInteger(data.revision))throw Error('Reopen to verify the latest revision.');
        const state=trialContract(b,records,valid,data.state).read();
        saved=data;draw(state);
       };
       const action=(title,key,id,args)=>button(title,async()=>{
        if(!valid()||busy)return;
        let arg;
        try{
         arg=args?.();
         if(key!=='reset')trialContract(b,records,valid,saved.state).act(key,id,arg);
         else if(!window.confirm('Start over for this demonstration agreement? Saved history will remain.'))return;
        }catch(e){notice.textContent=e.message;return}
        busy=true;start.disabled=true;notice.textContent='Saving trial…';
        try{
         await sync({action:key,...(id?{id}:{}),...(arg?{arg}:{})});
         if(valid())notice.textContent='Trial saved · revision '+saved.revision;
        }catch{
         if(valid()){out.replaceChildren();notice.textContent='The agreement may have changed. Reopen to check the saved revision before retrying.'}
        }finally{busy=false;start.disabled=false}
       });
       function draw(state){
        out.replaceChildren(el('h4','Saved contract trial · '+state.status+' · revision '+saved.revision),el('p','Private simulation. Actions save automatically. No customer approval, real invoice, payment or message.'));
        start.textContent='Reload saved trial';
        const issued=state.rows.filter(row=>row.invoice);
        const sum=key=>issued.reduce((n,row)=>n+row[key],0);
        if(issued.length)out.append(el('p','Issued '+cad(sum('gross'))+' · Deposits '+cad(sum('applied'))+' · Refunds '+cad(sum('refunded'))+' · Outstanding '+cad(sum('gross')-sum('applied')+sum('refunded'))));
        if(saved.history.length){
         const log=el('details');log.append(el('summary','Recent trial history (up to 20 actions)'));
         for(const entry of saved.history)log.append(el('p',[entry.revision,new Date(entry.at).toLocaleString(),entry.action,entry.id,entry.amount?cad(entry.amount):''].filter(Boolean).join(' · ')));
         out.append(log,action('Restart trial and keep history','reset'));
        }
        if(state.status==='active'){
         if(state.term)out.append(el('p','Trial renewal '+state.term.start+' to '+state.term.end));
         else{
          const from=field('Renewal start'),to=field('Renewal end');
          out.append(el('p','New term start and end'),from,to,action('Approve trial renewal','renew',null,()=>({approved:true,start:from.value,end:to.value})));
         }
         out.append(action('Cancel trial agreement','cancel'));
        }
        for(const r of state.rows){
         const box=el('fieldset'),id=r.id;
         box.append(el('legend',r.date+' · '+cad(r.gross)+' · '+r.state),el('p',id));
         if(r.invoice)box.append(el('p',r.invoice+' · Applied '+cad(r.applied)+' · Refunded '+cad(r.refunded)+' · Balance '+cad(r.gross-r.applied+r.refunded)),el('p',[r.transaction,r.credit].filter(Boolean).join(' · ')));
         if(state.status==='active'&&r.state!=='cancelled'){
          if(!r.invoice){
           if(r.state==='deferred'){
            const date=field('New due date');
            box.append(date,action('Approve new date','reschedule',id,()=>({date:date.value,approved:true})));
           }else box.append(r.state==='pending'?action('Approve trial work','approve',id):action('Issue trial invoice','issue',id),action('Defer','defer',id));
           box.append(action('Cancel installment','stop',id));
          }else if(!r.transaction){
           const funds=field('Available CAD','text'),apply=field('Apply CAD','text');
           box.append(el('p','One trial deposit per installment'),funds,apply,action('Apply approved trial deposit','deposit',id,()=>({approved:true,available:amount(funds),amount:amount(apply)})));
          }else if(r.applied>r.refunded){
           const refund=field('Refund CAD','text');
           box.append(refund,action('Record trial refund','refund',id,()=>({source:r.transaction,amount:amount(refund)})));
          }
         }
         out.append(box);
        }
       }
       await sync();
      }catch{if(valid())notice.textContent='Review unavailable. Check the owner session and source records.'}
      finally{start.disabled=false}
     });
     item.append(start,notice,out);
    }
    if(kind.value==='property_references'){
     const out=el('section'),note=el('p');note.setAttribute('role','status');
     const current=()=>active(g)&&item.isConnected;
     const history=button('Open property history',async()=>{
      if(!current())return;
      history.disabled=true;note.textContent='Loading history…';
      try{
       const fetchAll=async k=>{
        const first=await call({p_kind:k,p_query:x.ref,p_page:0});
        const list=first.rows.slice();
        if(first.count>100)throw Error();
        for(let n=1;n<Math.ceil(first.count/20);n++){
         if(!current())throw Error();
         const more=await call({p_kind:k,p_query:x.ref,p_page:n});
         if(more.count!==first.count)throw Error();
         list.push(...more.rows);
        }
        if(list.length!==first.count||new Set(list.map(z=>z.ref)).size!==first.count)throw Error();
        return list;
       };
       const [orders,bookings,pictures]=await Promise.all(['work_orders','bookings','images'].map(fetchAll));
       if(!current())return;
       const scoped=z=>z.data.property_ref===x.ref&&z.data.customer_ref===b.customer_ref;
       const jobs=new Map(orders.filter(scoped).map(z=>[z.data.booking_ref,z]));
       const events=bookings.filter(scoped).sort((a,b)=>String(b.data.scheduled_start||b.data.requested_on).localeCompare(String(a.data.scheduled_start||a.data.requested_on)));
       const photos=pictures.filter(z=>z.data.category==='properties'&&z.data.group_ref===x.ref);
       const service=el('select'),list=el('ol'),count=el('p');
       service.setAttribute('aria-label','Property service');count.setAttribute('role','status');
       service.append(new Option('All property services',''));
       for(const key of new Set(events.map(z=>z.data.service_key)))service.append(new Option(label(key),key));
       const draw=()=>{
        list.replaceChildren();let n=0,done=0;
        for(const event of events){
         const row=event.data,job=jobs.get(event.ref);
         if(service.value&&row.service_key!==service.value)continue;
         n++;if(row.status==='completed')done++;
         const li=el('li');
         li.append(el('p',[(row.scheduled_start||row.requested_on).slice(0,10),label(row.service_key),row.status,row.zone_ref].join(' · ')),
          button('Booking '+event.ref,()=>visit('bookings',event.ref)));
         if(job)li.append(button('Work order '+job.ref,()=>visit('work_orders',job.ref)));
         list.append(li);
        }
        count.textContent=n+(n===1?' booking · ':' bookings · ')+done+' completed';
       };
       service.onchange=draw;draw();
       out.replaceChildren(el('h4','Property history · '+x.ref),service,count,list,el('p','Undated synthetic viewpoints. These images cannot prove a change in condition or completion of work.'));
       const grid=el('div');grid.style.display='grid';grid.style.gridTemplateColumns='repeat(auto-fit,minmax(min(100%,16rem),1fr))';grid.style.gap='1rem';
       for(const side of ['A','B']){
        const box=el('div'),pick=el('select'),frame=el('div');let token=0;
        pick.style.maxWidth='100%';pick.setAttribute('aria-label','Viewpoint '+side);
        pick.append(new Option('Choose viewpoint '+side,''));
        for(const z of photos)pick.append(new Option(z.ref.slice(x.ref.length+1).replaceAll('-',' '),z.ref));
        pick.onchange=async()=>{
         const seq=++token;frame.replaceChildren();
         const photo=photos.find(z=>z.ref===pick.value);
         if(!photo||!current())return;
         frame.textContent='Loading photo…';
         try{
          const r=await sb.storage.from('yw610-rosevear-demo').createSignedUrl(photo.data.object_path,120);
          if(seq!==token||!current())return;
          if(r.error||!r.data?.signedUrl)throw Error();
          const img=el('img');img.alt=photo.data.caption||photo.ref;img.style.maxWidth='100%';
          img.onerror=()=>{if(seq===token&&current())frame.textContent='Photo unavailable.'};
          img.src=r.data.signedUrl;frame.replaceChildren(img,el('p',img.alt));
         }catch{if(seq===token&&current())frame.textContent='Photo unavailable.'}
        };
        box.append(pick,frame);grid.append(box);
       }
       out.append(grid);note.textContent=photos.length+(photos.length===1?' property view available':' property views available');
       history.hidden=true;service.focus();
      }catch{if(current())note.textContent='History unavailable. Reopen this property to retry.'}
      finally{history.disabled=false}
     });
     item.append(history,note,out);
    }
    if(kind.value==='bookings'&&b.status==='confirmed'){
     const box=el('fieldset'),when=el('input'),asset=el('select'),result=el('div');
     const current=()=>active(g)&&item.isConnected;
     when.type='datetime-local';when.value=b.scheduled_start.slice(0,16);
     when.setAttribute('aria-label','Proposed local start');
     asset.setAttribute('aria-label','Trial equipment');
     asset.append(new Option('Crew only',''));asset.style.maxWidth='100%';
     result.setAttribute('role','status');
     const clear=()=>result.replaceChildren();when.oninput=asset.onchange=clear;
     const test=button('Check trial time',async()=>{
      if(!current()||box.disabled)return;
      if(!when.value){result.replaceChildren(el('p','Choose a date and time.'));return}
      box.disabled=true;result.replaceChildren(el('p','Checking assignments…'));
      try{
       const {data,error}=await sb.rpc('ywi_927_slot',{p_company:C,p_booking:x.ref,p_start:when.value,p_asset:asset.value||null});
       if(!current())return;
       const s=data?.slot;
       if(error||data?.company!==C||data.simulation!==true||data.posting!==false||s?.booking!==x.ref||s.dispatch!==false||!Array.isArray(s.holds)||!Array.isArray(s.conflicts))throw Error();
       result.replaceChildren(el('p',s.start.replace('T',' ')+' to '+s.finish.replace('T',' ')),
        el('p',s.holds.length?'Held · '+s.holds.join(' · '):'No conflict found for the selected resources. No field clearance.'));
       for(const ref of s.conflicts)result.append(button('Review conflict '+ref,()=>visit('work_orders',ref)));
       if(s.crew)result.append(button('Review crew '+s.crew,()=>visit('crews',s.crew)));
      }catch{if(current())result.replaceChildren(el('p','Unable to check this slot. No changes made.'))}
      finally{box.disabled=false}
     });
     const loadAssets=button('Include equipment',async()=>{
      if(!current()||box.disabled)return;
      box.disabled=true;clear();
      try{
       const page=await call({p_kind:'equipment_inventory',p_service:b.service_key,p_page:0,p_query:''});
       if(!current())return;
       if(page.count!==page.rows.length||!page.count)throw Error();
       for(const z of page.rows)asset.append(new Option(z.data.asset_name+' · '+z.data.status,z.ref));
       loadAssets.hidden=true;asset.hidden=false;
      }catch{if(current())result.replaceChildren(el('p','Equipment unavailable. Crew checks are still available.'))}
      finally{box.disabled=false}
     });
     asset.hidden=true;box.style.minWidth='0';when.style.maxWidth='100%';
     box.append(el('legend','Try a different time'),el('p','Local time · Keeps the booking duration. No rescheduling or dispatch.'),when,loadAssets,asset,test,result);
     item.append(box);
    }
    if(kind.value==='crews'){
     const out=el('div');out.setAttribute('aria-live','polite');
     const review=button('Review crew by date',async()=>{
      if(!active(g)||!item.isConnected)return;
      review.disabled=true;out.replaceChildren(el('p','Checking roster…'));
      try{
       const get=async (k,q)=>{
        const d=await call({p_kind:k,p_query:q,p_page:0});
        if(d.rows.length!==d.count)throw Error();
        return d.rows.map(z=>z.data);
       };
       const members=(await get('crew_memberships',x.ref)).filter(m=>m.crew_ref===x.ref);
       if(!active(g)||!item.isConnected)return;
       const ids=[...new Set(members.map(m=>m.employee_ref))];
       const pairs=await Promise.all(ids.map(id=>Promise.all([get('employees',id),get('qualifications',id)])));
       if(!active(g)||!item.isConnected)return;
       const people=pairs.flatMap(p=>p[0]),certs=pairs.flatMap(p=>p[1]);
       const date=el('input'),info=el('div');date.type='date';date.setAttribute('aria-label','Crew review date');date.value=new Date().toISOString().slice(0,10);
       const draw=()=>{
        if(!active(g)||!item.isConnected)return;
        const {rows,problems}=reviewCrew(b,members,people,certs,date.value);
        info.replaceChildren(el('p',rows.length+' of '+b.capacity_workers+' places filled · '+(problems.join(' · ')||'Dates current')),el('p','Demonstration only. No field clearance or dispatch.'));
        for(const r of rows)info.append(el('p',r.name+' · '+r.role+' · '+r.reason),button('Review '+r.id,()=>visit('employees',r.id)));
       };
       date.onchange=draw;out.replaceChildren(el('span','Crew review date '),date,info);draw();
      }catch{if(active(g)&&item.isConnected)out.replaceChildren(el('p','Unable to verify the entire roster. Reopen to retry.'))}
      finally{review.disabled=false}
     });
     item.append(review,out);
    }
    if(kind.value==='incident_scenarios'){
     const area=el('div'),notice=el('p'),openCase=button('Review trial near miss',()=>update());
     notice.setAttribute('role','status');item.append(openCase,notice,area);
     const current=()=>active(g)&&item.isConnected;
     const names={reported:'Reported',investigate:'Under investigation',assign:'Assigned to crew lead',review:'Awaiting review',return:'Returned for correction',close:'Trial closed',reopen:'Reopened'};
     async function update(command=null){
      if(!current()||openCase.disabled)return;
      openCase.disabled=true;area.replaceChildren();notice.textContent='Loading trial case…';
      try{
       const {data,error}=await sb.rpc('ywi_927_case',{p_company:C,p_incident:x.ref,p_command:command});
       if(!current())return;
       const r=data?.review;
       if(error||data?.company!==C||data.simulation!==true||data.posting!==false||r?.incident!==x.ref||r.release!==false||r.notify!==false||!names[r.step])throw Error();
       const act=(title,step,measure)=>button(title,()=>update({revision:r.revision,step,...(measure?{measure}:{})}));
       area.append(el('p','Simulation only. No notices, incident filings or field clearance.'),button('View lead '+r.lead,()=>visit('employees',r.lead)));
       if(r.measure)area.append(el('p','Action · '+label(r.measure)));
       if(['reported','reopen'].includes(r.step))area.append(act('Start trial investigation','investigate'));
       if(['investigate','return'].includes(r.step))for(const key of ['briefing','equipment_review','site_review'])area.append(act('Assign '+label(key),'assign',key));
       if(r.step==='assign')area.append(act('Submit for trial review','review'));
       if(r.step==='review')area.append(act('Return for correction','return'),act('Close trial case','close'));
       if(r.step==='close')area.append(act('Reopen trial case','reopen'));
       const history=el('details');history.append(el('summary','Recent actions (up to 20)'));
       for(const event of r.history)history.append(el('p',[event.revision,new Date(event.at).toLocaleString(),names[event.step],event.measure&&label(event.measure)].filter(Boolean).join(' · ')));
       area.append(history);notice.textContent=names[r.step]+' · Revision '+r.revision;
      }catch{if(current()){area.replaceChildren();notice.textContent='Unable to confirm the latest action. Reopen the trial case to check.'}}
      finally{openCase.disabled=false}
     }
    }
    if(kind.value==='rework_records'){
     for(const k of ['quality_inspections','customer_signoffs','work_orders'])item.append(button('Review '+label(k),()=>visit(k,b.work_order_ref)));
    }
    const costJob=kind.value==='work_orders'&&b.status==='completed_fixture'?x.ref:['job_profitability','timesheets','invoices'].includes(kind.value)?b.work_order_ref:null;
    if(costJob){
     const panel=el('div'),note=el('p'),load=button('Review time and job costs',()=>refresh());
     note.setAttribute('role','status');item.append(load,note,panel);
     const current=()=>active(g)&&item.isConnected;
     const cad=n=>Number(n).toFixed(2)+' CAD';
     async function refresh(command=null){
      if(!current()||load.disabled)return;
      load.disabled=true;panel.replaceChildren();note.textContent='Reconciling hours and costs…';
      try{
       const {data,error}=await sb.rpc('ywi_927_job_review',{p_company:C,p_job:costJob,p_command:command});
       if(!current())return;
       const d=data?.review;
       if(error||data?.company!==C||data.simulation!==true||data.posting!==false||d?.job!==costJob||!Array.isArray(d.staff))throw Error();
       panel.append(el('h4','Time review · '+costJob),el('p','Saved demonstration only. Payroll, invoices and original hours stay unchanged.'),
        el('p','Revenue before tax '+cad(d.revenue)+' · Materials '+cad(d.materials)),
        el('p','Original labour '+cad(d.original)+' · Reviewed labour '+cad(d.labour)+' · Change '+cad(d.variance)),
        el('p','Contribution '+cad(d.contribution)+' before overhead, employer burden and depreciation.'));
       panel.append(calculator('Job budget comparison','Enter estimated costs in CAD. Include depreciation in the equipment rate if applicable. The starting budget is original labour plus materials.',[
        ['Equipment minutes',0],['Equipment per hour',0],['Subcontractors',0],['Allocated overhead',0],['Employer costs',0],['Cost budget',(Number(d.original)+Number(d.materials)).toFixed(2)]
       ],(...values)=>{
        const a=costPlan(d,...values);
        return ['Equipment '+money(a.equipment)+' · All added costs '+money(a.extra),
         'Estimated cost '+money(a.total)+' · '+(a.variance<0?'Over budget ':'Budget remaining ')+money(Math.abs(a.variance)),
         'Estimated result before tax '+money(a.net)+' · Margin '+a.margin];
       }));
       for(const row of d.staff){
        const box=el('fieldset'),base={sheet:row.ref,revision:row.revision},minutes=row.accepted??row.source_minutes;
        box.style.minWidth='0';
        box.append(el('legend',row.employee_name+' · '+row.ref),
         el('p',cad(row.rate)+' per hour · Original '+row.source_minutes+' min · Current '+minutes+' min · Revision '+row.revision));
        if(row.action)box.append(el('p',({propose:'Pending',approve:'Approved',reject:'Rejected'})[row.action]+' · '+row.requested+' min · '+label(row.reason)));
        if(row.action==='propose'){
         box.append(el('p','Proposed labour change '+cad((row.requested-minutes)*row.rate/60)),
          button('Approve trial change',()=>refresh({...base,action:'approve'})),
          button('Reject trial change',()=>refresh({...base,action:'reject'})));
        }else{
         const duration=el('input'),reason=el('select');
         duration.type='number';duration.min='1';duration.max='1440';duration.step='1';duration.value=String(minutes);
         duration.setAttribute('aria-label','Corrected minutes for '+row.ref);reason.setAttribute('aria-label','Correction reason for '+row.ref);
         for(const key of ['break','late_start','early_finish','extra_time','restore'])reason.append(new Option(label(key),key));
         reason.onchange=()=>{duration.disabled=reason.value==='restore';if(duration.disabled)duration.value=String(row.source_minutes)};
         box.append(el('p','Proposed total minutes and reason'),duration,reason,button('Propose trial change',()=>{
          const n=Number(duration.value),why=reason.value;
          if(!Number.isInteger(n)||n<1||n>1440||n===minutes||(why!=='restore'&&((why==='extra_time')!==(n>minutes)))){
           note.textContent='Enter a different total between 1 and 1440 minutes. Choose extra time for an increase or a matching reason for a decrease.';return;
          }
          refresh({...base,action:'propose',minutes:n,reason:why});
         }));
        }
        panel.append(box);
       }
       note.textContent=command?'Trial review saved.':'Original job costs reconciled.';
      }catch{if(current()){panel.replaceChildren();note.textContent='Unable to confirm this review. Reload time and job costs before retrying.'}}
      finally{load.disabled=false}
     }
    }
    const job=kind.value==='work_orders'?x.ref:kind.value==='invoices'?b.work_order_ref:null;
    if(job||kind.value==='customer_account_statements'||kind.value==='customer_test_profiles'){
     const customer=kind.value==='customer_test_profiles'?x.ref:b.customer_ref;
     const ledger=el('section');ledger.setAttribute('aria-live','polite');
     const show=button('Reconcile payer statement',()=>statement(false));
     const issue=button('Issue saved trial invoice',()=>{
      if(window.confirm('Issue this demonstration copy only? No invoice will be sent and no charge will be made.'))statement(true);
     });
     issue.hidden=true;
     item.append(show,issue,ledger);
     async function statement(approve){
      if(!active(g)||!item.isConnected||show.disabled||!customer)return;
      issue.disabled=show.disabled=true;ledger.replaceChildren(el('p','Reconciling statement…'));
      try{
       const {data,error}=await sb.rpc('ywi_927_receivables',{p_company:C,p_customer:customer,p_issue_job:approve?job:null,p_approved:approve});
       if(!active(g)||!item.isConnected)return;
       const s=data?.statement;
       if(error||data?.company!==C||data.simulation!==true||data.posting!==false||s?.customer!==customer||!Array.isArray(s.entries)||approve&&data.receipt?.job!==job)throw Error();
       const cad=n=>{if(n==null||!Number.isFinite(Number(n)))throw Error();return Number(n).toFixed(2)+' CAD'};
       const panel=el('div');
       panel.append(el('h4','Trial statement · '+customer),el('p','Source as of '+s.as_of+' · Includes subsequent simulation payments. No delivery or posting.'),
        el('p','Invoiced '+cad(s.gross)+' · Credits '+cad(s.credits)+' · Net payments '+cad(s.paid)+' · Original balance '+cad(s.original)),
        el('p','Trial payments '+cad(s.trial)+' · Outstanding '+cad(s.outstanding)+' · Disputed '+cad(s.held)),
        el('p','Available for payment simulation '+cad(s.available)+' · Unapplied deposits '+cad(s.unapplied)));
       panel.append(calculator('Undisputed payment preview','Age at '+s.as_of+' using current trial balances. Oldest due first, including future balances last. Disputes and deposits are excluded.',[
        ['Trial amount in CAD',0]
       ],amount=>{
        const plan=paymentPlan(s,amount);
        return ['Available before allocation by days overdue',
         ...plan.buckets.map((n,i)=>['Current','1–30','31–60','61–90','Over 90'][i]+' · '+money(n)),
         ...plan.lines.map(l=>l.invoice+' · Apply '+money(l.applied)+' · Available after '+money(l.remaining)),
         'Undisputed balance after preview '+money(plan.after)+' · Still held '+money(plan.held)];
       }));
       const trialBox=el('fieldset'),trialAmount=el('input'),response=el('div'),ref='TRIAL-001';
       trialBox.style.minWidth='0';response.setAttribute('role','status');
       trialAmount.inputMode='decimal';trialAmount.setAttribute('aria-label','Simulated receipt in CAD');
       trialAmount.value=(Math.floor(trialCents(s.available)/2)/100).toFixed(2);
       let simulate=receiptTrial(s),event;
       const success=button('Simulate receipt',()=>apply('success'));
       const fail=button('Simulate failure',()=>apply('failed'));
       const retry=button('Replay same reference',()=>apply(event));
       retry.disabled=true;
       function apply(outcome){
        if(!active(g)||!item.isConnected||!response.isConnected)return;
        try{
         const r=simulate(ref,trialAmount.value.trim(),outcome),a=r.allocation;
         event=outcome;success.disabled=fail.disabled=trialAmount.disabled=true;retry.disabled=false;
         response.replaceChildren(el('p',ref+' · '+(r.replay?'Replay ignored · ':'')+(r.outcome==='failed'?'Failed · No cash change':'Simulated success')),
          el('p','Trial receipts '+r.receipts+' · Journal entries '+r.journal.length+' · Undisputed remaining '+money(a.after)+' · Disputed '+money(a.held)));
         for(const j of r.journal)response.append(el('p','Debit cash '+money(j.debitCash)+' · Credit receivables '+money(j.creditReceivables)+' · Unapplied customer credit '+money(j.creditUnapplied)));
         for(const l of a.lines)response.append(el('p',l.invoice+' · Applied '+money(l.applied)));
        }catch(e){response.textContent=e.message}
       }
       trialBox.append(el('legend','Receipt and replay test'),el('p','One separate trial against the statement above. Enter CAD. Surplus stays unapplied. No reminders, transfers or saved entries.'),
        trialAmount,success,fail,retry,button('Reset receipt trial',()=>{
         simulate=receiptTrial(s);event=null;success.disabled=fail.disabled=trialAmount.disabled=false;
         retry.disabled=true;response.replaceChildren();
        }),response);
       panel.append(trialBox);
       for(const e of s.entries){
        const line=el('div');
        line.append(button(e.invoice,()=>visit('invoices',e.invoice)),el('p','Due '+e.due+' · Remaining '+cad(e.remaining)+' · Held '+cad(e.held)+' · Available '+cad(e.available)+(e.issued_at?' · Trial issued '+new Date(e.issued_at).toLocaleString():'')));
        if(e.held>0)line.append(button('Dispute for '+e.invoice,()=>visit('invoice_disputes',e.invoice)));
        panel.append(line);
       }
       if(approve){issue.hidden=true;ledger.replaceChildren(el('p','Trial invoice recorded · '+data.receipt.invoice),panel)}
       else ledger.replaceChildren(panel);
      }catch{if(active(g)&&item.isConnected)ledger.replaceChildren(el('p','Statement unavailable. Reconcile again to check the latest issuance status.'))}
      finally{issue.disabled=show.disabled=false}
     }
    if(job){
     const review=el('section'),result=el('div');
     result.setAttribute('aria-live','polite');
     const inspect=button('Review draft and balance',()=>reviewDraft(false));
     review.append(inspect,result);item.append(review);
     async function reviewDraft(save){
      if(!active(g)||!item.isConnected||inspect.disabled)return;
      inspect.disabled=true;result.replaceChildren(el('p','Checking approved work…'));
      try{
       const {data,error}=await sb.rpc('ywi_927_draft',{p_company:C,p_job:job,p_save:save});
       if(!active(g)||!item.isConnected)return;
       if(error||data?.company!==C||data.simulation!==true||data.posting!==false)throw Error();
       const d=data.draft;
       if(d?.hold){result.replaceChildren(el('p','On hold · '+d.hold));return;}
       if(d?.job!==job||!Array.isArray(d.lines)||!d.lines.length)throw Error();
       const cad=v=>{if(!Number.isFinite(Number(v))||v==null)throw Error();return Number(v).toFixed(2)+' CAD'};
       const panel=el('div'),list=el('ul');
       panel.append(el('h4',(d.saved?'Saved simulation draft':'Draft preview')+' · '+d.invoice),
        el('p',[d.customer,d.property,d.zone,d.booking,d.quote,d.job].join(' · ')));
       for(const line of d.lines)list.append(el('li',line.description+' · '+line.quantity+' × '+cad(line.unit_price_cad)+' = '+cad(line.line_total_cad)));
       panel.append(list,el('p','Subtotal '+cad(d.subtotal)+' including approved extras '+cad(d.extras)+' · Tax '+cad(d.tax)+' · Total '+cad(d.gross)),
        el('p','Credits '+cad(d.credit)+' · Previously paid '+cad(d.paid)+' · Original balance '+cad(d.balance)),
        el('p','Disputed '+cad(d.held)+' · Simulated payment '+cad(d.simulated)+' · Available for simulation '+cad(d.collectible)),
        el('p','Simulation only. No invoice delivery, reminders, charges or ledger entries.'));
       if(d.held>0)panel.append(button('Review dispute',()=>visit('invoice_disputes',d.invoice)));
       issue.hidden=!d.saved;
       if(!d.saved)panel.append(button('Save simulation draft',()=>reviewDraft(true)));
       result.replaceChildren(panel);
      }catch{if(active(g)&&item.isConnected)result.replaceChildren(el('p','Draft unavailable. Reopen the review to check saved status.'));}
      finally{inspect.disabled=false;}
     }
    }
    }
    const photo=b.synthetic_photo_reference||b.photo_reference||b.reference_photo_id||b.photo_ref;
    if(photo)item.append(button('Find linked photo',()=>visit('images',photo)));
    for(const k of x.related||[])item.append(button('View '+label(k),()=>visit(k,x.ref)));
    if(kind.value==='images'&&b.object_path)item.append(button('View photo',async e=>{
     const btn=e.currentTarget;btn.disabled=true;
     try{const r=await sb.storage.from('yw610-rosevear-demo').createSignedUrl(b.object_path,120);
      if(!active(g)||!item.isConnected)return;
      const img=el('img');img.src=r.data.signedUrl;img.alt=b.caption||x.ref;img.style.maxWidth='100%';btn.replaceWith(img);
     }catch{btn.textContent='Photo unavailable';}
    }));
    if(kind.value==='invoices'){
     const due=Math.round(100*Number(b.balance_cad))-Math.round(100*Number(b.disputed_cad));
     if(x.paid)item.append(el('p','Simulated payment recorded · '+(x.paid/100).toFixed(2)+' CAD · original balance preserved'));
     else if(due>0)item.append(button('Simulate payment of '+(due/100).toFixed(2)+' CAD',()=>{
      if(active(g)&&item.isConnected&&window.confirm('Record a simulation only for '+x.ref+'? No charge will be made.'))run(page,false,x.ref);
     }));
    }
    rows.append(item);
   }
  }catch{if(g===epoch){reset();status.textContent='Unable to load simulation. As company owner, open Management → Photo import → Set up or verify two-factor authentication. Verify your code, then return to Demonstration records. No folder or import is needed.';}}
  finally{if(g===epoch){if(!active(g))reset();else controls.disabled=open.disabled=false;}}
 }
 reset();return {reset};
}
window.YW927Demo={mount};
})();