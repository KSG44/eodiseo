'use strict';

const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {gunzipSync}=require('node:zlib');
const {randomBytes}=require('node:crypto');
const {isIPv4}=require('node:net');
const {networkInterfaces}=require('node:os');
const {accessFor,selectSeat,replyCookie,unchanged,tooLarge}=require('./room-access.cjs');
const Rooms=require('./room.js');
const Travel=require('./travel.js');

function catalogForRooms(){
  const packed=fs.readFileSync(path.join(__dirname,'data/places.js'),'utf8').split('"')[1];
  const data=JSON.parse(gunzipSync(Buffer.from(packed,'base64')));
  const kinds=[],areas=[],airports=[],coordinates=[];
  for(const [kind,group] of Object.entries(data.groups)){
    for(const [name,x,y,a] of group) {
      coordinates.push(x,y);
      if(kind==='site' && Travel.airports.includes(name)) airports.push(kinds.length);
      kinds.push(kind);
      areas.push(data.areas[a]);
    }
  }
  return {kinds,areas,airports,coordinates,regions:Travel.regions(data.areas)};
}

const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const files=new Set(['app.webmanifest','assets/icon-180.png','assets/icon-192.png','assets/icon-512.png','index.html','style.css','assets/friends.svg','assets/mark.svg','assets/PretendardVariable.woff2',
  'assets/Pretendard-LICENSE.txt']);
for(const [,src] of html.matchAll(/<script defer src="((?:data\/)?[a-z-]+\.js)"/g)) files.add(src);
for (const file of fs.readdirSync(path.join(__dirname,'data/map'))) if (/^[\w]+\.js$/.test(file)) files.add('data/map/'+file);
const types={'.png':'image/png','.webmanifest':'application/manifest+json','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml',
  '.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.html':'text/html; charset=utf-8'};
const validId=s=>typeof s==='string' && /^[a-f0-9]{32}$/.test(s);
const privateIPv4=ip=>isIPv4(ip) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);

function lanAddress(interfaces){
  const candidates=Object.values(interfaces).flat().filter(info=>
    info && !info.internal && info.family==='IPv4' && privateIPv4(info.address));
  if(!candidates.length) throw Error('연결된 사설망을 찾지 못했어요. Wi-Fi 연결을 확인해 주세요.');
  if(candidates.length>1) throw Error('연결된 사설망이 여러 개예요. EODISEO_HOST에 공유할 기기의 사설 IPv4 주소를 지정하세요.');
  return candidates[0].address;
}

