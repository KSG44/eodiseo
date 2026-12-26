import {checkLimit, checkCreation} from './protection.mjs';
import { DurableObject } from 'cloudflare:workers';
import Access from './room-access.cjs';
import Rooms from './room.js';
import catalog from './.build/catalog.json';

const validId=value=>typeof value==='string' && /^[a-f0-9]{32}$/.test(value);
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const reply=(data,status=200)=>Response.json(data,{status,headers});
const fail=(status,error)=>reply({error},status);

export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if (url.pathname!=='/api/room' || url.search) return fail(404,'페이지를 찾지 못했어요.');
    if (request.method!=='POST' || request.headers.get('origin')!==url.origin ||
        request.headers.get('content-type')?.split(';')[0]!=='application/json') {
      return fail(403,'요청 주소를 확인해 주세요.');
    }
    const ip=request.headers.get('CF-Connecting-IP');
    const limited=await checkLimit(env.ROOM_LIMIT,ip);
    if(limited) return limited;
    let input;
    try {
      let bytes=new Uint8Array(8192);
      let size=0;
      for await (const chunk of request.body) {
        if (size+chunk.length>32768) return fail(413,'요청이 너무 커요.');
        if(size+chunk.length>bytes.length){
          const expanded=new Uint8Array(32768);
          expanded.set(bytes);
          bytes=expanded;
        }
        bytes.set(chunk,size);
        size+=chunk.length;
      }
      input=JSON.parse(new TextDecoder().decode(bytes.subarray(0,size)));
      if(Access.tooLarge(input,size)) return fail(413,'요청이 너무 커요.');
    } catch {
      return fail(400,'모임 정보를 읽지 못했어요.');
    }
    if (!validId(input?.user)) return fail(400,'참여 정보를 확인해 주세요.');
    try {
      if(input.op==='create'){
        const denied=await checkCreation(env,ip,input.turnstile,url.hostname);
        if(denied) return denied;
      }
      delete input.turnstile;
      const access=Access.accessFor(input,url.origin,request.headers.get('cookie')||'');
      return await env.ROOMS.getByName('rooms').handle(input,access);
    } catch {
      return fail(503,'잠시 후 다시 시도해 주세요.');
    }
  }
};

function encode(room) {
  return JSON.stringify({...room,people:[...room.people],votes:[...room.votes]});
}

export class RoomStore extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.sql=ctx.storage.sql;
    this.recent=new Map();
    this.sql.exec('CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, data TEXT NOT NULL)');
  }

  async schedule() {
    const {next}=this.sql.exec('SELECT MIN(expires) AS next FROM rooms').one();
    if (next!==null) await this.ctx.storage.setAlarm(next);
  }

  purgeExpired(now) {
    this.sql.exec('DELETE FROM rooms WHERE expires<=?',now);
    for(const [id,entry] of this.recent) if(entry.expires<=now) this.recent.delete(id);
  }

  async alarm() {
    this.purgeExpired(Date.now());
    await this.schedule();
  }

  async handle(input,access) {
    const {op}=input;
    const now=Date.now();
    function respond(id,data,status=200) {
      const cookie=Access.replyCookie(access,id,data,now);
      if(data.state) data.remembered=!!data.state.me && (access.restored || access.save);
      const response=reply(data,status);
      if(cookie) response.headers.set('Set-Cookie',cookie);
      return response;
    }
    if (op==='create') {
      const {user}=access;
      let room;
      try {
        room=Rooms.create(input.settings,input.member,user,catalog,now);
      } catch (e) {
        return fail(400,e instanceof TypeError ? '입력값을 확인해 주세요.' : e.message);
      }
      this.purgeExpired(now);
      if (this.sql.exec('SELECT COUNT(*) AS n FROM rooms').one().n>=200) {
        return fail(429,'지금은 새 모임을 만들 수 없어요.');
      }
      const id=crypto.randomUUID().replaceAll('-','');
      const expires=now+86400000;
      this.sql.exec('INSERT INTO rooms (id,expires,data) VALUES (?,?,?)',id,expires,encode(room));
      await this.schedule();
      return respond(id,{id,state:Rooms.view(room,user),expires});
    }

    const {id}=input;
    const cached=op==='view' && input.known && this.recent.get(id);
    if(cached && cached.expires>now && Access.unchanged(input,cached,Access.selectSeat(access,input.user,cached.people))){
      return reply({unchanged:true});
    }
    const row=validId(id) && this.sql.exec('SELECT data,expires FROM rooms WHERE id=? AND expires>?',id,now).toArray()[0];
    if (!row) return respond(id,{error:'모임이 만료됐거나 종료됐어요.'},404);
    const room=JSON.parse(row.data);
    room.people=new Map(room.people);
    access=Access.selectSeat(access,input.user,room.people);
    const {user}=access;
    if(op==='view' && room.people.has(user)){
      this.recent.set(id,{revision:room.revision,expires:row.expires,people:new Set(room.people.keys())});
    }
    if(Access.unchanged(input,room,access)) return reply({unchanged:true});
    if(op==='forget') return respond(id,{forgotten:true});
    if (op==='close') {
      if (user!==room.host) return fail(403,'방장만 종료할 수 있어요.');
      this.recent.delete(id);
      this.sql.exec('DELETE FROM rooms WHERE id=?',id);
      return respond(id,{closed:true});
    }
    room.votes=new Map(room.votes);
    if (op!=='view') {
      const revision=room.revision;
      try {
        Rooms.act(room,user,input,catalog,now);
      } catch (e) {
        return fail(e.status===409 || e.status===403 ? e.status : 400,e instanceof TypeError ? '입력값을 확인해 주세요.' : e.message);
      }
      if (revision!==room.revision) {
        this.recent.delete(id);
        this.sql.exec('UPDATE rooms SET data=? WHERE id=?',encode(room),id);
      }
    }
    return respond(id,{id,state:Rooms.view(room,user),expires:row.expires});
  }
}
