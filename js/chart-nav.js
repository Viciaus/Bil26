/* Chart drill-down routes: exact periods rather than localized axis labels. */
(function(root){
'use strict';
function componentRoute(label){
 const l=String(label||'').toLowerCase();
 if(/debit|passivit/.test(l))return 'debts';
 if(/etf|invest|pac/.test(l))return 'etf';
 if(/deposit/.test(l))return 'deposits';
 if(/liquid|conti|attivit/.test(l))return 'savings';
 return 'overview';
}
function chartRoute(kind,index,dataset,meta={}){
 const period=meta.periods?.[index]||'',label=meta.labels?.[index]||'',series=meta.series?.[dataset]||'';
 switch(kind){
 case 'cashflow':return {type:'movements',period,filter:/entrate/i.test(series)?'entrate':'uscite'};
 case 'categories':return {type:'movements',period,filter:'uscite',category:label};
 case 'daily':return {type:'movements',period,filter:'uscite'};
 case 'savings-flow':return {type:'movements',period,filter:'versamenti'};
 case 'wealth':return {type:'wealth',period};
 case 'common':return {type:'common',period};
 case 'house-month':return {type:'house-month',period};
 case 'house-month-category':return {type:'house-month-category',period,category:label};
 case 'house-category':return {type:'house-category',year:meta.year,category:label};
 case 'allocation':return {type:'investment',key:meta.keys?.[index]};
 case 'composition':return {type:'wealth-tab',tab:componentRoute(label)};
 case 'pac':return {type:'pac',period,key:meta.key};
 case 'goal':return {type:'goal',period,partner:series};
 case 'scenario':return {type:'scenario',index,dataset};
 default:return null;
 }
}
const api={componentRoute,chartRoute};
if(typeof module==='object'&&module.exports)module.exports=api;
if(!root?.document)return;
const $=id=>document.getElementById(id);
const scroll=el=>{if(el)requestAnimationFrame(()=>el.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}))};
function selectWealthTab(tab='overview'){
 const target=tab==='deposits'?'savings':tab;
 document.querySelectorAll('[data-bil-wealth-tab]').forEach(el=>el.hidden=el.dataset.bilWealthTab!==target);
 document.querySelectorAll('[data-wealth-section]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.wealthSection===target)));
 refresh();
 requestAnimationFrame(()=>Object.values(charts).forEach(c=>c?.resize?.()));
}
function wealthTab(tab='overview',target){
 go('profile');
 const btn=document.querySelector(".profile-segments button[onclick*=\"wealth\"]");
 setProfileSegment('wealth',btn);
 selectWealthTab(tab);
 if(target)scroll($(target));
}
let lastOwner=null;
function clear(){
 for(const id of ['bil-profile-wealth-focus','bil-snapshot-focus','bil-snapshot-list','bil-liquid-accounts','bil-liability-accounts','bil-pac-drill']){const h=$(id);if(h){h.replaceChildren();if(id==='bil-snapshot-focus'||id==='bil-pac-drill')h.hidden=true}}
 document.querySelectorAll('.bil-pac-drill,.bil-goal-drill,.bil-auto-drill').forEach(x=>x.remove());lastOwner=null;
}
function refresh(){
 const owner=currentLoggedPartner();if(!owner){clear();return;}if(lastOwner!==owner){clear();lastOwner=owner;}
 for(const [id,liability] of [['bil-liquid-accounts',false],['bil-liability-accounts',true]]){
  const h=$(id);if(!h)continue;h.replaceChildren();
  const rows=(state.accounts||[]).filter(a=>a.owner===owner&&(a.type==='liability')===liability);
  if(!rows.length){const p=document.createElement('p');p.className='bd-note';p.textContent='Nessun conto registrato in questa sezione.';h.append(p)}
  for(const a of rows){const b=document.createElement('button');b.className='bil-drill-row';b.type='button';const name=document.createElement('span'),amount=document.createElement('strong');name.textContent=a.name||'Conto';amount.textContent=eur(a.balance||0);b.append(name,amount);b.onclick=()=>openAccountEdit(a.id);h.append(b)}
 }
 const list=$('bil-snapshot-list');if(!list)return;list.replaceChildren();
 const rows=monthlySeriesFromSnapshots(owner,24).filter(r=>r.value!=null).reverse();
 const status=$('bil-snapshot-status');
 if(status){
  const personal=rows.find(r=>r.capturedAt&&!r.estimated);
  const common=(state.commonSnapshots||[]).filter(r=>r.month_closed_at).sort((a,b)=>a.month.localeCompare(b.month)).at(-1);
  status.textContent=`Chiusura automatica l’ultimo giorno del mese alle 23:59. Ultima confermata · personale: ${personal?monthLabel(personal.month):'nessuna'} · comune: ${common?monthLabel(common.month):'nessuna'}.`;
 }
 if(!rows.length){const p=document.createElement('p');p.className='bd-note';p.textContent='Nessuna rilevazione disponibile.';list.append(p)}
 for(const r of rows){const b=document.createElement('button');b.type='button';b.className='bil-drill-row';const label=document.createElement('span'),value=document.createElement('strong');label.textContent=monthLabel(r.month)+' · '+snapshotQuality(r);value.textContent=eur(r.value);b.append(label,value);b.onclick=()=>historical(r.month);list.append(b)}
}
function movements(period='',filter='all',category='',mode='personal',scope=''){
 go('movements');
 const view=$('bil-movement-mode'),basis=$('bil-movement-basis');
 if(view)view.value=mode;
 if(basis)basis.value='competence';
 resetMovementFilters();
 window.BILDrillScope=scope;
 const search=$('movement-search');
 if(search&&category)search.value=category;
 const chip=document.querySelector('#movement-chips [data-filter="'+filter+'"]');
 if(period)window.BILDrillMonth=period.slice(0,7);if(period.length===10)window.BILDrillDate=period;
 if(category)window.BILDrillCategory=category;
 if(chip){
  setMovementFilter(chip);
  requestAnimationFrame(()=>chip.scrollIntoView({block:'nearest',inline:'nearest'}));
 }else renderMovements();
 scroll($('movement-chips'));
}
function profileWealthFocus(period){
 const name=currentLoggedPartner(),host=$('bil-profile-wealth-focus');
 if(!host||!name)return;
 const rows=monthlySeriesFromSnapshots(name,12).filter(row=>row.value!=null);
 const old=host.querySelector('select')?.value;
 const selected=rows.find(row=>row.month===(period||old))||rows.at(-1);
 if(!selected){host.replaceChildren();return;}
 const index=rows.indexOf(selected);
 const previous=rows[index-1];
 const picker=document.createElement('select');
 picker.setAttribute('aria-label','Mese del patrimonio personale');
 picker.replaceChildren(...rows.slice().reverse().map(row=>new Option(monthLabel(row.month),row.month)));
 picker.value=selected.month;picker.onchange=()=>profileWealthFocus(picker.value);
 const head=document.createElement('div');head.className='bil-profile-wealth-point';
 const value=document.createElement('strong');value.textContent=eur(selected.value);
 const quality=document.createElement('small');quality.textContent=snapshotQuality(selected);
 head.append(picker,value,quality);host.replaceChildren(head);
 if(previous){
  const details=document.createElement('details');details.className='bil-profile-wealth-delta';details.open=Boolean(period);
  const title=document.createElement('summary');title.textContent='Cosa è cambiato';
  const changes=document.createElement('div');
  changes.innerHTML=wealthChangeDetails(previous,selected,false);
  details.append(title,changes);host.append(details);
 }
}
function historical(period){
 wealthTab('overview');
 const name=currentLoggedPartner(),r=monthlySeriesFromSnapshots(name,24).find(s=>s.month===period);
 const h=$('bil-snapshot-focus');if(!h)return;
 h.hidden=false;h.replaceChildren();
 const title=document.createElement('h3');title.textContent=period?monthLabel(period):'Rilevazione';h.append(title);
 const value=document.createElement('strong');value.className='bil-drill-value';value.textContent=r?.value!=null?eur(r.value):'Dato non disponibile';h.append(value);
 const note=document.createElement('p');note.className='quiet';note.textContent=r?.value==null?'Nessun valore disponibile per questo mese.':r.estimated?'Stima ricostruita, non una rilevazione osservata.':snapshotQuality(r)+' · rilevazione'+(r.date?' del '+dateIT(r.date):' del periodo selezionato')+'.';h.append(note);
 if(r?.components&&comparableWealthComponents(r,wealthComponentRows.personal,false)){const dl=document.createElement('dl');const names={liquidity:'Liquidità',liquid:'Liquidità',deposits:'Depositi',investments:'Investimenti',accountDebt:'Debiti su conti',installmentDebt:'Debiti rateali'};for(const [key,n] of Object.entries(r.components)){if(!names[key]||!Number.isFinite(Number(n)))continue;const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=names[key];dd.textContent=eur(n);dl.append(dt,dd)}h.append(dl)}
 scroll(h);
}
function pac(period,key){
 if(key){openInvestmentDetail(encodeURIComponent(key));}
 else wealthTab('etf');
 const host=$(key?'investment-detail-history':'bil-pac-drill');if(!host)return;
 let h=key?host.querySelector('.bil-pac-drill'):host;if(!h){h=document.createElement('section');h.className='bil-pac-drill bd-card';host.append(h)}
 h.hidden=false;h.replaceChildren();
 const title=document.createElement('h3');title.textContent='Acquisti · '+(period?monthLabel(period):'tutti');h.append(title);
 const groups=groupInvestments((state.investimenti||[]).filter(x=>x.partner===currentLoggedPartner()));
 const lots=groups.filter(g=>!key||g.key===key).flatMap(g=>g.lots).filter(x=>!period||String(x.date||'').startsWith(period));
 if(!lots.length){const p=document.createElement('p');p.textContent='Nessun acquisto registrato in questo mese. Non implica che manchino quotazioni.';h.append(p)}
 for(const lot of lots){const b=document.createElement('button');b.className='bil-drill-row';b.type='button';b.textContent=(lot.name||lot.isin||'ETF')+' · '+dateIT(lot.date)+' · '+eur(Number(lot.shares)*Number(lot.buyPrice));b.onclick=()=>openInvestmentEdit(lot.id);h.append(b)}
 scroll(h);
}
function goal(period,partner){
 const x=goalSmartStats(currentGoalKey),g=x?.g,h=$('goal-detail-content');if(!g||!h)return;
 h.querySelector('.bil-goal-drill')?.remove();
 const part=document.createElement('section');part.className='bil-goal-drill bd-card';
 const heading=document.createElement('h3');heading.textContent='Versamenti · '+monthLabel(period)+(partner?' · '+partner:'');part.append(heading);
 const src=currentGoalKey==='casa'?'fondoCasa':currentGoalKey==='viaggi'?'fondoViaggi':'custom',pi=currentGoalKey.startsWith('custom:')?+currentGoalKey.split(':')[1]:-1;
 const items=g.deposits.filter(d=>String(d.date||'').startsWith(period)&&(!partner||d.partner===partner));
 for(const d of items){const b=document.createElement('button');b.type='button';b.className='bil-drill-row';b.textContent=dateIT(d.date)+' · '+d.partner+' · '+eur(d.amount);b.onclick=()=>openContributionEdit(src,d.id,pi);part.append(b)}
 if(!items.length){const p=document.createElement('p');p.textContent='Nessun versamento in questo periodo.';part.append(p)}
 h.append(part);scroll(part);
}
function open(route,chart){
 if(!route)return;
 switch(route.type){
 case 'movements':return movements(route.period,route.filter,route.category);
 case 'wealth':return chart?.canvas?.id==='profileWealthTrendChart'?profileWealthFocus(route.period):historical(route.period);
 case 'wealth-tab':return wealthTab(route.tab,route.tab==='deposits'?'profile-deposit-list':route.tab==='etf'?'profile-pac-title':route.tab==='debts'?'profile-debt-list':'bil-liquid-accounts');
 case 'house-month':go('house');return openMonthDetail(route.period);
 case 'house-month-category':return movements(route.period,'casa',route.category,'total','shared');
 case 'house-category':go('house');return openHouseYearCategory(route.year,encodeURIComponent(route.category));
 case 'investment':if(route.key){wealthTab('etf');return openInvestmentDetail(encodeURIComponent(route.key))}return wealthTab('etf');
 case 'common':go('goals');return openWealthComparisonForMonth(route.period);
 case 'pac':return pac(route.period,route.key);
 case 'goal':return goal(route.period,route.partner);
 case 'scenario':return;
 }
}
function openWealthComparisonForMonth(period){
 openWealthComparison();const scope=$('wealth-compare-scope');if(scope){scope.value='common';scope.dispatchEvent(new Event('change'));}
 const to=$('wealth-compare-to');if(to&&period&&[...to.options].some(x=>x.value===period)){to.value=period;to.dispatchEvent(new Event('change'))}
}
function autoCategory(category){
 const v=garageVehicles.find(x=>x.id===currentVehicleId)||garageVehicles[0];if(!v)return;
 const panel=$('panel-vehicle-detail'),isOpen=panel?.classList.contains('open');
 const host=isOpen?$('v105-vehicle-detail-body'):$('v12-auto-page');if(!host)return;
 host.querySelector('.bil-auto-drill')?.remove();const h=document.createElement('section');h.className='bil-auto-drill bd-card';const title=document.createElement('h3');title.textContent=category+' · '+v.name;h.append(title);
 const rows=v108Stats(v.id,new Date().getFullYear()).rows.filter(r=>v108Category(r)===category);
 for(const r of rows){const b=document.createElement('button');b.className='bil-drill-row';b.type='button';b.textContent=(r.name||category)+' · '+dateIT(r.date)+' · '+eur(r.amount);b.onclick=()=>editCarEntry(r.id);h.append(b)}
 if(!rows.length){const p=document.createElement('p');p.textContent='Nessuna spesa registrata.';h.append(p)}
 host.append(h);scroll(h);
}
root.BILNav=Object.assign(api,{open,wealthTab,selectWealthTab,refresh,clear,movements,historical,profileWealthFocus,autoCategory});
document.addEventListener('click',e=>{const b=e.target.closest('#bd-profile-wealth button[data-bd-index],#bd-wealth button[data-bd-index],#bd-wealth-explorer button[data-bd-index],.bd-comparison button[data-bd-index]');if(b){const label=b.querySelector('.bd-bar-label span')?.textContent;if(b.closest('.bd-comparison')&&$('wealth-compare-scope')?.value==='common'){go(label.includes('Fondi')?'objectives':'goals');return;}open({type:'wealth-tab',tab:componentRoute(label)});}});
if(!root.Chart)return;
Chart.defaults.font.family='-apple-system,BlinkMacSystemFont,system-ui,sans-serif';Chart.defaults.font.size=13;Chart.defaults.color=getComputedStyle(document.documentElement).getPropertyValue('--muted').trim()||'#516178';Chart.defaults.elements.line.borderWidth=2.6;Chart.defaults.elements.point.hitRadius=12;Chart.defaults.elements.point.hoverRadius=6;
function metadata(chart){
 const c=chart.canvas,d=chart.config.data,m=d.bilDrill||{};
 let kind=m.kind;
 if(!kind){
  if(c.id==='profileAssetsChart')kind='composition';
  
 }
 if(!kind)return null;
 return {kind,...m,labels:d.labels||[],series:d.datasets.map(x=>x.label||'')};
}
const rowsFor=chart=>chart.data.datasets.flatMap((d,di)=>d.data.map((v,i)=>({v,i,di})).filter(p=>p.v!=null&&Number.isFinite(Number(p.v))));
function activate(chart,point){const m=metadata(chart);if(!m||!point)return;open(chartRoute(m.kind,point.index,point.datasetIndex,m),chart)}
function controls(chart){
 const m=metadata(chart);if(!m||!chart.canvas?.parentElement)return;
 const wrap=chart.canvas.parentElement;
 let box=chart.$bilNav;
 if(!box||!box.isConnected){box=document.createElement('details');box.className='bil-chart-navigation bd-sensitive';box.innerHTML='<summary>Esplora i dati del grafico</summary><div class="bil-chart-items"></div>';wrap.insertAdjacentElement('afterend',box);chart.$bilNav=box}
 const rows=rowsFor(chart),body=box.lastElementChild;body.replaceChildren();
 for(const p of rows){const b=document.createElement('button');b.type='button';b.className='bil-chart-point';const label=document.createElement('span'),value=document.createElement('strong');label.textContent=(chart.data.labels[p.i]||'Punto')+(m.series[p.di]?' · '+m.series[p.di]:'');value.textContent=m.percent?new Intl.NumberFormat('it-IT',{style:'percent',maximumFractionDigits:1}).format(p.v):eur(p.v);b.append(label,value);b.onclick=()=>activate(chart,{index:p.i,datasetIndex:p.di});body.append(b)}
 box.hidden=!rows.length;
 chart.canvas.style.cursor=rows.length?'pointer':'default';
 if(!chart.canvas.dataset.bilLabel){chart.canvas.dataset.bilLabel='1';chart.canvas.setAttribute('aria-label',(chart.canvas.getAttribute('aria-label')||'Grafico')+' · seleziona un elemento per i dettagli');}
}
Chart.register({id:'bilDrilldown',beforeInit(chart){
 const m=metadata(chart);if(!m)return;
 const original=chart.options.onClick;
 chart.config.options.onClick=(event,points)=>{
  // Choose the closest plotted element; in index mode the first item can be the wrong series.
  const nearest=chart.getElementsAtEventForMode(event,'nearest',{intersect:chart.config.type==='doughnut'},true);
  const p=nearest[0]||(chart.config.type==='doughnut'?null:points[0]);if(p){activate(chart,p);return}
  if(chart.config.type!=='doughnut'&&typeof original==='function')original(event,points,chart)
 };
},afterUpdate(chart){if(metadata(chart))controls(chart)},beforeDestroy(chart){chart.$bilNav?.remove()}});
})(typeof window==='undefined'?null:window);
