const assert=require('node:assert/strict');
const {createServer,catalogForRooms}=require('../server.cjs');
const {once}=require('node:events');

(async()=>{
  const target=process.env.EODISEO_WORKER;
  let now=100;
  const server=createServer({now:()=>now}).listen(0,'127.0.0.1');
  await once(server,'listening');
  try{
    const root=target || 'http://127.0.0.1:'+server.address().port;
    let id;
    const post=async(user,op,body={},status=200,origin=root)=>{
      const r=await fetch(root+'/api/room',{method:'POST',headers:{origin,'Content-Type':'application/json'},
        body:JSON.stringify({id, user:user.repeat(32),op,...body})});
      assert.equal(r.status,status,op);
      return r.json();
    };
    const catalog=catalogForRooms();
    const station=catalog.kinds.indexOf('station');
    const settings={title:'서울 여행',date:'2027-01-02'};
    const member={name:'가',place:station};
    assert.equal((await fetch(root+'/server.cjs')).status,404);
    assert.match(await (await fetch(root+'/')).text(),/data-live="true"/);
    await post('a','create',{member,settings},403,'https://example.org');
    await post('a','create',{padding:'x'.repeat(8193)},413);
    const room=await post('a','create',{member,settings});
    id=room.id;
    await Promise.all(['b','c'].map(user=>post(user,'join',{member:{name:user,place:station+1}})));
    const state=(await post('a','view')).state;
    assert.equal(state.members.length,3);
    assert.ok(!Object.hasOwn((await post('b','view')).state.members[0],'place'));
    await post('b','ballot',{revision:state.revision,choices:[{place:station}]},400);
    const next=(await post('a','ballot',{revision:state.revision,choices:[{place:station}]})).state;
    await Promise.all(['a','b','c'].map(user=>post(user,'vote',{round:next.round,place:station})));
    const all=(await post('a','view')).state;
    assert.deepEqual(all.counts,[3]);
    await post('a','confirm',{revision:next.revision,final:{place:station,at:780,stops:[]}},400);
    await post('a','confirm',{revision:all.revision,final:{place:station,at:780,stops:[]}});
    assert.equal((await post('c','view')).state.final.place,station);
    await post('c','close',{},403);
    if(target) await post('a','close');
    else now+=86400001;
    await post('a','view',{},404);
    console.log('PASS host controls, simultaneous joins/votes, privacy, '+(target?'close':'expiry'));
  } finally { server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
