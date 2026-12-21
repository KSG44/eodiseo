'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {compare}=require('../schedule.js');
function item(a,b) {
  return {legs:[{minutes:a},{minutes:b}],time:{worst:Math.max(a,b),total:a+b}};
}
test('대결은 최장을 줄이고 배려 대상을 선택하면 그 사람의 이동을 먼저 본다',()=>{
  const options=[item(5,65),item(40,38),item(40,32)];
  const report=compare([{},{}],options,options[0]);
  assert.equal(report.best,options[2]);
  assert.equal(report.gap,60);
  assert.deepEqual(report.deltas[0].diff,[35,-27]);
  assert.equal(compare([{},{}],options,options[1],0).best,options[0]);
});
test('경로 미지원, 합류 불가, 귀가 마감 충돌 후보는 추천에서 제외한다',()=>{
  const list=[{time:null,legs:[null,null]},item(3,90),{...item(2,5),returns:{window:{status:'conflict'}}}];
  const report=compare([{ready:660},{ready:660,until:720}],list,list[1],0);
  assert.equal(report.total,0);
  assert.equal(report.best,undefined);
  assert.equal(report.deltas[0].diff,null);
});

test('직접 정한 만남 시각까지 갈 수 있는 후보만 추천한다',()=>{
  const options=[item(30,10),item(10,40)];
  assert.equal(compare([{ready:730},{ready:660}],options,options[0],-1,750).best,options[1]);
});
