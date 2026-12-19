/* BIL 21.8.19 — Home, a read-only view over the existing model. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const esc=escapeHTML;
const currency=eur;
const signed=n=>(n>0?'+':'')+currency(n);
const percent=n=>new Intl.NumberFormat('it-IT',{style:'percent',maximumFractionDigits:1}).format(n);
const shortMonth=k=>monthLabel(k,true)+' '+k.slice(2,4);
const modules=[['insights','BIL Intelligence'],['charts','Analisi delle spese'],['agenda','Calendario'],['investments','Investimenti'],['goals','Obiettivi'],['recent','Ultimi movimenti']];
const basePrefs=()=>({order:['charts','recent','agenda','investments','goals','insights'],hidden:[]});
let prefs=basePrefs(),prefsOwner=null,wealthOwner=null,wealthRange=12,wealthPick='',calendarPick='';
function normalizePrefs(raw){
 const valid=basePrefs().order,order=[...new Set((Array.isArray(raw?.order)?raw.order:[]).filter(x=>valid.includes(x)))];
 return {order:[...order,...valid.filter(x=>!order.includes(x))],hidden:[...new Set((Array.isArray(raw?.hidden)?raw.hidden:[]).filter(x=>valid.includes(x)))]};
}
function prefsKey(owner){return 'bil.home.sections.'+owner}
function loadPrefs(owner){
 if(prefsOwner===owner)return;
 prefsOwner=owner;prefs=basePrefs();
 try{if(owner)prefs=normalizePrefs(JSON.parse(localStorage.getItem(prefsKey(owner))||'null'))}catch(_){}
}
window.openHomeCustomize=function(){const d=$('bh-customize');if(!d)return;d.open=!d.open;if(d.open)d.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});};
function applyPrefs(){
 const list=$('bh-module-list'),host=$('bh-preferences');if(!list||!host)return;
 for(const id of prefs.order){const block=list.querySelector('[data-bh-module="'+id+'"]');if(block){block.hidden=prefs.hidden.includes(id);list.append(block)}}
 host.innerHTML=prefs.order.map((id,i)=>'<div class="bh-pref-row"><label><input type="checkbox" data-bh-check="'+id+'" '+(!prefs.hidden.includes(id)?'checked':'')+'> '+esc(modules.find(m=>m[0]===id)[1])+'</label><button type="button" aria-label="Sposta in alto" data-bh-up="'+id+'" '+(i===0?'disabled':'')+'>↑</button><button type="button" aria-label="Sposta in basso" data-bh-down="'+id+'" '+(i===prefs.order.length-1?'disabled':'')+'>↓</button></div>').join('')+'<button type="button" class="bil-text-link" id="bh-reset">Ripristina ordine originale</button>';
 const save=()=>{try{localStorage.setItem(prefsKey(prefsOwner),JSON.stringify(prefs))}catch(_){}applyPrefs();requestAnimationFrame(()=>Object.values(charts).forEach(c=>c?.resize?.()))};
 host.querySelectorAll('[data-bh-check]').forEach(b=>b.onchange=()=>{prefs.hidden=prefs.hidden.filter(x=>x!==b.dataset.bhCheck);if(!b.checked)prefs.hidden.push(b.dataset.bhCheck);save()});
 const move=(id,d)=>{const i=prefs.order.indexOf(id),j=i+d;if(j<0||j>=prefs.order.length)return;[prefs.order[i],prefs.order[j]]=[prefs.order[j],prefs.order[i]];save()};
 host.querySelectorAll('[data-bh-up]').forEach(b=>b.onclick=()=>move(b.dataset.bhUp,-1));
 host.querySelectorAll('[data-bh-down]').forEach(b=>b.onclick=()=>move(b.dataset.bhDown,1));
 $('bh-reset').onclick=()=>{prefs=basePrefs();save()};
}
function head(title,copy,action,label){
 return '<div class="bh-head"><div><h2>'+esc(title)+'</h2>'+(copy?'<p>'+esc(copy)+'</p>':'')+'</div>'+(action?'<button class="bil-text-link" type="button" onclick="'+action+'">'+esc(label)+' <i data-lucide="chevron-right"></i></button>':'')+'</div>';
}
function pointsForWealth(owner,range){return monthlySeriesFromSnapshots(owner,range).map(r=>({...r,value:r.value==null?null:Number(r.value)}))}
function renderWealth(owner){
 const host=$('bh-wealth-history');if(!host)return;
 charts.bhWealth?.destroy();delete charts.bhWealth;
 if(wealthOwner!==owner){wealthOwner=owner;wealthRange=12;wealthPick=''}
 const series=pointsForWealth(owner,wealthRange),known=series.filter(r=>r.value!=null&&Number.isFinite(r.value));
 if(!known.some(r=>r.month===wealthPick))wealthPick=known.at(-1)?.month||'';
 host.innerHTML='<div class="bh-wealth-toolbar"><span>Andamento del patrimonio</span><select aria-label="Periodo del patrimonio">'+[6,12,24].map(n=>'<option value="'+n+'" '+(n===wealthRange?'selected':'')+'>'+n+' mesi</option>').join('')+'</select></div>'+
 (known.length?'<div class="bh-wealth-plot bd-sensitive"><canvas role="img" aria-label="Andamento del patrimonio, valori disponibili anche nella selezione mese"></canvas></div><div class="bh-wealth-toolbar bh-wealth-read"><select aria-label="Mese della rilevazione">'+known.map(r=>'<option value="'+r.month+'" '+(r.month===wealthPick?'selected':'')+'>'+shortMonth(r.month)+'</option>').join('')+'</select><span id="bh-wealth-point"></span></div><p class="bh-wealth-note">Tocca un punto per il dettaglio. Arancio: stime.</p>':'<p class="bh-wealth-note">Lo storico apparirà quando saranno disponibili snapshot mensili.</p>');
 const sels=host.querySelectorAll('select');sels[0].onchange=e=>{wealthRange=Number(e.target.value);renderWealth(owner)};
 if(!known.length)return;
 const pick=k=>{
   wealthPick=k;const r=known.find(x=>x.month===k);if(!r)return;
   sels[1].value=k;$('bh-wealth-point').textContent=currency(r.value)+' · '+(r.estimated?'Stima':'Snapshot');
 };
 sels[1].onchange=e=>pick(e.target.value);pick(wealthPick);
 if(!window.Chart)return;
 const c=host.querySelector('canvas');
 const css=getComputedStyle(document.documentElement),color=css.getPropertyValue('--air-chart').trim()||'#087e72',muted=css.getPropertyValue('--muted').trim()||'#5b6871',grid=css.getPropertyValue('--air-chart-grid').trim()||'#e5e8eb',estimate=css.getPropertyValue('--air-estimate').trim()||'#b27626';
 const gradient=c.getContext('2d').createLinearGradient(0,0,0,120);gradient.addColorStop(0,css.getPropertyValue('--air-chart-fill').trim()||'rgba(13,144,126,.09)');gradient.addColorStop(1,css.getPropertyValue('--air-chart-clear').trim()||'rgba(13,144,126,0)');
 charts.bhWealth=new Chart(c,{type:'line',data:{bilDrill:{kind:"wealth",periods:series.map(r=>r.month)},labels:series.map(r=>shortMonth(r.month)),datasets:[{data:series.map(r=>r.value),borderColor:color,backgroundColor:gradient,fill:true,borderWidth:2,tension:.16,spanGaps:false,pointRadius:series.map(r=>r.estimated?4:3),pointStyle:series.map(r=>r.estimated?'circle':'circle'),pointBackgroundColor:series.map(r=>r.estimated?estimate:color),segment:{borderDash:ctx=>series[ctx.p0DataIndex].estimated||series[ctx.p1DataIndex].estimated?[5,4]:undefined}}]},options:{responsive:true,maintainAspectRatio:false,animation:matchMedia('(prefers-reduced-motion: reduce)').matches?false:{duration:240},interaction:{mode:'nearest',intersect:false},onClick:(_,p)=>{if(p.length&&series[p[0].index]?.value!=null)pick(series[p[0].index].month)},plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>currency(c.parsed.y)+' · '+(series[c.dataIndex].estimated?'Stima':'Snapshot')}}},scales:{x:{grid:{display:false},ticks:{color:muted,font:{size:10},maxTicksLimit:5,maxRotation:0}},y:{display:true,grid:{color:grid},ticks:{color:muted,font:{size:11},maxTicksLimit:4,callback:v=>new Intl.NumberFormat('it-IT',{notation:'compact',maximumFractionDigits:1}).format(v)+' €'}}}}});
}
function monthSpendingSeries(owner,period,asOf,budget,transactions=normalizedTransactions()){
 const [year,month]=period.split('-').map(Number);
 const last=new Date(Date.UTC(year,month,0)).getUTCDate();
 const days=Array.from({length:last},(_,i)=>period+'-'+String(i+1).padStart(2,'0'));
 const shares=new Map();
 for(const row of transactions){
  const date=String(row.date||'').slice(0,10);
  if(row.kind!=='expense'||!date.startsWith(period)||date>asOf)continue;
  shares.set(date,(shares.get(date)||0)+transactionPersonalShare(row,owner));
 }
 let total=0;
 const actual=days.map(day=>{
  if(day>asOf)return null;
  total+=shares.get(day)||0;
  return Math.round(total*100)/100;
 });
 return {days,actual,target:budget>0?days.map((_,i)=>Math.round(budget*(i+1)/last*100)/100):[],total:Math.round(total*100)/100};
}
function renderSpendingPlot(owner){
 const host=$('bil-spending-plot');if(!host)return;
 charts.bilSpending?.destroy();delete charts.bilSpending;
 const k=monthKey(),budget=Number(state.monthlyBudget)||0;
 const series=monthSpendingSeries(owner,k,today(),budget);
 const choices=series.days.filter((_,i)=>series.actual[i]!=null);
 host.innerHTML='<header class="bil-spending-head"><h3>Andamento delle uscite</h3><span data-summary-value>'+currency(series.total)+'</span></header>'+
 '<div class="bil-spending-frame"><canvas role="img" aria-label="Uscite cumulative del mese rispetto al budget"></canvas></div>'+
 '<div class="bil-spending-footer"><span><i></i>Spesa registrata</span>'+(budget>0?'<span class="budget"><i></i>Ritmo del budget</span>':'')+
 '<label><span class="is-hidden">Dettaglio giorno</span><select aria-label="Apri le uscite del giorno"><option value="">Dettaglio giorno</option>'+choices.map(d=>'<option value="'+d+'">'+dateIT(d)+'</option>').join('')+'</select></label></div>';
 host.querySelector('select').onchange=e=>{if(e.target.value)window.BILNav?.movements(e.target.value,'uscite')};
 if(!window.Chart)return;
 const css=getComputedStyle(document.documentElement),ink=css.getPropertyValue('--air-chart').trim()||'#087e72',muted=css.getPropertyValue('--muted').trim()||'#5b6871',grid=css.getPropertyValue('--air-chart-grid').trim()||'#e5e8eb';
 const datasets=[{label:'Spesa registrata',data:series.actual,borderColor:ink,borderWidth:2.5,pointRadius:0,pointHoverRadius:5,pointHitRadius:18,stepped:'before'}];
 if(series.target.length)datasets.push({label:'Ritmo del budget',data:series.target,borderColor:muted,borderDash:[4,5],borderWidth:1.5,pointRadius:0});
 charts.bilSpending=new Chart(host.querySelector('canvas'),{
  type:'line',data:{labels:series.days.map(d=>Number(d.slice(8))),datasets},
  options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:'index',intersect:false},
   onClick:(_,points)=>{const index=points.find(p=>p.datasetIndex===0)?.index;if(index!=null&&series.actual[index]!=null)window.BILNav?.movements(series.days[index],'uscite')},
   plugins:{legend:{display:false},tooltip:{callbacks:{title:items=>dateIT(series.days[items[0].dataIndex]),label:c=>c.dataset.label+' · '+currency(c.parsed.y)}}},
   scales:{x:{ticks:{maxTicksLimit:6,font:{size:11},color:muted},grid:{display:false}},y:{beginAtZero:true,ticks:{maxTicksLimit:4,color:muted,callback:value=>currency(value)},grid:{color:grid}}}}
 });
}
function forecastMargin(p){
 if(!(p.expectedIncome>0))return null;
 return p.referenceMargin??(p.expectedIncome-p.predictedExpenses-p.safety-p.already);
}
function renderMonth(owner){
 const k=monthKey(),p=personalSavingPotential(owner,k),s=personalSavedForMonth(owner,k),forecast=forecastMargin(p);
 window.BILPlanning?.renderPayday(owner);
 $('bh-month-title').textContent=monthLabel(k);
 $('bh-savings').innerHTML='<div><span>Risparmio effettivo</span><b>'+currency(s.total)+'</b><small>ETF '+currency(s.etf)+' · obiettivi '+currency(s.goals)+' · depositi '+currency(s.deposits)+'</small></div><button type="button" onclick="go(\'profile\')" class="bil-text-link">Dettagli <i data-lucide="chevron-right"></i></button>';
 const forecastHost=$('bh-forecast'),wasOpen=forecastHost.querySelector('details')?.open;
 forecastHost.innerHTML='<details class="air-forecast" '+(wasOpen?'open':'')+'><summary><span><span class="air-forecast-title">Margine a fine mese</span><span class="air-forecast-sub">Stima dopo tutti gli impegni</span></span><strong class="air-forecast-number '+(forecast!=null&&forecast<0?'bh-negative':'')+'">'+(forecast==null?'—':currency(forecast))+'</strong></summary><div class="air-forecast-body">'+
 (forecast==null?'<p class="bh-note">Registra le entrate per ottenere una previsione.</p>':'<div class="bh-forecast-detail"><span>Entrate '+(p.income>0?'registrate':'stimate')+' <b>'+currency(p.expectedIncome)+'</b></span><span>Spese previste <b>'+currency(p.predictedExpenses)+'</b></span><span>Accantonato <b>'+currency(p.already)+'</b></span><span>Margine prudenziale <b>'+currency(p.safety)+'</b></span></div><p class="bh-note">Calcolo di riferimento, non saldo del conto. Le spese future possono variare.</p>')+'<button type="button" class="bil-text-link" onclick="go(\'analytics\')">Analisi completa</button></div></details>';
}
function homeRecentRows(owner){
 return normalizedTransactions().filter(t=>{
  if(t.kind==='expense')return transactionPersonalShare(t,owner)>0;
  return (t.direction==='income'||t.direction==='contribution')&&t.owner===owner;
 }).slice(0,5);
}
function renderRecent(owner){
 const host=$('bh-recent'),rows=homeRecentRows(owner);
 host.innerHTML=head('Ultimi movimenti','La tua quota personale','go(\'movements\')','Tutti')+(rows.length?rows.map((t,i)=>{
  const amount=t.kind==='expense'?-transactionPersonalShare(t,owner):t.amount;
  return '<button class="bh-row" data-bh-recent="'+i+'" type="button"><span class="bh-row-icon"><i data-lucide="'+(amount<0?'arrow-up-right':'arrow-down-left')+'"></i></span><span class="bh-row-copy"><b>'+esc(t.title||t.category||'Movimento')+'</b><small>'+esc(dateIT(t.date))+' · '+esc(t.scope==='shared'?'Quota condivisa':t.category||'Personale')+'</small></span><strong class="'+(amount>=0?'bh-positive':'')+'">'+signed(amount)+'</strong></button>';
 }).join(''):'<p class="bh-note">Non ci sono movimenti da mostrare.</p>');
 host.querySelectorAll('[data-bh-recent]').forEach(b=>b.onclick=()=>editMovement(transactionToMovement(rows[Number(b.dataset.bhRecent)])));
}
function portfolioSummary(owner){
 const groups=groupInvestments((state.investimenti||[]).filter(x=>x.partner===owner)),value=groups.reduce((s,g)=>s+g.value,0),cost=groups.reduce((s,g)=>s+g.cost,0),quoted=groups.filter(comparablePacQuote),sameDate=comparablePortfolioQuotes(groups);
 return {groups,value,cost,quoted,sameDate,gap:sameDate?value-cost:null};
}
function openInvestmentsHome(){go('profile');const btn=document.querySelector('.profile-segments button:last-child');if(btn)setProfileSegment('wealth',btn);if(window.BILNav)BILNav.wealthTab('etf')}
window.openInvestmentsHome=openInvestmentsHome;
function renderInvestments(owner){
 const f=portfolioSummary(owner),s=personalSavedForMonth(owner,monthKey()),host=$('bh-investments');
 host.innerHTML=head('Investimenti','PAC ETF · portafoglio personale','openInvestmentsHome()','Patrimonio')+
 (f.groups.length?'<div class="bh-invest-value"><span>Valore stimato</span><strong>'+currency(f.value)+'</strong><small>'+f.quoted.length+'/'+f.groups.length+' strumenti con quotazione datata</small></div><div class="bh-two"><div><span>Capitale investito</span><b>'+currency(f.cost)+'</b></div><div><span>Acquisti del mese</span><b>'+currency(s.etf)+'</b></div></div>'+
 (f.gap!=null?'<p class="bh-note '+(f.gap>=0?'bh-positive':'bh-negative')+'">Differenza sul costo '+signed(f.gap)+(f.cost>0?' · '+percent(f.gap/f.cost):'')+' (non annualizzata)</p>':'<p class="bh-note">Prezzi mancanti, non sincronizzati o anteriori agli acquisti: differenza complessiva non mostrata.</p>'):'<p class="bh-note">Aggiungi gli acquisti nella sezione Patrimonio.</p>');
}
function renderGoals(){
 const host=$('bh-goals'),rows=goalSmartRows().filter(x=>x.g.target>0).sort((a,b)=>((b.remaining>0)-(a.remaining>0))||((b.setting?.priority||0)-(a.setting?.priority||0))).slice(0,3);
 host.innerHTML=head('Obiettivi di coppia','Traguardi e accantonamenti condivisi','go(\'objectives\')','Tutti')+(rows.length?rows.map((r,i)=>{
 const progress=Math.max(0,Math.min(100,r.current/r.g.target*100));
 return '<button type="button" class="bh-goal" data-bh-goal="'+i+'"><div><b>'+esc(r.g.name||'Obiettivo')+'</b><strong>'+Math.round(progress)+'%</strong></div><small>'+currency(r.current)+' / '+currency(r.g.target)+'</small><progress max="100" value="'+progress+'" aria-label="Avanzamento obiettivo"></progress></button>';
 }).join(''):'<p class="bh-note">Imposta un traguardo per vederne l’avanzamento.</p>');
 host.querySelectorAll('[data-bh-goal]').forEach(b=>b.onclick=()=>openGoalDetail(rows[Number(b.dataset.bhGoal)].key));
}
function calendarDayKeys(start=today(),n=7){
 const d=new Date(start+'T12:00:00Z');
 return Array.from({length:n},(_,i)=>{const a=new Date(d);a.setUTCDate(a.getUTCDate()+i);return a.toISOString().slice(0,10)});
}
function calendarItems(owner,days){
 const include=d=>days.includes(d);
 const out=v201AgendaItems().filter(x=>include(x.date)).map(x=>({date:x.date,label:x.title||'Impegno',value:Number(x.amount)||0,kind:x.agendaKind==='recurring'?'Ricorrente':'Scadenza'}));
 for(const d of profileInstallmentDebts(owner)){
  const date=installmentDebtNextDue(d);
  if(include(date)&&installmentDebtRemaining(d)>0)out.push({date,label:d.name||'Rata',value:Math.min(installmentDebtRemaining(d),Number(d.installmentAmount)||0),kind:'Rata'});
 }
 for(const t of normalizedTransactions())if(t.direction==='income'&&t.owner===owner&&include(t.date))out.push({date:t.date,label:t.title||'Entrata registrata',value:t.amount,kind:'Entrata registrata'});
 return out;
}
function renderCalendar(owner){
 const host=$('bh-calendar'),days=calendarDayKeys(),items=calendarItems(owner,days);
 if(!days.includes(calendarPick))calendarPick=days[0];
 host.innerHTML='<div class="bh-week" aria-label="Calendario prossimi sette giorni">'+days.map(d=>'<button type="button" data-bh-day="'+d+'" aria-pressed="'+String(d===calendarPick)+'"><small>'+new Intl.DateTimeFormat('it-IT',{weekday:'short',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'))+'</small><b>'+Number(d.slice(-2))+'</b><i class="'+(items.some(x=>x.date===d)?'bh-has':'')+'"></i></button>').join('')+'</div><div class="bh-calendar-events"></div>';
 function select(d){
  calendarPick=d;host.querySelectorAll('[data-bh-day]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.bhDay===d)));
  const rows=items.filter(x=>x.date===d);
  host.querySelector('.bh-calendar-events').innerHTML=rows.length?rows.map(x=>'<div class="bh-calendar-event"><span><b>'+esc(x.label)+'</b><small>'+esc(x.kind)+'</small></span><strong>'+currency(x.value)+'</strong></div>').join(''):'<p class="bh-note">Nessuna voce registrata per questo giorno.</p>';
 }
 host.querySelectorAll('[data-bh-day]').forEach(b=>b.onclick=()=>select(b.dataset.bhDay));select(calendarPick);
}
function insights(owner){
 const report=buildIntelligenceReport(),f=portfolioSummary(owner),p=personalSavingPotential(owner,monthKey()),notes=[];
 if(report.comparisonValid)notes.push(['Ritmo di spesa',Math.abs(Math.round(report.dailyDeltaPct))+'% '+(report.dailyDeltaPct>=0?'sopra':'sotto')+' la mediana storica giornaliera. Confronto su mesi completi.']);
 else notes.push(['Confronto storico','Servono almeno due mesi completi con spese e sette giorni del mese corrente.']);
 if(p.explicitBudget>0&&p.spent>p.explicitBudget)notes.push(['Budget superato',currency(p.spent-p.explicitBudget)+' oltre il budget impostato.']);
 else if(p.explicitBudget>0)notes.push(['Budget residuo',currency(p.explicitBudget-p.spent)+' ancora disponibili sul budget.']);
 if(f.groups.length>f.quoted.length)notes.push(['PAC ETF','Completa le quotazioni datate mancanti per confrontare correttamente i valori.']);
 else if(f.groups.length&&f.quoted.some(g=>(Date.parse(today()+'T12:00:00Z')-Date.parse(pacQuote(g).asOf+'T12:00:00Z'))/86400000>7))notes.push(['PAC ETF','Una o più quotazioni hanno più di sette giorni: verifica l’aggiornamento dei prezzi.']);
 else if(f.groups.length)notes.push(['PAC ETF','Acquisti registrati nel mese: '+currency(personalSavedForMonth(owner,monthKey()).etf)+'. Verifica la cadenza del tuo piano.']);
 if(report.realSaving>0)notes.push(['Obiettivi e risparmio','Hai registrato '+currency(report.realSaving)+' di accantonamenti reali questo mese.']);
 if(p.expectedIncome>0&&forecastMargin(p)<0)notes.push(['Margine da verificare','Le spese previste e gli accantonamenti possono superare il margine stimato.']);
 return notes;
}
function renderInsights(owner){
 const notes=insights(owner),host=$('bh-insights');
 host.innerHTML=head('BIL Intelligence','Indicatori automatici sui dati registrati',"go('analytics')", 'Analisi')+
 '<div class="bh-insight-list">'+notes.slice(0,4).map(([title,n])=>'<div class="bh-insight"><span class="bh-insight-dot"></span><div><b>'+esc(title)+'</b><p>'+esc(n)+'</p></div></div>').join('')+'</div><p class="bh-note">Non sono raccomandazioni di acquisto o vendita.</p>';
}
function renderNewHome(){
 const owner=currentLoggedPartner();
 if(!owner){clearHome();return;}
 if(document.documentElement.dataset.bilLayout==='classic')return;
 loadPrefs(owner);applyPrefs();
 for(const fn of [renderMonth,renderSpendingPlot,renderWealth,renderInsights,renderInvestments,renderGoals,renderRecent,renderCalendar]){
  try{fn(owner)}catch(e){console.warn('BIL Home',fn.name,e)}
 }
 try{lucide.createIcons()}catch(_){}
}
function clearHome(){
 for(const id of ['bh-wealth-history','bil-spending-plot','bh-savings','bh-forecast','bh-insights','bh-investments','bh-goals','bh-recent','bh-calendar','bh-preferences'])$(id)?.replaceChildren();
 charts.bhWealth?.destroy();delete charts.bhWealth;
 charts.bilSpending?.destroy();delete charts.bilSpending;
 prefsOwner=null;wealthOwner=null;calendarPick='';
}
const originalHome=renderHome;
renderHome=function(...args){const result=originalHome.apply(this,args);renderNewHome();return result};
const originalLogout=logout;
logout=async function(...args){const result=await originalLogout.apply(this,args);clearHome();return result};
if(typeof module!=='undefined'&&module.exports)module.exports={normalizePrefs,forecastMargin,calendarDayKeys,homeRecentRows,portfolioSummary,monthSpendingSeries};
})();
