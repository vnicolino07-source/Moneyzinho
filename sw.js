const CACHE='moneyzinho-v6';
const CORE=['./','./index.html','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./icons/maskable-512.png','./icons/icon-180.png','./icons/icon-32.png','./icons/logo-128.png','./lib/supabase.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  // páginas: busca a versão nova primeiro, usa o cache sem internet
  if(req.mode==='navigate'){e.respondWith(fetch(req.url,{cache:'no-store'}).then(r=>{const cp=r.clone();caches.open(CACHE).then(c=>c.put('./index.html',cp));return r}).catch(()=>caches.match('./index.html')));return}
  // ícones e fontes: cache primeiro
  e.respondWith(caches.match(req).then(hit=>hit||fetch(req).then(r=>{if(r.ok&&(new URL(req.url).origin===location.origin||/fonts\.(googleapis|gstatic)\.com/.test(req.url))){const cp=r.clone();caches.open(CACHE).then(c=>c.put(req,cp))}return r})))
});
