'use strict';

const Course=((geo,trip,time,travel,home)=>{
  const themes={
    date:['데이트',['food','cafe','park','site']],
    tour:['관광 위주',['site','food','cafe','park','site']],
    food:['맛집 탐방',['food','cafe','site','food']],
    walk:['산책',['park','cafe','food','park']],
    cafe:['카페 모임',['cafe','food','park']],
    shopping:['쇼핑',['mall','food','cafe']]
  };
  const venues={site:['명소',60],food:['식사',50],cafe:['카페',40],park:['공원',35],mall:['쇼핑',60]};
  const indoor=/박물관|미술관|전시관|과학관|기념관|도서관|갤러리|영화관|아쿠아리움/;

  function usable(place) {
    const name=place.name.trim();
    return /[가-힣a-z0-9一-鿿]/i.test(name) &&
      !/(?:출구|출입구|주차장|정류장|장례식장|화장실|치과|의원|병원|약국|사거리|^(?:미상|이름없음|unknown))$/i.test(name);
  }

  function suggest(model,{theme,style,minutes,catalog=groups,route,returnRoute}) {
    const stops=[...model.stops];
    if(!model.ok || model.answer?.missing?.length) return {error:'시간 조율에서 합류 시각과 이동 시간을 먼저 확인하세요.'};
    if(stops.length>=trip.maxStops) return {error:'일정이 가득 찼어요. 한 곳을 빼고 다시 시도하세요.'};
    const start=model.at;
    const budget=Math.min(start+minutes,1440);
    const base=time.calculate(model,0,route,null);
    if(base.finish==null) return {error:'기존 일정에 이동 시간이 없는 구간을 먼저 채워 주세요.'};
    if(base.finish>=budget) return {error:'기존 일정으로 시간이 꽉 찼어요. 모임 시간을 늘리거나 체류 시간을 줄여 주세요.'};
    const sequence=themes[theme][1];
    const additions=[];
    const sights=travel.landmarks(catalog,model.place.area.split(' ')[0]);
    let finish=base.finish, origin=base.rows.at(-1).place, slack, missing=false, found=false;
    const searchRadius=style==='short'?0.55:2;
    for(const type of sequence) {
      if(stops.length>=trip.maxStops || budget-finish<20) break;
      const kind=type==='park' && style==='indoor'?'site':type;
      if(kind===origin.kind) continue;
      const used=[model.place,...stops];
      const nearby=trip.nearby(catalog[kind],origin,used,searchRadius)
        .filter(({place:p})=>usable(p) && geo.within(p,model.region) && !used.some(q=>q.name===p.name) &&
          !(style==='indoor' && kind==='site' && !indoor.test(p.name)));
      if(kind==='site' && style!=='short') nearby.sort((a,b)=>Number(sights.includes(b.place))-Number(sights.includes(a.place)));
      if(!nearby.length) continue;
      found=true;
      const find=route ? to=>route(origin,to,finish,model.when) : TimeUI.lookup({place:origin,ready:finish},false,model.when);
      for(const {place} of nearby.slice(0,12)) {
        const manual=model.rides?.get(time.segment(origin,place));
        const leg=manual==null?find(place):{minutes:manual,mode:'manual'};
        if(!leg) {missing=true;continue;}
        const deadline=home.summary(model.people,model.when,place,returnRoute);
        if(deadline?.missing) {missing=true;continue;}
        const until=Math.min(budget,deadline?.latest??budget,deadline?.endAt??budget);
        const arrive=finish+leg.minutes;
        const preferred=venues[kind][1];
        const stay=Math.min(preferred,until-arrive);
        if(stay<Math.ceil(preferred/2)) continue;
        finish=arrive+stay;
        slack=deadline?deadline.latest-finish:null;
        stops.push(place);
        additions.push({place,leg,arrive,stay});
        origin=place;
        break;
      }
    }
    if(!additions.length) {
      if(missing) return {error:'이동이나 귀가 경로를 확인할 수 없어요. 장소를 직접 추가해 시간을 입력하세요.'};
      if(!found) return {error:'조건에 맞는 주변 장소가 없어요. 코스 조건을 바꿔 보세요.'};
      return {error:'이동과 체류를 더할 시간이 부족해요. 모임 시간이나 귀가 조건을 확인하세요.'};
    }
    return {additions,finish,slack};
  }

  function editor(model,update) {
    const {button,field,hint,input,pair}=UI;
    const box=element('details','auto-course');
    const title=element('summary','','자동 코스 추천');
    const theme=element('select');
    theme.id='courseTheme';
    for(const [key,[text]] of Object.entries(themes)) theme.add(new Option(text,key));
    if(!model.confirm && themes[purpose]) theme.value=purpose;
    else if(model.stops.some(p=>p.kind==='site')) theme.value='tour';
    const style=element('select');
    style.id='courseStyle';
    for(const [key,label] of [['any','기본'],['indoor','실내 위주'],['short','걷기 적게']]) style.add(new Option(label,key));
    const wanted=model.people.find(p=>p.returnTrip)?.returnTrip?.wantedMinutes;
    const minutes=input('courseMinutes','number',wanted??240);
    minutes.required=true;
    minutes.min='1';minutes.max='1439';minutes.inputMode='numeric';
    const preview=element('div','course-preview');
    preview.setAttribute('aria-live','polite');
    const clear=()=>preview.replaceChildren();
    const run=button('코스 미리보기',()=>{
      clear();
      if(!minutes.validity.valid) {
        preview.append(hint('모임 시간은 1~1439분 사이 정수로 입력하세요.'));
        return;
      }
      const draft=suggest(model,{theme:theme.value,style:style.value,minutes:minutes.valueAsNumber});
      if(draft.error) {
        preview.append(hint(draft.error));
        return;
      }
      const {additions,finish,slack}=draft;
      preview.append(element('strong','',additions.length+'곳 추가 · '+TimeUI.clock(finish)+' 종료 예상'));
      for(const {place,arrive,stay,leg} of additions) {
        const label=TimeUI.clock(arrive)+' 도착 · 이동 '+leg.minutes+'분 · 체류 '+stay+'분';
        const link=trip.link(place,label);
        link.querySelector('b').after(element('em','',venues[place.kind][0]));
        preview.append(link);
      }
      if(slack!=null) preview.append(hint(slack?'귀가 출발까지 '+TimeUI.duration(slack)+' 여유가 있어요.':'귀가 마감에 딱 맞아요. 체류 시간을 줄여 여유를 두세요.'));
      const apply=button('이 코스 추가',()=>{
        for(const {place,stay} of additions) {
          model.stops.push(place);
          model.stays.set(place.id,stay);
        }
        box.open=false;
        update('추천한 '+additions.length+'곳을 추가했어요. 체류 시간과 순서를 바꿀 수 있어요.');
        if(box.hidden) $('#makeCard').focus(); else title.focus();
      },'primary wide');
      apply.id='courseApply';
      preview.append(apply);
    },'soft');
    run.id='courseSuggest';
    box.append(title,hint('현재 일정 뒤에 추가해요. 모임 시간은 약속 시각부터 이동과 체류를 모두 포함해요.'),
      pair(field('모임 목적',theme),field('코스 조건',style)),
      pair(field('모임 시간(분)',minutes),run),
      hint('실내 여부는 추정치예요. 걷기 적게는 직선 550m 안에서 찾아요. 영업 여부와 실제 동선은 장소를 눌러 확인하세요.'),preview);
    box.oninput=clear;
    return {box,clear};
  }
  return {suggest,editor,usable,isIndoor:p=>['food','cafe','mall'].includes(p.kind) || p.kind==='site' && indoor.test(p.name)};
})(...(typeof module==='undefined'?[Meet,Itinerary,Timeline,Travel,Homebound]:
  [require('./meet.js'),require('./itinerary.js'),require('./timeline.js'),require('./travel.js'),require('./homebound.js')]));
if(typeof module!=='undefined') module.exports=Course;
