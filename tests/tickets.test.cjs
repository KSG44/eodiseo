'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Rooms=require('../room.js');

const dates=['2027-02-06','2027-02-07','2027-02-08'].map(date=>({date}));
const settings={date:dates[0].date,title:'서울 구경',region:'서울',dates};
const catalog={kinds:['station','station','terminal','site','site','cafe'],airports:[3],regions:['서울']};
const train={mode:'KTX',arrival:1,returnTrip:{station:1,departure:1260,buffer:20}};
const bus={mode:'버스',arrival:2,returnTrip:{station:2,departure:1200,buffer:15}};
const profile={name:'하늘',place:0,...train,windows:[
  {...dates[0],ready:600},{...dates[1],ready:780,until:960,transport:bus},{...dates[2],transport:{}}
]};
const day=(person,i)=>Rooms.onDate(person,dates[i].date);

test('공통 표, 날짜별 왕복 표, 직접 이동은 서로 영향을 주지 않는다',()=>{
  const p=Rooms.member(profile,catalog,dates);
  assert.deepEqual(day(p,0),{...dates[0],...train,ready:600,until:null});
  assert.deepEqual(day(p,1),{...dates[1],...bus,transport:bus,ready:780,until:960});
  assert.deepEqual(day(p,2).transport,{});
  for(const field of ['mode','arrival','returnTrip']) assert.equal(day(p,2)[field],undefined);
  assert.equal(day(undefined,0),undefined);
  const next=Rooms.member({...p,...bus,windows:[p.windows[0],{...p.windows[1],transport:{mode:'항공',arrival:3}}]},catalog,dates);
  assert.equal(day(next,0).mode,'버스');
  assert.equal(day(next,1).mode,'항공');
  assert.equal(day(next,1).returnTrip,undefined);
  assert.equal(day(next,2),undefined);
  assert.equal(day(Rooms.member({name:'나',place:1,...train},catalog),0).mode,'KTX');
});

test('출발지와 귀가 계산용 기기 입력을 덮어쓰지 않고, 잘못된 다른 날의 표도 거부한다',()=>{
  const room=Rooms.create(settings,{name:'방장',place:1,windows:dates},'host',catalog);
  const submit=transport=>Rooms.act(room,'guest',{op:'join',member:{...profile,
    windows:[dates[0],{...dates[1],transport}]}},catalog);
  for(const invalid of [null,0,[],false,'버스',{mode:'배',arrival:1},{mode:'항공',arrival:4},
    {arrival:2},{mode:'버스',arrival:1},{mode:'KTX',arrival:2},{mode:'항공'},
    {returnTrip:{...bus.returnTrip,station:5}},{returnTrip:{...bus.returnTrip,station:4}},
    {returnTrip:{...bus.returnTrip,buffer:181}},{returnTrip:{...bus.returnTrip,departure:1440}}])
    assert.throws(()=>submit(invalid));
  assert.equal(room.revision,1);
  submit({...bus,place:2,returnTrip:{...bus.returnTrip,manualFrom:0,manualMinutes:60,endAt:1000}});
  assert.deepEqual(day(Rooms.view(room,'guest').me,1).transport,bus);
  assert.equal(Rooms.view(room,'host').members[1].place,0);
  submit(bus);
  assert.equal(room.revision,2);
});

test('초대와 재모집, 투표, 확정 뒤에도 다른 참여자에게는 표를 공개하지 않는다',()=>{
  const room=Rooms.create(settings,profile,'host',catalog);
  Rooms.act(room,'friend',{op:'join',member:{name:'나',place:1,windows:dates}},catalog);
  function checkView() {
    for(const id of ['friend','visitor']) assert.deepEqual(Rooms.view(room,id).members[0],{name:profile.name});
    const s=Rooms.view(room,'host');
    return Rooms.onDate(s.me,s.date);
  }
  const act=(op,data)=>Rooms.act(room,'host',{op,revision:room.revision,...data},catalog);
  const choice={place:1,at:850};
  const ballot=i=>act('ballot',{date:dates[i].date,choices:[choice]});
  assert.equal(checkView().mode,'KTX');
  ballot(2);
  assert.equal(checkView().returnTrip,undefined);
  act('collect');
  assert.equal(checkView().mode,'KTX');
  ballot(1);
  assert.equal(checkView().mode,'버스');
  act('confirm',{final:{...choice,stops:[]}});
  assert.deepEqual(checkView().returnTrip,bus.returnTrip);
});
