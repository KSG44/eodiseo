'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const Rooms=require('../room.js');
const {lanAddress}=require('../server.cjs');
const catalog={kinds:['station','station','station','cafe','terminal','food'],regions:['서울','서울 중구']};
const settings={title:'친구들과 서울 구경',date:'2027-01-01',region:'서울'};
const me={name:'아름',place:0,ready:620};
const guest={name:'보라',place:1,mode:'KTX',arrival:2,until:900};
const make=()=>Rooms.create(settings,me,'owner',catalog);
const choices=[{place:2,at:720},{place:3,at:780}];
const send=(r,user,op,data={})=>Rooms.act(r,user,{op,...data},catalog);

test('사설망 자동 선택은 허용된 주소 한 개만 사용한다',()=>{
  const entry=address=>({address,family:'IPv4',internal:false});
  const fixture={en:[entry('192.168.7.4')],lo:[entry('127.0.0.1')],extra:[entry('203.0.113.5')]};
  assert.equal(lanAddress(fixture),'192.168.7.4');
  assert.throws(()=>lanAddress({...fixture,more:[entry('10.0.0.1')]}));
  for(const ip of ['0.0.0.0','127.0.0.1','203.0.113.5','10.999.0.0','172.32.0.1']) {
    assert.throws(()=>lanAddress({nic:[entry(ip)]}));
  }
});

test('출발지와 도착지는 본인과 방장에게만 공개한다',()=>{
 const r=make();
 send(r,'b','join',{member:guest});
 const v=Rooms.view(r,'b');
 assert.deepEqual(v.members,[{name:me.name},{name:guest.name}]);
 assert.equal(v.me.place,1);
 assert.equal(Rooms.view(r,'owner').members[1].arrival,2);
 assert.ok(!JSON.stringify(Rooms.view(r,'visitor')).includes('KTX'));
 assert.throws(()=>send(r,'b','ballot',{revision:r.revision,choices}));
 assert.throws(()=>send(r,'visitor','join',{member:guest}));
});
test('투표 수정, 오래된 요청 거부, 재모집 후 확정 잠금',()=>{
 const r=make();
 const stale=r.revision;
 send(r,'b','join',{member:guest});
 assert.throws(()=>send(r,'owner','ballot',{revision:stale,choices}));
 const ballot=()=>send(r,'owner','ballot',{revision:r.revision,choices});
 ballot();
 const round=r.round;
 send(r,'b','vote',{round,place:2});
 send(r,'b','vote',{round,place:3});
 assert.deepEqual(Rooms.view(r,'owner').counts,[0,1]);
 assert.throws(()=>send(r,'c','vote',{round,place:2}));
 send(r,'b','join',{member:{...guest,ready:680}});
 assert.equal(r.phase,'collect');
 ballot();
 assert.throws(()=>send(r,'b','vote',{round,place:3}));
 assert.deepEqual(Rooms.view(r,'owner').counts,[0,0]);
 const final={place:3,at:800,stops:[5]};
 assert.throws(()=>send(r,'b','confirm',{revision:r.revision,final}));
 assert.throws(()=>send(r,'owner','confirm',{revision:r.revision,final:{...final,at:920}}));
 send(r,'owner','confirm',{revision:r.revision,final});
 assert.deepEqual(Rooms.view(r,'b').final,final);
 assert.throws(()=>send(r,'owner','collect',{revision:r.revision}));
 assert.throws(()=>send(r,'b','vote',{round:r.round,place:2}));
});
test('잘못된 장소, 시각, 날짜와 정원 초과는 거절한다',()=>{
 assert.throws(()=>Rooms.create({...settings,date:'2027-02-31'},me,'x',catalog));
 const r=make();
 for(const patch of [{name:''},{name:'a\nnew'},{place:-2},{place:10},{mode:'KTX',arrival:5},{ready:1440},{ready:721,until:720}])
   assert.throws(()=>send(r,'b','join',{member:{...guest,...patch}}));
 for(let i=1;i<=7;i++)send(r,'p'+i,'join',{member:{...guest,name:'친구'+i}});
 assert.throws(()=>send(r,'z','join',{member:guest}));
 assert.equal(Rooms.view(r,'owner').members.length,8);
});

test('귀가편은 방장과 본인만 확인하고 기기에서 조정한 시간은 모임에 저장하지 않는다',()=>{
  const r=make();
  const trip={station:4,departure:1230,buffer:20};
  send(r,'b','join',{member:{...guest,returnTrip:{...trip,manualMinutes:35,manualFrom:1,endAt:1234}}});
  send(r,'c','join',{member:{name:'찬',place:0}});
  assert.deepEqual(Rooms.view(r,'owner').members[1].returnTrip,trip);
  assert.deepEqual(Rooms.view(r,'b').me.returnTrip,trip);
  for(const user of ['c','visitor']) assert.ok(!JSON.stringify(Rooms.view(r,user)).includes('returnTrip'));
  const revision=r.revision;
  send(r,'b','join',{member:{...guest,returnTrip:trip}});
  assert.equal(r.revision,revision);
  for(const patch of [{station:3},{station:-1},{departure:1440},{departure:-1},{departure:680.5},
    {buffer:-1},{buffer:181},{buffer:0.5},{buffer:'10'}]) {
    assert.throws(()=>send(r,'b','join',{member:{...guest,returnTrip:{...trip,...patch}}}));
  }
  assert.deepEqual(Rooms.view(r,'b').me.returnTrip,trip);
  send(r,'b','join',{member:guest});
  assert.equal(Rooms.view(r,'b').me.returnTrip,undefined);
});
