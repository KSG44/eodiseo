'use strict';

const Settlement=(()=>{
  const won=n=>n.toLocaleString('ko-KR')+'원';
  function split(count,items) {
    const paid=Array(count).fill(0), owed=Array(count).fill(0);
    for(const {amount,payer,people} of items) {
      paid[payer]+=amount;
      const share=Math.floor(amount/people.length), extra=amount%people.length;
      people.forEach((id,i)=>{owed[id]+=share+(i<extra?1:0);});
    }
    const net=paid.map((n,i)=>n-owed[i]);
    const transfers=[];
    for(let from=0;from<count;from++) {
      if(net[from]>=0) continue;
      for(let to=0;to<count && net[from]<0;to++) {
        if(net[to]<=0) continue;
        const amount=Math.min(-net[from],net[to]);
        net[from]+=amount;
        net[to]-=amount;
        transfers.push({from,to,amount});
      }
    }
    return {total:paid.reduce((a,b)=>a+b,0),paid,owed,transfers};
  }

  function create(names) {
    return {names:[...names],items:[]};
  }

  function forMembers(ledger,members) {
    ledger??={...create([]),members:[]};
    ledger.active=new Set();
    for(const {name} of members) {
      const index=ledger.members.indexOf(name);
      ledger.active.add(index<0?ledger.members.length:index);
      if(index>=0) continue;
      ledger.members.push(name);
      let alias=name;
      for(let n=2;ledger.names.includes(alias);n++) alias=name.slice(0,9)+' '+n;
      ledger.names.push(alias);
    }
    return ledger;
  }

  function render(model,purchase,embedded=false) {
    const ledger=model.ledger??=create(Array.from({length:model.count},(_,i)=>letter(i)));
    const {names,items,active}=ledger;
    const present=i=>!active || active.has(i);
    const optionName=(name,i)=>present(i)?name:name+' · 나감';
    const {button,input,field,pair,hint}=UI;
    const box=element(embedded?'section':'details','settlement');
    const heading=element(embedded?'h3':'summary','','모임 비용 정산');
    const roster=element('details','bill-roster');
    const fields=element('div','bill-names');
    const message=element('p','hint');
    message.setAttribute('role','status');
    const list=element('div','bills');
    const outcome=element('div','bill-result');
    const form=element('form','bill-form');
    const label=input('billLabel','text','',60);
    label.placeholder='식사, 카페 등';
    const amount=input('billAmount','text','',14);
    amount.inputMode='numeric';
    amount.placeholder='예) 36,000';
    const payer=element('select');
    payer.id='billPayer';
    const group=element('fieldset','bill-group');
    group.append(element('legend','','비용을 나눌 사람'));
    const checks=names.map((name,i)=>{
      const check=input('split'+i,'checkbox');
      const wrap=element('label','check-label');
      wrap.append(check,element('span','',optionName(name,i)));
      group.append(wrap);
      payer.add(new Option(optionName(name,i),String(i)));
      return check;
    });
    const editNames=names.map((name,i)=>{
      const el=input('billName'+i,'text',name,12);
      el.setAttribute('aria-label',i+1+'번째 정산 이름');
      fields.append(el);
      return el;
    });
    const applyNames=button('이름 적용',()=>{
      const next=editNames.map(el=>el.value.trim());
      if(next.some(n=>!n) || new Set(next).size!==next.length) {
        nameError.textContent='이름을 비우거나 중복해서 쓸 수 없어요.';
        return;
      }
      next.forEach((n,i)=>{
        names[i]=n;
        payer.options[i].text=optionName(n,i);
        checks[i].nextElementSibling.textContent=optionName(n,i);
        editNames[i].value=n;
      });
      nameError.textContent='';
      roster.open=false;
      draw();
    },'text-action');
    const nameError=hint('');
    nameError.setAttribute('role','status');
    roster.append(element('summary','','정산에 쓸 이름 바꾸기'),fields,applyNames,nameError);
    let editing=null,source;
    const save=element('button','primary wide','내역 추가');
    save.id='billSave';
    const cancel=button('수정 취소',()=>reset(),'text-action');
    function reset() {
      editing=null;
      source=undefined;
      save.textContent='내역 추가';
      cancel.hidden=true;
      label.value=amount.value='';
      checks.forEach((el,i)=>{el.checked=present(i);});
      if(!present(payer.selectedIndex)) payer.selectedIndex=names.findIndex((_,i)=>present(i));
      message.textContent='';
    }
    function edit(item) {
      editing=item;
      source=item.prepId;
      label.value=item.label;
      amount.value=String(item.amount);
      payer.value=String(item.payer);
      checks.forEach((check,i)=>{check.checked=item.people.includes(i);});
      cancel.hidden=false;
      save.textContent='수정 저장';
      message.textContent='';
      label.focus();
    }
    form.onsubmit=e=>{
      e.preventDefault();
      const value=amount.value.trim();
      const people=checks.flatMap((check,i)=>check.checked?[i]:[]);
      const sum=Number(value.replaceAll(',',''));
      if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value) || sum<1 || sum>999999999) {
        message.textContent='금액을 1원부터 999,999,999원까지 정수로 입력하세요.';
        amount.focus();
        return;
      }
      if(!people.length) {
        message.textContent='비용을 나눌 사람을 한 명 이상 고르세요.';
        checks[0].focus();
        return;
      }
      const item={label:label.value.trim()||'공동 지출',amount:sum,payer:Number(payer.value),people};
      if(source!==undefined) item.prepId=source;
      if(editing) items[items.indexOf(editing)]=item;
      else items.push(item);
      reset();
      draw();
      outcome.scrollIntoView({block:'nearest'});
    };
    function draw() {
      list.replaceChildren();
      outcome.replaceChildren();
      const {total,paid,owed,transfers}=split(names.length,items);
      heading.textContent='모임 비용 정산'+(items.length?' · '+won(total):'');
      if(!items.length) return;
      for(const item of items){
        const line=element('div','bill-row');
        const info=element('div');
        info.append(element('strong','',item.label+' · '+won(item.amount)),
          element('small','',names[item.payer]+' 결제 · '+item.people.map(i=>names[i]).join(', ')));
        const remove=button('삭제',()=>{
          items.splice(items.indexOf(item),1);
          if(editing===item) reset();
          draw();
        },'text-action');
        line.append(info,button('수정',()=>edit(item),'text-action'),remove);
        list.append(line);
      }
      const title='총 '+won(total)+' · '+items.length+'건';
      const lines=transfers.map(t=>names[t.from]+' → '+names[t.to]+'  '+won(t.amount));
      if(!lines.length) lines.push('주고받을 금액이 없어요.');
      outcome.append(element('strong','',title),...lines.map(text=>element('p','',text)));
      const breakdown=element('details');
      breakdown.append(element('summary','','개인별 결제와 부담액'));
      const shares=names.map((n,i)=>n+' · 결제 '+won(paid[i])+' · 부담 '+won(owed[i]));
      breakdown.append(...shares.map(text=>element('p','',text)));
      const copy=button('정산 결과 복사',async()=>{
        const text=[model.title+' 정산',title,'',...lines,'',...shares].join('\n');
        try {
          await navigator.clipboard.writeText(text);
          copy.textContent='복사했어요';
        } catch {
          const el=element('textarea');
          el.value=text;
          el.readOnly=true;
          el.setAttribute('aria-label','정산 결과');
          copy.replaceWith(el);
          el.focus();el.select();
        }
      },'outline wide');
      copy.id='billCopy';
      outcome.append(breakdown,copy);
    }
    form.append(field('지출 항목',label),pair(field('금액(원)',amount),field('결제한 사람',payer)),group,message,save,cancel);
    reset();
    draw();
    box.append(heading,hint('이 탭에서만 계산해요. 새로고침하기 전에 결과를 복사해 두세요.'),roster,form,list,outcome,
      hint('나누고 남은 1원씩은 선택한 사람 순서대로 부담해요. 결제한 사람도 나눌 대상에서 뺄 수 있어요.'));
    if(purchase) {
      const previous=items.find(row=>row.prepId===purchase.id);
      if(previous){
        edit(previous);
        message.textContent='이미 추가한 준비물이에요. 저장된 내역을 수정할 수 있어요.';
      }else{
        source=purchase.id;
        label.value=purchase.title;
        payer.value=String(ledger.members.indexOf(purchase.payer));
        save.textContent='내역 추가';
      }
    }
    if(embedded) for(const control of box.querySelectorAll('[id]')) control.id='prep-'+control.id;
    return box;
  }
  return {create,forMembers,split,render};
})();
if(typeof module!=='undefined') module.exports=Settlement;
