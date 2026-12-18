import { cp, rm, writeFile, readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
await rm('dist',{recursive:true,force:true});
await cp('public','dist',{recursive:true});
await cp('src','dist',{recursive:true});
const paths=(await readdir('dist')).filter(n=>n!=='sw.js').sort();
const hash=createHash('sha256');
for (const f of paths) hash.update(f).update(await readFile(`dist/${f}`));
const cache=`takhti-shell-${hash.digest('hex').slice(0,16)}`;
await writeFile('dist/sw.js',`const CACHE=${JSON.stringify(cache)}, SHELL=${JSON.stringify(['/',...paths.filter(x=>x!=='index.html').map(x=>'/'+x)])};
self.addEventListener('install', e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate', e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('takhti-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('message', e=>{if(e.data&&e.data.type==='SKIP_WAITING')self.skipWaiting();});
async function fresh(request){const cache=await caches.open(CACHE);try{const r=await fetch(request);if(r&&r.ok)cache.put('/',r.clone());return r;}catch{return (await cache.match('/'))||Response.error();}}
self.addEventListener('fetch', e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;if(e.request.mode==='navigate'&&u.pathname==='/'){e.respondWith(fresh(e.request));return;}if(!SHELL.includes(u.pathname))return;e.respondWith(caches.open(CACHE).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)));});
`);
console.log(`Built ${paths.length+1} assets (${cache}).`);
