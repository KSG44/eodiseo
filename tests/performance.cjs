'use strict';

const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {mkdtempSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join,resolve}=require('node:path');
const {pathToFileURL}=require('node:url');

async function sample(browser,path,trace){
  const p=await browser.newPage({viewport:{width:390,height:844},locale:'ko-KR',reducedMotion:'reduce'});
  const issues=[];
  p.on('pageerror',err=>issues.push(err.message));
  await p.clock.setFixedTime(new Date('2027-01-04T12:55:00+09:00'));
  await p.goto(pathToFileURL(resolve(path,'index.html')).href);
  await p.waitForSelector('#boot',{state:'hidden',timeout:10000});
  const result=await p.evaluate(async trace=>{
    const times={}, evidence={places:places.length};
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const start=performance.now.bind(performance);
    async function timed(name,action){
      await frame();
      const before=start();
      action();
      times[name]=start()-before;
      await frame();
      times[name+'Frame']=start()-before;
    }
    let searches=0,routes=0;
    if(trace){
      const search=Meet.search, calculate=Timeline.calculate;
      Meet.search=(...args)=>{
        const t=start(),result=search(...args);
        evidence.searchMs??=start()-t;
        searches++;
        return result;
      };
      Timeline.calculate=(...args)=>{routes++;return calculate(...args);};
    }
    const input=document.querySelector('#fields input');
    input.focus();
    const type=value=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));};
    const options=()=>[...document.querySelectorAll('#options [role=option]')].map(el=>el.textContent);
    await timed('first',()=>type('서'));
    evidence.first=options();
    if(trace) evidence.searches=searches;
    await timed('next',()=>type('서울역'));
    evidence.next=options();
    const stations=['서울역','시청역','종각역','종로3가역','종로5가역','동대문역','신설동역'].map(name=>
      groups.station.find(p=>p.name===name && p.area.startsWith('서울 ')));
    const [place,...stops]=stations.map(p=>[p.id,idOf(p)]);
    const plans=Array.from({length:20},(_,i)=>({id:i+1,name:'점검 '+i,event:{date:TimeUI.today(),place,stops,at:600+i,count:3}}));
    const strip=()=>[...document.querySelectorAll('.today-button')].map(b=>b.textContent);
    await timed('todayFirst',()=>Library.todayStrip({plans}));
    evidence.initial=strip();
    routes=0;
    await timed('todayRepeat',()=>Library.todayStrip({plans:structuredClone(plans)}));
    evidence.repeat=strip();
    if(trace) evidence.routes=routes;
    plans[0].event.at=1380;
    Library.todayStrip({plans});
    evidence.changed=strip();
    return {evidence,times};
  },trace);
  await p.close();
  assert.deepEqual(issues,[]);
  const {evidence:e}=result;
  assert.ok(e.first.length>0 && e.next[0].includes('서울역'));
  assert.equal(e.initial.length,20);
  assert.deepEqual(e.initial,e.repeat);
  assert.notDeepEqual(e.initial,e.changed);
  return result;
}

(async()=>{
  const paths=process.argv.slice(2);
  if(!paths.length) paths.push('.build/public');
  const home=mkdtempSync(join(tmpdir(),'eodiseo-perf-'));
  const browser=await chromium.launch({env:{...process.env,HOME:home,TMPDIR:home,CFFIXED_USER_HOME:home}});
  try{
    const samples=paths.map(()=>[]);
    let expected;
    for(let i=-1;i<5;i++) for(const [j,path] of paths.entries()){
      const {times,evidence}=await sample(browser,path,i<0);
      if(i<0){
        const {places,searchMs,searches,routes}=evidence;
        console.log({path,places,searchMs,searches,routes});
        continue;
      }
      expected??=evidence;
      assert.deepEqual(evidence,expected);
      samples[j].push(times);
    }
    for(const [i,runs] of samples.entries()){
      console.log(paths[i],runs.length,'runs, milliseconds [min, median, max]');
      for(const key of Object.keys(runs[0])){
        const values=runs.map(r=>r[key]).sort((a,b)=>a-b);
        console.log(key,[values[0],values[2],values[4]].map(n=>n.toFixed(2)).join(' '));
      }
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
