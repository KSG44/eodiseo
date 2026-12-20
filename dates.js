'use strict';

const DateOptions=(()=>{
  const title=date=>Rooms.dateValid(date) ? date+' ('+'일월화수목금토'[new Date(date+'T00:00:00Z').getUTCDay()]+')' : '날짜 선택';

  function editor({date,holiday,mode,state,mine}){
    const {button,input,field,pair,hint}=UI;
    const options=element('div','date-options');
    const times=element('div','date-times');
    const add=button('날짜 후보 추가',()=>{
      const last=entries.at(-1).date.value;
      const next=Rooms.dateValid(last)?new Date(Date.parse(last)+86400000).toISOString().slice(0,10):'';
      const entry=append({date:next});
      render();
      entry.date.focus();
    },'outline');
    add.id='addDate';
    const entries=[];
    const toTime=n=>n==null?'':TimeUI.clock(n);
    const minutes=control=>control.value ? Math.floor(control.valueAsNumber/60000) : null;
    const fromLabel=()=>mode.value?'표에 적힌 도착 시각':'출발 가능 시각';
    function append(day){
      const first=!entries.length;
      const w=mine && Rooms.onDate(mine,day?.date);
      const enabled=input('','checkbox');
      enabled.checked=!mine?.windows || !!w;
      const from=input('','time',toTime(w?.ready)), until=input('','time',toTime(w?.until));
      const entry={
        date:first ? date : input('','date',day.date),
        holiday:first ? holiday : input('','checkbox'),
        from,until,enabled,
        readyField:field(fromLabel(),from),caption:element('span')
      };
      if(day) {
        entry.date.value=day.date;
        entry.holiday.checked=!!day.holiday;
      }
      entry.date.oninput=()=>{entry.caption.textContent=title(entry.date.value)+' 참여 가능';};
      entries.push(entry);
      return entry;
    }
    function render(){
      const multiple=entries.length>1;
      options.replaceChildren();
      times.replaceChildren();
      if(multiple) times.append(hint('가능한 날만 체크하세요. 시각을 비우면 종일 가능해요. 출발지와 귀가편은 모든 날짜에 같게 적용돼요.'));
      entries.forEach((entry,i)=>{
        const {date,holiday,from,until,enabled,readyField,caption}=entry;
        const suffix=i?String(i+1):'';
        from.id='memberReady'+suffix;
        until.id='memberUntil'+suffix;
        if(i && !state){
          date.id='groupDate'+suffix;
          holiday.id='groupHoliday'+suffix;
          const label=element('label','check-label');
          label.append(holiday,'공휴일 시간표');
          const remove=button('삭제',()=>{
            entries.splice(i,1);
            render();
            add.focus();
          },'text-action');
          remove.setAttribute('aria-label','날짜 후보 '+suffix+' 삭제');
          const controls=element('div','day-settings');
          controls.append(label,remove);
          options.append(pair(field('날짜 후보 '+suffix,date),controls));
        }
        const inputs=pair(readyField,field('늦어도 만날 시각',until));
        if(multiple){
          enabled.id='available'+(i+1);
          const check=element('label','check-label');
          date.oninput();
          check.append(enabled,caption);
          const block=element('div','date-window');
          block.append(check,inputs);
          times.append(block);
          enabled.onchange=()=>{
            inputs.hidden=!enabled.checked;
            from.disabled=until.disabled=!enabled.checked;
          };
          enabled.onchange();
        } else {
          enabled.checked=true;
          from.disabled=until.disabled=false;
          times.append(inputs);
        }
      });
      if(entries.length<3) options.append(add);
    }
    if(state?.dates) state.dates.forEach(append);
    else append();
    render();
    mode.addEventListener('change',()=>{
      for(const entry of entries){
        entry.from.value='';
        entry.readyField.firstChild.textContent=fromLabel();
      }
    });
    return {
      options,times,
      dates:()=>entries.length>1?entries.map(e=>({date:e.date.value,holiday:e.holiday.checked})):undefined,
      read(){
        const values=e=>({ready:minutes(e.from),until:minutes(e.until)});
        if(entries.length===1) return values(entries[0]);
        return {windows:entries.filter(e=>e.enabled.checked).map(e=>({date:e.date.value,...values(e)}))};
      }
    };
  }

  function overlap(people,legs) {
    const intervals=[];
    let worst=0,total=0,earliest=0,latest=1439;
    people.forEach(({ready,until},i)=>{
      const travel=legs[i]?.minutes;
      if(travel==null) return;
      total+=travel;
      worst=Math.max(worst,travel);
      const from=(ready??0)+travel,to=until??1439;
      intervals.push({from,to,fixed:ready!=null});
      earliest=Math.max(earliest,from);
      latest=Math.min(latest,to);
    });
    let count=0,at=null;
    for(const {from:t} of intervals){
      const present=intervals.filter(w=>w.from<=t && t<=w.to).length;
      if(present>count || present===count && present && t<at) {count=present;at=t;}
    }
    if(count && at<720) {
      const available=intervals.filter(w=>w.from<=at && at<=w.to);
      if(!available.some(w=>w.fixed)) at=Math.min(720,...available.map(w=>w.to));
    }
    const missing=people.length-intervals.length;
    return {count,at,missing,gap:Math.max(0,earliest-latest),worst,total};
  }

  function compare(a,b) {
    return b.count-a.count || a.missing-b.missing || (a.absent??0)-(b.absent??0) ||
      a.gap-b.gap || a.worst-b.worst || a.total-b.total;
  }

  function best(day,people,locations) {
    const lookups=people.map(p=>TimeUI.lookup(p,false,{value:day.date,holiday:day.holiday}));
    if(!people.length || !locations.length) return overlap(people,[]);
    let top;
    for(const place of locations){
      const legs=lookups.map(lookup=>lookup(place));
      const match=overlap(people,legs);
      if(top && compare(match,top)>=0) continue;
      top={...match,place};
      if(top.count===people.length) top.at=Schedule.suggest(people,legs).suggested;
    }
    return top;
  }

  function compareDays(state,rowsFor,choose) {
    const {button,hint}=UI;
    const total=state.members.length;
    const airports=state.members.filter(p=>p.mode==='항공').map(p=>places[p.arrival]);
    const locations=[...candidates.station,...new Set(airports)].filter(p=>Meet.within(p,state.region));
    const days=state.dates.map(day=>{
      const people=rowsFor(day.date);
      return {...day,...best(day,people,locations),absent:total-people.length};
    }).sort(compare);
    const box=element('div','date-overview');
    box.append(hint('출발 가능한 시각에 이동 시간을 더해 역과 터미널에서 함께 만날 수 있는 인원을 비교했어요.'));
    for(const d of days){
      const card=element('section','date-result');
      card.dataset.date=d.date;
      const full=d.count===total;
      card.classList.toggle('fits',full);
      const heading=element('div','day-settings');
      const text=full?'전원 가능':d.absent===total?'전원 불참':!d.count && d.missing?'경로 확인 필요':
        d.count?'최대 '+d.count+'/'+total+'명':'0/'+total+'명 · 조율 필요';
      heading.append(element('strong','',title(d.date)),element('span','stage',text));
      card.append(heading);
      if(d.place && d.count) {
        card.append(element('p','day-pick',TimeUI.clock(d.at)+' · '+d.place.name));
      }
      const notes=[];
      if(full) notes.push('가장 긴 이동 '+TimeUI.duration(d.worst));
      if(d.absent && d.absent<total) notes.push(d.absent+'명 불참');
      if(d.gap) notes.push((d.absent || d.missing?'경로가 확인된 일행의 ':'')+'합류 시간 '+d.gap+'분 부족');
      if(d.missing) notes.push(d.missing+'명 경로 미확인');
      if(!d.absent && !full) notes.push(d.missing?'거리순 후보에서 이동 시간을 직접 입력할 수 있어요.':'다른 장소를 비교하거나 이동 시간을 직접 입력해 보세요.');
      if(notes.length) card.append(hint(notes.join(' · ')));
      if(!d.absent){
        const open=button(full?'이 날짜로 장소 고르기':'다른 장소와 시간 비교',()=>choose(d),full?'soft':'outline');
        open.setAttribute('aria-label',title(d.date)+' '+open.textContent);
        card.append(open);
      }
      box.append(card);
    }
    if(!days.some(d=>d.count===total)) box.append(hint('전원이 가능한 조건이 필요해요. 참여자는 모임의 ‘내 정보 수정’에서 날짜와 시간을 바꿀 수 있어요.'));
    return box;
  }
  return {editor,overlap,compare,compareDays};
})();
if(typeof module!=='undefined') module.exports=DateOptions;
