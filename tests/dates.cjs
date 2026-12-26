'use strict';
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {mkdtempSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const {createServer}=require('../server.cjs');
const engines=require('playwright');

const click=(p,name)=>p.getByRole('button',{name,exact:true}).click();
const code=p=>p.locator('#group textarea[readonly]').inputValue();
const checkWidth=async (p,label)=>{
  assert.ok(await p.evaluate(()=>['html','#group'].every(s=>{
    const e=document.querySelector(s);
    return e.scrollWidth<=e.clientWidth+1;
  })));
  if(process.env.EODISEO_SHOTS) {
    await p.locator('#group').evaluate(e=>{e.scrollTop=0;});
    await p.screenshot({path:join(process.env.EODISEO_SHOTS,'dates-'+label+'.png')});
  }
};
async function run(browser,root,live){
  const errors=[];
  const open=async url=>{
    const page=await browser.newPage({locale:'ko-KR',viewport:{width:375,height:820},reducedMotion:'reduce'});
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(11000);
    await page.goto(url);
    await page.waitForSelector('#boot',{state:'hidden'});
    return page;
  };
  const profile=async (page,name,place,start,end)=>{
    const writes=[];
    page.on('request',r=>{if(r.url()===root+'api/room') writes.push(r.postDataJSON().op);});
    await page.fill('#memberName',name);
    const origin=page.locator('.place-input').first();
    await origin.locator('input').fill(place);
    await origin.locator('.inline-options button').first().click();
    await page.fill('#memberReady',start);
    await page.fill('#memberUntil',end);
    await page.fill('#memberReady2','12:00');
    await page.fill('#memberUntil2','15:00');
    await page.uncheck('#available3');
    await checkWidth(page,'profile');
    assert.deepEqual(writes,[]);
    await page.click('#submitMember');
    await page.waitForSelector(live?'.participant':'#group textarea[readonly]');
    assert.deepEqual(writes,live?[name==='하늘'?'create':'join']:[]);
  };
  const host=await open(root);
  await host.click('#groupButton');
  await host.fill('#groupName','서울 나들이');
  await host.click('#profileOptions > summary');
  await host.selectOption('#groupRegion','서울');
  await host.fill('#groupDate','2027-01-05');
  await host.click('#addDate');
  await host.click('#addDate');
  assert.equal(await host.inputValue('#groupDate3'),'2027-01-07');
  assert.ok(await host.isHidden('#addDate'));
  await host.check('#groupHoliday2');
  await profile(host,'하늘','서울역','10:00','11:00');
  const invite=await code(host);
  const guest=await open(live?invite:root);
  const submitCode=async (p,label,value)=>{
    await p.getByLabel(label,{exact:true}).fill(value);
    await click(p,label);
  };
  if(!live){
    await guest.click('#groupButton');
    await click(guest,'코드로 참여');
    await submitCode(guest,'코드 열기',invite);
  }
  await profile(guest,'별빛','시청역','12:00','13:00');
  if(live){
    assert.doesNotMatch(await guest.textContent('.participants'),/서울역|10:00/);
    await click(guest,'내 정보 수정');
    assert.equal(await guest.inputValue('#memberReady2'),'12:00');
    assert.equal(await guest.isChecked('#available3'),false);
    await guest.click('#submitMember');
    await click(host,'새로고침');
  } else await submitCode(host,'응답 반영',await code(guest));
  await host.waitForSelector('#chooseGroup:enabled');
  await host.click('#chooseGroup');
  const list=host.locator('.date-result');
  assert.equal(await list.count(),3);
  assert.match(await list.first().textContent(),/2027-01-06.*전원 가능/);
  assert.match(await list.nth(1).textContent(),/최대 1\/2명.*분 부족/);
  assert.match(await list.nth(2).textContent(),/전원 불참/);
  assert.equal(await list.nth(2).locator('button').count(),0);
  const expected=(await list.first().locator('.day-pick').textContent()).split(' · ')[1];
  await checkWidth(host,'review');
  await list.nth(1).locator('button').click();
  await host.click('#sendBallot');
  assert.ok(await host.isDisabled('#groupBody button.primary'));
  await click(host,'후보 다시 고르기');
  await host.click('#reviewDate');
  await list.first().locator('button').click();
  assert.match(await host.textContent('#reviewDate'),/2027-01-06/);
  assert.equal(await host.textContent('.selected .place-summary strong'),expected);
  await host.click('#reviewDate');
  await list.first().locator('button').click();
  await host.click('#sendBallot');
  await host.locator('#groupBody button.primary').click();
  await host.waitForSelector('.ballot');
  assert.match(await host.textContent('.room-head'),/2027-01-06/);
  if(live) {
    await guest.reload();
    await guest.waitForSelector('.ballot');
    assert.match(await guest.textContent('.room-head'),/2027-01-06/);
    await guest.locator('.ballot').first().click();
    await guest.waitForSelector('.ballot[aria-pressed=true]');
    await click(host,'새로고침');
  } else {
    await click(guest,'다음 코드 열기');
    await submitCode(guest,'코드 열기',await code(host));
    assert.match(await guest.textContent('#groupBody'),/2027-01-06/);
    await guest.locator('#groupBody button.outline').first().click();
    await submitCode(host,'응답 반영',await code(guest));
  }
  await host.waitForFunction(()=>document.querySelector('.ballot strong')?.textContent.includes('1표'));
  await click(host,'시간과 일정 정하기');
  assert.equal(await host.inputValue('#planDate'),'2027-01-06');
  assert.ok(await host.isChecked('#planHoliday'));
  assert.ok(await host.isDisabled('#planDate'));
  await host.click('#planNext');
  await host.click('#makeCard');
  await host.click('#confirmPlan');
  await host.waitForSelector('.confirmed');
  assert.match(await host.textContent('.room-head'),/2027-01-06/);
  assert.deepEqual(errors,[]);
  await host.close();
  await guest.close();
}

async function manualTravel(browser,root){
  const host=await browser.newPage({locale:'ko-KR'});
  host.setDefaultTimeout(9000);
  await host.goto(root);
  await host.waitForSelector('#boot',{state:'hidden'});
  await host.evaluate(async()=>{
    const post=async data=>(await fetch('/api/room',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).json();
    const user='c'.repeat(32);
    const dates=[{date:'2027-01-04'},{date:'2027-01-05'}];
    const member=(name,station)=>({name,place:groups.station.find(p=>p.name===station).id,windows:dates});
    const settings={title:'서울',date:dates[0].date,region:'서울',dates};
    const {id}=await post({op:'create',user,settings,member:member('하늘','부산역')});
    await post({op:'join',id,user:'d'.repeat(32),member:member('별빛','서울역')});
    sessionStorage.setItem('eodiseo.live.'+id,user);
    location.hash='meet='+id;
  });
  await host.click('#chooseGroup:enabled');
  const first=host.locator('.date-result').first();
  assert.match(await first.textContent(),/경로 미확인/);
  await first.locator('button').click();
  assert.equal(await host.inputValue('#order'),'balanced');
  await host.click('#sendBallot');
  assert.ok(await host.isDisabled('#groupBody button.primary'));
  await click(host,'후보 다시 고르기');
  await host.click('#compareTimes');
  for(const minutes of [150,30]){
    await host.locator('button.leg').nth(minutes===150?0:3).click();
    await host.fill('#durationEdit input',String(minutes));
    await click(host,'적용');
  }
  await host.click('#viewTimed');
  await host.click('#sendBallot');
  assert.ok(await host.isEnabled('#groupBody button.primary'));
  await host.close();
}
(async()=>{
  const home=mkdtempSync(join(tmpdir(),'eodiseo-dates-'));
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  let browser;
  try{
    const engine=process.argv[2]||'chromium';
    browser=await engines[engine].launch({env:{...process.env,HOME:home,TMPDIR:home,CFFIXED_USER_HOME:home}});
    await run(browser,'http://127.0.0.1:'+server.address().port+'/',true);
    await run(browser,process.env.EODISEO_URL || pathToFileURL(join(__dirname,'..','index.html')).href,false);
    await manualTravel(browser,'http://127.0.0.1:'+server.address().port+'/');
    console.log('PASS',engine,'날짜별 참여 일괄 제출, 전원·일부·불참 비교, 날짜 고정 투표·확정, 모바일, 링크·코드');
  }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
