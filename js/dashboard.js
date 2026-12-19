/* BIL 21.8.17 — read-only interactive dashboards, using the canonical financial model. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const colors=['#496fe8','#0d997f','#dd9b49','#8b72d5','#d3637e','#788ba9','#4bb5cc','#b7a14f'];
const signed=n=>(n>0?'+':'')+eur(n);
const pct=n=>new Intl.NumberFormat('it-IT',{style:'percent',maximumFractionDigits:1}).format(n);
const compact=n=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR',notation:'compact',maximumFractionDigits:1}).format(n);
const label=k=>monthLabel(k,true)+' '+k.slice(2,4);
const sum=(rows,key)=>rows.reduce((s,r)=>s+Number(r[key]||0),0);
const canvasOptions=()=>({responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:'index',intersect:false},layout:{padding:{top:8}},plugins:{legend:{display:true,position:'bottom',labels:{usePointStyle:true,boxWidth:8,padding:13,font:{size:11}}},tooltip:{callbacks:{label:c=>c.dataset.label+': '+eur(c.parsed.y)}}},scales:{x:{grid:{display:false},ticks:{maxTicksLimit:7,maxRotation:0}},y:{grid:{color:'rgba(128,128,128,.13)'},ticks:{callback:compact}}}});
function chart(id,canvas,config){
  charts[id]?.destroy();delete charts[id];
  if(canvas&&window.Chart&&config)charts[id]=new Chart(canvas,config);
}
function selectHTML(title,values,selected){
 return '<label class="bd-select">'+title+'<select>'+values.map(([v,l])=>'<option value="'+escapeHTML(String(v))+'" '+(String(v)===String(selected)?'selected':'')+'>'+escapeHTML(l)+'</option>').join('')+'</select></label>';
}
function metrics(rows){
 return '<div class="bd-metrics">'+rows.map(([l,v,n])=>'<div><span>'+escapeHTML(l)+'</span><strong>'+escapeHTML(v)+'</strong>'+(n?'<small>'+escapeHTML(n)+'</small>':'')+'</div>').join('')+'</div>';
}
function bars(rows,denominator,action){
 const max=denominator||Math.max(1,...rows.map(r=>Math.abs(r.value)));
 if(!rows.length)return '<p class="bd-note">Nessun dato disponibile.</p>';
 return '<div class="bd-bars bd-sensitive">'+rows.map((r,i)=>{
  const width=Math.min(100,Math.abs(r.value)/max*100),share=denominator? ' · '+pct(Math.abs(r.value)/denominator):'';
  const inside='<div class="bd-bar-label"><span><i style="background:'+colors[i%colors.length]+'"></i>'+escapeHTML(r.label)+'</span><b>'+escapeHTML((r.signed?signed:eur)(r.value))+escapeHTML(share)+'</b></div><div class="bd-track"><i style="width:'+width+'%;background:'+(r.value<0?'#d16b84':colors[i%colors.length])+'"></i></div>';
  return action?'<button type="button" class="bd-bar" data-bd-index="'+i+'">'+inside+'</button>':'<div class="bd-bar">'+inside+'</div>';
 }).join('')+'</div>';
}
function secureOwner(){return currentLoggedPartner();}
const homePrefs={owner:null,range:6,month:''};
function expenseCategories(owner,k){
 const map=new Map();
 normalizedTransactions().filter(t=>t.kind==='expense'&&t.month===k).forEach(t=>{
  const n=transactionPersonalShare(t,owner);if(n<=0)return;
  const key=t.category||'Altro';map.set(key,(map.get(key)||0)+n);
 });
 return [...map].map(([label,value])=>({label,value})).sort((a,b)=>b.value-a.value);
}
function renderHomeDashboard(){
 const host=$('bd-home');if(!host)return;
 const owner=secureOwner();if(!owner){host.replaceChildren();chart('bdHome');chart('bdHomeCategories');return;}
 if(homePrefs.owner!==owner)Object.assign(homePrefs,{owner,range:6,month:monthKey()});
 const months=lastMonths(homePrefs.range);
 if(!months.includes(homePrefs.month))homePrefs.month=months.at(-1);
 const series=months.map(k=>({k,income:personalIncomeForMonth(owner,k),expense:personalExpensesForMonth(owner,k)}));
 host.innerHTML='<div class="bd-head"><div><h2>Entrate e uscite</h2><p>La tua quota, per mese di competenza.</p></div>'+selectHTML('Periodo',[[6,'6 mesi'],[12,'12 mesi']],homePrefs.range)+'</div><div class="bd-plot bd-sensitive"><canvas aria-label="Entrate e uscite mensili" role="img"></canvas></div><div class="bd-readout"></div>';
 const renderMonth=k=>{
  homePrefs.month=k;
  const row=series.find(r=>r.k===k);if(!row)return;
  const cats=expenseCategories(owner,k),out=host.querySelector('.bd-readout');
  out.innerHTML='<div class="bd-head bd-subhead"><h3>Dettaglio mese</h3>'+selectHTML('Mese',months.map(m=>[m,label(m)]),k)+'</div>'+metrics([['Entrate',eur(row.income)],['Uscite',eur(row.expense)],['Saldo',signed(row.income-row.expense)]])+
  '<h3>Ripartizione delle spese</h3>'+(cats.length?'<div class="bh-category-layout"><div class="bd-ring bd-sensitive"><canvas role="img" aria-label="Ripartizione spese per categoria"></canvas></div><div>'+bars(cats,row.expense,true)+'</div></div><div class="bh-category-detail" aria-live="polite"></div>':'<p class="bd-note">Nessuna spesa registrata.</p>')+
  (k===monthKey()?'<p class="bd-note">Mese in corso: dati parziali.</p>':'');
  out.querySelector('select').onchange=e=>renderMonth(e.target.value);
  const categoryRows=normalizedTransactions().filter(t=>t.kind==='expense'&&t.month===k&&transactionPersonalShare(t,owner)>0);
  const pickCategory=i=>{
   const cat=cats[i];if(!cat)return;
   const detail=out.querySelector('.bh-category-detail'),matches=categoryRows.filter(t=>(t.category||'Altro')===cat.label);
   detail.innerHTML='<div class="bd-head bd-subhead"><h3>'+escapeHTML(cat.label)+'</h3><span>'+eur(cat.value)+'</span></div><p class="bd-note">Tocca una voce per aprire il movimento originale (importo qui: tua quota).</p>'+matches.slice(0,10).map((t,j)=>'<button type="button" class="bh-row" data-bh-category-row="'+j+'"><span class="bh-row-copy"><b>'+escapeHTML(t.title||t.category||'Spesa')+'</b><small>'+escapeHTML(dateIT(t.date))+'</small></span><strong>'+eur(transactionPersonalShare(t,owner))+'</strong></button>').join('')+(matches.length>10?'<button class="bil-text-link" type="button" onclick="go(&#39;movements&#39;)">Tutti i movimenti</button>':'');
   detail.querySelectorAll('[data-bh-category-row]').forEach(b=>b.onclick=()=>editMovement(transactionToMovement(matches[Number(b.dataset.bhCategoryRow)])));
  };
  out.querySelectorAll('[data-bd-index]').forEach(b=>b.onclick=()=>{const c=cats[Number(b.dataset.bdIndex)];if(c)window.BILNav?BILNav.movements(k,'uscite',c.label):pickCategory(Number(b.dataset.bdIndex))});
  chart('bdHomeCategories',out.querySelector('.bd-ring canvas'),cats.length?{type:'doughnut',data:{bilDrill:{kind:'categories',periods:cats.map(()=>k)},labels:cats.map(c=>c.label),datasets:[{data:cats.map(c=>c.value),backgroundColor:cats.map((_,i)=>colors[i%colors.length]),borderWidth:0,hoverOffset:4}]},options:{responsive:true,maintainAspectRatio:false,animation:false,cutout:'72%',plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>c.label+': '+eur(c.raw)+' · '+(row.expense>0?pct(c.raw/row.expense):'—')}}},onClick:(_,p)=>p.length&&pickCategory(p[0].index)}}:null);
 };
 host.querySelector('select').onchange=e=>{homePrefs.range=Number(e.target.value);renderHomeDashboard()};
 renderMonth(homePrefs.month);
 const opt=canvasOptions();opt.animation=matchMedia('(prefers-reduced-motion: reduce)').matches?false:{duration:220};opt.onClick=(_,points)=>{if(points.length)renderMonth(series[points[0].index].k)};
 chart('bdHome',host.querySelector('canvas'),{type:'bar',data:{bilDrill:{kind:'cashflow',periods:months},labels:months.map(label),datasets:[
  {label:'Entrate',data:series.map(r=>r.income),backgroundColor:colors[0],borderRadius:5,maxBarThickness:22},
  {label:'Uscite',data:series.map(r=>r.expense),backgroundColor:colors[2],borderRadius:5,maxBarThickness:22}]},options:opt});
}
function wealthParts(w){
 return [{label:'Liquidità',value:w.liquid},{label:'Conti deposito',value:w.deposits},{label:'Investimenti',value:w.investments},{label:'Debiti su conti',value:-w.accountDebt},{label:'Debiti rateali',value:-w.installmentDebt}];
}
function renderWealthComposition(){
 const host=$('bd-wealth'),owner=secureOwner();if(!host)return;
 if(!owner){host.replaceChildren();return;}
 const w=netWorthBreakdown(owner),parts=wealthParts(w),positive=parts.reduce((a,r)=>a+Math.max(0,r.value),0),negative=parts.reduce((a,r)=>a+Math.max(0,-r.value),0);
 host.innerHTML='<div class="bd-head"><div><h3>Attività e passività</h3><p>Situazione attuale · esclusi i fondi comuni</p></div></div>'+
 metrics([['Attività',eur(positive)],['Passività',eur(negative)],['Netto',eur(w.net)]])+
 bars(parts.map(r=>({...r,signed:true})),0,true)+
 '<p class="bd-note">Attività meno passività = patrimonio netto. Un saldo di liquidità negativo riduce il patrimonio. I valori degli ETF possono includere prezzi stimati.</p>';
}
const wealthPrefs={owner:null,mode:'value',month:''};
function renderWealthExplorer(){
 const host=$('bd-wealth-explorer'),owner=secureOwner();if(!host)return;
 if(!owner){host.replaceChildren();return;}
 if(wealthPrefs.owner!==owner)Object.assign(wealthPrefs,{owner,mode:'value',month:''});
 const range=document.documentElement.dataset.bilLayout==='classic'?12:Number($('bil-wealth-range')?.value)||12;
 const series=monthlySeriesFromSnapshots(owner,range);
 const known=series.filter(r=>r.value!=null);
 if(!known.some(r=>r.month===wealthPrefs.month))wealthPrefs.month=known.at(-1)?.month||'';
 const el=$('wealthAnalysisChart'),base=charts.wealthAnalysis;
 if(base)base.destroy();delete charts.wealthAnalysis;
 host.innerHTML='<div class="bd-head bd-subhead">'+selectHTML('Visualizzazione',[['value','Patrimonio netto'],['change','Variazione mensile']],wealthPrefs.mode)+'</div><div class="bd-readout"></div>';
 const selection=()=> {
  const r=known.find(r=>r.month===wealthPrefs.month),out=host.querySelector('.bd-readout');
  if(!r){out.innerHTML='<p class="bd-note">Nessuno snapshot disponibile in questo periodo.</p>';return;}
  const i=series.indexOf(r),prev=series[i-1],delta=prev?.value!=null?r.value-prev.value:null;
  const comps=comparableWealthComponents(r,wealthComponentRows.personal,false);
  out.innerHTML='<div class="bd-head bd-subhead">'+selectHTML('Mese',known.map(r=>[r.month,label(r.month)]),r.month)+'</div>'+
  metrics([['Patrimonio',eur(r.value),r.estimated?'Stima':'Snapshot'],['Vs mese prima',delta===null?'—':signed(delta),delta!==null&&(r.estimated||prev.estimated)?'Include stime':'']])+
  (comps?bars(wealthComponentRows.personal.map(([k,l,s])=>({label:l,value:Number(comps[k])*s,signed:true})),0,true):'<p class="bd-note">La composizione di questa rilevazione non è disponibile o non coincide con il totale.</p>');
  out.querySelector('select').onchange=e=>{wealthPrefs.month=e.target.value;selection()};
 };
 selection();
 host.querySelector('select').onchange=e=>{wealthPrefs.mode=e.target.value;renderWealthExplorer()};
 const opt=canvasOptions();opt.plugins.legend.display=false;opt.onClick=(_,p)=>{if(p.length&&series[p[0].index].value!=null){wealthPrefs.month=series[p[0].index].month;selection()}};
 const isDelta=wealthPrefs.mode==='change';
 const legend=el?.closest('.wealth-history-card')?.querySelector('.bil-chart-legend');
 if(legend)legend.innerHTML=isDelta?'<span><i class="bil-legend-dot"></i> Variazioni registrate</span><span><i class="bil-legend-dot bil-estimate-dot"></i> Arancione: include stime</span>':'<span><i class="bil-legend-dot"></i> Snapshot</span><span><i class="bil-legend-dot bil-estimate-dot"></i> Stima dai dati BIL</span>';
 const values=series.map((r,i)=>isDelta?(r.value!=null&&series[i-1]?.value!=null?r.value-series[i-1].value:null):r.value);
 const estimates=series.map((r,i)=>r.estimated||(isDelta&&series[i-1]?.estimated));
 opt.plugins.tooltip.callbacks.label=c=> (estimates[c.dataIndex]?'Stima · ':'')+eur(c.parsed.y);
 chart('wealthAnalysis',el,{type:isDelta?'bar':'line',data:{bilDrill:{kind:'wealth',periods:series.map(r=>r.month)},labels:series.map(r=>label(r.month)),datasets:[{
 label:isDelta?'Variazione mensile':'Patrimonio netto',data:values,borderColor:colors[0],pointBackgroundColor:estimates.map(e=>e?colors[2]:colors[0]),pointStyle:estimates.map(e=>e?'circle':'circle'),pointRadius:4,spanGaps:false,backgroundColor:values.map((v,i)=>estimates[i]?colors[2]:v<0?colors[4]:colors[1]),borderWidth:2,segment:isDelta?undefined:{borderDash:ctx=>estimates[ctx.p0DataIndex]||estimates[ctx.p1DataIndex]?[5,4]:undefined},borderRadius:5}]},options:opt});
}
function costOn(groups,date){
 return groups.flatMap(g=>g.lots).filter(x=>x.date&&x.date<=date).reduce((s,x)=>s+(Number(x.shares)||0)*(Number(x.buyPrice)||0),0);
}
function pacSeries(groups,owner,range){
 // A month-end purchase after its valuation must NOT affect the P/L of that valuation.
 return pacHistory(groups,owner,range).map(r=>{
  const cost=r.value==null||!r.date?null:costOn(groups,r.date);
  return {...r,quoteCost:cost,gap:cost==null?null:r.value-cost,returnRatio:cost>0?(r.value-cost)/cost:null};
 });
}
const pacPrefs={profile:{mode:'value',month:'',owner:null},detail:{mode:'value',month:'',owner:null}};
if(!pacMonths.some(([id])=>id==='3'))pacMonths.unshift(['3','3 mesi']);
if(!pacMonths.some(([id])=>id==='24'))pacMonths.splice(pacMonths.length-1,0,['24','24 mesi']);
renderPacHistory=function(slot,groups,owner){
 const chartKey=slot==='profile'?'profileInvestmentTrend':'investmentDetail';
 const host=$(slot==='profile'?'profile-pac-history':'investment-detail-history');if(!host)return;
 chart(chartKey);
 if(!owner||owner!==secureOwner()){host.replaceChildren();return;}
 const pref=pacPrefs[slot],identity=owner+(slot==='detail'?'|'+groups[0]?.key:'');
 if(pref.owner!==identity)Object.assign(pref,{owner:identity,mode:'value',month:''});
 const series=pacSeries(groups,owner,pacRanges[slot]);
 if(!series.length){host.textContent='Gli acquisti con una data compariranno qui.';return;}
 if(!series.some(r=>r.month===pref.month))pref.month=series.at(-1).month;
 const coverage=series.filter(r=>r.value!=null).length;
 host.innerHTML='<section class="bd-pac"><div class="bd-head"><div><h3>Andamento del PAC</h3><p>'+coverage+' di '+series.length+' mesi con valore rilevato</p></div>'+
 selectHTML('Periodo',pacMonths,pacRanges[slot])+'</div><div class="bd-mode">'+selectHTML('Grafico',[['value','Valore e capitale'],['gap','Plus/minusvalenza'],['ratio','Differenza % sul costo'],['buy','Acquisti mensili']],pref.mode)+'</div>'+
 '<div class="bd-plot bd-sensitive"><canvas role="img" aria-label="Grafico storico del PAC"></canvas></div><div class="bd-readout"></div>'+
 '<p class="bd-note">Valore rilevato solo con prezzi disponibili per tutti gli ETF detenuti nello stesso giorno. Il capitale a fine mese può differire da quello della rilevazione. Nessun prezzo storico inventato. Differenze sul costo al lordo di imposte e commissioni, esclusi dividendi e vendite: non sono rendimenti annualizzati.</p>'+
 '<details class="bil-history-data"><summary>Dati mensili</summary><div class="bd-table-scroll"><table><thead><tr><th>Mese</th><th>Acquisti</th><th>Capitale fine mese</th><th>Valore</th><th>Differenza alla data</th></tr></thead><tbody>'+
 series.slice().reverse().map(r=>'<tr><th>'+label(r.month)+'</th><td>'+eur(r.invested)+'</td><td>'+eur(r.capital)+'</td><td>'+(r.value==null?'—':eur(r.value)+'<br><small>'+dateIT(r.date)+'</small>')+'</td><td>'+(r.gap==null?'—':signed(r.gap))+'</td></tr>').join('')+'</tbody></table></div></details></section>';
 const sels=host.querySelectorAll('select');
 sels[0].onchange=e=>changePacRange(slot,e.target.value);
 sels[1].onchange=e=>{pref.mode=e.target.value;renderPacHistory(slot,groups,owner)};
 const selectMonth=k=>{
  pref.month=k;const r=series.find(r=>r.month===k);if(!r)return;
  const out=host.querySelector('.bd-readout');
  out.innerHTML='<div class="bd-head bd-subhead">'+selectHTML('Mese',series.map(r=>[r.month,label(r.month)]),k)+'</div>'+
   metrics([['Acquisti',eur(r.invested)],['Capitale fine mese',eur(r.capital)],['Valore rilevato',r.value==null?'—':eur(r.value),r.date?dateIT(r.date):'Prezzo assente'],['Costo alla rilevazione',r.quoteCost==null?'—':eur(r.quoteCost)],['Differenza sul costo',r.gap==null?'—':signed(r.gap),r.returnRatio==null?'':pct(r.returnRatio)]]);
  out.querySelector('select').onchange=e=>selectMonth(e.target.value);
 };
 selectMonth(pref.month);
 const opt=canvasOptions();opt.onClick=(_,points)=>{if(points.length)selectMonth(series[points[0].index].month)};
 const line=(name,data,color)=>({type:'line',label:name,data,borderColor:color,pointBackgroundColor:color,pointRadius:3,borderWidth:2,spanGaps:false});
 const bar=(name,data)=>({type:'bar',label:name,data,backgroundColor:data.map(n=>n<0?colors[4]:colors[1]),borderRadius:5,maxBarThickness:22});
 const datasets=pref.mode==='gap'?[bar('Differenza sul costo',series.map(r=>r.gap))]:pref.mode==='buy'?[bar('Acquisti mensili',series.map(r=>r.invested))]:[
  line('Capitale a fine mese',series.map(r=>r.capital),colors[0]),line('Valore rilevato',series.map(r=>r.value),colors[1])];
 if(pref.mode==='ratio'){
  datasets.splice(0,datasets.length,bar('Differenza % sul costo',series.map(r=>r.returnRatio)));
  opt.scales.y.ticks.callback=pct;opt.plugins.tooltip.callbacks.label=c=>'Differenza sul costo: '+pct(c.parsed.y);
 }
 const labelColors=[colors[0],colors[1]];
 const endLabels={id:'bilPacEndLabels',afterDatasetsDraw(instance){
  if(pref.mode!=='value')return;
  const {ctx,chartArea}=instance;
  const items=datasets.map((dataset,index)=>{
   const last=dataset.data.findLastIndex(value=>value!=null);
   const dot=last<0?null:instance.getDatasetMeta(index).data[last];
   return dot?{index,y:dot.y,x:dot.x,label:index===0?'Capitale':'Valore'}:null;
  }).filter(Boolean).sort((a,b)=>a.y-b.y);
  ctx.save();ctx.font='600 11px system-ui';ctx.textBaseline='middle';
  let previous=chartArea.top-16;
  for(const item of items){
   const edge=chartArea.bottom-(items.length-1-items.indexOf(item))*16-2;
   const y=Math.min(edge,Math.max(chartArea.top+4,previous+16,item.y));
   previous=y;
   ctx.strokeStyle=ctx.fillStyle=labelColors[item.index];
   ctx.beginPath();ctx.setLineDash([2,3]);ctx.moveTo(item.x+4,item.y);ctx.lineTo(chartArea.right+8,y);ctx.stroke();
   ctx.fillText(item.label,chartArea.right+11,y);
  }
  ctx.restore();
 }};
 if(pref.mode==='value')opt.layout={padding:{right:62,top:4,bottom:3}};
 chart(chartKey,host.querySelector('canvas'),{type:'bar',data:{bilDrill:{kind:'pac',periods:series.map(r=>r.month),key:slot==='detail'?groups[0]?.key:null,percent:pref.mode==='ratio'},labels:series.map(r=>label(r.month)),datasets},options:opt,plugins:[endLabels]});
};
function portfolioFacts(groups,now=today()){
 const total=sum(groups,'value'),cost=sum(groups,'cost');
 const quoted=groups.filter(comparablePacQuote);
 const stale=quoted.filter(g=>{const d=pacQuote(g).asOf;return (Date.parse(now+'T12:00:00Z')-Date.parse(d+'T12:00:00Z'))/86400000>7});
 const sameDate=comparablePortfolioQuotes(groups);
 return {total,cost,quoted,stale,sameDate,largest:total>0?Math.max(0,...groups.map(g=>g.value))/total:0};
}
function renderPortfolioDashboard(owner){
 const host=$('bd-portfolio');if(!host)return;chart('bdAllocation');
 if(!owner||owner!==secureOwner()){host.replaceChildren();return;}
 const groups=groupInvestments(state.investimenti.filter(x=>x.partner===owner));
 if(!groups.length){host.innerHTML='<p class="bd-note">Registra un acquisto ETF per visualizzare l’allocazione e gli indicatori.</p>';return;}
 const f=portfolioFacts(groups),rows=groups.filter(g=>g.value>0).map(g=>({label:g.name||g.key,value:g.value,key:g.key}));
 const notes=[];
 const recent=pacSeries(groups,owner,'6').filter(r=>r.month<monthKey());
 if(recent.length>=2){const active=recent.filter(r=>r.invested>0).length;notes.push('Acquisti registrati in '+active+' di '+recent.length+' mesi conclusi visibili. Verifica se la cadenza corrisponde al tuo piano, senza confondere un mese senza acquisti con un dato mancante.');}
 if(f.quoted.length<groups.length)notes.push('Completa le quotazioni datate mancanti: il valore complessivo può includere stime.');
 if(f.stale.length)notes.push(f.stale.length+' strumenti hanno una quotazione più vecchia di 7 giorni: controlla la data dell’ultimo aggiornamento.');
 if(f.quoted.length===groups.length&&!f.sameDate)notes.push('Le quotazioni risalgono a giorni diversi: evita di leggere il totale come fotografia sincronizzata.');
 if(f.largest>.60)notes.push('Il primo strumento pesa '+pct(f.largest)+' del valore stimato. Valuta la diversificazione sottostante: un singolo ETF può già contenere molti titoli.');
 notes.push('Per valutare il PAC, confronta capitale e valore rilevato alla stessa data e verifica la regolarità degli acquisti. Non usare le differenze sul costo come rendimento annualizzato.');
 host.innerHTML='<div class="bd-head"><div><h3>Allocazione del portafoglio</h3><p>Valori stimati attuali · tocca uno strumento per i dettagli.</p></div></div>'+
 metrics([['Strumenti',String(groups.length)],['Con prezzo datato',f.quoted.length+' / '+groups.length],['Peso maggiore',pct(f.largest)]])+
 (rows.length?'<div class="bd-ring bd-sensitive"><canvas role="img" aria-label="Allocazione per strumento"></canvas></div>':'')+
 bars(rows,f.total>0?f.total:0,true)+'<div class="bd-insights"><h3>Spunti di analisi</h3><ul>'+notes.map(n=>'<li>'+escapeHTML(n)+'</li>').join('')+'</ul><p class="bd-note">Indicatori automatici sui dati registrati, non raccomandazioni di acquisto o vendita.</p></div>';
 const open=i=>{if(rows[i])openInvestmentDetail(encodeURIComponent(rows[i].key))};
 host.querySelectorAll('[data-bd-index]').forEach(b=>b.onclick=()=>open(Number(b.dataset.bdIndex)));
 if(rows.length)chart('bdAllocation',host.querySelector('canvas'),{type:'doughnut',data:{bilDrill:{kind:'allocation',keys:rows.map(r=>r.key)},labels:rows.map(r=>r.label),datasets:[{data:rows.map(r=>r.value),backgroundColor:rows.map((_,i)=>colors[i%colors.length]),borderWidth:0,hoverOffset:5}]},options:{responsive:true,maintainAspectRatio:false,animation:false,cutout:'70%',plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>c.label+': '+eur(c.raw)+' · '+pct(c.raw/f.total)}}},onClick:(_,p)=>p.length&&open(p[0].index)}});
}
function compareDiagram(){
 const host=$('wealth-compare-result'),owner=secureOwner();if(!host||!owner)return;
 if(host.querySelector('.bil-bridge'))return;
 const old=host.querySelector('.bd-comparison');old?.remove();
 const common=$('wealth-compare-scope')?.value==='common',fields=wealthComponentRows[common?'common':'personal'];
 const rows=common?(state.commonSnapshots||[]).filter(r=>r.month<monthKey()).map(r=>({...r,value:Number(r.value)})):monthlySeriesFromSnapshots(owner,24);
 const from=rows.find(r=>r.month===$('wealth-compare-from')?.value),to=rows.find(r=>r.month===$('wealth-compare-to')?.value);
 if(!from||!to||from.value==null||to.value==null)return;
 const a=comparableWealthComponents(from,fields,common),b=comparableWealthComponents(to,fields,common);if(!a||!b)return;
 const div=document.createElement('div');div.className='bd-comparison';
 div.innerHTML='<h3>Contributo alla variazione</h3>'+bars(fields.map(([k,l,s])=>({label:l,value:(Number(b[k])-Number(a[k]))*s,signed:true})),0,true)+'<p class="bd-note">Le barre indicano variazioni delle componenti, non rendimenti. Debiti in diminuzione contribuiscono positivamente.</p>';
 host.append(div);
}
// Isolate enhancements so a chart-library error never prevents the underlying app from rendering.
function after(original,enhance){
 return function(...args){const result=original.apply(this,args);try{enhance(...args)}catch(e){console.warn('BIL dashboard',e)}return result;};
}
renderHome=after(renderHome,renderHomeDashboard);
renderWealthComparison=after(renderWealthComparison,compareDiagram);
renderAnalytics=after(renderAnalytics,()=>{renderWealthComposition();renderWealthExplorer()});
renderPacProfile=after(renderPacProfile,renderPortfolioDashboard);
renderProfile=after(renderProfile,()=>{
 const owner=secureOwner(),host=$('bd-profile-wealth');if(!owner||!host)return;
 const w=netWorthBreakdown(owner),parts=wealthParts(w),positive=parts.filter(p=>p.value>0),debt=parts.reduce((a,p)=>a+Math.max(0,-p.value),0),assets=sum(positive,'value');
 host.innerHTML=metrics([['Attività',eur(assets)],['Passività',eur(debt)],['Patrimonio netto',eur(w.net)]])+bars(parts.map(p=>({...p,signed:true})),0,true)+'<p class="bd-note">Il grafico a ciambella mostra solo attività positive; le passività sono riportate separatamente. Nessun fondo comune è contato nel patrimonio personale.</p>';
 chart('profileAssets',$('profileAssetsChart'),positive.length?{type:'doughnut',data:{bilDrill:{kind:'composition'},labels:positive.map(p=>p.label),datasets:[{data:positive.map(p=>p.value),backgroundColor:positive.map((_,i)=>colors[i]),borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,animation:false,cutout:'70%',plugins:{legend:{position:'bottom',labels:{usePointStyle:true,boxWidth:8}},tooltip:{callbacks:{label:c=>c.label+': '+eur(c.raw)+' · '+pct(c.raw/assets)}}}}}:null);
 if(window.BILNav){BILNav.refresh();BILNav.profileWealthFocus?.()}
});
const originalLogout=logout;
logout=async function(...args){
 const result=await originalLogout.apply(this,args);
 if(window.BILNav)BILNav.clear();
 for(const id of ['bd-home','bd-wealth','bd-wealth-explorer','bd-portfolio','bd-profile-wealth','profile-pac-history','investment-detail-history'])$(id)?.replaceChildren();
 for(const id of ['bdHome','bdHomeCategories','bdAllocation','wealthAnalysis','profileInvestmentTrend','investmentDetail','profileAssets'])chart(id);
 return result;
};
// Expose only calculation helpers for synthetic-data regression tests, not financial records.
if(typeof module!=='undefined'&&module.exports)module.exports={wealthParts,pacSeries,portfolioFacts,expenseCategories};
})();
