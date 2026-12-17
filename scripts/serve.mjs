import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
const port=Number(process.env.PORT||4173);
http.createServer(async(req,res)=>{try{const p=new URL(req.url,'http://localhost').pathname; if (!/^\/(?:[a-z0-9-]+\.[a-z0-9]+)?$/i.test(p)) throw Error(); const path=p==='/'?'/index.html':p; const data=await readFile(`dist${path}`); res.writeHead(200,{'Content-Type':MIME[extname(path)]??'application/octet-stream','X-Content-Type-Options':'nosniff'}).end(data);}catch{res.writeHead(404).end('Not found');}}).listen(port,'127.0.0.1',()=>console.log(`Takhti: http://127.0.0.1:${port}`));
