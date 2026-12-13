import {test,expect} from '@playwright/test';
import fs from 'node:fs';
const navigation=fs.readFileSync('js/yw620-company-navigation.js','utf8');
const ledger=fs.readFileSync('js/yw620-ledger-review.js','utf8');
const css=fs.readFileSync('theme-yw620.css','utf8');
test('six owner categories, verified service tiles, focused finance, no bypass',async({page})=>{
 await page.setContent('<header><div id="yw579TierHost"><div id="yw579ModuleTier"><p id="yw579ServiceStatus"></p></div><div id="yw579ToolsTier"></div></div></header><section class="yw602-property-panel" id="yw620Ledger">Ledger detail</section><section class="yw602-property-panel" id="yw619Costs">Cost detail</section>');
 await page.evaluate(()=>{
 location.hash='company';
 const c='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
 window.YWI_AUTH={getState:()=>({isAuthenticated:true,user:{id:'fixture'},role:'owner'})};
 window.YWIDualWorkspace={ownedRoster:()=>[{id:c,name:'Rosevear Landscaping'}]};
 window.YW579Navigation={snapshot:()=>({companyId:c}),available:()=>false};
 window.YWISecurity={canViewSection:id=>id==='today'};
 window.YWIRouter={showSection:id=>{window.opened=id;}};
 });
 await page.addStyleTag({content:css});await page.addScriptTag({content:navigation});
 const nav=page.getByRole('navigation',{name:'Company main categories'});
 await expect(nav.getByRole('button')).toHaveCount(6);
 await expect(nav.getByRole('button',{name:'Today',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('button',{name:/Jobs & dispatch/})).toBeDisabled();
 await nav.getByRole('button',{name:'Services',exact:true}).click();
 await expect(page.getByRole('button',{name:/Refresh company services/})).toBeVisible();
 await expect(page.getByRole('button',{name:/Not verified \/ enabled/})).toHaveCount(0);
 await nav.getByRole('button',{name:'Finance',exact:true}).click();
 await page.getByRole('button',{name:/General ledger/}).click();
 await expect(page.locator('#yw620Ledger')).toBeVisible();
 await expect(page.locator('#yw619Costs')).toBeHidden();
 await nav.getByRole('button',{name:'Management',exact:true}).click();
 await expect(page.locator('#yw620Ledger')).toBeHidden();
 await page.setViewportSize({width:390,height:844});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=390)).toBeTruthy();
 await page.evaluate(()=>{location.hash='sysop';});
 await expect(page.locator('#yw620Navigation')).toBeHidden();
});
test('ledger reports fixture limitations and discrepancy status',async({page})=>{
 await page.setContent('<section id="host"></section>');await page.addScriptTag({content:ledger});
 await page.evaluate(()=>{
 const c='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
 const d={company_id:c,state:'private_ledger_review',posting_authorized:false,external_actions_authorized:false,tax_filing_authorized:false,independent_bank_verified:false,journal_count:1,line_count:3,debits_cad:113,credits_cad:113,journal_errors:0,account_errors:0,tax_errors:0,bank_errors:1,bank_line_count:2,accounts:[],tax_periods:[],bank_periods:[]};
 window.YW620Ledger.mount(document.querySelector('#host'),{getClient:()=>({auth:{getUser:async()=>({data:{user:{id:'fixture'}}})},rpc:async()=>({data:d})}),allowed:()=>true,companyId:()=>c});
 });
 await page.getByRole('button',{name:'Reconcile simulated ledger'}).click();
 await expect(page.getByRole('status')).toContainText('HOLD');
 await expect(page.getByRole('status')).toContainText('No tax filing, independent bank verification or live posting');
});

