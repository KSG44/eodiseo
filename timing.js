'use strict';

const TimeUI = (() => {
  let graph, target;
  const today = () => new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const date = {value:today(), holiday:false};
  const clock = minute => (minute>=1440 ? '다음 날 ' : '') +
    [Math.floor(minute/60)%24,minute%60].map(n=>String(Math.floor(n)).padStart(2,'0')).join(':');
  const duration = min => min>=60 ? Math.floor(min/60)+'시간'+(min%60 ? ' '+min%60+'분' : '') : min+'분';
  const person = i => rows[i].nick || letter(i);
  function lookup(row, fewest=false, when=date) {
    const calculate=graph.from(Travel.origin(row), {
      minute:row.ready, day:when.holiday ? 'END' : Transit.dayFor(when.value),
      previous:Transit.dayFor(when.value,-1), arrival:!!row.arrival, fewest
    });
    return place => {
      const minutes = row.manual?.get(place.pinKey??place);
      return minutes!=null ? {minutes,mode:'manual',transfers:null,via:[]} : calculate(place);
    };
  }

  function arriveBy(station,minute,when) {
    return graph.arriveBy(station,{minute,day:when.holiday?'END':Transit.dayFor(when.value),
      previous:Transit.dayFor(when.value,-1)});
  }

  function attach(list) {
    if (!list.length || list[0].legs) return;
    const routes=rows.map(row=>lookup(row));
    for (const item of list) {
      const dest=Planner.destination(item.place);
      item.legs=routes.map(route=>route(dest));
      item.time=Transit.summarize(item.legs);
    }
  }

  function rank(candidates,limit) {
    const fits=rows.some(r=>r.ready!=null || r.until!=null) ? legs=>Schedule.suggest(rows,legs).valid : null;
    return Transit.rank(rows.map(Travel.origin), candidates,
      rows.map(row=>{
        const route=lookup(row,order==='changes');
        return p=>route(Planner.destination(p));
      }),region,order,limit,fits);
  }

  function describe(leg) {
    if (!leg) return '경로 미지원 · 확인한 시간을 직접 입력하세요.';
    if (leg.mode==='same') return '이미 약속 장소에 있어요.';
    const via = [];
    if (leg.board!=null) via.push(clock(leg.board)+' 승차');
    if (leg.access) via.push(leg.access);
    via.push(...leg.via);
    if (leg.exit) via.push(leg.exit);
    if (leg.walk) via.push('도보 약 '+leg.walk+'분 포함');
    if (leg.mode==='walk') via.push('가까운 거리예요.');
    const changes=leg.transfers>0 ? '환승 '+leg.transfers+'회' : leg.via.length ? '직통' : '';
    return [Transit.modes[leg.mode],changes,via.join(' → ')].filter(Boolean).join(' · ');
  }

  function edit(i,item) {
    const box=$('#durationEdit');
    box.hidden=false;
    box.replaceChildren();
    const row=rows[i], leg=item.legs[i];
    const dest=Planner.destination(item.place);
    const key=dest.pinKey??dest;
    const heading=element('strong','',person(i)+' · '+Travel.origin(row).name+' → '+dest.name);
    box.append(heading,element('p','hint',describe(leg)));
    const form=element('form','adjust');
    const input=element('input');
    input.type='number';
    input.inputMode='numeric';
    input.min='0';
    input.max='1439';
    input.required=true;
    input.setAttribute('aria-label','직접 확인한 이동 시간(분)');
    if (leg) input.value=leg.minutes;
    const apply=element('button','primary','적용');
    form.append(input,'분',apply);
    const save = value=>{
      row.manual ??= new Map();
      if (value==null) row.manual.delete(key);
      else row.manual.set(key,value);
      const previous=item.place;
      refresh(false);
      target=ranked.find(x=>x.place===previous) || ranked[0];
      draw();
      $('#timingHint').textContent=target?.place===previous ? '이동 시간을 반영했어요.' : '추천 순위가 바뀌었어요. 변경된 후보를 확인해 주세요.';
      $('#viewTimed').focus({preventScroll:true});
    };
    form.onsubmit=e=>{e.preventDefault();save(input.valueAsNumber);};
    if (row.manual?.has(key)) {
      const reset=element('button','text-action','자동으로');
      reset.type='button';
      reset.onclick=()=>save(null);
      form.append(reset);
    }
    const map=element('a','text-action','위치 확인');
    map.href=urlOf(dest);
    map.rel='noreferrer';
    map.target='_blank';
    form.append(map);
    box.append(form);
    input.focus();
    input.select();
  }

  function draw() {
    const matrix=$('#matrix');
    matrix.replaceChildren();
    $('#durationEdit').hidden=true;
    $('#viewTimed').disabled=!target;
    $('#planTimes').hidden=!target || Together.reviewing();
    $('#timingDate').textContent=date.value+(date.holiday?' · 공휴일':'')+
      (rows.some(r=>r.ready!=null)?' · 시간 지정':' · 출발 시각 미정');
    $('#viewTimed').textContent=target ? target.place.name+' 상세 보기' : '후보 없음';
    if (!target) {
      matrix.append(element('p','hint','지원되는 후보가 없어요. 거리 기준으로 다시 찾아보세요.'));
      return;
    }
    const table=element('table','time-table');
    table.setAttribute('aria-label','약속 장소별 이동 시간 비교');
    const addRow=(heading, cells, tag='td')=>{
      const tr=element('tr');
      const th=element('th');
      th.scope='row';
      th.append(heading);
      tr.append(th);
      cells.forEach((child,k)=>{
        const td=element(tag,ranked[k]===target?'picked':'');
        if (tag==='th') td.scope='col';
        td.append(child);
        tr.append(td);
      });
      table.append(tr);
    };
    addRow('후보',ranked.map(item=>{
      const button=element('button','',item.place.name);
      button.setAttribute('aria-pressed',String(item===target));
      button.onclick=()=>{target=item;draw();$('#matrix [aria-pressed=true]').focus({preventScroll:true});};
      return button;
    }),'th');
    rows.forEach((row,i)=>{
      const label=element('div','time-name');
      label.innerHTML=badge(i);
      label.append(element('small','',row.nick || Travel.origin(row).name));
      addRow(label,ranked.map(item=>{
        const leg=item.legs[i];
        const button=element('button','leg');
        const value=leg ? leg.minutes+'분' : '입력';
        button.append(element('strong','',value),element('small','',leg ? Transit.modes[leg.mode] : '경로 미지원'));
        button.setAttribute('aria-label',person(i)+' '+item.place.name+' '+value+' 경로 및 시간 수정');
        button.onclick=()=>edit(i,item);
        return button;
      }));
    });
    addRow('합계',ranked.map(item=>item.time ? item.time.total+'분' : '미완성'));
    addRow('평균',ranked.map(item=>item.time ? Math.round(item.time.total/rows.length)+'분' : '미완성'));
    addRow('최장',ranked.map(item=>item.time ? item.time.worst+'분' : '미완성'));
    addRow('환승 합계',ranked.map(item=>item.time?.changes!=null ? item.time.changes+'회' : '미확인'));
    const chosen=Planner.startAt();
    if(chosen!=null || rows.some(p=>p.ready!=null || p.until!=null) || target.returns) {
      addRow('만날 시각',ranked.map(item=>{
        const w=item.returns?.window;
        if(w?.start!=null) return clock(w.start)+(w.assumed?' 가정':'');
        const answer=Schedule.suggest(rows,item.legs,chosen);
        return answer.valid ? clock(answer.at) : answer.blocked.length ? '시간 필요' : '조율 필요';
      }));
    }
    if(target.returns) {
      addRow('함께할 시간',ranked.map(({returns:info})=>{
        const w=info.window;
        if(w.minutes==null) return w.status==='unknown'?'확인 필요':'조율 필요';
        const cell=element('span','',duration(w.minutes));
        if(w.shortfall!=null) cell.append(element('small',w.shortfall?'return-warning':'',w.shortfall?w.shortfall+'분 부족':'목표 충족'));
        return cell;
      }));
    }
    matrix.append(table);
  }

  function open() {
    target=ranked[selected];
    $('#timingHint').textContent='열 제목을 누르면 후보를 선택해요. 각 시간을 눌러 경로를 확인하거나 분 단위로 수정하세요.';
    draw();
    $('#timing').showModal();
    $('#timing').scrollTop=0;
  }

  function start(stations,lines,days) {
    graph=Transit.build(stations,lines,typicalSeconds,days);
    $('#compareTimes').onclick=open;
    $('#planTimes').onclick=()=>{
      $('#timing').close();
      selectResult(ranked.indexOf(target));
      $('#openPlanner').click();
    };
    $('#viewTimed').onclick=()=>{
      $('#timing').close();
      selectResult(ranked.indexOf(target));
    };
  }
  return {date, today, clock, duration, person, describe, start, rank, attach, open, lookup, arriveBy};
})();
