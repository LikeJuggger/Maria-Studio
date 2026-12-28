'use strict';
const {app,BrowserWindow,WebContentsView,session,ipcMain,shell}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const {syncRequest}=require('./sync-client.cjs');

app.setName('Maria Studio');
const dataDir=path.join(app.getPath('appData'),'Maria Studio');
fs.mkdirSync(dataDir,{recursive:true});
app.setPath('userData',dataDir);

const APP_ENTRY=()=>app.isPackaged
  ?path.join(process.resourcesPath,'app','index.html')
  :path.resolve(__dirname,'../app/index.html');
const CHAT_URL='https://chatgpt.com/';
let mainWindow, chatView, standaloneWindow, attachedWindow;
let requestedURL='',embedded=false,visible=false,ready=false,quitting=false,errorMessage='';

function validateChatURL(input){
  if(!input)return CHAT_URL;
  if(typeof input!=='string'||input.length>2048)throw Error('Invalid ChatGPT URL.');
  let url;
  try{url=new URL(input)}catch{throw Error('Please use an HTTPS ChatGPT link.')}
  if(url.protocol!=='https:'||!['chatgpt.com','chat.openai.com'].includes(url.hostname)||url.username||url.password||url.port)throw Error('Only ChatGPT links are supported.');
  return url.href;
}
function isHTTPS(input){
  try{const url=new URL(input);return url.protocol==='https:'&&!url.username&&!url.password}catch{return false}
}
function state(){return{visible,embedded,ready,error:errorMessage||null}}
function sendState(){
  if(mainWindow&&!mainWindow.isDestroyed()&&!mainWindow.webContents.isDestroyed())mainWindow.webContents.send('maria:chat-state',state());
}
function trusted(event){
  if(!mainWindow||mainWindow.isDestroyed()||event.sender!==mainWindow.webContents
      ||event.senderFrame!==mainWindow.webContents.mainFrame
      ||event.senderFrame.url.split('#')[0]!==pathToFileURL(APP_ENTRY()).href)throw Error('Untrusted request.');
}
function safeBounds(input){
  if(!input||typeof input!=='object')return null;
  const content=mainWindow.getContentBounds();
  const number=(n)=>typeof n==='number'&&Number.isFinite(n)?Math.round(n):0;
  const x=Math.max(0,Math.min(content.width-1,number(input.x)));
  const y=Math.max(0,Math.min(content.height-1,number(input.y)));
  const width=Math.max(0,Math.min(content.width-x,number(input.width)));
  const height=Math.max(0,Math.min(content.height-y,number(input.height)));
  if(width<140||height<140) return null;
  return{x,y,width,height};
}
function detach(){
  if(chatView&&attachedWindow&&!attachedWindow.isDestroyed()){
    try{attachedWindow.contentView.removeChildView(chatView)}catch{}
  }
  attachedWindow=null;
}
function attach(win){
  if(attachedWindow!==win){detach();win.contentView.addChildView(chatView);attachedWindow=win;}
}
function external(input){
  if(!isHTTPS(input))throw Error('Only secure HTTPS links can be opened.');
  return shell.openExternal(input);
}
function isAuthHost(input){
  try{
    const hostname=new URL(input).hostname;
    return ['chatgpt.com','chat.openai.com','openai.com','accounts.google.com','login.microsoftonline.com','login.live.com','appleid.apple.com'].includes(hostname)
      ||hostname.endsWith('.openai.com');
  }catch{return false}
}
function createChatView(){
  if(chatView)return chatView;
  chatView=new WebContentsView({webPreferences:{
    partition:'persist:maria-chatgpt',nodeIntegration:false,contextIsolation:true,
    sandbox:true,webSecurity:true,allowRunningInsecureContent:false
  }});
  const wc=chatView.webContents;
  wc.setWindowOpenHandler(({url})=>{
    if(isHTTPS(url)&&isAuthHost(url))return {action:'allow',overrideBrowserWindowOptions:{
      width:900,height:760,
      webPreferences:{partition:'persist:maria-chatgpt',nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}
    }};
    if(isHTTPS(url))void external(url).catch(()=>{});
    return{action:'deny'};
  });
  wc.on('will-navigate',(event,url)=>{
    if(isHTTPS(url)&&isAuthHost(url))return;
    event.preventDefault();
    if(isHTTPS(url))void external(url).catch(()=>{});
  });
  wc.on('did-start-loading',()=>{ready=false;errorMessage='';sendState()});
  wc.on('did-stop-loading',()=>{ready=true;sendState()});
  wc.on('did-fail-load',(_event,errorCode,description,_validatedURL,isMainFrame)=>{
    if(!isMainFrame||errorCode===-3)return;
    ready=false;errorMessage=String(description||'ChatGPT could not load. Use your default browser.');sendState();
  });
  wc.on('render-process-gone',()=>{ready=false;errorMessage='ChatGPT web view stopped. Please reopen it or use your browser.';sendState();});
  const s=session.fromPartition('persist:maria-chatgpt');
  // Allow user-facing browser permissions only when ChatGPT requests them.
  s.setPermissionRequestHandler((_contents,permission,callback,details)=>{
    const origin=details.requestingUrl||'';
    const allowed=isAuthHost(origin)&&['media','notifications'].includes(permission);
    if(!allowed)return callback(false);
    // Native microphone/media grant is always confirmed by Electron's app/UI and OS permissions.
    const {dialog}=require('electron');
    void dialog.showMessageBox({
      type:'question',
      title:'Maria Workspace',
      message:permission==='media'?'Allow ChatGPT to access your microphone or camera?':'Allow browser notifications from ChatGPT?',
      buttons:['Allow','Deny'],defaultId:1,cancelId:1
    }).then(result=>callback(result.response===0)).catch(()=>callback(false));
  });
  return chatView;
}
function ensureStandalone(){
  if(standaloneWindow&&!standaloneWindow.isDestroyed())return standaloneWindow;
  const win=new BrowserWindow({width:1080,height:820,minWidth:460,minHeight:440,show:false,title:'Maria Workspace · ChatGPT',backgroundColor:'#F7F7F4',autoHideMenuBar:true,
    webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}});
  standaloneWindow=win;
  win.on('resize',()=>{
    if(chatView&&attachedWindow===win){const b=win.getContentBounds();chatView.setBounds({x:0,y:0,width:b.width,height:b.height});}
  });
  win.on('close',(event)=>{
    if(quitting)return;
    event.preventDefault();
    if(attachedWindow===win){detach();visible=false;embedded=false;sendState();}
    win.hide();
  });
  win.on('closed',()=>{if(standaloneWindow===win)standaloneWindow=null;});
  return win;
}
async function openChatGPT(input,bounds){
  const url=validateChatURL(input);
  const view=createChatView();
  const safe=safeBounds(bounds);
  if(safe){
    if(standaloneWindow&&!standaloneWindow.isDestroyed())standaloneWindow.hide();
    attach(mainWindow);
    view.setBounds(safe);
    embedded=true;
  }else{
    const win=ensureStandalone();
    attach(win);
    const b=win.getContentBounds();
    view.setBounds({x:0,y:0,width:b.width,height:b.height});
    win.show();
    win.focus();
    embedded=false;
  }
  view.setVisible(true);
  visible=true;
  sendState();
  // Reopening the same workspace resumes its current conversation, including the login screen.
  const current=view.webContents.getURL();
  const isNewRequest=input && url!==requestedURL && url!==CHAT_URL;
  if(!current||isNewRequest||errorMessage){
    requestedURL=url;
    errorMessage='';
    void view.webContents.loadURL(url).catch(err=>{errorMessage=err.message;ready=false;sendState()});
  }else if(!requestedURL)requestedURL=url;
  return state();
}
function hide(){
  detach();
  if(standaloneWindow&&!standaloneWindow.isDestroyed())standaloneWindow.hide();
  visible=false;embedded=false;sendState();
  return state();
}
function resize(bounds){
  if(!chatView||!embedded||attachedWindow!==mainWindow)return state();
  const safe=safeBounds(bounds);
  if(!safe){chatView.setVisible(false);return state();}
  chatView.setVisible(true);
  chatView.setBounds(safe);
  return state();
}
function parseRepo(value){
  if(typeof value!=='string')throw Error('Enter GitHub owner/repository.');
  let repo=value.trim();
  repo=repo.replace(/^https:\/\/github\.com\//i,'').replace(/\.git$/i,'').replace(/\/$/,'');
  if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(repo)||repo.includes('..'))throw Error('Use a GitHub owner/repository identifier.');
  return repo;
}
function parseVersion(tag){
  const result=/^v?(\d+)\.(\d+)\.(\d+)(?:$|[-+])/.exec(String(tag||''));
  return result?result.slice(1,4).map(Number):null;
}
function isNewer(version,current){
  const a=parseVersion(version),b=parseVersion(current);
  if(!a||!b)return false;
  for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i];}
  return false;
}
async function checkUpdate(value){
  const repo=parseRepo(value);
  const currentVersion=app.getVersion();
  const releaseUrl='https://github.com/'+repo+'/releases/latest';
  try{
    const response=await fetch('https://api.github.com/repos/'+repo+'/releases/latest',{
      headers:{'Accept':'application/vnd.github+json','User-Agent':'Maria-Workspace','X-GitHub-Api-Version':'2022-11-28'},
      signal:AbortSignal.timeout(10000)
    });
    if(!response.ok)return{currentVersion,latestVersion:null,available:false,releaseUrl,error:'No public release was available. Open GitHub to check a private repository or publish a release.'};
    const release=await response.json();
    const installer=(Array.isArray(release.assets)?release.assets:[]).find(a=>a.name&&/\.exe$/i.test(a.name)&&a.browser_download_url&&a.browser_download_url.startsWith('https://github.com/'+repo+'/releases/download/'));
    return{currentVersion,latestVersion:release.tag_name,available:isNewer(release.tag_name,currentVersion),releaseUrl,assetName:installer?.name||null,assetUrl:installer?.browser_download_url||null};
  }catch(error){
    return{currentVersion,latestVersion:null,available:false,releaseUrl,error:'Unable to reach GitHub. Check your connection or open the release page.'};
  }
}