test('YW628 tenant cards survive non-company hash, restore brand, and hide disabled services',async({page})=>{
 await page.setContent('<header><div class="header-top"><h1>Yard Workers Inc. Southern Ontario Operations</h1></div><div id="yw579TierHost"><div id="yw579WorkspaceTier">Legacy workspace</div><div id="yw579ModuleTier"><p id="yw579ServiceStatus">Legacy module menu</p></div><div id="yw579ToolsTier">Legacy tools</div></div></header><div class="slave-shell-banner">Provider architecture</div><nav id="mobileQuickNav">Old shortcuts</nav>');
 await page.evaluate(()=>{
 location.hash='jobs';
 const c='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
 window.YWI_AUTH={getState:()=>({isAuthenticated:true,user:{id:'fixture'},role:'owner'})};
 window.YWIDualWorkspace={ownedRoster:()=>[{id:c,name:'Rosevear Landscaping'}],isSysopVerified:()=>false};
 window.YW579Navigation={snapshot:()=>({companyId:c,verified:true,enabledServices:['landscape']}),available:k=>k==='landscape',choose:k=>{window.__chosen=k;}};
 window.YWISecurity={canViewSection:id=>['today','jobs','toolbox','inspect'].includes(id)};
 window.YWIRouter={showSection:id=>{location.hash=id;document.dispatchEvent(new Event('ywi:route-shown'));}};
 });
 await page.addStyleTag({content:css});await page.addScriptTag({content:navigation});
 await expect(page.getByRole('heading',{name:'Rosevear Landscaping',exact:true})).toBeVisible();
 await expect(page.getByText('Powered by Yard Workers')).toBeVisible();
 await expect(page.locator('#yw620Navigation')).toBeVisible();
 await expect(page.locator('#yw579WorkspaceTier')).toBeHidden();
 await expect(page.locator('#yw579ModuleTier')).toBeHidden();
 await expect(page.locator('.slave-shell-banner')).toBeHidden();
 await page.getByRole('button',{name:'Safety / OHSA',exact:true}).click();
 await expect(page.getByRole('button',{name:/Toolbox talks/})).toBeEnabled();
 await expect(page.getByRole('button',{name:/Safety reports/})).toBeDisabled();
 await page.getByRole('button',{name:'Services',exact:true}).click();
 await expect(page.getByRole('button',{name:/Landscaping Mowing/})).toBeVisible();
 await expect(page.getByRole('button',{name:/Snow plowing Commercial/})).toHaveCount(0);
 await page.evaluate(()=>{location.hash='jobs';document.dispatchEvent(new Event('ywi:route-shown'));});
 await expect(page.locator('#yw620Navigation')).toBeVisible();
 await page.evaluate(()=>{location.hash='sysop';document.dispatchEvent(new Event('ywi:route-shown'));});
 await expect(page.locator('#yw620Navigation')).toBeHidden();
 await expect(page.getByRole('heading',{name:'Yard Workers Inc. Southern Ontario Operations'})).toBeVisible();
});

test('YW629 service configuration and connection review do not gate local company work',async({page})=>{
 await page.setContent('<header><div id="yw579TierHost"></div></header><details id="owner420"><summary>Settings</summary></details><details id="yw601Panel"><summary>Connection</summary><input id="yw601Company"></details>');
 await page.evaluate(()=>{
  location.hash='company';const id='03bcf48e-a4f5-4427-9aba-b0f91f39b16b';
  window.YWI_AUTH={getState:()=>({isAuthenticated:true,user:{id:'fixture'},role:'owner'})};
  window.YWIDualWorkspace={ownedRoster:()=>[{id,name:'Rosevear Landscaping'}]};
  window.YW579Navigation={snapshot:()=>({companyId:id,verified:false,settingsVerified:true,configuredCount:0}),available:()=>false};
  window.YWISecurity={canViewSection:()=>true};window.YWIRouter={showSection:id=>{window.__opened=id;}};
 });
 await page.addScriptTag({content:navigation});
 await page.getByRole('button',{name:'Services',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('0 of 7 services configured');
 await page.getByRole('button',{name:/Company service settings/}).click();
 expect(await page.evaluate(()=>window.__opened)).toBe('settings');
 await page.getByRole('button',{name:'Management',exact:true}).click();
 await page.getByRole('button',{name:/Integration continuity/}).click();
 await expect(page.locator('#yw601Company')).toHaveValue('03bcf48e-a4f5-4427-9aba-b0f91f39b16b');
 await page.getByRole('button',{name:'Today',exact:true}).click();
 await expect(page.getByRole('button',{name:/Jobs & dispatch/})).toBeEnabled();
});

test('YW630 search preserves keyboard focus and never enables restricted work areas',async({page})=>{
 await page.setContent('<header><div id="yw579TierHost"></div></header>');
 await page.evaluate(()=>{location.hash='company';const id='fixture-company';window.YWI_AUTH={getState:()=>({isAuthenticated:true,user:{id:'fixture'},role:'owner'})};window.YWIDualWorkspace={ownedRoster:()=>[{id,name:'Rosevear Landscaping'}]};window.YW579Navigation={snapshot:()=>({companyId:id})};window.YWISecurity={canViewSection:id=>id==='today'};window.YWIRouter={showSection:id=>{window.opened=id;}};});
 await page.addStyleTag({content:css});await page.addScriptTag({content:navigation});
 const search=page.getByRole('searchbox',{name:'Find a work area'});
 await search.fill('dispatch');await expect(page.getByRole('button',{name:/Jobs & dispatch/})).toBeDisabled();await expect(page.getByRole('button',{name:/Appointments & tasks/})).toBeHidden();
 await search.fill('appointments');const card=page.getByRole('button',{name:/Appointments & tasks/});await card.focus();
 await page.evaluate(()=>{for(let i=0;i<10;i++)document.dispatchEvent(new Event('ywi:module-permissions-changed'));});
 await expect(card).toBeFocused();await card.press('Enter');expect(await page.evaluate(()=>window.opened)).toBe('today');
 await search.fill('not-a-match');await expect(page.getByText('0 work areas shown')).toBeVisible();
 await page.getByRole('button',{name:'Finance',exact:true}).click();await expect(search).toHaveValue('');
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();}
 await search.fill('payroll');await page.evaluate(()=>{location.hash='sysop';document.dispatchEvent(new Event('ywi:route-shown'));});await expect(page.locator('#yw620Navigation')).toBeHidden();await expect(page.locator('#yw630WorkAreaSearch')).toHaveValue('');
});
