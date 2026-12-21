'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const Rooms=require('../room.js');

const catalog={
  regions:['서울','서울 강남구'],kinds:['station','food','site','site','dong','cafe','park','terminal'],
  areas:['서울 강남구','서울 중구','서울 중구','서울 강서구','서울 강남구','부산 동구','서울 중구','서울 중구'],
  airports:[3]
};
const settings={title:'토요일 약속',date:'2027-01-09',region:'서울'};
const host={name:'오늘',place:1,suggestion:6};
const peer={name:'내일',place:5,suggestion:0};
const join=(room,member)=>Rooms.act(room,'peer',{op:'join',member},catalog);

test('제안 장소는 본인과 방장에게만 보이고 중복 제출과 삭제를 구별한다',()=>{
  const room=Rooms.create(settings,host,'host',catalog);
  join(room,peer);
  assert.deepEqual(Rooms.view(room,'host').members.map(m=>m.suggestion),[6,0]);
  assert.equal(Rooms.view(room,'peer').me.suggestion,0);
  for(const user of ['peer','visitor']) {
    assert.deepEqual(Rooms.view(room,user).members,[{name:'오늘'},{name:'내일'}]);
  }
  assert.deepEqual(room.choices,[]);
  const revision=room.revision;
  join(room,peer);
  assert.equal(room.revision,revision);
  join(room,{name:peer.name,place:peer.place});
  assert.equal(Rooms.view(room,'host').members[1].suggestion,undefined);
  assert.equal(room.revision,revision+1);
});

test('모임 생성과 참여에 같은 지역과 장소 제한을 적용한다',()=>{
  const room=Rooms.create(settings,host,'host',catalog);
  for(const suggestion of [null,-1,8,2,4,5,1.5,'0',{},true]) {
    assert.throws(()=>Rooms.create(settings,{...host,suggestion},'host',catalog));
    assert.throws(()=>join(room,{...peer,suggestion}));
  }
  assert.equal(room.revision,1);
  const district={...settings,region:'서울 강남구'};
  assert.throws(()=>Rooms.create(district,host,'host',catalog));
  const local=Rooms.create(district,{...host,suggestion:0},'host',catalog);
  assert.throws(()=>join(local,{...peer,suggestion:1}));
  for(const suggestion of [0,1,3,6,7]) {
    join(room,{...peer,suggestion});
    assert.equal(Rooms.view(room,'peer').me.suggestion,suggestion);
  }
});
