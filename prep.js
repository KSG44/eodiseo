'use strict';

const Prep=(()=>{
  const maxItems=50;
  function check(ok,message='준비물 정보를 확인해 주세요.',status=400) {
    if(!ok) throw Object.assign(new Error(message),{status});
  }
  function text(value,max) {
    check(typeof value==='string' && !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value));
    const s=value.trim();
    check(s && [...s].length<=max,'물품명은 1~60자, 단위는 1~12자로 입력하세요.');
    return s;
  }
  function clean(item) {
    check(item && typeof item==='object' && !Array.isArray(item));
    const {quantity,burden=1,grams=null}=item;
    const title=text(item.title,60),unit=text(item.unit,12);
    check(Number.isFinite(quantity) && quantity>0 && quantity<=999,'수량은 0보다 크고 999 이하여야 해요.');
    check([1,2,3].includes(burden),'부담은 1~3점 중 하나로 선택하세요.');
    check(grams===null || (Number.isInteger(grams) && grams>=0 && grams<=999999),'무게는 0~999999g 사이의 정수로 입력하세요.');
    return {title,quantity,unit,burden,grams};
  }
  function duplicates(items) {
    const first=new Map(),result=new Set();
    for(const item of items) {
      const name=item.title.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
      if(first.has(name)) result.add(first.get(name)).add(item.id);
      else first.set(name,item.id);
    }
    return result;
  }
  function split(item,parts) {
    const base=clean(item);
    check(Number.isInteger(parts) && parts>=2 && parts<=8 && Number.isInteger(base.quantity) && base.quantity>=parts,
      '정수 수량을 2~8개 항목으로 나눌 수 있어요. 각 항목에 1개 이상 남겨 주세요.');
    let used=0;
    return Array.from({length:parts},(_,i)=>{
      const suffix=' ('+(i+1)+'/'+parts+')';
      const title=[...base.title].slice(0,60-suffix.length).join('').trimEnd()+suffix;
      const quantity=Math.floor(base.quantity/parts)+(i<base.quantity%parts?1:0);
      const weight=n=>Math.round(n*base.grams/base.quantity);
      const grams=base.grams===null?null:weight(used+quantity)-weight(used);
      used+=quantity;
      return {...base,title,quantity,grams,assignee:null,status:'todo'};
    });
  }

  function distribute(items,ids,people,limits) {
    check(Array.isArray(people) && people.length && people.length<=8 && new Set(people).size===people.length,
      '배분할 사람을 선택하세요.');
    check(Array.isArray(ids) && ids.length && ids.length<=maxItems,'미배정 물품을 선택하세요.');
    if(limits!==undefined) check(Array.isArray(limits) && limits.length<=8 &&
      limits.every(n=>n===null || (Number.isInteger(n) && n>=0 && n<=999999)),
      '운반 한도는 0~999999g 사이의 정수로 입력하세요.');
    const next=items.map(item=>({...item}));
    const pending=next.filter(item=>item.assignee===null && ids.includes(item.id));
    check(pending.length===ids.length,'미배정 물품만 배분할 수 있어요.');
    const loads=people.map(person=>{
      check(Number.isInteger(person) && person>=0 && person<8 && (!limits || person<limits.length));
      return {person,count:0,score:0,grams:0,cap:limits?.[person]??Infinity};
    });
    let totalScore=0,totalGrams=0;
    function add(load,item) {
      load.count++;
      load.score+=item.burden;
      load.grams+=item.grams??0;
    }
    for(const item of items) {
      const load=loads.find(x=>x.person===item.assignee);
      if(load) add(load,item);
      if(load || ids.includes(item.id)) {
        totalScore+=item.burden;
        totalGrams+=item.grams??0;
      }
    }
    const weight=item=>limits ? item.grams??0 : 0;
    const effort=load=>limits && totalGrams ? load.score*totalGrams+load.grams*totalScore : load.score;
    pending.sort((a,b)=>weight(b)-weight(a) || b.burden-a.burden);
    for(const item of pending) {
      loads.sort((a,b)=>effort(a)-effort(b) || a.count-b.count || a.person-b.person);
      const chosen=loads.find(load=>load.grams+weight(item)<=load.cap);
      if(!chosen) continue;
      item.assignee=chosen.person;
      add(chosen,item);
    }
    return next;
  }

  function membersChanged(room,user) {
    const prep=room.prep;
    if(!prep) return;
    prep.rosterAt=room.revision;
    for(const item of prep.items) {
      if(item.assignee===user) {
        item.assignee=null;
        item.status='todo';
      }
      if(prep.offers && (item.assignee===null || prep.offers[item.id]===user)) delete prep.offers[item.id];
    }
  }
  function view(room,user) {
    const members=[...room.people.keys()];
    const items=(room.prep?.items||[]).map(item=>{
      const assignee=members.indexOf(item.assignee);
      if(assignee<0) return {...item,assignee:null,status:'todo'};
      const offer=members.indexOf(room.prep.offers?.[item.id]);
      return offer<0 ? {...item,assignee} : {...item,assignee,offer};
    });
    return {items,me:members.indexOf(user)};
  }

  const memberActions=['claim','release','status','offer','cancel','accept','decline'];
  const singleActions=[...memberActions,'assign','edit','delete'];
  function validateRevision(room,revision,change) {
    const one=singleActions.includes(change.type) && Number.isSafeInteger(change.id);
    const stamp=one ? room.prep?.changedAt?.[change.id] : undefined;
    const earliest=Math.max(stamp??room.revision,room.prep?.rosterAt??1);
    check(Number.isSafeInteger(revision) && revision>=earliest && revision<=room.revision,
      '모임이 변경되어 반영하지 않았어요. 최신 목록을 확인해 주세요.',409);
  }
  function assign(item,assignee) {
    if(item.assignee===assignee) return;
    item.assignee=assignee;
    item.status='todo';
    delete item.offer;
  }
  function edit(item,fields) {
    const values=clean(fields);
    if(Object.keys(values).every(key=>values[key]===item[key])) return;
    if(item.title!==values.title || item.quantity!==values.quantity || item.unit!==values.unit) item.status='todo';
    delete item.offer;
    Object.assign(item,values);
  }
  function transfer(item,c,me,valid) {
    if(c.type==='offer' || c.type==='cancel') {
      check(item.assignee===me,'내가 맡은 물품만 인계할 수 있어요.',403);
      if(c.type==='offer') {
        check(valid(c.to) && c.to!==me,'다른 참여자를 선택하세요.');
        check(item.offer===undefined,'이미 인계를 요청했어요.',409);
        item.offer=c.to;
        return;
      }
      check(item.offer!==undefined,'이미 처리한 요청이에요.',409);
    } else {
      check(item.offer===me,'인계 요청을 받은 사람만 응답할 수 있어요.',403);
      if(c.type==='accept') assign(item,me);
    }
    delete item.offer;
  }
  function save(room,members,items,nextId) {
    const previous=room.prep;
    const existing=new Map(previous?.items.map(item=>[item.id,item]));
    const offers={},changedAt={};
    let changed=items.length!==existing.size;
    const stored=items.map(({offer,...item})=>{
      item.assignee=item.assignee===null?null:members[item.assignee];
      const id=item.id,old=existing.get(id);
      if(offer!==undefined) offers[id]=members[offer];
      const same=old && previous.offers?.[id]===offers[id] && Object.keys(item).every(k=>old[k]===item[k]);
      if(!same) changed=true;
      changedAt[id]=same ? previous.changedAt?.[id]??room.revision : room.revision+1;
      return item;
    });
    if(!changed) return;
    room.prep={nextId,items:stored,offers,changedAt,rosterAt:previous?.rosterAt??room.revision};
    room.revision++;
  }
  function act(room,user,cmd) {
    check(room.phase==='done' && room.people.has(user),'모임 참여자가 확정 뒤에 사용할 수 있어요.',403);
    const c=cmd.change;
    check(c && typeof c.type==='string');
    const host=room.host===user;
    check(host || memberActions.includes(c.type),'방장만 할 수 있어요.',403);
    validateRevision(room,cmd.revision,c);
    const members=[...room.people.keys()];
    const valid=n=>Number.isInteger(n) && n>=0 && n<members.length;
    const {items,me}=view(room,user);
    check(cmd.seat===undefined || cmd.seat===me,'참여자가 바뀌어 반영하지 않았어요.',409);
    let nextId=room.prep?.nextId??1;
    let next=items;
    function find(id){
      const item=items.find(row=>row.id===id);
      check(item,'물품을 찾을 수 없어요.');
      return item;
    }
    if(c.type==='add' || c.type==='import') {
      const batch=c.type==='add'?[c.item]:c.items;
      check(Array.isArray(batch) && batch.length && batch.length+items.length<=maxItems,'공용 준비물은 최대 50개까지 추가할 수 있어요.');
      for(const item of batch) items.push({...clean(item),id:nextId++,assignee:null,status:'todo'});
    } else if(c.type==='batch') {
      check(Array.isArray(c.edits) && c.edits.length && c.edits.length<=items.length);
      const edited=new Set();
      for(const row of c.edits) {
        const item=find(row?.id);
        check(!edited.has(item.id),'같은 준비물을 두 번 수정할 수 없어요.');
        edited.add(item.id);
        edit(item,row.item);
      }
    } else if(c.type==='distribute') {
      check(Array.isArray(c.people) && c.people.every(valid));
      check(c.limits===undefined || (Array.isArray(c.limits) && c.limits.length===members.length));
      next=distribute(items,c.ids,c.people,c.limits);
    } else {
      const item=find(c.id);
      switch(c.type) {
        case 'split': {
          const pieces=split(item,c.parts);
          check(items.length+pieces.length-1<=maxItems,'나눈 뒤 공용 준비물은 최대 50개까지 담을 수 있어요.');
          items.splice(items.indexOf(item),1,...pieces.map(piece=>({...piece,id:nextId++})));
          break;
        }
        case 'edit':
          edit(item,c.item);
          break;
        case 'delete':
          next=items.filter(row=>row!==item);
          break;
        case 'assign':
          check(c.assignee===null || valid(c.assignee),'현재 참여자만 담당할 수 있어요.');
          assign(item,c.assignee);
          break;
        case 'claim':
          check(item.assignee===null,'이미 담당자가 있어요.',409);
          assign(item,me);
          break;
        case 'release':
        case 'status':
          check(host || item.assignee===me,'본인 담당 물품만 바꿀 수 있어요.',403);
          check(item.assignee!==null,'먼저 담당자를 정해 주세요.');
          if(c.type==='release') assign(item,null);
          else {
            check(['todo','in_progress','ready'].includes(c.status));
            if(item.status!==c.status) delete item.offer;
            item.status=c.status;
          }
          break;
        case 'offer':
        case 'cancel':
        case 'accept':
        case 'decline':
          transfer(item,c,me,valid);
          break;
        default: check(false);
      }
    }
    save(room,members,next,nextId);
  }
  return {clean,duplicates,distribute,split,act,view,membersChanged};
})();
if(typeof module!=='undefined') module.exports=Prep;
