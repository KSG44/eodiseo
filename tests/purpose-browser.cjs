'use strict';

const assert=require('node:assert/strict');
const {mkdtempSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {labels}=require('../purpose.js');

(async()=>{
  const home=mkdtempSync(resolve(tmpdir(),'eodiseo-purpose-'));
  const browser=await chromium.launch({env:{...process.env,HOME:home,CFFIXED_USER_HOME:home,TMPDIR:home}});
  try{
    const page=await browser.newPage({viewport:{width:375,height:760},locale:'ko-KR'});
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(pathToFileURL(resolve(__dirname,'../index.html')).href);
    await page.waitForSelector('#submit:enabled');
    await page.click('#reset');
    await page.selectOption('#purpose','shopping');
    await page.click('#submit');
    assert.equal(await page.inputValue('#purpose'),'shopping');
    const top=()=>page.locator('.selected .place-summary strong').textContent();
    const tops=new Set();
    for(const key of Object.keys(labels)){
      await page.selectOption('#purpose',key);
      tops.add(await top());
      assert.match(await page.textContent('.rank-facts'),/평균/);
      assert.ok((await page.textContent('#explanation')).includes(labels[key]));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    }
    assert.ok(tops.size>1);
    await page.selectOption('#purpose','');
    await page.selectOption('#order','fast');
    assert.match(await page.textContent('.rank-facts'),/예상 평균/);
    await page.click('#edit');
    await page.click('#reset');
    assert.equal(await page.inputValue('#purpose'),'');
    await page.click('#exampleTrip');
    await page.selectOption('#purpose','visitors');
    assert.match(await page.textContent('.rank-facts'),/내린 곳부터/);
    assert.equal(await top(),'서울역');
    assert.deepEqual(errors,[]);
    console.log('PASS mobile, all eight purposes, travel summaries and reset');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
