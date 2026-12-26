const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {gunzipSync} = require('node:zlib');
const read = name => fs.readFileSync(path.join(__dirname,'../data', name),'utf8');
const unpack = value => JSON.parse(gunzipSync(Buffer.from(value,'base64')));
const catalog = unpack(read('places.js').split('"')[1]);
const times = read('timetable.js').trim().split('\n');
const typical = JSON.parse(times[0].slice('const typicalSeconds = '.length,-1));
const days = unpack(times[1].split('"')[1]);
const stops = catalog.groups.station.map(([name,x,y,a])=>({name,lon:127+x/1e5,lat:37+y/1e5,area:catalog.areas[a]}));
const at = name => stops.find(p=>p.name === name);
const transit = require('../transit.js').build(stops, catalog.lines, typical, days);

test('지하철 시각표는 유효한 역과 시간 순서로 연결된다',()=>{
  for(const day of ['DAY','SAT','END']){
    assert.ok(days[day].length>3000);
    for(const run of days[day]){
      assert.ok(run.length>=6 && run.length%3===0);
      for(let i=3;i<run.length;i+=3){
        assert.ok(stops[run[i]] && run[i+1]>run[i-1] && run[i+2]>=run[i+1]);
      }
    }
  }
});

test('평일 시청에서 서울역까지 실제 K101 시각에 맞춰 이동한다',()=>{
  const a = transit.from(at('시청역'), {day:'DAY',minute:770})(at('서울역'));
  assert.equal(a.mode, 'schedule');
  assert.equal(a.board, 771);
  assert.equal(a.minutes, 3);
  assert.equal(a.transfers,0);
  assert.equal(transit.from(at('시청역'))(at('시청역')).minutes,0);
});

test('공항철도 2구간과 정차 시간, 비수도권 추정치, 미지원 경로를 구분한다',()=>{
  const hongdae = transit.from(at('홍대입구역'))(at('서울역'));
  assert.equal(hongdae.minutes, 8);
  assert.equal(hongdae.mode, 'typical');
  assert.equal(transit.from(at('부산역'))(at('서면역')).mode, 'estimate');
  assert.equal(transit.from(at('부산역'))(at('서울역')), null);
});


test('서울 2호선 지선은 실제 대기 시간을 포함한다',()=>{
  const route=transit.from(at('까치산역'),{minute:770,day:'DAY'})(at('신도림역'));
  assert.equal(route.mode,'schedule');
  assert.equal(route.board,775);
  assert.equal(route.minutes,16);
  const branch=transit.from(at('성수역'),{minute:770,day:'DAY'})(at('신설동역'));
  assert.equal(branch.minutes,12);
});

test('자정 이후 전날 운행 열차와 오늘 열차를 한 번씩 반영한다',()=>{
  const {dayFor}=require('../transit.js');
  assert.equal(dayFor('2027-01-04',-1),'END');
  assert.equal(dayFor('2027-01-03',-1),'SAT');
  const route=transit.from(at('시청역'),{minute:2,day:'DAY',previous:'DAY'})(at('동대문역사문화공원역'));
  assert.equal(route.minutes,10);
  assert.equal(route.board,5.5);
  assert.equal(route.mode,'schedule');
});

test('환승 적은순은 지원되는 직통 도보가 있으면 환승 경로보다 우선한다',()=>{
  const direct=transit.from(at('한성대입구역'),{fewest:true})(at('보문역'));
  assert.equal(direct.mode,'walk');
  assert.equal(direct.transfers,0);
});

test('하차 직후 다시 전철을 타는 준비 시간까지 포함해 더 빠른 도보를 고른다',()=>{
  const leg=transit.arriveBy(at('충정로역'),{minute:727,day:'DAY',previous:'DAY',arrival:true})(at('서울역'));
  assert.deepEqual(leg,{minutes:16,mode:'walk'});
});

test('노선 재사용 전후에 날짜, 환승, 하차와 출발 시각, 귀가 방향을 섞지 않는다',()=>{
  const from=at('시청역'),to=at('서울역');
  const cases=[{day:'DAY',minute:770},{day:'SAT',minute:770},{day:'DAY',minute:779},
    {day:'DAY',minute:770,arrival:true},{day:'DAY',minute:770,fewest:true}];
  const expected=cases.map(c=>require('../transit.js').build(stops,catalog.lines,typical,days).from(from,c)(to));
  for(const i of [0,2,1,3,4,2,0]){
    transit.arriveBy(from,{day:'DAY',minute:840,previous:'DAY'})(to);
    assert.deepEqual(transit.from(from,cases[i])(to),expected[i]);
  }
});
