const C='rt-v1';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.add('/')))});
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
self.addEventListener('fetch',e=>{const r=e.request;
if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
const net=fetch(r).then(res=>{if(res.ok){const copy=res.clone();caches.open(C).then(c=>c.put(r,copy))}return res});
e.waitUntil(net.catch(()=>{}));
e.respondWith(caches.match(r).then(hit=>{
  // no saved copy: wait for the network
  if(!hit)return net.catch(()=>caches.match('/'));
  // saved copy: use it if the network fails or takes over 2.5 seconds
  return Promise.race([net.catch(()=>hit),new Promise(done=>setTimeout(()=>done(hit),2500))]);
}))});
