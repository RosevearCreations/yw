import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../js/yw927-demo.js',import.meta.url),'utf8');
class E{
 constructor(tag,value=''){this.tag=tag;this.value=value;this.style={};this.isConnected=true;this.children=[]}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 setAttribute(k,v){this[k]=v}
 all(){return [this,...this.children.flatMap(x=>x.all())]}
}
const host=new E('host'),window={confirm:()=>true},find=s=>host.all().find(x=>x.textContent?.includes(s)),click=async s=>{await find(s).onclick();await new Promise(r=>setImmediate(r))};
vm.runInNewContext(src,{window,document:{createElement:t=>new E(t)},Option:E});
const company='03bcf48e-a4f5-4427-9aba-b0f91f39b16b',customer='C1',job='J1',invoice='I1';
let issued=0,foreign=false;
const client={rpc:async(name,a)=>{
 const data={company:foreign?'wrong':company,simulation:true,posting:false};
 if(name==='ywi_927_receivables'){
  if(a.p_approved){assert.equal(a.p_issue_job,job);issued++}
  return {data:{...data,receipt:{job,invoice},statement:{customer,gross:113,credits:0,paid:0,original:113,trial:0,outstanding:113,held:13,available:100,unapplied:0,entries:[{invoice,remaining:113,held:13,available:100}]}}};
 }
 if(name==='ywi_927_draft')return {data:{...data,draft:{job,invoice,customer,saved:true,gross:113,subtotal:100,extras:0,tax:13,credit:0,paid:0,balance:113,held:13,simulated:0,collectible:100,lines:[{description:'Test',quantity:1,unit_price_cad:100,line_total_cad:100}]}}};
 if(name==='ywi_927_slot')return {data:{...data,slot:{booking:'B1',dispatch:false,crew:'Crew1',start:a.p_start,finish:'2026-12-30T11:00',holds:['Crew already assigned'],conflicts:['J2']}}};
 assert.equal(name,'ywi_927_demo');
 const row=a.p_kind==='bookings'?{ref:'B1',data:{scheduled_start:'2026-12-30T10:00',status:'confirmed',service_key:'landscape'}}:{ref:job,data:{customer_ref:customer}};
 return {data:{...data,kinds:[['work_orders',1],['bookings',1]],services:['landscape'],rows:[row],count:1}}
}};
window.YW927Demo.mount(host,{getClient:()=>client,companyId:()=>company,allowed:()=>true});
await click('Open demonstration records');assert.ok(find('Issue saved trial invoice').hidden);await click('Review draft and balance');assert.equal(find('Issue saved trial invoice').hidden,false);
await click('Issue saved trial invoice');assert.equal(issued,1);assert.ok(find('Trial invoice recorded'));assert.ok(find('Available for payment simulation 100.00 CAD'));
foreign=true;await click('Reconcile payer statement');assert.ok(find('Statement unavailable'));foreign=false;
const k=host.all().find(x=>x['aria-label']==='Demo records');k.value='bookings';k.onchange();await new Promise(r=>setImmediate(r));
await click('Check trial time');assert.ok(find('Review conflict J2'));foreign=true;await click('Check trial time');assert.ok(!find('Review conflict J2'));assert.ok(find('Unable to check this slot'));
console.log('Invoice, statement, conflict and foreign response checks passed');
