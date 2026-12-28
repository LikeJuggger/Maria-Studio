'use strict';
// Рілс за посиланням: сторінка відкривається у видимому вікні, грає, а програма записує саме це відтворення.
// Без входу в акаунт, по одному ролику за клацанням людини; захист сайтів не обходимо.
const {BrowserWindow,session,ipcMain}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const HOSTS=/(^|\.)(instagram\.com|tiktok\.com|youtube\.com|youtu\.be)$/i;
const MAX=180;

function parseLink(input){
  let u;try{u=new URL(String(input||'').trim())}catch{throw Error('Це не схоже на посилання. Скопіюй його в Instagram: «Поділитися» → «Копіювати посилання».')}
  if(u.protocol==='http:')u.protocol='https:';
  const test=process.env.MARIA_TEST&&u.hostname==='127.0.0.1';
  if(test)return String(input).trim();
  if(u.protocol!=='https:'||u.username||u.password||u.port||!HOSTS.test(u.hostname))throw Error('Поки розбираю посилання з Instagram, TikTok і YouTube. Для іншого відео додай сам файл.');
  if(/instagram\.com$/i.test(u.hostname)){
    // Адреси виду /reels/…, /p/… чи /автор/reel/… ведуть у стрічку, а стрічка вимагає вхід. Сам ролик відкритий.
    const m=/\/(?:reels?|p|tv)\/([\w-]{5,})/.exec(u.pathname);
    if(m&&!/\/share\//.test(u.pathname))return'https://www.instagram.com/reel/'+m[1]+'/';
    if(!/\/share\//.test(u.pathname))throw Error('Це посилання не на рілс. Відкрий сам ролик, натисни «Поділитися» → «Копіювати посилання».');
    u.search='';
  }
  return u.href;
}
// Лише дивиться, що грає на сторінці, і вмикає відтворення.
const PROBE=`(()=>{const a=[...document.querySelectorAll('video')].map(v=>{const r=v.getBoundingClientRect();const x=Math.max(0,r.x),y=Math.max(0,r.y),w=Math.min(innerWidth,r.right)-x,h=Math.min(innerHeight,r.bottom)-y;return{v,x,y,w,h,s:Math.max(0,w)*Math.max(0,h)}}).filter(o=>o.s>20000).sort((p,q)=>q.s-p.s)[0];if(!a)return null;const v=a.v;return{x:a.x/innerWidth,y:a.y/innerHeight,w:a.w/innerWidth,h:a.h/innerHeight,duration:Number.isFinite(v.duration)?v.duration:0,time:v.currentTime,paused:v.paused,ended:v.ended,ready:v.readyState,muted:v.muted||v.volume===0}})()`;
const act=code=>`(()=>{const v=[...document.querySelectorAll('video')].map(v=>{const r=v.getBoundingClientRect();return{v,s:r.width*r.height}}).sort((a,b)=>b.s-a.s)[0]?.v;if(!v)return false;${code};return true})()`;
// Те, що людина зробила б сама: закрити банер його ж хрестиком, відмовитись від зайвих cookies, увімкнути звук кнопкою плеєра.
const TIDY=`(()=>{const small=(b,r)=>{const q=b.getBoundingClientRect();return q.width>0&&q.width<90&&q.height<90&&q.x>=r.x&&q.right<=r.right+4&&q.y>=r.y&&q.bottom<=r.bottom+4};let did='';for(const d of document.querySelectorAll('[role=dialog]')){const r=d.getBoundingClientRect();if(r.width<120)continue;const all=[...d.querySelectorAll('button,[role=button]')];const no=all.find(b=>/^(decline|reject|only allow essential|відхилити|отклонить|дозволити лише|разрешить только)/i.test(b.innerText.trim()));const x=all.find(b=>{const l=(b.getAttribute('aria-label')||'')+' '+(b.querySelector('svg')?.getAttribute('aria-label')||'');return/clos|закр|zamk|schlie|ferm|cerr/i.test(l)&&small(b,r)});const corner=all.find(b=>{const q=b.getBoundingClientRect();return small(b,r)&&b.querySelector('svg')&&!b.innerText.trim()&&q.y-r.y<70&&r.right-q.right<70});const b=no||x||corner;if(b){b.click();did='closed'}}const o=[...document.querySelectorAll('video')].map(v=>({v,r:v.getBoundingClientRect()})).sort((a,b)=>b.r.width*b.r.height-a.r.width*a.r.height)[0];if(o&&o.v.muted&&!o.v.dataset.mariaSound){const b=[...document.querySelectorAll('button,[role=button]')].find(b=>small(b,o.r)&&b.querySelector('svg')&&b.getBoundingClientRect().x>o.r.x+o.r.width*.6&&b.getBoundingClientRect().y>o.r.y+o.r.height*.6);if(b){o.v.dataset.mariaSound='1';b.click()}else o.v.muted=false}return{did,dialog:[...document.querySelectorAll('[role=dialog]')].some(d=>d.getBoundingClientRect().width>120),login:/^\\/(accounts\\/(login|signup|emailsignup)|login|challenge)/.test(location.pathname)}})()`;
const LOGIN='Instagram не показує цей ролик без входу. Таке буває з закритими акаунтами та роликами 18+. Збережи відео на телефоні й додай файл сюди.';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

async function recordReel({url,out,parent,onState,signal,loadTimeout=30000,playTimeout=120000}){
  const part='reel-'+Date.now(),ses=session.fromPartition(part);
  ses.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
  const win=new BrowserWindow({width:1180,height:860,useContentSize:true,parent,title:'Відео для розбору',autoHideMenuBar:true,backgroundColor:'#000',
    webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,autoplayPolicy:'no-user-gesture-required'}});
  let closed=false,rec=null;win.on('closed',()=>{closed=true});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',(e,u)=>{if(!/^https?:/.test(u))e.preventDefault()});
  const check=()=>{if(signal.aborted)throw Error('Розбір скасовано.');if(closed)throw Error('Вікно з відео закрили раніше, ніж воно дограло. Спробуй ще раз.')};
  const js=(c,g=false)=>closed?Promise.resolve(null):win.webContents.executeJavaScript(c,g).catch(()=>null);
  try{
    onState({status:'opening',progress:null});
    win.loadURL(url).catch(()=>{});
    let info=null,tidy=null,seen=0;const t0=Date.now();
    // Чекаємо, поки ролик завантажиться, а банер про реєстрацію з'явиться й закриється.
    for(;;){
      check();tidy=await js(TIDY,true);info=await js(PROBE);
      if(tidy?.login)throw Error(LOGIN);
      if(tidy?.did)seen=Math.min(seen||Date.now(),Date.now()-1500);
      if(info?.ready>=2){seen=seen||Date.now();if(!tidy?.dialog&&Date.now()-seen>4000)break}
      if(Date.now()-t0>loadTimeout)throw Error(info?'На сторінці з відео з\'явилося вікно, яке не вдалося закрити. Спробуй ще раз або додай файл.':LOGIN);
      await sleep(400);
    }
    // Готуємо запис до старту, щоб не втратити перші секунди.
    await js(act('v.pause();v.loop=false;v.volume=1;v.currentTime=0'),true);
    rec=await recorder(win,out);
    check();await rec.start();
    const began=Date.now();
    await js(act('v.currentTime=0;v.play().catch(()=>{})'),true);
    await sleep(700);
    info=await js(PROBE)||info;
    let start=(Date.now()-began)/1000-(info.time||0);
    if(info.paused){
      onState({status:'needs-play',progress:null});const t=Date.now();
      while((info=await js(PROBE)||info).paused){check();if(Date.now()-t>playTimeout)throw Error('Відео так і не почало грати. Спробуй ще раз або додай файл.');await sleep(200)}
      start=(Date.now()-began)/1000-(info.time||0);
    }
    const crop={x:info.x,y:info.y,w:info.w,h:info.h},total=Math.min(MAX,info.duration||60);
    let last=info.time,stalled=Date.now();
    onState({status:'recording',progress:0});
    for(;;){
      await sleep(250);check();
      if((await js(TIDY,true))?.login)throw Error(LOGIN);
      const n=await js(PROBE);if(!n){if(Date.now()-stalled>8000)throw Error('Відео зникло зі сторінки. Спробуй ще раз або додай файл.');continue}
      if(n.ended||n.time<last-1||n.time>=total-.15)break;         // дограло або пішло на друге коло
      if(n.time>last+.01){last=n.time;stalled=Date.now()}
      else if(Date.now()-stalled>20000)throw Error('Відео зупинилося й далі не грає. Перевір інтернет і спробуй ще раз.');
      onState({status:'recording',progress:Math.min(99,Math.round(n.time/total*100))});
    }
    await js(act('v.pause()'));
    await rec.stop();
    return{crop,start:Math.max(0,start),duration:Math.min(total,Math.max(last,1)+.25),cutShort:(info.duration||0)>MAX};
  }finally{rec?.close();if(!closed)win.destroy();ses.clearStorageData().catch(()=>{})}
}

/** Приховане вікно, яке пише картинку і звук вікна з відео у файл. */
async function recorder(target,out){
  const id='rec-'+Date.now(),ses=session.fromPartition(id);
  ses.setDisplayMediaRequestHandler((_r,cb)=>cb({video:target.webContents.mainFrame,audio:target.webContents.mainFrame}));
  const w=new BrowserWindow({show:false,webPreferences:{session:ses,preload:path.join(__dirname,'recorder-preload.cjs'),sandbox:true,contextIsolation:true,backgroundThrottling:false}});
  const file=fs.createWriteStream(out);let waiters={};
  const wait=(name,ms)=>new Promise((ok,no)=>{const t=setTimeout(()=>no(Error('Не вдалося записати відео. Спробуй ще раз або додай файл.')),ms);waiters[name]=v=>{clearTimeout(t);ok(v)};waiters.fail=e=>{clearTimeout(t);no(Error('Не вдалося записати відео: '+e))}});
  const on=(e,kind,data)=>{if(e.sender!==w.webContents)return;if(kind==='chunk')file.write(Buffer.from(data));else waiters[kind]?.(data)};
  ipcMain.on('maria-rec',on);
  const close=()=>{ipcMain.off('maria-rec',on);if(!w.isDestroyed())w.destroy();if(!file.writableEnded)file.end()};
  try{
    await w.loadFile(path.join(__dirname,'recorder.html'));
    const ready=wait('ready',20000);
    await w.webContents.executeJavaScript('document.dispatchEvent(new Event("maria-arm"))',true);
    await ready;
  }catch(e){close();throw e}
  return{
    async start(){const s=wait('started',10000);w.webContents.send('maria-rec','start');await s},
    async stop(){const s=wait('stopped',20000);w.webContents.send('maria-rec','stop');await s;await new Promise(r=>file.end(r))},
    close
  };
}
module.exports={recordReel,parseLink};
