'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Rooms=require('../room.js');
const Prep=require('../prep.js');
const catalog={kinds:['station'],regions:[]};
const date='2027-02-07';
const now=Date.parse(date+'T09:00:00+09:00');
const final={place:0,at:780,stops:[]};
const host='host-seat',a='first-seat',b='second-seat';
function create(today=true) {
  const settings={title:'소풍',date,...(today?{kind:'today',final}:{})};
  const room=Rooms.create(settings,{name:'하늘',place:0},host,catalog,now);
  for(const [user,name] of [[a,'별'],[b,'달']]) Rooms.act(room,user,{op:'join',member:{name,place:0}},catalog,now);
  return room;
}
const item={title:'물',quantity:2,unit:'병'};
const act=(room,user,change,revision=room.revision)=>Rooms.act(room,user,{op:'prep',change,revision},catalog,now);
const list=room=>Rooms.view(room,host).prep.items;
function reject(room,user,change,status,revision=room.revision) {
  const before=structuredClone(room);
  assert.throws(()=>act(room,user,change,revision),{status});
  assert.deepEqual(room,before);
}

test('확정 후 참여자만 준비물을 보고, 배정이 바뀌거나 나가면 상태를 초기화한다',()=>{
  const room=create(false);
  assert.ok(!('prep' in room));
  assert.ok(!('prep' in Rooms.view(room,a)));
  reject(room,host,{type:'add',item},403);
  Rooms.act(room,host,{op:'ballot',choices:[{place:0}],revision:room.revision},catalog,now);
  Rooms.act(room,a,{op:'vote',round:room.round,place:0},catalog,now);
  Rooms.act(room,host,{op:'confirm',final,revision:room.revision},catalog,now);
  assert.deepEqual(Rooms.view(room,a).prep,{me:1,items:[]});
  assert.throws(()=>Rooms.act(room,a,{op:'leave'},catalog,now));
  act(room,host,{type:'add',item});
  act(room,host,{type:'assign',id:1,assignee:1});
  act(room,a,{type:'status',id:1,status:'ready'});
  act(room,host,{type:'edit',id:1,item:{...item,burden:3}});
  assert.equal(list(room)[0].status,'ready');
  act(room,host,{type:'edit',id:1,item:{...item,quantity:3}});
  assert.equal(list(room)[0].status,'todo');
  act(room,host,{type:'status',id:1,status:'ready'});
  act(room,host,{type:'assign',id:1,assignee:2});
  assert.equal(list(room)[0].status,'todo');
  act(room,b,{type:'status',id:1,status:'in_progress'});
  assert.throws(()=>Rooms.act(room,host,{op:'leave'},catalog,now));
  Rooms.act(room,a,{op:'leave'},catalog,now);
  assert.equal(list(room)[0].assignee,1);
  assert.equal(Rooms.view(room,b).prep.me,1);
  assert.deepEqual(Rooms.view(room,b).counts,[0]);
  Rooms.act(room,b,{op:'leave'},catalog,now);
  assert.equal(list(room)[0].assignee,null);
  assert.equal(list(room)[0].status,'todo');
  assert.deepEqual(room.final,final);
  assert.equal(room.phase,'done');
  act(room,host,{type:'delete',id:1});
  assert.deepEqual(list(room),[]);
});

