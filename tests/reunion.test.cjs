const test=require('node:test');
const assert=require('node:assert/strict');
const Rooms=require('../room.js');
const Access=require('../room-access.cjs');
const midnight=Date.parse('2027-02-03T00:00:00+09:00');
const catalog={kinds:['station','station']};

function fixture(){
  const room=Rooms.create({title:'모임',date:'2027-02-03'},{name:'민',place:0},'host',catalog);
  Rooms.act(room,'guest',{op:'join',member:{name:'진',place:1}},catalog);
  Rooms.act(room,'host',{op:'ballot',revision:room.revision,choices:[{place:0}]},catalog);
  Rooms.act(room,'guest',{op:'vote',round:room.round,place:0},catalog);
  return room;
}

test('한국 시각 자정 경계와 남은 시간',()=>{
  assert.equal(Rooms.koreaDay('2027-02-03',1,midnight-1).today,false);
  assert.deepEqual(Rooms.koreaDay('2027-02-03',1,midnight),{today:true,remaining:60000});
  assert.equal(Rooms.koreaDay('2027-02-03',1,midnight+86400000).today,false);
});

test('약속 당일에만 내 상태를 공유하고 참여자 외에는 숨긴다',()=>{
  const room=fixture();
  const change=(user,step,minutes,time=midnight)=>Rooms.act(room,user,{op:'journey',step,minutes},catalog,time);
  assert.throws(()=>change('host','arrived'));
  Rooms.act(room,'host',{op:'confirm',revision:room.revision,final:{place:0,at:600,stops:[]}},catalog);
  assert.throws(()=>change('stranger','arrived'));
  assert.throws(()=>change('host','moving',null,midnight-1));
  assert.throws(()=>change('host','unknown'));
  for(const bad of [0,181,1.5,'30']) assert.throws(()=>change('guest','late',bad));
  change('guest','late',7);
  const rev=room.revision;
  change('guest','late',7);
  assert.equal(room.revision,rev);
  const saved=JSON.parse(JSON.stringify({...room,people:[...room.people],votes:[...room.votes]}));
  saved.people=new Map(saved.people);
  saved.votes=new Map(saved.votes);
  Rooms.act(saved,'host',{op:'journey',step:'arrived',member:'guest'},catalog,midnight);
  const guest=Rooms.view(saved,'guest');
  assert.deepEqual(guest.members,[{name:'민',journey:{step:'arrived'}},{name:'진',journey:{step:'late',minutes:7}}]);
  assert.deepEqual(guest.counts,[1]);
  assert.deepEqual(Rooms.view(saved,'stranger').members,[{name:'민'},{name:'진'}]);
  assert.equal(Rooms.view(saved,'host').me.journey.step,'arrived');
  assert.equal(guest.me.journey.minutes,7);
});

test('방 별 접근 권한은 동의한 참여자에게만 만료 시각까지 부여한다',()=>{
  const now=Date.now();
  const user='b'.repeat(32),id='c'.repeat(32);
  const input={op:'join',id,user,remember:true};
  const result={state:{me:{name:'가'}},expires:now+125000};
  const origin='https://example.org';
  const cookie=Access.replyCookie(Access.accessFor(input,origin),id,result,now);
  assert.ok(cookie.startsWith('__Host-') && cookie.includes('Max-Age=125; HttpOnly; SameSite=Strict; Secure; Path=/'));
  assert.ok(!cookie.includes('Domain'));
  const next={...input,user:'d'.repeat(32),op:'view',remember:false};
  assert.ok(Access.accessFor(next,origin,cookie).restored);
  assert.ok(!Access.accessFor({...next,id:'a'.repeat(32)},origin,cookie).restored);
  assert.ok(!Access.accessFor({...next,op:'create'},origin,cookie).restored);
  assert.equal(Access.replyCookie(Access.accessFor(input,origin),id,{state:{me:null}},now),undefined);
  assert.equal(Access.replyCookie(Access.accessFor(next,origin),id,result,now),undefined);
  assert.equal(Access.replyCookie(Access.accessFor(input,'http://192.168.0.2'),id,result,now),undefined);
  assert.ok(Access.replyCookie(Access.accessFor(next,origin,cookie),id,{closed:true},now).includes('Max-Age=0;'));
});

test('다른 탭의 쿠키가 참여한 탭의 권한을 바꾸지 않는다',()=>{
  const user='a'.repeat(32),other='b'.repeat(32);
  const current={user:other,restored:true,secure:true,save:true};
  const selected=Access.selectSeat(current,user,new Map([[user,{}],[other,{}]]));
  assert.equal(selected.user,user);
  assert.equal(selected.restored,false);
  assert.equal(Access.replyCookie(selected,'c'.repeat(32),{forgotten:true},0),undefined);
  assert.equal(Access.selectSeat(current,user,new Map([[other,{}]])).user,other);
});
