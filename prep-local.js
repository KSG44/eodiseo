'use strict';

const PrepLocal=(()=>{
  const {button,field,input,hint}=UI;
  const privateKey='eodiseo.packing.personal.v1', savedKey='eodiseo.packing.saved.v1';
  const namedKey='eodiseo.packing.templates.v1';
  const templates=[
    ['피크닉',['돗자리','마실 물','쓰레기봉투']],
    ['캠핑',['텐트','랜턴','테이블','구급함']],
    ['스터디',['멀티탭','발표 자료','화이트보드 펜']],
    ['운동',['공','팀 조끼','물통']],
    ['여행',['충전기','보조 배터리','우산']]
  ].map(([title,names])=>({title,items:names.map(title=>({title,quantity:1,unit:'개',burden:1}))}));

  function read(key,notice){
    try {
      const raw=JSON.parse(localStorage.getItem(key)||'[]');
      if(!Array.isArray(raw)) throw Error();
      if(key===privateKey) return raw.map(i=>({title:Prep.clean({title:i.title,quantity:1,unit:'개'}).title,done:i.done===true}));
      if(key===namedKey) return raw.map(entry=>({title:cleanName(entry.title),items:entry.items.map(Prep.clean)}));
      return raw.map(list=>list.map(Prep.clean));
    }catch{notice('기기에서 준비 목록을 읽을 수 없어요. 브라우저 저장 설정을 확인하세요.');return null;}
  }
  function write(key,items,notice) {
    try {
      if(items.length) localStorage.setItem(key,JSON.stringify(items));
      else localStorage.removeItem(key);
      return true;
    }catch{notice('저장하지 못했어요. 브라우저 저장 공간과 설정을 확인하세요.');return false;}
  }

  function personal(root,notice,onChange) {
    const box=element('details','packing-local'),summary=element('summary');
    const form=element('form','packing-line'),name=input('privateItem','text','',60);
    name.placeholder='예) 개인 물병';
    name.required=true;
    const list=element('div');
    form.append(field('개인 준비물',name),element('button','outline','추가'));
    box.append(summary,hint('이 브라우저의 모든 모임에서 나만 쓰는 목록이에요. 다른 사람에게 전송하지 않아요.'),form,list);
    root.append(box);
    let items=read(privateKey,notice);
    function save(next) {
      const latest=read(privateKey,notice);
      if(!latest) return false;
      if(JSON.stringify(items)!==JSON.stringify(latest)){
        items=latest;
        draw();
        notice('다른 탭에서 개인 목록을 바꿨어요. 확인 후 다시 시도하세요.');
        return false;
      }
      if(!write(privateKey,next,notice)) return false;
      items=next;
      draw();
      return true;
    }
    function draw(){
      list.replaceChildren();
      onChange?.(items.some(item=>!item.done));
      summary.textContent='개인 준비물 · '+items.filter(i=>i.done).length+'/'+items.length;
      items.forEach((item,index)=>{
        const line=element('div','packing-line');
        const label=element('label','check-label'),check=element('input');
        check.type='checkbox';
        check.checked=item.done;
        check.onchange=()=>{
          if(!save(items.map(i=>i===item?{...i,done:check.checked}:i))) check.checked=item.done;
          else list.querySelectorAll('input')[index].focus({preventScroll:true});
        };
        label.append(check,element(item.done?'s':'span','',item.title));
        const remove=button('삭제',()=>save(items.filter(i=>i!==item)),'text-action');
        remove.setAttribute('aria-label',item.title+' 개인 준비물 삭제');
        line.append(label,remove);
        list.append(line);
      });
    }
    if(!items){box.replaceChildren(hint('개인 목록을 열지 못했어요.'));return;}
    form.onsubmit=e=>{
      e.preventDefault();
      if(items.length>=50) return notice('개인 준비물은 최대 50개예요.');
      try{
        const {title}=Prep.clean({title:name.value,quantity:1,unit:'개'});
        if(save([...items,{title,done:false}])) {name.value='';name.focus();}
      }catch(error){notice(error.message);}
    };
    draw();
  }

  function hasPending() {
    return !!read(privateKey,()=>{})?.some(item=>!item.done);
  }
  function cleanName(name) {
    if(typeof name!=='string' || !name.trim() || name.length>32) throw Error('템플릿 이름은 1~32자로 입력하세요.');
    return Prep.clean({title:name,quantity:1,unit:'개'}).title;
  }

  const archives=new WeakMap();
  function archive(root,items,revision,send,notice){
    if(!archives.has(root) || !root.childElementCount) archives.set(root,createArchive(root,send,notice));
    archives.get(root)(items,revision);
  }

  function createArchive(root,send,notice){
    const box=element('details','packing-local');
    root.append(box);
    box.open=!send;
    box.append(element('summary','',send?'템플릿과 목록 보관':'저장한 공용 목록'),
      hint('목록은 이 브라우저에 10개까지 보관해요. 담당자와 상태는 저장하지 않아요.'));
    const store=element('div','packing-preview');
    const name=input('prepTemplateName','text','',32);
    name.placeholder='예) 한강 피크닉';
    const save=button('공용 목록 저장',()=>{
      const lists=readLists();
      if(!lists) return;
      if(lists.saved.length+lists.named.length>=10) return notice('저장된 목록을 하나 삭제한 뒤 다시 시도하세요.');
      const data=items.map(Prep.clean);
      const named=!!name.value.trim();
      if(named){
        const title=uniqueName(name,lists);
        if(!title || !write(namedKey,[{title,items:data},...lists.named],notice)) return;
      }else if(!write(savedKey,[data,...lists.saved],notice)) return;
      name.value='';
      draw(named?namedKey:savedKey);
      notice('보관함 → 준비에 저장했어요.');
    },'outline wide');
    const nameField=field('템플릿 이름 (선택)',name);
    if(send) box.append(nameField,save);
    box.append(store);
    const bulk=send && PrepBulk.mount(root,send,notice);
    const add=button('미배정으로 추가',null,'soft wide');
    add.dataset.prepWrite='';
    let items,revision;
    function readLists(){
      const saved=read(savedKey,notice),named=read(namedKey,notice);
      return saved && named ? {saved,named} : null;
    }
    function uniqueName(control,lists,except=-1){
      try{
        const title=cleanName(control.value);
        if(lists.named.some((entry,i)=>i!==except && entry.title===title)) throw Error('같은 이름의 템플릿이 있어요.');
        return title;
      }catch(error){notice(error.message);control.focus();}
    }
    function draw(key,index=0){
      const lists=readLists();
      const choices=send?templates.slice():[];
      if(lists){
        lists.saved.forEach((list,i)=>choices.push({title:'저장 '+(i+1)+' · '+list[0]?.title,items:list,index:i,key:savedKey}));
        lists.named.forEach((entry,i)=>choices.push({...entry,index:i,key:namedKey}));
      }
      store.replaceChildren();
      if(!choices.length) return store.append(hint('저장된 목록이 없어요.'));
      const pick=element('select'),preview=element('div','packing-preview');
      pick.id='prepTemplatePick';
      choices.forEach((entry,i)=>pick.add(new Option(entry.title+' ('+entry.items.length+')',i)));
      const selected=choices.findIndex(entry=>entry.key===key && entry.index===index);
      if(selected>=0) pick.selectedIndex=selected;
      store.append(field('목록 선택',pick),preview);
      add.onclick=()=>send({type:'import',items:choices[pick.selectedIndex].items},revision);
      function unchanged(){
        const next=readLists();
        if(!next) return false;
        if(JSON.stringify(lists)===JSON.stringify(next)) return true;
        draw();
        notice('다른 탭에서 목록을 변경했어요. 다시 선택하세요.');
        return false;
      }
      pick.onchange=()=>{
        const choice=choices[pick.selectedIndex];
        preview.replaceChildren(hint(choice.items.map(i=>i.title+' '+i.quantity+i.unit).join(' · ')));
        if(send) preview.append(add);
        if(!choice.key) return;
        const {index,key}=choice;
        const named=key===namedKey;
        const rename=input('prepRename','text',named?choice.title:'',32);
        const change=button('이름 변경',()=>{
          if(!unchanged()) return;
          const title=uniqueName(rename,lists,named?index:-1);
          if(!title) return;
          const names=lists.named.slice();
          if(named) names[index]={title,items:choice.items};
          else names.unshift({title,items:choice.items});
          if(!write(namedKey,names,notice)) return;
          if(!named && !write(savedKey,lists.saved.filter((_,i)=>i!==index),notice)){
            draw();
            return;
          }
          draw(namedKey,named?index:0);
          notice('템플릿 이름을 저장했어요.');
        },'outline');
        preview.append(field('보관할 이름',rename),UI.pair(change,button('저장 목록 삭제',()=>{
          if(!confirm('이 기기에서 선택한 목록을 삭제할까요?') || !unchanged()) return;
          const entries=named?lists.named:lists.saved;
          if(write(key,entries.filter((_,i)=>i!==index),notice)) draw();
        },'text-action')));
      };
      pick.onchange();
    }
    draw();
    return (next,rev)=>{
      items=next;
      revision=rev;
      save.hidden=nameField.hidden=!items.length;
      if(bulk) bulk(items,revision);
    };
  }

  function library(root,notice) {
    const saved=element('div');
    personal(root,notice);
    root.append(saved);
    archive(saved,[],0,null,notice);
  }
  return {personal,archive,library,hasPending};
})();
