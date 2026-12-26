'use strict';

const Receipt=(()=>{
  const key='eodiseo.bills.v1';
  const {button,hint}=UI;
  function entries(){
    const saved=JSON.parse(localStorage.getItem(key)||'[]');
    if(!Array.isArray(saved) || saved.length>20 || new Set(saved.map(x=>x?.id)).size!==saved.length) throw Error();
    return saved.map(item=>{
      const ledger=Settlement.snapshot(item?.ledger);
      if(!ledger || !Number.isSafeInteger(item.id) || !Number.isSafeInteger(item.updated) ||
        typeof item.title!=='string' || item.title.length>32 || item.updated<=0 || item.updated>=8640000000000000) throw Error();
      return {id:item.id,updated:item.updated,title:item.title,ledger};
    });
  }

  function saveButton(model,incomplete){
    const box=element('div','bill-storage');
    const notice=hint('');
    notice.setAttribute('role','status');
    const save=button('정산 저장',()=>{
      if(incomplete()){
        notice.textContent='먼저 입력 중인 내역이나 예산을 확인해 주세요.';
        return;
      }
      const ledger=Settlement.snapshot(model.ledger);
      if(!ledger){
        notice.textContent='이름·금액을 확인하세요. 지출과 송금은 각각 500건까지 저장할 수 있어요.';
        return;
      }
      try{
        const list=entries();
        const old=list.find(item=>item.id===model.ledger.saveId);
        if(!old && model.ledger.saveId!=null){
          notice.textContent='다른 화면에서 삭제한 정산이에요. 별도로 남기려면 새 정산으로 저장하세요.';
          delete model.ledger.saveId;
          delete model.ledger.savedAt;
          save.textContent='새 정산으로 저장';
          return;
        }
        if(old && old.updated!==model.ledger.savedAt){
          notice.textContent='다른 화면에서 수정했어요. 보관함에서 최신 내역을 확인하세요.';
          return;
        }
        if(!old && list.length>=20){
          notice.textContent='최대 20개까지 보관해요. 이전 정산을 먼저 정리하세요.';
          return;
        }
        const updated=Math.max(Date.now(),(old?.updated||0)+1);
        const id=old?.id??Math.max(updated,...list.map(item=>item.id+1));
        const entry={id,updated,title:model.title.slice(0,32),ledger};
        localStorage.setItem(key,JSON.stringify([entry,...list.filter(item=>item.id!==id)]));
        Object.assign(model.ledger,{saveId:id,savedAt:updated});
        notice.textContent='보관함 › 모임에 저장했어요. 수정한 뒤에는 다시 저장하세요.';
        save.textContent='정산 다시 저장';
        model.onSaved?.(entry);
      }catch{notice.textContent='이 기기에 저장하지 못했어요. 결과를 복사해 주세요.';}
    },'outline wide');
    save.id='billStore';
    if(model.ledger.saveId) save.textContent='정산 다시 저장';
    box.append(save,hint('이름·예산·지출·송금 기록을 이 브라우저에 저장해요.'),notice);
    return box;
  }

  function library(panel,refresh,notice){
    let list;
    try{list=entries();}catch{notice('이 기기의 정산 기록을 읽지 못했어요.');return;}
    if(!list.length) return;
    const section=element('section','saved-bills');
    section.append(element('h3','','저장한 정산'));
    const editor=element('div');
    for(const item of list){
      const row=element('div','bill-entry');
      const name=element('strong','',item.title);
      const stats=element('small');
      function describe(entry){
        const {total,remaining}=Settlement.totals(entry.ledger);
        const date=new Date(entry.updated+9*3600000).toISOString().slice(0,10);
        stats.textContent=date+' · 총 '+Settlement.won(total)+' · '+(remaining?'남은 송금 '+Settlement.won(remaining):'정산 완료');
      }
      describe(item);
      const open=button('',()=>{
        const ledger=Object.assign(item.ledger,{saveId:item.id,savedAt:item.updated});
        const close=button('정산 접기',()=>{editor.replaceChildren();open.focus();},'text-action');
        const form=Settlement.render({title:item.title,ledger,saved:true,onSaved:entry=>{
          item.id=entry.id;
          item.updated=entry.updated;
          describe(entry);
        }},null,true);
        editor.replaceChildren(element('h3','',item.title),form,close);
        editor.scrollIntoView({block:'start'});
      },'open-bill');
      open.append(name,stats);
      const remove=button('삭제',()=>{
        if(!confirm('‘'+item.title+'’ 정산 기록을 이 기기에서 지울까요?')) return;
        try{
          const latest=entries();
          if(latest.some(x=>x.id===item.id && x.updated!==item.updated)){
            refresh();
            notice('이 정산이 수정됐어요. 내용을 확인한 뒤 다시 시도하세요.');
            return;
          }
          localStorage.setItem(key,JSON.stringify(latest.filter(x=>x.id!==item.id)));
          refresh();
        }catch{notice('정산을 삭제하지 못했어요.');}
      },'text-action');
      row.append(open,remove);
      section.append(row);
    }
    section.append(editor);
    panel.append(section);
  }

  function image(title,lines){
    if(lines.length>180) throw Error('long');
    const canvas=element('canvas');
    canvas.width=1080;
    canvas.height=270+lines.length*64;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#f4f8ef';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    function text(line,y,size,color,weight=600){
      ctx.fillStyle=color;
      ctx.font=weight+' '+size+'px Pretendard, sans-serif';
      ctx.fillText(line,58,y,964);
    }
    text('어디서볼까   /   정산표',77,32,'#396747');
    text(title,153,52,'#203729',750);
    lines.forEach((line,i)=>{
      const y=184+i*64;
      if(i<2){ctx.fillStyle='#315c42';ctx.fillRect(36,y,1008,64);}
      text(line,y+44,i<2?36:31,i<2?'#ffffff':'#264c35');
    });
    text('완료 표시는 작성자가 직접 기록한 내용이에요.',canvas.height-30,25,'#596369',500);
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error()),'image/png'));
  }

  function exportButton(model,summary){
    const box=element('div','receipt-export');
    const notice=hint('이름과 금액이 포함돼요. 공유 전에 확인하세요.');
    notice.setAttribute('role','status');
    const save=button('정산표 이미지 저장',()=>send(false),'outline wide');
    save.id='billImage';
    const share=button('정산표 공유',()=>send(true),'outline wide');
    async function send(sharing){
      try{
        const blob=await image(model.title,summary());
        const filename='어디서볼까-정산표.png';
        if(sharing){
          const files=[new File([blob],filename,{type:'image/png'})];
          if(navigator.canShare?.({files})){
            await navigator.share({files,title:'모임 정산표'});
            return;
          }
          notice.textContent='파일 공유를 지원하지 않아 이미지로 저장했어요.';
        }
        const link=element('a');
        link.download=filename;
        link.href=URL.createObjectURL(blob);
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      }catch(e){
        if(e.name!=='AbortError') notice.textContent=e.message==='long'?'정산표가 길어요. 정산 결과 복사를 이용해 주세요.':'이미지를 만들거나 공유하지 못했어요. 정산 결과 복사를 이용해 주세요.';
      }
    }
    box.append(save);
    if(navigator.share && navigator.canShare) box.append(share);
    box.append(notice);
    return box;
  }
  return {saveButton,library,exportButton};
})();
