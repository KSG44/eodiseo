'use strict';

const Together = (() => {
  const live=document.documentElement.dataset.live==='true';
  const loopback=['127.0.0.1','localhost'].includes(location.hostname);
  const body=$('#groupBody'), dialog=$('#group');
  const hostTitle=$('#groupTitle'), status=$('#groupStatus');
  const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  const check=Rooms.check;
  const catalog={};
  let session, screen, busy=false, snapshot, draftRevision;
  const firstRefresh=3000, quietAfter=180000;
  const maxDelay={collect:30000,vote:15000,done:60000};
  let dayTimer, refreshTimer, pendingView, refreshError, retryAt=0;
  const seats=new Map();

  function userFor(id,type,created) {
    const key='eodiseo.'+type+'.'+id;
    if (!seats.has(key)) {
      let code;
      try { code=sessionStorage.getItem(key) ?? sessionStorage.getItem('dulsai.'+type+'.'+id); } catch {}
      const user=created || (/^[0-9a-f]{32}$/.test(code)?code:nonce());
      seats.set(key,user);
      try { sessionStorage.setItem(key,user); } catch {}
    }
    return seats.get(key);
  }

  async function request(input) {
    const response=await fetch('/api/room',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),
      credentials:'same-origin', signal:AbortSignal.timeout(10000)
    });
    const data=await response.json();
    if (!response.ok) throw Object.assign(Error(data.error || '모임을 열지 못했어요.'),{status:response.status,id:input.id});
    return data;
  }
  function report(error) {
    if(error.status===404 && (!session || session.id===error.id)){
      forget();
      display('expired','모임이 종료됐어요');
      body.append(hint(error.message),button('새 모임 만들기',profile,'primary wide'));
      return;
    }
    if(screen==='publish' && session?.type==='live' && error.status===400) {
      restoreEditor();
      lobby();
      body.prepend(button('최신 모임 정보 불러오기',()=>poll(true),'outline wide'));
    }
    status.textContent=error instanceof TypeError || error.name==='TimeoutError' ?
      '연결이 끊겼어요. 서버를 확인하고 다시 시도해 주세요.' : error.message;
    status.scrollIntoView({block:'nearest'});
  }
  async function run(action) {
    if (busy) return;
    busy=true;
    status.textContent='';
    dialog.setAttribute('aria-busy','true');
    try { await action(); } catch(error) {report(error);}
    finally {busy=false;dialog.removeAttribute('aria-busy');}
  }
  const {field,input,pair,hint}=UI;
  const button=(label,fn,cls)=>UI.button(label,()=>run(fn),cls);
  let turnstileLoad, challenge;
  function removeChallenge() {
    challenge?.remove();
    challenge=null;
  }
  dialog.addEventListener('close',()=>{
    if(dialog.open) return;
    resetTabs();
    removeChallenge();
    clearTimeout(dayTimer);
    clearTimeout(refreshTimer);
  });
  function display(next,title) {
    clearTimeout(dayTimer);
    clearTimeout(refreshTimer);
    removeChallenge();
    if(next!=='lobby') resetTabs();
    dialog.dataset.screen=next;
    screen=next;
    hostTitle.textContent=title;
    body.replaceChildren();
    status.textContent='';
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
  }
  function badgeState() {
    $('#groupButton span').textContent=session ? '우리 모임' : '친구 초대';
    $('#groupButton').classList.toggle('has-group',!!session);
  }

  function pack(packet) {
    const bytes=new TextEncoder().encode(JSON.stringify(packet));
    return 'DS1.'+btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  }
  function unpack(raw) {
    const code=raw.trim();
    try {
      check(/^DS1\.[A-Za-z0-9_-]{1,5000}$/.test(code));
      const bytes=Uint8Array.from(atob(code.slice(4).replaceAll('-','+').replaceAll('_','/')),s=>s.charCodeAt(0));
      const obj=JSON.parse(new TextDecoder().decode(bytes));
      check(obj && typeof obj.id==='string' && /^[0-9a-f]{32}$/.test(obj.id) &&
        Number.isSafeInteger(obj.round) && obj.round>=0);
      return obj;
    } catch { throw Error('어디서볼까에서 복사한 모임 코드를 그대로 붙여 넣어 주세요.'); }
  }
  function outgoing(text,label) {
    const container=element('div','exchange');
    const box=element('textarea');
    box.setAttribute('aria-label',label);
    box.rows=2;
    box.value=text;
    box.readOnly=true;
    box.onclick=()=>box.select();
    const copy=button(label,async()=>{
      try {
        await navigator.clipboard.writeText(text);
        status.textContent=session.type==='guest'?'복사했어요. 방장에게만 보내 주세요.':'복사했어요. 친구에게 보내 주세요.';
      }
      catch {box.focus();box.select();status.textContent='선택된 내용을 복사해 주세요.';}
    },'soft wide');
    if (navigator.share) {
      const share=button('공유',async()=>{
        try {await navigator.share({text});} catch(e){if(e.name!=='AbortError') status.textContent='내용을 직접 복사해 주세요.';}
      });
      container.append(box,pair(copy,share));
    } else container.append(box,copy);
    return container;
  }
  function incoming(label,apply) {
    const panel=element('div','exchange');
    const box=element('textarea');
    box.placeholder='DS1.으로 시작하는 코드 붙여넣기';
    box.setAttribute('aria-label',label);
    box.rows=2;
    box.maxLength=5010;
    panel.append(box,button(label,()=>apply(unpack(box.value)),'outline wide'));
    return panel;
  }

  function openCode() {
    display('code','모임 코드로 참여');
    body.append(hint('같은 탭에서 초대 코드와 투표 코드를 차례로 열어 주세요. 공용 준비물은 링크 모임에서만 쓸 수 있어요.'),
      incoming('코드 열기',packet=>{
        check(packet.kind==='invite' && ['collect','vote'].includes(packet.phase),'방장이 보낸 초대 또는 투표 코드를 입력하세요.');
        const settings=Rooms.config(packet,catalog);
        const choices=packet.phase==='vote' ? Rooms.candidates(packet.choices,catalog,settings.region) : [];
        const user=userFor(packet.id,'offline');
        session={type:'guest',id:packet.id,user,state:{...settings,phase:packet.phase,round:packet.round,choices}};
        badgeState();
        if (packet.phase==='vote') guestVote();
        else profile();
      }),button('돌아가기',()=>session?replyView():profile(),'text-action'));
  }
  function replyView() {
    if(!session.packet) return session.state.phase==='vote'?guestVote():profile();
    display('reply','방장에게 응답 보내기');
    const join=session.packet.op==='join';
    body.append(hint(join ? '출발지, 가능 시간, 입력한 교통편과 장소 제안이 담겨 있어요. 방장에게만 개인 메시지로 보내고, 이 탭에서 투표 코드를 열어 주세요.' :
      '방장에게 이 코드를 보내면 한 표가 반영돼요.'),
      outgoing(pack(session.packet),'응답 코드 복사'),
      pair(button(join?'내 정보 수정':'다시 투표',join?profile:guestVote,'outline'),button('다음 코드 열기',openCode)),
      button('다른 모임으로',forget,'text-action'));
  }
  function guestVote() {
    display('vote',session.state.title);
    body.append(hint(session.state.date+' · 한 곳을 고르고 응답 코드를 방장에게 보내 주세요.'));
    for (const choice of session.state.choices) {
      body.append(button(choiceName(choice),()=>reply({op:'vote',place:choice.place}),'outline wide'));
    }
    body.append(button('다른 코드 열기',openCode,'text-action'));
  }
  function reply(data) {
    session.packet={kind:'reply',id:session.id,ref:session.user,round:session.state.round,...data};
    replyView();
  }

  function searchBox(label,list,initial,quick,mode) {
    const wrap=element('div','place-input');
    const control=element('input');
    control.type='search';
    control.maxLength=65;
    control.placeholder=label+' 검색';
    control.value=initial?.name || '';
    control.autocomplete='off';
    const menu=element('div','inline-options');
    let place=initial;
    function select(p) {
      const changed=place!==p;
      place=p;
      control.value=p.name;
      if(changed) control.dispatchEvent(new Event('change'));
      menu.replaceChildren();
      control.blur();
    }
    function suggest() {
      menu.replaceChildren();
      const query=place ? '' : control.value.trim();
      const found=query ? (mode ? Travel.searchArrival(list(),mode,query) : Meet.search(list(),query)) : (quick?.() || []);
      if(query && !found.length) menu.append(hint('일치하는 장소가 없어요.'));
      for (const p of found.slice(0,6)) {
        const item=button(p.name,()=>select(p),'');
        item.append(element('small','',p.area));
        menu.append(item);
      }
    }
    control.oninput=()=>{place=null;suggest();};
    control.onfocus=()=>{control.select();suggest();};
    control.onkeydown=e=>{
      if(e.isComposing || e.keyCode===229) return;
      if(e.key==='Enter'){
        e.preventDefault();
        menu.querySelector('button')?.click();
      } else if(e.key==='ArrowDown') {e.preventDefault();menu.querySelector('button')?.focus();}
      else if(e.key==='Escape' && menu.childElementCount){e.preventDefault();menu.replaceChildren();}
    };
    wrap.onfocusout=()=>setTimeout(()=>{if(!wrap.contains(document.activeElement)) menu.replaceChildren();},140);
    wrap.append(field(label,control),menu);
    return {wrap,place:()=>place};
  }

  function loadTurnstile() {
    if(window.turnstile) return Promise.resolve(window.turnstile);
    return turnstileLoad??=new Promise((resolve,reject)=>{
      const script=element('script');
      script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      const timeout=setTimeout(()=>script.onerror(),15000);
      script.onerror=()=>{
        clearTimeout(timeout);
        script.remove();
        turnstileLoad=null;
        reject(Error('보안 확인을 불러올 수 없어요.'));
      };
      script.onload=()=>{
        clearTimeout(timeout);
        if(window.turnstile) resolve(window.turnstile);
        else script.onerror();
      };
      document.head.append(script);
    });
  }

  function protectCreation(sitekey,useCode,submit) {
    const box=element('div');
    const message=hint('');
    message.setAttribute('role','status');
    const retry=UI.button('보안 확인 다시 시도',render,'text-action');
    const widget=element('div');
    box.append(widget,message,retry);
    submit.before(box);
    let widgetId,token,attempt=0;
    function remove(){
      attempt++;
      token=null;
      if(widgetId!=null) window.turnstile.remove(widgetId);
      widgetId=null;
    }
    async function render(){
      remove();
      box.hidden=!!useCode?.checked;
      submit.disabled=!useCode?.checked;
      if(useCode?.checked) return;
      const current=attempt;
      message.textContent='보안 확인 중…';
      retry.hidden=true;
      const failed=()=>{
        if(current!==attempt) return;
        token=null;
        submit.disabled=true;
        message.textContent='보안 확인을 완료하지 못했어요. '+(useCode?'다시 시도하거나 모임 코드를 이용하세요.':'다시 시도해 주세요.');
        retry.hidden=false;
      };
      try {
        const api=await loadTurnstile();
        if(current!==attempt || !dialog.open) return;
        widgetId=api.render(widget,{
          sitekey,action:'create_room',size:box.clientWidth<300?'compact':'flexible',
          'response-field':false,retry:'never','refresh-expired':'manual','refresh-timeout':'manual',
          callback:value=>{
            if(current!==attempt) return;
            token=value;
            submit.disabled=false;
            message.textContent='';
            retry.hidden=true;
          },
          'error-callback':()=>{failed();return true;},
          'expired-callback':failed,'timeout-callback':failed
        });
      } catch {failed();}
    }
    if(useCode) useCode.onchange=render;
    render();
    return {remove,render,get token(){return token;}};
  }

  async function createLive(settings,member,user,remember) {
    const turnstile=challenge?.token;
    check(!document.documentElement.dataset.turnstileSitekey || turnstile,'보안 확인을 완료해 주세요.');
    let created;
    try {created=await request({user,op:'create',settings,member,turnstile,remember});}
    catch(error) {
      challenge?.render();
      throw error;
    }
    userFor(created.id,'live',user);
    session={type:'live',user,...created,syncedAt:Date.now()};
    location.hash='meet='+created.id;
  }

  function today(event) {
    const creating=!!event;
    if(!live || (creating && (session || event.when.value!==TimeUI.today()))) {
      notify('약속 당일에 온라인에서 새 모임을 열 수 있어요.');
      return;
    }
    const m=event || Planner.confirmed(session.state);
    display('today',creating?'오늘 모임 열기':'오늘 모임 참여');
    const summary=element('div','confirmed');
    summary.append(element('strong','',m.title),hint(m.when.value+' · '+TimeUI.clock(m.at)+' · '+m.place.name));
    if(m.point) summary.append(hint(m.point.label));
    if(m.stops.length) summary.append(hint(m.stops.map(p=>p.name).join(' → ')));
    const form=element('form','group-form');
    const nick=input('todayName','text','',12);
    nick.required=true;
    nick.placeholder='닉네임';
    form.append(hint(creating?'이 약속으로 24시간 동안 유효한 새 링크를 만들어요. 이전 모임의 참여자 정보는 옮기지 않아요.':
      '닉네임만 입력하면 투표 없이 참여해요. 이동 상태는 참여자끼리만 보여요.'),field('닉네임',nick));
    const remember=rememberOption(form);
    const submit=element('button','primary wide',creating?'초대 링크 만들기':'참여하기');
    form.append(submit);
    form.onsubmit=e=>{
      e.preventDefault();
      run(async()=>{
        check(navigator.onLine,'인터넷에 연결한 후 다시 시도하세요.');
        const member={name:nick.value.trim()};
        check(member.name,'닉네임을 입력해 주세요.');
        if(!creating) return act({op:'join',member,remember:remember.checked});
        const final=Planner.publicPlan(m);
        await createLive({kind:'today',title:m.title,date:m.when.value,final},member,nonce(),remember.checked);
        if(m.ownTrip) {
          session.ownTrip=m.ownTrip;
          try {sessionStorage.setItem('eodiseo.today.'+session.id,String(m.id));} catch {}
        }
        badgeState();
        lobby();
      });
    };
    body.append(summary,form);
    const sitekey=document.documentElement.dataset.turnstileSitekey;
    if(creating && sitekey) challenge=protectCreation(sitekey,null,submit);
  }

  function rememberOption(form,useCode) {
    const remember=input('rememberSeat','checkbox');
    if(live && (loopback || location.protocol==='https:') &&
        (!session || session.type==='live' && !session.state.me)) {
      const label=element('label','check-label remember-seat');
      label.append(remember,element('span','','이 브라우저에서 다시 참여하기'));
      const note=hint('같은 링크를 열면 모임이 끝날 때까지 권한이 유지돼요. 개인 기기에서만 선택하세요.');
      const choice=element('div','resume-option');
      choice.hidden=!!useCode?.checked;
      choice.append(label,note);
      useCode?.addEventListener('change',()=>{choice.hidden=useCode.checked;});
      form.append(choice);
    }
    return remember;
  }

  function suggestionPlaces(region) {
    return [...candidates.station,...groups.airport,...groups.cafe,...groups.food,...groups.park].filter(p=>Meet.within(p,region));
  }
  function suggestions() {
    if(!snapshot) return [];
    return session.state.members.filter(m=>Number.isInteger(m.suggestion))
      .map(m=>({name:m.name,place:places[m.suggestion]}));
  }

  function profile({preset}={}) {
    const state=session?.state;
    const mine=state?.me||session?.packet?.member||preset?.mine;
    const creating=!state;
    display('profile',creating?'친구들과 약속 잡기':state.title);
    if(creating) {
      body.append(pair(element('span','section-label','모임 만들기'),button('코드로 참여',openCode,'text-action')));
    } else {
      body.append(hint((state.dates?'날짜 후보 '+state.dates.length+'개':state.date)+' · '+(state.region||'지역 제한 없음')+' · '+(mine?'내 정보 수정':'모임 참여')));
    }
    const form=element('form','group-form profile-form');
    const extra=element('details','profile-extra');
    extra.id='profileOptions';
    extra.open=!!(mine||state?.dates||preset?.region);
    const summary=element('summary');
    summary.append(element('strong','','선택 설정'),element('span','',creating?'지역 · 날짜 후보 · 교통편 · 시간 · 장소 제안':'교통편 · 시간 · 장소 제안'));
    extra.append(summary);
    const title=input('groupName','text',preset?.name||'우리 모임');
    const date=input('groupDate','date',preset?TimeUI.today():TimeUI.date.value);
    const holiday=input('groupHoliday','checkbox');
    const area=element('select');
    area.id='groupRegion';
    for (const name of ['',...Object.keys(Travel.provinces),...regionNames.filter(a=>a.includes(' ')).sort((a,b)=>a.localeCompare(b,'ko'))]) {
      area.add(new Option(name || '어디든',name));
    }
    area.value=(preset?preset.region:region)||'';
    if(creating){
      const checkHoliday=element('label','check-label');
      holiday.checked=TimeUI.date.holiday;
      checkHoliday.append(holiday,'공휴일 시간표 사용');
      form.append(field('모임 이름',title));
      extra.append(field('만날 지역',area),checkHoliday);
    }
    const nick=input('memberName','text',mine?.name||'',12);
    nick.placeholder='닉네임';
    const origin=searchBox('내 출발지',()=>places,places[mine?.place],()=>[...new Set([...Library.favorites(),...rows.map(r=>r.place).filter(p=>p?.id!=null)])]);
    const scope=()=>state?state.region:area.value;
    let options;
    const suggestion=searchBox('만나고 싶은 곳 · 선택',()=>options??=suggestionPlaces(scope()),places[mine?.suggestion]);
    suggestion.wrap.className='suggestion-input';
    const query=suggestion.wrap.querySelector('input');
    query.id='memberSuggestion';
    query.placeholder='역, 카페, 음식점, 공원 등 한 곳 제안';
    area.onchange=()=>{options=null;};
    function tickets(source,index) {
      const mode=element('select');
      mode.id=index?'dayMode'+index:'memberMode';
      for (const name of ['',...Rooms.modes]) mode.add(new Option(name || '직접 이동',name));
      mode.value=source?.mode||'';
      const arrivalWrap=element('div');
      let arrival;
      function configure(initial) {
        arrivalWrap.replaceChildren();
        arrivalWrap.hidden=!mode.value;
        arrival=null;
        if(!mode.value) return;
        const list=()=>mode.value==='항공'?groups.airport:mode.value==='버스'?groups.terminal:groups.station;
        arrival=searchBox('내리는 곳',list,initial,()=>
          scope()?Travel.arrivals(list(),mode.value,scope(),origin.place()||{}):[],mode.value);
        arrival.wrap.querySelector('input').id=index?'dayArrival'+index:'memberArrival';
        arrivalWrap.append(arrival.wrap);
      }
      configure(places[source?.arrival]);
      mode.onchange=()=>configure();
      const home=Homebound.editor(index?'dayReturn'+index:'memberReturn',source?.returnTrip,{area:scope});
      const arrivalId=()=>arrival?.place()?.id;
      function read() {
        if(mode.value) check(arrivalId()!=null,'예매한 표에 나온 도착지를 골라주세요.');
        return {mode:mode.value,arrival:arrivalId(),returnTrip:home.read()};
      }
      return {mode,arrival:arrivalId,arrivalWrap,home:home.wrap,read};
    }
    const common=tickets(mine);
    const availability=DateOptions.editor({date,holiday,common,tickets,state,mine});
    const nameField=field('내 이름',nick);
    form.append(creating?pair(field('약속 날짜',date),nameField):nameField,origin.wrap);
    for(const control of [nick,origin.wrap.querySelector('input'),...(creating?[title,date]:[])]) {
      control.setAttribute('aria-required','true');
    }
    const progress=element('div','profile-progress');
    const bar=element('progress');
    const count=element('span');
    bar.setAttribute('aria-label','필수 정보 입력');
    progress.append(count,bar);
    form.prepend(progress);
    function completion(){
      const required=[nick.value.trim(),origin.place()];
      if(creating) required.push(title.value.trim(),date.value);
      bar.max=required.length;
      bar.value=required.filter(Boolean).length;
      count.textContent='필수 정보 '+bar.value+' / '+bar.max;
    }
    form.addEventListener('input',completion);
    form.addEventListener('change',completion,true);
    completion();
    if(creating) extra.append(availability.options);
    extra.append(field('기본 교통편',common.mode),common.arrivalWrap,common.home,availability.times,suggestion.wrap);
    form.append(extra,hint('출발지와 교통편, 시간, 장소 제안은 나와 방장만 볼 수 있어요. 투표에 올린 장소는 모두에게 보여요.'));
    const useCode=input('useCode','checkbox');
    useCode.checked=!live || creating && !navigator.onLine;
    if(creating) {
      if(live) {
        const method=element('label','check-label');
        method.append(useCode,'링크 대신 모임 코드로 진행');
        extra.append(method);
      }
      extra.append(hint(live ? (loopback?'이 주소는 같은 컴퓨터에서만 열려요. 다른 기기와는 모임 코드를 이용하세요.':'링크는 같은 서버에 접속할 수 있는 친구에게만 보내세요. 모임은 최대 24시간 동안 유지돼요.') :
        '파일 모드에서는 초대와 투표 코드를 주고받아요. 모임이 끝날 때까지 이 탭을 열어 두세요. 공용 준비물은 링크 모임에서만 쓸 수 있어요.'));
    } else if(state.phase==='vote') form.append(hint('정보를 변경하면 이번 투표를 종료하고 다시 모집해요.'));
    const remember=rememberOption(form,useCode);
    if(creating && live) {
      const methodInfo=element('span','profile-method');
      const describe=()=>{methodInfo.textContent=useCode.checked?'코드로 초대':'링크로 초대 · 24시간';};
      useCode.addEventListener('change',describe);
      describe();
      progress.append(methodInfo);
    }
    const submit=element('button','primary wide',creating?'모임 만들기':mine?'내 정보 저장':'참여하기');
    submit.id='submitMember';
    form.append(submit);
    form.onsubmit=e=>{
      e.preventDefault();
      run(async()=>{
        check(origin.place(),'검색 결과에서 내 출발지를 골라주세요.');
        let settings,member;
        try {
          settings=state || Rooms.config({title:title.value,date:date.value,region:area.value||null,
            holiday:holiday.checked,dates:availability.dates()},catalog);
          check(!query.value.trim() || suggestion.place(),'제안할 장소를 검색 결과에서 고르거나 입력란을 비워 주세요.');
          member=Rooms.member({name:nick.value,place:origin.place().id,suggestion:suggestion.place()?.id,
            ...common.read(),...availability.read()},catalog,settings.dates,settings.region);
        } catch(error) {
          if(nick.value.trim() && (!creating || title.value.trim() && date.value)) extra.open=true;
          throw error;
        }
        if(creating){
          const user=nonce();
          if(useCode.checked){
            const room=Rooms.create(settings,member,user,catalog);
            session={type:'local',id:nonce(),user,room,state:Rooms.view(room,user)};
          } else await createLive(settings,member,user,remember.checked);
          badgeState();
          lobby();
        } else if(session.type==='guest') reply({op:'join',member});
        else if(session.type==='live' && JSON.stringify(member)===JSON.stringify(mine)) lobby();
        else await act({op:'join',member,remember:remember.checked});
      });
    };
    body.append(form);
    const sitekey=document.documentElement.dataset.turnstileSitekey;
    if(creating && live && sitekey) challenge=protectCreation(sitekey,useCode,submit);
    const footer=element('div','profile-submit');
    if(!creating) footer.append(button('돌아가기',()=>session.type==='guest'?openCode():lobby(),'text-action'));
    footer.append(submit);
    form.append(footer);
    form.addEventListener('invalid',event=>{if(extra.contains(event.target)) extra.open=true;},true);
  }

  function setState(data) {
    if(session.type==='live') session.remembered=data.remembered;
    if(session.state.revision!==data.state.revision) session.delay=firstRefresh;
    if(session.state.me?.name!==data.state.me?.name){
      delete session.ownTrip;
      delete session.confirmedTrips;
      delete session.adjustments;
      resetTabs();
    }
    session.state=data.state;
    if(snapshot && (data.state.phase!=='collect'||data.state.revision!==draftRevision)) restoreEditor();
  }

  async function act(cmd,confirmedTrips) {
    if(session.type==='live'){
      const current=session;
      const data=await request({id:current.id,user:current.user,...cmd});
      if(current!==session || data.state.revision<current.state.revision) return;
      current.syncedAt=Date.now();
      setState(data);
    } else {
      Rooms.act(session.room,session.user,cmd,catalog);
      setState({state:Rooms.view(session.room,session.user)});
    }
    if(cmd.op==='confirm') {
      session.confirmedTrips=new Map(session.state.members.map((m,i)=>[m.name,confirmedTrips[i]]));
      session.ownTrip=confirmedTrips[0];
    }
    lobby();
  }

  function accept(packet) {
    check(packet.kind==='reply' && packet.id===session.id && typeof packet.ref==='string' &&
      /^[a-f0-9]{32}$/.test(packet.ref),'이 모임의 응답 코드를 입력하세요.');
    const room=session.room;
    check(packet.op==='join' && room.phase==='collect' || packet.op==='vote','현재 단계의 응답 코드를 확인해 주세요.');
    Rooms.act(room,'guest-'+packet.ref,packet,catalog);
    setState({state:Rooms.view(room,session.user)});
    lobby();
    status.textContent='친구의 응답을 반영했어요.';
  }
  function exchange() {
    const s=session.state;
    if(session.type==='live') {
      const url=location.origin+location.pathname+'#meet='+session.id;
      body.append(outgoing(url,'초대 링크 복사'));
      body.append(hint(loopback?'같은 컴퓨터의 다른 브라우저에서 열 수 있어요.':
        '링크가 있는 사람은 참여할 수 있어요. 서버가 종료되거나 24시간이 지나면 모임이 사라져요.'));
    } else {
      const packet={kind:'invite',id:session.id,phase:s.phase,title:s.title,date:s.date,
        region:s.region,holiday:s.holiday,round:s.round,choices:s.choices};
      if(s.phase==='collect' && s.dates) packet.dates=s.dates;
      body.append(outgoing(pack(packet),s.phase==='vote'?'투표 코드 복사':'초대 코드 복사'),
        hint('친구도 어디서볼까를 열고 친구 초대에서 코드로 참여를 선택하면 돼요. 응답은 하나씩 반영해 주세요.'),
        incoming('응답 반영',accept));
    }
  }
  function choiceName(choice) {
    return places[choice.place].name+(choice.at==null?'':' · '+TimeUI.clock(choice.at));
  }

  const journeyLabels={waiting:'출발 전',moving:'이동 중',arrived:'도착',late:'늦어요'};
  function arrivalPanel(s) {
    const section=element('section','reunion-day');
    const clock=element('div','journey-clock');
    const label=element('span');
    const time=element('strong');
    clock.append(label,time);
    section.append(clock);
    const today=Rooms.koreaDay(s.date,s.final.at).today;
    const shared=session.type==='live' && !!s.me;
    if(shared && today) {
      const controls=element('div','journey-controls');
      controls.setAttribute('role','group');
      controls.setAttribute('aria-label','내 상태 알리기');
      const mine=s.me.journey;
      const update=(step,minutes)=>{
        if(step!==mine?.step || minutes!==mine?.minutes) return act({op:'journey',step,minutes});
      };
      const later=input('lateMinutes','number',mine?.minutes??10);
      later.min='1';later.max='180';
      later.inputMode='numeric';
      later.setAttribute('aria-label','늦는 시간(분)');
      const send=button('알리기',()=>{
        check(later.value && later.validity.valid,'늦는 시간은 1~180분으로 입력하세요.');
        return update('late',later.valueAsNumber);
      },'outline');
      const delay=element('div','journey-late');
      delay.append(later,element('span','','분 늦어요'),send);
      delay.hidden=true;
      for (const [step,text] of Object.entries(journeyLabels)) {
        const action=button(text,()=>{
          const prep=session.state.prep;
          if(step==='moving' && step!==mine?.step && mine?.step!=='arrived' && prep &&
            (prep.items.some(i=>i.assignee===prep.me && i.status!=='ready') || PrepLocal.hasPending())){
            return openPrep(true);
          }
          if(step!=='late') return update(step);
          delay.hidden=!delay.hidden;
          action.setAttribute('aria-expanded',String(!delay.hidden));
          if(!delay.hidden) later.focus();
        },'journey-step');
        action.dataset.step=step;
        if(step==='late') action.setAttribute('aria-expanded','false');
        action.setAttribute('aria-pressed',String(step===mine?.step));
        controls.append(action);
      }
      section.append(controls,delay,hint('내가 누른 상태만 참여자에게 보여요. 위치는 공유되지 않아요.'));
    } else if(shared && s.date>TimeUI.today() && session.expires>Date.parse(s.date+'T00:00:00+09:00')) {
      section.append(hint('약속 당일에 이곳에서 출발과 도착을 알릴 수 있어요.'));
    }
    function tick(){
      if(!section.isConnected || !dialog.open || screen!=='lobby') return;
      const remaining=Rooms.koreaDay(s.date,s.final.at);
      if(!busy && today!==remaining.today) {lobby();return;}
      const sec=Math.ceil(Math.abs(remaining.remaining)/1000);
      const parts=[Math.floor(sec/3600)%24,Math.floor(sec/60)%60,sec%60].map(n=>String(n).padStart(2,'0'));
      label.textContent=remaining.remaining>=0?'약속까지':'약속 시각 경과';
      time.textContent=(sec>=86400?Math.floor(sec/86400)+'일 ':'')+parts.join(':');
      dayTimer=setTimeout(tick,1000);
    }
    body.append(section);
    tick();
    return shared && today;
  }

  function delayPreview(s,m) {
    const delay=Math.max(...s.members.map(p=>p.journey?.step==='late'?p.journey.minutes:0));
    if(!delay) return;
    const people=s.kind==='today' ? [{returnTrip:m.ownTrip}] : groupRows(s).map((row,i)=>({
      returnTrip:i===0?m.ownTrip:session.confirmedTrips ? session.confirmedTrips.get(row.nick) : row.returnTrip
    }));
    const count=people.filter(p=>p.returnTrip).length;
    const box=element('section','delay-forecast');
    const at=TimeUI.clock(m.at+delay);
    box.append(element('h3','',delay+'분 늦게 모이면 · '+at+' 시작'),
      hint('가장 늦게 오는 친구를 기다릴 때의 예상이에요. 확정 시각은 '+TimeUI.clock(m.at)+' 그대로예요.'));
    const canSplit=s.members.some(p=>p.journey?.step!=='late');
    if(s.final.timing || m.stops.length || count) box.append(Timeline.preview({...m,people,canSplit},delay));
    box.append(hint(count?'귀가편 '+count+'명 반영 · 방장에게만 표시돼요.':'귀가편이 없어 마감까지의 여유는 알 수 없어요.'));
    body.append(box);
  }

  const tabs=$('#meetingTabs');
  const tabButtons=[...tabs.children];
  const roster=$('#meetingMembers');
  const prepDialog=$('#prepDialog'),prepRoot=prepDialog.querySelector('.prep-panel');
  const packingBill=$('#packingBill'),billBody=$('#packingBillBody');
  let noticeTimer,billRoster;
  function prepNotice(message,transient=false){
    const notice=$('#prepNotice');
    clearTimeout(noticeTimer);
    notice.classList.toggle('transient',transient);
    notice.textContent=message;
    if(transient) noticeTimer=setTimeout(()=>{notice.textContent='';},2200);
  }
  let prepPanel,prepTimer,saving,checking=false;
  const inPrep=()=>dialog.open && !prepDialog.hidden;

  function chooseTab(id){
    const resumeReads=!packingBill.hidden && id!=='openBills';
    for(const tab of tabButtons){
      const selected=tab.id===id;
      tab.tabIndex=selected?0:-1;
      tab.setAttribute('aria-selected',String(selected));
      document.getElementById(tab.getAttribute('aria-controls')).hidden=!selected;
    }
    dialog.dataset.pane=id;
    if(id==='openBills') clearTimeout(refreshTimer);
    if(resumeReads) resume();
  }

  function resetTabs(){
    tabs.hidden=true;
    delete dialog.dataset.pane;
    body.hidden=false;
    body.removeAttribute('role');
    body.removeAttribute('aria-labelledby');
    roster.hidden=prepDialog.hidden=packingBill.hidden=true;
    roster.replaceChildren();
    prepPanel=null;
    prepRoot.replaceChildren();
    billBody.replaceChildren();
    billRoster=null;
    clearTimeout(noticeTimer);
    clearTimeout(prepTimer);
  }

  function configureTabs(s){
    if(s.phase!=='done' || !s.me){
      resetTabs();
      return;
    }
    $('#openPrep').hidden=session.type!=='live' || !s.prep;
    body.setAttribute('role','tabpanel');
    body.setAttribute('aria-labelledby','openAgenda');
    if(tabs.hidden){
      tabs.hidden=false;
      chooseTab('openAgenda');
      const current=session;
      if(current.type==='live') prepTimer=setTimeout(()=>{
        if(session===current && dialog.open) report(Object.assign(Error('모임 링크가 만료됐어요.'),{status:404,id:current.id}));
      },Math.max(0,current.expires-Date.now()));
    }
  }

  $('#openAgenda').onclick=()=>chooseTab('openAgenda');
  $('#openMembers').onclick=()=>chooseTab('openMembers');
  $('#openBills').onclick=()=>expense();
  $('#openPrep').onclick=()=>openPrep();
  tabs.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
    e.preventDefault();
    const visible=tabButtons.filter(t=>!t.hidden);
    const index=visible.indexOf(document.activeElement);
    const next=e.key==='Home'?0:e.key==='End'?visible.length-1:
      (index+visible.length+(e.key==='ArrowRight'?1:-1))%visible.length;
    visible[next].focus();
    visible[next].click();
  };

  function expense(item){
    const s=session.state;
    const members=s.members.map(m=>m.name);
    if(!item && billRoster?.length===members.length && members.every((name,i)=>billRoster[i]===name)){
      chooseTab('openBills');
      return;
    }
    billRoster=members;
    const payer=s.members[item?.assignee]?.name??s.me.name;
    session.ledger=Settlement.forMembers(session.ledger,s.members);
    const purchase=item?{id:item.id,title:item.title,payer}:null;
    const form=Settlement.render({ledger:session.ledger,title:s.title},purchase,true);
    billBody.replaceChildren(form);
    chooseTab('openBills');
    packingBill.scrollTop=0;
    if(item) $('#prep-billAmount').focus();
  }

  function prepButtons(){
    const s=session.state;
    const items=s.prep.items;
    const done=items.filter(i=>i.status==='ready').length;
    const offers=items.filter(i=>i.offer===s.prep.me).length;
    $('#prepCount').textContent=offers?'요청 '+offers:items.length?done+'/'+items.length:'';
    $('#prepCount').classList.toggle('incoming',!!offers);
  }
  function onlyPrepChanged(data) {
    if(tabs.hidden || !session.state.prep || !data.state.prep || session.remembered!==data.remembered) return false;
    const rest=({revision,prep,...state})=>JSON.stringify(state);
    return rest(session.state)===rest(data.state);
  }
  function updatePrep(data){
    setState(data);
    prepButtons();
    renderPrep();
    session.activeAt=Date.now();
    session.delay=inPrep()?8000:maxDelay.done;
  }
  function renderPrep(){
    if(!inPrep()) return;
    const s=session?.state;
    if(!s?.prep || !s.me || session.type!=='live') return resetTabs();
    $('#checkPrep').hidden=checking || !s.prep.items.length && !PrepLocal.hasPending();
    const online=navigator.onLine!==false;
    $('#prepRefresh').disabled=!online || !!saving || !!pendingView;
    prepPanel.update({...s.prep,names:s.members.map(m=>m.name),host:s.host,
      revision:s.revision,expires:session.expires,online:online && !session.needsView,busy:!!saving || !!pendingView});
  }
  function openPrep(checklist=false){
    const current=session;
    const s=current.state;
    const move=Rooms.koreaDay(s.date,s.final.at).today && !['moving','arrived'].includes(s.me.journey?.step)
      ? ()=>{chooseTab('openAgenda');run(()=>act({op:'journey',step:'moving'}));}
      : null;
    chooseTab('openPrep');
    if(checklist || checking) $('#openPrep').focus({preventScroll:true});
    if(!prepPanel || checking!==checklist){
      checking=checklist;
      $('#prepHeading').textContent=checklist?'출발 전 점검':'모임 준비';
      prepRoot.classList.remove('prep-board');
      prepRoot.replaceChildren();
      prepNotice(navigator.onLine===false?'오프라인이에요. 공용 목록을 변경할 수 없어요.':
        session.needsView?'최신 목록을 확인한 뒤 다시 시도하세요.':'');
      prepPanel=checklist ? PrepCheck.create(prepRoot,{
        send:sendPrep,notice:prepNotice,showAll:()=>openPrep(),move
      }) : PrepPanel.create(prepRoot,{
        expense,
        send:sendPrep,notice:prepNotice,
        personal:root=>PrepLocal.personal(root,prepNotice,pending=>{
          $('#checkPrep').hidden=!current.state.prep.items.length && !pending;
        }),
        archive:(root,items,revision)=>PrepLocal.archive(root,items,revision,sendPrep,prepNotice)
      });
      prepRoot.scrollTop=0;
    }
    renderPrep();
    if(current.needsView && navigator.onLine!==false) void poll(true);
    else if(s.prep.items.some(i=>i.status!=='ready') && !pendingView && current.delay>8000){
      current.delay=8000;
      scheduleRefresh();
    }
  }
  $('#checkPrep').onclick=()=>openPrep(true);
  $('#prepRefresh').onclick=()=>poll(true);
  async function sendPrep(change,revision){
    if(!inPrep() || saving || pendingView || session.needsView || navigator.onLine===false) return false;
    if(Date.now()<retryAt){prepNotice('요청이 많아요. 잠시 후 다시 시도하세요.');return false;}
    const current=session;
    saving=current;
    prepNotice('저장 중…',true);
    renderPrep();
    clearTimeout(refreshTimer);
    try{
      const data=await request({id:current.id,user:current.user,op:'prep',change,revision,seat:current.state.prep.me});
      if(session!==current || data.state.revision<current.state.revision) return false;
      current.syncedAt=Date.now();
      current.needsView=false;
      if(dialog.open && screen==='lobby' && onlyPrepChanged(data)) updatePrep(data);
      else{
        setState(data);
        if(dialog.open && screen==='lobby') lobby();
      }
      prepNotice('공용 목록에 반영했어요.',true);
      return true;
    }catch(error){
      if(session!==current) return false;
      if(error.status===404) report(error);
      else if(error.status===409 || error.status===403){
        current.needsView=true;
        current.conflict=error.message;
        prepNotice(error.message);
      }else if(error.status===429){
        retryAt=Date.now()+60000;
        prepNotice('요청이 많아요. 1분 후 다시 시도하세요.');
      }else if(error.status===400) prepNotice(error.message);
      else {
        current.needsView=true;
        prepNotice('저장 결과를 확인하지 못했어요. 새로고침으로 확인하세요.');
      }
      return false;
    }finally{
      saving=null;
      renderPrep();
      if(session===current){
        if(current.needsView && navigator.onLine!==false && visibleLobby()) await poll(true);
        else scheduleRefresh();
      }
    }
  }

  function lobby() {
    const s=session.state;
    const dayRoom=s.kind==='today';
    if(dayRoom && !s.me && s.date===TimeUI.today() && s.members.length<8) return today();
    display('lobby',s.title);
    configureTabs(s);
    const count=s.members.length;
    const stage=dayRoom?'오늘 모임':{collect:'참여자 모집 중',vote:'장소 투표 중',done:'약속 확정'}[s.phase];
    const head=element('div','room-head');
    const area=dayRoom ? places[s.final.place].area : s.region || '어디든';
    const when=s.phase==='collect' && s.dates ? '날짜 후보 '+s.dates.length+'개' : s.date;
    head.append(element('span','stage',stage),element('span','',when+' · '+area+' · '+count+'명'));
    body.append(head);
    let sharing=false;
    if(s.phase==='done'){
      const m=Planner.confirmed(s,session.ownTrip);
      const p=m.place;
      const summary=element('div','confirmed');
      summary.append(element('strong','',TimeUI.clock(s.final.at)+' · '+p.name));
      if(s.final.stops.length) summary.append(hint([p.id,...s.final.stops].map(id=>places[id].name).join(' → ')));
      body.append(summary,button('약속 카드 열기',()=>{
        dialog.close();
        session.ledger=Settlement.forMembers(session.ledger,s.members);
        Planner.final(s,session.ownTrip,session.ledger);
      },'primary wide'));
      if(dayRoom && !s.me) body.append(hint(s.date===TimeUI.today()?'이미 8명이 모였어요.':'참여할 수 있는 날짜가 지났어요.'));
      if(session.type==='live' && session.expires<=Date.parse(s.date+'T00:00:00+09:00')+s.final.at*60000) {
        const expires=new Date(session.expires+9*3600000).toISOString();
        body.append(element('p','archive-expiry','이 링크는 '+expires.slice(0,10)+' '+expires.slice(11,16)+'(한국 시간)에 만료돼요. 미리 저장해 두면 약속 당일 새 모임을 열 수 있어요.'));
      }
      if(!dayRoom) body.append(Library.cardTools(m,true));
      if(session.type==='live' && s.me && s.prep){
        prepButtons();
      }else if(session.type!=='live') body.append(hint('코드 모임은 담당자를 실시간으로 확인할 수 없어 공용 준비물을 지원하지 않아요.'));
      sharing=arrivalPanel(s);
      body.append(Rendezvous.render(p,s.final.point));
      if(sharing && s.host) delayPreview(s,m);
      if(m.ownTrip && s.me) {
        const end=Rendezvous.end(m);
        const when=m.when;
        const who={nick:s.me.name,place:places[s.me.place]||end,returnTrip:m.ownTrip};
        const card=Homebound.report(Homebound.summary([who],when,end),s.final.at);
        card.append(button('내 귀가 시간 조정',()=>Homebound.open([who],end,when,()=>{
          if(session?.state.me?.name!==who.nick) return;
          session.ownTrip=who.returnTrip;
          const top=dialog.scrollTop;
          lobby();
          dialog.scrollTop=top;
        },true),'text-action'),hint('조정한 시간은 이 탭에서만 유지되며 페이지를 다시 불러오면 초기화돼요.'));
        body.append(card);
      }
    } else if(!s.me) {
      if(s.phase==='collect') body.append(button('내 출발지 입력',profile,'primary wide'));
      else body.append(hint('투표가 시작됐어요. 방장에게 참여자 모집을 요청하세요.'));
    } else if(s.phase==='vote') {
      const total=s.counts.reduce((a,b)=>a+b,0);
      body.append(hint(total+'명 투표 완료 · 한 곳을 누르면 내 표가 반영돼요.'));
      const votes=element('div','vote-options');
      let winner=0;
      s.choices.forEach((choice,i)=>{
        if(s.counts[i]>s.counts[winner]) winner=i;
        const row=button('',()=>{
          if(s.mine!==choice.place) return act({op:'vote',round:s.round,place:choice.place});
        },'ballot');
        row.style.setProperty('--share',Math.round(s.counts[i]*100/count)+'%');
        row.setAttribute('aria-pressed',String(s.mine===choice.place));
        const text=element('span');
        text.append(element('b','',choiceName(choice)),element('small','',places[choice.place].area));
        row.append(text,element('strong','',(s.mine===choice.place?'내 선택 · ':'')+s.counts[i]+'표'));
        votes.append(row);
      });
      body.append(votes);
      if(s.host) {
        const pick=element('select');
        pick.id='winner';
        for(const choice of s.choices) pick.add(new Option(choiceName(choice),choice.place));
        pick.selectedIndex=winner;
        if(session.preferred?.round===s.round) pick.value=session.preferred.id;
        pick.onchange=()=>{session.preferred={round:s.round,id:pick.value};};
        body.append(field('방장이 정할 약속 장소',pick), button('시간과 일정 정하기',()=>finish(Number(pick.value)),'primary wide'),
          button('투표를 지우고 다시 모집',()=>confirmAction('모든 표를 지우고 다시 모집할까요?',()=>act({op:'collect',revision:s.revision})),'text-action'));
      }
    }
    const list=element('div','participants');
    s.members.forEach((member,i)=>{
      const line=element('div','participant');
      line.innerHTML=badge(i);
      line.append(element('b','',member.name),element('span','',i===0?'방장':member.name===s.me?.name?'나':''));
      if(sharing){
        const state=member.journey;
        const caption=state?.step==='late'?state.minutes+'분 늦음':journeyLabels[state?.step]||'미입력';
        const chip=element('span','member-step',caption);
        chip.dataset.step=state?.step||'';
        line.lastChild.append(chip);
      }
      if(!dayRoom && (s.host || member.name===s.me?.name)) {
        const mine=s.host ? member : s.me;
        const route=w=>w.mode?w.mode+' → '+places[w.arrival].name:'직접 이동';
        if(mine.windows && s.phase==='collect') {
          line.append(element('small','',places[mine.place].name+(mine.windows.length?'':' · 참여 가능한 날짜 없음')));
          for(const w of mine.windows) {
            const slot=Rooms.onDate(mine,w.date);
            const time=w.ready==null && w.until==null?'종일':(w.ready==null?'':TimeUI.clock(w.ready))+'~'+
              (w.until==null?'':TimeUI.clock(w.until));
            line.append(element('small','',w.date.slice(5)+' · '+time+' · '+route(slot)));
          }
        } else {
          const slot=Rooms.onDate(mine,s.date);
          line.append(element('small','',places[mine.place].name+(slot?.mode?' · '+route(slot):'')+
            (slot?.ready==null?'':' · '+TimeUI.clock(slot.ready))+(slot?.until!=null?' ~ '+TimeUI.clock(slot.until):'')));
        }
        if(s.phase==='collect' && mine.suggestion!=null) line.append(element('small','','제안 · '+places[mine.suggestion].name));
      }
      list.append(line);
    });
    if(tabs.hidden) body.append(list);
    else {
      const caption=element('h3','','함께하는 사람 '+count+'명');
      roster.replaceChildren(caption,list);
      if(!dayRoom) roster.append(hint('각자 입력한 출발지와 교통편은 본인과 방장만 볼 수 있어요.'));
      if(sharing) {
        const arrivals=element('div','arrival-roll');
        for(const member of s.members){
          const state=member.journey;
          const text=state?.step==='late'?state.minutes+'분 늦음':journeyLabels[state?.step]||'미입력';
          const tag=element('span','journey-badge',member.name+' · '+text);
          tag.dataset.step=state?.step||'';
          arrivals.append(tag);
        }
        body.querySelector('.reunion-day').append(arrivals);
      }
    }
    if (s.phase==='collect' && s.host) {
      const label=s.dates?'날짜와 장소 비교하기':'함께 갈 후보 고르기';
      const choose=button(count>=2?label:'한 명 더 참여하면 시작할 수 있어요',review,'primary wide');
      choose.disabled=count<2;
      choose.id='chooseGroup';
      if(s.members.some(m=>m.suggestion!=null)) body.append(hint('‘'+label+'’를 누른 뒤 ‘장소 대결’에서 제안한 곳을 비교해 보세요.'));
      body.append(choose);
    }
    if(s.host && (s.phase!=='done' || dayRoom && s.date===TimeUI.today())) exchange();
    const toolbar=element('div','group-toolbar');
    if(s.me && s.phase!=='done') toolbar.append(button('내 정보 수정',profile,'text-action'));
    if(session.type==='live') toolbar.append(button('새로고침',()=>poll(true),'text-action'));
    if(session.type==='live' && session.remembered){
      toolbar.append(button('이 기기에서 지우기',()=>confirmAction('이 탭에서 나가고 이 브라우저의 자동 복원을 해제해요. 이미 열어 둔 다른 탭은 직접 닫아 주세요. 계속할까요?',async()=>{
        await request({op:'forget',id:session.id,user:session.user});
        forget();
      }),'text-action'));
    }
    if(s.host) {
      toolbar.append(button('모임 종료',()=>confirmAction('모임을 종료하면 모두의 정보가 사라져요. 종료할까요?',async()=>{
        if(session.type==='live') await request({op:'close',id:session.id,user:session.user});
        forget();
      }),'text-action'));
    } else {
      toolbar.append(button('모임 나가기',()=>confirmAction('이 모임에서 나갈까요?',async()=>{
        if(s.me && (s.phase!=='done' || dayRoom || session.state.prep?.items.length)) await request({op:'leave',id:session.id,user:session.user});
        else if(session.remembered) await request({op:'forget',id:session.id,user:session.user});
        forget();
      }),'text-action'));
    }
    body.append(toolbar);
    refreshError=null;
    session.activeAt=Date.now();
    session.idleLimit=sharing ? maxDelay.done : maxDelay[s.phase]*2;
    session.delay=s.phase==='done' && !sharing ? maxDelay.done :
      Math.min(session.delay??firstRefresh,maxDelay[s.phase]);
    renderPrep();
    scheduleRefresh();
  }
  function confirmAction(label,fn) {
    display('confirm','모임 관리');
    body.append(hint(label),pair(button('취소',lobby,'outline'),button('확인',fn)));
  }
  function forget() {
    resetTabs();
    restoreEditor();
    if (location.hash.startsWith('#meet=')) history.replaceState(null,'',location.pathname);
    if(session?.type==='live') {
      const key='eodiseo.live.'+session.id;
      seats.delete(key);
      try {
        sessionStorage.removeItem(key);
        sessionStorage.removeItem('dulsai.live.'+session.id);
        sessionStorage.removeItem('eodiseo.today.'+session.id);
      } catch {}
    }
    session=null;
    body.replaceChildren();
    status.textContent='';
    hostTitle.textContent='친구 초대';
    badgeState();
    dialog.close();
  }

  function groupRows(state,date=state.date) {
    return state.members.flatMap(p=>{
      const slot=Rooms.onDate(p,date);
      if(!slot) return [];
      return [{...draft(places[p.place]),nick:p.name,ready:slot.ready,until:slot.until,
        returnTrip:slot.returnTrip && {...slot.returnTrip},
        ...(session.adjustments?.round===state.round ? session.adjustments.list.get(p.name) : {}),
        arrival:slot.mode ? {mode:slot.mode,place:places[slot.arrival]} : null}];
    });
  }
  function importGroup(s,day=s) {
    if(!snapshot) snapshot={rows,region,plan,category,order,purpose,date:{...TimeUI.date}};
    draftRevision=s.revision;
    rows=groupRows(s,day.date);
    region=s.region;
    plan=null;
    Object.assign(TimeUI.date,{value:day.date,holiday:day.holiday});
    selectCategory('station');
    if(s.dates) purpose='';
    order=s.dates?(day.missing?'balanced':'fair'):(region?'travel':'fair');
    renderFields();
    showResults();
    if(!ranked.length && order==='fair') {order='balanced';refresh();}
  }
  function review() {
    const s=session.state;
    if(!s.dates) {dialog.close();importGroup(s);return;}
    restoreEditor();
    display('dates','날짜와 장소 비교');
    body.append(DateOptions.compareDays(s,date=>groupRows(s,date),day=>{
      dialog.close();
      importGroup(s,day);
    }),pair(button('모임으로',lobby,'text-action'),button('내 정보 수정',profile,'text-action')));
  }
  function restoreEditor() {
    if(!snapshot) return;
    const original=snapshot;
    snapshot=null;
    rows=original.rows;
    region=original.region;
    plan=original.plan;
    order=original.order;
    purpose=original.purpose;
    Object.assign(TimeUI.date,original.date);
    selectCategory(original.category);
    renderFields();
    showEditor();
    refresh();
  }
  function controls() {
    const day=$('#reviewDate');
    day.hidden=!snapshot || !session.state.dates;
    if(!day.hidden) day.textContent=TimeUI.date.value+' · 날짜 다시 선택';
    $('#sendBallot').hidden=!snapshot || !ranked.length;
    $('#openPlanner').hidden=!!snapshot || !ranked.length;
    $('#scopeLabel').disabled=!!snapshot;
    if(snapshot) $('#pick').disabled=true;
    if (snapshot) $('#edit span').textContent='모임으로';
  }
  function sendChoices() {
    display('publish','투표 시작하기');
    const date=session.state.dates ? TimeUI.date.value : undefined;
    if(date) body.append(hint(date+' · 전원이 가능한 후보만 투표할 수 있어요. 경로가 미지원인 경우 이동 시간 비교에서 직접 입력하세요.'));
    else body.append(hint('투표할 후보를 고르세요. 추천 시각은 바꿀 수 있어요. 개인별 출발지와 시간은 방장에게만 보여요.'));
    const publish=button('',async()=>{
      const choices=options.filter(o=>o.box.checked).map(o=>o.choice);
      const list=new Map(rows.map(({nick,manual,returnTrip})=>[nick,{manual,returnTrip}]));
      await act({op:'ballot',revision:draftRevision,date,choices});
      session.adjustments={round:session.state.round,list};
    },'primary wide');
    const update=()=>{
      const n=options.filter(o=>o.box.checked).length;
      publish.disabled=!n;
      publish.textContent=n ? '후보 '+n+'곳으로 투표 시작' : '투표할 후보를 선택하세요';
    };
    const options=ranked.map((item,i)=>{
      const answer=Schedule.suggest(rows,item.legs);
      const choice={place:item.place.id,at:date || answer.fixed ? answer.suggested:null,fewest:order==='changes'};
      const wrap=element('label','check-label public-choice');
      const box=input('option'+i,'checkbox');
      const needsTime=date ? answer.missing.length : answer.blocked.length;
      box.disabled=!!date && (!answer.valid || !!needsTime);
      box.checked=answer.valid && !box.disabled;
      box.onchange=update;
      wrap.append(box,choiceName(choice)+(needsTime?' · 이동 시간 확인 필요':answer.valid?'':' · 시간 조율 필요'));
      body.append(wrap);
      return {box,choice};
    });
    update();
    body.append(publish,
      button('후보 다시 고르기',()=>dialog.close(),'text-action'));
  }
  function finish(place) {
    const s=session.state;
    dialog.close();
    Planner.group(s,places[place],groupRows(s),(final,trips)=>
      act({op:'confirm',revision:s.revision,final},trips));
  }

  function visibleLobby() {
    return session?.type==='live' && dialog.open && screen==='lobby' && !document.hidden &&
      !$('#keepDialog').open && !$('#returnEditor').open && packingBill.hidden;
  }
  function wake() {
    if(!visibleLobby()) return;
    session.activeAt=Date.now();
    const limit=maxDelay[session.state.phase];
    if(session.delay>limit && !refreshError) {
      session.delay=limit;
      if(!pendingView) scheduleRefresh(Math.max(firstRefresh,limit-(session.activeAt-session.syncedAt)));
    }
  }
  function scheduleRefresh(wait=session?.delay) {
    clearTimeout(refreshTimer);
    if(visibleLobby() && navigator.onLine!==false) {
      refreshTimer=setTimeout(()=>busy?scheduleRefresh():poll(),Math.max(wait,retryAt-Date.now()));
    }
  }
  async function poll(force=false) {
    if(!visibleLobby() || saving || pendingView===session) return;
    if(Date.now()<retryAt) {
      if(force) {
        refreshError='요청이 많아요. 잠시 후 자동으로 다시 확인할게요.';
        status.textContent=refreshError;
        if(inPrep()) prepNotice(refreshError);
      }
      scheduleRefresh();
      return;
    }
    const current=session;
    pendingView=current;
    renderPrep();
    clearTimeout(refreshTimer);
    try {
      const s=current.state;
      const known=!force && !current.needsView && s.me ? {
        revision:s.revision,seat:s.members.findIndex(p=>p.name===s.me.name),remembered:current.remembered
      }:undefined;
      const data=await request({id:current.id,user:current.user,op:'view',known});
      if(session!==current || !visibleLobby() || saving || (!force && busy) ||
          (data.unchanged ? s!==current.state : data.state.revision<current.state.revision)) return;
      current.syncedAt=Date.now();
      if(inPrep() && (force || current.needsView)) prepNotice(current.conflict || '최신 목록을 확인했어요.',!current.conflict);
      current.conflict=null;
      current.needsView=false;
      if(refreshError && status.textContent===refreshError) status.textContent='';
      refreshError=null;
      if(!data.unchanged && current.state.revision!==data.state.revision && onlyPrepChanged(data)){
        updatePrep(data);
      }else if(!data.unchanged && (force || current.state.me?.name!==data.state.me?.name ||
        current.state.revision!==data.state.revision || current.remembered!==data.remembered)) {
        const top=dialog.scrollTop;
        const late=body.querySelector('.journey-late:not([hidden]) input');
        const editing=late && document.activeElement===late;
        const guide=body.querySelector('.rendezvous[open]');
        setState(data);
        lobby();
        if(late && $('#lateMinutes')){
          const control=$('#lateMinutes');
          control.value=late.value;
          control.parentElement.hidden=false;
          body.querySelector('[data-step="late"].journey-step').setAttribute('aria-expanded','true');
          if(editing) control.focus({preventScroll:true});
        }
        if(guide && body.querySelector('.rendezvous')) body.querySelector('.rendezvous').open=true;
        dialog.scrollTop=top;
      } else {
        const idle=Date.now()-current.activeAt>=quietAfter;
        const items=current.state.prep?.items;
        const packed=items?.length && items.every(i=>i.status==='ready');
        const quiet=packed && current.idleLimit>maxDelay.done;
        const limit=idle && quiet ? 180000 : idle ? current.idleLimit : maxDelay[current.state.phase];
        current.delay=Math.min(current.delay*2,limit);
      }
    } catch(error) {
      if(error.status===429) retryAt=Date.now()+60000;
      if(session===current && !saving && visibleLobby() && (force || !busy)) {
        current.delay=Math.min(current.delay*2,60000);
        report(error);
        refreshError=status.textContent;
        if(inPrep()){
          current.needsView=true;
          prepNotice(refreshError+' 새로고침으로 다시 확인하세요.');
        }
      }
    } finally {
      if(pendingView===current) pendingView=null;
      renderPrep();
      if(session===current) scheduleRefresh();
    }
  }
  function resume({reopen=false}={}) {
    clearTimeout(refreshTimer);
    if(!visibleLobby() || navigator.onLine===false) return;
    session.activeAt=Date.now();
    const elapsed=session.activeAt-session.syncedAt;
    if(elapsed>=0 && elapsed<firstRefresh) scheduleRefresh((reopen?firstRefresh:session.delay)-elapsed);
    else void poll();
  }
  function open() {
    if(choosing!==-1) exitPick();
    closePopup();
    locating=null;
    if(!session) return profile();
    if(session.type==='guest') return replyView();
    lobby();
    resume({reopen:true});
  }
  async function link() {
    const id=location.hash.match(/^#meet=([a-f0-9]{32})$/)?.[1];
    if(!id || !live || session?.id===id) return;
    if(session) {notify('새 모임은 다른 탭에서 열어주세요.');return;}
    if(choosing!==-1) exitPick();
    closePopup();
    locating=null;
    const user=userFor(id,'live');
    display('loading','모임을 여는 중');
    body.append(button('다시 시도',link));
    const data=await request({id,user,op:'view'});
    session={...data,user,type:'live',syncedAt:Date.now()};
    session.ownTrip=Library.todayTrip(session);
    badgeState();
    if(!data.state.me && data.state.phase==='collect') profile();
    else lobby();
  }
  function start(){
    catalog.places=places;
    catalog.kinds=places.map(p=>p.kind);
    catalog.areas=places.map(p=>p.area);
    catalog.airports=groups.airport.map(p=>p.id);
    catalog.regions=regionNames;
    $('#groupButton').onclick=()=>run(open);
    $('#sendBallot').onclick=sendChoices;
    $('#reviewDate').onclick=review;
    if(!live) return;
    window.addEventListener('hashchange',()=>run(link));
    for(const event of ['pointerdown','keydown','wheel']) dialog.addEventListener(event,wake,{passive:true});
    for(const modal of [$('#keepDialog'),$('#returnEditor')]) modal.addEventListener('close',resume);
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('online',()=>inPrep()?poll(true):resume());
    window.addEventListener('offline',()=>{
      clearTimeout(refreshTimer);
      if(session?.type==='live') session.needsView=true;
      if(inPrep()){
        prepNotice('오프라인이에요. 연결되면 최신 목록을 확인해요.');
        renderPrep();
      }
    });

    if(location.hash) run(link);
  }
  return {start,today,controls,searchBox,suggestionPlaces,suggestions,active:()=>!!session,again:preset=>{if(!session) profile({preset});},reviewing:()=>!!snapshot,back:()=>{restoreEditor();lobby();},open:()=>run(open)};
})();
