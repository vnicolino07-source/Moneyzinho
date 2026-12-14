const CACHE='moneyzinho-v10';
const CORE=['./','./index.html','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./icons/maskable-512.png','./icons/icon-180.png','./icons/icon-32.png','./icons/logo-128.png','./lib/supabase.js','./sounds/gasto.mp3','./sounds/entrada.mp3','./sounds/investimento.mp3','./sounds/conquista.mp3'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  // páginas: busca a versão nova primeiro, usa o cache sem internet
  if(req.mode==='navigate'){e.respondWith(fetch(req.url,{cache:'no-store'}).then(r=>{const cp=r.clone();caches.open(CACHE).then(c=>c.put('./index.html',cp));return r}).catch(()=>caches.match('./index.html')));return}
  // ícones e fontes: cache primeiro
  e.respondWith(caches.match(req).then(hit=>hit||fetch(req).then(r=>{if(r.ok&&(new URL(req.url).origin===location.origin||/fonts\.(googleapis|gstatic)\.com/.test(req.url))){const cp=r.clone();caches.open(CACHE).then(c=>c.put(req,cp))}return r})))
});

// notificações
self.addEventListener('push',e=>{
  let d={};try{d=e.data?e.data.json():{}}catch(x){d={body:e.data&&e.data.text()}}
  e.waitUntil(self.registration.showNotification(d.title||'Moneyzinho',{body:d.body||'',icon:'icons/icon-192.png',badge:'icons/icon-192.png',tag:d.tag||'moneyzinho',renotify:true,data:{url:d.url||'./#inicio'}}));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const url=new URL((e.notification.data&&e.notification.data.url)||'./#inicio',self.registration.scope).href;
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(ws=>{
    for(const w of ws){if(w.url.startsWith(self.registration.scope)&&'focus' in w){return w.focus().then(c=>c.navigate?c.navigate(url).catch(()=>c):c)}}
    return clients.openWindow(url);
  }));
});