test('동시 신청과 재전송은 한 번만 반영하고 다른 사람에게 권한이나 식별자를 주지 않는다',()=>{
  const room=create();
  const add={type:'add',item:{...item,id:42,status:'ready',assignee:b,extra:'hidden'}};
  const start=room.revision;
  act(room,host,add);
  reject(room,host,add,409,start);
  assert.deepEqual(list(room),[{...item,id:1,burden:1,grams:null,assignee:null,status:'todo'}]);
  const revision=room.revision;
  const claim={type:'claim',id:1,assignee:2};
  act(room,a,claim);
  assert.equal(list(room)[0].assignee,1);
  reject(room,b,claim,409,revision);
  reject(room,b,claim,409);
  assert.ok(!('prep' in Rooms.view(room,'visitor')));
  for(const user of [a,b,host,'visitor']) assert.doesNotMatch(JSON.stringify(Rooms.view(room,user)),/-seat|hidden/);
  reject(room,'visitor',claim,403);
  for(const type of ['release','status','add','assign','delete','edit','import','distribute']) {
    reject(room,b,{type,id:1,assignee:2,item,status:'ready'},403);
  }
  reject(room,host,{type:'assign',id:1,assignee:3},400);
  reject(room,host,{type:'assign',id:1,assignee:b},400);
  reject(room,a,{type:'status',id:1,status:'missing'},400);
  act(room,a,{type:'status',id:1,status:'ready'});
  act(room,a,{type:'release',id:1});
  assert.equal(list(room)[0].status,'todo');
  reject(room,host,{type:'status',id:1,status:'ready'},400);
  act(room,a,claim);
  Rooms.act(room,a,{op:'leave'},catalog,now);
  assert.equal(list(room)[0].assignee,null);
  assert.ok(!('prep' in Rooms.view(room,a)));
});

test('부담과 개수, 참가 순서로 미리 보고 최신 초안만 적용한다',()=>{
  const room=create();
  act(room,host,{type:'import',items:[3,3,2,1].map(burden=>({...item,burden}))});
  act(room,host,{type:'claim',id:1});
  const revision=room.revision,items=list(room);
  const change={type:'distribute',ids:[2,3,4],people:[2,1,0]};
  const preview=Prep.distribute(items,change.ids,change.people);
  assert.deepEqual(preview.map(i=>i.assignee),[0,1,2,2]);
  assert.deepEqual(items.map(i=>i.assignee),[0,null,null,null]);
  assert.deepEqual(Prep.distribute(items,[3,2],[2]).map(i=>i.assignee),[0,2,2,null]);
  for(const fields of [{ids:[1]},{ids:[4,4]},{ids:[5]},{people:[]},{people:[3]},{people:[1,1]}]) {
    reject(room,host,{...change,...fields},400);
  }
  act(room,a,{type:'claim',id:2});
  reject(room,host,change,409,revision);
  act(room,host,{...change,ids:[3,4]});
  assert.deepEqual(list(room),preview);
});

test('중복 표시는 원본을 유지하고 복원은 유효한 목록만 기본 상태로 추가한다',()=>{
  const room=create();
  const batch=[' ＵＳＢ  허브 ','usb 허브','멀티탭',' 멀티탭 '].map(title=>({...item,title,assignee:1,status:'ready',grams:90}));
  for(const fields of [{quantity:0},{quantity:1000},{quantity:NaN},{quantity:'2'},{title:'   '},
    {title:'가'.repeat(61)},{unit:'개'.repeat(13)},{burden:2.1},{grams:-1},{grams:1e6}]) {
    reject(room,host,{type:'import',items:[item,{...item,...fields}]},400);
  }
  act(room,host,{type:'import',items:batch});
  const items=list(room);
  assert.deepEqual([...Prep.duplicates(items)],[1,2,3,4]);
  assert.ok(items.every(i=>i.status==='todo' && i.assignee===null && i.grams===90));
  assert.deepEqual(items.map(Prep.clean),batch.map(Prep.clean));
  act(room,host,{type:'import',items:Array(46).fill(item)});
  reject(room,host,{type:'add',item},400);
  assert.equal(list(room).length,50);
});

test('같은 목록에서 8명이 각각 신청하고, 다른 물품과 이동 상태 변경은 서로 막지 않는다',()=>{
  const room=create();
  for(let i=3;i<8;i++) Rooms.act(room,'seat'+i,{op:'join',member:{name:'별'+i}},catalog,now);
  act(room,host,{type:'import',items:Array(8).fill(item)});
  const base=room.revision;
  Rooms.act(room,host,{op:'journey',step:'moving'},catalog,now);
  const users=[...room.people.keys()];
  users.forEach((user,i)=>act(room,user,{type:'claim',id:i+1},base));
  assert.deepEqual(list(room).map(x=>x.assignee),[0,1,2,3,4,5,6,7]);
  const ready={type:'status',id:2,status:'ready'};
  const start=room.revision;
  act(room,host,{type:'edit',id:1,item:{...item,title:'생수'}});
  act(room,a,ready,start);
  assert.equal(list(room)[1].status,'ready');
  reject(room,a,{...ready,status:'in_progress'},409,start);
  reject(room,host,{type:'add',item},409,start);
  for(const invalid of [-1,0,Infinity,NaN,'3',room.revision+1,room.revision-0.5]) reject(room,a,ready,409,invalid);
  const before=room.revision;
  Rooms.act(room,b,{op:'leave'},catalog,now);
  reject(room,a,ready,409,before);
  const unassigned=room.revision;
  Rooms.act(room,b,{op:'join',member:{name:'달'}},catalog,now);
  reject(room,b,{type:'claim',id:3},409,unassigned);
  assert.throws(()=>Rooms.act(room,b,{op:'prep',change:{type:'claim',id:3},revision:room.revision,seat:2},catalog,now),{status:409});
  assert.equal(list(room)[2].assignee,null);
});

