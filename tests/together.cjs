'use strict';

const assert=require('node:assert/strict');
const {mkdtempSync,mkdirSync,readFileSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {once}=require('node:events');
const engines=require('playwright');
const {createServer}=require('../server.cjs');

const file=process.env.EODISEO_URL || pathToFileURL(resolve(__dirname,'../index.html')).href;
const press=(page,name)=>page.getByRole('button',{name,exact:true}).click();
const put=(page,name,value)=>page.getByLabel(name,{exact:true}).fill(value);
const code=page=>page.locator('#group textarea[readonly]').inputValue();
const pageIssues=[];
const shot=async(page,name)=>{
  const over=await page.evaluate(()=>[...document.querySelectorAll('dialog[open],body')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.id||el.tagName));
  assert.deepEqual(over,[],name);
  if(process.env.EODISEO_SHOTS) await page.screenshot({path:resolve(process.env.EODISEO_SHOTS,name+'.png')});
};

async function open(browser,url,width){
  const context=await browser.newContext({locale:'ko-KR',viewport:{width,height:width<600?820:900},reducedMotion:'reduce'});
  const page=await context.newPage();
  page.setDefaultTimeout(process.env.EODISEO_WORKER ? 20000 : 7500);
  page.on('pageerror',err=>{pageIssues.push(err.message);console.error(err.message);});
  await context.route('**/*',route=>{
    const request=new URL(route.request().url());
    if(request.origin===new URL(url).origin || ['data:','blob:'].includes(request.protocol)) return route.continue();
    pageIssues.push('unexpected external access');
    return route.abort();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}});
  });
  await page.goto(url);
  await page.waitForSelector('#boot',{state:'hidden'});
  return page;
}

async function profile(page,nick,origin,at,arrival){
  await page.fill('#memberName',nick);
  const boxes=page.locator('.place-input');
  const search=async(box,name)=>{
    await box.locator('input').fill(name);
    await box.locator('.inline-options button').first().click();
    assert.equal(await box.locator('input').inputValue(),name);
  };
  await search(boxes.first(),origin);
  assert.equal(await page.locator('.profile-progress progress').evaluate(el=>el.value===el.max),true);
  if(!await page.locator('#profileOptions').evaluate(el=>el.open)) await page.click('#profileOptions > summary');
  if(arrival){
    await page.selectOption('#memberMode','KTX');
    await search(boxes.last(),arrival);
  }
  await page.fill('#memberReady',at);
  await page.fill('#memberUntil','15:00');
  assert.ok(await page.locator('#submitMember').evaluate(el=>{
    const r=el.getBoundingClientRect();
    const box=el.closest('dialog').getBoundingClientRect();
    return r.height>=44 && r.top>=box.top && r.bottom<=box.bottom;
  }));
  await shot(page,'join-'+(arrival?'host':'guest'));
  await page.click('#submitMember');
}

