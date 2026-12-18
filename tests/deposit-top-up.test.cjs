const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync('js/app.js', 'utf8');
const section = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const code = section('async function save(dataToSave', 'let expenseChangeRunning') +
  section('function depositTopUps', 'function personalSavedForMonth') +
  section('let depositTopUpDraft', 'function openDepositAdd');

test('free deposit saves the balance and separately dated top-ups together', async () => {
  const deposit = {id:'free',partner:'Marina',amount:100,openDate:'2026-10-01'};
  const state = {contiDeposito:[deposit],depositSavings:[]};
  const fields = {
    'deposit-top-up-amount':{value:'25.15'},'deposit-top-up-date':{value:'2026-11-05'},
    'deposit-top-up-submit':{},'deposit-top-up-sheet':{classList:{contains:()=>false}}
  };
  let fail = false, writes = 0, persisted;
  const context = vm.createContext({
    state, window:{__currentUserId:'user'}, currentLoggedPartner:()=> 'Marina',
    today:()=> '2026-12-18', document:{getElementById:id=>fields[id]},
    storageMode:'v59', remoteVersion:1, invalidateBILDataCache(){}, setSync(){},
    captureCommonSnapshotBackend:async()=>{}, toast(){}, isProfileViewActive:()=>false,
    console:{error(){}}, sb:{rpc:async(_,args)=>{
      writes++;
      if(fail)return {error:new Error('offline')};
      persisted=JSON.parse(JSON.stringify(args.p_data));
      return {data:{version:writes+1}};
    }}
  });
  vm.runInContext(code,context);
  const submit = id => vm.runInContext(
    `depositTopUpDraft={depositId:'free',userId:'user',id:'${id}'};saveDepositTopUp({preventDefault(){}})`,context);
  await submit('a');
  assert.equal(persisted.contiDeposito[0].amount,125.15);
  assert.equal(persisted.contiDeposito[0].topUps[0].date,'2026-11-05');
  fields['deposit-top-up-amount'].value='10.05';
  fields['deposit-top-up-date'].value='2026-12-17';
  fail=true;
  await submit('b');
  assert.equal(state.contiDeposito[0].amount,125.15);
  fail=false;
  await submit('b');
  assert.equal(persisted.contiDeposito[0].amount,135.20);
  assert.deepEqual(persisted.contiDeposito[0].topUps.map(row=>row.amount),[25.15,10.05]);
  for(const [month,amount] of [['2026-10',100],['2026-11',25.15],['2026-12',10.05]]){
    assert.equal(vm.runInContext(`personalDepositSavingsForMonth('Marina','${month}')`,context),amount);
  }
  state.contiDeposito[0].maturity='2027-01-01';
  await submit('c');
  assert.equal(writes,3);
});