test('인계 수락 전에는 담당자를 유지하고 요청자와 수신자 권한, 기한이 지난 응답을 구분한다',()=>{
  const room=create();
  act(room,host,{type:'add',item});
  const offer={type:'offer',id:1,to:2},accept={type:'accept',id:1},cancel={type:'cancel',id:1};
  reject(room,a,offer,403);
  act(room,a,{type:'claim',id:1});
  act(room,a,{type:'status',id:1,status:'ready'});
  reject(room,host,offer,403);
  for(const to of [1,3,-1,'2',b,null]) reject(room,a,{...offer,to},400);
  act(room,a,offer);
  assert.equal(list(room)[0].offer,2);
  assert.equal(list(room)[0].assignee,1);
  assert.equal(list(room)[0].status,'ready');
  for(const who of [host,a,b,'visitor']) assert.doesNotMatch(JSON.stringify(Rooms.view(room,who)),/-seat|rosterAt|changedAt/);
  reject(room,b,cancel,403);
  reject(room,host,accept,403);
  reject(room,a,accept,403);
  reject(room,a,offer,409);
  const first=room.revision;
  act(room,b,{type:'decline',id:1});
  assert.ok(!('offer' in list(room)[0]));
  act(room,a,offer);
  reject(room,b,accept,409,first);
  act(room,a,cancel);
  assert.equal(list(room)[0].status,'ready');
  act(room,a,offer);
  const latest=room.revision;
  act(room,host,{type:'add',item});
  act(room,b,accept,latest);
  assert.equal(list(room)[0].assignee,2);
  assert.equal(list(room)[0].status,'todo');
  assert.ok(!('offer' in list(room)[0]));
  reject(room,b,accept,409,latest);
  reject(room,a,{type:'status',id:1,status:'ready'},403);
  act(room,b,{...offer,to:0});
  assert.equal(list(room)[0].offer,0);
  act(room,host,accept);
  assert.equal(list(room)[0].assignee,0);
});

test('물품 변경·참여자 이탈 시 인계 요청을 정리하고 다른 인계의 수신 순번을 갱신한다',()=>{
  const room=create();
  act(room,host,{type:'import',items:[item,item]});
  act(room,a,{type:'claim',id:1});
  act(room,b,{type:'claim',id:2});
  const offer={type:'offer',id:1,to:2};
  act(room,a,offer);
  act(room,host,{type:'edit',id:1,item:{...item,quantity:3}});
  assert.equal(list(room)[0].offer,undefined);
  act(room,a,offer);
  act(room,a,{type:'status',id:1,status:'ready'});
  assert.equal(list(room)[0].offer,undefined);
  act(room,a,offer);
  act(room,b,{type:'offer',id:2,to:1});
  Rooms.act(room,a,{op:'leave'},catalog,now);
  assert.deepEqual(list(room).map(i=>[i.assignee,i.offer]),[[null,undefined],[1,undefined]]);
  act(room,host,{type:'claim',id:1});
  Rooms.act(room,a,{op:'join',member:{name:'별'}},catalog,now);
  act(room,host,offer);
  Rooms.act(room,b,{op:'leave'},catalog,now);
  assert.equal(list(room)[0].offer,1);
  act(room,a,{type:'accept',id:1});
  assert.equal(list(room)[0].assignee,1);
});

