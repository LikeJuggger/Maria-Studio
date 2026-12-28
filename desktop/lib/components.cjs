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

// Мережа Chromium знає системний проксі, сертифікати й сама обирає робочу адресу; вбудований fetch у Node лише запасний.
function web(url,opts,plain=false){
  let net=null;try{net=require('electron').net}catch{}
  return net?.fetch&&!plain?net.fetch(url,opts):fetch(url,opts);
}
const why=e=>e?.name==='AbortError'?'зв\'язок обірвався':[e?.message,e?.cause?.code||e?.cause?.message].filter(Boolean).join(': ');

/** Качає файл із докачуванням: до 6 спроб, кожна продовжує з місця обриву. */
async function download(url,to,{onProgress=()=>{},check,tries=6,pause=1500}={}){
  fs.mkdirSync(path.dirname(to),{recursive:true});
  const tmp=to+'.part';fs.rmSync(tmp,{force:true});
  let got=0,total=0,h=check?crypto.createHash(check.algo):null,last=null;
  for(let n=0;n<tries;n++){
    if(n)await new Promise(r=>setTimeout(r,pause*n));
    const ctl=new AbortController();let idle,fd=null;
    const alive=()=>{clearTimeout(idle);idle=setTimeout(()=>ctl.abort(),45000)};
    try{
      alive();
      const res=await web(url,{signal:ctl.signal,cache:'no-store',headers:got?{Range:`bytes=${got}-`}:{}},n%3===2);
      if(!res.ok)throw Object.assign(Error('HTTP '+res.status),{fatal:[403,404,410].includes(res.status)});
      if(got&&res.status!==206){got=0;h=check?crypto.createHash(check.algo):null}
      total=got+(Number(res.headers.get('content-length'))||0);
      fd=fs.openSync(tmp,got?'a':'w');
      for await(const c of res.body){alive();fs.writeSync(fd,c);h?.update(c);got+=c.length;if(total)onProgress(Math.min(99,Math.round(got/total*100)))}
      if(total&&got<total)throw Error('файл обірвався');
      if(check&&h.digest(check.enc)!==check.sum){got=0;h=crypto.createHash(check.algo);throw Error('файл пошкоджений')}
      fs.closeSync(fd);fd=null;fs.renameSync(tmp,to);
      return;
    }catch(e){last=e;if(e.fatal||e.code==='ENOSPC')break}
    finally{clearTimeout(idle);if(fd!==null)fs.closeSync(fd)}
  }
  fs.rmSync(tmp,{force:true});
  throw Error((last?.code==='ENOSPC'?'На диску закінчилось місце.':'Не вдалося завантажити потрібний файл. Перевір інтернет і спробуй ще раз.')+' ('+why(last)+')');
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
module.exports={Components,run,download,web};
