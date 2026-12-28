'use strict';
const {ipcRenderer}=require('electron');
let rec,stream;
const fail=e=>ipcRenderer.send('maria-rec','fail',String(e?.message||e));
document.addEventListener('maria-arm',async()=>{
  try{
    stream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:30},audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,suppressLocalAudioPlayback:false}});
    rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:8e6});
    let tail=Promise.resolve();
    rec.ondataavailable=e=>{tail=tail.then(async()=>{if(e.data.size)ipcRenderer.send('maria-rec','chunk',new Uint8Array(await e.data.arrayBuffer()))})};
    rec.onstart=()=>ipcRenderer.send('maria-rec','started');
    rec.onstop=()=>tail.then(()=>{stream.getTracks().forEach(t=>t.stop());ipcRenderer.send('maria-rec','stopped')});
    rec.onerror=e=>fail(e.error);
    ipcRenderer.send('maria-rec','ready');
  }catch(e){fail(e)}
});
ipcRenderer.on('maria-rec',(_e,c)=>{try{c==='start'?rec.start(500):rec.stop()}catch(e){fail(e)}});
