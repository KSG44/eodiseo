'use strict';

const Homebound=(()=>{
  const routes=new WeakMap();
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
      const leg=trip.manualFrom===stop.id && trip.manualMinutes!=null
        ? {mode:'manual',minutes:trip.manualMinutes} : find(trip,when)(stop);
      const leave=leg ? trip.departure-trip.buffer-leg.minutes : null;
      entries.push({nick,i,trip,leg,leave});
      if(leave==null) missing=true;
      else {
        latest=latest==null?leave:Math.min(latest,leave);
        if(leave<(trip.endAt??0)) short=true;
      }
    });
    return entries.length?{entries,stop,latest,missing,short,endAt:entries[0].trip.endAt}:null;
  }

  function rank(items,people,when,lastStop,find=lookup) {
    if(!people.some(p=>p.returnTrip)) return items;
    const options=items.map(item=>{
      const stop=typeof lastStop==='function'?lastStop(item.place):lastStop;
      return {...item,returns:summary(people,when,stop||item.place,find)};
    });
    if(options[0]?.returns.endAt==null) return options;
    const score=item=>item.returns.short?2:item.returns.missing?1:0;
    return options.sort((a,b)=>Number(!!a.conflict)-Number(!!b.conflict)||score(a)-score(b));
  }

  function deadline(minute) {
    if(minute==null) return '시간 확인 필요';
    return minute<0 ? '당일 출발 어려움' : TimeUI.clock(minute)+'까지 출발';
  }
  function compact(info) {
    return info.missing ? '귀가 이동 시간 확인 필요' :
      '귀가 · '+deadline(info.latest)+(info.short && info.endAt!=null?' · '+(info.endAt-info.latest)+'분 부족':'');
  }
  function report(info,at=null) {
    const {clock}=TimeUI;
    const wrap=element('section','return-report');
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
    const wrap=report(info);
    const options=list.filter(other=>!other.conflict && !other.returns.missing && other.returns.latest>=0 &&
      (info.missing || other.returns.latest>info.latest));
    const best=options.sort((a,b)=>b.returns.latest-a.returns.latest)[0];
    if(best) {
      const label=best.place.name+' · '+deadline(best.returns.latest);
      const b=UI.button(label,()=>selectResult(list.indexOf(best)),'return-alternative');
      b.insertAdjacentHTML('beforeend',icon('right'));
      wrap.append(element('p','',info.missing?'귀가 시간을 확인할 수 있는 후보':'더 늦게 출발할 수 있는 후보'),b);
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
        manual=number(id+'Minutes',trip?.manualFrom===stop.id?trip.manualMinutes:'',1439);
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
        if(manual.value) {
          next.manualFrom=stop.id;
          next.manualMinutes=manual.valueAsNumber;
        } else if(trip?.station===next.station && trip.manualFrom!==stop.id && trip.manualMinutes!=null) {
          next.manualFrom=trip.manualFrom;
          next.manualMinutes=trip.manualMinutes;
        }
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
    const note=UI.hint(when.value+' · '+stop.name+'에서 출발해요. 일정이 바뀌면 마지막 장소에서 다시 계산해요.');
    body.replaceChildren(note,UI.field('희망하는 모임 종료 시각 · 선택',endAt));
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
    $('#applyReturn').onclick=()=>{
      try {
        if(!endAt.validity.valid) throw Error('희망 종료 시각을 확인하세요.');
        const trips=controls.map(control=>control?.read());
        if(endAt.value && !trips.some(Boolean)) throw Error('귀가할 사람을 선택하거나 희망 종료 시각을 지워 주세요.');
        trips.forEach((trip,i)=>{
          if(trip && endAt.value) trip.endAt=endAt.valueAsNumber/60000;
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
    const stop=model.stops.at(-1)||model.place;
    const info=summary(people,when,stop);
    wrap.replaceChildren();
    wrap.hidden=!!confirm && !info;
    if(info) wrap.append(report(info,at));
    if(!wrap.hidden) {
      const b=UI.button(info?'귀가 조건 수정':'귀가 시간 확인',()=>{
        open(people,stop,when,()=>{
          model.onReturnChange?.();
          planner(model,wrap);
        },!!confirm);
      },'text-action');
      b.insertAdjacentHTML('afterbegin',icon('train'));
      wrap.append(b);
    }
  }
  return {editor,open,summary,rank,compact,report,result,editResult,planner};
})();
if(typeof module!=='undefined') module.exports=Homebound;
