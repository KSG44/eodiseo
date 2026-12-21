'use strict';

const Homebound=((schedule)=>{
  const routes=new WeakMap();
  const stopKey=stop=>stop.pinKey??stop.id;
  function manualTime(trip,stop) {
    const key=stopKey(stop);
    return trip?.manualByStop?.get(key)??(trip?.manualFrom===key?trip.manualMinutes:undefined);
  }
  function lookup(trip,when) {
    const key=[trip.station,trip.departure,trip.buffer,when.value,when.holiday].join('/');
    if(routes.get(trip)?.key!==key) {
      routes.set(trip,{key,route:TimeUI.arriveBy(places[trip.station],trip.departure-trip.buffer,when)});
    }
    return routes.get(trip).route;
  }
  function summary(people,when,stop,find=lookup) {
    const entries=[];
    let latest=null, missing=false, short=false;
    people.forEach(({nick,returnTrip:trip},i)=>{
      if(!trip) return;
      const minutes=manualTime(trip,stop);
      const leg=minutes!=null ? {mode:'manual',minutes} : find(trip,when)(stop);
      const leave=leg ? trip.departure-trip.buffer-leg.minutes : null;
      entries.push({nick,i,trip,leg,leave});
      if(leave==null) missing=true;
      else {
        latest=latest==null?leave:Math.min(latest,leave);
        if(leave<(trip.endAt??0)) short=true;
      }
    });
    if(!entries.length) return null;
    const {endAt,wantedMinutes}=entries[0].trip;
    return {entries,stop,latest,missing,short,endAt,wantedMinutes};
  }

  function rank(items,people,when,lastStop,find=lookup,startAt) {
    if(!people.some(p=>p.returnTrip)) return items;
    const options=items.map(item=>{
      const stop=typeof lastStop==='function'?lastStop(item.place):lastStop;
      const returns=summary(people,when,stop||item.place,find);
      const answer=schedule.suggest(people,item.legs||[],startAt?.(item.place));
      returns.window=schedule.window(answer,returns);
      return {...item,returns};
    });
    const goal=options[0]?.returns;
    if(!goal?.wantedMinutes && goal?.endAt==null) return options;
    const score=({returns:r})=>{
      if(!goal.wantedMinutes) return r.short?2:r.missing?1:0;
      const w=r.window;
      if(w.status==='conflict') return 1441;
      if(w.status==='unknown') return 1440;
      if(r.endAt==null) return w.shortfall;
      return Math.max(w.shortfall,r.endAt-w.end,w.start-r.endAt);
    };
    return options.sort((a,b)=>Number(!!a.conflict)-Number(!!b.conflict)||score(a)-score(b));
  }

  function deadline(minute) {
    if(minute==null) return '시간 확인 필요';
    return minute<0 ? '당일 출발 어려움' : TimeUI.clock(minute)+'까지 출발';
  }
  function spanLabel(w) {
    if(w.status==='unknown') return '함께할 시간 · 이동 경로 확인 필요';
    if(w.status==='conflict') return '합류 또는 귀가 시간 조정 필요';
    const goal=w.shortfall==null?'':w.shortfall?' · '+w.shortfall+'분 부족':' · 목표 충족';
    return '함께 '+TimeUI.duration(w.minutes)+goal;
  }
  function compact(info) {
    if(info.window && info.wantedMinutes) {
      const w=info.window;
      return spanLabel(w)+(w.assumed && w.minutes!=null?' ('+TimeUI.clock(w.start)+' 가정)':'');
    }
    return info.missing ? '귀가 이동 시간 확인 필요' :
      '귀가 · '+deadline(info.latest)+(info.short && info.endAt!=null?' · '+(info.endAt-info.latest)+'분 부족':'');
  }
  function report(info,at=null,answer=null) {
    const {clock}=TimeUI;
    const wrap=element('section','return-report');
    const w=answer?schedule.window(answer,info):info.window;
    if(w) {
      const panel=element('div','shared-time');
      panel.append(element('strong',w.status==='ok'?'':'return-warning',spanLabel(w)));
      const range=w.minutes==null?'':clock(w.start)+(w.assumed?' 시작 가정':'')+' ~ '+clock(w.end)+' · ';
      panel.append(element('p','',range+'귀가편 '+w.known+'/'+w.total+'명 반영'));
      if(w.status==='unknown' && !info.missing) panel.append(element('p','','합류까지 걸리는 시간을 직접 입력해 주세요.'));
      wrap.append(panel);
    }
    const heading=element('strong','','귀가 · '+info.stop.name+'에서 출발');
    wrap.append(heading);
    const end=info.endAt;
    if(end!=null) {
      const wrong=at!=null && at>end;
      wrap.append(element('p',wrong?'return-warning':'','희망 종료 '+clock(end)+(wrong?' · 약속 시각보다 일러요.':'')));
    }
    for(const {nick,i,trip,leg,leave} of info.entries) {
      const line=element('div','return-person');
      const limit=Math.max(at??0,end??0);
      const warning=leave==null || limit>leave;
      const title=element('div');
      title.append(element('span','',(nick||letter(i))+' · '+places[trip.station].name+' '+clock(trip.departure)),
        element('b',warning?'return-warning':'',deadline(leave)));
      const text=leg ? Transit.modes[leg.mode]+' '+leg.minutes+'분 · 탑승 여유 '+trip.buffer+'분' :
        '경로를 확인할 수 없어요. 이동 시간을 직접 입력해 주세요.';
      line.append(title,element('p','',text));
      if(leave!=null && leave>=0 && leave<limit) {
        const label=at!=null && leave<at?'약속 시작 전 출발이 필요해요.':'희망 종료보다 '+(end-leave)+'분 일찍 떠나야 해요.';
        line.append(element('p','return-warning',label));
      }
      wrap.append(line);
    }
    return wrap;
  }

  function result(item,list) {
    const info=item.returns;
    const current=info.window;
    const wrap=report(info,current.start);
    const byTime=!!info.wantedMinutes;
    const value=({returns:r})=>byTime?r.window.minutes:r.missing?null:r.latest;
    const candidates=list.filter(o=>o!==item && !o.conflict && value(o)!=null && value(o)>=0 &&
      (!byTime || o.returns.window.assumed===current.assumed));
    const best=candidates.sort((a,b)=>value(b)-value(a))[0];
    if(best && (value(item)==null || value(best)>value(item))) {
      let description=info.missing?'귀가 시간을 확인할 수 있는 후보':'더 늦게 출발할 수 있는 후보';
      let text=deadline(best.returns.latest);
      if(byTime) {
        const later=best.returns.window.start-current.start;
        description=current.minutes==null?'함께할 시간을 확인할 수 있는 후보':
          later>0?later+'분 늦게 모여도 더 오래 만날 수 있어요.':'더 오래 만날 수 있는 후보';
        text=current.minutes==null?spanLabel(best.returns.window):TimeUI.duration(value(best)-current.minutes)+' 더 함께';
      }
      const b=UI.button(best.place.name+' · '+text,()=>selectResult(list.indexOf(best)),'return-alternative');
      b.insertAdjacentHTML('beforeend',icon('right'));
      wrap.append(element('p','',description),b);
    } else if(byTime && best && current.minutes>value(best)) {
      const delta=current.start-best.returns.window.start;
      const gain=TimeUI.duration(current.minutes-value(best));
      const comparison=delta>0?delta+'분 늦게 모여도 ':'';
      wrap.querySelector('.shared-time').append(element('p','',best.place.name+'보다 '+comparison+gain+' 더 함께할 수 있어요.'));
    }
    wrap.append(UI.button('귀가 조건 수정',editResult,'text-action'));
    return wrap;
  }

  function editResult() {
    const {place}=ranked[selected];
    open(rows,Planner.lastStop(place),TimeUI.date,()=>{
      refresh(false,place);
      const detail=$('.selected .return-report');
      if(detail) detail.scrollIntoView({block:'nearest'});
    },Together.reviewing());
  }

  function number(id,value,max) {
    const control=UI.input(id,'number',value);
    control.inputMode='numeric';
    control.min='0';
    control.max=String(max);
    return control;
  }

  function editor(id,trip,{stop,label='귀가 교통편 설정',locked=false,area=()=>region}={}) {
    const {input,field,pair}=UI;
    const wrap=element('div','return-editor');
    const enabled=input(id,'checkbox');
    enabled.checked=!!trip;
    enabled.disabled=locked;
    const toggle=element('label','check-label');
    toggle.append(enabled,label);
    const details=element('div','return-fields');
    wrap.append(toggle,details);
    let station, departure, buffer, manual;
    function expand(){
      details.hidden=!enabled.checked;
      if(!enabled.checked) {
        details.replaceChildren();
        station=null;
        return;
      }
      const hubs=()=>[...groups.station,...groups.terminal,...groups.airport];
      station=Together.searchBox('돌아갈 역·터미널·공항',hubs,places[trip?.station],
        ()=>Travel.arrivals(hubs(),'KTX',area()||'서울',{}));
      const query=station.wrap.querySelector('input');
      query.id=id+'Station';
      query.disabled=locked;
      departure=input(id+'Departure','time',trip ? TimeUI.clock(trip.departure):'');
      buffer=number(id+'Buffer',trip?.buffer??20,180);
      departure.disabled=buffer.disabled=locked;
      details.append(station.wrap,pair(field('표에 적힌 출발 시각',departure),field('탑승 여유(분)',buffer)));
      if(stop) {
        manual=number(id+'Minutes',manualTime(trip,stop)??'',1439);
        manual.placeholder='비워 두면 자동 계산';
        details.append(field(stop.name+'에서 이동 시간(분) · 선택',manual));
        for(const event of ['input','change']) query.addEventListener(event,()=>{manual.value='';});
      }
    }
    enabled.onchange=expand;
    expand();
    function read() {
      if(!enabled.checked) return;
      const target=station.place();
      if(!target) throw Error('검색 결과에서 돌아갈 역이나 터미널, 공항을 선택하세요.');
      if(!departure.value || !departure.validity.valid) throw Error('표에 적힌 출발 시각을 확인하세요.');
      if(!buffer.value || !buffer.validity.valid) throw Error('탑승 여유는 0~180분으로 입력하세요.');
      const next={station:target.id,departure:departure.valueAsNumber/60000,buffer:buffer.valueAsNumber};
      if(manual) {
        if(!manual.validity.valid) throw Error('직접 확인한 이동 시간은 0~1439분으로 입력하세요.');
        const times=new Map();
        if(trip?.station===next.station) {
          if(trip.manualMinutes!=null) times.set(trip.manualFrom,trip.manualMinutes);
          for(const [key,value] of trip.manualByStop||[]) times.set(key,value);
        }
        if(manual.value) times.set(stopKey(stop),manual.valueAsNumber);
        else times.delete(stopKey(stop));
        if(times.size) next.manualByStop=times;
      }
      return next;
    }
    return {wrap,read};
  }

  function open(people,stop,when,apply,locked) {
    const dialog=$('#returnEditor');
    const body=$('#returnBody');
    const end=people.find(p=>p.returnTrip?.endAt!=null)?.returnTrip.endAt;
    const endAt=UI.input('returnEnd','time',end==null?'':TimeUI.clock(end));
    const wanted=number('wantedMinutes',people.find(p=>p.returnTrip)?.returnTrip.wantedMinutes,1439);
    wanted.min='1';
    wanted.placeholder='예시 120';
    const note=UI.hint(when.value+' · '+stop.name+'에서 출발해요. 일정이 바뀌면 마지막 장소에서 다시 계산해요.');
    const endField=UI.field('희망 종료 시각',endAt);
    body.replaceChildren(note,people.length>1?UI.pair(UI.field('함께할 시간(분)',wanted),endField):endField);
    if(people.length>1) body.append(UI.hint('둘 다 선택 사항이에요. 귀가편을 비워 둔 사람은 시간 제한 없이 계산해요.'));
    const controls=people.map((person,i)=>{
      if(locked && !person.returnTrip) return null;
      const label=(person.nick||letter(i))+' · '+person.place.name;
      const control=editor('returnTrip'+i,person.returnTrip,{stop,label,locked});
      body.append(control.wrap);
      return control;
    });
    body.append(UI.hint('공개 시간표와 거리 등으로 계산한 예상 시각이에요. 실제 운행과 역 안 이동 시간을 확인하세요. 귀가 정보는 약속 카드에 담지 않아요.'));
    const status=$('#returnStatus');
    status.textContent='';
    body.oninput=()=>{status.textContent='';};
    $('#applyReturn').onclick=()=>{
      try {
        if(!endAt.validity.valid) throw Error('희망 종료 시각을 확인하세요.');
        if(!wanted.validity.valid) throw Error('함께할 시간은 1~1439분으로 입력하세요.');
        const trips=controls.map(control=>control?.read());
        if((endAt.value || wanted.value) && !trips.some(Boolean)) throw Error('귀가편을 선택하거나 희망 시간을 지워 주세요.');
        trips.forEach((trip,i)=>{
          if(trip && endAt.value) trip.endAt=endAt.valueAsNumber/60000;
          if(trip && wanted.value) trip.wantedMinutes=wanted.valueAsNumber;
          people[i].returnTrip=trip;
        });
        dialog.close();
        apply();
      } catch(e) {
        status.textContent=e.message;
        status.scrollIntoView({block:'nearest'});
      }
    };
    dialog.showModal();
    dialog.scrollTop=0;
  }

  function planner(model,wrap) {
    const {people,when,confirm,at}=model;
    const stop=Rendezvous.end(model);
    const info=summary(people,when,stop);
    wrap.replaceChildren();
    wrap.hidden=!!confirm && !info;
    if(info) wrap.append(report(info,at,model.answer));
    if(!wrap.hidden) {
      const b=UI.button(info?'귀가 조건 수정':'귀가 시간 확인',()=>{
        open(people,stop,when,()=>{
          model.onReturnChange?.();
          model.onTimingChange?.();
          planner(model,wrap);
        },!!confirm);
      },'text-action');
      b.insertAdjacentHTML('afterbegin',icon('train'));
      wrap.append(b);
    }
  }
  return {manualTime,editor,open,summary,rank,compact,report,result,editResult,planner};
})(typeof module==='undefined'?Schedule:require('./schedule.js'));
if(typeof module!=='undefined') module.exports=Homebound;
