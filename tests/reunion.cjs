'use strict';
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {mkdtempSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {chromium}=require('playwright');
const {createServer}=require('../server.cjs');

(async()=>{
  const home=mkdtempSync(join(tmpdir(),'eodiseo-reunion-'));
  let now=Date.parse('2027-02-03T08:30:00+09:00');
  const server=createServer({now:()=>now}).listen(0,'127.0.0.1');
  await once(server,'listening');
  let browser;
  try{
    const origin='http://127.0.0.1:'+server.address().port;
    const api=async body=>{
      const resp=await fetch(origin+'/api/room',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
      assert.equal(resp.status,200);
      return resp.json();
    };
    browser=await chromium.launch({env:{...process.env,HOME:home,TMPDIR:home,CFFIXED_USER_HOME:home}});
    const context=await browser.newContext({locale:'ko-KR',viewport:{width:350,height:720}});
    async function open(suffix=''){
      const page=await context.newPage();
      page.setDefaultTimeout(7500);
      await page.clock.install({time:new Date(now)});
      await page.goto(origin+'/'+suffix);
      await page.waitForSelector('#boot',{state:'hidden'});
      return page;
    }
    const click=(page,name)=>page.getByRole('button',{name,exact:true}).click();
    const host=await open();
    const place=await host.evaluate(()=>groups.station.find(p=>p.name==='서울역').id);
    await host.click('#groupButton');
    await host.fill('#groupName','서울 나들이');
    await host.click('#profileOptions > summary');
    await host.selectOption('#groupRegion','서울');
    await host.fill('#groupDate','2027-02-03');
    await host.fill('#memberName','하늘');
    await host.fill('.place-input input','서울역');
    await host.locator('.inline-options button').first().click();
    assert.equal(await host.isChecked('#rememberSeat'),false);
    await host.check('#rememberSeat');
    await host.click('#submitMember');
    await host.waitForSelector('#chooseGroup');
    const fragment=new URL(host.url()).hash;
    const id=fragment.slice(6);
    assert.equal(id.length,32);
    assert.equal(await host.evaluate(()=>document.cookie.includes('eodiseo-')),false);
    await host.close();
    const guest='b'.repeat(32);
    const joined=await api({op:'join',id,user:guest,member:{name:'민지',place}});
    const owner=await open(fragment);
    await owner.waitForSelector('#chooseGroup:enabled');
    const send=(data)=>owner.evaluate(async payload=>{
      const resp=await fetch('/api/room',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      if(!resp.ok) throw Error('권한 복원 실패');
      return (await resp.json()).state.revision;
    },{id,user:'c'.repeat(32),...data});
    const revision=await send({op:'ballot',revision:joined.state.revision,choices:[{place}]});
    await send({op:'confirm',revision,final:{place,at:600,stops:[]}});
    await click(owner,'새로고침');
    await owner.waitForSelector('.journey-controls');
    assert.match(await owner.textContent('.journey-clock strong'),/^01:(29|30):/);
    await click(owner,'이동 중');
    await owner.waitForSelector('.journey-badge[data-step=moving]');
    await click(owner,'늦어요');
    await owner.fill('#lateMinutes','13');
    await api({op:'journey',id,user:guest,step:'arrived'});
    await click(owner,'새로고침');
    await owner.waitForSelector('.journey-badge[data-step=arrived]');
    assert.equal(await owner.inputValue('#lateMinutes'),'13');
    await click(owner,'알리기');
    await owner.waitForSelector('.journey-badge[data-step=late]');
    assert.equal((await api({id,user:guest,op:'view'})).state.members[0].journey.minutes,13);
    assert.equal((await api({id,user:'d'.repeat(32),op:'view'})).state.members[0].journey,undefined);
    assert.ok(await owner.evaluate(()=>document.querySelector('#group').scrollWidth<=document.querySelector('#group').clientWidth));
    if(process.env.EODISEO_SHOTS) {
      await owner.setViewportSize({width:390,height:844});
      await owner.locator('#group').evaluate(el=>{el.scrollTop=0;});
      await owner.screenshot({path:join(process.env.EODISEO_SHOTS,'day.png')});
    }
    await click(owner,'약속 카드 열기');
    await click(owner,'모임 저장');
    await click(owner,'보관함에 저장');
    assert.ok(await owner.evaluate(()=>{
      const raw=localStorage.getItem('eodiseo.library.v1');
      const plan=JSON.parse(raw).plans[0];
      return !raw.includes('민지') && !raw.includes(location.hash.slice(6)) &&
        !plan.origins && plan.mine.name==='하늘' && !plan.mine.user;
    }));
    await owner.click('#planner .close');
    await owner.click('#saved');
    await click(owner,'모임');
    const next=context.waitForEvent('page',{timeout:7500});
    await click(owner,'다시 초대하기');
    const repeat=await next;
    await repeat.waitForSelector('#memberName',{timeout:7500});
    assert.equal(await repeat.inputValue('#memberName'),'하늘');
    assert.equal(await repeat.inputValue('#groupName'),'서울 나들이');
    assert.equal(await repeat.inputValue('#groupRegion'),'서울');
    assert.equal(await repeat.inputValue('.place-input input'),'서울역');
    assert.equal(await repeat.isChecked('#rememberSeat'),false);
    await repeat.close();
    await owner.click('#groupButton');
    await owner.waitForSelector('.journey-controls');
    await click(owner,'이 기기에서 지우기');
    await click(owner,'확인');
    await owner.waitForSelector('#group',{state:'hidden'});
    const visitor=await open(fragment);
    await visitor.waitForSelector('.confirmed');
    assert.equal(await visitor.locator('.journey-controls').count(),0);
    now+=86400001;
    await visitor.reload();
    await visitor.getByRole('button',{name:'새 모임 만들기'}).waitFor();
    console.log('PASS opt-in restore, private statuses, KST countdown, mobile layout, reinvitation, opt-out and expiry');
  }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e.name,e.message.slice(0,120));process.exitCode=1;});
