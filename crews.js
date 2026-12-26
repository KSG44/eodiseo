'use strict';

const Crews=(()=>{
  const valid=(s,n)=>typeof s==='string' && s.trim() && s.length<=n;
  function read(plan){
    const crew=plan.crew;
    if(!valid(crew?.name,24) || !Array.isArray(crew.members) || crew.members.length<2 || crew.members.length>8 ||
      !crew.members.every(m=>valid(m?.name,12) && (m.minutes===null || Number.isInteger(m.minutes) && m.minutes>=0 && m.minutes<1440)) ||
      new Set(crew.members.map(m=>m.name)).size!==crew.members.length) return;
    return crew;
  }
  function summarize(plans,today){
    const groups=new Map();
    for(const plan of plans){
      const crew=read(plan);
      if(!crew) continue;
      if(!groups.has(crew.name)) groups.set(crew.name,{name:crew.name,latest:plan,people:new Map(),visits:new Map(),events:new Set()});
      const group=groups.get(crew.name);
      for(const {name} of crew.members) if(!group.people.has(name)) group.people.set(name,{name,count:0,total:0,extra:0});
      const event=plan.event;
      if(!event || typeof event.date!=='string' || !Number.isInteger(event.at) || event.date>today || !Array.isArray(event.place) || typeof event.place[1]!=='string') continue;
      const key=event.date+'|'+event.at+'|'+event.place[1];
      if(group.events.has(key)) continue;
      group.events.add(key);
      const place=event.place[1];
      group.visits.set(place,(group.visits.get(place)??0)+1);
      const known=crew.members.filter(m=>m.minutes!=null);
      if(known.length<2) continue;
      const mean=known.reduce((sum,m)=>sum+m.minutes,0)/known.length;
      for(const m of known){
        const person=group.people.get(m.name);
        person.count++;
        person.total+=m.minutes;
        person.extra+=m.minutes-mean;
      }
    }
    return [...groups.values()];
  }
  function suggest(group,names){
    return [...group.people.values()].filter(p=>p.extra>0 && names.includes(p.name))
      .sort((a,b)=>b.extra-a.extra || b.total-a.total)[0];
  }
  function editor(plans,m){
    const box=$('#keepCrew');
    box.replaceChildren();
    const people=m?.final?Together.historyPeople(m):m?.people||rows;
    box.hidden=people.length<2;
    if(box.hidden) return ()=>null;
    const {input,field,hint}=UI;
    const opt=input('crewConsent','checkbox');
    const label=element('label','check-label');
    label.append(opt,'단골 모임으로 기억하기');
    const fields=element('div','crew-fields');
    fields.hidden=true;
    const group=input('crewName','text',people[0].crew||'',24);
    group.placeholder='예) 대학 친구들';
    const names=element('datalist');
    names.id='crewOptions';
    for(const info of summarize(plans,TimeUI.today())) names.append(new Option(info.name,info.name));
    group.setAttribute('list',names.id);
    fields.append(field('같은 그룹은 같은 이름으로 저장해요',group),names,
      hint('동의받은 별명과 예상 이동 시간만 이 기기에 기록하세요. 교통편은 내린 곳부터 계산해요. 모임 링크에 올리지 않아요.'));
    const inputs=people.map((row,i)=>{
      const alias=input('crewAlias'+i,'text',row.nick||letter(i),12);
      const line=UI.pair(field(letter(i)+' 별명',alias));
      let minutes;
      if(m){
        minutes=input('crewMinutes'+i,'number','');
        minutes.min='0';minutes.max='1439';minutes.placeholder='미기록';
        line.append(field('이동(분)',minutes));
      }
      fields.append(line);
      return {alias,minutes};
    });
    let loaded=false;
    opt.onchange=()=>{
      fields.hidden=!opt.checked;
      for(const el of fields.querySelectorAll('input')) el.disabled=!opt.checked;
      if(!loaded && opt.checked && m){
        loaded=true;
        const dest=Rendezvous.start(m);
        people.forEach((row,i)=>{
          inputs[i].minutes.value=TimeUI.lookup(row,!!m.fewest,m.when)(dest)?.minutes??'';
        });
      }
    };
    box.append(label,fields);
    return ()=>{
      if(!opt.checked) return null;
      const name=group.value.trim();
      const members=inputs.map(({alias,minutes})=>({name:alias.value.trim(),minutes:minutes?.value?minutes.valueAsNumber:null}));
      return read({crew:{name,members}}) || false;
    };
  }
  function render(root,groups,repeat,forget){
    for(const group of groups){
      const card=element('details','crew-card');
      const summary=element('summary','',group.name+' · 지난 약속 '+group.events.size+'회');
      const people=[...group.people.values()];
      const names=people.map(p=>p.name);
      const focus=suggest(group,names);
      card.append(summary,UI.hint(names.join(' · ')));
      if(focus) card.append(element('strong','','다음 약속은 '+focus.name+' 님 쪽이 어때요?'));
      for(const p of people) if(p.count){
        card.append(UI.hint(p.name+' · '+p.count+'회 평균 '+Math.round(p.total/p.count)+'분 · 일행 평균 대비 누적 '+(p.extra>0?'+':'')+Math.round(p.extra)+'분'));
      }
      if(group.visits.size) card.append(UI.hint('만난 곳 · '+[...group.visits].map(([key,n])=>key.split('|').slice(3).join('|')+' '+n+'회').join(', ')));
      card.append(UI.hint('오늘까지 저장한 약속 기준이에요. 같은 날 같은 시각·장소는 한 번만 세요.'),
        UI.button(group.latest.group?'이 그룹 다시 초대':'이 그룹으로 다시 찾기',()=>repeat(group.latest),'outline wide'),
        UI.button('단골 기록 해제',()=>forget(group.name),'text-action'));
      root.append(card);
    }
  }
  function compare(root,groups){
    root.replaceChildren();
    const names=rows.map(r=>r.nick);
    for(const group of groups){
      if(names.filter(n=>n && group.people.has(n)).length<2) continue;
      if(rows[0].crew && group.name!==rows[0].crew) continue;
      const next=suggest(group,names);
      if(!next) continue;
      const i=names.indexOf(next.name);
      const b=UI.button(group.name+' · '+next.name+' 배려하기',()=>{
        const select=$('#consider');
        select.value=String(i);
        select.dispatchEvent(new Event('change'));
      },'outline wide');
      root.append(UI.hint('지난 약속에서 일행 평균보다 총 '+Math.round(next.extra)+'분 더 이동했어요.'),b);
    }
  }
  return {read,summarize,suggest,editor,render,compare};
})();
if(typeof module!=='undefined') module.exports=Crews;
