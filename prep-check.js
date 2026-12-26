'use strict';

const PrepCheck=(()=>{
  const {button,hint}=UI;

  function create(root,{send,notice,showAll,move}) {
    const top=element('div','prep-overview'),list=element('div','prep-list');
    const personal=element('div'),footer=element('div','prep-check-actions');
    root.append(top,list,personal,footer);
    PrepLocal.personal(personal,notice);
    personal.querySelector('details').open=true;
    const all=button('공용 목록으로',showAll,'outline wide');
    footer.append(all);
    const leave=button('이동 중으로 알리기',move,'primary wide');
    leave.id='startJourney';
    if(move) footer.append(leave);
    let last;
    function update({items,me,revision,online,busy}) {
      const mine=items.filter(i=>i.assignee===me);
      const count=mine.filter(i=>i.status!=='ready').length;
      if(last!==revision) {
        last=revision;
        top.replaceChildren(element('strong','',!mine.length?'내가 맡은 공용 물품이 없어요':
          count?'챙겨야 할 공용 물품 '+count+'개':'내 공용 준비물을 모두 챙겼어요'),
          hint('공용 물품을 체크하면 모임에도 반영돼요. 개인 준비물은 이 기기에만 남아요.'));
        list.replaceChildren();
        for(const item of mine){
          const line=element('label','check-label prep-check-row');
          const box=element('input');
          box.type='checkbox';
          box.checked=item.status==='ready';
          box.onchange=()=>{
            const status=box.checked?'ready':'todo';
            box.checked=item.status==='ready';
            send({type:'status',id:item.id,status},revision);
          };
          line.append(box,element('span','',item.title+' · '+item.quantity+item.unit));
          list.append(line);
        }
        const offers=items.filter(i=>i.offer===me).length;
        if(offers) list.append(hint('인수 요청 '+offers+'건이 있어요. 공용 목록에서 확인하세요.'));
      }
      for(const control of list.querySelectorAll('input')) control.disabled=!online || busy;
      leave.disabled=!online || busy;
      all.disabled=busy;
    }
    return {update};
  }
  return {create};
})();
