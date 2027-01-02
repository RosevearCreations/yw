import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const js=readFileSync(new URL('../js/yw927-demo.js',import.meta.url),'utf8');
const context={window:{}};
vm.runInNewContext(js.replace('window.YW927Demo={mount}', 'window.YW927Demo={costPlan,paymentPlan}'),context);
const {costPlan,paymentPlan}=context.window.YW927Demo;
const d={revenue:620,labour:198,materials:76,contribution:346};
const plan=costPlan(d,90,40,50,30,10,400);
assert.equal(plan.net,19600);
assert.equal(plan.variance,-2400);
assert.equal(plan.margin,'31.61%');
assert.equal(costPlan({...d,labour:180.5,contribution:363.5},90,40,50,30,10,400).net,21350);
assert.equal(costPlan({...d,revenue:0,contribution:-274},1,1,0,0,0,0).margin,'Unavailable');
for(const bad of [-1,'',null,'1.005',Infinity,'1e2'])assert.throws(()=>costPlan(d,0,0,bad,0,0,0));
assert.throws(()=>costPlan(d,90,0,0,0,0,0));
assert.throws(()=>costPlan({...d,materials:75},0,0,0,0,0,0));
const s={as_of:'2026-12-08',available:8,held:2,outstanding:10,
 entries:[0,1,30,31,60,61,90,91].map((age,i)=>({invoice:'I'+i,due:new Date(Date.parse('2026-12-08')-age*86400000).toISOString().slice(0,10),remaining:i===7?3:1,held:i===7?2:0,available:1}))};
const a=paymentPlan(s,'1.01');
assert.deepEqual([...a.buckets],[100,200,200,200,100]);
assert.equal(a.lines[0].invoice,'I7');
assert.equal(a.lines[1].applied,1);
assert.equal(a.after,699);
assert.equal(a.held,200);
assert.equal(s.entries[0].invoice,'I0');
assert.throws(()=>paymentPlan(s,8.01));
assert.throws(()=>paymentPlan({...s,held:0},1));
for(const patch of [{due:'2026-02-30'},{invoice:'I2'},{available:2},{held:-1}]){
 const copy=structuredClone(s);Object.assign(copy.entries[0],patch);assert.throws(()=>paymentPlan(copy,1));
}
console.log('Cost, ageing and dispute preview checks passed');
