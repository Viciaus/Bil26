const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('js/app.js','utf8');
const read=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)+a.length));

test('possible duplicates use currency and date, and an explicit distinction removes the warning',()=>{
 const c=vm.createContext({});
 vm.runInContext(read('function possibleApplePayMatches(', 'function showApplePayMatches('),c);
 const wallet={id:'wallet',source:'applepay',amount:12.50,currency:'EUR',date:'2026-12-19',status:'pending'};
 const bank={id:'bank',source:'openbanking',amount:'12.50',currency:'EUR',date:'2026-12-20',status:'confirmed'};
 assert.equal(c.possibleApplePayMatches(wallet,[bank]).length,1);
 assert.equal(c.possibleApplePayMatches(bank,[wallet]).length,1);
 assert.equal(c.possibleApplePayMatches(wallet,[{...bank,currency:'USD'}]).length,0);
 assert.equal(c.possibleApplePayMatches(wallet,[{...bank,date:'2026-12-21'}]).length,0);
 assert.equal(c.possibleApplePayMatches({...wallet,distinctFrom:'bank'},[bank]).length,0);
});

test('server delivery is acknowledged only after the stable item exists in the review inbox',async()=>{
 const delivery={id:'sample',amount:5,currency:'EUR',merchant:'Demo',occurred_on:'2026-12-19'};
 const acknowledgments=[];
 let shouldFail=true;
 const c=vm.createContext({
  window:{__currentUserId:'test'},inboxBackendReady:true,confirmingInbox:false,inboxItems:[],
  sb:{rpc:async(name,body)=>{
   if(name==='bil_apple_pay_pending')return {data:[delivery]};
   acknowledgments.push(body.p_ids[0]);
   return {};
  }},
  addInboxItemsBatch:async rows=>{
   if(shouldFail)throw Error('offline');
   assert.equal(rows[0].id,'apple-sample');
   assert.equal(rows[0].scope,'personal');
   c.inboxItems.push(rows[0]);
   return {added:1};
  }
 });
 vm.runInContext(read('let applePayImporting=', 'function setApplePayFeedback('),c);
 await assert.rejects(c.importApplePay(),/offline/);
 assert.equal(acknowledgments.length,0);
 shouldFail=false;
 assert.equal(await c.importApplePay(),1);
 assert.deepEqual(acknowledgments,['sample']);
});

test('the setup markup contains no live pairing code',()=>{
 const html=fs.readFileSync('index.html','utf8');
 assert.match(html,/<textarea id="apple-pay-config"[^>]*><\/textarea>/);
 assert.match(html,/<details id="apple-pay-setup"/);
});
