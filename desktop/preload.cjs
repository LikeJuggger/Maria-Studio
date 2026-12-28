'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const invoke=(name,...args)=>ipcRenderer.invoke('maria:'+name,...args);
const on=(event,callback)=>{
  if(typeof callback!=='function')throw TypeError('Expected callback.');
  const listener=(_event,data)=>callback(data);
  ipcRenderer.on(event,listener);
  return()=>ipcRenderer.removeListener(event,listener);
};
contextBridge.exposeInMainWorld('mariaDesktop',Object.freeze({
  isDesktop:true,
  openChatGPT:(url,bounds)=>invoke('open-chatgpt',url,bounds),
  resizeChatGPT:bounds=>invoke('resize-chatgpt',bounds),
  hideChatGPT:()=>invoke('hide-chatgpt'),
  closeChatGPT:()=>invoke('hide-chatgpt'),
  getChatGPTState:()=>invoke('chat-state'),
  onChatGPTState:callback=>on('maria:chat-state',callback),
  onWindowResized:callback=>on('maria:window-resized',callback),
  openInBrowser:url=>invoke('open-browser',url),
  getAppVersion:()=>invoke('app-version'),
  syncRequest:(url,token,method,payload,etag)=>invoke('sync-request',url,token,method,payload,etag),
  checkUpdate:repo=>invoke('check-update',repo),
  openUpdate:repo=>invoke('open-update',repo)
}));
