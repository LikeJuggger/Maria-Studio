'use strict';
const {contextBridge,ipcRenderer,webUtils}=require('electron');
const call=name=>async(...a)=>{const r=await ipcRenderer.invoke('maria',name,...a);if(r.error)throw new Error(r.error);return r.value};
const names=['getState','getChat','createChat','renameChat','deleteChat','send','stop','answerApproval','connect','disconnect','pickFiles','startReel','reelRetry','reelAttach','transcribeVoice','openFile','showInFolder','saveAs','listMemory','saveMemory','deleteMemory','getPlan','savePlan','saveSettings','backup','openWorkspace','checkUpdate','installUpdate','getTrends','setTrendTopics','setTrendAuto','runTrends','stopTrends','trendHide','trendPlan','trendMake'];
const api=Object.fromEntries(names.map(n=>[n,call(n)]));
api.importFiles=async files=>{
  const out=[];
  for(const f of files){
    const p=webUtils.getPathForFile(f);   // порожньо для картинки з буфера
    out.push(p?await call('importPath')(p):await call('importData')(f.name||'image.png',await f.arrayBuffer()));
  }
  return out;
};
api.onEvent=cb=>{const l=(_e,m)=>cb(m);ipcRenderer.on('maria-event',l);return()=>ipcRenderer.removeListener('maria-event',l)};
contextBridge.exposeInMainWorld('maria',Object.freeze(api));
