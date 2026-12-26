'use strict';

const Planner=(()=>{
  const {button,field,input,pair,hint}=UI;
  const {clock,duration}=TimeUI;
  const dialog=$('#planner'), body=$('#planBody'), tabs=$('#planTabs'), message=$('#planStatus');
  const readTime=el=>el.value ? Math.floor(el.valueAsNumber/60000) : null;
  const time=(id,value)=>input(id,'time',value==null?'':clock(value));
  let model, savedDraft, inMap=false;
  const archiveBills=new Map();
  const controls=['시간 조율','주변과 일정','약속 카드'];

  function alertUser(text) {
    message.textContent=text;
    message.scrollIntoView({block:'nearest'});
  }
  function describeAnswer(answer,people) {
    const who=indices=>indices.map(i=>people[i].nick || letter(i)).join(', ');
    if(answer.blocked.length) return who(answer.blocked)+'의 이동 시간을 직접 입력해 주세요.';
    if(answer.earliest>1439) return clock(answer.earliest)+' 도착 예정이에요. 같은 날 안에서 다시 조율해 주세요.';
    if(answer.earliest>answer.latest) return '가장 이른 합류는 '+clock(answer.earliest)+'예요. 마감 '+clock(answer.latest)+' 전에는 모두 만나기 어려워요.';
    if(answer.late.length) return who(answer.late)+'의 시간이 맞지 않아요. 추천 시각은 '+clock(answer.suggested)+'예요.';
    if(answer.missing.length) return who(answer.missing)+'의 경로는 미지원이에요. 출발 가능 시각이 없어서 계산에서 뺐어요.';
    if(answer.fixed) return '모두 '+clock(answer.earliest)+'부터 만날 수 있어요.'+(answer.latest<1439?' 늦어도 '+clock(answer.latest)+'까지예요.':'');
    return '시각이 비어 있으면 자유롭게 출발할 수 있다고 봐요. 약속 시각을 직접 바꿀 수 있어요.';
  }

  function scheduleForm() {
    const m=model;
    const {people,when}=m;
    const place=Rendezvous.start(m);
    const keyForTrip=place.pinKey??place;
    const editor=element('div','schedule-form');
    const heading=element('div','meeting-place');
    heading.innerHTML=icon('pin');
    heading.append(element('strong','',place.name),element('span','',people.length+'명'));
    editor.append(heading);
    const date=input('planDate','date',when.value);
    date.min='2000-01-01'; date.max='2099-12-31';
    date.disabled=!!m.confirm;
    const meeting=time('meetingTime',m.chosen);
    const auto=button('추천 시각으로',()=>{m.chosen=null;update();},'text-action');
    auto.id='autoTime';
    const summary=element('div','time-suggestion');
    const result=element('p','hint');
    result.setAttribute('role','status');
    const holiday=input('planHoliday','checkbox');
    holiday.checked=when.holiday;
    holiday.disabled=!!m.confirm;
    const label=element('label','check-label');
    label.append(holiday,'공휴일 시간표');
    summary.append(pair(field('약속 날짜',date),field('만날 시각',meeting)),pair(label,auto),result);
    editor.append(summary);
    const actions=element('div','plan-actions');
    const next=button('주변 장소와 일정 고르기',()=>go(1),'primary wide');
    next.id='planNext';
    actions.append(next);
    let compare;
    if(!m.confirm) {
      compare=button('시간 적용하고 다른 후보 비교',()=>{
        commitTimes();
        dialog.close();
        if(ranked.length) TimeUI.open();
        else notify('지원 경로가 없어요. 거리순으로 다시 비교해 보세요.');
      },'text-action');
      compare.id='applyTimes';
      actions.append(compare);
    } else actions.append(button('투표로 돌아가기',()=>{dialog.close();Together.open();},'text-action'));
    let answer;
    const entries=people.map((row,i)=>{
      const card=element('div','traveler');
      const header=element('div','traveler-name');
      header.innerHTML=badge(i);
      const title=element('strong','', (row.nick?row.nick+' · ':'')+(row.arrival?row.arrival.mode+' 도착 · ':'')+Travel.origin(row).name);
      const amount=button('',()=>{edit.hidden=!edit.hidden;if(!edit.hidden) minutes.focus();},'edit-time');
      amount.setAttribute('aria-label',(row.nick||letter(i))+' 이동 시간 수정');
      const ready=time('ready'+i,row.ready);
      const until=time('until'+i,row.until);
      const minutes=input('minutes'+i,'number',row.manual?.get(keyForTrip)??'');
      minutes.min='0'; minutes.max='1439'; minutes.inputMode='numeric';
      const edit=element('div','duration-field');
      const reset=button('자동으로',()=>{minutes.value='';row.manual.delete(keyForTrip);update();},'text-action');
      const source=hint('');
      const detail=hint('');
      const route=hint('');
      const editLine=element('div','adjust');
      editLine.append(field('직접 확인한 시간(분)',minutes),reset);
      edit.append(route,editLine);
      header.append(title,amount);
      card.append(header);
      if(!m.confirm) card.append(pair(field(row.arrival?'표에 적힌 도착 시각':'출발 가능 시각',ready),field('늦어도 만날 시각',until)));
      else card.append(source);
      card.append(detail,edit);
      editor.append(card);
      const entry={row,ready,until,detail,source,amount,edit,route,minutes,automatic:null};
      const set=(key,el)=>{
        row[key]=readTime(el);
        m.chosen=null;
        if(key==='ready') calculate(entry);
        update();
      };
      ready.oninput=()=>set('ready',ready);
      until.oninput=()=>set('until',until);
      minutes.oninput=()=>{
        if(!minutes.value) row.manual.delete(keyForTrip);
        else if(minutes.validity.valid) row.manual.set(keyForTrip,minutes.valueAsNumber);
        m.chosen=null;
        update();
      };
      return entry;
    });

    const returns=element('div','return-plan');
    editor.append(returns);
    function calculate(entry) {
      const {row,edit,route,minutes}=entry;
      entry.automatic=TimeUI.lookup({...row,manual:null},m.fewest,when)(place);
      route.textContent=TimeUI.describe(entry.automatic);
      minutes.placeholder=entry.automatic ? '자동 '+entry.automatic.minutes+'분' : '이동 시간';
      edit.hidden=!!entry.automatic && !row.manual.has(keyForTrip);
    }
    function calculateAll() {
      if(Rooms.dateValid(date.value)) {
        when.value=date.value;
        when.holiday=holiday.checked;
        entries.forEach(calculate);
      }
      update();
    }
    function update() {
      const legs=entries.map(({row,automatic})=>row.manual.has(keyForTrip) ?
        {minutes:row.manual.get(keyForTrip),mode:'manual'} : automatic);
      answer=Schedule.suggest(people,legs,m.chosen);
      const validDate=Rooms.dateValid(date.value);
      const bad=entries.some(x=>!x.minutes.validity.valid || x.ready.validity.badInput || x.until.validity.badInput);
      m.at=answer.at;
      m.answer=answer;
      Homebound.planner(m,returns);
      if(m.chosen==null && document.activeElement!==meeting) meeting.value=answer.at==null?'':clock(answer.at);
      auto.disabled=answer.suggested==null;
      auto.textContent=answer.suggested==null ? '시각 조율 필요' : '추천 '+clock(answer.suggested);
      result.textContent=!validDate?'약속 날짜를 확인해 주세요.':bad?'시각과 이동 시간(0~1439분)을 확인하세요.':describeAnswer(answer,people);
      m.ok=validDate && !bad && answer.valid && meeting.value!=='';
      summary.classList.toggle('conflict',!m.ok);
      next.disabled=!m.ok;
      if(compare) compare.disabled=!validDate || bad;
      for(const b of [...tabs.children].slice(1)) b.disabled=!m.ok;
      entries.forEach(({row,detail,amount,source},i)=>{
        const leg=legs[i], arrive=answer.arrivals[i];
        amount.textContent=leg ? Transit.modes[leg.mode]+' · '+duration(leg.minutes) : '시간 입력';
        const details=[];
        if(row.ready!=null) details.push((row.arrival?'하차 ':'출발 가능 ')+clock(row.ready));
        if(row.until!=null) details.push(clock(row.until)+'까지 합류');
        source.textContent=details.join(' · ')||'시간 자유';
        if(arrive!=null) {
          const wait=answer.at==null ? null : answer.at-arrive;
          const board=leg.board==null ? '' : clock(leg.board)+' 승차 → ';
          detail.textContent=board+clock(arrive)+' 도착'+(wait===0?' · 바로 합류':wait>0?' · 대기 '+duration(wait):wait<0?' · '+duration(-wait)+' 늦어요':'');
        } else if(leg && answer.at!=null && answer.at>=leg.minutes) {
          detail.textContent=leg.minutes===0?'약속 장소에서 바로 합류해요.':clock(answer.at-leg.minutes)+(row.arrival?'까지 하차 권장':' 출발 권장')+' · 이동 '+duration(leg.minutes);
        } else detail.textContent=leg?'약속 시각을 조정해 주세요.':'시간 입력을 눌러 확인한 이동 시간을 적어주세요.';
        detail.classList.toggle('conflicting',answer.late.includes(i)||answer.blocked.includes(i));
      });
    }
    meeting.oninput=()=>{m.chosen=readTime(meeting);update();};
    meeting.onblur=()=>{if(!meeting.value){m.chosen=null;update();}};
    date.oninput=holiday.onchange=()=>{m.chosen=null;calculateAll();};
    editor.append(hint((m.fewest?'환승 적은순은 대표 구간 시간으로 계산해요. ':'한국 시간 기준이에요. ')+
      '이동 시간을 누르면 경로를 확인하고 수정할 수 있어요. 실제 운행과 대기 시간은 달라질 수 있어요.'),actions);
    body.append(editor);
    calculateAll();
  }

  function commitTimes() {
    const m=model;
    if(m.confirm || m.final) return;
    Object.assign(TimeUI.date,m.when);
    m.people.forEach(({ready,until,manual},i)=>{
      Object.assign(rows[i],{ready,until,manual:new Map(manual)});
    });
    if(m.ledgerDate!==m.when.value) {
      m.ledgerDate=m.when.value;
      m.ledger=Settlement.create(rows.map((_,i)=>letter(i)));
    }
    savedDraft={ledger:m.ledger,ledgerDate:m.ledgerDate,origins:[...rows],locations:rows.map(Travel.origin),preset:plan,place:m.place,
      at:m.chosen,stops:m.stops,title:m.title,stays:m.stays,rides:m.rides,point:m.point};
    refresh(false,ranked[selected]?.place);
  }

  function go(step) {
    if(!model.final && step>0 && !model.ok) return;
    if(step>0 && !model.final) commitTimes();
    body.replaceChildren();
    message.textContent='';
    tabs.replaceChildren();
    tabs.hidden=!!model.final;
    $('#plannerTitle').textContent=model.final ? '확정된 약속' : model.confirm ? model.title : '약속 만들기';
    if(!model.final) {
      controls.forEach((title,i)=>{
        const tab=button(title,()=>go(i),'');
        tab.setAttribute('aria-pressed',String(i===step));
        tabs.append(tab);
      });
    }
    if(step===0) scheduleForm();
    if(step===1) Itinerary.render(body,model,()=>go(2),showMap);
    if(step===2) cardView();
    if(!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
    $('#plannerTitle').focus({preventScroll:true});
  }

  function cardView(){
    const m=model;
    if(!m.confirm && !m.final) {
      const name=input('planName','text',m.title);
      name.maxLength=32;
      name.oninput=()=>{
        m.title=name.value.trim() || '우리 모임';
        if(savedDraft) savedDraft.title=m.title;
        card.draw();
      };
      body.append(field('약속 이름',name));
    }
    if(m.archive){
      body.append(Library.archiveTools(m));
      if(m.when.value===TimeUI.today()) body.append(Day.render(m));
      body.append(Rendezvous.render(m.place,m.point));
    }
    if(!m.final) {
      const info=Homebound.summary(m.people,m.when,Rendezvous.end(m));
      if(info) body.append(Homebound.report(info,m.at,m.answer));
    }
    if(details(m).timing) body.append(Timeline.preview(m));
    if(!m.final) body.append(BackupPlan.render(m,plan=>{
      m.stops=plan.stops;
      m.stays=plan.stays;
      m.rides=plan.rides;
      go(2);
      alertUser('플랜 B를 적용했어요. 변경된 약속 카드를 확인하세요.');
    }));
    const card=AppointmentCard.render(body,m,message,showMap,!m.confirm);
    if(m.confirm) {
      const confirm=button('이 약속으로 확정',async()=>{
        confirm.disabled=true;
        try {
          await m.confirm(publicPlan(m),m.people.map(p=>p.returnTrip));
          dialog.close();
          model=null;
        } catch(error) {
          alertUser(error instanceof TypeError ? '서버에 연결하지 못했어요. 연결을 확인하세요.' : error.message);
          confirm.disabled=false;
        }
      },'primary wide');
      confirm.id='confirmPlan';
      body.append(hint('확정하면 투표가 종료돼요. 약속 카드를 열어 친구들과 공유하세요.'),confirm,
        button('투표로 돌아가기',()=>{dialog.close();Together.open();},'text-action'));
    }
    if(!m.confirm) body.append(Library.cardTools(m),Departure.render(m),Settlement.render(m));
    if(m.final && !m.archive) body.append(button('모임으로 돌아가기',()=>{dialog.close();Together.open();},'text-action'));
  }

  function showMap(){
    inMap=true;
    dialog.close();
    $('main').classList.add('show-route');
    $('.bar nav').inert=true;
    $('#routeBar').hidden=false;
    const {stops,point}=model;
    const place=Rendezvous.target(model.place,point);
    let total=0;
    const origins=stops.map((p,i)=>{
      total+=Meet.distance(i?stops[i-1]:place,p);
      return {place:p,letter:String(i+1),pin:'#e66a3c',badge:'#ce5128'};
    });
    const start=point ? point.label+(place===model.place?' · 장소 중심 표시':' · 직접 찍은 핀') : '';
    const length=stops.length ? (point?'':'약속 장소부터 ')+stops.length+'곳 · 직선 합계 '+Meet.describeDistance(total) : '';
    $('#routeLength').textContent=[start,length].filter(Boolean).join('\n') || place.name+'에서 만나요';
    window.scrollTo(0,0);
    EodiseoMap.update({origins,recommendation:place,onEdit:hideMap,onResult:hideMap,refit:true,preview:[],itinerary:true});
    $('#returnPlan').focus({preventScroll:true});
  }

  function hideMap(){
    if(!inMap) return;
    inMap=false;
    $('main').classList.remove('show-route');
    $('.bar nav').inert=false;
    $('#routeBar').hidden=true;
    drawMap();
    dialog.showModal();
  }

  function build(place,people,when,title,stops,chosen=null,confirm=null,fewest=order==='changes') {
    model={place,region,people:people.map(p=>({...p,manual:new Map(p.manual)})),when:{...when},title,stops:[...stops],
      count:people.length,chosen,confirm,fewest};
    const saved=!confirm && canResume(place) ? savedDraft:null;
    model.ledger=saved?.ledger;
    model.ledgerDate=saved?.ledgerDate;
    model.stays=new Map(saved?.stays);
    model.rides=new Map(saved?.rides);
    model.point=saved?.point;
    model.onPointChange=(point,moved)=>{
      if(!confirm) savedDraft.point=point;
      if(!moved) return;
      const destination=Rendezvous.start(model);
      const legs=model.people.map(row=>TimeUI.lookup(row,fewest,model.when)(destination));
      const answer=Schedule.suggest(model.people,legs,model.chosen);
      model.answer=answer;
      model.ok=answer.valid;
      model.at=answer.at??model.at;
      tabs.children[2].disabled=!model.ok;
      if(!confirm) refresh(false,place);
    };
    if(!confirm) model.onReturnChange=()=>{
      model.people.forEach(({returnTrip},i)=>{people[i].returnTrip=returnTrip;});
      refresh(false,ranked[selected]?.place);
    };
    go(0);
  }
  function canResume(p) {
    return savedDraft?.place===p && sameTrip();
  }
  function sameTrip() {
    return savedDraft && savedDraft.preset===plan && savedDraft.origins.length===rows.length &&
      rows.every((r,i)=>savedDraft.origins[i]===r && savedDraft.locations[i]===Travel.origin(r));
  }
  function pointFor(p) {
    return canResume(p)?savedDraft.point:undefined;
  }
  function destination(p) {
    return p && Rendezvous.target(p,pointFor(p));
  }
  function lastStop(p) {
    return canResume(p)?Rendezvous.end(savedDraft):plan||p;
  }
  function startAt() {
    return sameTrip()?savedDraft.at:null;
  }
  function personal() {
    const p=ranked[selected].place;
    const resume=canResume(p);
    build(p,rows,TimeUI.date,resume?savedDraft.title:'우리 모임',
      resume?savedDraft.stops:plan && plan!==p?[plan]:[],startAt());
  }
  function group(state,place,people,confirm) {
    const choice=state.choices.find(c=>c.place===place.id);
    build(place,people,{value:state.date,holiday:state.holiday},state.title,[],choice.at,confirm,!!choice.fewest);
    model.region=state.region;
  }
  function details(m) {
    const path=[Rendezvous.start(m),...m.stops];
    const stays=path.map(p=>m.stays?.get(p.id)??0);
    const rides=m.stops.map((p,i)=>m.rides?.get(Timeline.segment(path[i],p))??null);
    const extra={};
    if(stays.some(Boolean) || rides.some(n=>n!==null)) extra.timing={stays,rides};
    if(m.when.holiday) extra.holiday=true;
    if(m.point) extra.point=m.point;
    return extra;
  }
  function publicPlan(m) {
    return {place:m.place.id,at:m.at,stops:m.stops.map(p=>p.id),...details(m)};
  }
  function restoreDetails(m,data) {
    const {timing,holiday,point}=Rooms.details(data,m.stops.length+1,m.place);
    if(point) m.point=point;
    const path=[Rendezvous.start(m),...m.stops];
    if(holiday) m.when.holiday=true;
    if(timing) {
      m.stays=new Map(path.map((p,i)=>[p.id,timing.stays[i]]));
      m.rides=new Map();
      timing.rides.forEach((n,i)=>{
        if(n!=null) m.rides.set(Timeline.segment(path[i],path[i+1]),n);
      });
    }
    return m;
  }
  function confirmed(state,ownTrip=Rooms.onDate(state.me,state.date)?.returnTrip) {
    const fewest=!!state.choices?.find(c=>c.place===state.final.place)?.fewest;
    return restoreDetails({own:state.me,ownTrip,fewest,region:state.region,place:places[state.final.place],count:state.members.length,when:{value:state.date,holiday:state.holiday},title:state.title,
      at:state.final.at,stops:state.final.stops.map(id=>places[id]),final:true},state.final);
  }
  function final(state,ownTrip,ledger) {
    model=confirmed(state,ownTrip);
    model.ledger=ledger;
    go(2);
  }
  function start(){
    $('#openPlanner').onclick=personal;
    dialog.addEventListener('close',()=>{
      if(model && !model.final && !model.confirm && !inMap && choosing===-1 && !results.hidden) {
        drawResults();
        drawMap(false);
      }
    });
    $('#returnPlan').onclick=hideMap;
    document.addEventListener('keydown',event=>{
      if(!inMap || event.key!=='Escape') return;
      event.preventDefault();
      hideMap();
    });
  }
  function archive(event) {
    model={...event,final:true,archive:true,ledger:archiveBills.get(event.id)};
    go(2);
    archiveBills.set(event.id,model.ledger);
    $('#plannerTitle').textContent='보관한 약속';
  }
  return {start,group,final,archive,confirmed,details,publicPlan,restoreDetails,lastStop,startAt,pointFor,destination};
})();