function registerIPC(){
  const handle=(name,fn)=>ipcMain.handle('maria:'+name,(event,...args)=>{trusted(event);return fn(...args)});
  handle('open-chatgpt',openChatGPT);
  handle('hide-chatgpt',hide);
  handle('resize-chatgpt',resize);
  handle('chat-state',state);
  handle('open-browser',input=>external(validateChatURL(input)));
  handle('app-version',()=>app.getVersion());
  handle('sync-request',syncRequest);
  handle('check-update',checkUpdate);
  handle('open-update',repo=>external('https://github.com/'+parseRepo(repo)+'/releases/latest'));
}
async function createWindow(){
  const entry=APP_ENTRY();
  if(!fs.existsSync(entry))throw Error('App frontend missing: '+entry);
  const options={width:1360,height:900,minWidth:850,minHeight:580,backgroundColor:'#F7F7F4',
    show:false,title:'Maria Workspace',autoHideMenuBar:true,
    webPreferences:{partition:'persist:maria-workspace',preload:path.join(__dirname,'preload.cjs'),
      nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,allowRunningInsecureContent:false}};
  const iconPath=path.join(path.dirname(entry),'icon.png');
  if(fs.existsSync(iconPath))options.icon=iconPath;
  mainWindow=new BrowserWindow(options);
  mainWindow.webContents.setWindowOpenHandler(({url})=>{
    if(isHTTPS(url))void external(url).catch(()=>{});
    return{action:'deny'};
  });
  mainWindow.webContents.on('will-navigate',(event,url)=>{
    if(url!==pathToFileURL(entry).href)event.preventDefault();
  });
  mainWindow.on('resize',()=>{
    if(chatView&&embedded&&attachedWindow===mainWindow){mainWindow.webContents.send('maria:window-resized');}
  });
  mainWindow.on('close',()=>{quitting=true;detach();if(standaloneWindow&&!standaloneWindow.isDestroyed())standaloneWindow.destroy();});
  mainWindow.on('closed',()=>{if(chatView&&!chatView.webContents.isDestroyed())chatView.webContents.close();chatView=null;mainWindow=null;});
  mainWindow.once('ready-to-show',()=>mainWindow&&mainWindow.show());
  await mainWindow.loadFile(entry);
}
if(!app.requestSingleInstanceLock()){app.quit();}
else{
  app.on('second-instance',()=>{if(mainWindow){if(mainWindow.isMinimized())mainWindow.restore();mainWindow.focus();}});
  app.whenReady().then(async()=>{registerIPC();await createWindow();}).catch(error=>{
    require('electron').dialog.showErrorBox('Maria Workspace',error.message);app.quit();
  });
  app.on('before-quit',()=>{quitting=true});
  app.on('window-all-closed',()=>app.quit());
}
