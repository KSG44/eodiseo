'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {DatabaseSync}=require('node:sqlite');
const Access=require('../room-access.cjs');
const Rooms=require('../room.js');

function fixture(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  let reads=0,now=Date.parse('2027-01-02T10:00:00+09:00');
  const sql={exec(query,...args){
    if(query.startsWith('SELECT data')) reads++;
    const rows=db.prepare(query).all(...args);
    return {one:()=>rows[0],toArray:()=>rows};
  }};
  const code=fs.readFileSync(require.resolve('../worker.mjs'),'utf8')
    .replace(/^import .*;$/gm,'').replace('export default','const api=')
    .replace('export class RoomStore','class RoomStore');
  const Store=vm.runInNewContext(code+'\nRoomStore',{
    Rooms,Access,Response,crypto,catalog:{kinds:['station'],regions:['서울']},
    Date:class extends Date{static now(){return now;}},
    DurableObject:class{constructor(ctx){this.ctx=ctx;}}
  });
  const start=()=>new Store({storage:{sql,setAlarm(){}}});
  let store=start();
  return {
    reads:()=>reads,restart(){store=start();},expire(){now+=86400000;},alarm:()=>store.alarm(),
    async send(input,cookie=''){
      const response=await store.handle(input,Access.accessFor(input,'https://example.test',cookie));
      return {status:response.status,body:await response.json(),saved:response.headers.has('Set-Cookie')};
    }
  };
}

const user='a'.repeat(32),second='b'.repeat(32);
const create={op:'create',user,settings:{title:'산책',date:'2027-01-02'},member:{name:'봄',place:0}};
test('같은 참여자의 변경 없는 재조회는 SQLite를 다시 읽지 않고, 쓰기·방 종료·재시작을 반영한다',async t=>{
  const f=fixture(t);
  const {body:{id,state}}=await f.send(create);
  const known={revision:state.revision,remembered:false,seat:0};
  const request={id,user,op:'view',known};
  for(let i=0;i<8;i++) assert.deepEqual((await f.send(request)).body,{unchanged:true});
  assert.equal(f.reads(),1);
  f.restart();
  assert.equal((await f.send(request)).body.unchanged,true);
  assert.equal(f.reads(),2);
  const join=await f.send({op:'join',id,user:second,member:{name:'여름',place:0}});
  assert.equal(join.status,200);
  assert.equal((await f.send(request)).body.state.members.length,2);
  known.revision=join.body.state.revision;
  assert.equal((await f.send(request)).body.unchanged,true);
  assert.equal((await f.send({op:'close',id,user})).body.closed,true);
  assert.equal((await f.send(request)).status,404);
});

test('최근 조회를 재사용할 때도 좌석·기억 선택과 만료 시각을 확인한다',async t=>{
  const f=fixture(t);
  const {body:{id}}=await f.send(create);
  const {body:{state}}=await f.send({op:'join',id,user:second,member:{name:'여름',place:0}});
  const known={revision:state.revision,remembered:false,seat:0};
  const request={id,user,op:'view',known};
  const cookie='__Host-eodiseo-'+id+'='+second;
  assert.equal((await f.send(request)).body.unchanged,true);
  assert.equal((await f.send(request,cookie)).body.unchanged,true);
  assert.equal((await f.send({...request,user:second})).body.state.me.name,'여름');
  assert.equal((await f.send({...request,user:'c'.repeat(32)})).body.state.me,null);
  assert.equal((await f.send({...request,remember:true})).saved,true);
  assert.equal((await f.send(request,'__Host-eodiseo-'+id+'='+user)).body.remembered,true);
  f.expire();
  assert.equal((await f.send(request)).status,404);
  await f.alarm();
  assert.equal((await f.send(request)).status,404);
});