async function together(browser,url,live){
  const host=await open(browser,url,1180);
  await host.click('#pick');
  await host.click('#groupButton');
  assert.equal(await host.isVisible('#pickBar'),false);
  assert.equal(await host.locator('#profileOptions').evaluate(el=>el.open),false);
  assert.equal(await host.locator('.profile-progress progress').evaluate(el=>el.value),2);
  await host.fill('#groupName','우리 서울 나들이');
  await host.fill('#groupDate','2027-01-04');
  await host.click('#profileOptions > summary');
  await host.selectOption('#groupRegion','서울');
  await profile(host,'하늘','부산역','12:50','서울역');
  const invite=await code(host);
  assert.ok(live ? invite.startsWith(url+'#meet=') : invite.startsWith('DS1.'));
  assert.doesNotMatch(invite,/하늘|부산|12:50/);
  const guest=await open(browser,live?invite:url,365);
  const accept=async()=>{
    await put(host,'응답 반영',await code(guest));
    await press(host,'응답 반영');
  };
  const decode=async input=>{
    await put(guest,'코드 열기',input);
    await press(guest,'코드 열기');
  };
  if(!live){
    await guest.click('#groupButton');
    await press(guest,'코드로 참여');
    await decode('DS1.invalid');
    assert.match(await guest.textContent('#groupStatus'),/코드/);
    await decode(invite);
  }
  await profile(guest,'별빛','시청역','12:50');
  if(live){
    await guest.waitForSelector('.participant');
    assert.doesNotMatch(await guest.textContent('.participants'),/부산/);
    await press(host,'새로고침');
  } else await accept();
  await host.waitForSelector('#chooseGroup:enabled');
  if(live) {
    await host.reload();
    await host.waitForSelector('#chooseGroup:enabled');
  }
  assert.match(await host.textContent('.participants'),/부산역.*서울역.*시청역/);
  await shot(host,'lobby-'+(live?'live':'offline'));
  await host.click('#chooseGroup');
  assert.equal(await host.locator('#openPlanner').isVisible(),false);
  await host.click('#sendBallot');
  await host.locator('#groupBody button.primary').click();
  await host.locator('.ballot').nth(1).click();
  await host.waitForFunction(()=>document.querySelector('#winner')?.selectedIndex===1);
  await host.locator('.ballot').first().click();
  await host.waitForFunction(()=>document.querySelector('#winner')?.selectedIndex===0);
  if(live){
    await press(guest,'새로고침');
    await guest.locator('.ballot').first().click();
    await guest.waitForSelector('.ballot[aria-pressed=true]');
    await press(host,'새로고침');
  } else {
    await press(guest,'다음 코드 열기');
    await decode(await code(host));
    await guest.locator('#groupBody button.outline').first().click();
    await accept();
  }
  await host.waitForFunction(()=>document.querySelector('.ballot strong')?.textContent.includes('2표'));
  await shot(host,'vote-'+(live?'live':'offline'));
  assert.match(await host.locator('.ballot').first().textContent(),/12:55/);
  await press(host,'시간과 일정 정하기');
  assert.equal(await host.inputValue('#meetingTime'),'12:55');
  assert.match(await host.textContent('.schedule-form'),/12:51 승차 → 12:53 도착/);
  await host.fill('#meetingTime','12:52');
  assert.equal(await host.isDisabled('#planNext'),true);
  await host.fill('#meetingTime','13:00');
  await shot(host,'schedule');
  await host.click('#planNext');
  await addStops(host);
  await host.click('#makeCard');
  assert.equal(await host.locator('#saveCard').count(),0);
  await host.click('#confirmPlan');
  await host.waitForSelector('.confirmed');
  assert.match(await host.textContent('.confirmed'),/13:00.*서울역.*경복궁/);
  await press(host,'약속 카드 열기');
  await exportCard(host,'우리 서울 나들이');
  if(live){
    await guest.reload();
    await guest.waitForSelector('.confirmed');
    await press(guest,'약속 카드 열기');
    await exportCard(guest,'우리 서울 나들이');
    assert.equal(await host.textContent('.card-links'),await guest.textContent('.card-links'));
    await host.click('#planner .close');
    await host.route('**/api/room',async route=>{
      if(route.request().postDataJSON().op==='view') await new Promise(resolve=>setTimeout(resolve,500));
      await route.continue();
    });
    await host.click('#groupButton');
    await press(host,'모임 종료');
    await press(host,'확인');
    await host.waitForSelector('#group',{state:'hidden'});
    await guest.click('#planner .close');
    await guest.click('#groupButton');
    await press(guest,'새 모임 만들기');
    assert.equal(await guest.isVisible('#memberName'),true);
  }
  await host.context().close();
  await guest.context().close();
}

async function addStops(page){
  for(const kind of ['food','cafe','park','site']){
    await page.click('.near-kinds [data-key='+kind+']');
    assert.ok(await page.locator('.near-item').count()>0);
  }
  assert.match(await page.textContent('.local-highlights'),/서울 주요 명소.*덕수궁/);
  await page.fill('#nearSearch','경복궁');
  await page.locator('.near-item button').first().click();
  await page.click('.near-kinds [data-key=cafe]');
  await page.locator('.near-item button').first().click();
  assert.equal(await page.locator('.waypoint').count(),3);
  await page.locator('.sort-stops').first().locator('button').nth(1).click();
  assert.equal(await page.locator('.waypoint b').last().textContent(),'경복궁');
  await page.click('#shorten');
  await shot(page,'itinerary');
  await page.click('#viewCourse');
  await page.waitForFunction(()=>document.querySelectorAll('#connections path').length===4);
  assert.equal(await page.locator('.map-pin').count(),3);
  assert.equal(await page.locator('#pick').isVisible(),false);
  await page.waitForTimeout(300);
  await shot(page,'course');
  await page.click('#returnPlan');
}

