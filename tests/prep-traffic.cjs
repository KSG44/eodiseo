'use strict';
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {createServer,catalogForRooms}=require('../server.cjs');

(async()=>{
  let now=Date.parse('2027-02-07T09:00:00+09:00');
  const server=createServer({now:()=>now}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const place=catalogForRooms().kinds.indexOf('station');
  const settings={kind:'today',title:'한강 피크닉',date:'2027-02-07',final:{place,at:780,stops:[]}};
  let id;
  async function post(seat,op,fields={},status=200){
    const response=await fetch(origin+'/api/room',{method:'POST',headers:{origin,'Content-Type':'application/json'},
      body:JSON.stringify({op,id,user:seat.toString(16).repeat(32),...fields})});
    const body=await response.json();
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.equal(response.status,status,op+' '+(body.error||''));
    return body;
  }
  const size=body=>Buffer.byteLength(JSON.stringify(body));
  const totals=[];
  try{
    for(let round=0;round<5;round++){
      id=undefined;
      settings.date=new Date(now).toISOString().slice(0,10);
      const create=await post(0,'create',{settings,member:{name:'하늘'}});
      id=create.id;
      let state=create.state;
      for(let i=1;i<8;i++) state=(await post(i,'join',{member:{name:'친구'+i}})).state;
      const items=Array.from({length:50},(_,i)=>({title:'피크닉 물품 '+(i+1),quantity:1,unit:'개',burden:1}));
      const added=await post(0,'prep',{revision:state.revision,change:{type:'import',items}});
      const revision=added.state.revision;
      const known={revision,remembered:false,seat:1};
      const full=await post(1,'view'),compact=await post(1,'view',{known});
      assert.deepEqual(compact,{unchanged:true});
      assert.deepEqual(full.state.prep.items.map(x=>x.title),items.map(x=>x.title));
      assert.equal((await post(2,'view',{known})).state.prep.me,2);
      assert.equal((await post(8,'view',{known})).state.prep,undefined);
      assert.equal((await post(1,'view',{known:{...known,remembered:true}})).state.prep.me,1);
      const results=await Promise.all(Array.from({length:8},(_,seat)=>post(seat,'prep',{
        seat,revision,change:{type:'claim',id:seat+1}
      })));
      const after=(await post(1,'view',{known})).state;
      assert.equal(after.revision,revision+8);
      assert.deepEqual(after.prep.items.slice(0,8).map(i=>i.assignee),[0,1,2,3,4,5,6,7]);
      await post(0,'prep',{revision,change:{type:'claim',id:2}},409);
      const unchanged=await post(0,'prep',{revision:after.revision,change:{type:'status',id:1,status:'todo'}});
      assert.equal(unchanged.state.revision,after.revision);
      const edits=items.map((item,i)=>({id:i+1,item:{...item,title:'가'.repeat(56)+i}}));
      const edited=await post(0,'prep',{revision:after.revision,change:{type:'batch',edits}});
      assert.equal(edited.state.revision,after.revision+1);
      assert.equal(edited.state.prep.items[49].title,edits[49].item.title);
      totals.push({claims:results.length,full:size(full),compact:size(compact)});
      now+=86400000;
      await post(1,'view',{known:{...known,revision:edited.state.revision}},404);
    }
    console.log('PASS 5 rounds, 8 seats, 50 items, bytes of uncompressed JSON',totals);
  }finally{server.close();}
})();
