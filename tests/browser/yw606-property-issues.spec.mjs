import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
for(const width of [390,768,1440])test('YW606 private service reports and zone markers '+width,async({page})=>{
 await page.setViewportSize({width,height:900});
 await page.route('https://issues-fixture.invalid/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'}));
 await page.goto('https://issues-fixture.invalid/');
 await page.setContent('<style>'+fs.readFileSync('theme-yw602.css','utf8')+'</style><main class="yw602-customer-page"><section id="portal"></section></main>');
 await page.evaluate(({actor,company,site,zone})=>{
  window.calls=[];window.issues=[];
  const ts='2026-11-30T18:00:00Z';
  window.sb={auth:{getUser:async()=>({data:{user:{id:actor}}})},rpc:async(name,{p_action,p_payload})=>{
   window.calls.push({p_action,p_payload});
   if(p_action==='list')return {data:{state:'authorized_properties',properties:[{company_id:company,site_id:site,company_name:'Fixture contractor',site_name:'Fixture property',access_role:'resident'}]}};
   if(p_action==='overview')return {data:{state:'property_overview',company_id:company,site_id:site,access_role:'resident',billing_performed:false,zones:[{id:zone,zone_name:'North bed',x:1000,y:1000,w:4000,h:4000}],work_orders:[],changes:[],service_issues:window.issues}};
   if(p_action==='issue_report'){window.issues=[{id:p_payload.issue_id,zone_id:zone,kind:p_payload.kind,priority:p_payload.priority,description:p_payload.description,status:'reported',revision:1,own_report:true,updated_at:ts,timeline:[{revision:1,status:'reported',recorded_at:ts}]}];return {data:{state:'issue_reported',revision:1,billing_performed:false}};}
   if(p_action==='issue_withdraw'){const i=window.issues[0];i.status='withdrawn';i.revision=2;i.timeline.push({revision:2,status:'withdrawn',note:p_payload.note,recorded_at:ts});return {data:{state:'issue_updated',revision:2,billing_performed:false}};}
   return {error:{message:'denied'}};
  }};
 },{actor:id(1),company:id(10),site:id(20),zone:id(40)});
 await page.addScriptTag({content:fs.readFileSync('js/yw602-property-portal.js','utf8')});
 await page.evaluate(()=>{window.portal=window.YW602PropertyPortal.mount(document.querySelector('#portal'),{getClient:()=>window.sb});});
 await page.getByRole('button',{name:'Refresh authorized properties'}).click();
 await page.locator('select[name=property]').selectOption(id(10)+':'+id(20));
 await page.locator('select[name=issue_zone]').selectOption(id(40));
 await page.locator('select[name=issue_kind]').selectOption('maintenance');
 await page.locator('textarea[name=issue_description]').fill('North bed needs attention');
 await page.getByLabel('I confirm this report for office review.').check();
 await page.getByRole('button',{name:'Report property issue'}).click();
 await expect(page.getByText('maintenance: North bed needs attention')).toBeVisible();
 await expect(page.getByRole('button',{name:'North bed · 0 change request(s) · 1 open service issue(s)',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Record acknowledged'})).toHaveCount(0);
 await page.locator('input[name=issue_reason]').fill('Issue resolved by reporter');
 await page.getByRole('button',{name:'Withdraw my report'}).click();
 await expect(page.getByText('withdrawn · routine')).toBeVisible();
 await expect(page.getByRole('button',{name:'North bed · 0 change request(s) · 0 open service issue(s)',exact:true})).toBeVisible();
 const calls=await page.evaluate(()=>window.calls.filter(c=>['issue_report','issue_withdraw'].includes(c.p_action)));
 expect(calls).toHaveLength(2);
 expect(calls[1].p_payload.expected_revision).toBe(1);
 expect(calls[1].p_payload.issue_id).toBe(calls[0].p_payload.issue_id);
 await page.evaluate(()=>window.portal.reset());
 await expect(page.locator('#portal')).not.toContainText('North bed needs attention');
});

test('YW628 owner condition timeline shows only authorized zone history and withholds inconsistent events',async({page})=>{
 await page.setContent('<section id="portal"></section>');
 await page.evaluate(({actor,company,site,north,south,issue})=>{
  const row={id:issue,zone_id:north,kind:'maintenance',priority:'routine',description:'Recorded north drainage observation',status:'acknowledged',revision:2,updated_at:'2026-12-02T18:00:00Z',timeline:[{revision:1,status:'reported',recorded_at:'2026-12-01T18:00:00Z'},{revision:2,status:'acknowledged',recorded_at:'2026-12-02T18:00:00Z',note:'Office review only'}]};
  window.bad=false;
  window.sb={auth:{getUser:async()=>({data:{user:{id:actor}}})},rpc:async(name,{p_action})=>p_action==='list'?{data:{state:'authorized_properties',properties:[{company_id:company,site_id:site,company_name:'Fixture contractor',site_name:'Fixture property',access_role:'owner'}]}}:{data:{state:'property_overview',company_id:company,site_id:site,access_role:'owner',billing_performed:false,zones:[{id:north,zone_name:'North bed'},{id:south,zone_name:'South bed'}],work_orders:[],changes:[],service_issues:[window.bad?{...row,revision:3}:row]}}};
 },{actor:id(1),company:id(10),site:id(20),north:id(40),south:id(41),issue:id(50)});
 await page.addScriptTag({content:fs.readFileSync('js/yw602-property-portal.js','utf8')});
 await page.evaluate(company=>window.YW602PropertyPortal.mount(document.querySelector('#portal'),{getClient:()=>window.sb,allowed:()=>true,companyOnly:true,companyId:()=>company}),id(10));
 await page.getByRole('button',{name:'Refresh authorized properties'}).click();
 await page.locator('select[name=property]').selectOption(id(10)+':'+id(20));
 const history=page.locator('section').filter({has:page.getByRole('heading',{name:'Property condition history',exact:true})}).last();
 await expect(history.getByRole('listitem')).toHaveCount(2);
 await expect(history.getByRole('listitem').first()).toContainText('acknowledged');
 await page.locator('select[name=condition_history_zone]').selectOption(id(41));
 await expect(history).toContainText('No recorded condition events for this selection.');
 await page.evaluate(()=>window.bad=true);
 await page.getByRole('button',{name:'Refresh authorized properties'}).click();
 await page.locator('select[name=property]').selectOption(id(10)+':'+id(20));
 await expect(history).toContainText('Condition history withheld');
 await expect(history.getByRole('listitem')).toHaveCount(0);
});
