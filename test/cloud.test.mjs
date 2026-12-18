import assert from 'node:assert/strict';
import test from 'node:test';
import {classify,validateResult} from '../server/gemini.mjs';
import {makeLimiter} from '../server/policy.mjs';
const fakeImage='data:image/png;base64,iVBORw0KGgoAAA=';
test('date validation never accepts a rollover or puts a date on a note',()=>{
 assert.throws(()=>validateResult({kind:'task',title:'x',dueDate:'2026-02-31',unclear:false}));
 assert.equal(validateResult({kind:'note',title:'x',dueDate:'2026-03-02',unclear:false}).dueDate,'');
});
test('off, invalid and throttled provider leave draft unclassified',async()=>{
 assert.deepEqual(await classify({image:fakeImage}),{status:503,mode:'off'});
 assert.deepEqual(await classify({image:'hello',apiKey:'not-real'}),{status:400,mode:'invalid'});
 const out=await classify({image:fakeImage,apiKey:'not-real',today:'2026-12-17',fetchImpl:async()=>new Response('',{status:429})});
 assert.deepEqual(out,{status:429,mode:'rate-limited'});
});
test('two bursts per minute maximum',()=>{let t=45;const allow=makeLimiter({clock:()=>t});assert(allow());assert(allow());assert(!allow());t+=60_001;assert(allow());});
import {makeCalendarEvent,mergeRevisions} from '../src/google-records.mjs';
test('Calendar creates a stable owner-only event without inventing time or date',()=>{
 const r={id:'907dc0ea-8437-43b0-aaa8-2e995e4cecee',kind:'task',title:'Draft estimate',due:'2026-12-17'};
 assert.throws(()=>makeCalendarEvent(r,{reminderMinutes:15}));
 const event=makeCalendarEvent(r,{localTime:'09:15',reminderMinutes:15});assert.match(event.start.dateTime,/09:15:00\+05:30$/);assert.equal(event.attendees,undefined);assert.equal(event.reminders.overrides[0].minutes,15);
});
test('local/remote records merge deterministically and an older device cannot undo a newer edit',()=>{
 const record={id:'x',createdAt:'2026-12-17T00:00:00.000Z',kind:'note',strokes:[],title:'x'};
 const a={version:1,revisionId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',updatedAt:'2026-12-17T01:00:00.000Z',record};const b={...a,revisionId:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',updatedAt:'2026-12-17T02:00:00.000Z',record:{...record,title:'changed'}};
 assert.equal(mergeRevisions([a],[b])[0].record.title,'changed');assert.deepEqual(mergeRevisions([a],[b]),mergeRevisions([b],[a]));
});
import {makeVisionGate} from '../src/vision-client.mjs';
test('disabled vision performs no request, backoff does not erase drafts, stale results do not commit',async()=>{
 let t=0,calls=0,current=true;const limited=makeVisionGate({clock:()=>t,fetchImpl:async()=>{calls++;return new Response('',{status:429});}});
 assert.equal((await limited({ink:'demo'})).mode,'off');assert.equal(calls,0);
 const args={ink:'demo',idToken:'not-real'};assert.equal((await limited(args)).mode,'rate-limited');t=90_000;assert.equal((await limited(args)).mode,'cooldown');assert.equal(calls,1);
 const success=makeVisionGate({fetchImpl:async()=>{current=false;return Response.json({mode:'classified'});}});
 assert.equal((await success({...args,current:()=>current})).mode,'superseded');
});
import {verifyOwner} from '../server/owner.mjs';
import {generateKeyPairSync,sign} from 'node:crypto';
test('Google token must be signed and bound to the owner, audience, issuer and expiry',async()=>{
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});const jwk={...publicKey.export({format:'jwk'}),kid:'owner-fixture',use:'sig'};
 const now=Date.now();const claims={iss:'https://accounts.google.com',aud:'takhti-client',sub:'fixture',email:'owner@example.test',email_verified:true,iat:Math.floor(now/1000),exp:Math.floor(now/1000)+100};
 const issue=over=>{const head=Buffer.from(JSON.stringify({alg:'RS256',kid:jwk.kid})).toString('base64url'),data=Buffer.from(JSON.stringify({...claims,...over})).toString('base64url'), body=`${head}.${data}`;return `${body}.${sign('RSA-SHA256',Buffer.from(body),privateKey).toString('base64url')}`;};
 const options={clientId:'takhti-client',ownerEmail:'owner@example.test',clock:()=>now,fetchImpl:async()=>Response.json({keys:[jwk]})};
 assert.equal(await verifyOwner(issue({}),options),'fixture');assert.equal(await verifyOwner(issue({aud:'other'}),options),null);assert.equal(await verifyOwner(issue({email:'other@example.test'}),options),null);
 assert.equal(await verifyOwner(issue({exp:1}),options),null);assert.equal(await verifyOwner(issue({}).replace(/\.[^.]+$/,'.AAAA'),options),null);
});
import {verifyOwnerAccessToken} from '../server/owner.mjs';
test('a returning device refreshes with an owner access token instead of prompting',async()=>{
 const info={azp:'takhti-client',sub:'fixture',email:'owner@example.test',email_verified:'true',exp:String(Math.floor(Date.now()/1000)+600),scope:'openid https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/calendar.app.created'};
 const ok=async()=>({ok:true,json:async()=>info});
 const args={clientId:'takhti-client',ownerEmail:'owner@example.test',scopes:['https://www.googleapis.com/auth/drive.appdata'],fetchImpl:ok};
 assert.equal(await verifyOwnerAccessToken('access-token-fixture-value',args),'fixture');
 assert.equal(await verifyOwnerAccessToken('access-token-fixture-value',{...args,clientId:'other-client'}),null);
 assert.equal(await verifyOwnerAccessToken('access-token-fixture-value',{...args,ownerEmail:'someone@example.test'}),null);
 assert.equal(await verifyOwnerAccessToken('access-token-fixture-value',{...args,scopes:['https://www.googleapis.com/auth/gmail.readonly']}),null);
 assert.equal(await verifyOwnerAccessToken('access-token-fixture-value',{...args,fetchImpl:async()=>({ok:true,json:async()=>({...info,exp:'1'})})}),null);
});
test('a phone-issued token is accepted when azp names our Android client',async()=>{
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});const jwk={...publicKey.export({format:'jwk'}),kid:'phone-fixture',use:'sig'};
 const now=Date.now()+1_000_000_000;const claims={iss:'accounts.google.com',aud:'takhti-web',sub:'fixture',email:'owner@example.test',email_verified:true,iat:Math.floor(now/1000),exp:Math.floor(now/1000)+100};
 const issue=over=>{const head=Buffer.from(JSON.stringify({alg:'RS256',kid:jwk.kid})).toString('base64url'),data=Buffer.from(JSON.stringify({...claims,...over})).toString('base64url'),body=`${head}.${data}`;return `${body}.${sign('RSA-SHA256',Buffer.from(body),privateKey).toString('base64url')}`;};
 const options={clientId:'takhti-web',androidClientId:'takhti-android',ownerEmail:'owner@example.test',clock:()=>now,fetchImpl:async()=>Response.json({keys:[jwk]})};
 assert.equal(await verifyOwner(issue({azp:'takhti-android'}),options),'fixture');
 assert.equal(await verifyOwner(issue({azp:'takhti-web'}),options),'fixture');
 assert.equal(await verifyOwner(issue({azp:'someone-else'}),options),null);
 assert.equal(await verifyOwner(issue({azp:'takhti-android',aud:'other'}),options),null);
 assert.equal(await verifyOwner(issue({azp:'takhti-android'}),{...options,androidClientId:undefined}),null);
});
