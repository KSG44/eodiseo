'use strict';

const Reach=(()=>{
  const palette=['#198052','#ce840c','#c64c43'];
  function evaluate(options,limits){
    const totals=[0,0,0];
    const list=[];
    for(const {place,minutes} of options){
      if(minutes.length!==limits.length || minutes.some(n=>!Number.isFinite(n))) continue;
      const extra=minutes.map((m,i)=>Math.max(0,m-limits[i]));
      const over=extra.filter(Boolean).length;
      const band=Math.min(2,over);
      totals[band]++;
      list.push({place,minutes,over,extra,margin:Math.max(...extra),total:minutes.reduce((a,b)=>a+b,0),color:palette[band]});
    }
    list.sort((a,b)=>a.margin-b.margin || a.over-b.over || a.total-b.total);
    return {list,totals};
  }
  function hide(){
    const board=$('#reachBoard');
    if(!board.hidden){
      board.hidden=true;
      board.replaceChildren();
    }
  }
  function open(){
    const {button,field,input,hint}=UI;
    const board=$('#reachBoard');
    $('#timing').close();
    board.hidden=false;
    $('#compare').hidden=true;
    const back=button('추천 결과로',()=>{drawMap();$('#reachOpen').focus({preventScroll:true});},'text-action');
    back.insertAdjacentHTML('afterbegin',icon('back'));
    const title=element('div','section-row');
    title.append(element('h2','','모두의 이동 범위'),back);
    const form=element('form','range-limits'),result=element('div','range-result');
    const fields=rows.map((row,i)=>{
      const f=input('limit'+i,'number',row.travelLimit??45);
      f.required=true;f.min='1';f.max='360';
      const w=field(TimeUI.person(i)+' · '+Travel.origin(row).name,f);
      form.append(w);
      return f;
    });
    const submit=element('button','primary wide','지도에서 확인');
    form.append(submit);
    board.replaceChildren(title,hint((region||'전국')+' · '+categories[category][0]+' 기준 · 각자의 최대 이동 시간(분)'),form,result);
    let options;
    function scan(){
      const lookups=rows.map(row=>TimeUI.lookup(row,order==='changes'));
      const options=[];
      const pool=category==='station'?[...candidates.station,...groups.airport]:candidates[category];
      for(const place of pool){
        if(!Meet.within(place,region)) continue;
        const destination=Planner.destination(place);
        const legs=[];
        for(const lookup of lookups){
          const leg=lookup(destination);
          if(!leg) break;
          legs.push(leg);
        }
        if(legs.length===rows.length && Schedule.suggest(rows,legs).valid)
          options.push({place,minutes:legs.map(l=>l.minutes)});
      }
      return options;
    }
    function draw(){
      const limits=fields.map(f=>f.valueAsNumber);
      options??=scan();
      const {list,totals}=evaluate(options,limits);
      const top=list.slice(0,3);
      const intro=element('div','range-summary');
      intro.setAttribute('role','status');
      result.replaceChildren(intro);
      const best=top[0];
      const go=i=>{
        duel=[...new Set([list[i].place,...top.map(d=>d.place)])].slice(0,3);
        refresh(true,list[i].place);
        panel.scrollTop=0;
        $('#results h2').focus({preventScroll:true});
        window.scrollTo(0,0);
      };
      const sample=list.slice(0,Math.max(12,totals[0]));
      const bounds=sample.length?['lat','lon'].flatMap(key=>[
        sample.reduce((a,b)=>a.place[key]<b.place[key]?a:b).place,
        sample.reduce((a,b)=>a.place[key]>b.place[key]?a:b).place
      ]):[];
      EodiseoMap.update({origins:top.map((d,i)=>({place:d.place,pin:d.color,badge:d.color,letter:String(i+1),candidate:true})),
        onEdit:go,refit:true,dots:list,preview:bounds});
      if(!best){
        intro.append(element('strong','','함께 비교할 수 있는 경로가 없어요.'),hint('지역이나 장소 유형을 바꾸거나 이동 시간 비교에서 시간을 직접 입력하세요.'));
        return;
      }
      intro.append(element('strong','',best.margin?best.place.name+'까지 최대 '+best.margin+'분 더 필요해요.':'모두의 한도 안에 '+totals[0]+'곳이 있어요.'));
      if(best.margin) intro.append(hint(best.extra.flatMap((n,i)=>n?[TimeUI.person(i)+' +'+n+'분']:[]).join(' · ')));
      const keys=element('div','range-keys');
      ['전원 가능','1명 초과','2명 이상 초과'].forEach((label,i)=>{
        const tag=element('span','',label+' '+totals[i]);
        tag.style.setProperty('--dot',palette[i]);
        keys.append(tag);
      });
      intro.append(keys);
      result.append(hint('지도나 목록에서 후보를 골라 최대 3곳을 비교하세요.'));
      const guide=element('details','range-help');
      guide.append(element('summary','','시간 계산과 지도 읽는 법'),hint('이동 시간을 추정할 수 있고 합류 시각이 맞는 후보만 보여요. 기차나 버스, 비행기로 오면 내린 곳부터 계산해요. 점이 겹치면 지도를 확대하세요.'));
      result.append(guide);
      let shown=0;
      const more=button('후보 더 보기',append,'soft wide');
      result.append(more);
      function append(){
        const end=Math.min(list.length,shown+8);
        while(shown<end){
          const i=shown++,d=list[i];
          const b=button('',()=>go(i),'range-option');
          const line=element('span','section-row');
          line.append(element('strong','',(i+1)+'. '+d.place.name),element('b','',d.over?d.over+'명 초과':'전원 가능'));
          line.style.setProperty('--dot',d.color);
          b.append(line,element('small','',d.place.area+' · '+d.minutes.map((n,k)=>TimeUI.person(k)+' '+n+'분'+(d.extra[k]?' (+'+d.extra[k]+')':'')).join(' / ')));
          more.before(b);
        }
        more.hidden=shown===list.length;
      }
      append();
    }
    form.oninput=()=>{
      result.replaceChildren(hint('한도를 바꿨어요. 지도에서 다시 확인해 주세요.'));
      EodiseoMap.update({origins:[],refit:false,preview:[]});
    };
    form.onsubmit=e=>{
      e.preventDefault();
      rows.forEach((row,i)=>row.travelLimit=fields[i].valueAsNumber);
      draw();
      panel.scrollTop=0;
      window.scrollTo(0,0);
    };
    draw();
    panel.scrollTop=0;
    back.focus({preventScroll:true});
    window.scrollTo(0,0);
  }
  function start(){
    $('#reachOpen').onclick=$('#reachFromTimes').onclick=open;
    $('#reachBoard').onkeydown=e=>{
      if(e.key==='Escape'){e.preventDefault();drawMap();$('#reachOpen').focus();}
    };
  }
  return {start,hide,evaluate};
})();
if(typeof module!=='undefined') module.exports=Reach;
