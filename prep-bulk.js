'use strict';

const PrepBulk=(()=>{
  const prep=typeof module==='undefined'?Prep:require('./prep.js');

  function parse(source) {
    if(typeof source!=='string' || source.length>6000) throw Error('붙여넣는 내용은 6,000자 이내로 줄여 주세요.');
    const lines=source.replace(/(\d),(?=\d{3}(?!\d))/gu,'$1').split(/\r?\n|[,，]/u).map(line=>line.trim()
      .replace(/^(?:[-*•·▪✔✅☐☑✓]|\d{1,2}[.)](?!\d))\s*/u,'')
      .replace(/^\[[ xX✓]?\]\s*/u,'').trim()).filter(Boolean);
    if(!lines.length || lines.length>50) throw Error('준비물을 1개 이상 50개 이하로 입력하세요.');
    return lines.map((line,index)=>{
      try {
        const tail=line.match(/^(.*?)(?:\s*[×*:]\s*|\s+[xX]\s*|\s+)(-?\d+(?:\.\d+)?)\s*([가-힣a-zA-Z]*)$/u)
          || line.match(/^(.+[^a-zA-Z]|[^a-zA-Z])[xX](-?\d+(?:\.\d+)?)\s*([가-힣a-zA-Z]*)$/u)
          || line.match(/^(.+?)(\d+(?:\.\d+)?)(개|세트|병|팩|봉지|봉|장|통|판|캔|박스|인분|명분|쌍|롤|권|대)$/u);
        if(tail) return prep.clean({title:tail[1],quantity:Number(tail[2]),unit:tail[3]||'개'});
        const head=line.match(/^(\d+(?:\.\d+)?)\s*(개|세트|병|팩|봉지|장|통|캔|박스|인분)\s+(.+)$/u);
        if(head) return prep.clean({title:head[3],quantity:Number(head[1]),unit:head[2]});
        return prep.clean({title:line,quantity:1,unit:'개'});
      }catch(error){throw Error((index+1)+'번째 준비물 · '+error.message);}
    });
  }

  function changeFor(original,values) {
    const items=values.map(prep.clean);
    if(!original) return {type:'import',items};
    const edits=[];
    items.forEach((item,i)=>{
      const row=original[i];
      if(Object.keys(item).some(key=>item[key]!==row[key])) edits.push({id:row.id,item});
    });
    if(!edits.length) throw Error('바뀐 항목이 없어요.');
    return {type:'batch',edits};
  }

  function mount(root,send,notice) {
    const {button,input,pair,field,hint}=UI;
    const box=element('details','packing-local');
    const paste=element('textarea');
    paste.id='prepPaste';
    paste.maxLength=6000;
    paste.placeholder='돗자리 2개\n생수 6병\n물티슈';
    const parseButton=button('목록 미리보기',()=>{
      try{
        const rows=parse(paste.value);
        if(rows.length+items.length>50) return notice('현재 목록에는 '+(50-items.length)+'개까지 더 추가할 수 있어요.');
        start(rows,false);
      }catch(error){notice(error.message);}
    },'outline wide');
    parseButton.id='prepParse';
    const edit=button('공용 목록 일괄 수정',()=>start(items,true),'outline wide');
    edit.id='prepEditAll';
    const menu=element('div','prep-batch');
    menu.append(hint('한 줄에 하나씩 붙여넣고 확인하세요. 연락처나 대화 내용은 빼 주세요.'),
      field('준비물 붙여넣기',paste),parseButton,edit);
    const form=element('form','prep-batch');
    const rows=element('div','prep-batch');
    const warning=element('div','prep-stale');
    const save=element('button','primary');
    save.id='prepBulkSave';
    save.dataset.prepWrite='';
    const cancel=button('돌아가기',close,'outline');
    const help=hint('');
    form.hidden=true;
    form.append(help,rows,warning,pair(cancel,save));
    box.append(element('summary','','여러 개 추가·수정'),menu,form);
    root.append(box);
    let items, revision, draft;
    function close(){
      draft=null;
      rows.replaceChildren();
      form.hidden=true;
      menu.hidden=false;
      edit.hidden=!items.length;
    }
    function start(list,editing){
      warning.replaceChildren();
      menu.hidden=true;
      form.hidden=false;
      save.hidden=false;
      save.textContent=editing?'수정 저장':list.length+'개 추가';
      help.textContent=editing?'수정한 항목만 저장해요. 이름·수량·단위를 바꾸면 미준비로 돌아가요.':'확인 후 추가하면 참여자 모두에게 보여요. 담당자는 나중에 정해요.';
      rows.replaceChildren();
      draft={revision,original:editing?list:null,read:list.map((item,i)=>{
        const row=element('fieldset','prep-batch-row');
        const title=input('bulkTitle'+i,'text',item.title,60);
        const quantity=input('bulkQty'+i,'number',item.quantity);
        const unit=input('bulkUnit'+i,'text',item.unit,12);
        const grams=input('bulkGrams'+i,'number',item.grams??'');
        const burden=element('select');
        burden.id='bulkBurden'+i;
        for(let score=1;score<=3;score++) burden.add(new Option(score+'점',score));
        burden.value=item.burden;
        Object.assign(quantity,{min:'0',max:'999',step:'any'});
        Object.assign(grams,{min:'0',max:'999999',placeholder:'선택'});
        title.required=quantity.required=unit.required=true;
        row.append(element('legend','',(i+1)+' / '+list.length),field('물품명',title),
          pair(field('수량',quantity),field('단위',unit)),pair(field('준비 부담',burden),field('전체 무게(g)',grams)));
        rows.append(row);
        return ()=>({title:title.value,quantity:quantity.valueAsNumber,unit:unit.value,
          grams:grams.value===''?null:grams.valueAsNumber,burden:Number(burden.value)});
      })};
      rows.querySelector('input').focus();
    }
    form.onsubmit=async e=>{
      e.preventDefault();
      if(!draft || draft.revision!==revision || save.disabled || save.hidden) return;
      let change;
      try{change=changeFor(draft.original,draft.read.map(read=>read()));}
      catch(error){notice(error.message);return;}
      const current=draft;
      if(await send(change,current.revision) && draft===current){
        if(!current.original) paste.value='';
        close();
        notice(change.edits?change.edits.length+'개를 수정했어요.':change.items.length+'개를 추가했어요.');
      }
    };
    return (next,rev)=>{
      items=next;
      revision=rev;
      edit.hidden=!items.length;
      if(!draft || draft.revision===rev) return;
      const previous=draft.original;
      if(!previous || previous.length===items.length && previous.every((row,i)=>
          row.id===items[i].id && ['title','quantity','unit','grams','burden','assignee','status','offer'].every(key=>row[key]===items[i][key]))){
        draft.revision=rev;
        return;
      }
      save.hidden=true;
      warning.replaceChildren(hint('공용 목록이 변경됐어요. 현재 수정안은 저장되지 않았어요.'),
        button('수정안 버리고 최신 목록 열기',()=>items.length?start(items,true):close(),'outline'));
    };
  }

  return {parse,changeFor,mount};
})();
if(typeof module!=='undefined') module.exports=PrepBulk;
