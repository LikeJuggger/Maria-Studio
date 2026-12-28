'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {run}=require('./components.cjs');

class Media{
  /** fork: (файл) -> процес із postMessage/on('message') */
  constructor({components,fork,emit}){Object.assign(this,{components,fork,emit});this.seq=1;this.jobs=new Map();this.worker=null}
  async ff(args){
    const bin=await this.components.ffmpeg(),r=await run(bin,['-hide_banner','-nostdin','-y',...args]);
    return r;
  }
  async must(args,msg){const r=await this.ff(args);if(r.code!==0)throw Error(msg||'Не вдалося обробити відео.');return r}
  async probe(file){
    const e=(await this.ff(['-i',file])).err;
    const d=/Duration: (\d+):(\d+):([\d.]+)/.exec(e),v=/Video:.*?(\d{2,5})x(\d{2,5})/.exec(e);
    return{duration:d?+d[1]*3600+ +d[2]*60+ +d[3]:0,width:v?+v[1]:0,height:v?+v[2]:0,audio:/Audio:/.test(e),video:!!v};
  }
  /** Перетворює будь-яке відео на mp4, що грає в програмі; crop – частки кадру. */
  async normalize(src,out,{crop,start=0,duration}={}){
    const vf=[];
    if(crop)vf.push(`crop=trunc(iw*${crop.w.toFixed(5)}/2)*2:trunc(ih*${crop.h.toFixed(5)}/2)*2:trunc(iw*${crop.x.toFixed(5)}):trunc(ih*${crop.y.toFixed(5)})`);
    vf.push("scale='min(1080,iw)':-2",'fps=30','format=yuv420p');
    await this.must(['-i',src,...(start?['-ss',String(start)]:[]),...(duration?['-t',String(duration)]:[]),'-map','0:v:0','-map','0:a:0?','-vf',vf.join(','),'-c:v','libx264','-preset','veryfast','-crf','22','-c:a','aac','-movflags','+faststart',out]);
    return out;
  }
  /** Кадри для ШІ: перші 3 секунди густо, решта рівномірно, по 12 на аркуш. */
  async sheets(file,dir,duration){
    fs.mkdirSync(dir,{recursive:true});
    const head=Math.min(3,duration||3),rest=Math.max(0,(duration||0)-3),out=[];
    const tile=async(name,ss,len,fps)=>{
      const pattern=path.join(dir,name+'-%d.jpg');
      await this.must(['-ss',String(ss),'-t',String(len),'-i',file,'-vf',`fps=${fps},scale=360:640:force_original_aspect_ratio=decrease,pad=360:640:(ow-iw)/2:(oh-ih)/2,tile=4x3`,'-q:v','4',pattern],'Не вдалося дістати кадри з відео.');
      for(let i=1;fs.existsSync(path.join(dir,`${name}-${i}.jpg`))&&i<=4;i++){
        const step=1/fps,from=ss+(i-1)*12*step;
        out.push({file:path.join(dir,`${name}-${i}.jpg`),note:`Аркуш ${out.length+1}: 12 кадрів зліва направо, зверху вниз, від ${from.toFixed(1)} с, крок ${step.toFixed(2)} с (порожні клітинки = кінець відео)`});
      }
    };
    await tile('start',0,head,4);
    if(rest>.5)await tile('rest',3,rest,Math.min(2,36/rest));
    return out;
  }
  async cuts(file){
    const r=await this.ff(['-i',file,'-vf',"select='gt(scene,0.3)',showinfo",'-an','-f','null','-']);
    return[...r.err.matchAll(/pts_time:([\d.]+)/g)].map(m=>+m[1]).slice(0,200);
  }
  async transcribe(file,{language}={}){
    const model=await this.components.speechModel(p=>this.emit({type:'speech',status:'downloading',progress:p,error:null}));
    this.emit({type:'speech',status:'working',progress:null,error:null});
    const pcm=file+'.'+Date.now()+'.pcm';
    try{
      await this.must(['-i',file,'-vn','-ac','1','-ar','16000','-f','s16le',pcm],'Не вдалося прочитати звук.');
      if(fs.statSync(pcm).size<16000)return{language:null,segments:[]};
      const r=await this._ask({model,pcm,language});
      this.emit({type:'speech',status:'ready',progress:null,error:null});
      return r;
    }catch(e){this.emit({type:'speech',status:'error',progress:null,error:e.message});throw e}
    finally{fs.rmSync(pcm,{force:true})}
  }
  _ask(msg){
    if(!this.worker){
      const w=this.worker=this.fork(path.join(__dirname,'speech-worker.cjs'));
      w.on('message',m=>{const j=this.jobs.get(m.id);if(!j)return;if(m.progress!==undefined)return void this.emit({type:'speech',status:'working',progress:Math.round(m.progress),error:null});this.jobs.delete(m.id);m.error?j.no(Error('Не вдалося розпізнати мову. '+m.error)):j.ok(m.result)});
      w.on('exit',()=>{if(this.worker===w)this.worker=null;for(const j of this.jobs.values())j.no(Error('Розпізнавання мови зупинилося. Спробуй ще раз.'));this.jobs.clear()});
    }
    const id=this.seq++;
    return new Promise((ok,no)=>{this.jobs.set(id,{ok,no});this.worker.postMessage({id,...msg})});
  }
  stop(){this.worker?.kill();this.worker=null}
}
module.exports={Media};
