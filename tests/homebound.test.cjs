'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Homebound=require('../homebound.js');
const Transit=require('../transit.js');

const home={name:'서울역',id:0,lon:127,lat:37};
const park={name:'서울숲',id:1,lon:127.07,lat:37};
const cafe={name:'카페',id:2,lon:127.04,lat:37};
const trip={station:0,departure:1230,buffer:20,manualFrom:1,manualMinutes:35,endAt:1170};
const when={value:'2027-01-04',holiday:false};
const noRoute=()=>()=>null;

test('각자의 탑승 여유와 마지막 장소에 한정한 직접 입력으로 출발 마감을 구한다',()=>{
  const people=[{returnTrip:trip},{},{returnTrip:{...trip,departure:1240,buffer:15,manualMinutes:30}}];
  const info=Homebound.summary(people,when,park,noRoute);
  assert.deepEqual(info.entries.map(e=>e.leave),[19*60+35,19*60+55]);
  assert.equal(info.latest,1175);
  assert.equal(info.short,false);
  assert.equal(info.entries[0].leg.mode,'manual');
  const next=Homebound.summary(people,when,cafe,noRoute);
  assert.equal(next.missing,true);
  assert.equal(next.latest,null);
  assert.equal(Homebound.summary([{}],when,park,noRoute),null);
  const midnight=Homebound.summary([{returnTrip:{...trip,departure:10,endAt:null}}],when,park,noRoute);
  assert.equal(midnight.short,true);
  assert.equal(midnight.latest,-45);
});

test('귀가 조건이 없으면 순서가 그대로이고 마감이 있으면 가능한 후보를 우선한다',()=>{
  const options=[{place:cafe},{place:park},{place:home,conflict:true}];
  const direct=()=>()=>({minutes:50,mode:'estimate'});
  assert.equal(Homebound.rank(options,[{}],when,null,noRoute),options);
  const people=[{returnTrip:trip}];
  const ranking=Homebound.rank(options,people,when,null,direct);
  assert.deepEqual(ranking.map(c=>c.place),[park,cafe,home]);
  assert.equal(ranking[1].returns.short,true);
  assert.equal(ranking[1].returns.latest,1160);
  const fixed=Homebound.rank(options,people,when,park,noRoute);
  assert.deepEqual(fixed.map(c=>c.place),[cafe,park,home]);
  assert.ok(fixed.every(c=>c.returns.latest===1175));
});

test('일방통행과 환승 대기를 반영해 도착 마감 전에 탈 수 있는 막차를 역산한다',()=>{
  const stops=[home,park,cafe];
  const lines=[['1호선',[1,2],1],['2호선',[2,0],1]];
  const seconds={'1,1,2':600,'2,2,0':600};
  const days={DAY:[
    [1,1,19*3600,2,19*3600+600,19*3600+635],
    [1,1,19*3600+120,2,19*3600+720,19*3600+755],
    [2,2,19*3600+900,0,19*3600+1500,19*3600+1535],
    [2,2,19*3600+960,0,19*3600+1560,19*3600+1595]
  ],SAT:[],END:[]};
  const graph=Transit.build(stops,lines,seconds,days);
  const at={minute:1165,day:'DAY',previous:'END'};
  const route=graph.arriveBy(home,at);
  assert.deepEqual(route(park),{mode:'schedule',minutes:25});
  assert.deepEqual(route(cafe),{mode:'schedule',minutes:10});
  assert.deepEqual(route(home),{mode:'same',minutes:0});
  assert.equal(graph.arriveBy(park,at)(home),null);
  assert.equal(graph.arriveBy(home,{...at,minute:1164})(park),null);
  assert.equal(graph.arriveBy(home,{...at,day:'SAT'})(park),null);
  assert.equal(Transit.build(stops,lines,{},days).arriveBy(home,at)(park).mode,'estimate');
});

test('자정 직후 전날 연장 운행을 반영하고 동일 열차 중간역을 환승으로 세지 않는다',()=>{
  const graph=Transit.build([home,park,cafe],[['1호선',[1,2,0],1]],
    {'1,1,2':180,'1,2,0':180},
    {DAY:[[1,1,86460,2,86640,86670,0,86850,86880]],SAT:[],END:[]});
  const route=graph.arriveBy(home,{minute:10,day:'SAT',previous:'DAY'});
  assert.deepEqual(route(park),{minutes:9,mode:'schedule'});
  assert.equal(graph.arriveBy(home,{minute:10,day:'SAT',previous:'END'})(park),null);
});
