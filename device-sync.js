/* Shared GitHub Pages sync engine. Credentials are held in memory only. */
(() => {
'use strict';
const a=window.syncAdapter, INLINE=24*1024*1024, MAX=96*1024*1024, CHUNK=4*1024*1024, path=a.id+'/data.json', prefix='personalSync.v1.'+a.id+'.';
const $=id=>document.getElementById('ds-'+id);
let conn=null, busy=false, conflict=null, retryAt=0, pointer=new Set();
const utf=s=>new TextEncoder().encode(s);
const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
const hash=s=>digest(utf(s));
const encode=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);};
const decode=s=>{const raw=atob(s.replace(/\s/g,'')),b=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)b[i]=raw.charCodeAt(i);return b;};
const status=s=>{$('status').textContent=s;document.querySelectorAll('.ds-open').forEach(b=>{b.textContent='Device Sync'+(conflict?' (!)':conn?' •':'');b.title=s;});};
function setBusy(v){busy=v;for(const id of ['connect','disconnect','now','local','remote','upload','download','backup','restore','sm-backup','sm-retry']){const el=$(id)||document.getElementById(id);if(el)el.disabled=v;}if(!v)$('progress').hidden=true;}
function setConflict(v){conflict=v;$('conflict').hidden=!v;}
function progress(done,total){const bar=$('progress');bar.hidden=false;bar.max=Math.max(1,total);bar.value=done;}
const key=()=>prefix+conn.repo.toLowerCase();
function last(){try{return JSON.parse(localStorage.getItem(key())||'null');}catch{return null;}}
function remember(sha,h){try{localStorage.setItem(key(),JSON.stringify({sha,hash:h,at:new Date().toISOString()}));}catch{status('Synced, but local sync history could not be saved.');return false;}showLast();return true;}
function showLast(){const l=conn&&last();$('last').textContent=l?.at?'Last successful sync: '+new Date(l.at).toLocaleString():'';}
async function req(p,{method='GET',body,missing=false,accept='application/vnd.github+json'}={}){
 const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),60000);let r;
 try{r=await fetch('https://api.github.com/repos/'+conn.repo+p,{method,headers:{Accept:accept,Authorization:'Bearer '+conn.token,'X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});
 if(r.status===404&&missing)return null;
 if(!r.ok){if(r.status===403||r.status===429){retryAt=Date.now()+Math.max(60000,Number(r.headers.get('Retry-After')||0)*1000);throw Error('GitHub denied access or is rate limiting. Check Contents permissions and try later.');}if(r.status===401)throw Error('Token expired or invalid. Disconnect and enter a valid token.');if(r.status===409||r.status===422)throw Error('GitHub rejected the write (possibly another device saved first). Sync again; no local data was replaced.');if(r.status===404)throw Error('Repository not found or token lacks access.');throw Error('GitHub request failed (HTTP '+r.status+').');}return await r.json();}finally{clearTimeout(timer);}
}
async function verify(){const repo=await req('');if(repo.private!==true||repo.has_pages!==false)throw Error('Choose a PRIVATE data repository with GitHub Pages disabled.');if(!repo.default_branch)throw Error('Initialize the repository with a README first.');if(conn.branch&&conn.branch!==repo.default_branch)throw Error('Default branch changed. Disconnect and reconnect.');conn.branch=repo.default_branch;}
async function meta(){const m=await req('/contents/'+path+'?ref='+encodeURIComponent(conn.branch),{missing:true,accept:'application/vnd.github.object+json'});if(m&&(m.type!=='file'||!m.sha))throw Error('Invalid shared file.');return m;}
function validate(s){if(s?.version!==1||s.app!==a.id)throw Error('This backup belongs to a different app or is damaged.');a.validate(s.data);return s.data;}
async function readBytes(m,limit){
 if(!m||m.type!=='file'||!m.sha||!Number.isSafeInteger(m.size)||m.size<1||m.size>limit)throw Error('Invalid or oversized GitHub file.');
 const b=m.encoding==='base64'&&m.content?m:await req('/git/blobs/'+encodeURIComponent(m.sha));
 if(b.encoding!=='base64'||!b.content)throw Error('GitHub did not return readable data.');
 const bytes=decode(b.content);if(bytes.length!==m.size)throw Error('GitHub file size mismatch.');return bytes;
}
const chunkPath=h=>a.id+'/chunks/'+h+'.bin';
const hex=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
const chunkMeta=h=>req('/contents/'+chunkPath(h)+'?ref='+encodeURIComponent(conn.branch),{missing:true,accept:'application/vnd.github.object+json'});
async function read(m){
 if(!m)throw Error('No shared copy exists. Upload from the device with your complete book first.');
 const root=JSON.parse(new TextDecoder().decode(await readBytes(m,INLINE)));
 if(root?.version!==2)return validate(root);
 if(root.app!==a.id||root.format!=='chunked-json-v1'||!Number.isSafeInteger(root.size)||root.size<=INLINE||root.size>MAX||!hex(root.hash)||!Array.isArray(root.chunks)||root.chunks.length!==Math.ceil(root.size/CHUNK))throw Error('Invalid large-book manifest.');
 const bytes=new Uint8Array(root.size);let offset=0;
 for(const [i,c] of root.chunks.entries()){
  if(!c||!hex(c.hash)||c.size!==Math.min(CHUNK,root.size-offset))throw Error('Invalid book chunk.');
  status('Downloading book data '+(i+1)+' / '+root.chunks.length+'…');progress(i,root.chunks.length);
  const part=await readBytes(await chunkMeta(c.hash),CHUNK);
  if(part.length!==c.size||await digest(part)!==c.hash)throw Error('Book chunk failed verification. Local data unchanged.');
  bytes.set(part,offset);offset+=part.length;progress(i+1,root.chunks.length);
 }
 if(await digest(bytes)!==root.hash)throw Error('Book checksum mismatch. Local data unchanged.');
 return validate(JSON.parse(new TextDecoder().decode(bytes)));
}
function pack(data){a.validate(data);return utf(canonical({version:1,app:a.id,data}));}
async function prepareUpload(bytes){
 if(bytes.length>MAX)throw Error('Book exceeds the 96 MiB sync limit. Local backups remain available.');
 if(bytes.length<=INLINE)return bytes;
 const chunks=[],total=Math.ceil(bytes.length/CHUNK);
 for(let offset=0;offset<bytes.length;offset+=CHUNK){
  const part=bytes.subarray(offset,offset+CHUNK),h=await digest(part);
  status('Uploading book data '+(chunks.length+1)+' / '+total+'…');progress(chunks.length,total);
  let m=await chunkMeta(h);
  if(!m){try{await req('/contents/'+chunkPath(h),{method:'PUT',body:{message:'Store sticker book chunk',content:encode(part),branch:conn.branch}});}catch(e){m=await chunkMeta(h);if(!m)throw e;}}
  if(m&&await digest(await readBytes(m,CHUNK))!==h)throw Error('Existing GitHub chunk failed verification.');
  chunks.push({hash:h,size:part.length});progress(chunks.length,total);
 }
 return utf(JSON.stringify({version:2,app:a.id,format:'chunked-json-v1',size:bytes.length,hash:await digest(bytes),chunks}));
}
async function snap(){const data=await a.snapshot();a.validate(data);return {data,raw:canonical(data)};}
async function unchanged(s){if((await snap()).raw!==s.raw)throw Error('Local content changed during sync. Please try again.');}
async function push(m,s,h){await verify();await unchanged(s);const bytes=await prepareUpload(pack(s.data));await unchanged(s);status('Publishing book changes…');const body={message:'Save '+a.id+' snapshot',content:encode(bytes),branch:conn.branch};if(m)body.sha=m.sha;const r=await req('/contents/'+path,{method:'PUT',body});if(!r.content?.sha)throw Error('GitHub did not confirm the save. Sync again.');setConflict(null);if(remember(r.content.sha,h))status('Synced to GitHub.');}
async function pull(m,s,data,manual){if(!manual&&blocked())throw Error('New shared version available. Finish editing, then Sync Now.');await unchanged(s);if(!manual&&blocked())throw Error('Finish editing before downloading changes.');status('Saving book to device storage…');await a.apply(data,s.raw,canonical);const h=await hash((await snap()).raw);setConflict(null);if(remember(m.sha,h))status('Synced from GitHub.');}
function blocked(){return pointer.size>0||a.interacting?.();}
function markConflict(m,h,message){setConflict({sha:m?.sha||null,hash:h});status(message+' Download a backup, then choose which version to keep.');}
async function sync(mode='auto'){
 if(!conn||busy)return;if(mode==='auto'&&(!$('auto').checked||document.hidden||conflict||blocked()||Date.now()<retryAt))return;
 if(!navigator.onLine){status('Offline — local editing remains available.');return;}
 setBusy(true);status('Checking shared data…');
 try{await verify();const s=await snap(),h=await hash(s.raw),m=await meta(),l=last();
 if(mode==='upload'){if(m&&m.sha===l?.sha&&h===l.hash){setConflict(null);status('Up to date — this device matches GitHub.');return;}await push(m,s,h);return;}
 if(mode==='download'){if(!m)throw Error('No GitHub copy yet. Upload from your other device first.');const data=await read(m);if(canonical(data)===s.raw){await unchanged(s);setConflict(null);remember(m.sha,h);status('Up to date — this device matches GitHub.');return;}await pull(m,s,data,true);return;}
 if(mode==='local'||mode==='remote'){
  if(!conflict||conflict.sha!==(m?.sha||null)||conflict.hash!==h){markConflict(m,h,'A version changed since the conflict was shown.');return;}
  if(mode==='local'){await push(m,s,h);return;}await pull(m,s,await read(m),true);return;
 }
 if(!m){if(l?.sha){markConflict(m,h,'The shared file is missing.');return;}await push(null,s,h);return;}
 const rc=m.sha!==l?.sha,lc=h!==l?.hash;
 if(!l||rc&&lc){const data=await read(m);await unchanged(s);if(canonical(data)===s.raw){setConflict(null);remember(m.sha,h);status('Up to date.');return;}
  if(!l&&a.empty(s.data)){await pull(m,s,data,mode!=='auto');return;}
  markConflict(m,h,!l?'This device and GitHub contain different data.':'Both devices changed since the last sync.');return;}
 if(rc){await pull(m,s,await read(m),mode!=='auto');return;}if(lc){await push(m,s,h);return;}setConflict(null);status('Up to date.');
 }catch(e){status(navigator.onLine?(e.message||'Sync failed.'):'Offline — local editing remains available.');}finally{setBusy(false);}
}
async function connect(){if(busy)return;const repo=$('repo').value.trim(),token=$('token').value.trim();if(!/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/.test(repo)||/\/\.{1,2}$/.test(repo)||!token.startsWith('github_pat_')){status('Enter username/repository and a fine-grained personal access token.');return;}if(!isSecureContext||!crypto.subtle){status('Open the HTTPS GitHub Pages site to connect.');return;}conn={repo,token};setBusy(true);try{await verify();try{localStorage.setItem(prefix+'repo',repo);}catch{}$('token').value='';$('setup').hidden=true;$('connected').hidden=false;$('account').textContent='Connected to '+repo;setConflict(null);showLast();}catch(e){conn=null;status(e.message);return;}finally{setBusy(false);}await sync('manual');}
function disconnect(){conn=null;setConflict(null);$('setup').hidden=false;$('connected').hidden=true;$('token').value='';showLast();status('Disconnected. Local data is still saved.');}
async function backup(){if(busy)return;setBusy(true);try{status('Preparing local backup…');const data=await a.snapshot();a.validate(data);const u=URL.createObjectURL(new Blob([JSON.stringify({version:1,app:a.id,data})],{type:'application/json'}));const link=document.createElement('a');link.href=u;link.download=a.id+'-backup-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);status('Backup downloaded. Keep it private.');}catch(e){status(e.message);}finally{setBusy(false);}}
async function restore(file){if(!file||busy)return;if(!confirm('Replace this device’s data with the backup? Download a current backup first if needed.'))return;setBusy(true);try{const s=await snap(),data=validate(JSON.parse(await file.text()));await unchanged(s);status('Saving book to device storage…');await a.apply(data,s.raw,canonical);$('auto').checked=false;setConflict(null);status('Backup restored locally. Automatic sync is paused.');}catch(e){status(e.message);}finally{setBusy(false);}}
const dialog=document.createElement('dialog');dialog.id='ds-dialog';dialog.setAttribute('aria-label','Device Synchronization');dialog.innerHTML=`<div class="ds-head"><h2>Device Synchronization</h2><button id="ds-close" type="button" aria-label="Close">×</button></div><p>Use the same private GitHub data repository on your devices.</p><div id="ds-setup"><label>Private GitHub repository<input id="ds-repo" placeholder="username/website-apps-data" autocomplete="off" autocapitalize="none" spellcheck="false"></label><label>GitHub access token<input id="ds-token" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="github_pat_…"></label><button id="ds-connect" type="button">Connect</button></div><div id="ds-connected" hidden><p id="ds-account"></p><label class="ds-check"><input id="ds-auto" type="checkbox" checked> Automatic sync (15 seconds)</label><div class="ds-grid"><button id="ds-now" type="button">Sync Now</button><button id="ds-disconnect" type="button">Disconnect</button></div><div class="ds-grid ds-direction"><button id="ds-upload" type="button">Upload This Device</button><button id="ds-download" type="button">Download GitHub Copy</button></div><div id="ds-conflict" hidden><p>Two versions exist. Back up first. Choosing a version replaces the other copy.</p><div class="ds-grid"><button id="ds-local" type="button">Keep this device</button><button id="ds-remote" type="button">Use GitHub copy</button></div></div></div><div class="ds-grid"><button id="ds-backup" type="button">Download Local Backup</button><button id="ds-restore" type="button">Restore Backup</button></div><input id="ds-file" type="file" accept=".json,application/json" hidden><progress id="ds-progress" max="1" value="0" hidden aria-label="Sync progress"></progress><p id="ds-status" role="status" aria-live="polite">Not connected. Local saving still works.</p><p id="ds-last"></p><small>Token is never saved permanently. Reconnect after a reload. Keep your repository private. Back up both devices first. Upload from the device with the correct book, then download on the other device. Sync limit: 96 MiB of serialized content; local backups are not subject to that sync limit. Update both devices before syncing.</small>`;document.body.append(dialog);
try{$('repo').value=localStorage.getItem(prefix+'repo')||'';}catch{}
document.querySelectorAll('.ds-open').forEach(b=>b.onclick=()=>{if(!dialog.open)dialog.showModal();});$('close').onclick=()=>dialog.close();$('connect').onclick=connect;$('disconnect').onclick=disconnect;$('now').onclick=()=>sync('manual');$('upload').onclick=()=>{if(confirm('Replace the GitHub copy with this device’s book? Back up both devices first.'))sync('upload');};$('download').onclick=()=>{if(confirm('Replace this device’s book with the GitHub copy? Back up this device first.'))sync('download');};$('local').onclick=()=>{if(confirm('Replace shared data with this device’s current version?'))sync('local');};$('remote').onclick=()=>{if(confirm('Replace local data with the GitHub version?'))sync('remote');};$('backup').onclick=backup;$('restore').onclick=()=>$('file').click();$('file').onchange=e=>{const f=e.target.files[0];e.target.value='';restore(f);};$('auto').onchange=()=>{if($('auto').checked)sync('auto');};
document.addEventListener('pointerdown',e=>pointer.add(e.pointerId),true);for(const e of ['pointerup','pointercancel'])window.addEventListener(e,x=>pointer.delete(x.pointerId),true);window.addEventListener('blur',()=>pointer.clear());window.addEventListener('online',()=>sync('auto'));window.addEventListener('offline',()=>{if(conn)status('Offline — local editing remains available.');});document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync('auto');});window.addEventListener('focus',()=>sync('auto'));window.addEventListener('pageshow',()=>sync('auto'));setInterval(()=>sync('auto'),15000);
const storage=document.createElement('dialog');storage.id='storage-dialog';storage.setAttribute('aria-label','Storage Manager');storage.innerHTML=`<div class="ds-head"><h2>Storage Manager</h2><button id="sm-close" type="button" aria-label="Close">×</button></div><p><strong>Sticker Book storage:</strong> <span id="sm-type">Checking…</span></p><p id="sm-content">Checking saved content…</p><p id="sm-estimate">Checking browser storage…</p><progress id="sm-progress" max="100" value="0" aria-label="Browser storage used" hidden></progress><p id="sm-persist">Checking persistent storage…</p><p id="sm-save"></p><div class="ds-grid"><button id="sm-refresh" type="button">Refresh usage</button><button id="sm-protect" type="button">Protect storage</button><button id="sm-backup" type="button">Download all pages</button><button id="sm-retry" type="button">Retry local save</button></div><p id="sm-status" role="status" aria-live="polite"></p><small>Estimates include all apps on this website origin, not just the Sticker Book. Browser storage is separate on each device. Clearing website data may remove your book. Keep private backups.</small>`;document.body.append(storage);
const sm=id=>document.getElementById('sm-'+id);
const size=n=>n>=1073741824?(n/1073741824).toFixed(2)+' GiB':(n/1048576).toFixed(2)+' MiB';
async function refreshStorage(){
 sm('refresh').disabled=true;sm('status').textContent='Checking storage…';
 try{
  const d=await a.snapshot(),bytes=new Blob([JSON.stringify(d)]).size,items=d.pages.reduce((n,p)=>n+p.length,0);
  sm('type').textContent='IndexedDB';sm('content').textContent=d.pages.length+' pages · '+items+' stickers/text items · '+size(bytes)+' of serialized book content';
  sm('save').textContent=a.localSaveStatus();
  sm('status').textContent=bytes>MAX?'Your book exceeds the 96 MiB sync limit. Local backup is still available.':'';
 }catch(e){sm('type').textContent='Unavailable';sm('content').textContent=e.message;sm('status').textContent='Local storage could not be read.';}
 try{
  const e=await navigator.storage?.estimate?.();if(Number.isFinite(e?.usage)&&Number.isFinite(e?.quota)&&e.quota>0){sm('estimate').textContent='Browser estimate: '+size(e.usage)+' used / '+size(e.quota)+' quota ('+size(Math.max(0,e.quota-e.usage))+' estimated available)';sm('progress').hidden=false;sm('progress').value=Math.min(100,e.usage/e.quota*100);}else throw Error();
 }catch{sm('estimate').textContent='Browser storage estimate is unavailable on this device.';sm('progress').hidden=true;}
 try{const p=await navigator.storage?.persisted?.();sm('persist').textContent='Persistent storage: '+(p?'granted':'not granted or unsupported');}catch{sm('persist').textContent='Persistent storage: unavailable';}
 sm('refresh').disabled=false;
}
document.querySelectorAll('.sm-open').forEach(b=>b.onclick=()=>{if(!storage.open)storage.showModal();sm('backup').disabled=busy;sm('retry').disabled=busy;refreshStorage();});
sm('close').onclick=()=>storage.close();sm('refresh').onclick=refreshStorage;
sm('protect').onclick=async()=>{try{const granted=await navigator.storage?.persist?.();await refreshStorage();sm('status').textContent=granted?'Persistent storage granted. Keep backups anyway.':'This browser did not grant storage protection. Keep backups.';}catch{sm('status').textContent='This browser cannot request storage protection.';}};
sm('backup').onclick=async()=>{if(busy)return;await backup();sm('status').textContent=$('status').textContent;};
sm('retry').onclick=async()=>{if(busy)return;setBusy(true);try{await a.retryLocalSave();await refreshStorage();sm('status').textContent='Book saved to this device.';}catch(e){sm('status').textContent=e.message;}finally{setBusy(false);}};
})();
