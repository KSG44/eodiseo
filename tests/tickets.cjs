'use strict';

const assert=require('node:assert/strict');
const {once}=require('node:events');
const {mkdtempSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const engines=require('playwright');
const {createServer}=require('../server.cjs');

const press=(p,name)=>p.getByRole('button',{name,exact:true}).click();
const code=p=>p.inputValue('#group textarea[readonly]');
async function select(p,field,name) {
  await p.fill(field,name);
  await p.locator('.inline-options button').filter({hasText:name}).first().click();
  assert.equal(await p.inputValue(field),name);
}

async function check(browser,root,live) {
  const errors=[];
  async function open(url) {
    const p=await browser.newPage({locale:'ko-KR',viewport:{width:360,height:800},reducedMotion:'reduce'});
    p.setDefaultTimeout(9000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(url);
    await p.waitForSelector('#boot',{state:'hidden'});
    return p;
  }
  const host=await open(root);
  await host.click('#groupButton');
  await host.fill('#memberName','별빛');
  await host.fill('#groupDate','2027-02-06');
  await host.click('#profileOptions > summary');
  await host.selectOption('#groupRegion','서울');
  await host.click('#addDate');
  await host.click('#addDate');
  await host.check('#dayTransport3');
  await host.selectOption('#dayMode3','KTX');
  await host.fill('#memberReady3','15:30');
  await host.fill('#groupDate3','2027-02-09');
  assert.equal(await host.isChecked('#dayTransport3'),false);
  assert.equal(await host.inputValue('#memberReady3'),'');
  await select(host,'.place-input input','시청역');
  await host.click('#submitMember');
  const invite=await code(host);
  const guest=await open(live?invite:root);
  if(!live) {
    await guest.click('#groupButton');
    await press(guest,'코드로 참여');
    await guest.getByLabel('코드 열기').fill(invite);
    await press(guest,'코드 열기');
  }
  const submissions=[];
  guest.on('request',r=>{
    if(r.url().endsWith('/api/room') && r.postDataJSON().op==='join') submissions.push(r.postDataJSON().member);
  });
  await guest.fill('#memberName','하늘');
  await select(guest,'.place-input input','부산역');
  await guest.selectOption('#memberMode','KTX');
  await select(guest,'#memberArrival','서울역');
  await guest.check('#memberReturn');
  await select(guest,'#memberReturnStation','서울역');
  await guest.fill('#memberReturnDeparture','21:17');
  await guest.fill('#memberReady','10:15');
  await guest.fill('#memberReady2','10:30');
  await guest.check('#dayTransport2');
  assert.equal(await guest.inputValue('#dayMode2'),'KTX');
  assert.equal(await guest.inputValue('#dayArrival2'),'서울역');
  assert.equal(await guest.inputValue('#dayReturn2Departure'),'21:17');
  await guest.selectOption('#dayMode2','버스');
  assert.equal(await guest.inputValue('#memberReady2'),'');
  assert.equal(await guest.inputValue('#memberReady'),'10:15');
  await guest.fill('#memberReady2','12:35');
  await guest.click('#submitMember');
  assert.match(await guest.textContent('#groupStatus'),/02-07.*도착지/);
  await select(guest,'#dayArrival2','서울고속버스터미널');
  await select(guest,'#dayReturn2Station','수서역');
  await guest.fill('#dayReturn2Departure','20:42');
  await guest.fill('#dayReturn2Buffer','23');
  if(process.env.EODISEO_SHOTS) {
    await guest.locator('.date-window').nth(1).scrollIntoViewIfNeeded();
    await guest.screenshot({path:join(process.env.EODISEO_SHOTS,'tickets-'+(live?'live':'code')+'.png')});
  }
  await guest.check('#dayTransport3');
  await guest.selectOption('#dayMode3','');
  await guest.uncheck('#dayTransport3');
  await guest.check('#dayTransport3');
  assert.equal(await guest.inputValue('#dayMode3'),'KTX');
  await guest.fill('#dayReturn3Buffer','300');
  await guest.uncheck('#available3');
  assert.equal(await guest.isDisabled('#dayReturn3Buffer'),true);
  assert.ok(await guest.evaluate(()=>['body','#group','.day-ticket'].every(s=>{
    const el=document.querySelector(s);
    return el.scrollWidth<=el.clientWidth+1;
  })));
  assert.equal(submissions.length,0);
  await guest.click('#submitMember');
  await guest.waitForSelector(live?'.participant':'#group textarea[readonly]');
  assert.equal(submissions.length,live?1:0);
  if(live) {
    assert.equal(submissions[0].windows.length,2);
    assert.ok(!('transport' in submissions[0].windows[0]));
    assert.equal(submissions[0].windows[1].transport.mode,'버스');
  }
  await press(guest,'내 정보 수정');
  assert.equal(await guest.inputValue('#dayArrival2'),'서울고속버스터미널');
  assert.equal(await guest.inputValue('#dayReturn2Station'),'수서역');
  assert.equal(await guest.isChecked('#available3'),false);
  assert.equal(await guest.isChecked('#dayTransport3'),false);
  await guest.click('#submitMember');
  await guest.waitForSelector(live?'.participant':'#group textarea[readonly]');
  assert.equal(submissions.length,live?1:0);
  if(live) await press(host,'새로고침');
  else {
    await host.getByLabel('응답 반영').fill(await code(guest));
    await press(host,'응답 반영');
  }
  await host.waitForSelector('#chooseGroup:enabled');
  assert.match(await host.textContent('.participants'),/02-06.*KTX.*서울역.*02-07.*버스.*서울고속버스터미널/);
  await host.click('#chooseGroup');
  async function pick(date,route,report) {
    await host.click('.date-result[data-date="'+date+'"] button');
    await host.waitForSelector('#reviewDate:visible');
    assert.deepEqual(await host.evaluate(()=>{
      const row=rows.find(r=>r.nick==='하늘');
      return [row.place.name,row.arrival.mode,row.arrival.place.name,row.ready];
    }),route);
    assert.match(await host.textContent('.selected .return-report'),report);
  }
  await pick('2027-02-06',['부산역','KTX','서울역',615],/서울역 21:17/);
  await host.click('#reviewDate');
  await pick('2027-02-07',['부산역','버스','서울고속버스터미널',755],/수서역 20:42.*탑승 여유 23분/);
  await host.click('#sendBallot');
  await host.locator('#groupBody button.primary').click();
  await host.waitForSelector('#winner');
  assert.doesNotMatch(await host.textContent('.participants'),/KTX/);
  if(!live) {
    const packet=Buffer.from((await code(host)).slice(4),'base64url').toString();
    assert.doesNotMatch(packet,/windows|returnTrip|transport|arrival|member/);
  }
  await press(host,'시간과 일정 정하기');
  await host.click('#planNext');
  await host.click('#makeCard');
  await host.click('#confirmPlan');
  await host.waitForSelector('.confirmed');
  if(live) {
    await guest.reload();
    await guest.waitForSelector('.confirmed');
    assert.match(await guest.textContent('#group .return-report'),/수서역 20:42.*탑승 여유 23분/);
    assert.doesNotMatch(await guest.textContent('#groupBody'),/KTX|21:17/);
    assert.equal(await host.locator('#group .return-report').count(),0);
  }
  assert.deepEqual(errors,[]);
  await guest.close();
  await host.close();
}

(async()=>{
  const home=mkdtempSync(join(tmpdir(),'eodiseo-tickets-'));
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  let browser;
  try {
    const engine=process.argv[2]||'chromium';
    browser=await engines[engine].launch({env:{...process.env,HOME:home,CFFIXED_USER_HOME:home,TMPDIR:home}});
    await check(browser,'http://127.0.0.1:'+server.address().port+'/',true);
    await check(browser,pathToFileURL(join(__dirname,'..','index.html')).href,false);
    console.log('PASS',engine,'날짜별 왕복 표, 한 번에 제출, 날짜 전환, 선택한 날짜의 귀가편, 링크·코드');
  } finally {await browser?.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
