(function(root){
'use strict';
const money=n=>Math.round(Number(n)*100)/100;
function nextPayday(date,day){
 if(!Number.isInteger(day)||day<1||day>31)return '';
 const [year,month]=date.split('-').map(Number);
 for(const offset of [0,1]){
  const close=new Date(Date.UTC(year,month+offset,0)).getUTCDate();
  const candidate=new Date(Date.UTC(year,month-1+offset,Math.min(day,close))).toISOString().slice(0,10);
  if(candidate>date)return candidate;
 }
 return '';
}
function debtDueAmount(row,paid,remaining){
 const installment=Math.round((Number(row.installmentAmount)||0)*100);
 if(!installment||remaining<=0)return 0;
 return Math.min(remaining,(installment-(Math.round(paid*100)%installment))/100);
}
function bridgeRows(start,changes,end){
 let running=start;
 const rows=[{label:'Partenza',start:0,end:start,total:true}];
 for(const item of changes){
  const next=money(running+item.value);
  rows.push({...item,start:running,end:next});
  running=next;
 }
 rows.push({label:'Arrivo',start:0,end,total:true});
 return rows;
}
function refundTotal(items,date){
 return money((Array.isArray(items)?items:[]).filter(row=>Number(row.amount)>0&&row.date<=date)
   .reduce((sum,row)=>sum+Number(row.amount),0));
}
function comparisonWindow(current,previous,asOf){
 return [current,previous].map(month=>{
  const [y,m]=month.split('-').map(Number);
  const fullyClosed=current<asOf.slice(0,7);
  const days=new Date(Date.UTC(y,m,0)).getUTCDate();
  return month+'-'+String(fullyClosed?days:Math.min(days,Number(asOf.slice(8,10)))).padStart(2,'0');
 });
}
if(typeof module==='object'&&module.exports)module.exports={nextPayday,debtDueAmount,bridgeRows,refundTotal,comparisonWindow};
if(!root.document)return;
const $=id=>document.getElementById(id);
function plannedInstallments(owner){
 return profileInstallmentDebts(owner).flatMap(debt=>{
  const date=installmentDebtNextDue(debt);
  const remaining=installmentDebtRemaining(debt);
  const amount=debtDueAmount(debt,installmentDebtPaymentsTotal(debt),remaining);
  return date&&amount>0?[{date,amount,title:debt.name||'Rata',id:debt.id,agendaKind:'installment'}]:[];
 });
}
function planningPayday(owner){
 const prefs=state.paydayPlan||{};
 const asOf=today(),payday=nextPayday(asOf,Number(prefs.day));
 const reserve=Number(prefs.reserve)||0;
 const accounts=(state.accounts||[]).filter(a=>a.owner===owner&&a.type!=='liability'&&a.balance!=null&&a.balance!=='');
 const balance=money(accounts.reduce((sum,a)=>sum+(Number(a.balance)||0),0));
 const stale=accounts.some(a=>!a.balanceUpdatedAt||asOf>addDays(String(a.balanceUpdatedAt).slice(0,10),7));
 const events=payday?[...v201AgendaItems(),...plannedInstallments(owner)].filter(row=>row.date<=payday&&
   (row.agendaKind!=='recurring'||row.date.slice(0,7)>=shiftMonthKey(asOf.slice(0,7),-1))
 ).filter(row=>Number(row.amount)>0).sort((a,b)=>a.date.localeCompare(b.date)):[];
 const commitments=money(events.reduce((sum,row)=>sum+Number(row.amount),0));
 return {payday,balance,reserve,stale,events,commitments,available:payday&&accounts.length?money(balance-commitments-reserve):null};
}
function addDays(date,days){
 const d=new Date(date+'T12:00:00Z');
 if(!Number.isFinite(d.getTime()))return '';
 d.setUTCDate(d.getUTCDate()+days);
 return d.toISOString().slice(0,10);
}
function renderPayday(owner){
 const host=$('bil-payday');
 if(!host||!owner)return;
 const p=planningPayday(owner);
 const wasOpen=host.querySelector('details')?.open;
 const items=p.events.map(x=>`<li><span>${dateIT(x.date)} · ${escapeHTML(x.title||x.name||'Impegno')}</span><strong>${eur(x.amount)}</strong></li>`).join('');
 const setup=`<form class="bil-plan-fields" onsubmit="BILPlanning.savePayday(event)">
   <label>Giorno dello stipendio<input name="day" type="number" min="1" max="31" required inputmode="numeric" value="${Number(state.paydayPlan?.day)||''}"></label>
   <label>Riserva da mantenere (€)<input name="reserve" type="number" min="0" max="1000000" step="0.01" inputmode="decimal" value="${p.reserve}"></label>
   <button type="submit" class="secondary">Salva impostazioni</button></form>`;
 host.innerHTML=`<details class="air-forecast" ${wasOpen?'open':''}><summary><span><span class="air-forecast-title">Disponibile fino allo stipendio</span><span class="air-forecast-sub">${p.payday?'Stima fino al '+dateIT(p.payday):'Imposta il giorno di accredito'}</span></span><strong class="air-forecast-number">${p.available==null?'—':eur(p.available)}</strong></summary>
  <div class="air-forecast-body">${p.available==null?'<p class="bd-note">Per la stima servono il giorno dello stipendio e almeno un saldo personale registrato.</p>':
  `<dl class="bil-plan-totals"><div><dt>Liquidità registrata</dt><dd>${eur(p.balance)}</dd></div><div><dt>Impegni registrati</dt><dd>− ${eur(p.commitments)}</dd></div><div><dt>Riserva</dt><dd>− ${eur(p.reserve)}</dd></div></dl>
  ${p.stale?'<p class="bd-note">Una o più date dei saldi sono assenti o risalgono a più di sette giorni fa.</p>':''}
  <p class="bd-note">Include le scadenze condivise per l’intero importo, le ricorrenti e la prossima rata aperta per ciascun debito. Le spese già incluse nel saldo e gli accantonamenti già fatti non vengono sottratti di nuovo.</p>
  ${items?`<ul class="bil-plan-list">${items}</ul>`:''}`}${setup}
  <button type="button" class="bil-text-link" onclick="openAgendaPanel()">Apri agenda</button></div></details>`;
}
let savingPayday=false;
async function savePayday(event){
 event.preventDefault();
 if(savingPayday||!currentLoggedPartner())return;
 const [day,reserve]=['day','reserve'].map(key=>Number(event.currentTarget.elements.namedItem(key).value));
 if(!Number.isInteger(day)||day<1||day>31||!Number.isFinite(reserve)||reserve<0||reserve>1000000)return;
 if(!automationBackendReady)return toast('Impostazioni personali non disponibili');
 const current=state,prefs=current.paydayPlan||{},user=window.__currentUserId;
 savingPayday=true;
 current.paydayPlan={day,reserve:money(reserve)};
 try{
  if(!await saveAutomationPrefs())current.paydayPlan=prefs;
  else if(user===window.__currentUserId)toast('Stipendio e riserva aggiornati');
  if(window.__currentUserId===user&&state===current)renderPayday(currentLoggedPartner());
 }finally{savingPayday=false}
}
const housePlanFields=[
 ['house','Budget Casa mensile'],['auto','Budget Auto mensile'],['annual','Accantonamenti annuali Casa e Auto']
];
let savingHousePlan=false;
function renderHousePlan(){
 const host=$('bil-house-plan');
 if(!host||!currentLoggedPartner())return;
 const monthly=goalSettings.housePlan||{};
 const k=monthKey(), totals={house:0,auto:0};
 for(const t of normalizedTransactions())if(t.kind==='expense'&&t.scope==='shared'&&t.month===k&&Object.hasOwn(totals,t.domain))totals[t.domain]+=t.amount;
 const earlier=host.querySelector('details')?.open;
 host.innerHTML=`<details ${earlier?'open':''}><summary>Budget di coppia</summary>
  <div class="bil-plan-totals">${housePlanFields.slice(0,2).map(([key,label])=>`<div><span>${label}</span><strong>${eur(totals[key])}${monthly[key]>0?' / '+eur(monthly[key]):''}</strong></div>`).join('')}
  <div><span>Accantonamento mensile suggerito</span><strong>${eur((monthly.annual||0)/12)}</strong></div></div>
  <form class="bil-plan-fields" onsubmit="BILPlanning.saveHousePlan(event)">${housePlanFields.map(([key,label])=>`<label>${label} (€)<input name="${key}" type="number" min="0" max="1000000" step="0.01" inputmode="decimal" value="${monthly[key]||''}"></label>`).join('')}
  <button class="secondary" type="submit">Salva</button></form>
  <p class="bd-note">Spese condivise del mese. L’accantonamento è un importo da pianificare.</p></details>`;
}
async function saveHousePlan(event){
 event.preventDefault();
 if(savingHousePlan||!goalSettingsBackendReady||!currentLoggedPartner())return;
 const values=Object.fromEntries(housePlanFields.map(([key])=>[key,Number(event.currentTarget.elements.namedItem(key).value)]));
 if(Object.values(values).some(value=>!Number.isFinite(value)||value<0||value>1000000))return;
 const current=goalSettings,previous=current.housePlan,user=window.__currentUserId;
 current.housePlan=values;
 savingHousePlan=true;
 try{
  if(!await saveGoalSettings())current.housePlan=previous;
  else if(user===window.__currentUserId)toast('Budget di coppia salvato');
  if(user===window.__currentUserId)renderHousePlan();
 }finally{savingHousePlan=false}
}
function wealthBridgeHTML(from,to,changes,common){
 const rows=bridgeRows(from.value,changes,to.value);
 const lo=Math.min(0,...rows.map(row=>Math.min(row.start,row.end)));
 const range=Math.max(1,Math.max(...rows.map(row=>Math.max(row.start,row.end)))-lo);
 const output=rows.map((row,index)=>{
  const left=(Math.min(row.start,row.end)-lo)*100/range;
  const width=Math.abs(row.end-row.start)*100/range;
  const label=index===0?monthLabel(from.month):index===rows.length-1?monthLabel(to.month):row.label;
  const value=row.total?row.end:row.value;
  const body=`<span>${escapeHTML(label)}</span><strong>${!row.total&&value>0?'+':''}${eur(value)}</strong><span class="bil-bridge-track" aria-hidden="true"><i style="--offset:${left}%;--width:${width}%" class="${row.total?'total':value<0?'negative':'positive'}"></i></span>`;
  return row.total?`<div class="bil-bridge-row">${body}</div>`:`<button class="bil-bridge-row" type="button" onclick="BILPlanning.wealthComponent(this.dataset.key,${common})" data-key="${escapeHTML(row.key)}">${body}</button>`;
 }).join('');
 return `<div class="bil-bridge" aria-label="Variazione patrimoniale per componente">${output}</div>`;
}
function wealthComponent(key,common){
 if(common){go(key==='goals'?'objectives':'goals');return}
 if(key==='investments')return BILNav.wealthTab('etf');
 if(key==='accountDebt'||key==='installmentDebt')return BILNav.wealthTab('debts');
 BILNav.wealthTab('savings');
}
function reviewType(item){
 if(possibleApplePayMatches(item,inboxItems).length)return 'duplicate';
 return v127InboxReady(item)?'ready':'incomplete';
}
function renderInboxTools(){
 const host=$('bil-inbox-groups');
 if(!host)return;
 const counts={ready:0,incomplete:0,duplicate:0};
 for(const item of pendingInbox())counts[reviewType(item)]++;
 for(const button of host.querySelectorAll('button')){
  const type=button.dataset.inboxFilter;
  button.querySelector('b').textContent=counts[type];
 }
 const bulk=$('bil-inbox-bulk-category');
 if(bulk)bulk.hidden=!visibleInbox().some(item=>inboxSelectedIds.has(String(item.id))&&reviewType(item)!=='duplicate');
 if($('bil-inbox-rules')?.open)renderInboxRules();
}
function renderInboxRules(){
 const body=$('bil-inbox-rules-body');
 if(!body)return;
 const rules=Object.entries(inboxMerchantRules||{}).sort(([a],[b])=>a.localeCompare(b,'it'));
 body.innerHTML=rules.length?rules.map(([key,rule])=>`<form class="bil-plan-fields" onsubmit="BILPlanning.saveRule(event)" data-key="${escapeHTML(key)}">
   <label>${escapeHTML(key)}<select name="category">${[...new Set([...(rule.category?[rule.category]:[]),...INBOX_CATEGORIES])].map(category=>`<option value="${escapeHTML(category)}" ${category===rule.category?'selected':''}>${escapeHTML(category)}</option>`).join('')}</select></label>
   <button type="submit" class="secondary">Aggiorna regola</button></form>`).join(''):'<p class="bd-note">Conferma una categoria o usa «Ricorda la categoria» per creare una regola.</p>';
}
let savingInboxRule=false;
async function saveRule(event){
 event.preventDefault();
 const form=event.currentTarget,key=form.dataset.key,previous=inboxMerchantRules[key];
 const category=form.elements.namedItem('category').value;
 if(!previous||savingInboxRule||confirmingInbox||!INBOX_CATEGORIES.includes(category))return;
 const rules=inboxMerchantRules,user=window.__currentUserId;
 savingInboxRule=true;
 rules[key]={...previous,category,updatedAt:new Date().toISOString()};
 try{
  await saveInbox();
  if(user===window.__currentUserId){renderInboxPanel();toast('Regola aggiornata')}
 }catch{rules[key]=previous;if(user===window.__currentUserId)toast('Regola non salvata')}
 finally{savingInboxRule=false}
}
function openBulkCategory(){
 const category=$('bil-bulk-category');
 if(!category)return;
 category.replaceChildren(...INBOX_CATEGORIES.map(value=>new Option(value,value)));
 openSheet('bil-bulk-category-sheet');
}
async function saveBulkCategory(event){
 event.preventDefault();
 if(confirmingInbox)return;
 const category=$('bil-bulk-category').value,rule=$('bil-bulk-rule').checked;
 if(!INBOX_CATEGORIES.includes(category))return;
 const rows=visibleInbox().filter(item=>inboxSelectedIds.has(String(item.id))&&reviewType(item)!=='duplicate');
 if(!rows.length)return;
 const before=rows.map(item=>[item,item.category,item.confidence]);
 const rules={...inboxMerchantRules};
 for(const item of rows){
  item.category=category;
  item.confidence='review';
  if(rule)learnInboxRule(item);
 }
 try{
  await saveInbox();
  $('bil-bulk-rule').checked=false;
  inboxSelectedIds.clear();closeSheets();renderInboxHome();renderInboxPanel();
  toast(`${rows.length} movimenti aggiornati`);
 }catch{
  for(const [item,previous,confidence] of before){item.category=previous;item.confidence=confidence}
  inboxMerchantRules=rules;
  toast('Categorie non salvate');
 }
}
function refundSummary(expense){
 const host=$('bil-refund-details');
 if(!host)return;
 const owner=currentLoggedPartner();
 const canEdit=Boolean(owner&&(expense.paidBy||expense.partner)===owner);
 const list=Array.isArray(expense.refunds)?expense.refunds:[];
 const refunded=refundTotal(list,today());
 $('bil-refund-add').hidden=!canEdit;
 $('bil-refund-rows').innerHTML=list.map(row=>`<li><span>${dateIT(row.date)}</span><strong>${eur(row.amount)}</strong></li>`).join('');
 $('bil-refund-total').textContent=refunded>0?`Rimborsato ${eur(refunded)} · spesa netta ${eur(Math.max(0,Number(expense.amount)-refunded))}`:'Nessun rimborso collegato.';
 host.hidden=!canEdit&&!list.length;
 host.open=false;
 $('bil-refund-amount').value='';
 $('bil-refund-date').value=today();
}
async function saveRefund(){
 if(expenseChangeRunning)return;
 const id=$('edit-expense-id').value,owner=currentLoggedPartner();
 const record=canonicalExpenseRecords().find(({x})=>String(x.id)===id);
 if(!record||!owner||(record.x.paidBy||record.x.partner)!==owner)return;
 const amount=money($('bil-refund-amount').value),date=$('bil-refund-date').value,x=record.x;
 if(!Number.isFinite(amount)||amount<=0||!date||date<String(x.date||x.month).slice(0,10)||date>today()||
   money(amount+refundTotal(x.refunds,'9999-12-31'))>money(x.amount))return toast('Verifica data e importo del rimborso');
 if(await commitExpenseChange(id,{...x,refunds:[...(Array.isArray(x.refunds)?x.refunds:[]),{id:uid(),amount,date}]})){
  closeSheets();renderAll();if(activeViewName()==='movements')renderMovements();toast('Rimborso collegato');
 }
}
function flowRibbons(income,spent,saved,margin){
 const flows=[spent,saved,Math.max(0,margin)].map(n=>Math.max(0,n));
 const total=flows.reduce((sum,n)=>sum+n,0);
 if(total<=0)return '';
 const size=84,baseline=12,colors=['var(--red)','var(--green)','var(--overview-accent)'];
 let offset=0;
 const paths=flows.map((value,index)=>{
  const width=value/total*size,start=baseline+offset,end=start+index*9;
  offset+=width;
  if(width<=0)return '';
  return `<path d="M25 ${start} C115 ${start},155 ${end},255 ${end} L255 ${end+width} C155 ${end+width},115 ${start+width},25 ${start+width} Z" fill="${colors[index]}" fill-opacity=".72"></path>`;
 }).join('');
 const split=Math.min(size,Math.max(0,income)/total*size);
 return `<svg class="bil-flow-ribbons" viewBox="0 0 280 126" aria-hidden="true"><rect x="14" y="${baseline}" width="11" height="${split}" rx="2" fill="var(--overview-accent)"></rect>${split<size?`<rect x="14" y="${baseline+split}" width="11" height="${size-split}" rx="2" fill="var(--red)"></rect>`:''}${paths}</svg>`;
}
function renderCashFlow(owner){
 const host=$('bil-cash-flow');
 if(!host||!owner)return;
 const k=monthKey(),keeping=personalSavedForMonth(owner,k);
 const income=personalIncomeForMonth(owner,k),spent=personalExpensesForMonth(owner,k);
 const saved=keeping.total,unallocated=money(income-spent-saved);
 const segments=[['Spese',spent,'uscite'],['Accantonamenti',saved,''],[unallocated<0?'Scostamento':'Margine',Math.abs(unallocated),'']];
 const total=Math.max(income,spent+saved,1);
 host.innerHTML=`<h3>Come si distribuiscono le entrate</h3>${flowRibbons(income,spent,saved,unallocated)}<div class="bil-flow" aria-label="Distribuzione delle entrate">
   <button onclick="BILNav.movements('${k}','entrate')"><span>Entrate di competenza</span><strong>${eur(income)}</strong></button>
   ${segments.map(([label,value,filter],index)=>`<${filter?'button':'div'}${filter?` onclick="BILNav.movements('${k}','${filter}')"`:''}><span>${label}</span><strong>${index===2&&unallocated<0?'− ':''}${eur(value)}</strong><i aria-hidden="true" style="--width:${Math.min(100,value/total*100)}%"></i></${filter?'button':'div'}>`).join('')}
  </div><p class="bd-note">Accantonamenti registrati per ETF, depositi e obiettivi. Il margine non è il saldo di un conto.${unallocated<0?' La parte rossa a sinistra indica lo scostamento rispetto alle entrate.':''}</p>`;
}
function periodRows(scope,period,end,owner){
 return normalizedTransactions().filter(t=>t.kind==='expense'&&t.month===period&&t.date<=end&&
   (scope==='common'?t.scope==='shared':transactionPersonalShare(t,owner)>0));
}
function assistantAnswer(form){
 const owner=currentLoggedPartner();
 if(!owner)return;
 const scope=form.elements.namedItem('scope').value;
 const question=form.elements.namedItem('question').value;
 const output=$('bil-answer');
 $('bil-ai-explanation').textContent='';
 const k=monthKey(),previous=shiftMonthKey(k,-1),period=monthLabel(k);
 if(question==='car'){
  const auto=periodRows(scope,k,today(),owner).filter(row=>row.domain==='auto');
  const amount=auto.reduce((sum,row)=>sum+(scope==='common'?row.amount:transactionPersonalShare(row,owner)),0);
  output.innerHTML=`<p><b>${eur(amount)}</b> · ${period} · ${auto.length} movimenti contabilizzati.</p>
   <p class="bd-note">Perimetro ${scope==='common'?'condiviso':'personale'}. La stima usa le spese Auto registrate nel mese.</p>
   <button class="bil-text-link" onclick="BILNav.movements('${k}','auto','','${scope==='common'?'total':'personal'}', '${scope==='common'?'shared':''}')">Apri le spese Auto</button>`;
  return;
 }
 if(question==='goal'){
  if(scope==='personal'){
   output.innerHTML='<p>Per un traguardo personale serve un importo e un versamento mensile. Il simulatore usa questi dati per stimare la data.</p><button class="bil-text-link" onclick="document.getElementById(\'goal-simulator\').scrollIntoView()">Apri il simulatore</button>';
   return;
  }
  const goals=goalSmartRows().filter(row=>row.g.target>0);
  output.innerHTML=goals.length?`<p class="bd-note">Stime basate sulla media storica degli accantonamenti.</p><ul class="bil-plan-list">${goals.map(row=>`<li><button class="bil-text-link" onclick="openGoalDetail(this.dataset.key)" data-key="${escapeHTML(row.key)}">${escapeHTML(row.g.name)} · ${row.avg>0?eur(row.avg)+'/mese':'ritmo non disponibile'}</button><strong>${escapeHTML(row.eta)}</strong></li>`).join('')}</ul>`:'<p>Imposta un importo per almeno un obiettivo di coppia.</p>';
  return;
 }
 const [currentEnd,previousEnd]=comparisonWindow(k,previous,today());
 const amount=row=>scope==='common'?row.amount:transactionPersonalShare(row,owner);
 const total=rows=>rows.reduce((sum,row)=>sum+amount(row),0);
 const currentRows=periodRows(scope,k,currentEnd,owner),previousRows=periodRows(scope,previous,previousEnd,owner);
 const byCategory=new Map();
 for(const [rows,sign] of [[currentRows,1],[previousRows,-1]])for(const t of rows){
  const key=t.domain==='house'?normalizeHouseCategory(t.category):t.category||'Altro';
  byCategory.set(key,(byCategory.get(key)||0)+sign*amount(t));
 }
 const delta=money(total(currentRows)-total(previousRows));
 const sorted=[...byCategory].filter(([,n])=>Math.abs(n)>=.01).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])).slice(0,3);
 output.innerHTML=`<p>${dateIT(currentEnd)} vs ${dateIT(previousEnd)} · <b>${delta>0?'+':''}${eur(delta)}</b></p>
  <ul class="bil-plan-list">${sorted.map(([label,n])=>`<li><button class="bil-text-link" data-category="${escapeHTML(label)}" onclick="BILNav.movements('${k}','uscite',this.dataset.category,'${scope==='common'?'total':'personal'}','${scope==='common'?'shared':''}')">${escapeHTML(label)}</button><strong>${n>0?'+':''}${eur(n)}</strong></li>`).join('')}</ul>
  <p class="bd-note">Confronto a pari giorno. Il dettaglio apre i movimenti del mese.</p>`;
}
let aiBusy=false;
async function explainWithAI(){
 const form=$('bil-guided-analysis')?.querySelector('form'),host=$('bil-ai-explanation'),owner=currentLoggedPartner();
 if(!form||!host||!owner||aiBusy)return;
 const user=window.__currentUserId,scope=form.elements.namedItem('scope').value,question=form.elements.namedItem('question').value;
 const k=monthKey(),prev=shiftMonthKey(k,-1),[end,priorEnd]=comparisonWindow(k,prev,today());
 const amount=row=>scope==='common'?row.amount:transactionPersonalShare(row,owner);
 const current=periodRows(scope,k,end,owner),prior=periodRows(scope,prev,priorEnd,owner);
 const prompts={spend:'Spiega il confronto della spesa a pari giorno.',car:'Spiega il totale Auto e i limiti del perimetro scelto.',goal:'Spiega come interpretare la stima di raggiungimento del traguardo.'};
 const fields={ambito:scope==='common'?'condiviso':'personale',mese:k,confronto:prev,dataFine:end,dataFineConfronto:priorEnd};
 if(question==='spend'){
  fields.attuale=money(current.reduce((sum,row)=>sum+amount(row),0));
  fields.precedente=money(prior.reduce((sum,row)=>sum+amount(row),0));
  fields.variazione=money(fields.attuale-fields.precedente);
 }else if(question==='car'){
  const cars=current.filter(row=>row.domain==='auto');
  fields.auto=money(cars.reduce((sum,row)=>sum+amount(row),0));fields.movimenti=cars.length;
 }else if(scope==='common'){
  fields.obiettivi=goalSmartRows().filter(row=>row.g.target>0).slice(0,8).map(row=>({mancante:money(row.remaining),mediaMensile:money(row.avg),mesiStimati:row.avg>0?row.etaMonths:null}));
 }
 aiBusy=true;host.textContent='Elaborazione…';
 try{
  const {data,error}=await sb.functions.invoke('bil-ai',{body:{mode:'ask',snapshot:fields,question:prompts[question]}});
  if(user!==window.__currentUserId||host!==$('bil-ai-explanation'))return;
  if(error||!data?.ok||typeof data.result?.answer!=='string')throw Error('Risposta non disponibile');
  host.textContent=[data.result.headline,data.result.answer,data.result.caveat].filter(value=>typeof value==='string'&&value).join(' · ');
 }catch{
  if(user===window.__currentUserId&&host===$('bil-ai-explanation'))host.textContent='IA non disponibile. I risultati calcolati da Bil26 restano consultabili.';
 }finally{aiBusy=false}
}
function renderAssistant(){
 const host=$('bil-guided-analysis');
 if(!host||host.querySelector('form'))return;
 host.innerHTML=`<h3>Interroga i tuoi numeri</h3><form class="bil-plan-fields" onsubmit="event.preventDefault();BILPlanning.assistantAnswer(this)">
  <label>Ambito<select name="scope"><option value="personal">Personale</option><option value="common">Noi</option></select></label>
  <label>Domanda<select name="question"><option value="spend">Perché è cambiata la spesa?</option><option value="car">Quanto costa l’auto?</option><option value="goal">Quando raggiungo il traguardo?</option></select></label>
  <button type="submit" class="secondary">Mostra risposta</button></form><div id="bil-answer" role="status"></div>
  <button type="button" class="bil-text-link" onclick="BILPlanning.explainWithAI()">Spiega con IA</button><p class="bd-note">Con «Spiega con IA» invii al servizio IA solo i totali della domanda e il periodo.</p><p id="bil-ai-explanation" role="status"></p>`;
}
const budgetTypes=[['fixed','Fisse'],['variable','Flessibili'],['annual','Non mensili']];
function expenseBudgetType(row){
 const label=normalizeMerchant(row.category);
 if(['bollo','manutenzione','assicurazione','assicurazioni','tari'].includes(label))return 'annual';
 if(['affitto','mutuo','utenze','condominio','luce','gas','internet','abbonamenti','rate'].includes(label))return 'fixed';
 return 'variable';
}
let savingPersonalBudget=false;
function renderPersonalBudget(owner){
 const host=$('bil-personal-budget');
 if(!host||!owner)return;
 const actual={fixed:0,variable:0,annual:0},k=monthKey(),prefs=state.practiceBudget||{};
 for(const row of normalizedTransactions())if(row.kind==='expense'&&row.month===k)actual[expenseBudgetType(row)]+=transactionPersonalShare(row,owner);
 const wasOpen=host.querySelector('details')?.open;
 host.innerHTML=`<details ${wasOpen?'open':''}><summary>Budget personale per tipo di spesa</summary>
  <div class="bil-plan-totals">${budgetTypes.map(([key,label])=>`<div><span>${label}</span><strong>${eur(actual[key])}${Number(prefs[key])>0?' / '+eur(Number(prefs[key])):''}</strong></div>`).join('')}</div>
  <form class="bil-plan-fields" onsubmit="BILPlanning.savePersonalBudget(event)">${budgetTypes.map(([key,label])=>`<label>${label} (€)<input name="${key}" type="number" min="0" max="1000000" step="0.01" value="${Math.max(0,Number(prefs[key])||0)||''}" inputmode="decimal"></label>`).join('')}
  <button type="submit" class="secondary">Salva obiettivi mensili</button></form>
  <p class="bd-note">La divisione usa le categorie del registro. Bollo, assicurazioni e manutenzione rientrano nelle spese non mensili.</p></details>`;
}
async function savePersonalBudget(event){
 event.preventDefault();
 const owner=currentLoggedPartner();
 if(savingPersonalBudget||!owner)return;
 if(!automationBackendReady)return toast('Impostazioni personali non disponibili');
 const values=Object.fromEntries(budgetTypes.map(([key])=>[key,Number(event.currentTarget.elements.namedItem(key).value)]));
 if(Object.values(values).some(value=>!Number.isFinite(value)||value<0||value>1000000))return;
 const current=state,previous=current.practiceBudget,user=window.__currentUserId;
 savingPersonalBudget=true;current.practiceBudget=values;
 try{
  if(!await saveAutomationPrefs())current.practiceBudget=previous;
  else if(user===window.__currentUserId)toast('Budget personale salvato');
  if(state===current&&user===window.__currentUserId)renderPersonalBudget(owner);
 }finally{savingPersonalBudget=false}
}
function deadlineExpenseChoices(deadline){
 const linked=String(deadline?.expenseId||'');
 const select=$('deadline-linked-expense');
 if(!select)return;
 const choices=normalizedTransactions().filter(t=>t.kind==='expense'&&t.scope==='shared'&&t.date<=today()&&
   (t.id===linked||Math.abs(Date.parse(t.date)-Date.parse(deadline?.date||today()))<=21*86400000));
 select.replaceChildren(new Option('Nessun movimento',''),...choices.map(t=>new Option(`${dateIT(t.date)} · ${t.title} · ${eur(t.amount)}`,t.id)));
 if(linked&&!choices.some(t=>t.id===linked))select.add(new Option('Movimento collegato non disponibile',linked));
 select.value=linked;
}
function deadlineLink(id){
 const tx=normalizedTransactions().find(t=>String(t.id)===id&&t.kind==='expense'&&t.scope==='shared');
 return tx||null;
}
function scheduleHistory(month){
 const owner=currentLoggedPartner();
 if(!owner)return [];
 const rows=[];
 for(const d of state.deadlines||[]){
  if(!d.completed||!String(d.date).startsWith(month))continue;
  const expense=deadlineLink(String(d.expenseId||''));
  rows.push({label:d.title,date:d.date,expected:Number(d.amount)||0,paid:expense?.amount,src:expense?.src,id:expense?.id,deadlineId:d.id});
 }
 for(const r of manualRecurring||[]){
  const occurrence=v106RecurringStatus(r,month);
  if(!occurrence.paid)continue;
  const paid=occurrence.paid;
  rows.push({label:r.name,date:v106MonthOccurrence(r,month),expected:Number(r.amount)||0,paid:Number(paid.amount),src:paid.__src,id:paid.id});
 }
 return rows.sort((a,b)=>a.date.localeCompare(b.date));
}
function recurringSuggestions(){
 const owner=currentLoggedPartner();
 if(!owner)return [];
 const newest=shiftMonthKey(monthKey(),-1);
 const existing=new Set((manualRecurring||[]).map(row=>normalizeMerchant(row.name)));
 return detectRecurringExpenses(owner).filter(row=>row.last>=newest&&!existing.has(normalizeMerchant(row.title))).slice(0,5);
}
function recurringSuggestionsHTML(){
 const rows=recurringSuggestions();
 if(!rows.length)return '';
 return `<details class="bil-planning-fold"><summary>Ricorrenti da confermare · ${rows.length}</summary><ul class="bil-plan-list">${rows.map((row,index)=>`<li><button type="button" class="bil-text-link" onclick="BILPlanning.prepareRecurring(${index})">${escapeHTML(row.title)}</button><strong>${eur(row.avg)}/mese</strong></li>`).join('')}</ul><p class="bd-note">Proposte dalla tua quota storica. Controlla l’importo e la prossima data.</p></details>`;
}
function prepareRecurring(index){
 const row=recurringSuggestions()[index];
 if(!row)return;
 editManualRecurring();
 $('v105-rec-name').value=row.title;
 $('v105-rec-amount').value=money(row.avg);
 const category=$('v105-rec-cat');
 if([...category.options].some(option=>option.value===row.cat))category.value=row.cat;
 $('v105-rec-next').value=shiftMonthKey(monthKey(),1)+'-01';
}
function renderPaidAgenda(month){
 const host=$('bil-agenda-paid');
 if(!host)return;
 const rows=scheduleHistory(month);
 host.hidden=!rows.length;
 host.innerHTML=`<summary>Pagati nel periodo <b>${rows.length}</b></summary><ul class="bil-plan-list">${rows.map(row=>{
  const diff=row.paid!=null?money(row.paid-row.expected):0;
  const detail=diff!==0?` · scarto ${diff>0?'+':''}${eur(diff)}`:'';
  return `<li><button type="button" class="bil-text-link" data-src="${escapeHTML(row.src||'')}" data-id="${escapeHTML(row.id||row.deadlineId||'')}" onclick="this.dataset.src?openExpenseEdit(this.dataset.src,this.dataset.id):openDeadlineSheet(this.dataset.id)">${escapeHTML(row.label||'Pagamento')} · ${dateIT(row.date)}</button><strong>${row.paid==null?'Pagato':eur(row.paid)}${detail}</strong></li>`;
 }).join('')}</ul>`;
}
let savingDistribution=false;
function distributionHTML(key){
 const rows=(state.etfDistributions||[]).filter(row=>row.isin===key).sort((a,b)=>b.date.localeCompare(a.date));
 return `<details class="bil-planning-fold"><summary>Dividendi registrati · ${eur(rows.reduce((sum,row)=>sum+Number(row.amount),0))}</summary>
   <ul class="bil-plan-list">${rows.map(row=>`<li><span>${dateIT(row.date)}</span><strong>${eur(row.amount)}</strong></li>`).join('')}</ul>
   <form class="bil-plan-fields" onsubmit="BILPlanning.saveDistribution(event)" data-isin="${escapeHTML(key)}">
    <label>Data<input name="date" type="date" max="${today()}" value="${today()}" required></label>
    <label>Incasso in euro<input name="amount" type="number" min=".01" max="1000000" step=".01" inputmode="decimal" required></label>
    <button type="submit" class="secondary">Registra dividendo</button></form>
   <p class="bd-note">I dividendi qui registrati restano nel dettaglio ETF. Il grafico del valore di mercato usa le quotazioni.</p></details>`;
}
async function saveDistribution(event){
 event.preventDefault();
 const form=event.currentTarget,owner=currentLoggedPartner(),isin=form.dataset.isin;
 if(!automationBackendReady)return toast('Archivio personale non disponibile');
 if(savingDistribution||!owner||!groupInvestments((state.investimenti||[]).filter(row=>row.partner===owner)).some(g=>g.key===isin))return;
 const date=form.elements.namedItem('date').value,amount=money(form.elements.namedItem('amount').value);
 if(!date||date>today()||!Number.isFinite(amount)||amount<=0||amount>1000000)return;
 const current=state,previous=current.etfDistributions||[],user=window.__currentUserId;
 if(previous.some(row=>row.isin===isin&&row.date===date&&row.amount===amount)&&!window.confirm('Esiste già un dividendo uguale. Registrare un secondo incasso?'))return;
 savingDistribution=true;
 current.etfDistributions=[...previous,{id:uid(),isin,amount,date}];
 try{
  if(!await saveAutomationPrefs())current.etfDistributions=previous;
  else if(user===window.__currentUserId)toast('Dividendo registrato');
  if(state===current&&user===window.__currentUserId)openInvestmentDetail(encodeURIComponent(isin));
 }finally{savingDistribution=false}
}
function clearPrivatePlanning(){
 for(const id of ['bil-payday','bil-guided-analysis','bil-cash-flow','bil-personal-budget']){
  const host=$(id);
  if(host)host.replaceChildren();
 }
}
root.BILPlanning={plannedInstallments,renderPayday,savePayday,renderHousePlan,saveHousePlan,wealthBridgeHTML,wealthComponent,
 reviewType,renderInboxTools,renderInboxRules,saveRule,openBulkCategory,saveBulkCategory,refundSummary,saveRefund,refundTotal,renderCashFlow,assistantAnswer,renderAssistant,clearPrivatePlanning,renderPersonalBudget,savePersonalBudget,deadlineExpenseChoices,deadlineLink,renderPaidAgenda,recurringSuggestionsHTML,prepareRecurring,explainWithAI,distributionHTML,saveDistribution};
})(typeof window==='undefined'?globalThis:window);
