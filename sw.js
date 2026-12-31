// NoTFlow: cache the public offline screen only; never cache auth callbacks, user data or admin pages.
const KEY='notflow-public-v1';
const ROOT=new URL('./',self.location.href);
const offline=new URL('./offline.html',ROOT).href;
self.addEventListener('install', e=>e.waitUntil(caches.open(KEY).then(c=>c.add(offline)).then(()=>self.skipWaiting())));
self.addEventListener('activate', e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('notflow-public-')&&k!==KEY).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch', e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||e.request.mode!=='navigate'||u.origin!==ROOT.origin||u.search||!([ROOT.pathname,ROOT.pathname+'index.html'].includes(u.pathname)))return;
 e.respondWith(fetch(e.request).catch(()=>caches.match(offline).then(r=>r||Response.error())));
});