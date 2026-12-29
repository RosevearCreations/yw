/* YW602 workspace identity and presentation. Shell remains an independently
 * verified control plane. Company and customer operations stay in their
 * original scoped authorities. No live statistics fabricated by artwork. */
(()=>{'use strict';
const $=id=>document.getElementById(id),root=document.documentElement;
const make=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const auth=()=>window.YWI_AUTH?.getState?.()||{};
const roster=()=>window.YWIDualWorkspace?.ownedRoster?.()||[];
const shell=()=>location.hash==='#sysop'&&window.YWIDualWorkspace?.isSysopVerified?.()===true;
const company=()=>roster().find(c=>c.id===window.YW579Navigation?.snapshot?.()?.companyId);
let portal=null,importer=null,resources=null,workforce=null,coverage=null,continuity=null,contracts=null,demoOps=null,demoFinance=null,receivables=null,costs=null,ledger=null,closeReview=null,context='',selected='';
const field=[['Landscaping','landscaping','Mowing, gardens and seasonal grounds care'],['Snow services','snow','Snow clearing and plowing'],['Construction','construction','Site grading and project work'],['Arboriculture','arboriculture','Tree care and maintenance'],['Septic','septic','Inspection and service'],['Ponds and parks','parks','Aquatic and recreational facilities']];
const control=[['Tenant management','tenants','Company enrollment and subscription administration'],['System health','health','Verified technical observations and support'],['Release control','release','Protected deployments and exception tracking'],['Privacy & support','support','Scoped diagnostics, not private company records']];
function gallery(host,items,mode){
 const grid=make('div');grid.className='yw602-gallery';
 for(const [index,[title,key,desc]] of items.entries()){
  const article=make('article');article.className='yw602-gallery-card';
  const pic=make('span');pic.className='yw602-art '+(mode==='shell'?'yw602-art-control':'yw602-art-field');pic.dataset.art=key;pic.setAttribute('aria-hidden','true');const cols=mode==='shell'?2:3;pic.style.backgroundPosition=((index%cols)*100/(cols-1))+'% '+(Math.floor(index/cols)*100)+'%';
  article.append(pic,make('h4',title),make('p',desc));grid.append(article);
 }
 host.append(grid,make('small',mode==='shell'?'Illustrative control imagery · not live monitoring results.':'Illustrative service imagery · not completed jobs or a claim that every service is enabled.'));
}
function init(){
 const nav=$('workspace550Nav');if(nav&&!$('yw602Context')){
  const band=make('div');band.id='yw602Context';band.setAttribute('role','status');band.setAttribute('aria-live','polite');nav.after(band);
 }
 const ch=$('workspace550Company');
 if(ch&&!$('yw602CompanyHome')){
  const area=make('section');area.id='yw602CompanyHome';area.className='yw602-company-home';area.hidden=true;
  area.append(make('h3','Rosevear Landscaping · example contractor'),make('p','Demonstrating how an outdoor service contractor uses Yard Workers.'));gallery(area,field,'company');ch.after(area);
  const bulk=make('section');bulk.id='yw610OwnerImport';bulk.className='yw602-property-panel';bulk.hidden=true;area.after(bulk);
  importer=window.YW610FolderImport?.mount(bulk,{getClient:()=>window.YWI_SB||window._sb,allowed:()=>auth().isAuthenticated===true&&!shell()&&location.hash==='#company'&&(company()?.id||selected||(roster().length===1?roster()[0].id:null))==='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'});
  const panel=make('section');panel.id='yw602OwnerPortal';panel.className='yw602-property-panel';panel.hidden=true;area.after(panel);
  portal=window.YW602PropertyPortal?.mount(panel,{getClient:()=>window.YWI_SB||window._sb,allowed:()=>auth().isAuthenticated===true&&!shell()&&location.hash==='#company'&&roster().length>0,companyOnly:true,companyId:()=>company()?.id||selected||(roster().length===1?roster()[0].id:null)});
 }
 const home=$('yw602CompanyHome');
 if(home&&!$('yw612Resources')){
  const panel=make('section');panel.id='yw612Resources';panel.className='yw602-property-panel';panel.hidden=true;home.after(panel);
  resources=window.YW612Resources?.mount(panel,{getClient:()=>window.YWI_SB||window._sb,allowed:()=>auth().isAuthenticated===true&&!shell()&&location.hash==='#company'&&roster().length>0,companyId:()=>company()?.id||selected||(roster().length===1?roster()[0].id:null)});
 }
 if(home&&!$('yw613Workforce')){
  const panel=make('section');panel.id='yw613Workforce';panel.className='yw602-property-panel';panel.hidden=true;home.after(panel);
  workforce=window.YW613Workforce?.mount(panel,{getClient:()=>window.YWI_SB||window._sb,allowed:()=>auth().isAuthenticated===true&&!shell()&&location.hash==='#company'&&roster().length>0,companyId:()=>company()?.id||selected||(roster().length===1?roster()[0].id:null)});
 }
 if(home&&!$('yw614Coverage')){
  const panel=make('section');panel.id='yw614Coverage';panel.className='yw602-property-panel';panel.hidden=true;home.after(panel);
  coverage=window.YW614Coverage?.mount(panel,{getClient:()=>window.YWI_SB||window._sb,allowed:()=>auth().isAuthenticated===true&&!shell()&&location.hash==='#company'&&roster().length>0,companyId:()=>company()?.id||selected||(roster().length===1?roster()[0].id:null)});
 }
 if(home&&!$('yw615Continuity')){
  const panel=make('section');panel.id='yw615Continuity';panel.className='yw602-property-panel';panel.hidden=true;home.after(panel);
  continuity=window.YW615Continuity?.mount(panel,{getClient:()=>window.YWI_SB||window._sb,allowed:()=>auth().isAuthenticated===true&&!shell()&&location.hash==='#company'&&roster().length>0,companyId:()=>company()?.id||selected||(roster().length===1?roster()[0].id:null)});
 }
 if(home&&!$('yw616Contracts')){
  const panel=make('section');panel.id='yw616Contracts';panel.className='yw602-property-panel';panel.hidden=true;home.after(panel);
  contracts=window.YW616Contracts?.mount(panel,{getClient:()=>window.YWI_SB||window._sb,allowed:()=>auth().isAuthenticated===true&&!shell()&&location.hash==='#company'&&roster().length>0,companyId:()=>company()?.id||selected||(roster().length===1?roster()[0].id:null)});
 }
 if(home&&!$('yw617Demo')){
  const panel=make('section');panel.id='yw617Demo';panel.className='yw602-property-panel';panel.hidden=true;home.after(panel);
  demoFinance=window.YW617Demo?.mount(panel,{getClient:()=>window.YWI_SB||window._sb,allowed:()=>auth().isAuthenticated===true&&!shell()&&location.hash==='#company'&&roster().length>0,companyId:()=>company()?.id||selected||(roster().length===1?roster()[0].id:null)});
 }
 if(home&&!$('yw927Demo')){
  const panel=make('section');panel.id='yw927Demo';panel.className='yw602-property-panel';panel.hidden=true;home.after(panel);
  demoOps=window.YW927Demo?.mount(panel,{getClient:()=>window.YWI_SB||window._sb,allowed:()=>auth().isAuthenticated===true&&!shell()&&location.hash==='#company'&&roster().length>0,companyId:()=>company()?.id||selected||(roster().length===1?roster()[0].id:null)});
 }
 if(home&&!$('yw618Receivables')){
  const panel=make('section');panel.id='yw618Receivables';panel.className='yw602-property-panel';panel.hidden=true;home.after(panel);
  receivables=window.YW618Receivables?.mount(panel,{getClient:()=>window.YWI_SB||window._sb,allowed:()=>auth().isAuthenticated===true&&!shell()&&location.hash==='#company'&&roster().length>0,companyId:()=>company()?.id||selected||(roster().length===1?roster()[0].id:null)});
 }
 if(home&&!$('yw619Costs')){
 const panel=make('section');panel.id='yw619Costs';panel.className='yw602-property-panel';panel.hidden=true;home.after(panel);
 costs=window.YW619Costs?.mount(panel,{getClient:()=>window.YWI_SB||window._sb,allowed:()=>auth().isAuthenticated===true&&!shell()&&location.hash==='#company'&&roster().length>0,companyId:()=>company()?.id||selected||(roster().length===1?roster()[0].id:null)});
 }
 if(home&&!$('yw620Ledger')){
 const panel=make('section');panel.id='yw620Ledger';panel.className='yw602-property-panel';panel.hidden=true;home.after(panel);
 ledger=window.YW620Ledger?.mount(panel,{getClient:()=>window.YWI_SB||window._sb,allowed:()=>auth().isAuthenticated===true&&!shell()&&location.hash==='#company'&&roster().length>0,companyId:()=>company()?.id||selected||(roster().length===1?roster()[0].id:null)});
 }
 if(home&&!$('yw621Close')){
 const panel=make('section');panel.id='yw621Close';panel.className='yw602-property-panel';panel.hidden=true;home.after(panel);
 closeReview=window.YW621Close?.mount(panel,{getClient:()=>window.YWI_SB||window._sb,allowed:()=>auth().isAuthenticated===true&&!shell()&&location.hash==='#company'&&roster().length>0,companyId:()=>company()?.id||selected||(roster().length===1?roster()[0].id:null)});
 }
 const sh=$('sysop');
 if(sh&&!$('yw602ShellGallery')){
  const area=make('section');area.id='yw602ShellGallery';area.hidden=true;area.className='yw602-control-home';
  area.append(make('h3','Yard Workers · platform control centre'),make('p','Field service management software for outdoor service contractors.'));gallery(area,control,'shell');sh.prepend(area);
 }
 sync();
}
function sync(){
 const a=auth(),isShell=shell(),signed=a.isAuthenticated===true&&!!a.user?.id;
 const c=company()||roster().find(x=>x.id===selected)||(roster().length===1?roster()[0]:null);
 const identity=String(a.profile?.full_name||a.user?.email||'Signed-in account');
 // Only a server-verified owned roster grants the contextual Owner label.
 // Never mutate the platform/staff role or use this label for authorization.
 const contextRole=isShell?'Verified Sysop':c?'Company Owner':String(a.roleLabel||a.role||'Account');
 const header=$('headerSessionName');if(header&&signed)header.textContent=identity+' ('+contextRole+')';
 const next=!signed?'guest':isShell?'shell:'+a.user.id:'company:'+a.user.id+':'+(c?.id||'');
 if(next!==context){portal?.reset();importer?.reset();resources?.reset();workforce?.reset();coverage?.reset();continuity?.reset();contracts?.reset();demoOps?.reset();demoFinance?.reset();receivables?.reset();costs?.reset();ledger?.reset();closeReview?.reset();context=next;}
 const band=$('yw602Context');if(band){band.hidden=!signed;band.className=isShell?'yw602-context shell':'yw602-context company';band.replaceChildren(make('strong',isShell?'YARD WORKERS SHELL · SaaS provider':c?c.name+' · Company workspace':'COMPANY WORKSPACE · select an authorized company'),make('span',identity+' · '+contextRole));}
 root.dataset.yw602Mode=!signed?'guest':isShell?'shell':'company';
 if($('workspace550CompanyLink'))$('workspace550CompanyLink').textContent='Company workspaces';
 if($('workspace550SysopLink'))$('workspace550SysopLink').textContent='Yard Workers Shell';
 if($('yw602CompanyHome'))$('yw602CompanyHome').hidden=!(signed&&!isShell&&location.hash==='#company'&&c?.name==='Rosevear Landscaping');
 if($('yw610OwnerImport'))$('yw610OwnerImport').hidden=!(signed&&!isShell&&location.hash==='#company'&&c?.id==='03bcf48e-a4f5-4427-9aba-b0f91f39b16b');
 if($('yw612Resources'))$('yw612Resources').hidden=!(signed&&!isShell&&location.hash==='#company'&&c);
 if($('yw613Workforce'))$('yw613Workforce').hidden=!(signed&&!isShell&&location.hash==='#company'&&c);
 if($('yw614Coverage'))$('yw614Coverage').hidden=!(signed&&!isShell&&location.hash==='#company'&&c);
 if($('yw615Continuity'))$('yw615Continuity').hidden=!(signed&&!isShell&&location.hash==='#company'&&c);
 if($('yw616Contracts'))$('yw616Contracts').hidden=!(signed&&!isShell&&location.hash==='#company'&&c);
 if($('yw617Demo'))$('yw617Demo').hidden=!(signed&&!isShell&&location.hash==='#company'&&c?.id==='03bcf48e-a4f5-4427-9aba-b0f91f39b16b');
 if($('yw927Demo'))$('yw927Demo').hidden=!(signed&&!isShell&&location.hash==='#company'&&c?.id==='03bcf48e-a4f5-4427-9aba-b0f91f39b16b');
 if($('yw618Receivables'))$('yw618Receivables').hidden=!(signed&&!isShell&&location.hash==='#company'&&c?.id==='03bcf48e-a4f5-4427-9aba-b0f91f39b16b');
 if($('yw619Costs'))$('yw619Costs').hidden=!(signed&&!isShell&&location.hash==='#company'&&c?.id==='03bcf48e-a4f5-4427-9aba-b0f91f39b16b');
 if($('yw620Ledger'))$('yw620Ledger').hidden=!(signed&&!isShell&&location.hash==='#company'&&c?.id==='03bcf48e-a4f5-4427-9aba-b0f91f39b16b');
 if($('yw621Close'))$('yw621Close').hidden=!(signed&&!isShell&&location.hash==='#company'&&c?.id==='03bcf48e-a4f5-4427-9aba-b0f91f39b16b');
 if($('yw602OwnerPortal'))$('yw602OwnerPortal').hidden=!(signed&&!isShell&&location.hash==='#company'&&c);
 if($('yw602ShellGallery'))$('yw602ShellGallery').hidden=!isShell;
 if($('yw579ModuleTier'))$('yw579ModuleTier').inert=isShell;
 window.YW620Workspace?.refresh();
}
document.addEventListener('ywi:602-enter-company',e=>{if(roster().some(c=>c.id===e.detail?.companyId)){selected=e.detail.companyId;portal?.reset();sync();}});
document.addEventListener('ywi:auth-changed',()=>{selected='';portal?.reset();sync();});
document.addEventListener('ywi:workspace-authority-changed',sync);
document.addEventListener('ywi:route-shown',()=>{portal?.reset();sync();});
document.addEventListener('change',e=>{if(e.target?.id==='yw579CompanySelect'){selected=e.target.value;portal?.reset();sync();}});
window.addEventListener('hashchange',sync);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
