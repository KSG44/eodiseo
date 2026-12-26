'use strict';

const Day=(()=>{
  const localSteps=new Map();
  function stage(steps,now,manual){
    if(Number.isInteger(manual)) return Math.min(manual,steps.length);
    let active=-1;
    for(const step of steps){
      if(step.arrive==null || now<step.arrive) break;
      active++;
    }
    const last=steps.at(-1);
    return last.stay && last.leave!=null && last.leave<=now?steps.length:active;
  }
  const minute=()=>Math.floor((Date.now()+9*3600000)/60000)%1440;
  function statusFor(m){
    let steps;
    return ()=>{
      const now=minute(), manual=localSteps.get(m.id);
      if(manual==null && now<m.at) return '집결 예정';
      steps??=Timeline.calculate(m,0,undefined,null).rows;
      const i=stage(steps,now,manual);
      if(i<0) return '집결 예정';
      if(i===steps.length) return '일정 완료';
      if(steps[i+1] && manual==null && steps[i].leave!=null && steps[i].leave<=now)
        return '이동 중 · '+steps[i+1].place.name;
      return '지금 · '+steps[i].place.name;
    };
  }
  function render(m,{room,move,prep,openBills}={}){
    const box=element('section',room?'day-card confirmed':'day-card');
    const steps=Timeline.calculate(m,0,undefined,null).rows;
    const name=i=>i===0?[m.place.name,Rendezvous.label(m.place,m.point)].filter(Boolean).join(' · '):steps[i].place.name;
    const summary=element('div','section-row'), main=element('div','day-now'), actions=element('div','day-actions');
    summary.append(element('b','','오늘의 일정'));
    if(!room) summary.append(element('span','',m.count+'명'));
    if(prep){
      const pack=UI.button('',prep,'day-pack');
      pack.id='dayPack';
      summary.append(pack);
    }
    const progress=element('progress');
    progress.setAttribute('aria-label','완료한 일정');
    progress.max=steps.length;
    const list=element('details','day-path');
    list.append(element('summary','','전체 순서 · '+steps.length+'곳'));
    const lines=steps.map((step,i)=>{
      const line=element('div');
      line.append(element('time','',step.arrive==null?'미정':TimeUI.clock(step.arrive)),element('span','',name(i)),element('small'));
      list.append(line);
      return line;
    });
    box.append(summary,progress,main,actions,list);
    function change(value){
      if(room) return move(value);
      if(value==null) localSteps.delete(m.id);else localSteps.set(m.id,value);
      draw();
      Library.todayStrip();
    }
    let last;
    function draw(){
      const manual=room?room.courseStep:localSteps.get(m.id);
      const now=minute();
      const index=stage(steps,now,manual);
      const moving=manual==null && !!steps[index+1] && steps[index]?.leave!=null && steps[index].leave<=now;
      const stamp=[index,manual,moving].join('/');
      if(stamp===last) return;
      last=stamp;
      const done=index===steps.length;
      const next=steps[index+1];
      progress.value=Math.max(0,moving?index+1:index);
      const label=manual!=null?(room?'방장 지정':'이 탭에서 지정'):'예정 시각 기준';
      const heading=done?'오늘 일정 완료':index<0?TimeUI.clock(m.at)+' · '+m.place.name:
        moving?'이동 중 · '+name(index+1):'지금 · '+name(index);
      main.replaceChildren(element('small','',(index<0?'집결 예정':label)+' · '+progress.value+'/'+steps.length+' 완료'),
        element('strong','',heading));
      if(index<0){
        const point=Rendezvous.label(m.place,m.point);
        if(point) main.append(element('span','',point));
      }else if(next){
        const leg=next.leg;
        const duration=leg?(leg.mode==='walk'?'도보 ':'이동 ')+TimeUI.duration(leg.minutes):'이동 시간 미정';
        const eta=next.arrive!=null?' · '+TimeUI.clock(next.arrive)+' 도착 예정':'';
        main.append(element('span','',duration+(moving?'':' · '+name(index+1))+eta));
      }
      lines.forEach((line,i)=>{
        line.classList.toggle('current',i===index && !moving);
        line.lastChild.textContent=i<progress.value?'완료':i===index?'현재':i===index+1?'다음':'예정';
      });
      actions.replaceChildren();
      if(!done){
        const link=element('a','outline','길찾기');
        link.href=Rendezvous.directions((next||steps[index]).place);
        link.target='_blank'; link.rel='noreferrer';
        actions.append(link);
        if(move || !room){
          const advance=UI.button(index<0?'일정 시작':next?'다음 일정으로':'일정 마치기',()=>change(index+1),'primary');
          advance.id=room?'nextStop':'archiveNextStop';
          actions.append(advance);
        }
      }else if(openBills) actions.append(UI.button('정산 열기',openBills,'primary'));
      if(move || !room){
        if(index>0) actions.append(UI.button('이전 일정',()=>change(index-1),'text-action'));
        if(manual!=null) actions.append(UI.button('자동으로',()=>change(null),'text-action'));
      }
    }
    box.activeStep=()=>Math.max(0,stage(steps,minute(),room?.courseStep));
    box.refreshDay=draw;
    draw();
    return box;
  }
  return {render,statusFor,stage,minute};
})();
if(typeof module!=='undefined') module.exports=Day;
