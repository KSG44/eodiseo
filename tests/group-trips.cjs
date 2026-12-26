'use strict';

const assert=require('node:assert/strict');
const {once}=require('node:events');
const {mkdtempSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const engines=require('playwright');
const {createServer}=require('../server.cjs');

const press=(page,name)=>page.getByRole('button',{name,exact:true}).click();
const errors=[];
async function checkLayout(page,name){
  const overflow=await page.evaluate(()=>[...document.querySelectorAll('dialog[open],body')]
    .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.id||el.tagName));
  assert.deepEqual(overflow,[],name);
  if(process.env.EODISEO_SHOTS) await page.screenshot({path:join(process.env.EODISEO_SHOTS,name+'.png')});
}

async function open(browser,url,width){
  const page=await browser.newPage({viewport:{width,height:852},locale:'ko-KR',reducedMotion:'reduce'});
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(9000);
  await page.clock.install({time:new Date('2027-02-03T08:30:00+09:00')});
  await page.goto(url);
  await page.waitForSelector('#boot',{state:'hidden'});
  return page;
}

async function fillMember(page,owner){
  const writes=[];
  page.on('request',request=>{
    if(request.url().endsWith('/api/room')) writes.push(request.postDataJSON().op);
  });
  await page.fill('#memberName',owner?'하늘':'민지');
  const origin=page.locator('.place-input').first();
  await origin.locator('input').fill(owner?'서울역':'시청역');
  await origin.locator('.inline-options button').first().click();
  await page.fill('#memberReady',owner?'10:00':'12:15');
  await page.fill('#memberUntil',owner?'12:00':'13:30');
  await page.fill('#memberReady2',owner?'12:00':'12:30');
  await page.fill('#memberUntil2','14:00');
  await page.check('#memberReturn');
  const station=owner?'수서역':'서울역';
  await page.fill('#memberReturnStation',station);
  await page.locator('.inline-options button').filter({hasText:station}).first().click();
  await page.fill('#memberReturnDeparture',owner?'21:17':'20:30');
  await page.fill('#memberReturnBuffer','20');
  await checkLayout(page,owner?'host-profile':'guest-profile');
  assert.deepEqual(writes,[]);
  await page.click('#submitMember');
  await page.waitForSelector('.participant');
  assert.deepEqual(writes,[owner?'create':'join']);
}

async function testGroup(browser,root) {
  const host=await open(browser,root,390);
  await host.click('#groupButton');
  await host.fill('#groupName','겨울 서울 나들이');
  await host.click('#profileOptions > summary');
  await host.selectOption('#groupRegion','서울');
  await host.fill('#groupDate','2027-02-03');
  await host.click('#addDate');
  await host.fill('#groupDate2','2027-02-10');
  await fillMember(host,true);
  const guest=await open(browser,await host.inputValue('#group textarea[readonly]'),360);
  await guest.waitForSelector('#memberName');
  await fillMember(guest,false);
  assert.doesNotMatch(await guest.textContent('.participants'),/수서역|21:17/);
  await press(host,'새로고침');
  await host.waitForSelector('#chooseGroup:enabled');
  await host.click('#chooseGroup');
  await host.waitForSelector('.date-result');
  await checkLayout(host,'date-review');
  const first=host.locator('.date-result').first();
  assert.equal(await first.getAttribute('data-date'),'2027-02-10');
  await first.locator('button').first().click();
  await host.waitForSelector('#returnOptions:visible');
  const editedPlace=await host.textContent('.selected .place-summary strong');
  await host.click('#returnOptions');
  await host.fill('#returnEnd','19:45');
  await host.fill('#returnTrip0Minutes','35');
  await host.fill('#returnTrip1Minutes','35');
  await host.click('#applyReturn');
  await host.waitForSelector('#returnEditor',{state:'hidden'});
  await host.waitForSelector('.return-report');
  assert.equal(await host.textContent('.selected .place-summary strong'),editedPlace);
  const report=host.locator('.selected .return-report');
  assert.match(await report.textContent(),/19:35/);
  assert.match(await report.textContent(),/20:22/);
  await report.evaluate(el=>el.scrollIntoView({block:'center'}));
  await checkLayout(host,'return-review');
  await host.click('#sendBallot');
  await host.locator('#groupBody button.primary').click();
  await host.waitForSelector('#winner');
  await press(guest,'새로고침');
  await guest.waitForSelector('.ballot');
  assert.match(await guest.textContent('#groupBody'),/2027-02-10/);
  assert.doesNotMatch(await guest.textContent('#groupBody'),/21:17/);
  await press(host,'시간과 일정 정하기');
  assert.equal(await host.inputValue('#planDate'),'2027-02-10');
  await host.click('#planNext');
  await host.fill('#nearSearch','경복궁');
  await host.locator('.near-item button').first().click();
  await host.click('#planBody .return-plan .text-action');
  await host.fill('#returnTrip0Minutes','41');
  await host.click('#applyReturn');
  await host.click('#makeCard');
  await host.click('#confirmPlan');
  await host.waitForSelector('.confirmed');
  assert.match(await host.textContent('#group .return-report'),/20:16까지 출발.*직접 입력 41분/);
  await press(host,'새로고침');
  assert.match(await host.textContent('#group .return-report'),/직접 입력 41분/);
  await guest.reload();
  await guest.waitForSelector('.confirmed');
  assert.match(await guest.textContent('.confirmed'),/경복궁/);
  assert.doesNotMatch(await guest.textContent('#groupBody'),/21:17/);
  assert.equal(await guest.locator('#group .return-person').count(),1);
  await checkLayout(guest,'saved-meeting');
  await press(guest,'내 귀가 시간 조정');
  await guest.fill('#returnTrip0Minutes','38');
  await guest.click('#applyReturn');
  assert.match(await guest.textContent('#group .return-report'),/19:32까지 출발.*직접 입력 38분/);
  assert.doesNotMatch(await host.textContent('#groupBody'),/19:32|직접 입력 38분/);
  await press(guest,'약속 카드 열기');
  assert.doesNotMatch(await guest.getAttribute('.ticket','aria-label'),/21:17|20:30|민지|하늘/);
  assert.deepEqual(errors,[]);
}

(async()=>{
  const engine=process.argv[2]||'chromium';
  const home=mkdtempSync(join(tmpdir(),'eodiseo-combined-'));
  const server=createServer({now:()=>Date.parse('2027-02-03T08:30:00+09:00')}).listen(0,'127.0.0.1');
  await once(server,'listening');
  let browser;
  try {
    browser=await engines[engine].launch({env:{...process.env,HOME:home,CFFIXED_USER_HOME:home,TMPDIR:home}});
    await testGroup(browser,'http://127.0.0.1:'+server.address().port+'/');
    console.log('PASS',engine,'group dates, single submission, return times, vote, itinerary, public card privacy');
  } finally {await browser?.close();server.close();}
})().catch(err=>{console.error(err.name,err.message.slice(0,320),err.stack?.split('\n').find(line=>line.includes('group-trips.cjs:')));process.exitCode=1;});
