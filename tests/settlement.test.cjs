'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {split,forMembers}=require('../settlement.js');

test('나머지 1원과 일부 참석자를 반영하고 결제자별로 상계한다',()=>{
  const result=split(3,[{amount:10001,payer:0,people:[0,1,2]},{amount:6000,payer:1,people:[1,2]}]);
  assert.deepEqual(result,{total:16001,paid:[10001,6000,0],owed:[3334,6334,6333],
    transfers:[{from:1,to:0,amount:334},{from:2,to:0,amount:6333}]});
});

test('참여자가 바뀌어도 기존 지출의 수취인과 부담자가 바뀌지 않는다',()=>{
  const ledger=forMembers(null,[{name:'라임'},{name:'민트'}]);
  ledger.items.push({amount:13,payer:1,people:[0]});
  ledger.names[1]='유자';
  const after=forMembers(ledger,[{name:'라임'},{name:'유자'}]);
  assert.deepEqual(after.names,['라임','유자','유자 2']);
  assert.deepEqual([...after.active],[0,2]);
  assert.deepEqual(split(3,after.items).transfers,[{from:0,to:1,amount:13}]);
});

test('1~8명이 여러 건을 나눠 낸 뒤 개인별 잔액 합계와 송금액이 일치한다',()=>{
  for(let n=1;n<=8;n++) {
    const items=Array.from({length:77},(_,i)=>({
      payer:(3*i+1)%n,amount:i*i*101+1,
      people:Array.from({length:n},(_,j)=>j).filter(j=>j===i%n || (i+j)%3)
    }));
    const {owed,paid,total,transfers}=split(n,items);
    assert.equal(owed.reduce((a,b)=>a+b,0),total);
    for(const {from,to,amount} of transfers){
      assert.ok(amount>0 && Number.isInteger(amount) && from!==to);
      paid[from]+=amount;
      paid[to]-=amount;
    }
    assert.deepEqual(paid,owed);
  }
});
