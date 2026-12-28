'use strict';
// Читає відкриті сторінки так, як їх бачить гість: одне приховане вікно, по одній сторінці, з паузами, без входу.
const {BrowserWindow,session}=require('electron');
const fs=require('node:fs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const POPULAR=`(()=>{const m=new Map();const walk=(x,d)=>{if(!x||typeof x!=='object'||d>70)return;if(typeof x.code==='string'&&typeof x.play_count==='number'&&x.user?.username)m.set(x.code,{code:x.code,views:x.play_count,author:x.user.username,caption:x.caption?.text||'',image:x.display_uri||null});for(const k in x)walk(x[k],d+1)};for(const s of document.querySelectorAll('script[type="application/json"]'))if(s.textContent.includes('play_count'))try{walk(JSON.parse(s.textContent),0)}catch{}return{reels:[...m.values()],related:[...document.querySelectorAll('a[href*="/popular/"]')].map(a=>a.innerText.trim()).filter(Boolean).slice(0,30),ready:document.readyState==='complete'}})()`;
const FOLLOWERS=`(()=>{const c=document.querySelector('meta[property="og:description"],meta[name="description"]')?.content||'';let n=null;for(const s of document.querySelectorAll('script[type="application/json"]')){const m=/"follower_count":(\\d+)/.exec(s.textContent);if(m){n=+m[1];break}}return{n,text:c,ready:document.readyState==='complete'}})()`;
const SEARCH=`(()=>{const t=document.body?.innerText||'';const rows=[...document.querySelectorAll('table')].map(b=>[...b.querySelectorAll('tbody tr')].map(r=>[...r.cells].map(c=>c.innerText.trim())));const best=rows.filter(r=>r.length>=30&&r.every(c=>c.length===2&&/^(<\\s*)?\\d+$/.test(c[1]))).sort((a,b)=>b.length-a.length)[0]||(l=>l.length>=30?l.map(x=>x.split('\\t')):null)(t.split('\\n').filter(x=>/^[^\\t]+\\t(<\\s*)?\\d+$/.test(x)));const w=[...document.querySelectorAll('.fe-related-queries .label-text, [widget*="RELATED_QUERIES"] .label-text')].map(e=>e.innerText.trim()).slice(0,6);const few=/замало даних|недостатньо даних|мало данных|have enough data/i.test(t);return{few,ready:few||document.readyState==='complete'&&/Інтерес із часом/.test(t),points:best?best.map(c=>parseInt(c[1].replace(/\\D/g,''))||0):null,rising:w,limited:/429|unusual traffic/i.test(document.title+t.slice(0,300))}})()`;
const YOUTUBE=`(()=>{const d=window.ytInitialData,out=[];const text=x=>x?.simpleText||x?.content||(x?.runs||[]).map(r=>r.text).join('')||'';const img=i=>'https://i.ytimg.com/vi/'+i+'/mqdefault.jpg';const walk=(x,q)=>{if(!x||typeof x!=='object'||q>60)return;for(const k in x){const r=x[k];if(k==='videoRenderer'&&r?.videoId)out.push({code:r.videoId,caption:text(r.title),author:text(r.ownerText),channel:r.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId||null,views:text(r.viewCountText),age:text(r.publishedTimeText),length:text(r.lengthText),image:img(r.videoId)});else if(k==='lockupViewModel'&&/VIDEO/.test(r?.contentType||'')&&r.contentId){const m=r.metadata?.lockupMetadataViewModel,p=(m?.metadata?.contentMetadataViewModel?.metadataRows||[]).flatMap(y=>y.metadataParts||[]).map(y=>/view|просмотр|перегляд/i.test(y.accessibilityLabel||'')?y.accessibilityLabel:text(y.text)).filter(Boolean);const views=p.find(y=>/view|просмотр|перегляд/i.test(y))||'',age=p.find(y=>/ago|назад|тому/i.test(y))||'';const js=JSON.stringify(r);out.push({code:r.contentId,caption:text(m?.title),author:p.find(y=>y&&y!==views&&y!==age)||'',channel:/"browseId":"(UC[\\\\w-]{22})"/.exec(js)?.[1]||null,views,age,length:/"text":"((?:\\\\d+:)?\\\\d+:\\\\d\\\\d)"/.exec(js)?.[1]||'',image:img(r.contentId)})}walk(r,q+1)}};if(d)walk(d,0);const no=[...document.querySelectorAll('button')].find(b=>/^(reject all|відхилити все|отклонить все)/i.test((b.getAttribute('aria-label')||b.innerText).trim()));if(/^consent\\\\./.test(location.hostname)&&no)no.click();return{items:out,has:!!d,at:location.host+' '+document.title.slice(0,60)+' '+(document.body?.innerText||'').replace(/\\s+/g,' ').slice(0,160),ready:document.readyState==='complete'&&!/^consent\\\\./.test(location.hostname)}})()`;
/** "1.2M views" -> 1200000, "3 weeks ago" -> 21, "1:02:03" -> 3723 */
const viewsOf=t=>{
  const m=/(\d[\d.,\s\u00a0\u202f]*)\s*(thousand|million|billion|миллион|мільйон|миллиард|мільярд|K|M|B|тыс|тис|млн|млрд)?/i.exec(t||'');if(!m)return 0;  // і «796 thousand views» з підписів для незрячих
  const n=m[1].replace(/[\s\u00a0\u202f]/g,''),x={thousand:1e3,million:1e6,billion:1e9,'миллион':1e6,'мільйон':1e6,'миллиард':1e9,'мільярд':1e9,k:1e3,'тыс':1e3,'тис':1e3,m:1e6,'млн':1e6,b:1e9,'млрд':1e9}[(m[2]||'').toLowerCase()];
  return Math.round(x?parseFloat(n.replace(',','.'))*x:parseInt(n.replace(/[.,]/g,''),10))||0;
};
const daysOf=t=>{
  // "3 weeks ago", "2w ago", "12d ago", "1mo ago", "3 нед. назад", "2 тижні тому"
  const m=/(\d+)\s*(seconds?|minutes?|hours?|days?|weeks?|months?|years?|mo|min|s|m|h|d|w|y|сек|мин|хв|час|годин|ч|дн|ден|день|нед|тиж|мес|міс|год|лет|рок|рік)(?![a-z])/i.exec(t||'');if(!m)return null;
  const u=m[2].toLowerCase(),k=/^(s|m$|min|h|сек|мин|хв|ч|час|годин)/.test(u)?0:/^(d|дн|ден)/.test(u)?1:/^(w|нед|тиж)/.test(u)?7:/^(mo|мес|міс)/.test(u)?30:365;
  return Math.max(1,Math.round(+m[1]*k));
};
const secondsOf=t=>/^[\d:]+$/.test(t||'')?t.split(':').reduce((a,b)=>a*60+ +b,0):null;
/** Кількість підписників зі слів сторінки: "231K Followers", "Подписчики: 231K", "6,810 Followers" */
function countFrom(text){
  const w='(?:followers|подписчик\\S*|підписник\\S*|читач\\S*|стеж\\S*)',n='(\\d[\\d.,\\s\\u00a0\\u202f]*(?:\\s*(?:K|M|тыс|тис|млн))?)';
  const m=new RegExp(w+'\\s*:\\s*'+n+'|'+n+'\\.?\\s*'+w,'i').exec(text||'');return m?viewsOf(m[1]||m[2])||null:null;
}
class Pages{
  constructor(){this.pause=2000;this.win=null}
  _open(){
    if(this.win&&!this.win.isDestroyed())return this.win;
    this.ses=session.fromPartition('trends-'+Date.now());this.ses.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
    // YouTube бере мову дат із cookie, а не з адреси.
    this.prep=this.ses.cookies.set({url:'https://www.youtube.com',domain:'.youtube.com',name:'PREF',value:'hl=en&gl=UA',secure:true}).catch(()=>{});
    const w=this.win=new BrowserWindow({show:false,width:1180,height:860,webPreferences:{session:this.ses,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
    w.webContents.setAudioMuted(true);w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    return w;
  }
  /** Відкриває адресу й чекає, поки test(дані) стане правдою; повертає останні дані. */
  async _read(url,code,test,signal,timeout=12000){
    const w=this._open(),wc=w.webContents;let status=0;await this.prep;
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
  async youtube(q,sort,signal){
    // Фільтр «відео за цей місяць», за змістом або за переглядами.
    const sp=sort==='popular'?'CAMSBAgEEAE%3D':'CAASBAgEEAE%3D';
    const r=await this._read('https://www.youtube.com/results?search_query='+encodeURIComponent(q)+'&sp='+sp,YOUTUBE,v=>v.items.length>0,signal,15000);
    if(r.failed&&!r.status)throw Error('Немає зв\'язку з YouTube. Перевір інтернет і спробуй ще раз.');
    this.last=r.v?.items?.length?'':r.status+' '+(r.v?.at||'');
    return(r.v?.items||[]).map(({age,length,...x})=>({...x,views:viewsOf(x.views),days:daysOf(age),seconds:secondsOf(length)})).filter(x=>x.views&&x.days&&x.days<=31&&x.author).slice(0,20);
  }
  /** Перегляди останніх відео каналу, крім зовсім нових: з них видно, що для автора звично. */
  async channel(id,signal){
    if(!/^UC[\w-]{22}$/.test(id))return null;
    const r=await this._read('https://www.youtube.com/channel/'+id+'/videos',YOUTUBE,v=>v.items.length>0,signal,10000);
    return(r.v?.items||[]).map(x=>({v:viewsOf(x.views),d:daysOf(x.age)})).filter(x=>x.v&&(x.d||0)>=3).slice(0,24).map(x=>x.v);
  }
  async search(q,geo,signal){
    const r=await this._read('https://trends.google.com/trends/explore?date=today%203-m'+(geo?'&geo='+geo:'')+'&hl=uk&q='+encodeURIComponent(q),SEARCH,v=>!!v.points||v.limited,signal,15000);
    return r.v?.points?{points:r.v.points.slice(-92),rising:r.v.rising}:r.v?.few?{points:[],rising:[]}:null;
  }
  async image(url,to,signal){
    const u=new URL(url);if(u.protocol!=='https:'||!/(^|\.)(cdninstagram\.com|fbcdn\.net|ytimg\.com)$/.test(u.hostname))return;
    this._open();const r=await this.ses.fetch(u.href,{signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])});
    if(!r.ok||!/^image\//.test(r.headers.get('content-type')||''))return;
    const b=Buffer.from(await r.arrayBuffer());if(b.length<5e6)fs.writeFileSync(to,b);
  }
  close(){if(this.win&&!this.win.isDestroyed())this.win.destroy();this.win=null;this.ses?.clearStorageData().catch(()=>{})}
}
module.exports={Pages,countFrom,viewsOf,daysOf,secondsOf};
