'use strict';

const BackupPlan=((geo,course,trip,time,spots)=>{
  const reasons={rain:'비가 와요',closed:'휴무·만석',delay:'도착 지연',return:'귀가 시간 부족'};
  function suggest(m,{reason,step=0,index=step,delay=30,deadline=null,now=null,catalog=groups,route}){
    const before=time.calculate(m,0,route);
    const current=before.rows[step];
    if(now!=null && current.arrive==null) return {error:'현재 장소까지의 이동 시간을 먼저 확인하세요.'};
    const elapsed=now==null?0:Math.max(0,now-current.arrive);
    const stay=Math.max(current.stay,elapsed);
    const initialStays=()=>new Map(m.stays).set(current.place.id,stay);
    const plan={...m,stops:[...m.stops],stays:initialStays(),rides:new Map(m.rides)};
    const calc=()=>time.calculate(plan,0,route);
    const notes=[];
    if(reason==='delay'){
      if(!Number.isInteger(delay) || delay<1 || delay>180) return {error:'기다릴 시간을 1~180분으로 입력해 주세요.'};
      const total=stay+delay;
      if(total>=1440) return {error:'한 장소에는 최대 1,439분까지 머무를 수 있어요.'};
      plan.stays.set(current.place.id,total);
      notes.push(current.place.name+'에서 '+delay+'분 더 기다려요.');
    }else if(reason==='return'){
      if(deadline==null && before.slack==null) return {error:'돌아갈 표를 입력하거나 아래에 일정을 마칠 시각을 지정해 주세요.'};
      function shortage(result){
        if(result.finish==null || result.missing && deadline==null) return null;
        return Math.max(0,-(result.slack??0),deadline==null?0:result.finish-deadline);
      }
      let result=stay>current.stay?calc():before;
      if(shortage(result)===0) return {error:'지금 일정으로도 마감 시각 안에 마칠 수 있어요.'};
      // Changing the last stop also changes the route back to the station.
      while(plan.stops.length>=step){
        for(let i=plan.stops.length;i>=step && shortage(result)!==0;i--){
          const row=result.rows[i];
          const cut=Math.min(row.stay-(i===step?elapsed:0),shortage(result)??0);
          if(cut>0){
            plan.stays.set(row.place.id,row.stay-cut);
            result=calc();
          }
          if(shortage(result)===0) break;
        }
        if(shortage(result)===0 || plan.stops.length===step) break;
        plan.stops.pop();
        plan.stays=initialStays();
        result=calc();
      }
      if(shortage(result)!==0) return {error:'현재 위치부터 시간을 줄여도 마감에 맞추기 어려워요. 이동 구간과 귀가편을 확인해 주세요.'};
      if(m.stops.length>plan.stops.length) notes.push('마지막 '+(m.stops.length-plan.stops.length)+'곳을 생략해요.');
      if(before.stay>result.stay) notes.push('체류 시간을 총 '+(before.stay-result.stay)+'분 줄여요.');
      if(deadline!=null && result.slack==null) notes.push('직접 지정한 종료 시각만 반영했어요. 귀가편은 따로 확인하세요.');
    }else{
      const rain=reason==='rain';
      if(!rain && !plan.stops[index]) return {error:'집결지 이후에 바꿀 장소가 없어요.'};
      const targets=rain?plan.stops.map((p,i)=>i>=step && !course.isIndoor(p)?i:-1).filter(i=>i>=0):[index];
      if(rain && plan.stops.length===step && step<trip.maxStops) targets.push(step);
      if(!targets.length) return {error:'남은 코스가 모두 실내 후보예요. 실제 운영 여부는 방문 전에 확인하세요.'};
      const used=[m.place,...m.stops];
      for(const i of targets){
        const old=m.stops[i], center=old||spots.end(plan);
        const kinds=rain?['site','mall','cafe','food']:[...new Set([old.kind,'food','cafe','site','mall'])];
        let found;
        for(const kind of kinds){
          const match=trip.nearby(catalog[kind]||[],center,used,2).find(({place:p})=>
            geo.within(p,m.region) && course.usable(p) && (!rain || course.isIndoor(p)) && !used.some(q=>q.name===p.name));
          if(match && (!found || match.distance<found.distance)) found=match;
          if(found && !rain && kind===old.kind) break;
        }
        if(!found) return {error:center.name+' 반경 2km 안에서 대체할 곳을 찾지 못했어요.'};
        const p=found.place;
        used.push(p);
        plan.stops[i]=p;
        plan.stays.set(p.id,old?(m.stays?.get(old.id)??0):30);
        notes.push((old?old.name+' 대신 ':center.name+' 다음에 ')+p.name+' · '+geo.describeDistance(found.distance));
      }
      notes.push('장소 분류를 이용한 제안이에요. 실내 여부와 영업시간은 방문 전에 확인하세요.');
    }
    const after=calc();
    if(after.finish==null) return {error:'이동 시간을 확인할 수 없는 구간이 있어요. 다른 대안을 선택해 주세요.'};
    const path=after.rows.map(r=>r.place);
    plan.stays=new Map(after.rows.map(r=>[r.place.id,r.stay]));
    plan.rides=new Map(path.slice(1).map((p,i)=>time.segment(path[i],p)).filter(k=>m.rides?.has(k)).map(k=>[k,m.rides.get(k)]));
    return {plan,before,after,notes};
  }

  function render(m,apply,step=0){
    const {field,input,button,hint}=UI;
    const box=element('details','backup');
    const reason=element('select'), stop=element('select');
    const prefix=m.final?'live':'card';
    reason.id=prefix+'ChangeReason';
    for(const [key,value] of Object.entries(reasons)) reason.add(new Option(value,key));
    m.stops.forEach((p,i)=>{if(i>=step) stop.add(new Option(p.name,i));});
    const delay=input(prefix+'Wait','number','30');
    delay.min=1;delay.max=180;
    const deadline=input(prefix+'Deadline','time');
    const choice=field('바꿀 장소',stop), hold=field('추가로 기다릴 시간(분)',delay), end=field('이날 일정 종료 시각(선택)',deadline);
    const preview=element('div','backup-preview');
    preview.setAttribute('aria-live','polite');
    box.append(element('summary','','플랜 B · 일정 바꾸기'),hint('집결지와 약속 시각을 유지해요. '+(step?'현재 순서부터':'첫 장소부터')+' 조정합니다.'),
      field('어떤 일이 생겼나요?',reason),choice,hold,end,preview);
    const liveMinute=()=>m.final && m.when.value===TimeUI.today()?Day.minute():null;
    function compare(){
      if(!box.open) return;
      choice.hidden=reason.value!=='closed';
      hold.hidden=reason.value!=='delay';
      end.hidden=reason.value!=='return';
      const now=liveMinute();
      const result=suggest(m,{reason:reason.value,now,step,index:+stop.value,delay:+delay.value,
        deadline:deadline.value?deadline.valueAsNumber/60000:null});
      preview.replaceChildren();
      if(result.error){preview.append(hint(result.error));return;}
      const {before,after,notes,plan}=result;
      for(const [label,r] of [['기존',before],['변경',after]]){
        const line=element('div','backup-path');
        const finish=r.finish==null?'종료 미정':TimeUI.clock(r.finish)+' 종료';
        const slack=r.slack==null?'':r.slack<0?' · 귀가 '+(-r.slack)+'분 부족':' · 귀가 '+r.slack+'분 여유';
        line.append(element('b','',label+' · '+finish+slack),
          element('span','',r.rows.map(x=>(x.arrive==null?'미정':TimeUI.clock(x.arrive))+' '+x.place.name+(x.stay?' ('+x.stay+'분)':'')).join(' → ')));
        preview.append(line);
      }
      notes.forEach(text=>preview.append(hint(text)));
      if(after.missing) preview.append(hint('확인이 필요한 경로가 있어요. 교통편과 이동 시간을 따로 확인하세요.'));
      if(m.final) preview.append(hint('적용하면 참여자 모두의 일정이 바뀌어요. 개인 귀가편과 입력한 마감은 공유하지 않아요.'));
      preview.append(button(m.final?'모임에 변경 적용':'카드에 변경 적용',()=>{
        if(now!==liveMinute()){
          compare();
          preview.prepend(hint('시각이 바뀌어 다시 계산했어요. 변경할 일정을 확인하고 적용하세요.'));
          return;
        }
        return apply(plan,reason.value);
      },'primary wide apply-backup'));
    }
    reason.onchange=stop.onchange=delay.oninput=deadline.oninput=box.ontoggle=compare;
    return box;
  }
  return {suggest,render,reasons};
})(...(typeof module==='undefined'?[Meet,Course,Itinerary,Timeline,Rendezvous]:
  [require('./meet.js'),require('./course.js'),require('./itinerary.js'),require('./timeline.js'),require('./rendezvous.js')]));
if(typeof module!=='undefined') module.exports=BackupPlan;
