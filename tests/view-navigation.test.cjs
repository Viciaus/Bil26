const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');

const app=fs.readFileSync('js/app.js','utf8');
const html=fs.readFileSync('index.html','utf8');
const read=(a,b)=>app.slice(app.indexOf(a),app.indexOf(b,app.indexOf(a)+a.length));

function element(id,active=false){
 const el={id,hidden:!active,pressed:null,active};
 el.classList={toggle(name,value){if(name==='active')el.active=value},remove(){}};
 el.setAttribute=(name,value)=>{if(name==='aria-pressed')el.pressed=value};
 return el;
}

test('each main destination is visible on its own and the dock groups the shared pages',()=>{
 const views=['home','movements','goals','house','auto','objectives','analytics','profile'].map(key=>element('view-'+key,key==='home'));
 let dock='';
 const c=vm.createContext({
   document:{getElementById:id=>views.find(v=>v.id===id),querySelectorAll:s=>s==='main > .view'?views:[],body:{style:{}}},
   window:{scrollTo(){}},matchMedia:()=>({matches:true}),lucide:{createIcons(){}},
   closeSheets(){},setDockActive:value=>{dock=value},renderHome(){},renderHouse(){},renderMovements(){},
   renderPanels(){},renderNoiNavigation(){},renderAnalytics(){},renderAutoPage(){},renderProfile(){},
   currentLoggedPartner:()=> 'Profilo'
 });
 vm.runInContext(read('function baseDockView(', 'function syncDockToBaseView(')+read('function go(', 'function renderAll('),c);
 for(const target of views){
   assert.match(html,new RegExp('<section class="view[^"]*" id="'+target.id+'"[^>]*'+(target.id==='view-home'?'>':' hidden>')));
   c.go(target.id.slice(5));
   assert.deepEqual(views.filter(v=>!v.hidden).map(v=>v.id),[target.id]);
   assert.deepEqual(views.filter(v=>v.active).map(v=>v.id),[target.id]);
   assert.equal(dock,['view-house','view-auto','view-objectives'].includes(target.id)?'goals':target.id==='view-analytics'?'profile':target.id.slice(5));
 }
});

test('the profile dock opens the private overview and the subpages update their own tab state',()=>{
 const panes=['overview','movements','wealth'].map(key=>element('profile-'+key,key==='overview'));
 const tabs=panes.map(({id})=>element(id+'-button'));
 const c=vm.createContext({
   requestAnimationFrame(){}, go(){},isProfileViewActive:()=>true,
   document:{getElementById:id=>panes.find(v=>v.id===id),querySelectorAll:()=>tabs,querySelector:()=>tabs[0]}
 });
 vm.runInContext(read('function setProfileSegment(', 'function openProfileSettings(')+read('function openSelfProfile(', 'function openGoalsFromDock('),c);
 c.setProfileSegment('wealth',tabs[2]);
 assert.deepEqual(panes.map(p=>p.hidden),[true,true,false]);
 assert.deepEqual(tabs.map(t=>t.pressed),['false','false','true']);
 c.openSelfProfile();
 assert.deepEqual(panes.map(p=>p.hidden),[false,true,true]);
 assert.deepEqual(tabs.map(t=>t.pressed),['true','false','false']);
 assert.match(html,/data-view="profile"[^>]*onclick="openSelfProfile\(\)"/);
});

test('the first paint includes the app shell stylesheet without a separate network request',()=>{
 const base=html.match(/<style id="bil-base-styles">\s*([\s\S]*?)<\/style>/)?.[1];
 assert.ok(base,'Base layout must be in the first HTML response');
 assert.ok(html.indexOf('id="bil-base-styles"')<html.indexOf('<body>'));
 assert.match(base,/\.view\{display:none;/);
 assert.match(base,/\.fullpanel\s*\{[^}]*position:fixed/);
 assert.match(base,/\.sheet\s*\{[^}]*position:fixed/);
 assert.match(base,/\.auth\s*\{[^}]*position:fixed/);
 assert.doesNotMatch(html,/<link[^>]+assets\/app\.css/);
 assert.doesNotMatch(fs.readFileSync('sw.js','utf8'),/assets\/app\.css/);
});

test('the app shell contains no nested buttons that can close the active view during HTML parsing',()=>{
 const body=html.slice(html.indexOf('<body>'),html.indexOf('<script src="js/app.js'));
 let openingButton=null;
 for(const tag of body.matchAll(/<\/?button\b[^>]*>/gi)){
   if(tag[0].startsWith('</')){
     assert.ok(openingButton,'Unexpected closing button');
     openingButton=null;
   }else{
     assert.equal(openingButton,null,`Nested button: ${tag[0]}`);
     openingButton=tag[0];
   }
 }
 assert.equal(openingButton,null,'Unclosed button');
});

test('Home opens with net worth before the payday estimate and the spending chart',()=>{
 const home=html.indexOf('id="view-home"');
 const net=html.indexOf('id="v12-net-worth"',home);
 const payday=html.indexOf('id="bil-payday"',home);
 const spending=html.indexOf('id="bil-spending-plot"',home);
 assert.ok(home>=0&&net>home&&payday>net&&spending>payday);
 assert.equal([...html.matchAll(/id="v12-net-worth"/g)].length,1);
});
