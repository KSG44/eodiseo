'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Rooms=require('../room.js');
const catalog={kinds:['station','cafe','park'],regions:['서울'],coordinates:[-3000,55000]};
const timing={stays:[20,75,30],rides:[10,null]};
const plan={at:730,place:0,stops:[1,2]};
const parse=extra=>Rooms.finalPlan({...plan,...extra},catalog);

test('공개 일정은 순서대로 체류 시간과 공통 이동 시간만 내보낸다',()=>{
  assert.deepEqual(parse({}),plan);
  const final=parse({timing:{...timing,returnTrip:{departure:1230}},holiday:true,manualFrom:0,people:[{name:'나'}]});
  assert.deepEqual(final,{...plan,timing,holiday:true});
  assert.notEqual(final.timing.stays,timing.stays);
  const room=Rooms.create({title:'봄',date:'2027-01-05',kind:'today',final},{name:'가'},'me',catalog,Date.parse('2027-01-05T00:00:00Z'));
  assert.deepEqual(Rooms.view(room,'other').final,final);
});
test('경유지 수와 다른 일정이나 잘못된 구간 시간은 저장하지 않는다',()=>{
  for(const t of [null,{}, {...timing,rides:[10]}, {...timing,stays:[]}, {...timing,stays:[20,1.2,0]},
     {...timing,stays:[null,30,0]}, {...timing,rides:['3',1]}, {...timing,rides:[0,-1]}, {...timing,rides:[10,1440]}]) {
    assert.throws(()=>parse({timing:t}));
  }
});
test('직접 고른 지점은 이름과 반경 2km 이내 좌표만 공개한다',()=>{
  const label='개찰구 앞';
  assert.deepEqual(parse({point:{label,people:3}}).point,{label});
  const point={lat:37.550125,lon:126.97,label};
  assert.deepEqual(parse({point:{...point,lat:37.5501254,returnTrip:{}}}).point,point);
  for(const input of [null,{label:''},{label:'a'.repeat(41)},{label:'둘\n셋'},
    {label,lat:37.55},{label,lon:126.97},{...point,lat:'37.55'},{...point,lon:Infinity},
    {...point,lat:37.57},{...point,lon:127.01},{...point,lon:486.97}]) {
    assert.throws(()=>parse({point:input}));
  }
});
