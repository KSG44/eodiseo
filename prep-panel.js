'use strict';

const PrepPanel=(()=>{
  const {button,input,field,pair,hint}=UI;
  const labels={todo:'미준비',in_progress:'준비 중',ready:'준비 완료'};
  const size=item=>item.quantity+item.unit;
  const mass=n=>n.toLocaleString('ko-KR')+'g';
  const owner=(names,i)=>i===null?'미배정':names[i];

  function action(id,text,fn,cls='outline') {
    const b=button(text,fn,cls);
    b.id=id;
    return b;
  }

  function sameItem(a,b) {
    return a===b || (b && Object.keys(a).length===Object.keys(b).length && Object.keys(a).every(k=>a[k]===b[k]));
  }

  function load(items,i) {
    const mine=items.filter(x=>x.assignee===i);
    return {total:mine.length,done:mine.filter(x=>x.status==='ready').length,
      score:mine.reduce((n,x)=>n+x.burden,0),grams:mine.reduce((n,x)=>n+(x.grams??0),0)};
  }

  function create(root,{send,notice,personal,archive,expense}) {
    let data, filter='전체', draft;
    const top=element('div','prep-overview'), tools=element('div','prep-tools');
    const editor=element('div'), filters=element('div','prep-filters'), list=element('div','prep-list');
    const saved=element('div'), local=element('div'), fallback=element('div');
    const expiry=hint('');
    const rows=new Map();
    const people=element('details','prep-people');
    people.id='prepPeople';
    saved.className='prep-library';
    const aside=element('div','prep-aside'),content=element('div','prep-content');
    aside.append(top,saved,local,expiry);
    content.append(tools,editor,filters,list,fallback);
    root.append(content,aside);
    root.classList.add('prep-board');
    personal(local);

    function closeEditor() {
      draft=null;
      editor.replaceChildren();
    }

    function lock() {
      for(const b of root.querySelectorAll('[data-prep-write]')) b.disabled=!data.online || data.busy;
      if(draft) {
        if(draft.revision!==data.revision) draft.save.disabled=true;
        draft.stale.hidden=draft.revision===data.revision;
      }
    }

    function openEditor(save,content,onStale,retryLabel,item) {
      const stale=element('div','prep-stale');
      stale.append(hint('다른 변경이 있어요. 최신 목록을 확인한 뒤 다시 진행해 주세요.'),button(retryLabel,onStale,'outline'));
      draft={save,revision:data.revision,stale,item};
      save.dataset.prepWrite='';
      const cancel=button('취소',closeEditor);
      editor.replaceChildren(content);
      content.append(stale,pair(cancel,save));
      lock();
      content.scrollIntoView({block:'nearest'});
    }

    function edit(item) {
      const form=element('form','prep-edit');
      const title=input('prepTitle','text',item?.title??'',60);
      const quantity=input('prepQuantity','number',item?.quantity??1);
      const unit=input('prepUnit','text',item?.unit??'개',12);
      const grams=input('prepGrams','number',item?.grams??'');
      const burden=element('select');
      burden.id='prepBurden';
      for(const [i,label] of ['1점 · 가벼움','2점 · 보통','3점 · 큰 부담'].entries()) burden.add(new Option(label,i+1));
      burden.value=item?.burden??1;
      Object.assign(grams,{min:'0',max:'999999',placeholder:'선택'});
      Object.assign(quantity,{min:'0',max:'999',step:'any'});
      title.required=quantity.required=unit.required=true;
      title.placeholder='예시 · 돗자리';
      form.append(field('공용 준비물 이름',title),hint('참여자 모두가 봐요. 연락처나 주소는 적지 마세요.'),
        pair(field('수량',quantity),field('단위',unit)),
        pair(field('준비 부담',burden),field('전체 무게(g)',grams)));
      if(item) form.append(hint('이름·수량·단위를 바꾸면 미준비로 돌아가요.'));
      const save=element('button','primary',item?'수정 저장':'추가하기');
      save.id='prepSave';
      form.onsubmit=async e=>{
        e.preventDefault();
        if(save.disabled) return;
        let clean;
        try {
          clean=Prep.clean({title:title.value,quantity:quantity.valueAsNumber,unit:unit.value,
            burden:Number(burden.value),grams:grams.value===''?null:grams.valueAsNumber});
        }catch(error){ notice(error.message); return; }
        if(item && Object.keys(clean).every(key=>item[key]===clean[key])){
          closeEditor();
          notice('바뀐 내용이 없어요.');
          return;
        }
        const change=item?{type:'edit',id:item.id,item:clean}:{type:'add',item:clean};
        if(await send(change,draft.revision) && draft?.save===save) {
          closeEditor();
          selectFilter('전체');
          notice(item?'수정했어요.':'목록에 추가했어요.',true);
        }
      };
      openEditor(save,form,()=>{
        if(!item) {
          draft.revision=data.revision;
          lock();
        } else {
          const latest=data.items.find(x=>x.id===item.id);
          if(latest) edit(latest);
          else closeEditor();
        }
      },item?'편집 취소 후 최신 내용 불러오기':'새 목록에 추가 계속하기',item);
      title.focus();
    }

    function distribute() {
      const {items,names,revision}=data;
      const available=items.filter(x=>x.assignee===null);
      if(!available.length) return notice('미배정 준비물이 없어요.');
      const box=element('div','prep-edit');
      function choices(title,values) {
        const group=element('fieldset','prep-choices');
        group.append(element('legend','',title));
        const controls=values.map(([value,text])=>{
          const cb=element('input');
          cb.type='checkbox';
          cb.checked=true;
          cb.value=value;
          const label=element('label');
          label.append(cb,text);
          group.append(label);
          return cb;
        });
        box.append(group);
        return ()=>controls.filter(c=>c.checked).map(c=>Number(c.value));
      }
      const selected=choices('나눌 준비물',available.map(x=>[x.id,x.title+' · '+x.burden+'점']));
      const included=choices('함께 준비할 사람',names.map((name,i)=>[i,name]));
      const smart=input('prepSmart','checkbox');
      const toggle=element('label','check-label');
      toggle.append(smart,'무게까지 고려해 배분');
      const limitsBox=element('div','prep-limits');
      const fields=names.map((name,i)=>{
        const grams=input('prepLimit'+i,'number');
        Object.assign(grams,{min:'0',max:'999999',placeholder:'제한 없음',inputMode:'numeric'});
        limitsBox.append(field(name+' (g)',grams));
        return grams;
      });
      const note=hint('');
      function mode() {
        limitsBox.hidden=!smart.checked;
        note.textContent=smart.checked ?
          '이미 맡은 물품을 포함해 들 수 있는 무게를 적어주세요. 무게를 모르는 물품은 0g으로 계산해요. 한도에 맞지 않으면 미배정으로 남아요.' :
          '이미 맡은 물품은 그대로 두고 부담 점수가 큰 준비물부터 나눠요.';
        const people=included();
        fields.forEach((f,i)=>f.disabled=!people.includes(i));
      }
      mode();
      const result=element('div','prep-result');
      let change;
      const apply=action('prepApply','배분 확정',async()=>{
        if(change && await send(change,revision) && draft?.save===apply) closeEditor();
      },'primary');
      const preview=action('prepPreview','배분 미리보기',()=>{
        const ids=selected(),people=included();
        if(!ids.length||!people.length) return notice('준비물과 담당자를 각각 하나 이상 선택하세요.');
        let limits;
        if(smart.checked) {
          for(const f of fields) if(!f.reportValidity()) return;
          limits=fields.map(f=>f.disabled || f.value===''?null:f.valueAsNumber);
        }
        const next=Prep.distribute(items,ids,people,limits);
        change={type:'distribute',ids,people};
        if(limits) change.limits=limits;
        result.replaceChildren(element('strong','','배분 전 → 배분 후'));
        for(const [i,name] of names.entries()) {
          const added=next.filter(x=>ids.includes(x.id)&&x.assignee===i);
          const before=load(items,i), after=load(next,i);
          const format=m=>m.score+'점'+(limits?' · '+mass(m.grams):'');
          result.append(element('p','',name+'　'+format(before)+' → '+format(after)));
          if(limits?.[i]!=null && after.grams>limits[i]) result.append(hint('기존 담당 물품이 한도를 넘었어요.'));
          if(added.length) result.append(hint(added.map(x=>x.title).join(' · ')));
        }
        const pending=next.filter(x=>ids.includes(x.id)&&x.assignee===null);
        if(pending.length) result.append(element('p','prep-warn','미배정 · '+pending.map(x=>x.title).join(' · ')));
        apply.hidden=pending.length===ids.length;
        (apply.hidden?result:apply).scrollIntoView({block:'nearest'});
      });
      apply.hidden=true;
      box.oninput=()=>{
        mode();
        result.replaceChildren();
        change=null;
        apply.hidden=true;
      };
      box.append(toggle,note,limitsBox,preview,result);
      openEditor(apply,box,distribute,'최신 목록으로 다시 선택');
    }

    function split(item) {
      const max=Math.min(item.quantity,8,51-data.items.length);
      if(max<2) return notice('공용 목록은 최대 50개예요. 항목을 비운 뒤 나눠주세요.');
      const box=element('div','prep-edit');
      const parts=element('select');
      parts.id='prepParts';
      for(let n=2;n<=max;n++) parts.add(new Option(n+'개 항목으로 나누기',n));
      const result=element('div','prep-result');
      const apply=action('prepSplitApply','수량 나누기',async()=>{
        if(await send({type:'split',id:item.id,parts:Number(parts.value)},draft.revision) && draft?.save===apply) {
          closeEditor();
          selectFilter('전체');
        }
      },'primary');
      parts.onchange=()=>{
        const pieces=Prep.split(item,Number(parts.value));
        result.replaceChildren(...pieces.map(x=>element('p','',x.title+' · '+size(x)+(x.grams==null?'':' · '+mass(x.grams)))));
      };
      box.append(field(item.title+' · '+size(item),parts),result,
        hint('각 항목은 미배정·미준비로 시작해요. 기존 담당과 인계 요청은 사라져요.'));
      parts.onchange();
      openEditor(apply,box,closeEditor,'닫고 다시 선택');
      parts.focus();
    }

    function offer(item) {
      const box=element('div','prep-edit');
      const to=element('select');
      to.id='prepRecipient';
      for(const [i,name] of data.names.entries()) if(i!==data.me) to.add(new Option(name,i));
      const apply=action('prepOfferApply','인계 요청',async()=>{
        if(await send({type:'offer',id:item.id,to:Number(to.value)},draft.revision) && draft?.save===apply) closeEditor();
      },'primary');
      box.append(field(item.title+' · 맡아 줄 사람',to),
        hint('수락하기 전까지 내가 담당해요. 수락하면 미준비로 돌아가요.'));
      openEditor(apply,box,closeEditor,'닫고 다시 선택',item);
      to.focus();
    }

    function row(item,duplicate) {
      const {names,host,me}=data;
      const {assignee,id,status,title}=item;
      const line=element('article','prep-row');
      line.dataset.id=id;
      line.dataset.status=status;
      line.setAttribute('aria-label',title);
      const main=element('div','prep-main');
      const summary=element('div','prep-name');
      const head=element('div','prep-item-title');
      head.append(element('strong','',title),element('span','',size(item)));
      const meta=element('div','prep-meta');
      meta.append(element('span','',owner(names,assignee)+(assignee===me?' (나)':'')),element('span','',item.burden+'점'+(item.grams==null?'':' · '+mass(item.grams))));
      if(duplicate) meta.append(element('span','prep-warn','이름 중복 의심'));
      summary.append(head,meta);
      const controls=element('div','prep-controls');
      controls.hidden=true;
      controls.id='prepActions'+id;
      const more=button('•••',()=>expand(controls.hidden),'prep-more');
      more.setAttribute('aria-label',title+' 더보기');
      more.setAttribute('aria-expanded','false');
      more.setAttribute('aria-controls',controls.id);
      function expand(open) {
        if(open) {
          for(const other of list.querySelectorAll('.prep-more[aria-expanded=true]')) other.click();
        }
        controls.hidden=!open;
        more.setAttribute('aria-expanded',String(open));
        if(open) controls.scrollIntoView({block:'nearest'});
      }
      line.onkeydown=e=>{
        if(e.key==='Escape' && !controls.hidden){
          e.preventDefault();
          expand(false);
          more.focus();
        }
      };
      function add(type,b,write=true) {
        b.dataset.action=type;
        if(write) b.dataset.prepWrite='';
        b.addEventListener('click',()=>expand(false));
        controls.append(b);
      }
      function select(type,options,current,label) {
        const el=element('select');
        el.setAttribute('aria-label',title+' '+label);
        for(const [value,text] of options) el.add(new Option(text,value));
        el.value=current;
        el.dataset.action=type;
        el.dataset.prepWrite='';
        el.onchange=()=>{
          const value=el.value;
          el.value=current;
          if(type==='assign') send({type,id,assignee:value===''?null:Number(value)},data.revision);
          else send({type,id,status:value},data.revision);
        };
        return el;
      }
      const canEdit=assignee!==null && (host || assignee===me);
      const toggle=canEdit ? button('',()=>send({type:'status',id,status:status==='ready'?'todo':'ready'},data.revision),'prep-mark') :
        element('span','prep-mark passive');
      if(canEdit){
        toggle.dataset.prepWrite='';
        toggle.setAttribute('aria-label',title+' 준비 완료');
        toggle.setAttribute('aria-pressed',String(status==='ready'));
      }
      const mark=element('span');
      if(status==='ready') mark.innerHTML=icon('check');
      toggle.append(mark);
      main.append(toggle,summary);
      if(assignee===null){
        const claim=button('내가 맡기',()=>send({type:'claim',id},data.revision),'prep-claim');
        claim.dataset.action='claim';
        claim.dataset.prepWrite='';
        main.append(claim);
      }else{
        const state=element('div','prep-state');
        state.append(element('span','',labels[status]));
        if(canEdit){
          state.firstChild.insertAdjacentHTML('beforeend',icon('down'));
          state.append(select('status',Object.entries(labels),status,'준비 상태'));
        }
        main.append(state);
      }
      main.append(more);
      line.append(main,controls);
      if(host) controls.append(field('담당자 변경',select('assign',[['','미배정'],...names.entries()],assignee??'','담당자')));
      if(expense) add('expense',button('정산에 추가',()=>expense(item),'text-action'),false);
      if(assignee===me) add('release',button('담당 해제',()=>send({type:'release',id},data.revision),'text-action'));
      if(assignee===me && item.offer==null && names.length>1) {
        add('offer',button('인계 요청',()=>offer(item),'text-action'));
      }
      if(host) {
        if(Number.isInteger(item.quantity) && item.quantity>1) add('split',button('수량 나누기',()=>split(item),'text-action'));
        add('edit',button('수정',()=>edit(item),'text-action'),false);
        add('delete',button('삭제',()=>{
          if(confirm('‘'+title+'’ 준비물을 삭제할까요?')) send({type:'delete',id},data.revision);
        },'text-action'));
      }
      if(item.offer!=null) {
        const inbox=element('div','prep-inbox');
        inbox.append(hint(names[assignee]+' → '+names[item.offer]+' · 인계 대기 중'));
        function reply(type,label) {
          const b=button(label,()=>send({type,id},data.revision),type==='accept'?'primary':'outline');
          b.dataset.action=type;
          b.dataset.prepWrite='';
          inbox.append(b);
        }
        if(me===item.offer) {
          reply('accept','수락');
          reply('decline','거절');
        } else if(me===assignee) {
          inbox.append(hint('상태를 바꾸면 요청이 취소돼요.'));
          reply('cancel','요청 취소');
        }
        line.append(inbox);
      }
      return line;
    }

    function selectFilter(key) {
      filter=key;
      drawList();
      lock();
    }

    function drawList() {
      const {items,me}=data;
      const match={'전체':()=>true,'내 담당':x=>x.assignee===me,'미배정':x=>x.assignee===null,'미완료':x=>x.status!=='ready'};
      const duplicates=Prep.duplicates(items);
      filters.hidden=!items.length;
      if(!items.length) filter='전체';
      for(const [i,key] of Object.keys(match).entries()) {
        const b=filters.children[i] || button('',()=>selectFilter(key),'soft');
        const text=key+' '+items.filter(match[key]).length;
        if(b.textContent!==text) b.textContent=text;
        b.setAttribute('aria-pressed',String(key===filter));
        if(!b.parentElement) filters.append(b);
      }
      const visible=items.filter(match[filter]);
      const ids=new Set(visible.map(x=>x.id));
      for(const [id,cached] of rows) if(!ids.has(id)) {
        cached.line.remove();
        rows.delete(id);
      }
      if(!items.length) return list.replaceChildren();
      if(!visible.length) return list.replaceChildren(hint('조건에 맞는 준비물이 없어요.'));
      if(!rows.size) list.replaceChildren();
      visible.forEach((item,index)=>{
        const duplicate=duplicates.has(item.id);
        let cached=rows.get(item.id);
        if(!cached || duplicate!==cached.duplicate || !sameItem(item,cached.item)) {
          const line=row(item,duplicate);
          if(cached && item.status==='ready' && cached.item.status!=='ready') line.classList.add('just-packed');
          const focused=cached?.line.contains(document.activeElement);
          cached?.line.replaceWith(line);
          if(focused) (line.querySelector('button.prep-mark')||line.querySelector('.prep-more')).focus({preventScroll:true});
          cached={line,item,duplicate};
          rows.set(item.id,cached);
        }
        const current=list.children[index];
        if(current!==cached.line) list.insertBefore(cached.line,current||null);
      });
    }

    function overview() {
      const {items,names,me}=data;
      const total=items.length;
      const done=items.filter(x=>x.status==='ready').length;
      const free=items.filter(x=>x.assignee===null);
      const duplicates=Prep.duplicates(items).size;
      if(!total){
        top.replaceChildren(element('strong','','아직 등록된 준비물이 없어요'),
          hint(data.host?'하나씩 추가하거나 템플릿과 채팅 목록으로 시작하세요.':'방장이 준비물을 등록하면 함께 나눠 맡을 수 있어요.'));
        return;
      }
      const title=element('div','prep-head');
      title.append(element('strong','','공용 준비물'),element('b','','완료 '+done+' / '+total));
      const meter=element('progress');
      meter.max=total||1;
      meter.value=done;
      meter.setAttribute('aria-label','공용 항목 완료율');
      const stats=element('div','prep-stats');
      stats.append(element('span','','미배정 '+free.length),element('span','','미완료 '+(total-done)));
      if(duplicates) stats.append(element('span','prep-warn','중복 의심 '+duplicates));
      top.replaceChildren(title,meter,stats);
      const summary=element('summary','','사람별 준비 현황');
      const weighted=items.some(x=>x.grams!=null);
      people.replaceChildren(summary);
      for(const [i,name] of names.entries()) {
        const m=load(items,i);
        const line=element('div','prep-person');
        const label=element('span','',name+(i===me?' (나)':''));
        const progress=element('progress');
        progress.max=m.total||1;
        progress.value=m.done;
        progress.setAttribute('aria-label',name+' 완료 '+m.done+' / '+m.total);
        line.append(label,progress,element('b','',m.done+' / '+m.total),
          element('small','',m.total?m.score+'점'+(weighted?' · '+mass(m.grams):''):'담당 없음'));
        people.append(line);
      }
      if(weighted) people.append(hint('입력한 무게만 합산 · 미배정 '+mass(load(items,null).grams)));
      people.append(hint('담당자가 바뀌거나 해제되면 미준비로 돌아가요.'));
      top.append(people);
      const offers=items.filter(x=>x.offer===me);
      if(offers.length) {
        const inbox=button('받은 인계 요청 '+offers.length+'건 보기',()=>{
          selectFilter('전체');
          const target=rows.get(offers[0].id).line;
          target.scrollIntoView({block:'center'});
          target.querySelector('[data-action=accept]').focus({preventScroll:true});
        },'outline wide');
        top.append(inbox);
      }
    }

    async function copy() {
      const {items,names}=data;
      const text=['공용 준비물',...items.map(x=>[x.title,size(x),owner(names,x.assignee),labels[x.status]].join(' · '))].join('\n');
      try{
        await navigator.clipboard.writeText(text);
        notice('공용 목록과 담당자 이름을 복사했어요. 참여자에게만 보내세요.');
      }catch{
        const box=element('textarea');
        box.readOnly=true;
        box.value=text;
        box.setAttribute('aria-label','공용 준비물 요약');
        fallback.replaceChildren(hint('직접 복사해 참여자에게만 보내세요.'),box);
        box.select();
      }
    }

    function update(next) {
      const before=data;
      data=next;
      if(before && before.revision===next.revision && before.me===next.me && before.host===next.host) return lock();
      const {items,names,host,revision,expires}=data;
      const rosterChanged=!before || before.me!==data.me || before.host!==host || before.names.length!==names.length ||
        names.some((name,i)=>name!==before.names[i]);
      if(rosterChanged) {
        rows.clear();
        if(!before || before.host!==host || before.me!==data.me) {
          closeEditor();
          saved.replaceChildren();
        }
      }
      if(!before && window.matchMedia('(min-width: 900px)').matches) people.open=true;
      if(rosterChanged || before.items.length!==items.length || items.some((x,i)=>!sameItem(x,before.items[i]))) {
        overview();
        tools.replaceChildren();
        if(host){
          if(items.length<50) tools.append(action('prepAdd','준비물 추가',()=>edit(),'primary'));
          else top.append(hint('공용 준비물은 최대 50개까지 담을 수 있어요.'));
          if(items.some(x=>x.assignee===null)) tools.append(action('prepAuto','자동 배분',distribute));
        }
        if(items.length) tools.append(action('prepCopy','요약 복사',copy,'soft'));
        for(const [id,name] of [['#prepAdd','add'],['#prepCopy','copy']]){
          tools.querySelector(id)?.insertAdjacentHTML('afterbegin',icon(name));
        }
        expiry.textContent=new Date(expires).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'numeric',minute:'2-digit'})+' (한국 시간) 만료 · 저장하지 않은 공용 목록은 복구할 수 없어요.';
        fallback.replaceChildren();
        drawList();
      }
      if(host) archive(saved,items,revision);
      if(draft && draft.revision!==revision) {
        if(!rosterChanged && draft.revision===before.revision && draft.item &&
          sameItem(draft.item,items.find(x=>x.id===draft.item.id))) draft.revision=revision;
        else {
          editor.querySelector('.prep-result')?.replaceChildren();
          for(const control of editor.querySelectorAll('#prepPreview,#prepParts,#prepRecipient')) control.disabled=true;
        }
      }
      lock();
    }
    return {update};
  }
  return {create};
})();
