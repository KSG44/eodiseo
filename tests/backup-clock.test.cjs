'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const BackupPlan=require('../backup.js');

const station={id:0,name:'서울역'}, park={id:1,name:'공원'}, cafe={id:2,name:'카페'};
const plan={place:station,at:600,stops:[park],stays:new Map([[0,60]]),rides:new Map([['0/1',30]])};
const preview=(m,args)=>BackupPlan.suggest(m,{catalog:{},reason:'return',deadline:660,...args});

test('10시 50분에 11시까지 마치려면 30분 거리의 다음 장소를 생략한다',()=>{
  const {after,plan:changed}=preview(plan,{now:650});
  assert.equal(after.rows[0].leave>=650,true,'이미 지난 10시 30분에 출발할 수 없어요.');
  assert.deepEqual(changed.stops,[]);
  assert.equal(after.finish,660);
  assert.ok(preview(plan,{now:650,deadline:649}).error);
  assert.equal(preview(plan,{}).after.rows[0].leave,630);
  assert.equal(preview(plan,{now:630}).after.rows[0].leave,630);
});

test('이미 지난 구간과 현재 장소에서 보낸 시간은 귀가편에 맞추더라도 유지한다',()=>{
  const trip={departure:755,buffer:20,manualByStop:new Map([[1,15],[2,15]])};
  const m={...plan,stops:[park,cafe],stays:new Map([[0,60],[1,40]]),
    rides:new Map([['0/1',30],['1/2',20]]),people:[{returnTrip:trip}]};
  const r=preview(m,{step:1,now:710,deadline:null});
  assert.equal(r.after.rows[0].leave,660);
  assert.equal(r.after.rows[1].arrive,690);
  assert.equal(r.after.rows[1].leave,720);
  assert.deepEqual(r.plan.stops,[park]);
  assert.equal(r.after.slack,0);
  assert.equal(m.stays.get(1),40);
});

test('예정보다 오래 머물러도 현재 시각부터 지연과 이후 이동 시간을 계산한다',()=>{
  const wait=preview(plan,{reason:'delay',now:670,delay:10});
  assert.equal(wait.after.rows[0].leave,680);
  assert.equal(wait.after.finish,710);
  assert.equal(preview(plan,{now:670,deadline:680}).after.rows[0].leave,670);
});
