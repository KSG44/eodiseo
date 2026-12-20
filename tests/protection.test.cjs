const {test}=require('node:test');
const assert=require('node:assert/strict');
const {checkLimit,checkCreation}=require('../protection.mjs');
const ip='192.0.2.1';
const host='example.org';
const allow={limit:async({key})=>({success:key===ip})};
const env={CREATE_LIMIT:allow,TURNSTILE_SECRET:'fixture'};
const verify=(token='fixture',settings=env)=>checkCreation(settings,ip,token,host);

test('IP 누락과 요청 한도 초과 시 차단',async()=>{
  assert.equal(await checkLimit(allow,ip),null);
  assert.equal((await checkLimit(allow,null)).status,503);
  const denied=await verify('fixture',{CREATE_LIMIT:{limit:async()=>({success:false})}});
  assert.equal(denied.status,429);
  assert.equal(denied.headers.get('Retry-After'),'60');
});

test('토큰과 서버 설정 확인 후에만 검증 서비스 호출',async t=>{
  const call=t.mock.method(global,'fetch',async()=>{throw Error('offline')});
  for(const bad of ['',null,123,'x'.repeat(2049)]) assert.equal((await verify(bad)).status,403);
  assert.equal((await verify('fixture',{CREATE_LIMIT:allow})).status,503);
  assert.equal(call.mock.callCount(),0);
  assert.equal((await verify()).status,503);
  assert.equal(call.mock.callCount(),1);
});

test('Turnstile 성공, 호스트, 생성 작업이 모두 일치해야 통과',async t=>{
  let result={success:true,hostname:host,action:'create_room'};
  t.mock.method(global,'fetch',async(url,opts)=>{
    assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.equal(opts.body.get('response'),'fixture');
    assert.equal(opts.body.get('remoteip'),ip);
    return Response.json(result);
  });
  assert.equal(await verify(),null);
  const good=result;
  for(const change of [{success:false},{hostname:'other.example.org'},{action:'other'}]){
    result={...good,...change};
    assert.equal((await verify()).status,403);
  }
});
