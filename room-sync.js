'use strict';

function roomSync({active,busy,request,render,receive,failed}) {
  const first=3000, prepWait=8000, quietAfter=180000;
  const max={collect:30000,vote:15000,done:60000};
  let timer,pending,retryAt=0;

  function pause(){clearTimeout(timer);}
  function schedule(wait){
    pause();
    const room=active();
    if(room && navigator.onLine!==false) {
      timer=setTimeout(()=>busy()?schedule():poll(),Math.max(wait??room.delay,retryAt-Date.now()));
    }
  }
  function show(room,sharing){
    const phase=room.state.phase;
    room.activeAt=Date.now();
    room.idleLimit=sharing?max.done:max[phase]*2;
    room.delay=phase==='done' && !sharing ? max.done : Math.min(room.delay??first,max[phase]);
    room.refreshError=null;
    schedule();
  }
  function prepChanged(room,open){
    room.activeAt=Date.now();
    room.delay=open?prepWait:max.done;
  }
  function openPrep(room){
    if(room.needsView && navigator.onLine!==false) return poll(true);
    if(!pending && room.delay>prepWait && room.state.prep.items.some(i=>i.status!=='ready')){
      room.delay=prepWait;
      schedule();
    }
  }
  function wake(){
    const room=active();
    if(!room) return;
    room.activeAt=Date.now();
    const limit=max[room.state.phase];
    if(room.delay>limit && !room.refreshError){
      room.delay=limit;
      if(!pending) schedule(Math.max(first,limit-(room.activeAt-room.syncedAt)));
    }
  }
  function resume({reopen=false}={}){
    pause();
    const room=active();
    if(!room || navigator.onLine===false) return;
    room.activeAt=Date.now();
    const elapsed=room.activeAt-room.syncedAt;
    const reuse=!reopen && !room.refreshError && room.state.phase==='done' ? Math.min(room.delay,15000) : first;
    if(elapsed>=0 && elapsed<reuse && !room.needsView) schedule((reopen?first:room.delay)-elapsed);
    else void poll();
  }
  function backoff(room){
    const idle=Date.now()-room.activeAt>=quietAfter;
    const items=room.state.prep?.items;
    const packed=items?.length && items.every(i=>i.status==='ready');
    const quiet=packed && room.idleLimit>max.done;
    const limit=idle && quiet ? 180000 : idle ? room.idleLimit : max[room.state.phase];
    room.delay=Math.min(room.delay*2,limit);
  }
  function rateLimit(){retryAt=Date.now()+60000;}
  async function poll(force=false){
    const room=active();
    if(!room || pending===room) return;
    if(Date.now()<retryAt){
      if(force) failed(room);
      schedule();
      return;
    }
    pending=room;
    render();
    pause();
    try{
      const s=room.state;
      const known=!force && !room.needsView && s.me ? {
        revision:s.revision,seat:s.members.findIndex(p=>p.name===s.me.name),remembered:room.remembered
      }:undefined;
      const data=await request({id:room.id,user:room.user,op:'view',known});
      if(active()!==room || (!force && busy())) return;
      if(data.unchanged ? s!==room.state : data.state.revision<room.state.revision) return;
      room.syncedAt=Date.now();
      const changed=!data.unchanged && (force || room.state.me?.name!==data.state.me?.name ||
        room.state.revision!==data.state.revision || room.remembered!==data.remembered);
      receive(room,changed?data:null,force);
      if(!changed) backoff(room);
    }catch(error){
      if(error.status===429) rateLimit();
      if(active()===room && (force || !busy())){
        room.delay=Math.min(room.delay*2,60000);
        failed(room,error);
      }
    }finally{
      if(pending===room) pending=null;
      render();
      if(active()===room) schedule();
    }
  }

  return {pause,schedule,show,prepChanged,openPrep,wake,resume,poll,rateLimit,
    changed(room){room.delay=first;},
    get pending(){return !!pending;},
    get limited(){return Date.now()<retryAt;}
  };
}
