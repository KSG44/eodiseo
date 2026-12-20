'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Purpose=require('../purpose.js');
const Transit=require('../transit.js');
const Schedule=require('../schedule.js');

const place=(name,x)=>({name,lat:37.5,lon:127+x,area:'서울 중구'});
const a=place('가역',0), b=place('나역',.02), far=place('다역',.07);
const candidate=(place,max)=>({place,distances:[max,max],max,average:max});
const rank=Purpose.build({
  station:[a,b,far], terminal:[],airport:[],
  park:[b], food:[place('골목호프',.02)], mall:[b], site:[place('동네도서관',.02)],
  cafe:[place('커피집',.02)]
},{hubs:{서울:['나역']},firstStops:()=>[b]});

test('8개 목적별 근거가 있으면 이동 부담이 비슷한 후보 사이 순위가 달라진다',()=>{
  const options=[candidate(a,3),candidate(b,3.2)];
  assert.equal(Object.keys(Purpose.labels).length,8);
  for(const type of Object.keys(Purpose.labels)){
    const [best]=rank(options,type,'balanced',new Set());
    assert.equal(best.place,b,type);
    assert.ok(best.purposeNote);
  }
  assert.equal(rank(options,'','balanced',new Set())[0].place,a);
  assert.ok(!options[0].purposeNote);
});

test('지도 정보가 부족하거나 너무 멀면 원래 순서를 유지한다',()=>{
  const options=[candidate(a,3),candidate(far,3.2)];
  assert.deepEqual(rank(options,'cafe','balanced',new Set()),options);
  assert.equal(rank([candidate(a,3),candidate(b,5)],'walk','balanced',new Set())[0].place,a);
});

test('평균 시간과 최장 시간의 장단점을 같은 단위로 비교한다',()=>{
  const left={...candidate(a,2),time:{total:64,worst:41}};
  const right={...candidate(b,3),time:{total:56,worst:53}};
  assert.match(Purpose.compare(left,[left,right]),/나역 대비 평균은 4분 늘고 최장 시간은 12분 줄어요/);
  assert.equal(Purpose.compare(left,[left,candidate(b,3)]),'');
  assert.match(Purpose.metrics(candidate(a,2)).label,/직선 평균/);
});

test('시간 순위는 총 이동 시간이 더 짧아도 약속 시간을 넘기는 곳은 후순위다',()=>{
  const rows=[{ready:600},{until:620}];
  const result=Transit.rank([a,b],[a,b],[p=>({minutes:p===b?21:15}),p=>({minutes:p===b?0:10})],
    null,'fast',3,legs=>Schedule.suggest(rows,legs).valid);
  assert.equal(result[0].place,a);
  assert.equal(result[1].conflict,true);
  assert.equal(rank(result,'food','fast',new Set())[0].place,a);
});
