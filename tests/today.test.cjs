'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Rooms=require('../room.js');

const catalog={kinds:['station','cafe','food','dong'],regions:['서울']};
const date='2027-02-07';
const now=Date.parse(date+'T00:00:00+09:00');
const final={place:0,at:780,stops:[1,2]};
const input={kind:'today',date,title:'일요일 모임',final};
const owner={name:'슬기',place:2,ready:310,until:710,mode:'KTX',returnTrip:{station:0,departure:1110,buffer:15},windows:[{date}],journey:{step:'arrived'}};
const make=(settings=input,time=now)=>Rooms.create(settings,owner,'a',catalog,time);

test('당일 링크는 공개 약속과 새 닉네임으로 시작하며 이전 권한과 개인 입력을 옮기지 않는다',()=>{
  const room=make({...input,host:'old',dates:[{date}],origin:2,final:{...final,placeName:'임의의 장소'}});
  assert.deepEqual(room.settings,{title:input.title,date,kind:'today'});
  assert.equal(room.phase,'done');
  assert.deepEqual(room.final,final);
  assert.deepEqual(Rooms.view(room,'a').me,{name:owner.name});
  assert.equal(Rooms.view(room,'old').host,false);
  assert.equal(Rooms.view(room,'old').me,null);
  for(const op of ['collect','vote','confirm','ballot']) {
    assert.throws(()=>Rooms.act(room,'a',{op,revision:1,final},catalog,now));
  }
  assert.throws(()=>Rooms.act(room,'old',{op:'journey',step:'arrived'},catalog,now));
  Rooms.act(room,'b',{op:'join',member:{...owner,name:'현우'}},catalog,now);
  assert.deepEqual(Rooms.view(room,'a').members,[{name:'슬기'},{name:'현우'}]);
  Rooms.act(room,'b',{op:'journey',step:'arrived'},catalog,now);
  assert.equal(Rooms.view(room,'a').members[1].journey.step,'arrived');
  assert.equal(Rooms.view(room,'old').members[1].journey,undefined);
  Rooms.act(room,'b',{op:'leave'},catalog,now);
  assert.equal(Rooms.view(room,'b').me,null);
  assert.equal(room.phase,'done');
  assert.deepEqual(room.final,final);
  assert.throws(()=>Rooms.act(room,'a',{op:'leave'},catalog,now));
});

test('한국 날짜와 장소, 시간, 일정, 닉네임, 8명 정원을 검증한다',()=>{
  assert.throws(()=>make(input,now-1));
  assert.throws(()=>make(input,now+86400000));
  const room=make(input,now+86400000-1);
  for(const patch of [{at:-1},{at:1440},{at:null},{place:3},{place:99},{stops:[1,1]},{stops:[0]},{stops:[8]}])
    assert.throws(()=>make({...input,final:{...final,...patch}}));
  const join=(user,name,time=now)=>Rooms.act(room,user,{op:'join',member:{name}},catalog,time);
  assert.throws(()=>join('b','친구',now+86400000));
  for(const name of [' ', '슬기','빠른\n친구','가'.repeat(13)]) assert.throws(()=>join('b',name));
  for(let i=1;i<=7;i++) join('id'+i,'친구'+i);
  assert.throws(()=>join('e','정원 초과'));
  assert.equal(room.people.size,8);
});
