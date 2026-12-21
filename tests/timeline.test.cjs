'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Timeline=require('../timeline.js');
const place={name:'서울역',id:0}, palace={name:'경복궁',id:1}, food={name:'식당',id:2};
const event=()=>({place,stops:[food,palace],when:{value:'2027-01-04',holiday:false},at:995,
  stays:new Map([[2,60],[1,90]]),rides:new Map([['0/2',20]])});
const route=()=>({minutes:25,mode:'walk'});
const cutoff={latest:1175,missing:false};

test('귀가 이동을 한 번만 반영하고 부족한 15분을 마지막 체류에서 줄인다',()=>{
  const model=event();
  const calls=[];
  const result=Timeline.calculate(model,0,(from,to,ready,when)=>{
    calls.push([from.name,to.name,ready,when.value]);
    return route();
  },cutoff);
  assert.deepEqual(calls,[['식당','경복궁',1075,'2027-01-04']]);
  assert.deepEqual(result.rows.map(r=>[r.arrive,r.leave]),[[995,995],[1015,1075],[1100,1190]]);
  assert.deepEqual([result.stay,result.travel,result.available,result.slack],[150,45,135,-15]);
  const cuts=Timeline.reductions(result);
  assert.deepEqual(cuts,[{place:palace,minutes:15,index:2}]);
  model.stays.set(1,75);
  assert.equal(Timeline.calculate(model,0,route,cutoff).slack,0);
  const late=Timeline.calculate(model,15,route,cutoff);
  assert.equal(late.slack,-15);
  assert.equal(model.at,995);
  assert.equal(model.stays.get(1),75);
});

test('장소별 체류는 순서가 바뀌어도 유지하고 이동 시간은 방향과 구간이 일치할 때만 쓴다',()=>{
  const model=event();
  model.rides.set('2/1',5);
  model.stops.reverse();
  const result=Timeline.calculate(model,0,route,null);
  assert.deepEqual(result.rows.map(r=>r.stay),[0,90,60]);
  assert.deepEqual(result.rows.slice(1).map(r=>r.leg.mode),['walk','walk']);
  assert.equal(result.travel,50);
  assert.equal(result.available,null);
  assert.equal(result.slack,null);
  model.stops.pop();
  assert.equal(Timeline.calculate(model,0,route,null).finish,1110);
});

test('미지원 이동 구간은 이후 시각을 미정으로 남기고 귀가 미확인은 여유를 확정하지 않는다',()=>{
  const model=event();
  model.rides.clear();
  const missing=Timeline.calculate(model,0,()=>null,cutoff);
  assert.equal(missing.missing,true);
  assert.deepEqual(missing.rows.map(r=>r.arrive),[995,null,null]);
  assert.deepEqual([missing.travel,missing.finish,missing.available,missing.slack],[null,null,null,null]);
  model.rides.set('0/2',0);
  const partial=Timeline.calculate(model,0,route,{...cutoff,missing:true});
  assert.equal(partial.finish,1170);
  assert.equal(partial.slack,null);
  assert.deepEqual(Timeline.reductions(partial),[]);
});

test('이동 시간만으로 마감을 넘기면 체류 시간 조정으로 해결된다고 안내하지 않는다',()=>{
  const model=event();
  const limited=Timeline.calculate(model,0,route,{latest:1020});
  assert.equal(limited.available,0);
  assert.deepEqual(Timeline.reductions(limited),[]);
  model.stops=[];
  model.stays.set(0,20);
  const single=Timeline.calculate(model,0,route,{latest:1010});
  assert.equal(single.slack,-5);
  assert.deepEqual(Timeline.reductions(single),[{place,minutes:5,index:0}]);
});
test('핀 변경은 첫 구간의 이동 시간만 다시 계산한다',()=>{
  const model=event();
  model.point={label:'안내소',lat:37.551,lon:126.97};
  model.rides.set('2/1',8);
  const result=Timeline.calculate(model,0,(from,to)=>{
    assert.deepEqual([from.lat,from.lon,to.name],[37.551,126.97,'식당']);
    return route();
  },cutoff);
  assert.deepEqual([result.stay,result.travel],[150,33]);
});
test('미확인 합류 경로가 있으면 함께 머물 수 있는 시간과 마감 여유를 단정하지 않는다',()=>{
  const result=Timeline.calculate({...event(),answer:{missing:[2]}},0,route,cutoff);
  assert.equal(result.missing,true);
  assert.equal(result.available,null);
  assert.equal(result.slack,null);
});

test('중간 합류에서 체류 중 도착과 추가 대기를 구분하고 원래 일정을 보존한다',()=>{
  const m=event();
  const later=Timeline.calculate(m,40,route,cutoff);
  const next=Timeline.regroup(m,40,later,route,cutoff);
  assert.deepEqual(next,{place:food,meet:1055,hold:0,minutes:20,finish:1190,slack:-15,saved:40});
  const wait=Timeline.calculate(m,90,route,null);
  const split=Timeline.regroup(m,90,wait,(from,to)=>from===place?null:route(),null);
  assert.equal(split.hold,30);
  assert.equal(split.saved,60);
  m.stops.pop();
  assert.equal(Timeline.regroup(m,60,Timeline.calculate(m,60,route,null),route,null),null);
  assert.equal(m.stays.get(2),60);
  m.rides.clear();
  assert.equal(Timeline.regroup(m,90,wait,()=>null,null),null);
});
