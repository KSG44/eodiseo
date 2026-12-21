'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const Schedule=require('../schedule.js');
const Homebound=require('../homebound.js');

const trip={station:7,departure:20*60+30,buffer:20};
const group=[{ready:1040,until:1080,returnTrip:{...trip,wantedMinutes:120}},{ready:1055},{}];
const legs=(...minutes)=>minutes.map(m=>m===null?null:{minutes:m});
const a={place:{id:1},legs:legs(30,15,60)};
const b={place:{id:2},legs:legs(40,10,85)};
const c={place:{id:3},legs:legs(0,null,60)};
const lookup=()=>place=>({minutes:place===a.place?35:10});
const compare=(items,people=group,startAt)=>Homebound.rank(items,people,{},null,lookup,startAt);

test('먼저 도착하는 A보다 두 시간 함께 있을 수 있는 B를 추천한다',()=>{
  const results=compare([a,b]);
  assert.deepEqual(results.map(r=>r.place.id),[2,1]);
  const [longer,shorter]=results.map(r=>r.returns.window);
  assert.deepEqual([longer.start,longer.end,longer.minutes,longer.shortfall],[1080,1200,120,0]);
  assert.deepEqual([shorter.start,shorter.end,shorter.minutes,shorter.shortfall],[1070,1175,105,15]);
  assert.deepEqual([shorter.known,shorter.total,shorter.status],[1,3,'short']);
  assert.equal(longer.status,'ok');
});

test('늦어도 만날 시각은 합류 조건이며 시작은 실제 도착과 직접 정한 시각 중 늦은 쪽이다',()=>{
  const at=minute=>compare([a],group,()=>minute)[0].returns.window;
  assert.equal(at(1050).start,1070);
  assert.equal(at(1080).minutes,95);
  assert.equal(at(1081).status,'conflict');
  const early=[group[0],{returnTrip:{...trip,departure:1080}},{}];
  assert.equal(compare([a],early)[0].returns.window.status,'conflict');
});

test('귀가편 미입력, 미확인 경로, 일부 참여자의 귀가편, 가정한 시각을 구별한다',()=>{
  const all=[{},{},{}];
  const answer=Schedule.suggest(all,a.legs);
  assert.equal(Schedule.window(answer,null).status,'absent');
  assert.equal(Schedule.window(answer,null).minutes,null);
  const people=[{returnTrip:trip},{},{}];
  const [first,second,third]=compare([a,b,c],people);
  assert.deepEqual([first.place,second.place,third.place],[a.place,b.place,c.place]);
  assert.equal(first.returns.window.assumed,true);
  assert.equal(compare([a],people,()=>720)[0].returns.window.assumed,false);
  assert.equal(third.returns.window.status,'unknown');
  const partial=Homebound.summary([group[0],{returnTrip:{...trip,station:8}},{}],{},a.place,t=>t.station===8?()=>null:lookup());
  const unknown=Schedule.window(answer,partial);
  assert.equal(unknown.status,'unknown');
  assert.equal(unknown.minutes,null);
  assert.equal(unknown.shortfall,null);
  assert.equal(unknown.known,1);
});

test('시간 조건이 없거나 두 후보가 모두 목표를 충족하면 기존 순서를 지킨다',()=>{
  const options=[a,b];
  assert.equal(compare(options,[{},{},{}]),options);
  assert.equal(compare(options,[{returnTrip:trip},group[1],{}])[0].place,a.place);
  assert.equal(compare(options,[{...group[0],returnTrip:{...trip,wantedMinutes:60}},group[1],{}])[0].place,a.place);
  assert.deepEqual(compare([c,a,b]).map(o=>o.place.id),[2,1,3]);
});
