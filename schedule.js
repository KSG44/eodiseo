'use strict';

const Schedule=(()=>{
  function suggest(people,legs,chosen=null) {
    const missing=[], blocked=[], late=[], arrivals=[];
    let earliest=0, latest=1439, fixed=false;
    people.forEach(({ready,until},i)=>{
      const duration=legs[i]?.minutes;
      const arrival=ready!=null && duration!=null ? ready+duration : null;
      arrivals.push(arrival);
      if(ready!=null) fixed=true;
      if(until!=null) latest=Math.min(latest,until);
      if(duration==null) {
        missing.push(i);
        if(ready!=null) blocked.push(i);
      }
      earliest=Math.max(earliest,arrival ?? ready ?? duration ?? 0);
    });
    const rounded=Math.ceil(earliest/5)*5;
    const suggested=blocked.length || earliest>latest ? null :
      fixed ? (rounded<=latest ? rounded : earliest) : Math.min(latest,Math.max(earliest,720));
    const at=chosen ?? suggested;
    if(at!=null) people.forEach(({ready,until},i)=>{
      if((until!=null && at>until) || at<(arrivals[i] ?? ready ?? legs[i]?.minutes ?? 0)) late.push(i);
    });
    const valid=suggested!=null && Number.isInteger(at) && at>=earliest && at<=latest;
    return {at,suggested,earliest,latest,valid,arrivals,late,missing,blocked,fixed,assumed:!fixed && chosen==null};
  }

  function window(answer,returns,wantedMinutes=returns?.wantedMinutes) {
    const known=returns?.entries.filter(e=>e.leave!=null).length??0;
    const total=answer.arrivals.length;
    const basis={known,total,assumed:answer.assumed,start:null,end:null,minutes:null,shortfall:null};
    if(!returns) return {...basis,status:'absent'};
    if(answer.missing.length || returns.missing) return {...basis,status:'unknown'};
    const start=Math.max(answer.earliest,answer.at??0);
    const end=returns.latest;
    if(start>answer.latest || start>end) return {...basis,status:'conflict'};
    const minutes=end-start;
    const shortfall=wantedMinutes==null?null:Math.max(0,wantedMinutes-minutes);
    return {...basis,start,end,minutes,shortfall,status:shortfall?'short':'ok'};
  }
  function compare(people,items,selected,focus=-1,at=null) {
    const options=items.filter(c=>c.time && suggest(people,c.legs,at).valid &&
      !['unknown','conflict'].includes(c.returns?.window?.status));
    const cost=item=>focus<0 ? item.time.worst : item.legs[focus].minutes;
    options.sort((a,b)=>cost(a)-cost(b) || a.time.worst-b.time.worst || a.time.total-b.time.total);
    const gap=selected.time ? selected.time.worst-Math.min(...selected.legs.map(t=>t.minutes)) : null;
    const deltas=items.filter(item=>item!==selected).map(item=>({
      item,diff:item.time && selected.time ? item.legs.map((leg,i)=>leg.minutes-selected.legs[i].minutes) : null
    }));
    return {best:options[0],total:options.length,gap,deltas};
  }
  return {suggest,window,compare};
})();
if(typeof module!=='undefined') module.exports=Schedule;
