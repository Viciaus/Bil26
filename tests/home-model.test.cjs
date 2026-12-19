const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const core=fs.readFileSync('js/app.js','utf8');
const app=fs.readFileSync('js/home.js','utf8');
const ctx=vm.createContext({module:{exports:{}},window:{},charts:{},document:{},renderHome(){},logout(){},escapeHTML:v=>String(v),eur:v=>String(v),today:()=> '2026-12-14',normalizedTransactions:()=>[
 {kind:'expense',scope:'personal',owner:'A',amount:30,title:'Personal'},
 {kind:'expense',scope:'personal',owner:'B',amount:200,title:'Private'},
 {kind:'expense',scope:'shared',meta:{split:{A:20,B:10}},amount:30,title:'Shared'},
 {direction:'income',owner:'A',amount:1000,title:'Income'},
 {direction:'income',owner:'B',amount:500,title:'Other income'}],
 state:{investimenti:[{partner:'A',name:'Test ETF',value:150,cost:100,lots:[{date:'2026-12-13'}],quote:{asOf:'2026-12-12'}},{partner:'B',name:'Hidden ETF',value:123456,cost:100,lots:[],quote:{asOf:'2026-12-12'}}]},
 groupInvestments:x=>x,pacQuote:g=>g.quote||null});
vm.runInContext(core.slice(core.indexOf('function transactionPersonalShare('),core.indexOf('function personalTransactionCount('))+core.slice(core.indexOf('function comparablePacQuote('),core.indexOf('function pacGap('))+app,ctx);
const f=ctx.module.exports;
const prefs=f.normalizePrefs({order:['recent','unknown','recent','charts'],hidden:['recent','x','recent']});
assert.equal(prefs.order.length,6);assert.equal(prefs.order[0],'recent');assert.equal(prefs.order[1],'charts');assert.equal(prefs.hidden.length,1);
assert.equal(f.forecastMargin({expectedIncome:2000,predictedExpenses:1200,safety:100,already:200}),500);
assert.equal(f.forecastMargin({expectedIncome:0}),null);
assert.equal(f.forecastMargin({expectedIncome:1000,predictedExpenses:1500,safety:50,already:100}),-650);
assert.deepEqual(Array.from(f.calendarDayKeys('2026-12-29',5)),['2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02']);
assert.deepEqual(Array.from(f.homeRecentRows('A').map(x=>x.title)),['Personal','Shared','Income']);
assert.equal(f.portfolioSummary('A').value,150);assert.equal(f.portfolioSummary('A').gap,null);
ctx.state.investimenti[0].lots[0].date='2026-12-10';
assert.equal(f.portfolioSummary('A').gap,50);
console.log('OK: preferenze, stima del margine, cambio anno, isolamento dei movimenti e quotazioni anteriori agli acquisti.');
const spending=f.monthSpendingSeries('A','2026-02','2026-02-02',280,[
 {kind:'expense',scope:'personal',owner:'A',date:'2026-02-01',amount:3.75},
 {kind:'expense',scope:'shared',date:'2026-02-02',amount:5,meta:{split:{A:2.5,B:2.5}}},
 {kind:'expense',scope:'personal',owner:'B',date:'2026-02-02',amount:100},
 {kind:'expense',scope:'personal',owner:'A',date:'2026-02-03',amount:500},
 {kind:'income',owner:'A',date:'2026-02-02',amount:1000}
]);
assert.equal(spending.days.length,28);
assert.deepEqual(Array.from(spending.actual.slice(0,4)),[3.75,6.25,null,null]);
assert.equal(spending.target[0],10);
assert.equal(spending.target[27],280);
assert.equal(spending.total,6.25);