test('분할은 수량과 무게를 보존하고 새 ID의 미배정 물품을 만든다',()=>{
  const room=create();
  const original={...item,quantity:10,grams:991,title:'🌊'.repeat(60)};
  act(room,host,{type:'add',item:original});
  act(room,a,{type:'claim',id:1});
  act(room,a,{type:'offer',id:1,to:0});
  const split={type:'split',id:1,parts:3};
  reject(room,a,split,403);
  for(const parts of [0,1,9,2.5,'3']) reject(room,host,{...split,parts},400);
  assert.throws(()=>Prep.split(item,3));
  assert.throws(()=>Prep.split({...item,quantity:2.5},2));
  assert.deepEqual(Prep.split(item,2).map(x=>x.grams),[null,null]);
  const preview=Prep.split(original,3);
  assert.deepEqual(preview.map(x=>x.quantity),[4,3,3]);
  assert.equal(preview.reduce((g,x)=>g+x.grams,0),991);
  assert.ok(preview.every(x=>[...x.title].length===60 && x.assignee===null && x.status==='todo'));
  assert.match(preview[0].title,/ \(1\/3\)$/);
  const revision=room.revision;
  act(room,host,split);
  reject(room,host,split,409,revision);
  assert.deepEqual(list(room),preview.map((x,i)=>({...x,id:i+2})));
  act(room,host,{type:'import',items:Array(47).fill(item)});
  reject(room,host,{...split,id:2},400);
});

test('일괄 수정은 전부 검증하고 한 번에 반영하며 동일한 내용은 다시 저장하지 않는다',()=>{
  const room=create();
  act(room,host,{type:'import',items:[item,item]});
  act(room,a,{type:'claim',id:1});
  act(room,a,{type:'offer',id:1,to:2});
  const snapshot=structuredClone(room);
  act(room,a,{type:'status',id:1,status:'todo'});
  act(room,host,{type:'assign',id:1,assignee:1});
  act(room,host,{type:'edit',id:1,item});
  act(room,host,{type:'batch',edits:[{id:1,item},{id:2,item}]});
  assert.deepEqual(room,snapshot);
  const one={id:1,item:{...item,quantity:9}},two={id:2,item:{...item,grams:90}};
  const batch={type:'batch',edits:[one,two]};
  reject(room,a,batch,403);
  for(const edits of [[],[one,one],[one,{id:3,item}],[one,{id:2,item:{...item,quantity:0}}],[one,null]]) {
    reject(room,host,{type:'batch',edits},400);
  }
  act(room,host,batch);
  assert.equal(room.revision,snapshot.revision+1);
  assert.equal(list(room)[0].quantity,9);
  assert.equal(list(room)[0].offer,undefined);
  assert.equal(list(room)[1].grams,90);
  reject(room,host,batch,409,snapshot.revision);
});

test('무게 기준 배분은 기존 담당과 한도를 지키며 감당할 수 없는 항목은 미배정으로 남긴다',()=>{
  const room=create();
  act(room,host,{type:'import',items:[200,500,800,100,1000].map(grams=>({...item,grams}))});
  act(room,host,{type:'claim',id:1});
  const cmd={type:'distribute',ids:[2,3,4,5],people:[1,0],limits:[700,800,null]};
  const preview=Prep.distribute(list(room),cmd.ids,cmd.people,cmd.limits);
  assert.deepEqual(preview.map(i=>i.assignee),[0,0,1,null,null]);
  for(const limits of [[],null,'abc',[0,1],[0,1,2,3],[-1,null,null],[1.1,null,null],[0,1,1e6]]) {
    reject(room,host,{...cmd,limits},400);
  }
  act(room,host,cmd);
  assert.deepEqual(list(room),preview);
  const revision=room.revision;
  act(room,host,{...cmd,ids:[4,5]});
  assert.equal(room.revision,revision);
  const smart=Prep.distribute(list(room),[4,5],[0,1,2],[null,null,null]);
  assert.equal(smart[4].assignee,2);
  assert.equal(smart[3].assignee,1);
  const legacy=Prep.distribute(list(room),[4,5],[0,1,2]);
  assert.equal(legacy[3].assignee,2);
});
