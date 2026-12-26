'use strict';
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {mkdtempSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const engines=require('playwright');
const {createServer}=require('../server.cjs');

const press=(page,name)=>page.getByRole('button',{name,exact:true}).click();
const code=page=>page.inputValue('#group textarea[readonly]');
async function pick(page,field,name){
  await page.fill(field,name);
  await page.locator('.inline-options button').filter({hasText:name}).first().click();
  assert.equal(await page.inputValue(field),name);
}

async function check(browser,root,live){
  const errors=[],writes=[];
  async function open(url) {
    const page=await browser.newPage({locale:'ko-KR',viewport:{width:360,height:780},reducedMotion:'reduce'});
    page.setDefaultTimeout(8500);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',req=>{
      if(!req.url().endsWith('/api/room')) return;
      const op=req.postDataJSON().op;
      if(op!=='view') writes.push(op);
    });
    await page.goto(url);
    await page.waitForSelector('#boot',{state:'hidden'});
    return page;
  }
  const host=await open(root);
  await host.click('#groupButton');
  await host.fill('#memberName','별');
  await host.click('#profileOptions > summary');
  await host.selectOption('#groupRegion','서울');
  await pick(host,'.place-input input','서울역');
  await pick(host,'#memberSuggestion','시청역');
  await host.click('#submitMember');
  const invite=await code(host);
  const guest=await open(live?invite:root);
  if(!live){
    assert.doesNotMatch(Buffer.from(invite.slice(4),'base64url').toString(),/suggestion/);
    await guest.click('#groupButton');
    await press(guest,'코드로 참여');
    await guest.getByLabel('코드 열기').fill(invite);
    await press(guest,'코드 열기');
  }
  const receive=async()=>{
    if(live){
      await guest.waitForSelector('.participant');
      assert.doesNotMatch(await guest.textContent('.participants'),/시청역/);
      await press(host,'새로고침');
    } else {
      await host.getByLabel('응답 반영').fill(await code(guest));
      await press(host,'응답 반영');
    }
    await host.waitForSelector('#group:not([aria-busy])');
  };
  await guest.fill('#memberName','달');
  await pick(guest,'.place-input input','잠실역');
  await guest.click('#profileOptions > summary');
  await guest.fill('#memberSuggestion','서울역');
  await guest.click('#submitMember');
  assert.match(await guest.textContent('#groupStatus'),/검색 결과/);
  await pick(guest,'#memberSuggestion','성수역');
  assert.equal(await guest.evaluate(()=>document.querySelector('#group').scrollWidth<=document.querySelector('#group').clientWidth+1),true);
  await guest.click('#submitMember');
  await receive();
  await host.waitForSelector('#chooseGroup:enabled');
  assert.match(await host.textContent('.participants'),/제안 · 시청역.*제안 · 성수역/);
  assert.match(await host.textContent('#groupBody'),/장소 대결/);
  await host.click('#chooseGroup');
  await host.click('#duelOpen');
  await press(host,'제안한 곳으로 비교');
  assert.deepEqual(await host.locator('.time-table th button').allTextContents(),['시청역','성수역']);
  await host.click('.duel-pick:last-child');
  await host.fill('#choiceInput','건대입구역');
  await host.press('#choiceInput','Enter');
  assert.deepEqual(await host.locator('.time-table th button').allTextContents(),['시청역','성수역','건대입구역']);
  assert.match(await host.textContent('#duelSummary'),/최장/);
  assert.ok(await host.evaluate(()=>document.querySelector('#timing').scrollWidth<=document.querySelector('#timing').clientWidth+1));
  if(process.env.EODISEO_SHOTS && live) await host.screenshot({path:join(process.env.EODISEO_SHOTS,'duel.png')});
  await host.click('#fairness summary');
  await host.selectOption('#consider','0');
  assert.match(await host.textContent('#duelSummary'),/시청역 추천/);
  assert.match(await host.textContent('#burden'),/절약/);
  await press(host,'추천 선택');
  assert.equal(await host.textContent('.time-table button[aria-pressed=true]'),'시청역');
  if(process.env.EODISEO_SHOTS && live){
    await host.locator('#fairness').evaluate(el=>el.scrollIntoView({block:'center'}));
    await host.screenshot({path:join(process.env.EODISEO_SHOTS,'balance.png')});
  }
  await host.click('#duelBallot');
  assert.equal(await host.locator('.public-choice').count(),3);
  assert.match(await host.textContent('#groupBody'),/시청역.*성수역.*건대입구역/);
  await press(host,'후보 다시 고르기');
  await host.click('#edit');
  if(live){
    await press(guest,'내 정보 수정');
    await guest.click('#submitMember');
    await guest.waitForSelector('.participant');
    assert.deepEqual(writes,['create','join']);
  }
  await press(guest,'내 정보 수정');
  assert.equal(await guest.inputValue('#memberSuggestion'),'성수역');
  await guest.fill('#memberSuggestion','');
  await guest.click('#submitMember');
  await receive();
  assert.doesNotMatch(await host.textContent('.participants'),/성수역/);
  assert.deepEqual(writes,live?['create','join','join']:[]);
  if(live){
    await host.click('#chooseGroup');
    await host.click('#duelOpen');
    await press(host,'제안한 곳으로 비교');
    await host.click('#duelBallot');
    await host.locator('#groupBody button.primary').click();
    await host.waitForSelector('.ballot');
    await press(guest,'새로고침');
    await guest.locator('.ballot').filter({hasText:'시청역'}).click();
    await guest.waitForSelector('.ballot[aria-pressed=true]');
    await press(host,'새로고침');
    await host.locator('.ballot').filter({hasText:/시청역.*1표/}).waitFor();
    assert.deepEqual(writes,['create','join','join','ballot','vote']);
  }
  assert.deepEqual(errors,[]);
  await guest.close();
  await host.close();
}

(async()=>{
  const home=mkdtempSync(join(tmpdir(),'eodiseo-suggestion-'));
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  let browser;
  try {
    const engine=process.argv[2]||'chromium';
    browser=await engines[engine].launch({env:{...process.env,HOME:home,CFFIXED_USER_HOME:home,TMPDIR:home}});
    await check(browser,'http://127.0.0.1:'+server.address().port+'/',true);
    await check(browser,pathToFileURL(join(__dirname,'..','index.html')).href,false);
    console.log('PASS',engine,'링크·코드 장소 제안, 선택 검증, 중복 전송 방지, 비공개, 삭제');
  } finally {await browser?.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
