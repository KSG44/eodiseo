'use strict';

const Library=(()=>{
  const key='eodiseo.library.v1';
  const {button,hint}=UI;
  const store=$('#bookmarks');
  const tabs=$('#libraryTabs');
  const status=$('#libraryStatus');
  const panel=$('#libraryList');
  const form=$('#keepPlan');
  let active='places', pending, readCrew, trips=[], dayTimer;

  function read() {
    let data;
    try {data=JSON.parse(localStorage.getItem(key));} catch {}
    return {
      favorites:Array.isArray(data?.favorites)?data.favorites.slice(0,12):[],
      recent:Array.isArray(data?.recent)?data.recent.slice(0,12):[],
      plans:Array.isArray(data?.plans)?data.plans.filter(p=>typeof p?.name==='string' && Number.isSafeInteger(p.id)).slice(0,20):[],
      pause:data?.pause===true
    };
  }
  function write(data) {
    try {localStorage.setItem(key,JSON.stringify(data));} catch {return false;}
    todayStrip(data);
    return true;
  }

  // Place indexes may move when the catalogue is updated. Never substitute a different place.
  const ref=p=>p && Number.isInteger(p.id)?[p.id,idOf(p)]:null;
  function resolve(value) {
    if(!Array.isArray(value) || !Number.isInteger(value[0])) return null;
    const p=places[value[0]];
    return p && idOf(p)===value[1]?p:null;
  }
  const decode=list=>list.map(resolve).filter(Boolean);
  const favorites=()=>decode(read().favorites);
  function record(list) {
    if(Together.reviewing() || !list.length || rows.some(row=>!ref(row.place))) return;
    const data=read();
    if(data.pause) return;
    const merged=[...new Set([...list,...decode(data.recent)])].slice(0,12).map(ref);
    if(JSON.stringify(merged)===JSON.stringify(data.recent)) return;
    data.recent=merged;
    write(data);
  }
  function originTools(place) {
    const toggle=$('#pinOrigin');
    toggle.hidden=!ref(place);
    if(toggle.hidden) return;
    const included=favorites().includes(place);
    toggle.setAttribute('aria-pressed',String(included));
    toggle.innerHTML=icon('save');
    toggle.append(included?'자주 쓰는 출발지에서 빼기':'자주 쓰는 출발지에 추가');
    toggle.onclick=()=>{
      const data=read();
      const list=decode(data.favorites).filter(p=>p!==place);
      if(!included && list.length>=12) return notify('출발지는 12곳까지 저장할 수 있어요.');
      data.favorites=(included?list:[place,...list]).map(ref);
      closePopup();
      notify(write(data)?included?'출발지에서 뺐어요.':'출발지에 추가했어요.':'브라우저 저장소를 사용할 수 없어요.');
    };
  }

  function archive(m) {
    return {place:ref(m.place),date:m.when.value,at:m.at,count:m.count,stops:m.stops.map(ref),...Planner.details(m)};
  }
  function returnChoice(m) {
    const select=$('#keepReturn');
    select.replaceChildren(new Option('저장하지 않음',''));
    trips=[];
    const people=m?.final ? [{nick:'내 표',returnTrip:m.ownTrip}] : m?.people||[];
    people.forEach(({returnTrip:trip,nick},i)=>{
      if(!trip) return;
      const {station,departure,buffer}=trip;
      const manualMinutes=Homebound.manualTime(trip,Rendezvous.end(m));
      const data={station:ref(places[station]),departure,buffer};
      if(manualMinutes!=null) data.manualMinutes=manualMinutes;
      select.add(new Option((nick||letter(i))+' · '+places[station].name+' '+TimeUI.clock(departure),String(trips.length)));
      trips.push(data);
    });
    select.value='';
    $('#returnChoice').hidden=!trips.length;
  }
  function localTrip(m,trip) {
    if(!trip) return;
    const hub=resolve(trip.station);
    const {departure,buffer,manualMinutes}=trip;
    const valid=n=>Number.isInteger(n) && n>=0 && n<1440;
    if(!hub || !(hub.kind==='station'||hub.kind==='terminal'||groups.airport.includes(hub)) ||
      !valid(departure) || !valid(buffer) || buffer>180) return;
    const restored={station:hub.id,departure,buffer};
    if(valid(manualMinutes)) restored.manualByStop=new Map([[Rendezvous.end(m).pinKey??Rendezvous.end(m).id,manualMinutes]]);
    return restored;
  }
  function appointment(item) {
    const a=item.event;
    if(!a || !Rooms.dateValid(a.date) || !Number.isInteger(a.at) || a.at<0 || a.at>=1440 ||
      !Number.isInteger(a.count) || a.count<1 || a.count>8 || !Array.isArray(a.stops) || a.stops.length>6) return;
    const place=resolve(a.place), stops=decode(a.stops);
    if(!place || stops.length!==a.stops.length) return;
    try {
      const m=Planner.restoreDetails({id:item.id,place,stops,when:{value:a.date},at:a.at,count:a.count,title:item.name},a);
      m.ownTrip=localTrip(m,a.ownTrip);
      if(m.ownTrip) m.people=[{nick:'나',returnTrip:m.ownTrip}];
      return m;
    } catch { return; }
  }
  let todayCards=new Map();
  function todayCard(m){
    const open=button('',()=>Planner.archive(m),'today-button');
    const info=element('span');
    const where=[m.place.name,Rendezvous.label(m.place,m.point)].filter(Boolean).join(' · ');
    const label=element('small');
    info.append(element('strong','',m.title),element('small','',where),label);
    open.append(element('b','','오늘 '+TimeUI.clock(m.at)),info);
    open.insertAdjacentHTML('beforeend',icon('right'));
    const status=Day.statusFor(m);
    return {at:m.at,open,refresh(){
      const text=status()+' · '+m.count+'명';
      if(label.textContent!==text) label.textContent=text;
    }};
  }
  function todayStrip(data=read()) {
    clearTimeout(dayTimer);
    const date=TimeUI.today();
    const strip=$('#todayStrip');
    $('#planner[open] .day-card')?.refreshDay();
    const next=new Map();
    for(const item of data.plans){
      if(item.event?.date!==date) continue;
      const key=JSON.stringify([item.id,item.name,item.event]);
      let card=todayCards.get(key);
      if(!card){
        const model=appointment(item);
        if(!model) continue;
        card=todayCard(model);
      }
      next.set(key,card);
      card.refresh();
    }
    todayCards=next;
    const today=[...next.values()].sort((a,b)=>a.at-b.at);
    strip.hidden=!today.length;
    if(today.length!==strip.childElementCount || today.some((card,i)=>strip.children[i]!==card.open))
      strip.replaceChildren(...today.map(card=>card.open));
    if(data.plans.some(p=>p.event?.date>=date)) {
      const tomorrow=Date.parse(date+'T00:00:00+09:00')+86400000;
      dayTimer=setTimeout(()=>todayStrip(),today.length?60000-Date.now()%60000:Math.max(1000,tomorrow-Date.now()));
    }
  }
  function todayTrip(room) {
    const s=room.state;
    if(!s.host || s.kind!=='today') return;
    let id;
    try {id=Number(sessionStorage.getItem('eodiseo.today.'+room.id));} catch {return;}
    const item=read().plans.find(p=>p.id===id);
    const m=item && appointment(item);
    if(m?.ownTrip && m.when.value===s.date && m.title===s.title &&
      JSON.stringify(Planner.publicPlan(m))===JSON.stringify(Planner.publicPlan(Planner.confirmed(s)))) return m.ownTrip;
  }
  function eventSummary(m) {
    const lines=element('span','archive-summary');
    lines.append(element('strong','',m.when.value+' · '+TimeUI.clock(m.at)+' · '+m.place.name),
      element('span','',[Rendezvous.label(m.place,m.point),...m.stops.map(p=>p.name)].filter(Boolean).join(' → ')));
    return lines;
  }
  function archiveTools(m) {
    const options=element('div','archive-tools');
    options.append(element('strong','',m.title),eventSummary(m));
    if(TimeUI.today()===m.when.value) {
      const target=Rendezvous.start(m);
      const link=element('a','today-route',target.pinKey?'핀까지 길찾기':m.place.name+' 길찾기');
      link.href=Rendezvous.directions(target);
      link.target='_blank';
      link.rel='noreferrer';
      link.insertAdjacentHTML('afterbegin',icon('map'));
      options.append(link);
    }
    if(m.ownTrip) options.append(Homebound.report(Homebound.summary(m.people,m.when,Rendezvous.end(m)),m.at));
    if(document.documentElement.dataset.live==='true' && TimeUI.today()===m.when.value) {
      const open=button('오늘 모임 열기',()=>{
        if(Together.active()){
          window.open('#today='+m.id,'_blank','noopener');
          return;
        }
        $('#planner').close();
        Together.today(m);
      },'primary wide');
      options.append(open);
    } else if(TimeUI.today()<m.when.value && document.documentElement.dataset.live==='true') {
      options.append(hint('약속 당일 이 카드에서 새 링크를 만들어 친구들과 도착 상태를 공유할 수 있어요.'));
    }
    return options;
  }
  function save(m) {
    const group=m?.final;
    const name=m?.title || (region?region+' 모임':rows.length+'명 모임');
    let caption;
    if(group) {
      const me=m.own;
      pending={event:archive(m),region:m.region,group:true};
      if(Number.isInteger(me?.place)) pending.mine={name:me.name,place:ref(places[me.place])};
      caption=pending.mine?'약속 카드와 내 닉네임·출발지만 이 브라우저에 저장해요.':'약속 카드만 이 브라우저에 저장해요.';
    } else {
      if(Together.reviewing()) return;
      pending={region,category,purpose,plan:ref(plan),order,
        origins:rows.map(r=>({place:ref(r.place),mode:r.arrival?.mode,arrival:ref(r.arrival?.place)}))};
      if(m) pending.event=archive(m);
      caption='이 브라우저에 출발지와 교통편, 검색 조건'+(m?'과 약속 카드':'')+'를 저장해요. 다시 찾을 때 출발 시각은 새로 정할 수 있어요.';
      if(pending.origins.some(o=>!o.place)) caption+=' 지도에서 직접 고른 위치와 현재 위치는 저장하지 않아요.';
    }
    readCrew=Crews.editor(read().plans,m);
    returnChoice(m);
    $('#keepName').value=name;
    $('#keepHint').textContent=caption;
    if(m) $('#keepHint').prepend(eventSummary(m));
    $('#keepStatus').textContent='';
    $('#keepDialog').showModal();
    $('#keepName').select();
  }
  function commit(e) {
    e.preventDefault();
    const data=read(), name=$('#keepName').value.trim();
    const warn=text=>{$('#keepStatus').textContent=text;};
    if(!name) return warn('모임 이름을 입력해 주세요.');
    if(data.plans.length>=20) return warn('모임은 20개까지 보관할 수 있어요. 보관함에서 이전 모임을 정리해 주세요.');
    const item={...pending,id:Date.now(),name};
    const crew=readCrew();
    if(crew===false) return warn('단골 모임 이름과 서로 다른 별명을 입력해 주세요.');
    if(crew) item.crew=crew;
    const ownTrip=trips[$('#keepReturn').value];
    if(item.event && ownTrip) item.event={...item.event,ownTrip};
    data.plans.unshift(item);
    if(!write(data)) return warn('브라우저 저장소를 사용할 수 없어요.');
    $('#keepDialog').close();
    feedback('보관함의 모임에 저장했어요.');
  }
  function repeat(item) {
    if(Together.reviewing() || choosing!==-1) {
      status.textContent='후보 고르기나 지도 선택을 마친 뒤 다시 열어 주세요.';
      return;
    }
    if(item.group) {
      store.close();
      if(Together.active()) {
        window.open('#again='+item.id,'_blank','noopener');
        return;
      }
      const p=resolve(item.mine?.place);
      Together.again({name:item.name,region:regionNames.includes(item.region)?item.region:null,
        mine:p && typeof item.mine.name==='string'?{place:p.id,name:item.mine.name}:null});
      return;
    }
    if(!Array.isArray(item.origins) || item.origins.length<2 || item.origins.length>colors.length) return;
    store.close();
    locating=null;
    region=regionNames.includes(item.region)?item.region:null;
    plan=region?resolve(item.plan):null;
    purpose=Object.hasOwn(Purpose.labels,item.purpose)?item.purpose:'';
    const crew=Crews.read(item);
    rows=item.origins.map((o,i)=>{
      const row=draft(resolve(o?.place));
      if(crew?.members[i]) Object.assign(row,{nick:crew.members[i].name,crew:crew.name});
      const arrival=resolve(o?.arrival);
      if(row.place && region && arrival && Rooms.modes.includes(o.mode)) row.arrival={mode:o.mode,place:arrival};
      return row;
    });
    selectCategory(Object.hasOwn(categories,item.category)?item.category:'station');
    order=Array.from($('#order').options).some(o=>o.value===item.order)?item.order:'balanced';
    if(!region && order==='travel') order='balanced';
    Object.assign(TimeUI.date,{value:TimeUI.today(),holiday:false});
    renderFields();
    showEditor();
    refresh();
    notify(rows.every(r=>r.place)?'출발지를 불러왔어요. 이번 약속에 맞게 수정하세요.':'빈 출발지를 다시 선택해 주세요.');
  }

  function saveChange(data) {
    if(write(data)) draw(active);
    else status.textContent='브라우저 저장소를 사용할 수 없어요.';
  }
  function removeButton(title,fn) {
    const b=button('',fn,'square');
    b.setAttribute('aria-label',title+' 삭제');
    b.innerHTML=icon('cross');
    return b;
  }
  function planItem(item) {
    const section=element('article','kept-meeting');
    const head=element('div','place-row');
    const event=appointment(item);
    const origins=Array.isArray(item.origins)?item.origins.map(o=>resolve(o?.place)?.name||'미지정').join(' · '):'';
    const subtitle=event?item.event.date+' · '+TimeUI.clock(event.at)+' · '+event.place.name:origins;
    const info=element('div');
    info.append(element('strong','',item.name),element('p','',subtitle));
    if(Crews.read(item)) info.append(element('small','',item.crew.name));
    head.append(info,removeButton(item.name,()=>{
      const data=read();
      data.plans=data.plans.filter(p=>p.id!==item.id);
      saveChange(data);
    }));
    const actions=element('div','actions');
    if(event) actions.append(button('약속 카드',()=>{store.close();Planner.archive(event);},'outline'));
    actions.append(button(item.group?'다시 초대하기':'출발지 불러오기',()=>repeat(item),'soft'));
    section.append(head,actions);
    return section;
  }
  function placeItem(place) {
    const line=element('div','lib-location');
    const link=element('a');
    link.href=urlOf(place);
    link.rel='noreferrer';
    link.target='_blank';
    link.append(element('b','',place.name),element('p','',address(place)));
    link.insertAdjacentHTML('beforeend',icon('open'));
    line.append(link);
    if(active==='recent') line.append(saveButton(place));
    line.append(removeButton(place.name,()=>{
      const data=read();
      data[active]=data[active].filter(o=>resolve(o)!==place);
      saveChange(data);
    }));
    return line;
  }
  function draw(key) {
    active=key;
    status.textContent='';
    for(const b of tabs.children) b.setAttribute('aria-pressed',String(b.dataset.page===key));
    $('#savedList').hidden=key!=='places';
    panel.hidden=key==='places';
    panel.replaceChildren();
    if(key==='places') return drawSaved();
    if(key==='prep') return PrepLocal.library(panel,message=>{status.textContent=message;});
    const data=read();
    if(key==='plans') {
      Receipt.library(panel,()=>draw('plans'),message=>{status.textContent=message;});
      if(!data.plans.length) panel.append(hint('추천 결과에서 출발지 조합을 저장하거나 약속 카드에서 모임을 저장해 보세요.'));
      const crews=Crews.summarize(data.plans,TimeUI.today());
      if(crews.length) panel.append(element('h3','','단골 모임'));
      Crews.render(panel,crews,repeat,name=>{
        if(!confirm('‘'+name+'’의 단골 기록을 지울까요? 저장한 약속과 출발지 조합은 유지돼요.')) return;
        const next=read();
        for(const item of next.plans) if(item.crew?.name===name) delete item.crew;
        saveChange(next);
      });
      for(const item of data.plans) panel.append(planItem(item));
      return;
    }
    if(key==='recent') {
      const toggle=UI.input('pauseHistory','checkbox');
      toggle.checked=!data.pause;
      toggle.onchange=()=>saveChange({...read(),pause:!toggle.checked});
      const label=element('label','check-label');
      label.append(toggle,'최근 추천 12곳을 이 브라우저에 기록');
      panel.append(label);
    }
    const list=decode(data[key]);
    if(!list.length) panel.append(hint(key==='recent'?'기록된 추천 장소가 없어요.':'출발지 입력란을 누르고 자주 쓰는 출발지에 추가해 보세요.'));
    else if(key==='favorites') panel.append(hint('출발지 입력란을 누르면 아래 장소를 바로 고를 수 있어요.'));
    for(const p of list) panel.append(placeItem(p));
    if(key==='recent' && list.length) panel.append(button('최근 기록 지우기',()=>{
      const latest=read();
      latest.recent=[];
      saveChange(latest);
    },'text-action'));
  }

  function feedback(message) {
    if($('#planner').open) $('#planStatus').textContent=message;
    else if($('#group').open) $('#groupStatus').textContent=message;
    else notify(message);
  }
  function exportCalendar(m) {
    const description=[urlOf(Rendezvous.start(m)),...m.stops.map((p,i)=>(i+1)+'. '+p.name+' '+urlOf(p))].join('\n');
    const location=[m.place.name,Rendezvous.label(m.place,m.point)||address(m.place)].filter(Boolean).join(' · ');
    const finish=Planner.details(m).timing && Timeline.calculate(m).finish;
    const duration=finish>m.at?finish-m.at:null;
    const text=calendarFile({title:m.title,date:m.when.value,minute:m.at,duration,description,location});
    const link=element('a');
    link.href=URL.createObjectURL(new Blob([text],{type:'text/calendar;charset=utf-8'}));
    link.download='어디서볼까-'+m.when.value+'.ics';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),45000);
    feedback('캘린더 파일을 열어 약속을 추가하세요. '+(duration?'예상 소요 시간은 '+TimeUI.duration(duration)+'입니다.':'기본 일정은 1시간이에요.'));
  }
  function cardTools(m,lobby=false) {
    const actions=element('div','library-actions');
    const calendar=button(lobby?'캘린더에 추가':'캘린더 추가',()=>exportCalendar(m),'outline');
    if(!lobby) calendar.id='calendarFile';
    calendar.insertAdjacentHTML('afterbegin',icon('calendar'));
    if(!m.archive) actions.append(button(lobby?'내 보관함에 저장':'모임 저장',()=>save(m),'outline'));
    actions.append(calendar);
    return actions;
  }
  function start(){
    $('#saved').onclick=()=>{draw('places'); store.showModal();};
    for(const b of tabs.children) b.onclick=()=>draw(b.dataset.page);
    $('#rememberCrew').onclick=()=>save();
    form.onsubmit=commit;
    $('#keepDialog').onclose=()=>{pending=null;trips=[];readCrew=null;$('#keepCrew').replaceChildren();};
    todayStrip();
    window.addEventListener('storage',e=>{if(!e.key || e.key===key) todayStrip();});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden) todayStrip();});
    const todayId=location.hash.match(/^#today=(\d+)$/)?.[1];
    if(todayId) {
      const item=read().plans.find(p=>p.id===Number(todayId));
      history.replaceState(null,'',location.href.split('#')[0]);
      const event=item && appointment(item);
      if(event) Together.today(event);
      else notify('이 브라우저에서 저장한 약속을 찾지 못했어요.');
      return;
    }
    const repeatId=location.hash.match(/^#again=(\d+)$/)?.[1];
    if(repeatId) {
      const item=read().plans.find(p=>p.id===Number(repeatId) && p.group);
      history.replaceState(null,'',location.href.split('#')[0]);
      if(item) repeat(item);
      else notify('이 브라우저에서 저장한 모임을 찾지 못했어요.');
    }
  }
  const crews=()=>Crews.summarize(read().plans,TimeUI.today());
  return {crews,todayStrip,start,record,originTools,favorites,cardTools,archiveTools,todayTrip};
})();
