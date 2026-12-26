'use strict';

const assert=require('node:assert/strict');
const {once}=require('node:events');
const {mkdtempSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const engines=require('playwright');
const {createServer}=require('../server.cjs');

(async()=>{
  const engine=process.argv[2]||'chromium';
  const home=mkdtempSync(join(tmpdir(),'eodiseo-stability-'));
  const date='2027-01-02';
  const now=Date.parse(date+'T10:50:00+09:00');
  const server=createServer({now:()=>now}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const root='http://127.0.0.1:'+server.address().port;
  const host='a'.repeat(32),member='b'.repeat(32);
  const issues=[];
  let browser,p;
  try{
    browser=await engines[engine].launch({env:{...process.env,HOME:home,TMPDIR:home,CFFIXED_USER_HOME:home}});
    async function page(){
      const context=await browser.newContext({locale:'ko-KR',viewport:{width:390,height:844},reducedMotion:'reduce'});
      const page=await context.newPage();
      page.setDefaultTimeout(8500);
      page.on('pageerror',e=>{issues.push(e.message);console.error(e.message);});
      await page.clock.setFixedTime(new Date(now));
      await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copied=text;}}}));
      await page.goto(root);
      await page.waitForSelector('#boot',{state:'hidden'});
      return page;
    }
    const api=async data=>{
      const res=await fetch(root+'/api/room',{method:'POST',headers:{origin:root,'Content-Type':'application/json'},body:JSON.stringify({user:host,...data})});
      const result=await res.json();
      assert.equal(res.status,200,result.error);
      return result;
    };
    async function enter(p,id,user){
      await p.evaluate(({id,user})=>{
        sessionStorage.setItem('eodiseo.live.'+id,user);
        location.hash='meet='+id;
      },{id,user});
    }
    const form=await page();
    await form.evaluate(()=>{
      document.documentElement.dataset.turnstileSitekey='fixture';
      window.turnstile={
        render(_,options){window.challengeTest=options;return 1;},
        remove(){window.challengeTest=null;}
      };
    });
    await form.click('#groupButton');
    assert.equal(await form.isDisabled('#submitMember'),true);
    await form.evaluate(()=>window.challengeTest.callback('fixture'));
    assert.equal(await form.isDisabled('#submitMember'),false);
    await form.evaluate(()=>window.challengeTest['expired-callback']());
    assert.equal(await form.isDisabled('#submitMember'),true);
    await form.getByRole('button',{name:'보안 확인 다시 시도'}).click();
    await form.click('#group .close');
    await form.waitForFunction(()=>window.challengeTest===null);
    await form.close();
    p=await page();
    const press=name=>p.getByRole('button',{name,exact:true}).click();
    const [place,stop]=await p.evaluate(()=>['서울역','경복궁'].map(n=>places.find(p=>p.name===n).id));
    const final={place,at:600,stops:[stop],timing:{stays:[60,0],rides:[30]}};
    const {id}=await api({op:'create',settings:{kind:'today',date,title:'test',final},member:{name:'가을'}});
    await api({id,op:'join',user:member,member:{name:'봄'}});
    await enter(p,id,host);
    await p.waitForSelector('#nextStop');
    await p.click('#group .backup summary');
    await p.selectOption('#liveChangeReason','return');
    await p.fill('#liveDeadline','11:00');
    await p.waitForSelector('#group .apply-backup');
    assert.doesNotMatch(await p.locator('.backup-path').last().innerText(),/경복궁/);
    await api({id,op:'journey',user:member,step:'moving'});
    await p.click('#group .apply-backup');
    await p.waitForSelector('#group .feature-note');
    const updated=await api({id,op:'view'});
    assert.deepEqual(updated.state.final.stops,[]);
    assert.equal(updated.state.members[1].journey.step,'moving');
    assert.equal(updated.state.final.timing.stays[0],60);
    await p.click('#openBills');
    await p.fill('#prep-billAmount','24000');
    await p.fill('#prep-billLabel','점심');
    await p.click('#prep-billSave');
    assert.match(await p.textContent('.payment'),/봄 → 가을.*12,000원/);
    await p.click('#openAgenda');
    await api({id,user:member,op:'leave'});
    await press('새로고침');
    await p.locator('#group .room-head').filter({hasText:'1명'}).waitFor();
    await p.click('#openBills');
    assert.equal(await p.isChecked('#prep-split1'),false);
    await p.click('#openAgenda');
    await api({id,user:'c'.repeat(32),op:'join',member:{name:'봄'}});
    await press('새로고침');
    await p.locator('#group .room-head').filter({hasText:'2명'}).waitFor();
    await p.click('#openBills');
    assert.equal(await p.isChecked('#prep-split1'),false);
    assert.equal(await p.isChecked('#prep-split2'),true);
    assert.match(await p.textContent('.payment'),/봄 · 나감 → 가을.*12,000원/);
    await p.click('#prep-billStore');
    await p.evaluate(()=>localStorage.setItem('eodiseo.bills.v1','[]'));
    await p.click('#prep-billStore');
    assert.equal(await p.evaluate(()=>localStorage.getItem('eodiseo.bills.v1')),'[]');
    assert.match(await p.textContent('#packingBill .bill-storage'),/삭제/);
    const full=(await api({op:'create',settings:{kind:'today',date,title:'가득 찬 모임',final},member:{name:'가을'}})).id;
    for(let i=1;i<=7;i++) await api({op:'join',user:String(i).repeat(32),id:full,member:{name:'친구'+i}});
    const visitor=await page();
    await enter(visitor,full,'d'.repeat(32));
    await visitor.getByRole('button',{name:'약속 카드 열기'}).click();
    await visitor.click('#planner .settlement > summary');
    assert.match(await visitor.innerText('#planner .settlement'),/참여 전 개인용/);
    assert.doesNotMatch(await visitor.innerText('#planner .bill-group'),/친구7/);
    await visitor.fill('#billLabel','개인 간식');
    await visitor.fill('#billAmount','8000');
    await visitor.click('#billSave');
    await visitor.click('#planner .close');
    await api({op:'leave',id:full,user:'7'.repeat(32)});
    await visitor.click('#groupButton');
    await visitor.getByRole('button',{name:'새로고침'}).click();
    await visitor.fill('#todayName','친구7');
    await visitor.getByRole('button',{name:'참여하기'}).click();
    await visitor.click('#openBills');
    assert.equal(await visitor.locator('#packingBill .bill-group input').count(),8);
    assert.equal(await visitor.locator('#packingBill .bill-row').count(),0);
    assert.deepEqual(issues,[]);
    console.log('PASS',engine,'방 생성 확인, 당일 잔여 시간, 동명이인과 참여 전후 정산 분리, 삭제 보호');
  }finally{await browser?.close();server.close();}
})().catch(e=>{console.log(e.message);process.exitCode=1})
