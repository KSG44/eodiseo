'use strict';
const assert=require('node:assert/strict');
const {mkdtempSync,mkdirSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const engines=require('playwright');

(async()=>{
  const home=mkdtempSync(join(tmpdir(),'eodiseo-bills-'));
  mkdirSync(join(home,'Library/Application Support/Firefox'),{recursive:true});
  const engine=process.argv[2]||'chromium';
  const browser=await engines[engine].launch({env:{...process.env,HOME:home,TMPDIR:home,CFFIXED_USER_HOME:home}});
  try {
    const page=await browser.newPage({locale:'ko-KR',viewport:{width:360,height:780},reducedMotion:'reduce'});
    page.setDefaultTimeout(8500);
    const errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copied=text;}}}));
    await page.goto(process.env.EODISEO_URL||pathToFileURL(join(__dirname,'../index.html')).href);
    await page.click('#exampleTrip');
    await page.click('#openPlanner');
    await page.click('#planNext');
    await page.click('#makeCard');
    const shared=await page.getAttribute('.ticket','aria-label');
    const press=name=>page.getByRole('button',{name,exact:true}).click();
    const add=async(label,n,payer)=>{
      await page.fill('#billLabel',label);
      await page.fill('#billAmount',n);
      await page.selectOption('#billPayer',payer);
      await page.click('#billSave');
    };
    page.on('request',r=>{if(r.url().startsWith('http')) requests.push(r.url())});
    await page.click('.settlement > summary');
    await page.click('.bill-roster summary');
    for(const [i,name] of ['다현','윤호','지민'].entries()) await page.fill('#billName'+i,name);
    await press('이름 적용');
    await add('식사','1,02','0');
    assert.match(await page.textContent('.bill-form .hint'),/정수/);
    await add('식사','10,001','0');
    await page.uncheck('#split0');
    await add('카페','6000','1');
    await page.click('#billCopy');
    const text=await page.evaluate(()=>window.copied);
    assert.match(text,/총 16,001원.*윤호 → 다현\s+334원.*지민 → 다현\s+6,333원/s);
    assert.doesNotMatch(text,/부산|대전|홍대|https/);
    assert.equal(await page.getAttribute('.ticket','aria-label'),shared);
    assert.equal(await page.evaluate(()=>localStorage.getItem('eodiseo.library.v1')?.includes('다현')??false),false);
    assert.ok(await page.evaluate(()=>['.settlement','#planner'].every(sel=>{
      const el=document.querySelector(sel);
      return el.scrollWidth<=el.clientWidth+1;
    })));
    if(process.env.EODISEO_SHOTS){
      await page.locator('.settlement').evaluate(el=>el.scrollIntoView({block:'center'}));
      await page.screenshot({path:join(process.env.EODISEO_SHOTS,'bill.png')});
    }
    await page.locator('.bill-row').last().getByText('수정',{exact:true}).click();
    assert.ok(!await page.isChecked('#split0'));
    await page.fill('#billAmount','999');
    await page.click('#billSave');
    assert.match(await page.textContent('.bill-result'),/11,000원/);
    await page.locator('.bill-row').first().getByText('삭제',{exact:true}).click();
    assert.match(await page.textContent('.bill-result'),/999원/);
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
    await page.click('#billCopy');
    assert.match(await page.inputValue('.bill-result textarea'),/지민 → 윤호\s+499원/);
    assert.deepEqual(requests,[]);
    await page.click('#planner .close');
    await page.click('#openPlanner');
    await page.click('#planNext');
    await page.click('#makeCard');
    assert.match(await page.textContent('.settlement > summary'),/999원/);
    const next=await page.evaluate(()=>{
      const previous=Settlement.forMembers(null,[{name:'수아'},{name:'민지'}]);
      previous.items.push({amount:12000,label:'점심',payer:0,people:[0,1]});
      const ledger=Settlement.forMembers(previous,[{name:'민지'},{name:'혜영'}]);
      const view=Settlement.render({ledger,title:'일요일'});
      const checks=()=>[...view.querySelectorAll('input[type=checkbox]')].map(el=>el.checked);
      const state={payer:view.querySelector('select').value,checked:checks()};
      view.querySelector('.bill-row button').click();
      return {...state,historical:checks()};
    });
    assert.deepEqual(next,{payer:'1',checked:[false,true,true],historical:[true,true,false]});
    assert.deepEqual(errors,[]);
    console.log('PASS',engine,'부분 정산, 복사와 직접 복사, 수정·삭제, 카드 분리, 외부 요청 없음');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
