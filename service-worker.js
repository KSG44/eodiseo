'use strict';
// The server and Cloudflare build supply a content revision and the same public file list.
const prefix='eodiseo.public.';
const cacheName=prefix+version;
const allowed=new Set(routes);

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(
    routes.map(path=>new Request(new URL(path,self.location.origin),{credentials:'omit',cache:'reload'}))
  )));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const name of await caches.keys()) {
      if(name.startsWith(prefix) && name!==cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  const url=new URL(request.url);
  if(request.method!=='GET' || url.origin!==self.location.origin) return;
  const path=url.pathname==='/index.html'?'/':url.pathname;
  if(!allowed.has(path) || (url.search && path!=='/')) return;
  event.respondWith(caches.open(cacheName).then(async cache=>
    await cache.match(path) || fetch(request)
  ));
});
