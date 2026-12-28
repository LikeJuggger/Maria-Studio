'use strict';
// Доставляє інструменти на комп'ютер при першій потребі. Кожен файл із фіксованою версією й контрольною сумою.
// Codex (Apache-2.0) – двигун ChatGPT; Claude Code ставить офіційний інсталятор Anthropic; FFmpeg – відео і звук; Whisper – розпізнавання мови.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const WIN=process.platform==='win32';

const PACKS={
  codex:WIN
    ?{ver:'0.180.0',url:'https://registry.npmjs.org/@openai/codex/-/codex-0.180.0-win32-x64.tgz',algo:'sha512',enc:'base64',sum:'d2lvL89PG2IqUOoF66EeGOUP9swhXcXDrjcEUqf0oEwa6jUWbGGpi6pnZWugr4UsqsHNcPgMlA5JnHINRH6g0Q=='}
    :null,
  ffmpeg:WIN
    ?{ver:'0.8.2',url:'https://files.pythonhosted.org/packages/d9/07/73b19acba7237928a8199c5526d9370b842bf51db457c4cbe835d7d2b9cd/imageio_ffmpeg-0.8.2-py3-none-win_amd64.whl',algo:'sha256',enc:'hex',sum:'c5d528e1daa9c17c71d7a600c31e1a0983ca739a20dd014159b2b7431b0b1ea7'}
    :null
};
const MODEL={name:'ggml-large-v3-turbo-q5_0.bin',url:'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin',min:500e6};

async function download(url,to,{onProgress=()=>{},check}={}){
  fs.mkdirSync(path.dirname(to),{recursive:true});
  const tmp=to+'.part';
  let res;
  const ctl=new AbortController();let idle;
  const alive=()=>{clearTimeout(idle);idle=setTimeout(()=>ctl.abort(),60000)};
  try{
    alive();
    res=await fetch(url,{signal:ctl.signal});
    if(!res.ok)throw Error('HTTP '+res.status);
    const total=Number(res.headers.get('content-length'))||0,h=check?crypto.createHash(check.algo):null;
    const out=fs.createWriteStream(tmp);let got=0;
    const failed=new Promise((_,no)=>out.on('error',no));failed.catch(()=>{});
    for await(const c of res.body){
      alive();got+=c.length;h?.update(c);
      if(!out.write(c))await Promise.race([new Promise(r=>out.once('drain',r)),failed]);
      if(total)onProgress(Math.min(99,Math.round(got/total*100)));
    }
    await Promise.race([new Promise(r=>out.end(r)),failed]);
    if(total&&got!==total)throw Error('неповний файл');
    if(check&&h.digest(check.enc)!==check.sum)throw Error('файл пошкоджений');
    fs.renameSync(tmp,to);
  }catch(err){
    fs.rmSync(tmp,{force:true});
    throw Error('Не вдалося завантажити потрібний файл. Перевір інтернет і спробуй ще раз. ('+(err.name==='AbortError'?'зв\'язок обірвався':err.message)+')');
  }finally{clearTimeout(idle)}
}
function run(cmd,args,opts={}){
  return new Promise((ok,no)=>{
    const p=spawn(cmd,args,{windowsHide:true,...opts});let out='',err='';
    p.stdout?.on('data',d=>{out+=d});p.stderr?.on('data',d=>{err=(err+d).slice(-20000)});
    p.on('error',no);p.on('close',code=>ok({code,out,err}));
  });
}
function find(dir,name,depth=6){
  if(depth<0)return null;
  let l;try{l=fs.readdirSync(dir,{withFileTypes:true})}catch{return null}
  const hit=l.find(e=>e.isFile()&&(typeof name==='string'?e.name===name:name.test(e.name)));
  if(hit)return path.join(dir,hit.name);
  for(const e of l)if(e.isDirectory()){const r=find(path.join(dir,e.name),name,depth-1);if(r)return r}
  return null;
}
const which=async name=>{
  const r=await run(WIN?'where.exe':'which',[name]).catch(()=>null);
  return r?.code===0?r.out.split(/\r?\n/).map(s=>s.trim()).find(s=>s&&(!WIN||/\.exe$/i.test(s)))||null:null;
};

