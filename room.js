'use strict';

const Rooms = (() => {
  const modes = ['KTX','SRT','일반열차','버스','항공'];
  function check(condition, message='모임 정보 형식을 확인해 주세요.') {
    if (!condition) throw Error(message);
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
    return {title:text(input.title,32),date:input.date,region:input.region||null,holiday:input.holiday===true};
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
  function member(input,catalog) {
    check(!!input);
    const person={name:text(input.name,12),place:placeId(input.place,catalog),
      ready:minute(input.ready,true),until:minute(input.until,true)};
    check(person.ready==null || person.until==null || person.ready<=person.until,'가능한 시각의 순서를 확인해 주세요.');
    if (input.mode) {
      check(modes.includes(input.mode));
      person.mode=input.mode;
      person.arrival=placeId(input.arrival,catalog,[input.mode==='항공'?'site':input.mode==='버스'?'terminal':'station']);
      if (input.mode==='항공') check(catalog.airports.includes(person.arrival));
    }
    return person;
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
  function finalPlan(input,catalog,region) {
    const final=proposal(input,catalog,region);
    check(final.at!=null && Array.isArray(input.stops) && input.stops.length<=6);
    const stops=input.stops.map(id=>placeId(id,catalog));
    check(new Set([...stops,final.place]).size===stops.length+1);
    return {...final,stops};
  }
  function create(settings,owner,host,catalog) {
    return {settings:config(settings,catalog),host,phase:'collect',revision:1,round:0,
      people:new Map([[host,member(owner,catalog)]]),votes:new Map(),choices:[],final:null};
  }

  function koreaDay(date,at,now=Date.now()) {
    const start=Date.parse(date+'T00:00:00+09:00');
    return {today:now>=start && now<start+86400000,remaining:start+at*60000-now};
  }
  function act(room,user,cmd,catalog,now=Date.now()) {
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
    check(room.phase!=='done','이미 확정한 모임이에요.');
    const host=room.host===user;
    const requireHost=()=>{
      check(host,'방장만 할 수 있어요.');
      check(cmd.revision===room.revision,'모임이 변경됐어요. 새로고침 후 다시 시도해 주세요.');
    };
    const reset=()=>{
      room.phase='collect';
      room.choices=[];
      room.round++;
      room.votes.clear();
    };
    switch(cmd.op) {
      case 'join': {
        const mine=room.people.get(user);
        check(room.phase==='collect' || mine,'투표가 시작됐어요. 방장에게 재모집을 요청하세요.');
        check(mine || room.people.size<8,'이미 8명이 모였어요.');
        const next=member(cmd.member,catalog);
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
        reset();
        room.choices=choices;
        room.phase='vote';
        break;
      }
      case 'vote':
        check(room.phase==='vote' && room.round===cmd.round,'새 투표를 확인해 주세요.');
        check(room.people.has(user),'먼저 모임에 참여해 주세요.');
        check(room.choices.some(c=>c.place===cmd.place),'후보를 선택해 주세요.');
        if (room.votes.get(user)===cmd.place) return;
        room.votes.set(user,cmd.place);
        break;
      case 'confirm': {
        requireHost();
        check(room.phase==='vote','먼저 투표를 시작하세요.');
        const final=finalPlan(cmd.final,catalog,room.settings.region);
        check(room.choices.some(c=>c.place===final.place),'투표 후보 중에서 골라주세요.');
        for (const p of room.people.values()) {
          check((p.ready==null || final.at>=p.ready) && (p.until==null || final.at<=p.until),'참여자가 가능한 시간을 확인해 주세요.');
        }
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
      choices:room.choices,counts:room.choices.map(c=>[...room.votes.values()].filter(id=>id===c.place).length),
      mine:room.votes.get(user)??null,final:room.final};
  }
  return {create,view,act,check,config,member,candidates,finalPlan,dateValid,modes,koreaDay};
})();
if (typeof module!=='undefined') module.exports=Rooms;