function createServer({now=Date.now,publicOrigin}={}){
  const rooms=new Map(), catalog=catalogForRooms();
  const page=html.replace('<html lang="ko">','<html lang="ko" data-live="true">');
  let offline;
  const clear=()=>{for (const [id,item] of rooms) if (item.expires<=now()) rooms.delete(id);};
  const cleanup=setInterval(clear,60000);
  cleanup.unref();
  const server=http.createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'");
    res.setHeader('Cache-Control','no-store');
    const {address,port}=server.address();
    const origin=publicOrigin || 'http://'+address+':'+port;
    const validHost=req.headers.host===new URL(origin).host ||
      (!publicOrigin && address==='127.0.0.1' && req.headers.host==='localhost:'+port);
    if (!validHost) {res.writeHead(403).end();return;}
    if (req.url==='/api/room') {
      function send(status,data) {
        res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(data));
      }
      const expectedOrigin=publicOrigin || 'http://'+req.headers.host;
      if (req.method!=='POST' || req.headers.origin!==expectedOrigin ||
          req.headers['content-type']?.split(';')[0]!=='application/json') return send(403,{error:'요청 주소를 확인해 주세요.'});
      let input;
      try {
        const chunks=[];
        let size=0;
        for await (const chunk of req){
          size+=chunk.length;
          if(size>32768) return send(413,{error:'요청이 너무 커요.'});
          chunks.push(chunk);
        }
        input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if(tooLarge(input,size)) return send(413,{error:'요청이 너무 커요.'});
      } catch {return send(400,{error:'모임 정보를 읽지 못했어요.'});}
      if (!input || !validId(input.user)) return send(400,{error:'참여 정보를 확인해 주세요.'});
      try {
        let access=accessFor(input,expectedOrigin,req.headers.cookie);
        let id=input.id;
        if(input.op==='create'){
          clear();
          if (rooms.size>=200) return send(429,{error:'지금은 새 모임을 만들 수 없어요.'});
          const room=Rooms.create(input.settings,input.member,access.user,catalog,now());
          id=randomBytes(16).toString('hex');
          rooms.set(id,{room, expires:now()+86400000});
        }
        function respond(status,data) {
          const cookie=replyCookie(access,id,data,now());
          if(cookie) res.setHeader('Set-Cookie',cookie);
          send(status,data);
        }
        const item=validId(id) && rooms.get(id);
        if(!item || item.expires<=now()) return respond(404,{error:'모임이 만료됐거나 서버가 재시작됐어요.'});
        access=selectSeat(access,input.user,item.room.people);
        const {user}=access;
        if(unchanged(input,item.room,access)) return send(200,{unchanged:true});
        if(input.op==='close'){
          if(user!==item.room.host) return send(403,{error:'방장만 종료할 수 있어요.'});
          rooms.delete(id);
          return respond(200,{closed:true});
        }
        if(input.op==='forget') return respond(200,{forgotten:true});
        if(!['view','create'].includes(input.op)) Rooms.act(item.room,user,input,catalog,now());
        const state=Rooms.view(item.room,user);
        return respond(200,{id,state,expires:item.expires,remembered:!!state.me && (access.restored || access.save)});
      } catch(e) {
        return send(e.status===409 || e.status===403 ? e.status : 400,{error:e instanceof TypeError ? '입력값을 확인해 주세요.' : e.message});
      }
    }
    if(!['GET','HEAD'].includes(req.method)) {res.writeHead(405).end();return;}
    const file=req.url==='/' ? 'index.html' : req.url.slice(1);
    if(file==='service-worker.js'){
      offline??=require('./tools/offline.cjs')(files,page);
      res.setHeader('Content-Type',types['.js']);
      res.end(req.method==='HEAD'?undefined:offline);
      return;
    }
    if(!files.has(file)) {res.writeHead(404).end();return;}
    res.setHeader('Content-Type',types[path.extname(file)]);
    if (req.method==='HEAD') {res.end();return;}
    if(file==='index.html') {
      res.end(page);
      return;
    }
    fs.createReadStream(path.join(__dirname,file)).on('error',()=>res.destroy()).pipe(res);
  });
  server.on('close',()=>clearInterval(cleanup));
  return server;
}

if(require.main===module){
  const host=process.env.EODISEO_HOST || process.env.DULSAI_HOST || (process.argv.includes('--lan')?lanAddress(networkInterfaces()):'127.0.0.1');
  const port=Number(process.env.PORT || 4173);
  const publicOrigin=process.env.EODISEO_ORIGIN || process.env.DULSAI_ORIGIN;
  if(publicOrigin && (new URL(publicOrigin).origin!==publicOrigin || !publicOrigin.startsWith('https://'))) {
    throw Error('EODISEO_ORIGIN은 경로가 없는 HTTPS 주소로 설정해 주세요.');
  }
  if (host!=='127.0.0.1' && !privateIPv4(host)) {
    throw Error('로컬 또는 사설 네트워크 IPv4 주소를 사용하세요.');
  }
  const server=createServer({publicOrigin});
  server.listen(port,host,()=>{
    console.log('어디서볼까  '+(publicOrigin || 'http://'+host+':'+server.address().port));
    if(!publicOrigin && host!=='127.0.0.1') console.log('같은 사설망에서 HTTP로 열려요. 신뢰할 수 있는 네트워크에서만 사용하세요.');
    console.log('모임은 최대 24시간 유지돼요. 종료하려면 Ctrl+C를 누르세요.');
  });
}
module.exports={createServer,catalogForRooms,lanAddress,files,html};