class Components{
  constructor(dir){this.dir=dir;this.jobs=new Map();fs.mkdirSync(dir,{recursive:true})}
  _once(key,fn){if(!this.jobs.has(key))this.jobs.set(key,fn().finally(()=>this.jobs.delete(key)));return this.jobs.get(key)}
  async _pack(key,exe,onProgress){
    const p=PACKS[key],dir=path.join(this.dir,key+'-'+(p?.ver||'dev'));
    const have=find(dir,exe);if(have&&fs.existsSync(path.join(dir,'.ok')))return have;
    if(!p)throw Error('Ця програма поки працює лише на Windows.');
    return this._once(key,async()=>{
      const arc=path.join(this.dir,key+(p.url.endsWith('.whl')?'.zip':'.tgz')),tmp=dir+'.new';
      await download(p.url,arc,{onProgress,check:p});
      fs.rmSync(tmp,{recursive:true,force:true});fs.mkdirSync(tmp,{recursive:true});
      // tar є в кожній Windows 10/11 і розпаковує обидва формати.
      const r=await run(path.join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'),['-xf',arc,'-C',tmp]);
      fs.rmSync(arc,{force:true});
      if(r.code!==0)throw Error('Не вдалося розпакувати файли. Перевір, чи є вільне місце на диску.');
      fs.writeFileSync(path.join(tmp,'.ok'),'');
      fs.rmSync(dir,{recursive:true,force:true});fs.renameSync(tmp,dir);
      const f=find(dir,exe);if(!f)throw Error('У завантаженому файлі бракує потрібної програми.');
      return f;
    });
  }
  async codex(onProgress){
    if(process.env.MARIA_CODEX)return process.env.MARIA_CODEX;
    return this._pack('codex',WIN?'codex.exe':'codex',onProgress);
  }
  codexInstalled(){return!!process.env.MARIA_CODEX||!!(PACKS.codex&&fs.existsSync(path.join(this.dir,'codex-'+PACKS.codex.ver,'.ok')))}
  /** Повертає папку, де лежить команда ffmpeg. */
  async ffmpeg(onProgress){
    if(!WIN){const f=await which('ffmpeg');if(!f)throw Error('Немає ffmpeg.');return f}
    const bin=path.join(this.dir,'bin','ffmpeg.exe');
    if(fs.existsSync(bin))return bin;
    const src=await this._pack('ffmpeg',/^ffmpeg.*\.exe$/i,onProgress);
    fs.mkdirSync(path.dirname(bin),{recursive:true});fs.copyFileSync(src,bin);
    return bin;
  }
  async claudePath(){
    if(process.env.MARIA_CLAUDE)return process.env.MARIA_CLAUDE;
    const f=path.join(os.homedir(),'.local','bin',WIN?'claude.exe':'claude');
    return fs.existsSync(f)?f:which(WIN?'claude.exe':'claude');
  }
  async claude(){
    const have=await this.claudePath();if(have)return have;
    if(!WIN)throw Error('Claude Code не встановлено.');
    return this._once('claude',async()=>{
      // Чужий PSModulePath (напр. від PowerShell 7) ламає вбудовані команди Windows PowerShell, на які спирається інсталятор.
      const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>k.toUpperCase()!=='PSMODULEPATH'));
      const r=await run(path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-ExecutionPolicy','Bypass','-Command',"[Net.ServicePointManager]::SecurityProtocol='Tls12'; $ProgressPreference='SilentlyContinue'; irm https://claude.ai/install.ps1 | iex"],{env});
      const f=await this.claudePath();
      if(!f)throw Error('Claude не встановився. Перевір інтернет і спробуй ще раз.'+(r.err?' ('+r.err.trim().split('\n')[0].slice(0,200)+')':''));
      return f;
    });
  }
  async speechModel(onProgress){
    if(process.env.MARIA_WHISPER)return process.env.MARIA_WHISPER;
    const f=path.join(this.dir,'speech',MODEL.name);
    if(fs.existsSync(f)&&fs.statSync(f).size>MODEL.min)return f;
    return this._once('speech',async()=>{await download(MODEL.url,f,{onProgress});if(fs.statSync(f).size<MODEL.min){fs.rmSync(f);throw Error('Файл розпізнавання мови завантажився не повністю. Спробуй ще раз.')}return f});
  }
}
module.exports={Components,run,download};
