'use strict';

const Rooms = (() => {
  const prep=typeof module==='undefined'?Prep:require('./prep.js');
  const modes = ['KTX','SRT','일반열차','버스','항공'];
  function check(condition, message='모임 정보 형식을 확인해 주세요.',status=400) {
    if (!condition) throw Object.assign(Error(message),{status});
  }
  function text(value, limit) {
    check(typeof value==='string' && value.trim().length && value.length<=limit &&
      !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value),'이름이나 제목을 확인해 주세요.');
    return value.trim();
  }
  function dateValid(value) {
    if (typeof value!=='string' || !/^20\d\d-\d\d-\d\d$/.test(value)) return false;
    const d=new Date(value+'T00:00:00Z');
    return !isNaN(d) && d.toISOString().startsWith(value);
  }
  function config(input,catalog) {
    check(input && dateValid(input.date),'날짜를 확인해 주세요.');
    check(input.region==null || catalog.regions.includes(input.region),'만날 지역을 확인해 주세요.');
    const settings={title:text(input.title,32),date:input.date,region:input.region||null,holiday:input.holiday===true};
    if(input.dates!==undefined) {
      check(Array.isArray(input.dates) && input.dates.length>=2 && input.dates.length<=3,'날짜 후보는 세 개까지 정할 수 있어요.');
      settings.dates=input.dates.map(d=>{
        check(dateValid(d?.date),'날짜 후보를 확인해 주세요.');
        return {date:d.date,holiday:d.holiday===true};
      });
      check(new Set(settings.dates.map(d=>d.date)).size===settings.dates.length,'서로 다른 날짜를 골라 주세요.');
      const first=settings.dates[0];
      check(first.date===settings.date,'첫 번째 날짜를 확인해 주세요.');
      settings.holiday=first.holiday;
    }
    return settings;
  }
  function placeId(id,catalog,kinds) {
    check(Number.isInteger(id) && id>=0 && id<catalog.kinds.length &&
      (!kinds || kinds.includes(catalog.kinds[id])),'장소를 다시 선택해 주세요.');
    return id;
  }
  function minute(n,optional=false) {
    if (n==null && optional) return null;
    check(Number.isInteger(n) && n>=0 && n<1440,'시각은 같은 날 안에서 선택해 주세요.');
    return n;
  }
  function availability(input) {
    const ready=minute(input.ready,true), until=minute(input.until,true);
    check(ready==null || until==null || ready<=until,'가능한 시각의 순서를 확인해 주세요.');
    return {ready,until};
  }
  function onDate(person,date) {
    if(!person?.windows) return person??undefined;
    const slot=person.windows.find(w=>w.date===date);
    if(!slot) return;
    const {mode,arrival,returnTrip}=slot.transport??person;
    return {...slot,mode,arrival,returnTrip};
  }
  function transport(input,catalog) {
    check(input && typeof input==='object' && !Array.isArray(input),'교통편을 다시 확인해 주세요.');
    const trip={};
    if (input.mode!==undefined && input.mode!=='') {
      check(modes.includes(input.mode));
      trip.mode=input.mode;
      trip.arrival=placeId(input.arrival,catalog,[input.mode==='항공'?'site':input.mode==='버스'?'terminal':'station']);
      if (input.mode==='항공') check(catalog.airports.includes(trip.arrival));
    } else check(input.arrival==null);
    if(input.returnTrip!=null) {
      const {station,departure,buffer}=input.returnTrip;
      placeId(station,catalog,['station','terminal','site']);
      if(catalog.kinds[station]==='site') check(catalog.airports?.includes(station),'귀가편 출발지를 다시 골라 주세요.');
      check(Number.isInteger(buffer) && buffer>=0 && buffer<=180,'탑승 여유 시간은 0~180분으로 입력해 주세요.');
      trip.returnTrip={station,departure:minute(departure),buffer};
    }
    return trip;
  }
  function member(input,catalog,dates,region) {
    check(!!input);
    const person={name:text(input.name,12),place:placeId(input.place,catalog)};
    if(dates) {
      check(Array.isArray(input.windows) && input.windows.length<=dates.length,'날짜별 참여 가능 여부를 확인해 주세요.');
      person.windows=[];
      for(const {date} of dates) {
        const entry=input.windows.find(w=>w?.date===date);
        if(!entry) continue;
        const slot={date,...availability(entry)};
        if(entry.transport!==undefined) slot.transport=transport(entry.transport,catalog);
        person.windows.push(slot);
      }
      check(person.windows.length===input.windows.length,'후보 날짜마다 한 번씩만 입력해 주세요.');
    } else {
      check(input.windows===undefined);
      Object.assign(person,availability(input));
    }
    if(input.travelLimit!=null){
      check(Number.isInteger(input.travelLimit) && input.travelLimit>=1 && input.travelLimit<=360,'이동 한도는 1~360분으로 입력하세요.');
      person.travelLimit=input.travelLimit;
    }
    if(input.suggestion!==undefined) person.suggestion=proposal({place:input.suggestion},catalog,region).place;
    return Object.assign(person,transport(input,catalog));
  }
  function proposal(input,catalog,region) {
    check(input);
    const place=placeId(input.place,catalog,['station','terminal','cafe','food','park','site']);
    if (catalog.areas && region) {
      const area=catalog.areas[place];
      check(area===region || area.startsWith(region+' '),'모임 지역에 포함된 후보를 선택해 주세요.');
    }
    if (catalog.kinds[place]==='site') check(catalog.airports.includes(place));
    return {place,at:minute(input.at,true)};
  }
  function candidates(list,catalog,region) {
    check(Array.isArray(list) && list.length>=1 && list.length<=3);
    const result=list.map(p=>{
      const choice=proposal(p,catalog,region);
      if(p.fewest===true) choice.fewest=true;
      return choice;
    });
    check(new Set(result.map(c=>c.place)).size===result.length);
    return result;
  }
  function details(input,count,center) {
    const extra={};
    if(input.point!==undefined) {
      const {label,lat,lon}=input.point||{};
      const point={label:text(label,40)};
      if(lat!==undefined || lon!==undefined) {
        check(Number.isFinite(lat) && Number.isFinite(lon) && lat>=33 && lat<=39 && lon>=124 && lon<=132,
          '지도에 찍은 지점을 확인해 주세요.');
        point.lat=+lat.toFixed(6);
        point.lon=+lon.toFixed(6);
        const geo=typeof module==='undefined'?Meet:require('./meet.js');
        check(center && geo.distance(center,point)<=2,'약속 장소에서 2km 이내에 핀을 찍어 주세요.');
      }
      extra.point=point;
    }
    if(input.timing!==undefined) {
      const t=input.timing;
      check(Array.isArray(t?.stays) && t.stays.length===count &&
        Array.isArray(t.rides) && t.rides.length===count-1,'일정과 이동 구간을 확인해 주세요.');
      const duration=n=>{
        check(Number.isInteger(n) && n>=0 && n<1440,'일정 시간은 0~1439분으로 입력하세요.');
        return n;
      };
      extra.timing={stays:Array.from(t.stays,duration),rides:Array.from(t.rides,n=>n===null?null:duration(n))};
    }
    if(input.holiday===true) extra.holiday=true;
    return extra;
  }
  function finalPlan(input,catalog,region) {
    const final=proposal(input,catalog,region);
    check(final.at!=null && Array.isArray(input.stops) && input.stops.length<=6);
    const stops=input.stops.map(id=>placeId(id,catalog));
    check(new Set([...stops,final.place]).size===stops.length+1);
    const i=final.place*2;
    const xy=catalog.coordinates;
    const center=xy ? {lon:(12700000+xy[i])/100000,lat:(3700000+xy[i+1])/100000} : catalog.places?.[final.place];
    return {...final,stops,...details(input,stops.length+1,center)};
  }
  function create(settings,owner,host,catalog,now=Date.now()) {
    if(settings?.kind==='today') {
      const {title,date}=config({title:settings.title,date:settings.date},catalog);
      const final=finalPlan(settings.final,catalog);
      check(koreaDay(date,final.at,now).today,'한국 시간으로 약속 당일에만 모임을 열 수 있어요.');
      return {settings:{kind:'today',title,date},host,phase:'done',revision:1,round:0,final,
        people:new Map([[host,{name:text(owner?.name,12)}]]),votes:new Map(),choices:[]};
    }
    const options=config(settings,catalog);
    return {settings:options,host,phase:'collect',revision:1,round:0,
      people:new Map([[host,member(owner,catalog,options.dates,options.region)]]),votes:new Map(),choices:[],final:null};
  }

  function koreaDay(date,at,now=Date.now()) {
    const start=Date.parse(date+'T00:00:00+09:00');
    return {today:now>=start && now<start+86400000,remaining:start+at*60000-now};
  }
  function tally(choices,ballots){
    const summary=choices.map(()=>({yes:0,ok:0,no:0}));
    for(const ballot of ballots) ballot.forEach((rating,i)=>summary[i][rating]++);
    const best=summary.reduce((a,b)=>{
      if(a.no!==b.no) return a.no<b.no?a:b;
      return a.yes>=b.yes?a:b;
    });
    return {summary,winner:summary.indexOf(best)};
  }
  function memberIds(room){
    return room.memberIds??Array.from(room.people.keys(),(_,i)=>i);
  }
  function act(room,user,cmd,catalog,now=Date.now()) {
    const before=room.revision;
    apply(room,user,cmd,catalog,now);
    if(room.phase==='done' && room.revision!==before){
      if(cmd.op==='journey' || cmd.op==='prep') room.planRevision??=before;
      else room.planRevision=room.revision;
    }
  }

  function apply(room,user,cmd,catalog,now){
    if(cmd.op==='advance' || cmd.op==='replan'){
      check(room.phase==='done' && room.host===user,'확정한 모임의 방장만 일정을 변경할 수 있어요.',403);
      const minimum=room.planRevision??room.revision;
      check(Number.isSafeInteger(cmd.revision) && cmd.revision>=minimum && cmd.revision<=room.revision,
        '일정이나 참여자가 바뀌었어요. 새로고침 후 다시 확인하세요.',409);
      if(cmd.op==='replan'){
        check(['rain','closed','delay','return'].includes(cmd.reason));
        const old=room.final;
        const plan=finalPlan(cmd.final,catalog,room.settings.region);
        check(plan.place===old.place && plan.at===old.at && plan.holiday===old.holiday &&
          JSON.stringify(plan.point)===JSON.stringify(old.point),'확정한 집결지와 시각은 그대로 유지해 주세요.');
        const step=room.courseStep??0;
        check(step<=old.stops.length,'이미 마친 일정이에요.');
        for(let i=0;i<step;i++){
          check(plan.stops[i]===old.stops[i] &&
            (plan.timing?.stays[i]??0)===(old.timing?.stays[i]??0) &&
            (plan.timing?.rides[i]??null)===(old.timing?.rides[i]??null),'이미 진행한 구간은 바꿀 수 없어요.');
        }
        if(JSON.stringify(plan)===JSON.stringify(old)) return;
        room.final=plan;
        room.changeReason=cmd.reason;
        room.revision++;
        return;
      }
      check(koreaDay(room.settings.date,room.final.at,now).today,'약속 당일에만 진행할 수 있어요.');
      const step=cmd.step;
      check(step===null || Number.isInteger(step) && step>=0 && step<=room.final.stops.length+1,'일정 순서를 확인하세요.');
      if((room.courseStep??null)===step) return;
      if(step===null) delete room.courseStep;
      else room.courseStep=step;
      room.revision++;
      return;
    }
    if(cmd.op==='prep') return prep.act(room,user,cmd);
    if(cmd.op==='journey') {
      const mine=room.people.get(user);
      check(mine && room.phase==='done' && koreaDay(room.settings.date,room.final.at,now).today,
        '약속 당일에만 참여자가 상태를 바꿀 수 있어요.');
      const {step,minutes}=cmd;
      check(['waiting','moving','arrived','late'].includes(step));
      const journey={step};
      if(step==='late') {
        check(Number.isInteger(minutes) && minutes>=1 && minutes<=180,'늦는 시간은 1~180분으로 입력하세요.');
        journey.minutes=minutes;
      }
      if(mine.journey?.step===step && mine.journey.minutes===journey.minutes) return;
      mine.journey=journey;
      room.revision++;
      return;
    }
    if(cmd.op==='leave' && room.phase==='done' && (room.settings.kind==='today' || room.prep?.items.length)) {
      check(user!==room.host && room.people.has(user));
      room.memberIds=memberIds(room);
      room.memberIds.splice([...room.people.keys()].indexOf(user),1);
      room.people.delete(user);
      room.votes.delete(user);
      room.revision++;
      prep.membersChanged(room,user);
      return;
    }
    if(room.settings.kind==='today' && cmd.op==='join') {
      const mine=room.people.get(user);
      check(koreaDay(room.settings.date,room.final.at,now).today,'약속 당일에만 참여할 수 있어요.');
      const name=text(cmd.member?.name,12);
      if(mine?.name===name) return;
      check(!mine,'이미 참여 중이에요.');
      check(room.people.size<8,'이미 8명이 모였어요.');
      for(const p of room.people.values()) check(p.name!==name,'다른 닉네임으로 참여해 주세요.');
      room.memberIds=[...memberIds(room),room.revision+1];
      room.people.set(user,{name});
      room.revision++;
      prep.membersChanged(room,user);
      return;
    }
    check(room.phase!=='done','이미 확정한 모임이에요.');
    const host=room.host===user;
    const requireHost=()=>{
      check(host,'방장만 할 수 있어요.');
      check(cmd.revision===room.revision,'모임이 변경됐어요. 새로고침 후 다시 시도해 주세요.');
    };
    const {dates}=room.settings;
    const checkTime=(date,at)=>{
      for(const p of room.people.values()) {
        const w=onDate(p,date);
        check(w && (w.ready==null || at>=w.ready) && (w.until==null || at<=w.until),'참여자가 가능한 날짜와 시간을 확인해 주세요.');
      }
    };
    const reset=()=>{
      if(dates) Object.assign(room.settings,dates[0]);
      room.phase='collect';
      room.choices=[];
      room.round++;
      room.votes.clear();
      delete room.smart;
    };
    switch(cmd.op) {
      case 'join': {
        const mine=room.people.get(user);
        check(room.phase==='collect' || mine,'투표가 시작됐어요. 방장에게 재모집을 요청하세요.');
        check(mine || room.people.size<8,'이미 8명이 모였어요.');
        const next=member(cmd.member,catalog,dates,room.settings.region);
        if (JSON.stringify(next)===JSON.stringify(mine)) return;
        for (const [id,p] of room.people) check(id===user || p.name!==next.name,'다른 닉네임으로 참여해 주세요.');
        room.people.set(user,next);
        reset();
        break;
      }
      case 'leave':
        check(!host && room.people.has(user));
        room.people.delete(user);
        reset();
        break;
      case 'collect':
        requireHost();
        reset();
        break;
      case 'ballot': {
        requireHost();
        check(room.people.size>=2 && room.phase==='collect','참여자를 두 명 이상 모아주세요.');
        const choices=candidates(cmd.choices,catalog,room.settings.region);
        const day=dates?.find(d=>d.date===cmd.date);
        if(dates) {
          check(day,'후보 날짜 중 하나를 골라 주세요.');
          for(const c of choices) {
            check(c.at!=null,'모두 만날 수 있는 시각을 먼저 확인해 주세요.');
            checkTime(day.date,c.at);
          }
        }
        reset();
        if(day) Object.assign(room.settings,day);
        if(cmd.smart===true) room.smart=true;
        room.choices=choices;
        room.phase='vote';
        break;
      }
      case 'vote':
        check(room.phase==='vote' && room.round===cmd.round,'새 투표를 확인해 주세요.');
        check(room.people.has(user),'먼저 모임에 참여해 주세요.');
        if(room.smart){
          const ratings=cmd.ratings;
          check(Array.isArray(ratings) && ratings.length===room.choices.length &&
            Array.from(ratings).every(v=>['yes','ok','no'].includes(v)),'후보마다 선호도를 골라주세요.');
          if(ratings.every((v,i)=>v===room.votes.get(user)?.[i])) return;
          room.votes.set(user,[...ratings]);
          break;
        }
        check(room.choices.some(c=>c.place===cmd.place),'후보를 선택해 주세요.');
        if (room.votes.get(user)===cmd.place) return;
        room.votes.set(user,cmd.place);
        break;
      case 'confirm': {
        requireHost();
        check(room.phase==='vote','먼저 투표를 시작하세요.');
        const final=finalPlan(cmd.final,catalog,room.settings.region);
        check(room.choices.some(c=>c.place===final.place),'투표 후보 중에서 골라주세요.');
        check(cmd.date==null || room.settings.date===cmd.date,'투표 날짜를 확인해 주세요.');
        checkTime(room.settings.date,final.at);
        room.final=final;
        room.phase='done';
        break;
      }
      default: check(false);
    }
    room.revision++;
  }

  function view(room,user) {
    const host=room.host===user;
    const me=room.people.get(user)||null;
    const members=[...room.people.values()].map(p=>{
      if(host) return p;
      return me && p.journey ? {name:p.name,journey:p.journey} : {name:p.name};
    });
    return {...room.settings,phase:room.phase,revision:room.revision,round:room.round,
      host,me,members,
      ...(me && room.changeReason?{changeReason:room.changeReason}:{}),
      ...(me && room.courseStep!=null?{courseStep:room.courseStep}:{}),
      ...(me && room.phase==='done'?{prep:prep.view(room,user),memberIds:memberIds(room)}:{}),
      choices:room.choices,counts:room.choices.map(c=>[...room.votes.values()].filter(id=>id===c.place).length),
      ...(room.smart?{smart:true,voters:room.votes.size,...tally(room.choices,room.votes.values())}:{}),
      mine:room.votes.get(user)??null,final:room.final};
  }
  return {create,view,act,check,config,member,onDate,candidates,details,finalPlan,dateValid,modes,koreaDay};
})();
if (typeof module!=='undefined') module.exports=Rooms;
