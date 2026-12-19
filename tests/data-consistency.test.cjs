const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('js/app.js','utf8');
const read=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)+start.length));
const c=vm.createContext({normalizeHouseCategory:x=>x,state:{
  accounts:[{owner:'A',balance:100}],
  contiDeposito:[{partner:'A',amount:20},{partner:'A',amount:500,maturity:'2027-01-01'}]
}});
vm.runInContext(
  read('function inboxExternalKey(', 'function foreignInboxCurrency(')+
  read('function garageInboxKeys(', 'const BILData=')+
  read('function transactionPersonalShare(', 'function personalTransactionCount(')+
  read('function bilSearchText(', 'function readBilMovementCriteria(')+
  read('function installmentDebtPaymentsTotal(', 'function installmentDebtProgress(')+
  read('function civilDateAtMonthOffset(', 'function v106MonthOccurrence(')+
  read('function installmentDebtFrequencyMonths(', '\nfunction ')+
  read('function personalLiquidReserve(', 'function personalInvestmentValue('),c);
const item={id:'old',accountId:'before',providerId:'stable',date:'2026-11-30',amount:24,currency:'EUR',source:'openbanking',status:'confirmed'};
const reconnected={...item,id:'new',accountId:'after'};
test('Revolut recognizes the same bank record after reconnect',()=>{
  assert.equal(c.inboxExternalKey(item),c.inboxExternalKey(reconnected));
  assert.notEqual(c.inboxExternalKey(item),c.inboxExternalKey({...reconnected,providerId:'other'}));
});
test('recovered Garage rows use explicit ownership and the same bank identity',()=>{
  const entry={id:'car',kind:'expense',date:item.date,amount:24,sourceInboxId:'old'};
  assert.equal(c.standaloneGarageExpenses([],[entry],'A','owner-a',[item])[0].owner,'A');
  assert.equal(c.standaloneGarageExpenses([],[entry],'B','owner-b',[]).length,0);
  assert.equal(c.standaloneGarageExpenses([{x:{id:'ledger',inboxId:'new'}}],[entry],'A','owner-a',[item,reconnected]).length,0);
  const unassigned={...entry,sourceInboxId:null};
  assert.equal(c.standaloneGarageExpenses([],[unassigned],'A','owner-a',[])[0].meta.unassignedGarage,true);
});
test('movement filters preserve competence, shares and joint scope',()=>{
  const rows=[
    {type:'entrate',date:'2026-11-28',amount:1000,tx:{kind:'income',owner:'A',scope:'personal',budgetMonth:'2026-12'}},
    {type:'casa',date:'2026-12-10',amount:-100,category:'Luce',tx:{kind:'expense',scope:'shared',amount:100,meta:{split:{A:25,B:75}}}},
    {type:'personali',date:'2026-12-10',amount:-100,tx:{kind:'expense',scope:'personal',owner:'B',amount:100}},
  ];
  const criteria={type:'all',month:'2026-12',origin:'',minimum:0,query:'',basis:'competence'};
  const personal=c.movementsForView(rows,'A','personal');
  assert.deepEqual(Array.from(personal.filter(row=>c.bilMovementMatches(row,criteria)),row=>row.amount),[1000,-25]);
  const full=c.movementsForView(rows,'A','total');
  assert.deepEqual(Array.from(full.filter(row=>c.bilMovementMatches(row,{...criteria,type:'comuni'})),row=>row.amount),[-100]);
  assert.equal(c.bilMovementMatches(personal[0],{...criteria,basis:'cash'}),false);
});
test('partial payments keep the outstanding installment due and restricted deposits stay out of the reserve',()=>{
  const debt={firstDate:'2026-01-31',frequency:'monthly',total:300,installments:3,installmentAmount:100,initialPaid:100,payments:[{amount:45},{amount:20}]};
  assert.equal(c.installmentDebtNextDue(debt),'2026-02-28');
  debt.payments.push({amount:35});
  assert.equal(c.installmentDebtNextDue(debt),'2026-03-31');
  assert.equal(c.personalLiquidReserve('A'),120);
});
