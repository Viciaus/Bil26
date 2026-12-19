const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const {nextPayday,debtDueAmount,bridgeRows,refundTotal,comparisonWindow}=require('../js/planning.js');
test('the next payday respects the configured date and short months',()=>{
 assert.equal(nextPayday('2026-12-19',27),'2026-12-27');
 assert.equal(nextPayday('2026-12-31',31),'2027-01-31');
 assert.equal(nextPayday('2027-02-02',31),'2027-02-28');
 assert.equal(nextPayday('2027-02-01',0),'');
});
test('a partially paid installment only contributes its outstanding amount',()=>{
 assert.equal(debtDueAmount({installmentAmount:100},125,175),75);
 assert.equal(debtDueAmount({installmentAmount:100},100,40),40);
});
test('bridge rows preserve signs and running totals',()=>{
 const rows=bridgeRows(500,[{label:'ETF',value:40},{label:'Liquidità',value:-70}],470);
 assert.deepEqual(rows.map(row=>[row.start,row.end]),[[0,500],[500,540],[540,470],[0,470]]);
});
test('only recorded refunds enter the subtotal and incomplete periods compare like for like',()=>{
 const entries=[{amount:10,date:'2026-12-01'},{amount:20,date:'2026-12-22'}];
 assert.equal(refundTotal(entries,'2026-12-19'),10);
 assert.deepEqual(comparisonWindow('2026-12','2026-11','2026-12-19'),['2026-12-19','2026-11-19']);
 assert.deepEqual(comparisonWindow('2026-11','2026-10','2026-12-19'),['2026-11-30','2026-10-31']);
});
test('planning is available offline and its script loads before Home uses it',()=>{
 const html=fs.readFileSync('index.html','utf8'),sw=fs.readFileSync('sw.js','utf8');
 assert.ok(html.indexOf('src="js/planning.js?')<html.indexOf('src="js/home.js?'));
 const version=html.match(/<meta content="([0-9.]+)" name="app-version"/)[1];
 assert.ok(sw.includes('./js/planning.js?v='+version));
 assert.equal([...html.matchAll(/id="bil-payday"/g)].length,1);
});
