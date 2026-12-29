(()=>{'use strict';
const C='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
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
    item.append(el('summary',[x.ref,b.asset_name||b.display_name||b.description||b.service_key,b.status,b.total_cad||b.gross_total_cad].filter(Boolean).join(' · ')));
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