'use strict';
const {app,BrowserWindow,ipcMain,shell,dialog,protocol,session,utilityProcess,Menu}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const {Readable}=require('node:stream');
const {Store}=require('./lib/store.cjs');
const {Components,run}=require('./lib/components.cjs');
const {Codex}=require('./lib/codex.cjs');
const {Claude}=require('./lib/claude.cjs');
const {Media}=require('./lib/media.cjs');
const {Studio}=require('./lib/studio.cjs');
const {Trends}=require('./lib/trends.cjs');
const {Pages}=require('./lib/trend-pages.cjs');
const {Updater}=require('./lib/updater.cjs');
const record=require('./lib/reels.cjs');
const REPO='LikeJuggger/Maria-Studio';

app.setName('Maria Studio');
const dataDir=process.env.MARIA_DATA||path.join(app.getPath('appData'),'Maria Studio');
fs.mkdirSync(dataDir,{recursive:true});app.setPath('userData',dataDir);
const UI=app.isPackaged?path.join(process.resourcesPath,'app'):path.resolve(__dirname,'../app');
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.avif':'image/avif','.mp4':'video/mp4','.m4v':'video/mp4','.mov':'video/quicktime','.webm':'video/webm','.mp3':'audio/mpeg','.wav':'audio/wav','.m4a':'audio/mp4','.aac':'audio/aac','.ogg':'audio/ogg','.opus':'audio/ogg','.flac':'audio/flac'};
protocol.registerSchemesAsPrivileged([
  {scheme:'maria-app',privileges:{standard:true,secure:true,supportFetchAPI:true}},
  {scheme:'maria-file',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true}}
]);
let win,store,studio,components,codex,claude,media,updater,trends;
const emit=e=>{if(win&&!win.isDestroyed())win.webContents.send('maria-event',e)};

function serve(file,req){
  const size=fs.statSync(file).size,headers={'Content-Type':MIME[path.extname(file).toLowerCase()]||'application/octet-stream','Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'};
  // Готовий SVG від ШІ може містити скрипти: показуємо лише як картинку.
  if(req.url.startsWith('maria-file:'))headers['Content-Security-Policy']="default-src 'none'; style-src 'unsafe-inline'; img-src data:";
  const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range')||'');
  let from=0,to=size-1,status=200;
  if(m&&(m[1]||m[2])){
    from=m[1]?+m[1]:Math.max(0,size-+m[2]);to=m[1]&&m[2]?Math.min(+m[2],size-1):size-1;
    if(from>=size||from>to)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
    status=206;headers['Content-Range']=`bytes ${from}-${to}/${size}`;
  }
  headers['Content-Length']=String(Math.max(0,to-from+1));
  return new Response(size?Readable.toWeb(fs.createReadStream(file,{start:from,end:to})):null,{status,headers});
}
function registerProtocols(){
  protocol.handle('maria-app',req=>{
    try{
      const rel=decodeURIComponent(new URL(req.url).pathname),f=path.resolve(UI,'.'+(rel==='/'?'/index.html':rel));
      if(!f.startsWith(UI+path.sep))return new Response('',{status:403});
      return serve(f,req);
    }catch{return new Response('',{status:404})}
  });
  protocol.handle('maria-file',req=>{try{return serve(store.fromURL(req.url),req)}catch{return new Response('',{status:404})}});
}
const RISKY=/\.(exe|msi|bat|cmd|com|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|scr|lnk|url|reg|jar|cpl|msc|application|appref-ms|chm|iso|img)$/i;

