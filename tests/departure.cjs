'use strict';
const assert=require('node:assert/strict');
const {mkdtempSync,mkdirSync,readFileSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const engines=require('playwright');

(async()=>{
  const home=mkdtempSync(join(tmpdir(),'eodiseo-depart-'));
  mkdirSync(join(home,'Library/Application Support/Firefox'),{recursive:true});
  const engine=process.argv[2]||'chromium';
  const browser=await engines[engine].launch({env:{...process.env,HOME:home,TMPDIR:home,CFFIXED_USER_HOME:home}});
  try{
    const page=await browser.newPage({viewport:{width:350,height:770},locale:'ko-KR',reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(8000);
    await page.goto(process.env.EODISEO_URL||pathToFileURL(join(__dirname,'../index.html')).href);
    const press=name=>page.getByRole('button',{name,exact:true}).click();
    const read=()=>page.textContent('.departure-result');
    const file=async selector=>{
      const [download]=await Promise.all([page.waitForEvent('download'),page.click(selector)]);
      return readFileSync(await download.path(),'utf8').replaceAll('\r\n ','');
    };
    await page.click('#exampleTrip');
    await page.click('#openPlanner');
    await page.fill('#planDate','2027-01-04');
    await page.fill('#meetingTime','14:00');
    await page.click('#planNext');
    await page.click('#makeCard');
    await page.click('.departure summary');
    await page.waitForSelector('.departure-result strong');
    assert.match(await read(),/13:50 KTX 하차 마감/);
    await page.selectOption('#departPerson','2');
    assert.match(await read(),/출발.*이동 [0-9]+분/);
    await page.fill('#departMinutes','43');
    assert.match(await read(),/13:07 출발/);
    const ics=await file('#departCalendar');
    assert.match(ics,/DTSTART:20270104T040700Z/);
    assert.match(ics,/DURATION:PT53M/);
    assert.match(ics,/SUMMARY:출발 · 서울역/);
    assert.doesNotMatch(ics,/홍대입구|대전|부산|KTX/);
    const shared=await file('#calendarFile');
    assert.match(shared,/DTSTART:20270104T050000Z/);
    assert.doesNotMatch(shared,/13:07|홍대입구|대전|부산|KTX/);
    if(process.env.EODISEO_SHOTS) {
      await page.locator('.departure').evaluate(el=>el.scrollIntoView({block:'center'}));
      await page.screenshot({path:join(process.env.EODISEO_SHOTS,'departure.png')});
    }
    await page.selectOption('#departPerson','0');
    assert.equal(await page.inputValue('#departMinutes'),'');
    await page.selectOption('#departPerson','2');
    assert.equal(await page.inputValue('#departMinutes'),'43');
    await page.fill('#departBuffer','181');
    assert.ok(await page.isDisabled('#departCalendar'));
    await page.fill('#departBuffer','0');
    await page.fill('#departMinutes','841');
    assert.ok(await page.isDisabled('#departCalendar'));
    assert.match(await read(),/전날/);
    assert.ok(await page.evaluate(()=>document.querySelector('#planner').scrollWidth<=document.querySelector('#planner').clientWidth+1));
    await press('모임 저장');
    await press('보관함에 저장');
    await page.reload();
    await page.click('#saved');
    await press('모임');
    await press('약속 카드');
    await page.click('.departure summary');
    await page.waitForSelector('.departure-result p');
    assert.ok(await page.isDisabled('#departCalendar'));
    await page.fill('#departMinutes','30');
    assert.match(await read(),/13:20 출발/);
    await page.click('#planner .close');
    await page.evaluate(()=>{
      const date='2027-01-04', find=name=>groups.station.find(p=>p.name===name).id;
      const me={name:'은',place:find('부산역'),windows:[{date,ready:835,transport:{mode:'KTX',arrival:find('서울역')}}]};
      Planner.final({date,me,members:[me,{name:'다른 친구',place:find('홍대입구역')}],title:'역 모임',
        final:{at:840,place:find('서울역'),stops:[]}});
    });
    await page.click('.departure summary');
    await page.waitForSelector('.departure-result strong');
    assert.equal(await page.locator('#departPerson').count(),0);
    assert.match(await read(),/13:50 KTX 하차 마감.*5분이 부족/);
    assert.ok(await page.isDisabled('#departCalendar'));
    await page.fill('#departBuffer','5');
    assert.match(await read(),/13:55 KTX 하차 마감/);
    assert.ok(await page.isEnabled('#departCalendar'));
    assert.doesNotMatch(await page.textContent('.departure'),/다른 친구|홍대입구역|부산역/);
    assert.deepEqual(errors,[]);
    console.log('PASS',engine,'개인별 출발·하차, 캘린더 시각 및 비공개, 보관함 직접 입력');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
