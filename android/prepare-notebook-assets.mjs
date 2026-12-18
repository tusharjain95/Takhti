import {cp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
const [source,out]=process.argv.slice(2).map(p=>resolve(p));
if(!source||!out||!out.endsWith('/generated/takhtiAssets'))throw Error('Use the Android generated assets destination');
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});await cp(source,out,{recursive:true});
const edit=async(file,operations)=>{
 const p=resolve(out,file);let s=await readFile(p,'utf8');
 for(const [from,to] of operations){if(!s.includes(from))throw Error(`Missing Android packaging marker in ${file}`);s=s.replaceAll(from,to);}
 await writeFile(p,s);
};
await cp(new URL('./native-assets/native-cloud.mjs',import.meta.url),resolve(out,'native-cloud.mjs'));
await edit('app.js',[["if(!standaloneAndroid&&writable)","if(writable)"]]);
await edit('connections.mjs',[["import {makeGoogleClient,sessionRemembered} from './cloud-client.mjs';","import {makeGoogleClient,nativeFetch,sessionRemembered} from './native-cloud.mjs';"],["const nativeFiles=null; // TAKHTI_NATIVE_FILES","import {fileAttach as nativeAttach,fileOpen as nativeOpen,fileShare as nativeShare,stylusPresent as nativeStylus,notifyStatus,notifyAsk,notifySettings,reminderSet,reminderCancel} from './native-cloud.mjs';\nconst nativeFiles={attach:nativeAttach,open:nativeOpen,share:nativeShare,stylus:nativeStylus,notify:{status:notifyStatus,ask:notifyAsk,settings:notifySettings,set:reminderSet,cancel:reminderCancel}};"],
["const nativeAi=null; // TAKHTI_NATIVE_AI","import * as nativeAiModule from './native-cloud.mjs';\nconst nativeAi={classify:nativeAiModule.aiClassify,status:nativeAiModule.aiKeyStatus,save:nativeAiModule.aiKeySave,clear:nativeAiModule.aiKeyClear};"],["makeVisionGate(ai?{classify:ai.classify}:{})","makeVisionGate(ai?{classify:ai.classify,fetchImpl:nativeFetch}:{fetchImpl:nativeFetch})"],["await fetch('/api/features'","await nativeFetch('/api/features'"]]);
await edit('google-records.mjs',[["const DRIVE=","import {nativeFetch} from './native-cloud.mjs';\nconst DRIVE="],["fetchImpl=fetch","fetchImpl=nativeFetch"]]);
