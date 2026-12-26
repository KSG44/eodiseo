'use strict';

const Settlement=(()=>{
  const won=n=>n.toLocaleString('ko-KR')+'원';
  const categories=['식비','카페','교통','입장·체험','숙박','준비물','기타'];
  function split(count,items,sent=[]) {
    const paid=Array(count).fill(0), owed=Array(count).fill(0);
    for(const {amount,payer,people} of items) {
      paid[payer]+=amount;
      const share=Math.floor(amount/people.length), extra=amount%people.length;
      people.forEach((id,i)=>{owed[id]+=share+(i<extra?1:0);});
    }
    const net=paid.map((n,i)=>n-owed[i]);
    for(const {from,to,amount} of sent){
      net[from]+=amount;
      net[to]-=amount;
    }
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
    return {names:[...names],items:[],sent:[],budgets:names.map(()=>null)};
  }

  function forMembers(ledger,members,ids) {
    ledger??={...create([]),members:[]};
    ledger.active=new Set();
    for(const [seat,{name}] of members.entries()) {
      const key=ids?.[seat]??name;
      const index=ledger.members.indexOf(key);
      ledger.active.add(index<0?ledger.members.length:index);
      if(index>=0) continue;
      ledger.members.push(key);
      let alias=name;
      for(let n=2;ledger.names.includes(alias);n++) alias=name.slice(0,9)+' '+n;
      ledger.names.push(alias);
      ledger.budgets.push(null);
    }
    return ledger;
  }

  function totals(ledger){
    const {names,items,sent,budgets}=ledger;
    const result=split(names.length,items,sent);
    const sums=new Map();
    for(const item of items){
      const key=item.category||'기타';
      sums.set(key,(sums.get(key)||0)+item.amount);
    }
    return {...result,sums,remaining:result.transfers.reduce((v,t)=>v+t.amount,0),
      balances:budgets.map((n,i)=>n==null?null:n-result.owed[i])};
  }

  // The local snapshot only contains editable financial fields, never room or preparation identifiers.
  function snapshot(data){
    const text=(s,n)=>typeof s==='string' && !!s.trim() && s.length<=n && !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(s);
    const amount=n=>Number.isInteger(n) && n>=1 && n<=999999999;
    const {names,items,sent,budgets}=data||{};
    if(!Array.isArray(names) || !names.length || names.length>100 || !names.every(n=>text(n,12)) ||
        new Set(names).size!==names.length || !Array.isArray(budgets) || budgets.length!==names.length ||
        !budgets.every(n=>n===null || amount(n)) || !Array.isArray(items) || items.length>500 ||
        !Array.isArray(sent) || sent.length>500) return null;
    const person=i=>Number.isInteger(i) && i>=0 && i<names.length;
    const clean=create(names);
    clean.budgets=budgets.slice();
    for(const item of items){
      if(!item || !text(item.label,60) || !amount(item.amount) || !categories.includes(item.category) ||
        !person(item.payer) || !Array.isArray(item.people) || !item.people.length ||
        !item.people.every(person) || new Set(item.people).size!==item.people.length) return null;
      const {label,category,amount:cost,payer,people}=item;
      clean.items.push({label,category,amount:cost,payer,people:people.slice()});
    }
    for(const transfer of sent){
      const {from,to,amount:sum}=transfer||{};
      if(!person(from) || !person(to) || from===to || !Number.isInteger(sum) || sum<1 || sum>5e11) return null;
      clean.sent.push({from,to,amount:sum});
    }
    return clean;
  }

  function render(model,purchase,embedded=false) {
    const ledger=model.ledger??=create(Array.from({length:model.count},(_,i)=>letter(i)));
    const {names,items,active,budgets,sent}=ledger;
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
    const category=element('select');
    category.id='billCategory';
    for(const name of categories) category.add(new Option(name,name));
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
      names.forEach((name,i)=>budgetLabels[i].firstChild.textContent=name+' (원)');
      nameError.textContent='';
      roster.open=false;
      draw();
    },'text-action');
    const nameError=hint('');
    nameError.setAttribute('role','status');
    roster.append(element('summary','','정산에 쓸 이름 바꾸기'),fields,applyNames,nameError);
    const budget=element('details','bill-budget');
    const budgetGrid=element('div','bill-names');
    const budgetIssue=hint('');
    budgetIssue.setAttribute('role','status');
    const budgetLabels=names.map((name,i)=>{
      const control=input('billBudget'+i,'text',budgets[i]??'',12);
      control.inputMode='numeric';
      control.placeholder='미설정';
      control.oninput=()=>{
        const raw=control.value.trim();
        const valid=!raw || /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(raw) && +raw.replaceAll(',','')>=1 && +raw.replaceAll(',','')<=999999999;
        control.setAttribute('aria-invalid',String(!valid));
        if(valid) budgets[i]=raw?+raw.replaceAll(',',''):null;
        budgetIssue.textContent=budgetGrid.querySelector('[aria-invalid=true]')?'1~999,999,999원으로 입력해 주세요. 잘못된 값은 반영되지 않아요.':'';
        draw();
      };
      return field(name+' (원)',control);
    });
    budgetGrid.append(...budgetLabels);
    budget.append(element('summary','','개인별 예상 예산'),hint('비워 두면 예산을 비교하지 않아요. 공유용 정산표에는 예산이 들어가지 않아요.'),budgetGrid,budgetIssue);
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
      category.value='기타';
      checks.forEach((el,i)=>{el.checked=present(i);});
      if(!present(payer.selectedIndex)) payer.selectedIndex=names.findIndex((_,i)=>present(i));
      message.textContent='';
    }
    function edit(item) {
      editing=item;
      source=item.prepId;
      label.value=item.label;
      category.value=item.category||'기타';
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
      const item={label:label.value.trim()||'공동 지출',category:category.value,amount:sum,payer:Number(payer.value),people};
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
      const {total,paid,owed,transfers,remaining,sums,balances}=totals(ledger);
      const planned=budgets.reduce((n,b)=>n+(b??0),0);
      budget.firstChild.textContent='개인별 예상 예산'+(planned?' · '+won(planned):'');
      heading.textContent='모임 비용 정산'+(items.length?' · '+won(total):'');
      if(!items.length && !sent.length) return;
      for(const item of items){
        const line=element('div','bill-row');
        const info=element('div');
        info.append(element('strong','',item.label+' · '+won(item.amount)),
          element('small','',(item.category||'기타')+' · '+names[item.payer]+' 결제 · '+item.people.map(i=>names[i]).join(', ')));
        const remove=button('삭제',()=>{
          items.splice(items.indexOf(item),1);
          if(editing===item) reset();
          draw();
        },'text-action');
        line.append(info,button('수정',()=>edit(item),'text-action'),remove);
        list.append(line);
      }
      const title='총 '+won(total)+' · '+items.length+'건';
      const describe=t=>optionName(names[t.from],t.from)+' → '+optionName(names[t.to],t.to)+'  '+won(t.amount);
      const lines=transfers.map(describe);
      const complete=sent.map(describe);
      const byCategory=[...sums].map(([name,n])=>name+' '+won(n));
      const due=remaining?'남은 송금 '+won(remaining):'정산 완료';
      outcome.append(element('small','',title),element('strong','',due));
      const stats=element('div','balance-list');
      balances.forEach((v,i)=>{
        if(v!=null) stats.append(element('span',v<0?'over':'',names[i]+' · '+won(Math.abs(v))+(v<0?' 초과':' 남음')));
      });
      if(stats.childElementCount) outcome.append(stats);
      function payment(t,done){
        const line=element('div','payment'+(done?' paid':''));
        const action=button(done?'완료 취소':'송금 완료',()=>{
          if(done) sent.splice(sent.indexOf(t),1);
          else sent.push(t);
          draw();
          outcome.querySelector('.payment button')?.focus({preventScroll:true});
        },'outline');
        action.setAttribute('aria-label',describe(t)+' '+action.textContent);
        line.append(element('span','',(done?'완료 · ':'')+describe(t)),action);
        outcome.append(line);
      }
      transfers.forEach(t=>payment(t,false));
      sent.forEach(t=>payment(t,true));
      if(!lines.length && !complete.length) outcome.append(hint('주고받을 금액이 없어요.'));
      if(lines.length || complete.length) outcome.append(hint('실제 송금 후 표시하세요. 지출을 수정해도 송금 기록은 남아요.'));
      const breakdown=element('details');
      breakdown.append(element('summary','','분류별 지출과 개인별 부담액'),element('p','',byCategory.join(' · ')));
      const shares=names.map((n,i)=>n+' · 결제 '+won(paid[i])+' · 부담 '+won(owed[i]));
      breakdown.append(...shares.map(text=>element('p','',text)));
      const summary=()=>[title,due,...lines,...complete.map(s=>'완료 · '+s),'',...byCategory,'',...shares];
      const copy=button('정산 결과 복사',async()=>{
        const text=[model.title+' 정산',...summary()].join('\n');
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
      const exports=Receipt.exportButton(model,summary);
      exports.prepend(copy);
      outcome.append(breakdown,exports);
    }
    form.append(field('지출 항목',label),pair(field('금액(원)',amount),field('결제한 사람',payer)),field('지출 분류',category),group,message,save,cancel);
    reset();
    draw();
    const scope=model.final && model.own===null
      ? '참여 전 개인용 정산이에요. 모임에 참여하기 전에 정산 저장을 눌러 따로 보관하세요.'
      : '내 탭에서 계산해요. 정산 저장을 눌러야 이 기기의 보관함에 남아요.';
    box.append(heading,hint(scope),roster,budget,form,list,outcome,
      Receipt.saveButton(model,()=>!!budgetGrid.querySelector('[aria-invalid=true]') || !!editing || !!amount.value),
      hint('나누고 남은 1원씩은 선택한 사람 순서대로 부담해요. 결제한 사람도 나눌 대상에서 뺄 수 있어요.'));
    box.refreshLedger=()=>{
      if(editing && !items.includes(editing)) reset();
      const labels=budgetGrid.querySelectorAll('input');
      names.forEach((n,i)=>{
        payer.options[i].text=optionName(n,i);
        checks[i].nextElementSibling.textContent=optionName(n,i);
        budgetLabels[i].firstChild.textContent=n+' (원)';
        if(!roster.open) editNames[i].value=n;
        if(!labels[i].matches('[aria-invalid=true]')) labels[i].value=budgets[i]??'';
      });
      if(ledger.saveId) box.querySelector('.bill-storage button').textContent='정산 다시 저장';
      draw();
    };
    if(purchase) {
      const previous=items.find(row=>row.prepId===purchase.id);
      if(previous){
        edit(previous);
        message.textContent='이미 추가한 준비물이에요. 저장된 내역을 수정할 수 있어요.';
      }else{
        source=purchase.id;
        label.value=purchase.title;
        category.value='준비물';
        payer.value=String(ledger.members.indexOf(purchase.payer));
        save.textContent='내역 추가';
      }
    }
    const prefix=model.saved?'saved-':embedded?'prep-':'';
    if(prefix) for(const control of box.querySelectorAll('[id]')) control.id=prefix+control.id;
    return box;
  }
  return {create,forMembers,split,totals,snapshot,render,won};
})();
if(typeof module!=='undefined') module.exports=Settlement;
