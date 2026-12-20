'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {suggest}=require('../schedule');
const minutes=(...list)=>list.map(n=>n==null ? null : {minutes:n});

test('출발 가능 시각과 표에 적힌 도착 시각에서 합류 시간을 계산한다',()=>{
  const input=[{ready:770,arrival:{}},{ready:770},{until:800}];
  const trip=minutes(0,3,50);
  const result=suggest(input,trip);
  assert.deepEqual(result.arrivals,[770,773,null]);
  assert.equal(result.suggested,775);
  assert.equal(result.valid,true);
  assert.deepEqual(suggest(input,trip,772).late,[1]);
  assert.deepEqual(suggest(input,trip,801).late,[2]);
  input[2].until=774;
  assert.equal(suggest(input,trip).suggested,773);
  input[2].until=772;
  assert.equal(suggest(input,trip).suggested,null);
});

test('경로 미지원은 보고하고 시각이 지정됐을 때 자동 확정을 막는다',()=>{
  const trip=minutes(null,2);
  const result=suggest([{},{}],trip);
  assert.equal(result.suggested,720);
  assert.deepEqual(result.missing,[0]);
  assert.deepEqual(result.blocked,[]);
  assert.equal(suggest([{ready:0},{}],trip,850).valid,false);
  assert.equal(suggest([{until:600},{}],trip).suggested,600);
  assert.equal(suggest([{ready:0},{}],minutes(0,2)).at,5);
});

test('자정을 넘긴 도착은 당일 약속으로 확정할 수 없다',()=>{
  const result=suggest([{ready:1432},{}],minutes(10,2));
  assert.equal(result.earliest,1442);
  assert.equal(result.valid,false);
  assert.equal(suggest([{},{}],minutes(2,3),1440).valid,false);
});
