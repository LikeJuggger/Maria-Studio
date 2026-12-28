'use strict';
// Читає відкриті сторінки так, як їх бачить гість: одне приховане вікно, по одній сторінці, з паузами, без входу.
const {BrowserWindow,session}=require('electron');
const fs=require('node:fs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const POPULAR=`(()=>{const m=new Map();const walk=(x,d)=>{if(!x||typeof x!=='object'||d>70)return;if(typeof x.code==='string'&&typeof x.play_count==='number'&&x.user?.username)m.set(x.code,{code:x.code,views:x.play_count,author:x.user.username,caption:x.caption?.text||'',image:x.display_uri||null});for(const k in x)walk(x[k],d+1)};for(const s of document.querySelectorAll('script[type="application/json"]'))if(s.textContent.includes('play_count'))try{walk(JSON.parse(s.textContent),0)}catch{}return{reels:[...m.values()],related:[...document.querySelectorAll('a[href*="/popular/"]')].map(a=>a.innerText.trim()).filter(Boolean).slice(0,30),ready:document.readyState==='complete'}})()`;
const FOLLOWERS=`(()=>{const c=document.querySelector('meta[property="og:description"],meta[name="description"]')?.content||'';let n=null;for(const s of document.querySelectorAll('script[type="application/json"]')){const m=/"follower_count":(\\d+)/.exec(s.textContent);if(m){n=+m[1];break}}return{n,text:c,ready:document.readyState==='complete'}})()`;
const SEARCH=`(()=>{const t=document.body?.innerText||'';const rows=[...document.querySelectorAll('table')].map(b=>[...b.querySelectorAll('tbody tr')].map(r=>[...r.cells].map(c=>c.innerText.trim())));const best=rows.filter(r=>r.length>=30&&r.every(c=>c.length===2&&/^(<\\s*)?\\d+$/.test(c[1]))).sort((a,b)=>b.length-a.length)[0];const w=[...document.querySelectorAll('.fe-related-queries .label-text, [widget*="RELATED_QUERIES"] .label-text')].map(e=>e.innerText.trim()).slice(0,6);return{points:best?best.map(c=>parseInt(c[1].replace(/\\D/g,''))||0):null,rising:w,limited:/429|unusual traffic/i.test(document.title+t.slice(0,300))}})()`;
function countFrom(text){
  const m=/^([\d.,\s\u00a0]+)\s*(K|M|тыс\.?|тис\.?|млн\.?)?\s*(?:Followers|подписчик|підписник|читач|стеж)/i.exec(text||'');if(!m)return null;
  const mult=/^(k|т)/i.test(m[2]||'')?1e3:/^m|^млн/i.test(m[2]||'')?1e6:1;
  const s=m[1].replace(/[\s\u00a0]/g,''),n=mult>1?parseFloat(s.replace(',','.')):parseInt(s.replace(/[.,]/g,''),10);
  return n>0?Math.round(n*mult):null;
}
class Pages{
  constructor(){this.pause=2000;this.win=null}
  _open(){
    if(this.win&&!this.win.isDestroyed())return this.win;
    this.ses=session.fromPartition('trends-'+Date.now());this.ses.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
    const w=this.win=new BrowserWindow({show:false,width:1180,height:860,webPreferences:{session:this.ses,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
    w.webContents.setAudioMuted(true);w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    return w;
  }
  /** Відкриває адресу й чекає, поки test(дані) стане правдою; повертає останні дані. */
  async _read(url,code,test,signal,timeout=12000){
    const w=this._open(),wc=w.webContents;let status=0;
    const nav=(_e,_u,s)=>{status=s};wc.on('did-navigate',nav);
    try{
      let failed=false;wc.loadURL(url).catch(e=>{if(e.code!=='ERR_ABORTED')failed=true});
      const t0=Date.now();let v=null,full=0;
      for(;;){
        await sleep(300);signal.throwIfAborted();if(w.isDestroyed())throw Error('stop');
        if(status){v=await wc.executeJavaScript(code).catch(()=>null);if(v&&test(v))break}
        if(v?.ready){full=full||Date.now();if(Date.now()-full>2500)break}
        if(failed||Date.now()-t0>timeout)break;
      }
      const at=w.isDestroyed()?'':wc.getURL();
      return{v,status,failed,login:/\/(accounts\/login|login|challenge)/.test(new URL(at||'about:blank').pathname)};
    }finally{if(!w.isDestroyed())wc.off('did-navigate',nav)}
  }
  async popular(slug,signal){
    const r=await this._read('https://www.instagram.com/popular/'+encodeURIComponent(slug)+'/',POPULAR,v=>v.reels.length>0,signal);
    if(r.failed&&!r.status)throw Error('Немає зв\'язку з Instagram. Перевір інтернет і спробуй ще раз.');
    return{reels:r.v?.reels||[],related:r.v?.related||[],wall:r.login||r.status===429||r.status===401};
  }
  async followers(name,signal){
    if(!/^[\w.]{1,40}$/.test(name))return null;
    const r=await this._read('https://www.instagram.com/'+name+'/',FOLLOWERS,v=>v.n!==null||!!countFrom(v.text),signal,8000);
    if(r.login||r.status===429)return'wall';
    return r.v?.n??countFrom(r.v?.text);
  }
  async search(q,signal){
    const r=await this._read('https://trends.google.com/trends/explore?date=today%203-m&geo=UA&hl=uk&q='+encodeURIComponent(q),SEARCH,v=>!!v.points||v.limited,signal,15000).catch(e=>{signal.throwIfAborted();return null});
    return r?.v?.points?{points:r.v.points.slice(-92),rising:r.v.rising}:null;
  }
  async image(url,to,signal){
    const u=new URL(url);if(u.protocol!=='https:'||!/(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(u.hostname))return;
    this._open();const r=await this.ses.fetch(u.href,{signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])});
    if(!r.ok||!/^image\//.test(r.headers.get('content-type')||''))return;
    const b=Buffer.from(await r.arrayBuffer());if(b.length<5e6)fs.writeFileSync(to,b);
  }
  close(){if(this.win&&!this.win.isDestroyed())this.win.destroy();this.win=null;this.ses?.clearStorageData().catch(()=>{})}
}
module.exports={Pages,countFrom};
