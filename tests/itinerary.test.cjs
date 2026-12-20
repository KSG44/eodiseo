'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const trip=require('../itinerary.js');
const point=x=>({lat:37,lon:127+x/1000});
test('주변 장소는 직선거리와 반경, 이미 추가한 장소에 따라 달라진다',()=>{
  const [a,b,c,d,e]=[0,10,4,25,400].map(point);
  assert.deepEqual(trip.nearby([b,c,d,e],a,[],1.5).map(r=>r.place),[c,b]);
  assert.deepEqual(trip.nearby([b,c,d,e],b,[b,c],1.5).map(r=>r.place),[d]);
});
test('약속 장소를 고정하고 6개 방문지의 최단 순서를 찾는다',()=>{
  const origin=point(0);
  const stops=[4,1,2,6,3,5].map(point);
  const path=trip.shortest(origin,stops);
  assert.deepEqual(path,[1,2,3,4,5,6].map(point));
  assert.ok(trip.length(origin,path)<trip.length(origin,stops));
  assert.equal(stops[0].lon,127.004);
  assert.deepEqual(trip.shortest(origin,[]),[]);
  assert.throws(()=>trip.shortest(origin,[...stops,point(7)]));
});
