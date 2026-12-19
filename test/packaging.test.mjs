import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const java=await readFile(new URL('../android/app/src/main/java/com/takhti/app/MainActivity.java',import.meta.url),'utf8');

test('the Android shell serves whatever the build packaged',()=>{
  assert.equal(/ASSETS\s*=\s*new HashSet/.test(java),false,'a hardcoded asset allow-list blocks any new module on the device');
  assert.equal(java.includes('name.contains("/")'),true,'path traversal must be refused');
  assert.equal(java.includes('Cache-Control'),true,'assets are served no-store so an update cannot mix two versions');
});
