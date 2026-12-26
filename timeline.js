'use strict';

const Timeline=((spots,home)=>{
  const segment=(from,to)=>(from.pinKey??from.id)+'/'+to.id;

  function travel(from,to,ready,when) {
    if(ready>=1440) {
      const date=new Date(when.value+'T00:00:00Z');
      date.setUTCDate(date.getUTCDate()+Math.floor(ready/1440));
      when={value:date.toISOString().slice(0,10),holiday:false};
    }
    return TimeUI.lookup({place:from,ready:ready%1440},false,when)(to);
  }

  function calculate(model,delay=0,route=travel,returns=model.people?.length?home.summary(model.people,model.when,spots.end(model)):null) {
    const start=model.at+delay;
    let finish=start, moving=0, stay=0;
    const rows=[spots.start(model),...model.stops].map((place,i,path)=>{
      let leg;
      if(i) {
        const from=path[i-1];
        const minutes=model.rides?.get(segment(from,place));
        if(minutes!=null) leg={minutes,mode:'manual'};
        else if(finish!=null) leg=route(from,place,finish,model.when);
        if(leg && finish!=null) {
          finish+=leg.minutes;
          moving+=leg.minutes;
        } else finish=null;
      }
      const arrive=finish;
      const dwell=model.stays?.get(place.id)??0;
      stay+=dwell;
      if(finish!=null) finish+=dwell;
      return {place,leg,arrive,stay:dwell,leave:finish};
    });
    const missingArrival=!!model.answer?.missing?.length;
    const missing=missingArrival || finish==null || !!returns?.missing;
    const cutoff=missing?null:returns?.latest;
    const available=cutoff==null?null:Math.max(0,cutoff-start-moving);
    const slack=cutoff==null?null:cutoff-finish;
    return {rows,start,finish,stay,travel:finish==null?null:moving,available,slack,missing,missingArrival};
  }

  function reductions({rows,slack}) {
    const cuts=[];
    let need=-slack;
    for(let i=rows.length-1;i>=0 && need>0;i--) {
      const minutes=Math.min(rows[i].stay,need);
      if(minutes) cuts.push({place:rows[i].place,minutes,index:i});
      need-=minutes;
    }
    return need>0?[]:cuts;
  }

  const clock=m=>m<2880?TimeUI.clock(m):Math.floor(m/1440)+'일 뒤 '+TimeUI.clock(m%1440);
  const range=row=>row.arrive==null?'시각 미정':clock(row.arrive)+(row.stay?' → '+clock(row.leave):' 도착');

  function report(box,result,apply) {
    const {duration}=TimeUI;
    const {finish,stay,travel,available,slack,missing}=result;
    box.classList.toggle('needs-check',missing || slack<0);
    const title=finish==null?'이동 시간 확인 필요':clock(finish)+' 일정 종료';
    const total='체류 '+duration(stay)+(travel!=null?' · 이동 '+duration(travel):'');
    box.replaceChildren(element('strong','',title),element('span','',total));
    if(missing) {
      if(result.missingArrival) box.append(element('p','','시간 조율에서 합류까지의 이동 시간을 확인하세요.'));
      if(finish==null) box.append(element('p','','확인이 필요한 구간에 이동 시간을 입력하세요.'));
      else if(!result.missingArrival) box.append(element('p','','귀가 경로를 확인해야 여유 시간을 계산할 수 있어요.'));
    } else if(available!=null) {
      const note=slack<0?-slack+'분 부족':slack?duration(slack)+' 여유':'마감에 맞춰 출발';
      box.append(element('p','','체류 가능 '+duration(available)+' · '+note));
      if(slack<0) {
        const cuts=reductions(result);
        if(cuts.length) {
          const changes=cuts.map(c=>c.place.name+' '+c.minutes+'분').join(', ');
          box.append(element('p','','체류 시간 조정 제안 · '+changes+' 단축'));
          if(apply) box.append(UI.button('줄이고 다시 계산',()=>apply(cuts),'text-action'));
        } else box.append(element('p','','이동 시간을 줄이거나 더 일찍 만나 보세요.'));
      }
    }
  }

  function regroup(model,delay,waiting,route=travel,returns) {
    if(!model.stops.length || !delay || waiting.finish==null) return null;
    const base=calculate(model,0,route,returns);
    if(base.finish==null) return null;
    const from=base.rows[0].place;
    const ready=model.at+delay;
    let best=null;
    for(const row of base.rows.slice(1)) {
      const {place,arrive,leave}=row;
      const manual=model.rides?.get(segment(from,place));
      const minutes=manual??route(from,place,ready,model.when)?.minutes;
      if(minutes==null) continue;
      const meet=Math.max(arrive,ready+minutes);
      const hold=Math.max(0,meet-leave);
      if(hold>=delay) continue;
      let plan=base;
      if(hold) {
        const stays=new Map(model.stays);
        stays.set(place.id,row.stay+hold);
        plan=calculate({...model,stays},0,route,returns);
      }
      if(plan.finish==null || meet>=plan.finish || plan.finish>=waiting.finish) continue;
      if(!best || plan.finish<best.finish) best={place,meet,hold,minutes,finish:plan.finish,
        slack:plan.slack,saved:waiting.finish-plan.finish};
      if(!hold) break;
    }
    return best;
  }

  function joinPanel(m,delay,waiting) {
    const route=regroup(m,delay,waiting);
    if(!route) return UI.hint('확인된 경로로는 따로 합류해도 일찍 마치기 어려워요. 이동 시간을 확인해 주세요.');
    const {place,meet,hold,minutes,finish,slack,saved}=route;
    const box=element('div','join-next');
    const at=clock(meet);
    const line=element('strong','',place.name+'에서 '+at+' 합류');
    box.append(line,UI.hint('기다렸다 출발 · 대기 '+delay+'분 · '+clock(waiting.finish)+' 종료'),
      UI.hint('먼저 이동 · 추가 대기 '+hold+'분 · '+clock(finish)+' 종료'),
      element('b','',saved+'분 일찍 마쳐요'+(slack==null?'':slack<0?' · 귀가까지 '+(-slack)+'분 부족':' · 귀가 여유 '+slack+'분')),
      UI.hint('늦는 친구가 '+clock(m.at+delay)+'에 원래 만남 지점에서 바로 이동하는 경우예요. 이동은 약 '+minutes+'분이고 앞 일정은 건너뛰어요.'));
    const message='먼저 이동할게요. '+at+'에 '+place.name+'에서 만나요.\n'+urlOf(place);
    const copy=UI.button('합류 안내 복사',async()=>{
      try {await navigator.clipboard.writeText(message);copy.textContent='복사했어요';}
      catch {
        const field=element('textarea');
        field.readOnly=true;field.value=message;field.setAttribute('aria-label','합류 안내');
        copy.replaceWith(field);field.focus();field.select();
      }
    },'outline');
    const link=element('a','outline','길찾기');
    link.href=spots.directions(place);
    link.target='_blank';link.rel='noreferrer';
    box.append(UI.pair(link,copy));
    return box;
  }

  function preview(model,delay=0) {
    const result=calculate(model,delay);
    const box=element('section','pace-preview');
    const summary=element('div','pace-total');
    report(summary,result);
    box.append(summary);
    result.rows.forEach((row,i)=>{
      const {place,leg,stay}=row;
      const item=element('div','pace-line');
      item.append(element('strong','',place.name),element('span','',range(row)));
      const details=[];
      if(i) details.push(leg?Transit.modes[leg.mode]+' 이동 '+leg.minutes+'분':'이동 시간 확인 필요');
      if(stay) details.push('체류 '+TimeUI.duration(stay));
      if(details.length) item.append(element('small','',details.join(' · ')));
      box.append(item);
    });
    if(delay && model.stops.length && model.canSplit) box.append(joinPanel(model,delay,result));
    return box;
  }

  function editor(model,timeline,summary) {
    model.stays??=new Map();
    model.rides??=new Map();
    let timer;
    function minutes(id,label,map,key) {
      const input=UI.input(id,'number',map.get(key)??'');
      input.min='0';
      input.max='1439';
      input.inputMode='numeric';
      input.setAttribute('aria-label',label+'(분)');
      input.oninput=()=>{
        clearTimeout(timer);
        const bad=!input.validity.valid;
        input.setAttribute('aria-invalid',String(bad));
        if(bad) {
          summary.classList.add('needs-check');
          summary.textContent='시간은 0~1439분 사이의 정수로 입력하세요.';
          return;
        }
        summary.querySelector('button')?.remove();
        if(input.value==='') map.delete(key);
        else map.set(key,input.valueAsNumber);
        timer=setTimeout(()=>{if(fields[0].stay.isConnected) draw();},160);
      };
      input.onblur=()=>{
        if(!input.validity.valid) {
          input.value=map.get(key)??'';
          input.removeAttribute('aria-invalid');
          draw();
        }
      };
      return input;
    }
    const path=[spots.start(model),...model.stops];
    const fields=[...timeline.querySelectorAll('.waypoint')].map((item,i)=>{
      const place=path[i];
      const stay=minutes('stay'+i,place.name+' 체류 시간',model.stays,place.id);
      stay.placeholder='0';
      const times=element('span');
      const line=element('label','stay-row');
      line.append(times,'체류',stay,'분');
      item.append(line);
      if(!i) return {stay,times};
      const from=path[i-1];
      const key=segment(from,place);
      const ride=minutes('ride'+i,from.name+'에서 '+place.name+'까지 이동 시간',model.rides,key);
      const mode=element('span');
      const reset=UI.button('자동',()=>{
        model.rides.delete(key);
        ride.value='';
        draw();
        ride.focus();
      },'text-action');
      reset.setAttribute('aria-label',place.name+'까지 이동 시간 자동 계산');
      const row=element('div','ride-row');
      row.append(mode,reset,ride,'분');
      item.before(row);
      return {stay,times,ride,mode,reset};
    });
    function draw() {
      clearTimeout(timer);
      const result=calculate(model);
      result.rows.forEach((row,i)=>{
        const {times,mode,ride,reset}=fields[i];
        times.textContent=range(row);
        if(!i) return;
        const {leg}=row;
        mode.textContent='이동 · '+(leg?Transit.modes[leg.mode]:result.rows[i-1].leave==null?'이전 구간 미정':'확인 필요');
        reset.hidden=leg?.mode!=='manual';
        ride.placeholder=leg?String(leg.minutes):'입력';
      });
      report(summary,result,cuts=>{
        for(const {index,minutes,place} of cuts) {
          const next=result.rows[index].stay-minutes;
          model.stays.set(place.id,next);
          fields[index].stay.value=next;
        }
        draw();
        fields[cuts[0].index].stay.focus();
      });
    }
    model.onTimingChange=()=>{if(summary.isConnected) draw();};
    draw();
  }
  return {segment,calculate,reductions,regroup,preview,editor};
})(...(typeof module==='undefined'?[Rendezvous,Homebound]:[require('./rendezvous.js'),require('./homebound.js')]));
if(typeof module!=='undefined') module.exports=Timeline;
