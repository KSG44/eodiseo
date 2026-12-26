'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Reach=require('../reach.js');
const Rooms=require('../room.js');
const Crews=require('../crews.js');
const catalog={kinds:['station','station','station','food','park','cafe'],regions:['서울']};
const day='2027-01-02';
const settings={date:day,title:'산책'};
const host={name:'지수',place:0,travelLimit:45};
function meeting(){
  const room=Rooms.create(settings,host,'owner',catalog);
  Rooms.act(room,'b',{op:'join',member:{name:'민수',place:1}},catalog);
  Rooms.act(room,'owner',{op:'ballot',smart:true,revision:room.revision,choices:[{place:2},{place:1}]},catalog);
  return room;
}
test('이동 범위는 미지원 경로를 빼고 개인별 한도를 지키기 위한 최소 연장을 구한다',()=>{
  const sample=[[32,29],[80,23],[52,20],[null,3]].map((minutes,place)=>({place,minutes}));
  const {list,totals}=Reach.evaluate(sample,[45,20]);
  assert.deepEqual(totals,[0,2,1]);
  assert.deepEqual(list[0].extra,[7,0]);
  assert.equal(list[0].margin,7);
  assert.deepEqual(Reach.evaluate(sample,[52,20]).totals,[1,1,1]);
  const room=meeting();
  assert.equal(Rooms.view(room,'owner').me.travelLimit,45);
  assert.equal(Rooms.view(room,'b').members[0].travelLimit,undefined);
  assert.throws(()=>Rooms.member({...host,travelLimit:0},catalog));
});
test('스마트 투표는 어려운 후보를 뒤로 보내며 수정과 중복 제출, 이전 회차를 구별한다',()=>{
  const room=meeting();
  const vote=(u,ratings)=>Rooms.act(room,u,{op:'vote',ratings,round:room.round},catalog);
  for(const invalid of [[],['yes'],['ok','x'],[true,1]]) assert.throws(()=>vote('b',invalid));
  assert.throws(()=>vote('guest',['yes','yes']));
  vote('owner',['yes','ok']);vote('b',['no','ok']);
  const state=Rooms.view(room,'owner');
  assert.equal(state.winner,1);
  assert.equal(state.voters,2);
  assert.equal(state.summary[0].no,1);
  assert.deepEqual(state.mine,['yes','ok']);
  vote('b',['no','ok']);assert.equal(room.revision,state.revision);
  vote('b',['yes','ok']);assert.equal(Rooms.view(room,'owner').winner,0);
  Rooms.act(room,'owner',{op:'collect',revision:room.revision},catalog);
  assert.equal(room.smart,undefined);assert.equal(room.votes.size,0);
  assert.throws(()=>vote('b',['yes','ok']));
});
test('단골 모임은 중복과 미래 약속을 빼고 함께 이동한 기록만으로 배려할 사람을 고른다',()=>{
  const members=[{name:'가',minutes:20},{name:'나',minutes:40},{name:'다',minutes:null}];
  const plan={crew:{name:'친구들',members},event:{date:day,at:700,place:[2,'역']}};
  const plans=[plan,plan,{...plan,event:{...plan.event,date:'2028-02-02'}},{crew:{name:'불완전'}}];
  const [group]=Crews.summarize(plans,day);
  assert.equal(group.visits.get('역'),1);
  assert.equal(group.people.get('다').count,0);
  assert.equal(Crews.suggest(group,['가','나']).name,'나');
  assert.equal(Crews.suggest(group,['가','다']),undefined);
});

const Day=require('../day.js');
const BackupPlan=require('../backup.js');
const Settlement=require('../settlement.js');
const now=Date.parse(day+'T10:00:00+09:00');
test('당일 시각에 따른 진행, 방장 지정과 자동 복귀, 변경 권한 및 완료한 구간 보존',()=>{
  const steps=[{arrive:600,leave:635,stay:35},{arrive:650,leave:670,stay:20}];
  assert.deepEqual([590,600,635,650,670].map(at=>Day.stage(steps,at)),[-1,0,0,1,2]);
  assert.equal(Day.stage(steps,640,1),1);
  const final={place:0,at:600,stops:[4,3],timing:{stays:[35,20,30],rides:[15,10]}};
  const room=Rooms.create({...settings,kind:'today',final},host,'a',catalog,now);
  const advance={op:'advance',step:1};
  const act=(cmd,user='a',at=now)=>Rooms.act(room,user,{revision:room.revision,...cmd},catalog,at);
  assert.throws(()=>act(advance,'b'),{status:403});
  assert.throws(()=>act(advance,'a',now+86400000));
  act(advance);
  const revision=room.revision;
  act(advance);
  assert.equal(room.revision,revision);
  assert.equal(Rooms.view(room,'a').courseStep,1);
  const change={op:'replan',reason:'closed',final:{...final,stops:[4,5]}};
  assert.throws(()=>act(change,'b'),{status:403});
  assert.throws(()=>act({...change,revision:1}),{status:409});
  for(const bad of [{place:1},{at:660},{stops:[3,5]},{stops:[4,4]},{point:{label:'새 지점'}},{timing:{stays:[34,10,5],rides:[15,10]}}]){
    assert.throws(()=>act({...change,final:{...final,...bad}}));
  }
  assert.deepEqual(room.final,final);
  act(change);
  assert.equal(Rooms.view(room,'a').changeReason,'closed');
  assert.deepEqual(room.final.stops,[4,5]);
  act({...advance,step:3});
  assert.throws(()=>act(change));
  act({...advance,step:null});
  assert.equal(Rooms.view(room,'a').courseStep,undefined);
});

