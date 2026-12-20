'use strict';

const assert=require('node:assert/strict');
const {once}=require('node:events');
const {mkdtempSync,readFileSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const engines=require('playwright');
const {createServer}=require('../server.cjs');

(async()=>{
  const engine=process.argv[2]||'chromium';
  const home=mkdtempSync(join(tmpdir(),'eodiseo-today-'));
  let now=Date.parse('2027-02-01T14:35:00+09:00');
  const server=createServer({now:()=>now}).listen(0,'127.0.0.1');
  await once(server,'listening');
  let browser;
  try{
    const root='http://127.0.0.1:'+server.address().port;
    const original='a'.repeat(32);
    const api=async(data,expected=200)=>{
      const res=await fetch(root+'/api/room',{method:'POST',headers:{origin:root,'Content-Type':'application/json'},
        body:JSON.stringify({user:original,...data})});
      assert.equal(res.status,expected);
      return res.json();
    };
    browser=await engines[engine].launch({env:{...process.env,HOME:home,TMPDIR:home,CFFIXED_USER_HOME:home}});
    const issues=[];
    async function makeContext(){
      const context=await browser.newContext({locale:'ko-KR',viewport:{width:390,height:844},reducedMotion:'reduce'});
      context.setDefaultTimeout(9500);
      context.on('page',p=>p.on('pageerror',e=>issues.push(e.message)));
      await context.clock.setFixedTime(new Date(now));
      return context;
    }
    async function open(context,hash=''){
      const p=await context.newPage();
      await p.goto(root+'/'+hash);
      await p.waitForSelector('#boot',{state:'hidden'});
      return p;
    }
    async function shot(p,name) {
      assert.ok(await p.evaluate(()=>[...document.querySelectorAll('dialog[open]')].every(d=>d.scrollWidth<=d.clientWidth+1)));
      if(process.env.EODISEO_SHOTS) await p.screenshot({path:join(process.env.EODISEO_SHOTS,name+'.png')});
    }
    const press=(p,name)=>p.getByRole('button',{name,exact:true}).click();
    const context=await makeContext();
    const owner=await open(context);
    const [place,stop,origin]=await owner.evaluate(()=>['서울역','경복궁','부산역'].map(n=>places.find(p=>p.name===n).id));
    const settings={title:'서울 나들이',date:'2027-02-08',region:'서울'};
    const {id}=await api({op:'create',settings,member:{name:'지난방장',place:origin,ready:580}});
    const joined=await api({id,user:'b'.repeat(32),op:'join',member:{name:'지난참여자',place}});
    const vote=await api({op:'ballot',id,revision:joined.state.revision,choices:[{place}]});
    const final={place,at:840,stops:[stop]};
    await api({op:'confirm',id,revision:vote.state.revision,final});
    await owner.evaluate(({id,original})=>{
      sessionStorage.setItem('eodiseo.live.'+id,original);
      location.hash='meet='+id;
    },{id,original});
    await owner.waitForSelector('.archive-expiry');
    assert.match(await owner.textContent('.archive-expiry'),/2027-02-02 14:35/);
    await shot(owner,'future-ready');
    const file=owner.waitForEvent('download');
    await press(owner,'캘린더에 추가');
    const ics=readFileSync(await (await file).path(),'utf8').replaceAll('\r\n ','');
    assert.match(ics,/DTSTART:20270208T050000Z/);
    assert.doesNotMatch(ics,/지난방장|부산역|지난참여자/);
    await press(owner,'내 보관함에 저장');
    assert.equal(await owner.inputValue('#keepName'),settings.title);
    assert.match(await owner.textContent('#keepHint'),/서울역.*트래블센터.*경복궁/);
    await press(owner,'보관함에 저장');
    await owner.click('#group .close');
    async function card(page){
      await page.click('#saved');
      await press(page,'모임');
      await press(page,'약속 카드');
      await page.waitForSelector('.archive-tools');
    }
    await card(owner);
    assert.ok(await owner.getByRole('button',{name:'오늘 모임 열기'}).isHidden());
    await owner.close();

    now+=7*86400000;
    await context.clock.setFixedTime(new Date(now));
    await api({op:'view',id},404);
    const archived=await open(context);
    await card(archived);
    assert.match(await archived.textContent('.archive-summary'),/2027-02-08.*서울역.*경복궁/);
    await shot(archived,'today-card');
    await archived.click('#planner .rendezvous summary');
    await archived.waitForSelector('#planner .point-actions a');
    assert.match(await archived.getAttribute('#planner .point-actions a','href'),/map.kakao.com\/link\/to/);
    await press(archived,'오늘 모임 열기');
    assert.equal(await archived.inputValue('#todayName'),'');
    assert.equal(await archived.locator('#group .place-input').count(),0);
    await archived.fill('#todayName','가람');
    await shot(archived,'today-open');
    await press(archived,'초대 링크 만들기');
    await archived.waitForSelector('.journey-controls');
    const fresh=new URL(archived.url()).hash;
    assert.ok(fresh.startsWith('#meet=') && fresh!==('#meet='+id));
    const roomId=fresh.slice(6);
    const other=(await api({op:'view',id:roomId})).state;
    assert.equal(other.host,false);
    assert.equal(other.me,null);
    assert.deepEqual(other.members,[{name:'가람'}]);
    assert.deepEqual(other.final,final);
    assert.ok(await archived.inputValue('#group textarea[readonly]')===archived.url());
    await press(archived,'이동 중');
    await archived.waitForSelector('.journey-badge[data-step=moving]');
    const guest=await open(await makeContext(),fresh);
    await guest.waitForSelector('#todayName');
    await guest.fill('#todayName','가람');
    await press(guest,'참여하기');
    await guest.getByText('다른 닉네임으로 참여해 주세요.').waitFor();
    await guest.fill('#todayName','나리');
    await press(guest,'참여하기');
    await guest.waitForSelector('.journey-badge[data-step=moving]');
    await press(guest,'도착');
    await guest.waitForSelector('.journey-badge[data-step=arrived]');
    await press(archived,'새로고침');
    await archived.waitForSelector('.journey-badge[data-step=arrived]');
    assert.equal(await archived.locator('.participant').count(),2);
    assert.doesNotMatch(await archived.textContent('#groupBody'),/부산역|지난방장|지난참여자|09:40/);
    await shot(guest,'today-joined');
    await press(guest,'모임 나가기');
    await press(guest,'확인');
    assert.equal((await api({id:roomId,op:'view'})).state.members.length,1);

    await archived.click('#group .close');
    await card(archived);
    const popup=context.waitForEvent('page');
    await press(archived,'오늘 모임 열기');
    const freshPage=await popup;
    await freshPage.waitForSelector('#todayName');
    assert.equal(await freshPage.inputValue('#todayName'),'');
    assert.ok(new URL(archived.url()).hash===fresh);
    await freshPage.close();
    now+=86400000;
    await api({op:'view',id:roomId},404);
    assert.deepEqual(issues,[]);
    console.log('PASS',engine,'KST expiry, save, ICS, archived directions, fresh nickname-only gathering, statuses, leave, separate tab');
  }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e.name,e.message.slice(0,300),e.stack?.match(/at .*today.cjs:\d+.*/)?.[0]);process.exitCode=1;});
