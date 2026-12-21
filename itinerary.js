'use strict';

const Itinerary=((geo)=>{
  const kinds={food:'음식점',cafe:'카페',park:'공원',site:'명소'};
  const maxStops=6;
  function nearby(list,origin,excluded,km) {
    const found=[];
    for(const place of list) {
      if(Math.abs(place.lat-origin.lat)>km/110 || Math.abs(place.lon-origin.lon)>km/80 ||
         excluded.includes(place)) continue;
      const distance=geo.distance(origin,place);
      if(distance<=km) found.push({place,distance});
    }
    return found.sort((a,b)=>a.distance-b.distance);
  }
  function length(origin,stops) {
    return stops.reduce((sum,p,i)=>sum+geo.distance(i?stops[i-1]:origin,p),0);
  }
  function shortest(origin,stops) {
    if(stops.length>maxStops) throw Error('일정은 여섯 곳까지 가능해요.');
    let order=stops.slice(), best=length(origin,stops);
    function visit(point,path,remaining,km) {
      if(km>=best) return;
      if(!remaining.length) {best=km;order=path;return;}
      for (const p of remaining) visit(p,[...path,p],remaining.filter(x=>x!==p),km+geo.distance(point,p));
    }
    visit(origin,[],stops,0);
    return order;
  }

  function link(place,description) {
    const a=element('a','place-link');
    a.href=urlOf(place);
    a.target='_blank';
    a.rel='noreferrer';
    const title=element('span');
    title.append(element('b','',place.name),element('small','',description));
    a.append(title);
    a.insertAdjacentHTML('beforeend',icon('open'));
    a.setAttribute('aria-label',place.name+' · '+description+' 카카오맵 열기');
    return a;
  }

  function render(body,model,next,showMap) {
    let place=Rendezvous.start(model);
    const {button,input,pair,hint}=UI;
    const arrival=element('p','hint');
    arrival.setAttribute('role','status');
    body.append(Rendezvous.editor(model,moved=>{
      if(moved) update();
      else if(model.point?.lat!=null) {
        place=Rendezvous.start(model);
        timeline.querySelector('.waypoint a').replaceWith(link(place,TimeUI.clock(model.at)+'에 만나요'));
      }
    }),arrival);
    const timeline=element('div','timeline');
    const info=element('div','course-info');
    const quick=button('가까운 순으로 정리',()=>{
      const original=model.stops;
      const km=length(place,original);
      original.splice(0,original.length,...shortest(place,original));
      const diff=km-length(place,model.stops);
      update(diff<.001?'이미 직선거리가 가장 짧은 순서예요.':'동선을 '+geo.describeDistance(diff)+' 줄였어요.');
    },'text-action');
    quick.id='shorten';
    const map=button('',showMap,'soft');
    map.id='viewCourse';
    map.innerHTML=icon('map')+'지도 보기';
    const controls=pair(map,quick);
    const heading=element('div','near-heading');
    const radius=element('select');
    radius.id='nearRadius';
    radius.setAttribute('aria-label','주변 검색 반경');
    for (const n of [1.5,3,5,15]) radius.add(new Option(n+'km',String(n)));
    const originLabel=element('strong');
    heading.append(originLabel,radius);
    const tabs=element('div','near-kinds');
    tabs.setAttribute('role','group');
    tabs.setAttribute('aria-label','주변 장소 종류');
    const search=input('nearSearch','search','',65);
    search.placeholder='다른 장소 검색 · 전국';
    search.setAttribute('aria-label','일정에 추가할 장소 검색');
    const choices=element('div','nearby-results');
    const highlights=element('div','local-highlights');
    const notice=element('p','hint');
    notice.setAttribute('role','status');
    const make=button('약속 카드 미리보기',next,'primary wide');
    make.id='makeCard';
    let kind='food';
    const surroundings=element('div','surroundings');
    surroundings.append(heading,tabs,highlights,search,choices,hint('직선거리 기준이에요. 이름을 눌러 카카오맵에서 위치와 영업 여부를 확인하세요.'));
    const returns=element('div','return-plan');
    const summary=element('div','pace-total');
    summary.setAttribute('role','status');
    const course=Course.editor(model,update);
    timeline.addEventListener('input',course.clear);
    timeline.addEventListener('click',e=>{if(e.target.closest('button')) course.clear();});
    summary.addEventListener('click',course.clear);
    body.append(course.box,timeline,summary,info,controls,notice,returns,surroundings,make);
    function addStop(p,query) {
      if(model.stops.includes(p) || model.stops.length>=maxStops) return;
      model.stops.push(p);
      search.value='';
      if(!query && kind==='food') kind='cafe';
      else if(!query && kind==='cafe') kind='park';
      update(p.name+(model.stops.length===maxStops?' 추가 · 일정을 모두 채웠어요.':' 추가 · 다음 장소는 여기서 가까운 순서예요.'));
    }
    function drawOptions() {
      const stops=model.stops;
      const origin=stops.at(-1)||place;
      const exclude=[model.place,...stops];
      const query=search.value.trim();
      for (const tab of tabs.children) tab.setAttribute('aria-pressed',String(!query && tab.dataset.key===kind));
      radius.hidden=!!query;
      originLabel.textContent=query ? '전국 검색 결과' : origin.name+' 주변';
      highlights.replaceChildren();
      if(!query && kind==='site'){
        const province=origin.area.split(' ')[0];
        const picks=nearby(Travel.landmarks(groups,province),origin,exclude,15);
        if(picks.length) {
          highlights.append(element('b','',province+' 주요 명소 · 15km 안'));
          for(const item of picks.slice(0,4)){
            const add=button(item.place.name+' '+geo.describeDistance(item.distance),()=>addStop(item.place,query),'');
            add.setAttribute('aria-label',item.place.name+' 주요 명소 추가');
            add.insertAdjacentHTML('beforeend',icon('add'));
            highlights.append(add);
          }
        }
      }
      highlights.hidden=!highlights.childElementCount;
      const results=query ?
        geo.search(places,query).filter(p=>!exclude.includes(p))
          .sort((a,b)=>Number(b.name===query)-Number(a.name===query))
          .map(p=>({place:p,distance:geo.distance(origin,p)})) :
        nearby(groups[kind],origin,exclude,Number(radius.value));
      choices.replaceChildren();
      if(!results.length) choices.append(hint(query?'다른 장소 이름을 입력해 보세요.':'가까운 장소가 없어요. 검색 반경을 넓혀 보세요.'));
      for(const result of results.slice(0,10)){
        const p=result.place;
        const entry=element('div','near-item');
        const distance=geo.describeDistance(result.distance);
        const add=button('',()=>addStop(p,query),'square');
        add.setAttribute('aria-label',p.name+' 일정에 추가');
        add.innerHTML=icon('add');
        entry.append(link(p,distance+' · '+address(p)),add);
        choices.append(entry);
      }
      choices.scrollTop=0;
    }
    for(const [key,title] of Object.entries(kinds)){
      const b=button('',()=>{kind=key;search.value='';drawOptions();},'');
      b.innerHTML=icon(categories[key]?.[1]||'flag')+title;
      b.dataset.key=key;
      tabs.append(b);
    }
    radius.onchange=search.oninput=drawOptions;
    function update(text='') {
      const stops=model.stops;
      place=Rendezvous.start(model);
      course.clear();
      course.box.hidden=stops.length>=maxStops;
      make.disabled=!model.ok;
      arrival.hidden=!place.pinKey && model.ok;
      arrival.classList.toggle('return-warning',!model.ok);
      arrival.textContent=model.ok?'핀까지 오는 시간을 반영했어요.':'합류 시간을 다시 확인해야 해요. 위의 시간 조율에서 출발 시각과 경로를 확인하세요.';
      timeline.replaceChildren();
      [place,...stops].forEach((p,i)=>{
        const item=element('div','waypoint');
        const no=element('span','stop-number',i||'');
        const distance=i ? geo.describeDistance(geo.distance(i===1?place:stops[i-2],p)) : '';
        if(!i) no.innerHTML=icon('pin');
        item.append(no,link(p,i ? distance+' · '+(kinds[p.kind]||typeNames[p.kind]||'장소') : TimeUI.clock(model.at)+'에 만나요'));
        if(i) {
          const tool=element('div','sort-stops');
          const action=(label,glyph,offset,disabled)=>{
            const b=button('',()=>{
              stops.splice(i-1,1);
              if(offset) stops.splice(i-1+offset,0,p);
              update(offset?'일정 순서를 바꿨어요.':p.name+' · 일정에서 삭제했어요.');
            },'square');
            b.setAttribute('aria-label',p.name+' '+label);
            b.innerHTML=icon(glyph);
            b.disabled=disabled;
            return b;
          };
          tool.append(action('앞으로','down',-1,i===1),action('뒤로','down',1,i===stops.length),action('빼기','cross',0,false));
          item.append(tool);
        }
        timeline.append(item);
      });
      if(text && model.people.some(p=>p.returnTrip)) model.onReturnChange?.();
      Timeline.editor(model,timeline,summary);
      const redraw=model.onTimingChange;
      model.onTimingChange=()=>{course.clear();redraw();};
      Homebound.planner(model,returns);
      quick.disabled=stops.length<2;
      info.textContent=stops.length ? '추가한 일정 '+stops.length+'/6 · 직선 합계 '+geo.describeDistance(length(place,stops)) :
        '약속 장소 다음에 들를 곳을 최대 6곳까지 담을 수 있어요.';
      notice.textContent=text;
      notice.hidden=!text;
      surroundings.hidden=stops.length>=maxStops;
      if(!surroundings.hidden) drawOptions();
    }
    update();
  }
  return {render,nearby,shortest,length,link,maxStops};
})(typeof module==='undefined'?Meet:require('./meet.js'));
if(typeof module!=='undefined') module.exports=Itinerary;