async function exportCard(page,title){
  await page.waitForSelector('#saveCard');
  const alt=await page.getAttribute('.ticket','aria-label');
  assert.ok(alt.includes(title));
  assert.doesNotMatch(alt,/부산역|홍대입구역|대전역|하늘|별빛|시청역|KTX/);
  await page.click('#copyPlan');
  const text=await page.evaluate(()=>window.copied);
  assert.match(text,/서울역[\s\S]*경복궁/);
  assert.match(text,/https:\/\/map.kakao.com\/link\/map\//);
  assert.doesNotMatch(text,/부산역|홍대입구역|대전역|하늘|별빛|시청역|KTX/);
  await shot(page,'preview-'+page.viewportSize().width);
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#saveCard')]);
  const file=await download.path();
  const bytes=readFileSync(file);
  assert.equal(bytes.toString('ascii',1,4),'PNG');
  assert.equal(bytes.readUInt32BE(16),1080);
  assert.ok(bytes.readUInt32BE(20)>900 && bytes.length>30000);
  if(process.env.EODISEO_SHOTS) await download.saveAs(resolve(process.env.EODISEO_SHOTS,'invitation-'+page.viewportSize().width+'.png'));
}

async function personal(browser){
  const page=await open(browser,file,390);
  await page.click('#exampleTrip');
  await page.click('#compareTimes');
  await page.click('#planTimes');
  await page.fill('#planDate','');
  assert.equal(await page.isDisabled('#applyTimes'),true);
  await page.fill('#planDate','2027-01-04');
  await page.fill('#ready0','12:50');
  await page.fill('#ready1','13:05');
  await page.fill('#ready2','13:03');
  await page.fill('#until2','12:30');
  assert.equal(await page.isDisabled('#planNext'),true);
  assert.match(await page.textContent('.time-suggestion'),/마감/);
  await page.fill('#until2','14:30');
  assert.equal(await page.inputValue('#meetingTime'),'13:15');
  await page.locator('.edit-time').last().click();
  await page.fill('#minutes2','1550');
  assert.equal(await page.isDisabled('#applyTimes'),true);
  await page.fill('#minutes2','18');
  assert.equal(await page.inputValue('#meetingTime'),'13:25');
  await page.locator('.duration-field .text-action').last().click();
  assert.equal(await page.inputValue('#meetingTime'),'13:15');
  await page.click('#applyTimes');
  assert.match(await page.textContent('.time-table'),/만날 시각.*13:15/);
  await page.click('#timing .close');
  await page.click('#openPlanner');
  assert.equal(await page.inputValue('#ready0'),'12:50');
  await shot(page,'time-mobile');
  await page.click('#planNext');
  assert.equal(await page.locator('.waypoint b').last().textContent(),'경복궁');
  await page.click('.near-kinds [data-key=food]');
  await page.locator('.near-item button').first().click();
  await page.locator('.near-item button').first().click();
  await page.locator('.sort-stops').last().locator('button').last().click();
  assert.equal(await page.locator('.waypoint').count(),3);
  await shot(page,'places-mobile');
  await page.click('#viewCourse');
  await page.keyboard.press('Escape');
  await page.click('#makeCard');
  await page.fill('#planName','서울 나들이');
  await exportCard(page,'서울 나들이');
  await page.context().close();
}

async function ranking(browser){
  const page=await open(browser,file,320);
  await page.click('#reset');
  await page.click('#submit');
  await page.click('#compareTimes');
  await page.locator('.leg').first().click();
  await page.fill('#durationEdit input','43');
  await page.click('#durationEdit .primary');
  assert.match(await page.textContent('#matrix'),/43분직접 입력/);
  await shot(page,'matrix');
  await page.click('#viewTimed');
  for (const order of ['fast','fair','changes']){
    await page.selectOption('#order',order);
    assert.equal(await page.locator('.result').count(),3);
    assert.match(await page.textContent('.selected .place-summary'),/합계|최장/);
    await shot(page,'ranked-'+order);
  }
  await page.context().close();
}

(async()=>{
  const home=mkdtempSync(resolve(tmpdir(),'eodiseo-together-'));
  mkdirSync(resolve(home,'Library/Application Support/Firefox'),{recursive:true});
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  const engine=process.argv[2]||'chromium';
  let browser;
  try{
    browser=await engines[engine].launch({env:{...process.env,HOME:home,CFFIXED_USER_HOME:home,TMPDIR:home}});
    if(process.env.EODISEO_WORKER){
      await together(browser,process.env.EODISEO_WORKER+'/',true);
      assert.deepEqual(pageIssues,[]);
      console.log('PASS',engine,'Worker 초대 링크, 투표, 일정 확정 및 종료');
      return;
    }
    await together(browser,'http://127.0.0.1:'+server.address().port+'/',true);
    await together(browser,file,false);
    await personal(browser);
    await ranking(browser);
    assert.deepEqual(pageIssues,[]);
    console.log('PASS',engine,'친구 초대, 시간, 투표, 링크 및 파일 모드');
  }finally{
    if(browser) await browser.close();
    server.close();
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
