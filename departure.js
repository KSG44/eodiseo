'use strict';

const Departure=(()=>{
  function estimate({at,buffer,leg,ready}) {
    if(!leg) return null;
    const leave=at-buffer-leg.minutes;
    return {leave,short:Math.max(0,(ready??0)-leave)};
  }

  function participants(m) {
    if(!m.final) return m.people;
    const slot=Rooms.onDate(m.own,m.when.value);
    if(!Number.isInteger(m.own?.place) || !slot) return [];
    return [{place:places[m.own.place],ready:slot.ready,
      arrival:slot.mode?{mode:slot.mode,place:places[slot.arrival]}:null}];
  }

  function route(m,row,arrivalBy) {
    if(!row || arrivalBy<0) return null;
    const target=Rendezvous.start(m);
    if(m.fewest || row.manual?.has(target.pinKey??target)) return TimeUI.lookup(row,m.fewest,m.when)(target);
    return TimeUI.arriveBy(target,arrivalBy,m.when,!!row.arrival)(Travel.origin(row));
  }

  function download(m,leave,alight) {
    const text=calendarFile({
      title:(alight?'하차 마감 · ':'출발 · ')+m.place.name,
      date:m.when.value,minute:leave,duration:Math.max(1,m.at-leave),
      location:[m.place.name,Rendezvous.label(m.place,m.point)].filter(Boolean).join(' · '),
      description:'약속 '+TimeUI.clock(m.at)+' · '+urlOf(Rendezvous.start(m))
    });
    const link=element('a');
    link.href=URL.createObjectURL(new Blob([text],{type:'text/calendar;charset=utf-8'}));
    link.download='어디서볼까-출발-'+m.when.value+'.ics';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),45000);
  }

  function render(m) {
    const {button,hint,field,input,pair}=UI;
    const {clock}=TimeUI;
    const people=participants(m);
    const box=element('details','departure');
    box.append(element('summary','','내 출발 시각과 캘린더'));
    const who=element('select');
    who.id='departPerson';
    people.forEach((row,i)=>{
      const prefix=people.length===1?'':(row.nick||letter(i))+' · ';
      who.add(new Option(prefix+Travel.origin(row).name,String(i)));
    });
    if(people.length>1) box.append(field('출발지',who));
    const buffer=input('departBuffer','number',10);
    const minutes=input('departMinutes','number');
    for(const control of [buffer,minutes]) {
      control.min='0';
      control.inputMode='numeric';
      control.oninput=show;
    }
    buffer.max='180';
    buffer.required=true;
    minutes.max='1439';
    const output=element('div','departure-result');
    output.setAttribute('role','status');
    const add=button('내 출발 일정 받기',()=>{},'outline wide');
    add.id='departCalendar';
    const overrides=new Map();
    const index=()=>who.selectedIndex;
    minutes.oninput=()=>{overrides.set(index(),minutes.value);show();};
    who.onchange=()=>{minutes.value=overrides.get(index())??'';show();};
    box.append(pair(field('여유 시간(분)',buffer),field('이동 시간(분)',minutes)),output,add,
      hint('개인 일정 파일에는 목적지와 시각만 담겨요. 실제 교통편은 출발 전에 확인하세요.'));
    function show(){
      const row=people[index()];
      const alight=!!row?.arrival;
      const extra=buffer.valueAsNumber;
      output.replaceChildren();
      add.disabled=true;
      add.textContent=alight?'내 하차 일정 받기':'내 출발 일정 받기';
      minutes.placeholder=row?'자동 계산':'직접 입력';
      if(!buffer.validity.valid || !minutes.validity.valid){
        output.append(hint('여유 시간은 0~180분, 이동 시간은 0~1439분 사이 정수로 입력하세요.'));
        return;
      }
      if(m.at<extra) {
        output.append(hint('여유 시간이 약속 시각보다 길어요. 같은 날 안에서 조정하세요.'));
        return;
      }
      const leg=minutes.value?{mode:'manual',minutes:minutes.valueAsNumber}:route(m,row,m.at-extra);
      const answer=estimate({at:m.at,buffer:extra,ready:row?.ready,leg});
      if(!answer) {
        output.append(hint('약속 장소까지 확인한 이동 시간을 직접 입력하세요.'));
        return;
      }
      const {leave,short}=answer;
      if(leave<0) {
        output.append(hint('전날 출발이 필요해요. 약속 시각이나 여유 시간을 조정하세요.'));
        return;
      }
      const action=alight?row.arrival.mode+' 하차 마감':'출발';
      output.append(element('strong','',clock(leave)+' '+action),
        hint(Transit.modes[leg.mode]+' · 이동 '+leg.minutes+'분 + 여유 '+extra+'분 · '+clock(m.at)+' 약속'));
      if(alight) output.append(hint(row.arrival.place.name+'에 내린 뒤부터 계산해요. 표의 출발 시각은 따로 확인하세요.'));
      if(short) {
        output.append(element('p','return-warning',(alight?'표에 적힌 도착':'출발 가능')+' 시각 '+clock(row.ready)+' 기준 '+short+'분이 부족해요.'));
        return;
      }
      add.disabled=false;
      add.onclick=()=>download(m,leave,alight);
    }
    box.ontoggle=()=>{if(box.open) show();};
    return box;
  }
  return {estimate,render};
})();
if(typeof module!=='undefined') module.exports=Departure;
