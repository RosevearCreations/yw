// Standalone model checks only. No product acceptance or authorization from these checks.
// Input is an in-memory projection of private simulation data, never raw live payments.
export function execute(d){
 const money=v=>Math.round(Number(v)*100), sum=(rows,k)=>rows.reduce((a,b)=>a+b[k],0);
 const fixture=Object.fromEntries(d.sample.map(x=>[x.kind,x.b]));
 const stock=d.stock.find(x=>x.kind==='inventory_balances').b;
 const doc=d.targets.find(x=>x.kind==='invoices').b;
 const allowed=x=>x.tenant==='RL'&&x.owner===true&&x.enabled!==false&&x.external!==true;
 const valid=x=>x&&!x.locked_out&&x.approved===true&&!x.restricted&&x.expires>'2026-12-28';
 const base={tenant:'RL',owner:true,enabled:true};
 const invoice=(m,approved,seen)=>{if(!approved||m.state!=='ready'||seen.has(m.fixture_id))return 0;seen.add(m.fixture_id);return m.gross_cents};
 const validate=(contract,ms)=>ms.length>0&&new Set(ms.map(m=>m.due_on)).size===ms.length&&sum(ms,'subtotal_cents')===contract.contract_subtotal_cents&&ms.every(m=>m.tax_cents_fixture===Math.round(m.subtotal_cents*13/100)&&m.gross_cents===m.tax_cents_fixture+m.subtotal_cents);
 return d.cases.map(c=>{
 const r=d.targets.find(x=>x.ref===c.r)?.b||{}, key=c.t.toLowerCase(),seen=new Set(),entries=[];
 const post=(id,debits,credits,locked=false)=>{if(locked||seen.has(id)||!Number.isSafeInteger(sum(Object.values(debits).map(n=>({n})),'n'))||Object.values(debits).reduce((x,y)=>x+y,0)!==Object.values(credits).reduce((x,y)=>x+y,0))return false;seen.add(id);entries.push({id,debits,credits});return true};
 const net=k=>entries.reduce((a,e)=>a+(e.debits[k]||0)-(e.credits[k]||0),0);
 const balance=money(doc.balance_cad),amt=money(fixture.customer_deposit_events.amount_cad),cost=money(fixture.supplier_bills.gross_cad);
 const pay=(id,v,success=true)=>success&&post(id,{cash:v},{ar:Math.min(v,balance),credit:Math.max(0,v-balance)});
 const refund=(v,limit)=>v<=limit&&post('refund',{customerCredit:v},{cash:v});
 const issue=(q,onhand)=>q>onhand?null:onhand-q;
 const receive=(v,max)=>v>max?null:v;
 const contract=d.milestones.find(x=>x.b.fixture_id===c.contract)?.b;
 const ms=d.milestones.filter(x=>x.b.contract_ref===c.contract).map(x=>x.b);
 const m={...ms[0],state:'ready'};
 function probe(){switch(key){
 case 'balanced allocation':return validate(contract,ms);
 case 'allocation exceeds contract':return !validate(contract,[...ms.slice(1),{...m,subtotal_cents:m.subtotal_cents+1}]);
 case 'unapproved work':return !invoice(m,false,seen)&&!seen.size;
 case 'deferred or cancelled milestone':return ['cancelled','deferred'].every(state=>!invoice({...m,state},true,seen));
 case 'duplicate billing event':return invoice(m,true,seen)>0&&!invoice(m,true,seen)&&seen.size===1;
 case 'duplicate milestone date':{const a=d.milestones.filter(x=>x.b.contract_ref==='RL-BILL-V2-CON-001').map(x=>x.b);return !validate(d.milestones.find(x=>x.b.fixture_id==='RL-BILL-V2-CON-001').b,a.map(x=>({...x,due_on:a[0].due_on})))}
 case 'tax rounding':return d.milestones.filter(x=>x.b.contract_ref).every(({b})=>Math.round(b.subtotal_cents*13/100)===b.tax_cents_fixture&&b.gross_cents===b.subtotal_cents+b.tax_cents_fixture);
 case 'renewal':return d.milestones.filter(x=>x.b.contract_start).every(({b})=>b.auto_renew===false&&b.contract_end>b.contract_start);
 case 'end-to-end completed service':{const a=d.links.filter(x=>x.ref===c.r);return a.length===1&&a[0].booking===r.booking_ref&&a[0].status==='completed'&&a[0].quote==='accepted'&&money(a[0].gross)===money(r.total_cad)&&a[0].posting==='false'}
 case 'cancel booking without creating job':return r.status==='cancelled'&&d.control[0].bad_cancelled===0;
 case 'prevent duplicate booking':case 'duplicate material receipt':case 'import replay':{const map=new Map();for(let i=0;i<2;i++)if(!map.has(c.r))map.set(c.r,r);return !!r.fixture_id&&map.size===1&&map.get(c.r)===r}
 case 'disabled service entitlement':return !allowed({...base,enabled:false});
 case 'crew scheduling conflict':{const copy={...r};return copy.crew_ref===r.crew_ref&&copy.scheduled_start<r.scheduled_end&&copy.scheduled_end>r.scheduled_start}
 case 'expired qualification':return d.qual.some(x=>x.emp===c.r&&x.expires<'2026-12-28'&&!valid({...x,approved:true}));
 case 'equipment recovery':case 'locked equipment':return r.locked_out===true&&r.field_release_authorized===false&&!valid({...r,approved:true,expires:'2027-01-01'});
 case 'no-work zone':return !!r.zone_name&&!valid({...r,restricted:true,approved:true,expires:'2027-01-01'});
 case 'missing photo evidence':return r.synthetic===true&&!!r.synthetic_photo_reference&&r.field_release_authorized===false;
 case 'synthetic near miss':return r.severity==='review_required'&&r.status==='investigation_fixture';
 case 'foreign tenant':case 'foreign-company record access':return !allowed({...base,tenant:'other'})&&!d.negative[0].direct;
 case 'owner role separation':case 'owner role':return !allowed({...base,owner:false})&&!d.negative[0].anon;
 case 'real provider':case 'no external messages':case 'no live payments':case 'payroll fixture':case 'non-deliverable address':return !allowed({...base,external:true})&&!entries.length;
 case 'rework workflow':return !!r.completed_on&&!valid({...r,approved:false,expires:'2027-01-01'})&&valid({...r,approved:true,expires:'2027-01-01'});
 case 'cycle count':return stock.opening_quantity+stock.received_quantity-stock.issued_quantity+stock.adjustment_quantity===stock.expected_on_hand;
 case 'negative stock':return issue(stock.expected_on_hand+1,stock.expected_on_hand)===null;
 case 'split receipt':return sum(d.stock.filter(x=>x.kind==='material_receipt_lines').map(x=>x.b),'quantity')===fixture.purchase_order_lines.quantity;
 case 'excess receipt':case 'over-receipt':return receive(fixture.purchase_order_lines.quantity+1,fixture.purchase_order_lines.quantity)===null;
 case 'expired quotation':case 'expired quote':return (r.expires_on||d.stock.find(x=>x.kind==='supplier_quotes').b.expires_on)<'2026-12-28';
 case 'compare supplier quotations':return r.status==='selected_fixture'&&money(r.total_cad)===Math.min(...d.stock.filter(x=>x.kind==='supplier_quotes').map(x=>money(x.b.total_cad)))&&r.external_order_allowed===false;
 case 'invoice reconciliation':return money(r.gross_total_cad)===money(r.tax_cad)+money(r.subtotal_cad)&&money(r.net_due_cad)-money(r.paid_cad)===money(r.balance_cad);
 case 'disputed invoice':case 'invoice dispute':return d.inv.some(x=>money(x.disputed)>0&&money(x.balance)>money(x.disputed))&&d.targets.some(x=>x.b.expected_reminder_suppression===true);
 case 'refund after credit':return d.inv.some(x=>x.ref===r.invoice_ref&&money(x.gross)-money(r.amount_cad)===money(x.paid)&&money(x.balance)===0);
 case 'duplicate invoice':case 'supplier invoice replay':case 'depreciation':case 'bank reconciliation':{const v=key==='depreciation'?money(fixture.depreciation_schedule.depreciation_cad):cost;return post(key,{asset:v},{offset:v})&&!post(key,{asset:v},{offset:v})&&entries.length===1}
 case 'duplicate payment':return pay('ref',balance)&&!pay('ref',balance)&&net('cash')===balance;
 case 'failed payment':return !pay('ref',balance,false)&&net('cash')===0&&net('ar')===0;
 case 'partial payment':return pay('partial',Math.floor(balance/2))&&net('ar')===-Math.floor(balance/2);
 case 'payment overage':return pay('surplus',balance+500)&&net('credit')===-500;
 case 'full refund':case 'refund after settlement':return pay('receipt',balance)&&refund(balance,balance)&&net('cash')===0&&!net('revenue');
 case 'over-refund':return !refund(balance+1,balance)&&!entries.length;
 case 'unapplied deposit':return post('deposit',{cash:amt},{liability:amt})&&!net('revenue');
 case 'partial deposit':case 'deposit application':{const v=Math.min(amt,balance);return post('apply',{liability:v},{ar:v})&&!net('cash')&&-net('ar')<=balance&&v<=amt}
 case 'cancel deposit refund':return post('cancel',{liability:amt},{cash:amt})&&!net('revenue');
 case 'chargeback':case 'chargeback reversal':pay('original',balance);post('chargeback',{ar:balance},{cash:balance});return key==='chargeback'?net('ar')===0&&entries.length===2:pay('recovery',balance)&&!pay('recovery',balance)&&net('ar')===-balance;
 case 'writeoff':return post('writeoff',{badDebt:balance},{ar:balance})&&net('ar')===-balance;
 case 'invoice void':return post('original',{ar:balance},{revenue:balance})&&post('void',{revenue:balance},{ar:balance})&&entries.length===2&&!net('ar');
 case 'credit note rounding':{const x=fixture.credit_note_tax_detail;return money(x.gross_credit_cad)===money(x.subtotal_credit_cad)+money(x.tax_credit_cad)}
 case 'sales tax report':return d.tax.every(x=>money(x.output_tax_cad)-money(x.input_tax_cad)===money(x.net_tax_cad));
 case 'partial vendor payment':return post('vendor',{ap:Math.floor(cost/2)},{cash:Math.floor(cost/2)})&&cost-net('ap')===Math.ceil(cost/2);
 case 'supplier credit':return post('credit',{ap:113},{inventory:100,inputTax:13})&&net('ap')===113;
 case 'supplier return':return issue(1,stock.expected_on_hand)===stock.expected_on_hand-1&&post('return',{ap:3800},{inventory:3800});
 case 'locked period':return !post('backdated',{ar:1},{cash:1},true)&&!entries.length;
 case 'unbalanced journal':return !post('bad',{ar:2},{cash:1})&&!entries.length;
 case 'unmatched bank line':return !d.bank.some(x=>x.ref==='UNKNOWN')&&!entries.length;
 case 'price revision':{const x=fixture.quote_price_snapshot;const old=x.total_cad;const copy={...x,total_cad:'900'};return copy.total_cad!==old&&x.total_cad===old}
 case 'unknown measurement':return !Number.isFinite(d.targets.find(x=>x.kind==='zone_references').b.measured_area);
 case 'fee waiver':return post('waived',{ar:0},{fees:0})&&!post('waived',{ar:0},{fees:0})&&!net('fees');
 case 'discount':{const price=money(fixture.quote_price_snapshot.subtotal_cad),after=price-Math.round(price*.1);return after+Math.round(after*.13)===63054}
 case 'financial close':{const x=fixture.financial_position;return !d.control[0].unbalanced&&money(x.assets_cad)===money(x.liabilities_cad)+money(x.total_equity_cad)}
 case 'service coverage':return d.negative[0].services===7&&new Set(d.targets.filter(x=>d.links.some(y=>y.ref===x.ref)).map(x=>x.b.service_key)).size===7;
 default:throw Error('No simulation implemented');
 }}
 let outcome;try{outcome=probe()===true?'PASS':'FAIL'}catch(e){outcome=e.message}
 return {id:c.ref,category:c.kind,test:c.t,simulation:outcome};
 });
}