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
  const home=mkdtempSync(join(tmpdir(),'eodiseo-late-'));
  let now=Date.parse('2027-02-01T14:35:00+09:00');
  const server=createServer({now:()=>now}).listen(0,'127.0.0.1');
  await once(server,'listening');
  let browser;
  try{
    const root='http://127.0.0.1:'+server.address().port;
    const original='c'.repeat(32),visitor='d'.repeat(32);
    async function api(op,fields,user=original,status=200) {
      const res=await fetch(root+'/api/room',{method:'POST',headers:{origin:root,'Content-Type':'application/json'},
        body:JSON.stringify({user,op,...fields})});
      assert.equal(res.status,status,op);
      return res.json();
    }
    browser=await engines[engine].launch({env:{...process.env,HOME:home,TMPDIR:home,CFFIXED_USER_HOME:home}});
    const errors=[];
    async function open(url) {
      const page=await browser.newPage({locale:'ko-KR',viewport:{width:360,height:810},reducedMotion:'reduce'});
      page.setDefaultTimeout(10000);
      page.on('pageerror',e=>errors.push(e.message));
      await page.clock.setFixedTime(new Date(now));
      await page.goto(url);
      await page.waitForSelector('#boot',{state:'hidden'});
      return page;
    }
    const press=(p,name)=>p.getByRole('button',{name,exact:true}).click();
    const host=await open(root);
    const shot=async name=>{
      assert.ok(await host.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open],.panel')]
        .every(el=>el.scrollWidth<=el.clientWidth+1)),name);
      if(process.env.EODISEO_SHOTS) await host.screenshot({path:join(process.env.EODISEO_SHOTS,name+'.png')});
    };
    const [place,stop,origin,bus]=await host.evaluate(()=>['서울역','경복궁','부산역','서울고속버스터미널']
      .map(n=>places.find(p=>p.name===n).id));
    const date='2027-02-08',first='2027-02-07';
    const settings={title:'서울 나들이',date:first,region:'서울',dates:[{date:first},{date}]};
    const member={name:'지난방장',place:origin,mode:'버스',arrival:bus,returnTrip:{station:bus,departure:1300,buffer:15},
      windows:[{date:first},{date,ready:580,transport:{mode:'KTX',arrival:place,returnTrip:{station:place,departure:1230,buffer:20}}}]};
    const {id}=await api('create',{settings,member});
    const joined=await api('join',{id,member:{name:'지난참여자',place,windows:[{date}],returnTrip:{station:bus,departure:1151,buffer:25}}},visitor);
    const vote=await api('ballot',{id,date,revision:joined.state.revision,choices:[{place,at:1070}]});
    const point=await host.evaluate(id=>({label:'개찰구 밖 안내판 앞',lat:+(places[id].lat+.001).toFixed(6),lon:places[id].lon}),place);
    const final={place,at:1070,stops:[stop],point,timing:{stays:[20,75],rides:[10]}};
    await api('confirm',{id,revision:vote.state.revision,final});
    await host.evaluate(({id,original})=>{
      sessionStorage.setItem('eodiseo.live.'+id,original);
      location.hash='meet='+id;
    },{id,original});
    await host.waitForSelector('.archive-expiry');
    await press(host,'내 귀가 시간 조정');
    await host.fill('#returnTrip0Minutes','35');
    await host.click('#applyReturn');
    assert.match(await host.textContent('#group .return-report'),/19:35까지 출발/);
    const saved=()=>host.evaluate(()=>JSON.parse(localStorage.getItem('eodiseo.library.v1')).plans[0].event);
    await press(host,'내 보관함에 저장');
    assert.equal(await host.inputValue('#keepReturn'),'');
    assert.match(await host.textContent('#keepReturn'),/서울역 20:30/);
    assert.doesNotMatch(await host.textContent('#keepReturn'),/19:11|21:40|터미널/);
    await press(host,'보관함에 저장');
    const stored=await saved();
    assert.ok(!stored.ownTrip);
    assert.deepEqual(stored.point,point);
    assert.deepEqual(stored.timing,final.timing);
    await press(host,'내 보관함에 저장');
    await host.selectOption('#keepReturn','0');
    await press(host,'보관함에 저장');
    const own=(await saved()).ownTrip;
    assert.deepEqual([own.station[0],own.buffer,own.departure,own.manualMinutes],[place,20,1230,35]);
    assert.ok(await host.locator('#todayStrip').isHidden());
    now+=7*86400000;
    await host.clock.setFixedTime(new Date(now));
    await api('view',{id},original,404);
    await host.goto(root);
    await host.waitForSelector('#todayStrip');
    await shot('today-home');
    await host.locator('.today-button').first().click();
    assert.match(await host.textContent('.archive-tools'),/개찰구 밖 안내판 앞.*19:35까지 출발/);
    assert.ok((await host.getAttribute('.today-route','href')).endsWith(','+point.lat+','+point.lon));
    assert.doesNotMatch(await host.getAttribute('.ticket','aria-label'),/19:35까지|20:30|지난방장|부산역/);
    await shot('today-route');
    const file=host.waitForEvent('download');
    await host.click('#calendarFile');
    const ics=readFileSync(await (await file).path(),'utf8').replaceAll('\r\n ','');
    assert.match(ics,/개찰구 밖 안내판 앞/);
    assert.ok(ics.includes(','+point.lat+'\\,'+point.lon));
    assert.doesNotMatch(ics,/지난방장|부산역|20:30|지난참여자/);
    await press(host,'오늘 모임 열기');
    await host.fill('#todayName','가람');
    const creating=host.waitForRequest(r=>r.url().endsWith('/api/room') && r.postDataJSON().op==='create');
    await press(host,'초대 링크 만들기');
    const create=(await creating).postDataJSON();
    assert.deepEqual(create.settings.final,final);
    assert.doesNotMatch(JSON.stringify(create),/manualMinutes|ownTrip|returnTrip|지난방장|지난참여자|windows|departure/);
    await host.waitForSelector('.journey-controls');
    const fresh=host.url();
    const roomId=new URL(fresh).hash.slice(6);
    await host.reload();
    await host.waitForSelector('.journey-controls');
    assert.match(await host.textContent('#group .return-report'),/19:35까지 출발/);
    const guest=await open(fresh);
    await guest.fill('#todayName','나리');
    await press(guest,'참여하기');
    await press(guest,'늦어요');
    await guest.fill('#lateMinutes','15');
    await press(guest,'알리기');
    await guest.waitForSelector('.journey-badge[data-step=late]');
    assert.equal(await guest.locator('.delay-forecast,.return-report').count(),0);
    assert.match(await guest.textContent('#group .rendezvous'),/직접 찍은 핀.*개찰구 밖 안내판 앞/);
    await press(host,'새로고침');
    await host.waitForSelector('.delay-forecast');
    const preview=host.locator('.delay-forecast');
    assert.match(await preview.textContent(),/15분.*18:05 시작.*17:50.*19:50 일정 종료.*15분 부족.*경복궁 15분 단축/);
    assert.match(await preview.locator('.join-next').textContent(),/경복궁에서 18:20 합류.*대기 15분.*추가 대기 0분.*19:35 종료.*15분 일찍/);
    assert.ok((await preview.locator('.join-next a').getAttribute('href')).includes('/to/'));
    await preview.locator('.join-next').evaluate(el=>el.scrollIntoView({block:'center'}));
    await shot('delay');
    assert.deepEqual((await api('view',{id:roomId})).state.final,final);
    await press(guest,'도착');
    await guest.waitForSelector('.journey-badge[data-step=arrived]');
    await press(host,'새로고침');
    await host.waitForSelector('.journey-badge[data-step=arrived]');
    assert.equal(await preview.count(),0);
    assert.deepEqual((await saved()).timing,final.timing);
    assert.deepEqual(errors,[]);
    console.log('PASS',engine,'개별 동의와 날짜별 귀가편, 핀, 7일 뒤 새 링크와 지각 미리보기, 원본 유지');
  } finally {await browser?.close();server.close();}
})().catch(e=>{console.error(e.name,e.message.slice(0,180),e.stack?.match(/at .*late.cjs:\d+.*/)?.[0]);process.exitCode=1;});
