import test from 'node:test';
import assert from 'node:assert/strict';
import {capture,digest,dayKey,idleDelay,resume} from '../src/model.js';
const make=(kind, due='', done=false, n=1)=>({...capture({kind,text:`item ${n}`,strokes:[],due,id:`item-${n}`,createdAt:'2026-12-16T12:00:00Z'}),done});
test('capture validation, no invented task date, no dates for notes',()=>{
 assert.equal(capture({kind:'task',text:' Test ',strokes:[]}).due,'');assert.equal(make('note','2026-12-17').due,'');assert.throws(()=>make('task','2026-02-30'));assert.throws(()=>capture({kind:'note',text:' ',strokes:[]}));assert.equal(idleDelay,4000);
});
test('breadcrumb searches newest open entry',()=>{const rows=[make('breadcrumb','',true,1),make('note','',false,2),make('breadcrumb','',false,3)];assert.equal(resume(rows).id,'item-3');});
test('digest uses Kolkata day boundary and picks three pending due or overdue',()=>{
 const now=new Date('2026-12-16T19:00:00Z');assert.equal(dayKey(now),'2026-12-17');
 const rows=[make('task','2026-12-18',false,1),make('task','2026-12-17',false,2),make('task','2026-12-16',true,3),make('task','2026-12-16',false,4),make('task','2026-12-17',false,5),make('task','2026-12-17',false,6),make('task','',false,7),make('breadcrumb','',false,8)];
 const d=digest(rows,now);assert.deepEqual(d.today.map(x=>x.id),['item-4','item-2','item-5']);assert.deepEqual(d.yesterday.map(x=>x.id),['item-4']);assert.equal(d.breadcrumb.id,'item-8');
});
