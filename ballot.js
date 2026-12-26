'use strict';

const Ballot=(()=>{
  const {field,hint,input}=UI;

  function choiceName(choice) {
    return places[choice.place].name+(choice.at==null?'':' · '+TimeUI.clock(choice.at));
  }

  function smartBallot(body,s,draft,{button,guest,submit}) {
    const ratings=draft.ratings??=s.mine?.slice()||Array(s.choices.length).fill(null);
    const save=button(guest?'응답 코드 만들기':s.mine?'투표 수정하기':'선호도 제출',
      ()=>submit({op:'vote',round:s.round,ratings:ratings.slice()}),'primary wide');
    save.id='rateSubmit';
    const update=()=>{save.disabled=ratings.includes(null)||ratings.every((v,i)=>s.mine?.[i]===v);};
    update();
    body.append(hint('각 장소에 답해 주세요. 좋아요는 여러 곳에 표시할 수 있어요.'));
    if(!guest){
      const brief=element('div','feature-note');
      brief.append(element('strong','',s.voters+' / '+s.members.length+'명 투표 완료'+(s.mine?' · 내 응답 저장됨':'')));
      if(s.voters){
        const best=s.summary[s.winner];
        brief.append(hint('현재 추천 · '+choiceName(s.choices[s.winner])+(best.no?' · 모든 후보에 어려워요가 있어요. 일정을 확인하세요.':'')));
      }
      const rule=element('details','vote-rule');
      rule.append(element('summary','','추천 기준'),hint('어려워요가 가장 적은 곳을 추천해요. 동률이면 좋아요가 많은 곳이 먼저예요.'));
      brief.append(rule);
      body.append(brief);
    }
    s.choices.forEach((choice,i)=>{
      const box=element('fieldset','rate-choice');
      box.append(element('legend','',choiceName(choice)));
      const line=element('div','rate-line');
      for(const [value,label] of [['yes','좋아요'],['ok','괜찮아요'],['no','어려워요']]){
        const option=element('label');
        const radio=input('rating'+i+value,'radio',value);
        radio.name='rating'+i;
        radio.checked=ratings[i]===value;
        radio.onchange=()=>{ratings[i]=value;update();};
        option.append(radio,label);
        if(!guest) option.append(element('b','',s.summary[i][value]+'명'));
        line.append(option);
      }
      box.append(line);
      body.append(box);
    });
    body.append(save);
  }

  function render(body,s,draft,actions) {
    const {button,guest,submit,finish,collect}=actions;
    let winner=0;
    if(s.smart){
      winner=s.winner;
      smartBallot(body,s,draft,actions);
    }else if(guest){
      body.append(hint(s.date+' · 한 곳을 고르고 응답 코드를 방장에게 보내 주세요.'));
      for (const choice of s.choices) {
        body.append(button(choiceName(choice),()=>submit({op:'vote',place:choice.place}),'outline wide'));
      }
    }else{
      const total=s.counts.reduce((a,b)=>a+b,0);
      body.append(hint(total+'명 투표 완료 · 한 곳을 누르면 내 표가 반영돼요.'));
      const votes=element('div','vote-options');
      s.choices.forEach((choice,i)=>{
        if(s.counts[i]>s.counts[winner]) winner=i;
        const row=button('',()=>{
          if(s.mine!==choice.place) return submit({op:'vote',round:s.round,place:choice.place});
        },'ballot');
        row.style.setProperty('--share',Math.round(s.counts[i]*100/s.members.length)+'%');
        row.setAttribute('aria-pressed',String(s.mine===choice.place));
        const text=element('span');
        text.append(element('b','',choiceName(choice)),element('small','',places[choice.place].area));
        row.append(text,element('strong','',(s.mine===choice.place?'내 선택 · ':'')+s.counts[i]+'표'));
        votes.append(row);
      });
      body.append(votes);
    }
    if(!guest && s.host) {
      const pick=element('select');
      pick.id='winner';
      for(const choice of s.choices) pick.add(new Option(choiceName(choice),choice.place));
      pick.selectedIndex=winner;
      if(draft.preferred!=null) pick.value=draft.preferred;
      pick.onchange=()=>{draft.preferred=pick.value;};
      body.append(field('방장이 정할 약속 장소',pick), button('시간과 일정 정하기',()=>finish(Number(pick.value)),'primary wide'),
        button('투표를 지우고 다시 모집',collect,'text-action'));
    }
  }

  return {render,choiceName};
})();
