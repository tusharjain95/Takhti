let opening;
function db(){return opening??=new Promise((resolve,reject)=>{const r=indexedDB.open('takhti-notebook',1);r.onupgradeneeded=()=>r.result.createObjectStore('notebook');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function readState(){const d=await db();return new Promise((resolve,reject)=>{const r=d.transaction('notebook').objectStore('notebook').get('state');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function writeState(state){const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction('notebook','readwrite');tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);tx.objectStore('notebook').put(state,'state');});}
