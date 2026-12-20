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
    return {at,suggested,earliest,latest,valid,arrivals,late,missing,blocked,fixed};
  }
  return {suggest};
})();
if(typeof module!=='undefined') module.exports=Schedule;
