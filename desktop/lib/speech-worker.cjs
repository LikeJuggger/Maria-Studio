'use strict';
// Окремий процес: розпізнавання мови на комп'ютері Марії, запис нікуди не надсилається.
const fs=require('node:fs');
let ctx=null,loaded='';
process.parentPort.on('message',async({data:{id,model,pcm,language}})=>{
  try{
    const{initWhisper}=require('@fugood/whisper.node');
    if(loaded!==model){await ctx?.release();ctx=await initWhisper({filePath:model,useGpu:false});loaded=model}
    const{promise}=ctx.transcribeData(fs.readFileSync(pcm),{language:language||'auto',maxThreads:Math.max(2,Math.min(8,require('node:os').cpus().length-1)),onProgress:p=>process.parentPort.postMessage({id,progress:p})});
    const r=await promise;
    process.parentPort.postMessage({id,result:{language:r.language,segments:r.segments.filter(s=>!(s.noSpeechProb>.8)).map(s=>({t:s.t0/1000,text:s.text.trim()})).filter(s=>s.text)}});
  }catch(e){process.parentPort.postMessage({id,error:e.message})}
});
