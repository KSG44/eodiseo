'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const Course=require('../course.js');

const place=(id,name,kind,area='서울 중구')=>({id,name,kind,area,lat:37,lon:127+id*.001});
const station=place(0,'서울역','station');
const park=place(1,'공원','park');
const museum=place(2,'미술관','site');
const meal=place(3,'백반집','food');
const cafe=place(4,'테라스','cafe');
const mall=place(9,'쇼핑몰','mall');
const catalog={food:[place(1,'다른구','food','서울 동대문구'),meal],site:[museum],park:[park],cafe:[cafe],mall:[mall]};
const route=()=>({minutes:10,mode:'walk'});
const options={catalog,theme:'date',style:'any',minutes:180,route};
const meeting=()=>({ok:true,region:'서울 중구',place:station,stops:[park],at:800,people:[],
  stays:new Map([[1,20]]),rides:new Map([['0/1',5]])});
test('기존 체류와 이동을 포함해 모임 시간과 지역을 지키고 적용 전에는 원본을 유지한다',()=>{
  const m=meeting();
  const result=Course.suggest(m,options);
  assert.deepEqual(result.additions.map(x=>x.place.name),['백반집','테라스','미술관']);
  assert.equal(result.finish,980);
  assert.equal(result.additions.at(-1).stay,35);
  assert.equal(result.additions[0].arrive,835);
  assert.deepEqual(m,meeting());
  assert.match(Course.suggest(m,{...options,minutes:10}).error,/기존 일정/);
});
test('마지막 장소마다 귀가 마감을 확인하고 모르는 경로를 0분 처리하지 않는다',()=>{
  const m=meeting();
  m.people=[{returnTrip:{station:station.id,departure:930,buffer:10}}];
  const result=Course.suggest(m,{...options,returnRoute:()=>p=>p===meal?{minutes:45}:null});
  assert.deepEqual(result.additions.map(x=>x.place),[meal]);
  assert.equal(result.finish,875);
  assert.equal(result.slack,0);
  assert.match(Course.suggest(m,{...options,returnRoute:()=>()=>null}).error,/귀가 경로/);
  assert.match(Course.suggest(meeting(),{...options,route:()=>null}).error,/이동/);
});
test('실내와 가까운 코스를 구분하고 자정 및 6곳 상한을 지킨다',()=>{
  const m=meeting();
  const indoor=Course.suggest(m,{...options,theme:'tour',style:'indoor',minutes:600});
  assert.ok(indoor.additions.every(x=>x.place.kind!=='park'));
  assert.equal(indoor.additions[0].place,museum);
  const short=Course.suggest(m,{...options,theme:'shopping',style:'short'});
  assert.ok(short.additions.every(x=>x.place!==mall));
  m.at=1400;
  assert.ok(Course.suggest(m,options).error);
  m.at=800;
  m.stops.push(...[10,11,12,13].map(n=>place(n,'역'+n,'station')));
  assert.equal(Course.suggest(m,{...options,minutes:600}).additions.length,1);
});

test('장소 분류가 잘못된 출구, 병원, 주차장은 자동 코스에서 건너뛴다',()=>{
  const bad={...catalog,
    mall:[place(10,'부평모두몰 18번 출구','mall'),place(11,'부평모두몰 25번 출입구','mall')],
    cafe:[place(12,'서재석치과의원','cafe'),place(13,'동물병원','cafe'),cafe],
    food:[place(14,'주차장','food'),meal]};
  const result=Course.suggest(meeting(),{...options,theme:'shopping',catalog:bad});
  assert.deepEqual(result.additions.map(a=>a.place.name),['백반집','테라스']);
});
