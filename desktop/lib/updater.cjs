'use strict';
// Оновлення однією кнопкою: останній реліз на GitHub -> перевірка контрольної суми -> тихе встановлення -> програма відкривається знову.
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {download,web}=require('./components.cjs');
const newer=(a,b)=>{const p=v=>String(v).replace(/^v/,'').split('.').map(n=>parseInt(n,10)||0),x=p(a),y=p(b);for(let i=0;i<3;i++)if((x[i]||0)!==(y[i]||0))return(x[i]||0)>(y[i]||0);return false};

/** Обирає інсталятор із відповіді GitHub; null, якщо новішого немає. */
function pick(release,repo,current){
  const version=String(release?.tag_name||'').replace(/^v/,'');
  if(!/^\d+\.\d+\.\d+$/.test(version)||!newer(version,current))return null;
  const name=`Maria-Studio-Setup-${version}.exe`,a=(release.assets||[]).find(x=>x.name===name);
  const sum=/^sha256:([a-f0-9]{64})$/.exec(a?.digest||'')?.[1];
  if(!a||!sum||a.browser_download_url!==`https://github.com/${repo}/releases/download/v${version}/${name}`)throw Error('Нова версія ще готується. Спробуй за кілька хвилин.');
  return{version,url:a.browser_download_url,sum};
}
class Updater{
  constructor({repo,version,dir,emit,quit}){Object.assign(this,{repo,version,dir,emit,quit});this.found=null;this.job=null}
  async check(){
    let r;
    try{r=await web(`https://api.github.com/repos/${this.repo}/releases/latest`,{headers:{'User-Agent':'Maria-Studio',Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(15000)})}
    catch{throw Error('Немає зв\'язку. Спробуй пізніше.')}
    if(r.status===404)throw Error('Оновлення поки недоступні: сховище програми закрите.');
    if(!r.ok)throw Error('Не вдалося перевірити оновлення. Спробуй пізніше.');
    this.found=pick(await r.json(),this.repo,this.version);
    return{available:!!this.found,version:this.found?.version||this.version};
  }
  install(){return this.job=this.job||this._install().finally(()=>{this.job=null})}
  async _install(){
    if(process.platform!=='win32')throw Error('Оновлення працює лише на Windows.');
    if(!this.found&&!(await this.check()).available)return false;
    const{url,sum,version}=this.found,file=path.join(this.dir,`Maria-Studio-Setup-${version}.exe`);
    fs.rmSync(this.dir,{recursive:true,force:true});
    this.emit({type:'update',version,progress:0});
    await download(url,file,{check:{algo:'sha256',enc:'hex',sum},onProgress:p=>this.emit({type:'update',version,progress:p})});
    this.emit({type:'update',version,progress:100});
    await new Promise((ok,no)=>{const p=spawn(file,['/S'],{detached:true,stdio:'ignore'});p.once('error',()=>no(Error('Не вдалося запустити оновлення.')));p.once('spawn',()=>{p.unref();ok()})});
    this.quit();
    return true;
  }
}
module.exports={Updater,pick,newer};
