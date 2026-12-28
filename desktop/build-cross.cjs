'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const desktop=__dirname,root=path.dirname(desktop),release=path.join(root,'release');
const version=require('./package.json').version;
if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('A numeric release version is required.');
const target=path.join(release,'win-unpacked');
const outfile=path.join(release,`Maria-Studio-Setup-${version}.exe`);
function run(command,args,options={}){
  const result=spawnSync(command,args,{stdio:'inherit',...options});
  if(result.error)throw result.error;
  if(result.status!==0)throw Error(command+' exited with '+result.status);
}
if(!process.argv.includes('--existing-payload')){
  run(process.platform==='win32'?'npx.cmd':'npx',['electron-builder','--win','--x64','--dir','--publish','never'],{cwd:desktop,shell:process.platform==='win32'});
}
if(!fs.existsSync(path.join(target,'Maria Studio.exe'))||!fs.existsSync(path.join(target,'resources','app','index.html')))throw Error('A complete packaged Windows application is required.');
const packaged=path.join(target,'resources','app');
for(const file of fs.readdirSync(path.join(root,'app'))){
  const a=path.join(root,'app',file),b=path.join(packaged,file);
  if(fs.statSync(a).isFile()&&(!fs.existsSync(b)||!fs.readFileSync(a).equals(fs.readFileSync(b))))throw Error('Stale packaged frontend: '+file);
}
const files=[],dirs=[];
function walk(directory,relative=''){
  for(const item of fs.readdirSync(directory,{withFileTypes:true})){
    const full=path.join(directory,item.name),rel=path.join(relative,item.name);
    if(item.isDirectory()){dirs.push(rel);walk(full,rel)}
    else if(item.isFile())files.push({full,rel});
    else throw Error('Unexpected package entry '+full);
  }
}
walk(target);
if(files.length<20)throw Error('The packaged application appears incomplete.');
const windows=(str)=>str.split(path.sep).join('\\');
const quote=(str)=>String(str).replace(/\$/g,'$$$$').replace(/"/g,'$\\"');
const install=['!macro InstallPayload'];
let last=null;
for(const file of files){
  const dir=path.dirname(file.rel);
  const dest=dir==='.'?'$INSTDIR':'$INSTDIR\\'+windows(dir);
  if(dir!==last){install.push('  SetOutPath "'+dest+'"');last=dir}
  install.push('  File "'+quote(file.full)+'"');
}
install.push('!macroend','!macro UninstallPayload');
for(const {rel} of files)install.push('  Delete "$INSTDIR\\'+windows(rel)+'"');
for(const dir of dirs.sort((a,b)=>b.split(path.sep).length-a.split(path.sep).length))install.push('  RMDir "$INSTDIR\\'+windows(dir)+'"');
install.push('!macroend');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'maria-nsis-'));
const include=path.join(temp,'payload.nsh');
fs.writeFileSync(include,install.join('\n')+'\n');
function locate(){
  if(process.env.MAKENSIS)return{binary:process.env.MAKENSIS,env:process.env};
  if(process.platform==='win32'){
    for(const base of [process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean)){
      const binary=path.join(base,'NSIS','makensis.exe');
      if(fs.existsSync(binary))return{binary,env:process.env};
    }
  }
  const cache=path.join(os.homedir(),'.cache','electron-builder');
  if(process.platform==='linux'&&fs.existsSync(cache)){
    for(const folder of fs.readdirSync(cache).filter(x=>x.startsWith('nsis-')&&!x.startsWith('nsis-resources-'))){
      const base=path.join(cache,folder);
      if(!fs.statSync(base).isDirectory())continue;
      for(const child of fs.readdirSync(base)){
        const nsisRoot=path.join(base,child),binary=path.join(nsisRoot,'linux','makensis');
        if(fs.existsSync(binary))return{binary,env:{...process.env,NSISDIR:nsisRoot}};
      }
    }
  }
  return{binary:'makensis',env:process.env};
}
try{
  const {binary,env}=locate();
  fs.rmSync(outfile,{force:true});
  const define=(key,value)=>(process.platform==='win32'?'/D':'-D')+key+'='+value;
  run(binary,[
    define('OUTPUT_FILE',outfile),define('APP_VERSION',version),
    define('ICON_FILE',path.join(root,'app','icon.ico')),define('PAYLOAD_INCLUDE',include),
    path.join(desktop,'installer.nsi')
  ],{cwd:desktop,env,shell:false});
  if(fs.statSync(outfile).size<20*1024*1024)throw Error('Installer payload is too small.');
  console.log('Created',outfile,'bytes:',fs.statSync(outfile).size,'files:',files.length);
}finally{fs.rmSync(temp,{recursive:true,force:true})}
