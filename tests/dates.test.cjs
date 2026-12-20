'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const Rooms=require('../room.js');
const Dates=require('../dates.js');

const catalog={kinds:['station','station'],regions:['서울']};
const dates=[{date:'2027-01-05'},{date:'2027-01-06',holiday:true},{date:'2027-01-07'}];
const settings={title:'친구들과 서울 여행',date:dates[0].date,region:'서울',dates};
const member={name:'가',place:0,windows:dates.map(({date},i)=>({date,ready:600+i*10,until:800+i*10}))};
const create=()=>Rooms.create(settings,member,'host',catalog);
const act=(r,op,data={})=>Rooms.act(r,'host',{op,revision:r.revision,...data},catalog);
const join=(r,windows)=>Rooms.act(r,'other',{op:'join',member:{name:'나',place:1,windows}},catalog);
const ballot={date:dates[1].date,choices:[{place:0,at:780}]};

test('날짜 후보와 가능 시간은 중복이나 잘못된 입력을 허용하지 않는다',()=>{
  for(const invalid of [[dates[0]],[dates[0],dates[0]], [...dates,{date:'2027-01-08'}],
    [dates[0],{date:'2027-02-31'}],dates.slice(1)])
    assert.throws(()=>Rooms.create({...settings,dates:invalid},member,'host',catalog));
  const room=create();
  for(const invalid of [undefined,[null],[{date:'2027-01-08'}],[dates[0],dates[0]],
      [{...dates[0],ready:601,until:600}],[{...dates[0],ready:1440}],[{...dates[0],until:0.5}]])
    assert.throws(()=>join(room,invalid));
  assert.equal(room.revision,1);
  assert.equal(room.people.size,1);
});

test('날짜별 시간은 본인·방장만 보고 불참일에는 투표를 시작할 수 없다',()=>{
  const room=create();
  join(room,[]);
  assert.throws(()=>act(room,'ballot',ballot));
  assert.deepEqual(Rooms.view(room,'other').me.windows,[]);
  join(room,[member.windows[1]]);
  assert.equal(Rooms.view(room,'host').members[1].windows[0].ready,610);
  assert.deepEqual(Rooms.view(room,'other').members,[{name:'가'},{name:'나'}]);
  assert.ok(!JSON.stringify(Rooms.view(room,'visitor')).includes('windows'));
  for(const date of [undefined,'2027-01-23',dates[0].date]) assert.throws(()=>act(room,'ballot',{...ballot,date}));
  for(const at of [null,601,811]) assert.throws(()=>act(room,'ballot',{...ballot,choices:[{place:0,at}]}));
  assert.equal(room.phase,'collect');
});

test('선택한 날짜와 공휴일이 투표 및 확정에 유지되고 재모집 시 초기화된다',()=>{
  const room=create();
  join(room,[member.windows[1]]);
  act(room,'ballot',ballot);
  assert.equal(Rooms.view(room,'other').date,dates[1].date);
  assert.equal(Rooms.view(room,'other').holiday,true);
  const round=room.round;
  act(room,'collect');
  assert.equal(room.settings.date,settings.date);
  assert.equal(room.settings.holiday,false);
  act(room,'ballot',ballot);
  assert.throws(()=>act(room,'vote',{round,place:0}));
  const final={place:0,at:810,stops:[]};
  assert.throws(()=>act(room,'confirm',{date:dates[0].date,final}));
  assert.throws(()=>act(room,'confirm',{final:{...final,at:811}}));
  act(room,'confirm',{final});
  assert.equal(room.settings.date,dates[1].date);
  assert.equal(room.phase,'done');
  assert.deepEqual(Rooms.view(room,'other').members,[{name:'가'},{name:'나'}]);
});

test('도착 가능한 시각을 기준으로 전원·일부·불가·미확인 경로를 구별한다',()=>{
  const people=[{ready:620,until:700},{ready:630,until:710},{ready:650,until:690}];
  const check=times=>Dates.overlap(people,times.map(m=>m==null?null:{minutes:m}));
  const all=check([70,60,40]), some=check([90,40,10]), none=check([110,100,90]), unsupported=check([10,40,null]);
  assert.deepEqual([all.at,all.count,all.gap],[690,3,0]);
  assert.deepEqual([some.at,some.count,some.gap],[670,2,20]);
  assert.deepEqual([none.at,none.count,none.gap],[null,0,50]);
  assert.deepEqual([unsupported.count,unsupported.missing],[2,1]);
  assert.deepEqual([none,some,all].sort(Dates.compare),[all,some,none]);
  const flexible=Dates.overlap([{},{}],[{minutes:5},null]);
  assert.deepEqual([flexible.at,flexible.count,flexible.missing],[720,1,1]);
  const morning=Dates.overlap([{until:640},{}],[{minutes:12},null]);
  assert.equal(morning.at,640);
  const rollover=Dates.overlap([{ready:1430}],[{minutes:15}]);
  assert.equal(rollover.count,0);
  assert.equal(rollover.gap,6);
});
