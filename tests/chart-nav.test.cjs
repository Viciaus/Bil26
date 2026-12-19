const test=require('node:test'),assert=require('node:assert/strict'),{componentRoute,chartRoute}=require('../js/chart-nav.js');
test('bar opens exact selected series and month',()=>{const meta={periods:['2026-09','2026-10'],series:['Entrate','Uscite']};assert.deepEqual(chartRoute('cashflow',1,0,meta),{type:'movements',period:'2026-10',filter:'entrate'});assert.equal(chartRoute('cashflow',0,1,meta).filter,'uscite')});
test('category selects month and category, not just general screen',()=>assert.deepEqual(chartRoute('categories',1,0,{periods:['2026-12','2026-12'],labels:['Affitto','Luce']}),{type:'movements',period:'2026-12',filter:'uscite',category:'Luce'}));
test('historical charts preserve dates',()=>{assert.equal(chartRoute('wealth',0,0,{periods:['2026-09']}).period,'2026-09');assert.equal(chartRoute('house-month',0,0,{periods:['2026-07']}).period,'2026-07');assert.equal(chartRoute('daily',0,0,{periods:['2026-07-03']}).period,'2026-07-03')});
test('investments open specific holding and PAC period',()=>{assert.deepEqual(chartRoute('allocation',1,0,{keys:['A','B']}),{type:'investment',key:'B'});assert.deepEqual(chartRoute('pac',0,0,{periods:['2026-11'],key:'A'}),{type:'pac',period:'2026-11',key:'A'})});
test('all wealth components navigate to relevant tab',()=>{assert.equal(componentRoute('Liquidità'),'savings');assert.equal(componentRoute('Conti deposito'),'deposits');assert.equal(componentRoute('Investimenti'),'etf');assert.equal(componentRoute('Debiti rateali'),'debts')});
test('house category uses year, goal uses partner, projection stays hypothetical',()=>{assert.deepEqual(chartRoute('house-category',0,0,{year:'2026',labels:['Luce']}),{type:'house-category',year:'2026',category:'Luce'});assert.deepEqual(chartRoute('goal',0,1,{periods:['2026-10'],series:['Marina','Vincenzo']}),{type:'goal',period:'2026-10',partner:'Vincenzo'});assert.deepEqual(chartRoute('scenario',4,2,{}),{type:'scenario',index:4,dataset:2})});

test('monthly house category charts keep the exact month and category',()=>{
 assert.deepEqual(chartRoute('house-month-category',1,0,{
  periods:['2026-12','2026-12'],labels:['Acqua','Luce']
 }),{type:'house-month-category',period:'2026-12',category:'Luce'});
});
