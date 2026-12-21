import { cp, rm, writeFile, readFile, readdir, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
// Copy file by file: relying on directory-copy merge behaviour gives different
// layouts on different machines, and a nested folder in dist breaks the APK assets.
await rm('dist',{recursive:true,force:true});
await mkdir('dist',{recursive:true});
for (const dir of ['public','src']) {
  for (const entry of await readdir(dir,{withFileTypes:true})) {
    if (entry.isFile()) await cp(`${dir}/${entry.name}`,`dist/${entry.name}`);
  }
}
const paths=(await readdir('dist')).filter(n=>n!=='sw.js').sort();
const hash=createHash('sha256');
for (const f of paths) hash.update(f).update(await readFile(`dist/${f}`));
const cache=`takhti-shell-${hash.digest('hex').slice(0,16)}`;
await writeFile('dist/sw.js',`const CACHE=${JSON.stringify(cache)}, SHELL=${JSON.stringify(['/',...paths.filter(x=>x!=='index.html').map(x=>'/'+x)])};
self.addEventListener('install', e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL))));
self.addEventListener('activate', e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('takhti-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch', e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;if(e.request.mode==='navigate'&&u.pathname==='/'){e.respondWith(caches.open(CACHE).then(c=>c.match('/')).then(r=>r||fetch(e.request)));return;}if(!SHELL.includes(u.pathname))return;e.respondWith(caches.open(CACHE).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)));});
`);
console.log(`Built ${paths.length+1} assets (${cache}).`);
