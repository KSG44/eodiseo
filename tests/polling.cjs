'use strict';
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {mkdtempSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {chromium}=require('playwright');
const {createServer,catalogForRooms}=require('../server.cjs');

(async()=>{
  const home=mkdtempSync(join(tmpdir(),'eodiseo-poll-'));
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  let browser;
  try{
    const origin='http://127.0.0.1:'+server.address().port;
    const place=catalogForRooms().kinds.indexOf('station');
    const post=async body=>{
      const res=await fetch(origin+'/api/room',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
      assert.equal(res.status,200);
      return res.json();
    };
    const user='a'.repeat(32);
    const {id}=await post({op:'create',user,settings:{title:'서울',date:'2027-01-02'},member:{name:'가',place,returnTrip:{station:place,departure:1100,buffer:20}}});
    browser=await chromium.launch({env:{...process.env,HOME:home,TMPDIR:home,CFFIXED_USER_HOME:home}});
    const page=await browser.newPage();
    page.setDefaultTimeout(5000);
    await page.clock.install({time:new Date('2026-12-20T00:00:00Z')});
    await page.goto(origin);
    await page.waitForSelector('#boot',{state:'hidden'});
    await page.clock.pauseAt(new Date('2026-12-20T00:01:00Z'));
    let views=0;
    const writes=[];
    page.on('request',r=>{
      if(r.url()!==origin+'/api/room') return;
      const {op}=r.postDataJSON();
      if(op==='view') views++;
      else writes.push(op);
    });
    await page.evaluate(({id,user})=>{
      sessionStorage.setItem('eodiseo.live.'+id,user);
      location.hash='meet='+id;
    },{id,user});
    await page.waitForSelector('#chooseGroup');
    const tick=async ms=>{
      const before=views;
      await page.clock.fastForward(ms-1);
      await page.waitForTimeout(25);
      assert.equal(views,before,'early poll before '+ms+'ms');
      const response=page.waitForResponse(origin+'/api/room');
      await page.clock.fastForward(1);
      const result=await response;
      await result.finished();
      await page.waitForTimeout(50);
      return result.json();
    };
    const visibility=hidden=>page.evaluate(hidden=>{
      Object.defineProperty(document,'hidden',{value:hidden,configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));
    },hidden);
    await visibility(true);
    await page.clock.fastForward(1000);
    await visibility(false);
    await tick(2000);
    for(const seconds of [6,12,24,30,30]) await tick(seconds*1000);
    assert.equal(views,7);
    for(const seconds of [30,30,30,60]) await tick(seconds*1000);
    await page.keyboard.press('Tab');
    await tick(30000);
    assert.equal(views,12);
    await page.getByRole('button',{name:'내 정보 수정'}).click();
    await page.click('#submitMember');
    await page.waitForSelector('#chooseGroup');
    assert.deepEqual(writes,[]);
    const joined=await post({op:'join',id,user:'b'.repeat(32),member:{name:'나',place}});
    await visibility(true);
    await page.clock.fastForward(120000);
    assert.equal(views,12);
    await visibility(false);
    await page.waitForSelector('#chooseGroup:enabled');
    await tick(3000);
    assert.equal(views,14);
    const ballot=await post({id,user,op:'ballot',revision:joined.state.revision,choices:[{place}]});
    await tick(6000);
    for(const seconds of [3,6,12,15,15]) await tick(seconds*1000);
    await page.locator('.ballot').click();
    await page.waitForSelector('.ballot[aria-pressed=true]');
    await page.locator('.ballot').click();
    await tick(3000);
    assert.deepEqual(writes,['vote']);
    await post({id,user,op:'confirm',revision:ballot.state.revision+1,final:{place,at:720,stops:[]}});
    await tick(6000);
    await page.waitForSelector('.confirmed');
    for(const seconds of [60,60,60,120]) await tick(seconds*1000);
    for(const [name,selector] of [['내 보관함에 저장','#keepDialog'],['내 귀가 시간 조정','#returnEditor']]) {
      const beforeEditor=views;
      await page.getByRole('button',{name}).click();
      await page.clock.fastForward(240000);
      await page.waitForTimeout(50);
      assert.equal(views,beforeEditor,'no polls behind '+selector);
      const back=page.waitForResponse(origin+'/api/room');
      await page.click(selector+' .close');
      await (await back).finished();
      await page.waitForTimeout(50);
      assert.equal(views,beforeEditor+1);
    }
    const beforeReopen=views;
    await page.click('#group .close');
    await page.click('#groupButton');
    await page.waitForSelector('.confirmed');
    await page.waitForTimeout(50);
    assert.equal(views,beforeReopen,'rapid reopen reuses a recent response');
    await tick(3000);
    await page.route('**/api/room',route=>route.fulfill({status:429,json:{error:'limited'}}),{times:1});
    await page.getByRole('button',{name:'새로고침'}).click();
    await page.waitForFunction(()=>document.querySelector('#groupStatus').textContent==='limited');
    await tick(60000);
    assert.equal(await page.textContent('#groupStatus'),'');
    const beforeSwitch=views;
    for(let i=0;i<3;i++){
      await page.click('#openBills');
      await page.clock.fastForward(4000);
      await page.click('#openAgenda');
      await page.waitForTimeout(50);
    }
    assert.equal(views-beforeSwitch,0,'short visits to bills should keep the scheduled refresh');
    await tick(48000);
    const pack=async change=>{
      const {state}=await post({user,id,op:'view'});
      await post({user,id,op:'prep',revision:state.revision,change});
    };
    await pack({type:'add',item:{title:'물통',quantity:1,unit:'개'}});
    await pack({type:'claim',id:1});
    await page.getByRole('button',{name:'새로고침'}).click();
    await page.waitForSelector('#openPrep:has-text("0/1")');
    await page.click('#openPrep');
    assert.deepEqual(await tick(8000),{unchanged:true});
    await pack({type:'status',id:1,status:'ready'});
    const updated=await tick(16000);
    assert.equal(updated.state.prep.items[0].status,'ready');
    await page.waitForSelector('.prep-row[data-status=ready]');
    for(const seconds of [8,16,32,60,60,60,120,180]) {
      assert.deepEqual(await tick(seconds*1000),{unchanged:true});
    }
    await page.click('[data-id="1"] .prep-more');
    await page.click('[data-action=expense]');
    const beforeExpense=views;
    await page.clock.fastForward(240000);
    assert.equal(views,beforeExpense);
    const resumed=page.waitForResponse(origin+'/api/room');
    await page.click('#openPrep');
    await (await resumed).finished();
    await page.click('#openAgenda');
    const count=views;
    await page.evaluate(()=>document.querySelector('#group').close());
    await page.clock.fastForward(120000);
    assert.equal(views,count);
    console.log('PASS idle and interaction, covered dialog, rapid reopen, change detection, 3s reset, vote, confirmation, 429 recovery, closed dialog');
  }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
