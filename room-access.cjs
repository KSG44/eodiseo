'use strict';

const validId=value=>typeof value==='string' && /^[a-f0-9]{32}$/.test(value);

function cookieName(id,secure) {
  return (secure?'__Host-':'')+'eodiseo-'+id;
}

function accessFor(input,origin,cookies='') {
  const url=new URL(origin);
  const secure=url.protocol==='https:';
  const allowed=secure || ['127.0.0.1','localhost'].includes(url.hostname);
  let saved;
  if(allowed && input.op!=='create' && validId(input.id)) {
    const prefix=cookieName(input.id,secure)+'=';
    saved=cookies.split(';').map(c=>c.trim()).find(c=>c.startsWith(prefix))?.slice(prefix.length);
  }
  const restored=validId(saved);
  const save=allowed && input.remember===true && ['create','join','view'].includes(input.op);
  return {secure,restored,save,user:restored?saved:input.user};
}

// Two tabs can belong to different participants. Keep an existing tab's valid seat.
function selectSeat(access,user,people) {
  if(access.restored && access.user!==user && people.has(user)) {
    return {...access,user,restored:false,save:false};
  }
  return access;
}

function seatCookie(access,id,seconds) {
  const {user,secure}=access;
  return cookieName(id,secure)+'='+(seconds>0?user:'')+
    '; Max-Age='+Math.max(0,seconds)+'; HttpOnly; SameSite=Strict'+
    (secure?'; Secure; Path=/':'; Path=/api/room');
}

function replyCookie(access,id,data,now) {
  if(!validId(id)) return;
  if(access.restored && !data.state?.me) return seatCookie(access,id,0);
  if(access.save && data.state?.me) return seatCookie(access,id,Math.floor((data.expires-now)/1000));
}

function unchanged(input,room,access) {
  const known=input.known;
  return input.op==='view' && !access.save && known?.revision===room.revision &&
    known.remembered===access.restored && room.people.has(access.user) &&
    known.seat===[...room.people.keys()].indexOf(access.user);
}

function tooLarge(input,size){
  return size>8192 && !(input?.op==='prep' && ['import','batch'].includes(input.change?.type));
}

module.exports={accessFor,selectSeat,replyCookie,unchanged,tooLarge};