test('비·휴무·지연·귀가 플랜 B는 미리보기로만 계산하고 이전 구간의 시간과 수동 이동을 유지한다',()=>{
  const point=(id,name,kind)=>({id,name,kind,area:'서울 강남구',lon:127+.001*id,lat:37});
  const [station,park,food,cafe,other]=[point(0,'강남역','station'),point(1,'시민공원','park'),point(2,'우동집','food'),
    point(3,'호수커피','cafe'),point(4,'국수집','food')];
  const m={place:station,region:'서울',at:600,stops:[park,food],stays:new Map([[0,10],[1,20],[2,40]]),
    rides:new Map([['0/1',7],['1/2',10]])};
  const options={catalog:{park:[park],food:[food,other],cafe:[cafe]},route:()=>({minutes:10})};
  const preview=(reason,extra)=>BackupPlan.suggest(m,{...options,reason,...extra});
  const rain=preview('rain');
  assert.deepEqual(rain.plan.stops,[cafe,food]);
  assert.equal(rain.plan.stays.get(cafe.id),20);
  assert.equal(rain.plan.rides.size,0);
  assert.equal(preview('closed',{index:1}).plan.stops[1],other);
  const delay=preview('delay',{step:1});
  assert.equal(delay.after.finish-delay.before.finish,30);
  assert.equal(delay.after.rows[1].arrive,617);
  assert.equal(delay.plan.rides.get('0/1'),7);
  assert.match(preview('return').error,/돌아갈 표/);
  assert.equal(preview('return',{deadline:672}).after.finish,672);
  const ticket={station:0,departure:710,buffer:20,manualByStop:new Map([[2,18]])};
  const byTicket=BackupPlan.suggest({...m,people:[{returnTrip:ticket}]},{...options,reason:'return'});
  assert.equal(byTicket.before.slack,-15);
  assert.equal(byTicket.after.finish,672);
  assert.equal(byTicket.after.slack,0);
  const shortened=preview('return',{step:1,deadline:620});
  assert.deepEqual(shortened.plan.stops,[park]);
  assert.ok(shortened.after.finish<=620);
  assert.ok(preview('return',{step:1,deadline:605}).error);
  assert.deepEqual(m.stops,[park,food]);
  assert.equal(m.stays.get(1),20);
  assert.equal(m.rides.size,2);
});

test('정산의 분류·예산·완료 송금은 내역 수정 뒤에도 실제 잔액과 맞고 저장할 때 준비물 연결을 뺀다',()=>{
  const book=Settlement.create(['민','진']);
  book.budgets=[4500,6000];
  const item={label:'비빔밥',amount:10000,payer:0,people:[0,1],category:'식비',prepId:'private'};
  book.items.push(item);
  const first=Settlement.totals(book);
  assert.equal(first.sums.get('식비'),10000);
  assert.deepEqual(first.balances,[-500,1000]);
  book.sent.push(first.transfers[0]);
  assert.equal(Settlement.totals(book).remaining,0);
  item.amount=8000;
  assert.deepEqual(Settlement.totals(book).transfers,[{from:0,to:1,amount:1000}]);
  const clean=Settlement.snapshot({...book,members:['private'],room:'private'});
  assert.doesNotMatch(JSON.stringify(clean),/private|prepId|members|room/);
  assert.deepEqual(Settlement.totals(clean),Settlement.totals(book));
  for(const bad of [{names:['민','민']},{items:[{...item,people:[0,0]}]},{items:[{...item,payer:2}]},
    {budgets:[null,-1]},{sent:[{from:1,to:0,amount:NaN}]},{items:[{...item,category:'__proto__'}]}]){
    assert.equal(Settlement.snapshot({...book,...bad}),null);
  }
});
