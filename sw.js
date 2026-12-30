const CACHE='mp3feather-v7';
const CORE=['./','./index.html','./assets/style.css','./assets/lang-redirect.js','./assets/site.js','./assets/i18n.js','./assets/engine.js','./assets/vendor/lame.min.js','./manifest.webmanifest','./favicon.svg'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;
  if(e.request.mode==='navigate'||u.pathname.endsWith('.html')||u.pathname.endsWith('/')){
    /* HTML: network-first, cache fallback offline */
    e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(CACHE).then(x=>x.put(e.request,c));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match('./index.html'))));
  }else{
    /* assets (JS/CSS/vendor): stale-while-revalidate — serve cache fast, refresh in background */
    e.respondWith(caches.match(e.request).then(cached=>{
      const net=fetch(e.request).then(r=>{if(r.ok){const c=r.clone();caches.open(CACHE).then(x=>x.put(e.request,c))}return r}).catch(()=>cached);
      if(cached){e.waitUntil(net.catch(()=>{}));return cached}
      return net;
    }));
  }
});
