'use strict';

(function initGoalSimulator(){
  const root=document.getElementById('goal-simulator');
  if(!root)return;
  const byId=id=>document.getElementById(id);
  const scope=byId('goal-sim-scope'),preset=byId('goal-sim-preset');
  const initial=byId('goal-sim-initial'),target=byId('goal-sim-target');
  const duration=byId('goal-sim-duration'),monthly=byId('goal-sim-monthly');
  const result=byId('goal-sim-result'),basis=byId('goal-sim-basis'),share=byId('goal-sim-share');
  const horizon=byId('goal-instrument-horizon'),context=byId('goal-instrument-context');
  const reset=byId('goal-sim-acct-reset'),add=byId('goal-sim-add');
  let ownerId=null,reference=null,currentPresetKey=null;

  function cents(value){
    return Math.max(0,Math.round(Number(value)*100));
  }
  function calculate({start,goal,months,pace}){
    const missing=Math.max(0,goal-start);
    return {
      missing,
      required:Math.ceil(missing/months),
      timeline:missing===0?0:pace>0?Math.ceil(missing/pace):null,
      end:start+pace*months
    };
  }
  function monthlyText(value){
    return eur(value/100)+' al mese';
  }
  function periodText(months){
    if(months===null)return 'Traguardo non raggiungibile a questo ritmo';
    if(months===0)return 'Traguardo raggiunto';
    return months===1?'1 mese':months+' mesi';
  }
  function goalOptions(owner){
    if(scope.value==='personal'){
      const recorded=avgCompletedRealSaving(owner,6);
      return milestonePlanDefinitions().map(plan=>({
        key:String(plan.target),label:plan.label,goal:plan.target,
        start:Math.max(0,analysisPersonalWealth(owner)),months:Math.min(600,plan.years*12),
        recorded:Math.max(0,recorded)
      }));
    }
    const completed=new Set(Array.from({length:6},(_,i)=>monthOffsetKey(-1-i)));
    return coupleGoalRows().filter(goal=>goal.target>0).map(goal=>{
      const stats=goalSmartStats(goal.key);
      const contributions=(stats?.g.deposits||[]).filter(row=>completed.has(String(row.date||'').slice(0,7)));
      const recorded=Math.max(0,contributions.reduce((sum,row)=>sum+(Number(row.amount)||0),0)/completed.size);
      return {key:goal.key,label:goal.name,goal:goal.target,start:Math.max(0,goal.current),
        months:Math.min(600,stats?.dateMonths||12),recorded,hasDate:Boolean(stats?.dateMonths)};
    });
  }
  function setReference(row){
    reference=row;
    currentPresetKey=row?.key??null;
    byId('goal-sim-body').hidden=!row;
    byId('goal-sim-share-field').hidden=scope.value!=='common';
    byId('goal-sim-empty').hidden=Boolean(row);
    preset.disabled=!row;
    if(!row){result.replaceChildren();updateHorizon();return;}
    initial.value=String(cents(row.start)/100);
    target.value=String(cents(row.goal)/100);
    duration.value=String(row.months);
    monthly.value=String(cents(row.recorded)/100);
    basis.textContent=scope.value==='common'
      ?'Capitale del fondo comune e versamenti degli ultimi sei mesi completi.'+
        (row.hasDate?' Orizzonte iniziale basato sulla scadenza del fondo.':' Orizzonte iniziale di 12 mesi, modificabile.')
      :'Il capitale iniziale parte dal patrimonio netto personale registrato. Puoi cambiarlo. Il ritmo di riferimento usa gli accantonamenti degli ultimi sei mesi completi.';
    renderScenario();
  }
  function refresh(resetDraft=false){
    const owner=currentLoggedPartner(),user=window.__currentUserId;
    if(!owner||!user){
      ownerId=null;reference=null;currentPresetKey=null;
      preset.replaceChildren();result.replaceChildren();basis.textContent='';
      for(const field of [initial,target,duration,monthly])field.value='';
      return;
    }
    const changedOwner=ownerId!==user;
    if(changedOwner){
      ownerId=user;
      scope.value='personal';
      horizon.value='plan';
      share.value='50';
      currentPresetKey=null;
    }
    const options=goalOptions(owner);
    preset.replaceChildren(...options.map(row=>new Option(row.label,row.key)));
    const defaultKey=scope.value==='personal'?'100000':options.find(row=>row.start<row.goal)?.key;
    const selected=options.find(row=>row.key===currentPresetKey)
      ||options.find(row=>row.key===defaultKey)||options[0];
    if(selected)preset.value=selected.key;
    if(resetDraft||changedOwner||!reference||selected?.key!==currentPresetKey)setReference(selected);
    else{reference=selected;renderScenario();}
  }
  function updateHorizon(){
    const months=duration.valueAsNumber;
    const selected=horizon.value==='plan'
      ?(!reference||!Number.isFinite(months)?'general':months<=12?'short':months<=60?'middle':'long')
      :horizon.value;
    context.textContent={
      short:'Se la data è vicina, confronta soprattutto la possibilità di disporre dell’intera somma alla scadenza e i costi per uscire prima.',
      middle:'Confronta scadenze, possibilità di prevedere l’importo disponibile e conseguenze di una vendita anticipata.',
      long:'Oltre alla liquidità, confronta diversificazione, oscillazioni possibili, costi ricorrenti e periodo di detenzione.',
      general:'Scegli un orizzonte per visualizzare i criteri da confrontare.'
    }[selected];
  }
  function renderScenario(){
    updateHorizon();
    if(!reference)return;
    const inputs=[initial,target,duration,monthly];
    if(scope.value==='common')inputs.push(share);
    if(inputs.some(input=>!input.validity.valid||!Number.isFinite(input.valueAsNumber))){
      result.textContent='Controlla importi e durata per vedere la simulazione.';
      return;
    }
    const start=cents(initial.valueAsNumber),goal=cents(target.valueAsNumber);
    const months=duration.valueAsNumber,pace=cents(monthly.valueAsNumber);
    const scenario=calculate({start,goal,months,pace});
    const recorded=cents(reference.recorded);
    const atCurrentPace=calculate({start,goal,months,pace:recorded});
    const gap=Math.max(0,goal-scenario.end);
    const finish=gap>0
      ?`Fra ${months} mesi arriveresti a ${eur(scenario.end/100)}. Mancherebbero ${eur(gap/100)}.`
      :scenario.missing===0
        ?'Il capitale iniziale copre già il traguardo impostato.'
        :`Il ritmo scelto copre il traguardo entro l’orizzonte impostato.`;
    const myShare=share.valueAsNumber,primary=Math.round(scenario.required*myShare/100);
    const split=scope.value==='common'&&scenario.required
      ?`<p>Ripartizione ${myShare}/${100-myShare}. Tu ${monthlyText(primary)}. Altra quota ${monthlyText(scenario.required-primary)}.</p>`:'';
    result.innerHTML=`
      <dl class="goal-result-grid">
        <div><dt>Accantonamento necessario</dt><dd>${monthlyText(scenario.required)}</dd></div>
        <div><dt>Con il ritmo impostato</dt><dd>${periodText(scenario.timeline)}</dd></div>
        <div><dt>Con il ritmo registrato · ${monthlyText(recorded)}</dt><dd>${periodText(atCurrentPace.timeline)}</dd></div>
      </dl>
      <p>${finish}</p>${split}`;
  }
  scope.addEventListener('change',()=>{currentPresetKey=null;refresh(true);});
  preset.addEventListener('change',()=>{
    const owner=currentLoggedPartner();
    if(owner)setReference(goalOptions(owner).find(row=>row.key===preset.value));
  });
  for(const field of [initial,target,duration,monthly,share])field.addEventListener('input',renderScenario);
  horizon.addEventListener('change',updateHorizon);
  reset.addEventListener('click',()=>{
    if(!reference)return;
    monthly.value=String(cents(reference.recorded)/100);
    renderScenario();
  });
  add.addEventListener('click',()=>{
    if(!reference)return;
    monthly.value=String(Math.min(1e9,(cents(monthly.valueAsNumber||0)+5000)/100));
    renderScenario();
  });
  window.renderGoalSimulator=()=>refresh();
  window.openCoupleGoalSimulator=()=>{
    const tab=byId('analysis-insight-tab');
    setAnalysisSegment('ai',tab);
    scope.value='common';currentPresetKey=null;refresh(true);
    root.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  };
})();
