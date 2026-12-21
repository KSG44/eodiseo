'use strict';

const assert=require('node:assert/strict');
const {once}=require('node:events');
const {mkdirSync,mkdtempSync,readFileSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const playwright=require('playwright');
const {createServer}=require('../server.cjs');

(async()=>{
  const home=mkdtempSync(join(tmpdir(),'eodiseo-spot-'));
  mkdirSync(join(home,'Library/Application Support/Firefox'),{recursive:true});
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  const root='http://127.0.0.1:'+server.address().port;
  let browser;
  try {
    browser=await playwright[process.argv[2] || 'chromium'].launch({env:{...process.env,HOME:home,CFFIXED_USER_HOME:home,TMPDIR:home}});
    const page=await browser.newPage({locale:'ko-KR',viewport:{width:360,height:740},hasTouch:true,reducedMotion:'reduce'});
    const errors=[];
    page.setDefaultTimeout(7500);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}});
      const write=CanvasRenderingContext2D.prototype.fillText;
      window.ticketText=[];
      CanvasRenderingContext2D.prototype.fillText=function(...args){
        if(this.canvas.classList.contains('ticket')) {
          window.ticketText.push(args[0]);
          if(/^\d{1,2}:\d{2}$/.test(args[0])) window.ticketTimeColor=this.fillStyle;
        }
        return write.apply(this,args);
      };
    });
    const check=async name=>{
      assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('html,dialog[open],#planBody')].filter(node=>
        node.scrollWidth>node.clientWidth+1).map(node=>node.id||node.tagName)),[],name);
      if(process.env.EODISEO_SHOTS) await page.screenshot({path:join(process.env.EODISEO_SHOTS,name+'.png')});
    };
    const center=()=>page.evaluate(()=>{
      const {lat,lon}=EodiseoMap.center();
      return {lat:+lat.toFixed(6),lon:+lon.toFixed(6)};
    });
    await page.goto(root);
    await page.waitForSelector('#boot',{state:'hidden'});
    await page.click('#exampleTrip');
    const brand=await page.locator('#openPlanner').evaluate(el=>getComputedStyle(el).backgroundColor);
    assert.equal(brand,'rgb(57, 103, 71)');
    assert.equal(await page.locator('.destination .pin-shape').evaluate(el=>getComputedStyle(el).color),brand);
    await page.click('#openPlanner');
    await page.click('#planNext');
    await page.click('#recommendedSpot');
    const recommendation=await page.inputValue('#spotLabel');
    assert.match(recommendation,/2층.*트래블센터/);
    await page.click('#viewCourse');
    assert.match(await page.textContent('#routeLength'),/트래블센터.*장소 중심/);
    assert.equal(await page.textContent('.destination .pin-text span'),'서울역');
    await page.click('#returnPlan');

    await page.click('#pickSpot');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'base');
    const venue=await center();
    await page.keyboard.press('ArrowLeft');
    assert.notDeepEqual(await center(),venue);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#planner[open]');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'pickSpot');
    assert.equal(await page.inputValue('#spotLabel'),recommendation);
    assert.match(await page.textContent('#spotNote'),/중심이 표시/);

    await page.click('#clearSpot');
    const label='개찰구 밖 안내판 앞 #2 / 3번 출구 쪽';
    await page.fill('#spotLabel',label);
    await page.tap('#pickSpot');
    assert.equal(await page.textContent('.destination .pin-text span'),'여기서 만나요');
    for(let i=0;i<6;i++) await page.keyboard.press('ArrowRight');
    await page.click('#confirmPick');
    await page.waitForSelector('#pickBar');
    assert.match(await page.textContent('#pickBar p'),/너무 멀어요.*2km/);
    await page.click('#cancelPick');
    await page.tap('#pickSpot');
    assert.deepEqual(await center(),venue);
    await page.tap('#base',{position:{x:225,y:313}});
    const pin=await center();
    assert.notDeepEqual(pin,venue);
    await check('spot-map');
    await page.tap('#confirmPick');
    assert.match(await page.textContent('#spotNote'),/직접 찍은 핀/);
    await page.fill('#spotLabel','새 안내판');
    assert.match(await page.textContent('.waypoint:first-child a'),/새 안내판/);
    await page.fill('#spotLabel',label);
    await check('spot-editor');
    await page.click('#pickSpot');
    assert.deepEqual(await center(),pin);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await page.click('#viewCourse');
    assert.equal(await page.textContent('.destination .pin-text span'),label);
    assert.match(await page.textContent('#routeLength'),/직접 찍은 핀/);
    await page.waitForFunction(()=>document.querySelectorAll('#connections path').length===2 && document.querySelector('.destination').style.left);
    await page.waitForFunction(()=>document.querySelector('#base').getContext('2d').getImageData(0,0,1,1).data[3]===255);
    await check('spot-course');
    await page.click('#returnPlan');
    await page.click('#makeCard');
    await check('spot-card');
    const coords=pin.lat+', '+pin.lon;
    const alt=await page.getAttribute('.ticket','aria-label');
    assert.ok(alt.includes('서울역') && alt.includes(label) && alt.includes(coords));
    assert.ok(!alt.includes(recommendation));
    const drawn=await page.evaluate(()=>window.ticketText.join(''));
    assert.equal(await page.evaluate(()=>window.ticketTimeColor),'#396747');
    assert.ok(drawn.includes(coords));
    assert.ok(drawn.replaceAll(' ','').includes(label.replaceAll(' ','')));
    await page.click('#copyPlan');
    const copied=await page.evaluate(()=>window.copied);
    assert.ok(copied.includes(label));
    const href=await page.getAttribute('.shared-places a','href');
    assert.ok(href.endsWith(encodeURIComponent(label)+','+pin.lat+','+pin.lon));
    assert.ok(copied.includes(href));
    const download=page.waitForEvent('download');
    await page.click('#saveCard');
    const file=readFileSync(await (await download).path());
    assert.equal(file.subarray(1,4).toString(),'PNG');
    await page.evaluate(spot=>{
      const place=groups.station.find(p=>p.name==='서울역' && p.area.startsWith('서울 '));
      const panel=Rendezvous.render(place,spot);
      panel.id='spotCheck';
      document.querySelector('#planBody').append(panel);
    },{...pin,label});
    await page.click('#spotCheck summary');
    await page.click('#spotCheck .point-copy');
    assert.equal(await page.getAttribute('#spotCheck .point-actions a','href'),href.replace('/map/','/to/'));
    assert.equal(await page.evaluate(()=>window.copied),'서울역 · '+label+'\n'+href);
    await page.click('#planner .close');
    await page.locator('.selected .actions .primary').click();
    assert.ok((await page.inputValue('#shareText')).includes(href));
    await page.click('#share .close');
    await page.click('#openPlanner');
    await page.fill('#ready0','17:50');
    await page.fill('#meetingTime','17:50');
    assert.equal(await page.isDisabled('#planNext'),true);
    assert.deepEqual(errors,[]);
    console.log('만날 지점 선택, 키보드 취소, 2km 범위, 지도·카드·복사·PNG 확인');
  } finally {
    await browser?.close();
    server.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
