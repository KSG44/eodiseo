'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parse,changeFor}=require('../prep-bulk.js');

test('채팅의 번호·체크 표시와 수량을 읽되 단위가 없는 품목은 한 개로 제안한다',()=>{
  const rows=parse('1. 돗자리 2개\r\n- [ ] 생수 2L 6병\n✅ 휴지x3\n• 우산, 종이컵10개, 랜턴 × 2\n2팩 물티슈\n쌀 1.5 kg');
  assert.deepEqual(rows.map(({title,quantity,unit})=>[title,quantity,unit]),[
    ['돗자리',2,'개'],['생수 2L',6,'병'],['휴지',3,'개'],['우산',1,'개'],
    ['종이컵',10,'개'],['랜턴',2,'개'],['물티슈',2,'팩'],['쌀',1.5,'kg']
  ]);
  assert.ok(rows.every(item=>item.burden===1 && item.grams===null));
  assert.deepEqual(parse('KF94\nIcebox 3\n물 2\n물 2').map(item=>item.title),['KF94','Icebox','물','물']);
});

test('빈 내용·과도한 수량과 긴 목록은 부분 추가하지 않는다',()=>{
  for(const raw of ['','- [ ]','물 1,000병','물 0병','컵 -1개','물\n'+'컵'.repeat(61),'컵\n'.repeat(51),' '.repeat(6001)])
    assert.throws(()=>parse(raw));
  assert.equal(parse('컵\n'.repeat(50)).length,50);
});

test('일괄 저장은 검증한 물품 정보와 수정 대상 번호만 포함한다',()=>{
  const rows=parse('물 2병\n간식 2팩');
  const old=rows.map((row,i)=>({...row,id:i+11,status:'ready',assignee:1,offer:2}));
  assert.deepEqual(changeFor(null,old),{type:'import',items:rows});
  assert.throws(()=>changeFor(old,rows),/바뀐 항목/);
  const changed={...rows[1],quantity:3,burden:3,grams:1550};
  assert.deepEqual(changeFor(old,[rows[0],changed]),{type:'batch',edits:[{id:12,item:changed}]});
  assert.throws(()=>changeFor(old,[changed,{...changed,title:''}]));
});
