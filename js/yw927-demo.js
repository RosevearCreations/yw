(()=>{'use strict';
const C='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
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
function mount(host,{getClient,companyId,allowed}){
 const el=(tag,title)=>{const e=document.createElement(tag);if(title)e.textContent=title;return e};
 const button=(title,fn)=>{const e=el('button',title);e.type='button';e.onclick=fn;return e};
 const label=s=>s.replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());
 const kind=el('select'),svc=el('select'),query=el('input'),controls=el('fieldset'),rows=el('div'),status=el('p');
 for(const [e,name] of [[kind,'Demo records'],[svc,'Demo service'],[query,'Search demo records']])e.setAttribute('aria-label',name);
 query.type='search';query.maxLength=100;query.placeholder='Reference, name or status';
 status.setAttribute('role','status');
 let epoch=0,page=0;
 const prev=button('Previous',()=>run(page-1)),next=button('Next',()=>run(page+1));
 const open=button('Open demonstration records',()=>run(0,true));
 controls.append(el('legend','Browse simulation'),kind,svc,query,button('Search',()=>run(0)),prev,next);
 kind.onchange=()=>{svc.value=query.value='';run(0)};
 svc.onchange=()=>run(0);
 query.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();run(0)}};
 host.replaceChildren(el('h3','Rosevear Landscaping demonstration'),el('p','Private simulation · no dispatch, delivery or real payments. Service filters match direct service tags. Live service settings are separate.'),open,controls,status,rows);
 host.style.overflowWrap='anywhere';controls.style.minWidth='0';kind.style.maxWidth='100%';
 function reset(){epoch++;controls.hidden=true;open.disabled=false;rows.replaceChildren();kind.replaceChildren();svc.replaceChildren();query.value=status.textContent='';}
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
   page=index;prev.disabled=!page;next.disabled=(page+1)*20>=d.count;
   status.textContent=d.count+' matching records · page '+(page+1)+' · simulation only';
   for(const x of d.rows){
    const item=el('details'),b=x.data;
    item.append(el('summary',[x.ref,b.item_name||b.supplier_name||b.asset_name||b.display_name||b.description||b.service_key,b.status,b.total_cad||b.gross_total_cad].filter(Boolean).join(' · ')));
    const dl=el('dl');
    for(const [k,v] of Object.entries(b)){
     if(v==null||['object_path','fixture_id','synthetic'].includes(k))continue;
     dl.append(el('dt',label(k)),el('dd',typeof v==='object'?JSON.stringify(v):String(v)));
    }
    item.append(dl);
    const visit=(k,ref)=>{if(!active(g)||!item.isConnected)return;kind.value=k;svc.value='';query.value=ref;run(0)};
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
    const job=kind.value==='work_orders'?x.ref:kind.value==='invoices'?b.work_order_ref:null;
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
       if(!d.saved)panel.append(button('Save simulation draft',()=>reviewDraft(true)));
       result.replaceChildren(panel);
      }catch{if(active(g)&&item.isConnected)result.replaceChildren(el('p','Draft unavailable. Reopen the review to check saved status.'));}
      finally{inspect.disabled=false;}
     }
    }
    const photo=b.synthetic_photo_reference||b.photo_reference||b.reference_photo_id||b.photo_ref;
    if(photo)item.append(button('Find linked photo',()=>{kind.value='images';svc.value='';query.value=photo;run(0)}));
    for(const k of x.related||[])item.append(button('View '+label(k),()=>{kind.value=k;svc.value='';query.value=x.ref;run(0)}));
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