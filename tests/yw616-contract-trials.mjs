// Supply a JSON array of {kind,body} from the isolated demo records via stdin.
// Required kinds: supplemental_contracts, progress_billing_milestones, billing_acceptance_cases,
// recurring_contracts, employees, qualifications. Do not commit tenant exports.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../js/yw927-demo.js',import.meta.url),'utf8');
const {trialContract,trialQualifications}=vm.runInNewContext(src.slice(src.indexOf('function trialContract'),src.indexOf('function stockReplay'))+';({trialContract,trialQualifications})');
const rows=JSON.parse(readFileSync(0,'utf8'));
const all=k=>rows.filter(x=>x.kind===k).map(x=>x.body);
const contracts=all('supplemental_contracts'),milestones=all('progress_billing_milestones');
const tests=all('billing_acceptance_cases');
assert.equal(tests.length,41);assert.equal(contracts.length,7);assert.equal(milestones.length,26);
for(const t of tests){
 const c=t.contract_ref?contracts.find(x=>x.fixture_id===t.contract_ref):contracts[0];
 const ms=milestones.filter(x=>x.contract_ref===c.fixture_id);
 let access=true;
 const make=()=>trialContract(c,ms,()=>access);
 const {read,act}=make(),id=ms[0].fixture_id;
 const issue=()=>{act('approve',id);return act('issue',id)};
 switch(t.title){
 case 'balanced allocation':assert.equal(read().rows.length,ms.length);assert.ok(read().rows.every(x=>!x.invoice));break;
 case 'allocation exceeds contract':assert.throws(()=>trialContract({...c,contract_subtotal_cents:c.contract_subtotal_cents-1},ms,()=>true),/Allocation/);break;
 case 'unapproved work':assert.throws(()=>act('issue',id),/Approval/);break;
 case 'duplicate billing event':assert.deepEqual(issue(),act('issue',id));assert.equal(read().rows.filter(x=>x.invoice).length,1);break;
 case 'deferred or cancelled milestone':act('defer',id);assert.throws(()=>act('issue',id));assert.throws(()=>act('approve',id));act('stop',id);assert.throws(()=>act('issue',id));break;
 case 'duplicate milestone date':assert.throws(()=>trialContract(c,ms.map((x,i)=>i===1?{...x,due_on:ms[0].due_on}:x),()=>true),/duplicate/);break;
 case 'foreign tenant':access=false;assert.throws(read,/Workspace/);assert.throws(()=>act('cancel'),/Workspace/);break;
 case 'renewal':assert.throws(()=>act('renew',null,{}));act('renew',null,{approved:true,start:'2031-01-01',end:'2032-01-01'});assert.ok(read().term);break;
 case 'tax rounding':for(const x of milestones)assert.equal(x.gross_cents,x.subtotal_cents+Math.floor((13*x.subtotal_cents+50)/100));break;
 case 'partial deposit':issue();for(const [amount,available] of [[101,100],[ms[0].gross_cents+1,1e8]])assert.throws(()=>act('deposit',id,{approved:true,amount,available}));act('deposit',id,{approved:true,amount:50,available:100});assert.equal(read().rows[0].applied,50);break;
 case 'refund after settlement':issue();const tx=act('deposit',id,{approved:true,amount:100,available:100}).rows[0].transaction;assert.throws(()=>act('refund',id,{source:'other',amount:100}));act('refund',id,{source:tx,amount:100});assert.ok(read().rows[0].credit.endsWith(tx));assert.throws(()=>act('refund',id,{source:tx,amount:1}));break;
 default:throw Error(t.title);
 }
 console.log('trial PASS',t.fixture_id);
}
const visits=all('recurring_contracts');assert.equal(visits.length,57);
for(const c of visits){const t=trialContract(c,[],()=>true);t.act('cancel');assert.throws(()=>t.act('renew',null,{approved:true,start:'2031-01-01',end:'2032-01-01'}),/cancelled/)}
const staff=all('employees'),certs=all('qualifications');assert.equal(staff.length,34);assert.equal(certs.length,98);
const flags=staff.filter(e=>trialQualifications(e,certs,'2026-12-29').hold);
for(const q of certs.filter(x=>x.status==='expired_fixture'))assert.ok(flags.some(e=>e.fixture_id===q.employee_ref));
console.log('employees held',flags.length);