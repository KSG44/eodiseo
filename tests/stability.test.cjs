'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Rooms=require('../room.js');
const Settlement=require('../settlement.js');

const date='2027-02-07', now=Date.parse(date+'T11:00:00+09:00');
const catalog={kinds:['station','cafe','park','food'],regions:['서울']};
const final={place:0,at:720,stops:[1]};
const roomForToday=()=>Rooms.create({kind:'today',title:'서울 모임',date,final},{name:'가을'},'host',catalog,now);
const act=(room,user,op,data={})=>Rooms.act(room,user,{op,revision:room.revision,...data},catalog,now);
const join=(r,user,name)=>act(r,user,'join',{member:{name}});

test('나간 사람과 동명이인인 새 참여자에게 이전 비용과 예산이 넘어가지 않는다',()=>{
  const room=roomForToday();
  join(room,'original','봄');
  join(room,'another','겨울');
  const roster=(old,r=room)=>{
    const s=Rooms.view(r,'host');
    return Settlement.forMembers(old,s.members,s.memberIds);
  };
  const bill=roster();
  bill.items.push({label:'점심',category:'식비',amount:24000,payer:0,people:[0,1]});
  bill.budgets[1]=20000;
  act(room,'original','leave');
  join(room,'new','봄');
  const next=roster(bill);
  assert.deepEqual([...next.active],[0,2,3]);
  assert.equal(next.names[3],'봄 2');
  assert.equal(next.budgets[3],null);
  assert.deepEqual(Settlement.totals(next).transfers,[{from:1,to:0,amount:12000}]);
  assert.deepEqual(Rooms.view(room,'another').memberIds,Rooms.view(room,'host').memberIds);
  assert.equal(Rooms.view(room,'outsider').memberIds,undefined);
  assert.ok(Rooms.view(room,'host').memberIds.every(Number.isSafeInteger));
  const stored=JSON.stringify(Settlement.snapshot(next));
  assert.doesNotMatch(stored,/memberIds|members|active/);
  assert.deepEqual([...roster(next,structuredClone(room)).active],[0,2,3]);
});

test('이동·준비물 변경과 일정 갱신이 겹쳐도 두 결과가 남고 같은 일정끼리는 충돌한다',()=>{
  const room=roomForToday();
  join(room,'friend','봄');
  const revision=room.revision;
  act(room,'friend','journey',{step:'moving'});
  act(room,'host','prep',{change:{type:'import',items:[{title:'돗자리',quantity:1,unit:'개',burden:1}]}});
  const change={reason:'closed',final:{...final,stops:[2]},revision};
  act(room,'host','replan',change);
  const state=Rooms.view(room,'host');
  assert.deepEqual(state.final.stops,[2]);
  assert.equal(state.members[1].journey.step,'moving');
  assert.equal(state.prep.items.length,1);
  assert.throws(()=>act(room,'host','advance',{revision,step:0}),{status:409});
  act(room,'friend','journey',{step:'arrived'});
  act(room,'host','advance',{revision:state.revision,step:1});
  assert.equal(room.courseStep,1);
  assert.throws(()=>act(room,'host','replan',{...change,revision:state.revision}),{status:409});
  const prior=room.revision;
  act(room,'friend','leave');
  for(const rev of [prior,room.revision+1,NaN,1.5,undefined]){
    assert.throws(()=>act(room,'host','advance',{revision:rev,step:null}),{status:409});
  }
  assert.equal(room.courseStep,1);
});
test('기존 방은 변경 전 버전부터 비교하고 잘못된 요청은 방을 바꾸지 않는다',()=>{
  const room=roomForToday();
  delete room.planRevision;
  room.revision=47;
  const before=structuredClone(room);
  assert.throws(()=>act(room,'host','advance',{step:9}));
  assert.deepEqual(room,before);
  act(room,'host','journey',{step:'moving'});
  assert.throws(()=>act(room,'host','advance',{revision:46,step:0}),{status:409});
  act(room,'host','advance',{revision:47,step:0});
  assert.equal(room.courseStep,0);
});
