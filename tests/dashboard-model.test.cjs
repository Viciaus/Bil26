const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const core=fs.readFileSync('js/app.js','utf8');
const enhancement=fs.readFileSync('js/dashboard.js','utf8');
const between=(a,b)=>core.slice(core.indexOf(a),core.indexOf(b,core.indexOf(a)+a.length));
const context=vm.createContext({
 console,module:{exports:{}},renderHome(){},renderWealthComparison(){},renderAnalytics(){},renderPacProfile(){},renderProfile(){},logout(){},
 charts:{},document:{getElementById:()=>null},window:{},currentLoggedPartner:()=> 'Marina',
 monthKey:()=> '2026-12',today:()=> '2026-12-14',
 state:{isinPrices:{AAA:125,BBB:80},etfQuotes:{AAA:{price:125,asOf:'2026-12-12',currency:'EUR'}},investmentValuations:[
 {partner:'Marina',isin:'AAA',date:'2026-11-05',price:120},
 {partner:'Vincenzo',isin:'AAA',date:'2026-11-06',price:9999}]},
 eur:v=>String(v),monthLabel:k=>k,dateIT:x=>x,
 normalizedTransactions:()=>[{kind:'expense',month:'2026-12',category:'Casa',scope:'shared',meta:{split:{Marina:40,Vincenzo:60}},amount:100},{kind:'expense',month:'2026-12',category:'Casa',scope:'personal',owner:'Marina',amount:30},{kind:'expense',month:'2026-12',category:'Segreto',owner:'Vincenzo',scope:'personal',amount:1000}],
 currentPrice:x=>x.isin==='AAA'?125:80
});
vm.runInContext(between('function transactionPersonalShare(', 'function personalTransactionCount(')+between('function civilDateAtMonthOffset(', '\nfunction ')+between('function investmentValuations(', 'function currentInvestmentProfile(')+between('function groupInvestments(', 'function pacGap(')+between('const pacRanges=', 'function renderPacHistory(')+'\nlet renderPacHistory=()=>{};\n'+enhancement,context);
const helpers=context.module.exports;
const groups=vm.runInContext("groupInvestments([{partner:'Marina',isin:'AAA',shares:10,buyPrice:100,date:'2026-11-01'},{partner:'Marina',isin:'AAA',shares:5,buyPrice:110,date:'2026-11-10'}])",context);
const result=helpers.pacSeries(groups,'Marina','12');
assert.equal(result[0].capital,1550);
assert.equal(result[0].quoteCost,1000);
assert.equal(result[0].value,1200);
assert.equal(result[0].gap,200);
assert.equal(result[0].returnRatio,.2);
assert.equal(result[1].value,1875);
const mixed=vm.runInContext("groupInvestments([{isin:'AAA',shares:10,buyPrice:100,date:'2026-11-01'},{isin:'BBB',shares:5,buyPrice:70,date:'2026-11-01'}])",context);
assert.equal(helpers.pacSeries(mixed,'Marina','12')[0].value,null);
assert.equal(helpers.pacSeries(mixed,'Marina','12')[0].gap,null);
const facts=helpers.portfolioFacts(mixed,'2026-12-25');
assert.equal(facts.quoted.length,1);
assert.equal(facts.stale.length,1);
assert.equal(facts.sameDate,false);
assert.equal(helpers.wealthParts({liquid:5000,deposits:3000,investments:1800,accountDebt:1000,installmentDebt:400}).reduce((s,r)=>s+r.value,0),8400);
const categories=helpers.expenseCategories('Marina','2026-12');
assert.equal(categories.length,1);assert.equal(categories[0].label,'Casa');assert.equal(categories[0].value,70);
console.log('OK: costo alla data, quote mancanti, esclusione altro profilo, percentuali, riservatezza spese, patrimonio netto, prezzo obsoleto.');