const api={
  getState:()=>({version:app.getVersion(),settings:{...store.settings},engines:studio.states,chats:store.list()}),
  getChat:id=>store.view(id),
  createChat:()=>{const c=store.create();studio.chats();return store.view(c.id)},
  renameChat:(id,t)=>{const c=store.get(id);c.title=String(t||'').trim().slice(0,120)||c.title;store.save(c);studio.chats()},
  deleteChat:id=>studio.remove(id),
  send:({chatId,text,files,engine}={})=>studio.send({chatId,text,files:Array.isArray(files)?files:[],engine}),
  stop:id=>studio.stop(id),
  answerApproval:(id,v)=>studio.answer(id,v),
  connect:e=>{studio.engineOk(e);void studio.connect(e)},
  disconnect:e=>studio.disconnect(e),
  pickFiles:async()=>{const r=await dialog.showOpenDialog(win,{properties:['openFile','multiSelections']});return r.canceled?[]:r.filePaths.map(f=>store.importFile(f))},
  importPath:p=>store.importFile(p),
  importData:(name,data)=>store.importData(name,Buffer.from(data)),
  startReel:({url,file}={})=>studio.startReel({url,file}),
  reelRetry:id=>studio.retry(id),
  reelAttach:(id,f)=>studio.attach(id,f),
  transcribeVoice:async data=>{
    const f=path.join(app.getPath('temp'),'maria-voice-'+Date.now()+'.webm');fs.writeFileSync(f,Buffer.from(data));
    try{await components.ffmpeg();const r=await media.transcribe(f,{});return{text:r.segments.map(s=>s.text).join(' ').trim()}}finally{fs.rmSync(f,{force:true})}
  },
  openFile:async p=>{
    const f=store.inside(p);
    if(RISKY.test(f)){
      const r=await dialog.showMessageBox(win,{type:'warning',message:'Це програма, яку створив ШІ. Запустити?',detail:path.basename(f),buttons:['Запустити','Скасувати'],defaultId:1,cancelId:1});
      if(r.response!==0)return;
    }
    const e=await shell.openPath(f);if(e)throw Error('Не вдалося відкрити файл.');
  },
  showInFolder:p=>shell.showItemInFolder(store.inside(p)),
  saveAs:async p=>{const f=store.inside(p),r=await dialog.showSaveDialog(win,{defaultPath:path.join(app.getPath('downloads'),path.basename(f))});if(r.canceled)return null;fs.copyFileSync(f,r.filePath);return r.filePath},
  listMemory:()=>store.listMemory(),saveMemory:n=>store.saveMemory(n),deleteMemory:n=>store.deleteMemory(n),
  getPlan:()=>store.getPlan(),savePlan:x=>store.savePlan(x),
  saveSettings:p=>store.saveSettings(p),
  backup:async()=>{
    const d=new Date().toLocaleDateString('en-CA'),r=await dialog.showSaveDialog(win,{defaultPath:path.join(app.getPath('documents'),`Maria Studio ${d}.zip`),filters:[{name:'ZIP',extensions:['zip']}]});
    if(r.canceled)return null;
    const x=process.platform==='win32'?await run(path.join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'),['-a','-cf',r.filePath,'-C',store.root,'.']):await run('zip',['-qr',r.filePath,'.'],{cwd:store.root});
    if(x.code!==0)throw Error('Не вдалося зберегти копію. Перевір вільне місце.');
    return r.filePath;
  },
  openWorkspace:()=>shell.openPath(store.root),
  getTrends:()=>trends.view(),setTrendTopics:l=>trends.setTopics(l),setTrendAuto:on=>trends.setAuto(on),runTrends:()=>trends.start(),stopTrends:()=>trends.stop(),
  trendHide:(id,on)=>trends.hide(id,on),trendPlan:id=>trends.plan(id),
  trendMake:async id=>{
    const text=trends.task(id),engine=studio.readyEngine();if(!engine)throw Error('Спершу підключи ChatGPT або Claude.');
    const c=store.create('chat',trends.item(id).title.slice(0,60));await studio.send({chatId:c.id,text,engine});return store.view(c.id);
  },
  checkUpdate:()=>updater.check(),
  installUpdate:()=>{
    if(studio.runs.size||trends.run)throw Error('Дочекайся, поки ШІ закінчить, і натисни ще раз.');
    return updater.install();
  }
};
async function createWindow(){
  win=new BrowserWindow({width:1320,height:860,minWidth:860,minHeight:580,show:false,title:'Maria Studio',icon:path.join(UI,'icon.png'),autoHideMenuBar:true,
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,spellcheck:true}});
  const wc=win.webContents;
  const web=u=>{if(/^https:\/\//.test(u))void shell.openExternal(u)};
  wc.setWindowOpenHandler(({url})=>{web(url);return{action:'deny'}});
  wc.on('will-navigate',(e,u)=>{if(u!==wc.getURL()){e.preventDefault();web(u)}});
  const ours=w=>w===wc&&wc.getURL().startsWith('maria-app://');
  session.defaultSession.setPermissionRequestHandler((w,p,cb,d)=>cb(ours(w)&&(p==='clipboard-sanitized-write'||(p==='media'&&!d.mediaTypes?.includes('video')))));
  session.defaultSession.setPermissionCheckHandler((w,p)=>ours(w)&&['media','clipboard-sanitized-write'].includes(p));
  win.once('ready-to-show',()=>win.show());
  win.on('closed',()=>{win=null});
  await win.loadURL('maria-app://ui/index.html');
}
function setup(){
  store=new Store(process.env.MARIA_WORKSPACE||path.join(app.getPath('documents'),'Maria Studio'));
  components=new Components(path.join(dataDir,'tools'));
  updater=new Updater({repo:REPO,version:app.getVersion(),dir:path.join(dataDir,'update'),emit,quit:()=>app.quit()});
  // ffmpeg має бути доступний обом ШІ як звичайна команда.
  const env=async()=>{const f=await components.ffmpeg().catch(()=>null),k=Object.keys(process.env).find(x=>x.toUpperCase()==='PATH')||'PATH';return f?{[k]:path.dirname(f)+path.delimiter+(process.env[k]||'')}:{}};
  codex=new Codex({components,home:path.join(dataDir,'chatgpt'),version:app.getVersion(),env});
  claude=new Claude({components,env});
  media=new Media({components,emit,fork:f=>utilityProcess.fork(f,[],{serviceName:'Maria speech'})});
  const claudeOff=path.join(dataDir,'claude-off');
  const wrap={
    chatgpt:{installed:()=>components.codexInstalled(),install:async p=>{await components.codex(p);await components.ffmpeg()},account:()=>codex.account(),login:s=>codex.login(u=>{if(!/^https:\/\//.test(u))throw Error('Неправильна адреса входу.');return shell.openExternal(u)},s),logout:()=>codex.logout(),run:o=>codex.run(o)},
    // «Відключити» прибирає Claude лише з цієї програми: вхід спільний для всього комп'ютера, його не чіпаємо.
    claude:{installed:async()=>!fs.existsSync(claudeOff)&&!!await components.claudePath(),install:async()=>{fs.rmSync(claudeOff,{force:true});await components.claude();await components.ffmpeg()},account:()=>claude.account(),login:s=>claude.login(s),logout:async()=>fs.writeFileSync(claudeOff,''),run:o=>claude.run(o)}
  };
  studio=new Studio({store,engines:wrap,media,emit,record:{parseLink:record.parseLink,getReel:o=>record.getReel({...o,parent:win})}});
  trends=new Trends({store,source:new Pages(),emit,ready:()=>!!studio.readyEngine(),ask:(t,s)=>studio.ask(t,s)});
  // Щотижневий звіт: коли програма відкрита й минув тиждень від попереднього.
  setInterval(()=>{if(trends.due()&&studio.readyEngine()&&!studio.runs.size)try{trends.start()}catch{}},10*60000);
  ipcMain.handle('maria',async(e,name,...args)=>{
    if(e.sender!==win?.webContents||e.senderFrame!==win.webContents.mainFrame||!e.senderFrame.url.startsWith('maria-app://ui/'))return{error:'Недозволений запит.'};
    if(!Object.hasOwn(api,name))return{error:'Невідома дія.'};
    try{return{value:await api[name](...args)}}catch(err){console.error(name,err);return{error:err.message||'Щось пішло не так.'}}
  });
}
if(!app.requestSingleInstanceLock())app.quit();
else{
  app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus()}});
  app.whenReady().then(async()=>{Menu.setApplicationMenu(null);registerProtocols();setup();await createWindow();void studio.refresh()})
    .catch(e=>{dialog.showErrorBox('Maria Studio',e.message);app.quit()});
  app.on('will-quit',()=>{for(const r of studio?.runs.values()||[])r.ctl.abort();trends?.stop();codex?.stop();claude?.stop();media?.stop()});
  app.on('window-all-closed',()=>app.quit());
}
