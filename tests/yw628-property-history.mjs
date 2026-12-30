import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const src=readFileSync(new URL('../js/yw927-demo.js',import.meta.url),'utf8');
class E{
 focus(){} constructor(tag){this.value='';this.tag=tag;this.children=[];this.style={};this.isConnected=true}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 setAttribute(k,v){this[k]=v}
 all(){return [this,...this.children.flatMap(x=>x.all())]}
}
const host=new E('host'),window={},find=s=>host.all().find(x=>x.textContent?.includes(s)),click=async s=>{await find(s).onclick();await new Promise(r=>setImmediate(r))};
vm.runInNewContext(src,{window,document:{createElement:t=>new E(t)},Option:E});
const company='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
let current=company;
const records={
 property_references:[{ref:'P1',data:{customer_ref:'C1'}}],
 bookings:Array.from({length:21},(_,i)=>({ref:'B'+i,data:{property_ref:'P1',customer_ref:'C1',scheduled_start:'2026-12-01',service_key:i?'landscape':'septic',status:i?'completed':'cancelled'}})),
 work_orders:[{ref:'W1',data:{property_ref:'P1',customer_ref:'C1',booking_ref:'B1'}}],
 images:[{ref:'P1-front',data:{group_ref:'P1',category:'properties',object_path:'front'}},{ref:'P10-side',data:{group_ref:'P10',category:'properties',object_path:'side'}}]
};
const calls=[];
const client={rpc:async(name,args)=>{
 calls.push(args);
 const group=records[args.p_kind]||[],offset=(args.p_page||0)*20;
 return {data:{company,simulation:true,posting:false,kinds:[['property_references',1]],services:[],count:group.length,rows:group.slice(offset,offset+20)}}
}};
const panel=window.YW927Demo.mount(host,{getClient:()=>client,companyId:()=>current,allowed:()=>true});
await click('Open demonstration records');
const field=name=>host.all().find(x=>x['aria-label']===name);
const k=field('Demo records');k.value='property_references';k.onchange();await new Promise(r=>setImmediate(r));
await click('Open property history');assert.ok(find('21 bookings · 20 completed'));assert.ok(find('1 property view available'));assert.ok(!find('P10-side'));
const filter=field('Property service');filter.value='septic';filter.onchange();assert.ok(find('1 booking · 0 completed'));assert.ok(!find('Work order W1'));
filter.value='';filter.onchange();await click('Work order W1');assert.equal(calls.at(-1).p_query,'W1');
await click('Back to previous results');assert.equal(calls.at(-1).p_kind,'property_references');
panel.reset();assert.equal(find('Back to previous results').hidden,true);
console.log('Property history, pagination, filtering and return passed');
