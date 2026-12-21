'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {estimate}=require('../departure.js');

test('출발은 약속 시각에서 이동과 여유 시간을 빼며 출발 가능 시각을 확인한다',()=>{
  const data={at:840,buffer:10,leg:{minutes:43}};
  assert.deepEqual(estimate(data),{leave:787,short:0});
  assert.deepEqual(estimate({...data,ready:800}),{leave:787,short:13});
  assert.deepEqual(estimate({...data,ready:787}),{leave:787,short:0});
});
test('출발 미지원과 자정 경계, 이동이 필요 없는 경우를 구분한다',()=>{
  assert.equal(estimate({at:100,buffer:10,leg:null}),null);
  assert.deepEqual(estimate({at:10,buffer:10,leg:{minutes:0}}),{leave:0,short:0});
  assert.deepEqual(estimate({at:10,buffer:10,leg:{minutes:8}}),{leave:-8,short:8});
});
