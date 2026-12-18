import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from '../../node_modules/playwright/index.mjs';
const o='https://appassets.androidplatform.net';const b=await chromium.launch();const p=await b.newPage({viewport:{width:390,height:844}});const errs=[];p.on('pageerror',e=>errs.push(String(e)));p.on('console',m=>{if(m.type()==='error')errs.push('console: '+m.text());});
try{
 await p.route(`${o}/**`,async route=>{const {pathname}=new URL(route.request().url());const file=pathname==='/'?'index.html':pathname.slice(1); if (!/^[\w.-]+$/.test(file))return route.fulfill({status:404});const body=await readFile(new URL(`../app/build/generated/takhtiAssets/${file}`,import.meta.url));return route.fulfill({body,contentType:file.endsWith('.js')||file.endsWith('.mjs')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.png')?'image/png':'text/html'});});
 await p.addInitScript(()=>{
  window.testEvents=[];
  window.TakhtiNative={postMessage(raw){const msg=JSON.parse(raw);window.testEvents.push({command:msg.command,url:msg.url,method:msg.method,dialog:msg.dialog});let out={};
   if(msg.command==='restore')out={linked:true,calendar:true};
   if(msg.command==='ai-key-status')out={saved:true};
   if(msg.command==='attach')out={files:[{name:'Plan.pdf',mime:'application/pdf',size:2048,driveId:'drive-1'}]};
   if(msg.command==='open-attachment')out={ok:true};
   if(msg.command==='share-file'){window.testEvents.push({command:'share-file-size',size:(msg.base64||'').length});out={ok:true};}
   if(msg.command==='ai-classify')out={mode:'classified',result:{kind:'breadcrumb',title:'Pick up here',dueDate:'',unclear:false}};
   if(msg.url==='/api/features')out={googleClientId:'test.apps.googleusercontent.com',aiAvailable:true};
   if(msg.url?.startsWith('https://www.googleapis.com/drive/v3/files?'))out={files:[]};
   if(msg.url?.includes('/upload/drive/v3/files'))out={id:'test-revision'};
   if(msg.url?.includes('/calendar/v3/calendars/')&&msg.url.includes('maxResults=1'))out={items:[]};
   if(msg.url==='/api/classify')out={mode:'classified',result:{kind:'breadcrumb',title:'Pick up here',dueDate:'',unclear:false}};
   setTimeout(()=>this.onmessage({data:JSON.stringify({id:msg.id,status:200,body:JSON.stringify(out)})}),6);
  }};
 });
 await p.goto(o+'/');
 await p.waitForFunction(()=>document.getElementById('cloud-status').textContent.includes('Reconnected to Google Drive'),{timeout:12000});await p.getByText('Settings',{exact:true}).click();
 await p.getByRole('button',{name:'Create Takhti calendar'}).waitFor({timeout:8000});
 await p.waitForFunction(()=>document.getElementById('state-drive-value').textContent==='Connected',{timeout:8000});
 const rows=await p.evaluate(()=>({drive:document.getElementById('state-drive-value').textContent,calendar:document.getElementById('state-calendar-value').textContent,status:document.getElementById('status').textContent,login:document.getElementById('google-login').hidden}));
 assert.equal(rows.drive,'Connected');assert.equal(rows.calendar,'Not connected');assert.equal(rows.login,true);assert(rows.status.includes('Synced to your Takhti Drive folder'));
 await p.locator('#caption').fill('Smoke test local draft');await p.getByRole('button',{name:'Save capture'}).click();await p.getByRole('radio',{name:'Note',exact:true}).check();await p.getByRole('button',{name:'Save to notebook'}).click();
 await p.waitForFunction(()=>window.testEvents.some(x=>x.url?.includes('/upload/drive/v3/files')&&x.method==='POST'));
 await p.getByLabel('Auto-sort new ink').check();await p.locator('#ink').scrollIntoViewIfNeeded();const pos=await p.locator('#ink').boundingBox();await p.mouse.move(pos.x+35,pos.y+35);await p.mouse.down();await p.mouse.move(pos.x+100,pos.y+65,{steps:5});await p.mouse.up();
 await p.getByRole('button',{name:'Pick up here breadcrumb'}).waitFor({timeout:7000});const seen=await p.evaluate(()=>window.testEvents);
 assert.equal(seen.filter(x=>x.command==='ai-classify').length,1);
 assert(seen.some(x=>x.command==='ai-key-status'));
 assert(seen.every(x=>!x.url||x.url.startsWith('/api/')||x.url.startsWith('https://www.googleapis.com/')));
 assert(seen.every(x=>x.command!=='ai-key-save'||typeof x.url==='undefined'));
 await p.getByRole('button',{name:'Pick up here breadcrumb'}).click();
 await p.waitForTimeout(250);
 const opened=await p.evaluate(()=>window.testEvents.some(x=>x.command==='ui-state'&&x.dialog===true));
 await p.locator('#entry-dialog').click({position:{x:6,y:6}});
 await p.waitForTimeout(250);
 const closed=await p.evaluate(()=>{const s=window.testEvents.filter(x=>x.command==='ui-state');return s.length>1&&s[s.length-1].dialog===false&&!document.getElementById('entry-dialog').open;});
 assert(opened);assert(closed);
 await p.getByRole('button',{name:'Pick up here breadcrumb'}).click();
 await p.waitForTimeout(200);
 await p.getByRole('button',{name:'Add files'}).click();
 await p.waitForTimeout(600);
 await p.locator('#detail-files .file-row').first().click();
 await p.waitForTimeout(200);
 await p.getByRole('button',{name:'Export as PDF'}).click();
 await p.waitForTimeout(2500);
 const filesSeen=await p.evaluate(()=>window.testEvents.filter(x=>['attach','open-attachment','share-file','share-file-size'].includes(x.command)).map(x=>x.command));
 assert(filesSeen.includes('attach'));assert(filesSeen.includes('open-attachment'));assert(filesSeen.includes('share-file'));
 const pdfSize=await p.evaluate(()=>{const s=window.testEvents.filter(x=>x.command==='share-file-size');return s.length?s[s.length-1].size:0;});
 assert(pdfSize>5000,'the exported PDF should carry real bytes');
 if(process.env.TAKHTI_PREVIEW){await p.locator('#takhti-settings').scrollIntoViewIfNeeded();await p.screenshot({path:process.env.TAKHTI_PREVIEW});}
 console.log('Packaged Android web assets: native sign-in, Drive revision upload and auto-sort wired; test used simulated native replies, no Google account or Gemini request.');
}catch(e){console.log('page errors:',errs.slice(0,5));console.log(await p.evaluate(()=>({events:window.testEvents,status:document.getElementById("status")?.textContent,cloud:document.getElementById("cloud-status")?.textContent,entries:document.getElementById("records")?.textContent})));throw e;}finally{await b.close();}
