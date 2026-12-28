'use strict';
// Запускається Electron-ом на чистій Windows у GitHub Actions: інструменти качаються, стартують, модуль мови завантажується.
const {app}=require('electron');const path=require('node:path'),os=require('node:os'),fs=require('node:fs');
const {Components,run}=require('../lib/components.cjs'),{Codex}=require('../lib/codex.cjs');
app.whenReady().then(async()=>{
  const log=(...a)=>fs.appendFileSync(process.env.SMOKE_LOG,a.join(' ')+'\n'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'ms-'));
  try{
    const c=new Components(path.join(dir,'tools'));
    const ff=await c.ffmpeg();log('ffmpeg',(await run(ff,['-version'])).out.split('\n')[0]);
    const x=new Codex({components:c,home:path.join(dir,'codex'),version:'0.0.0'});
    log('codex account',JSON.stringify(await x.account()),'sandbox',JSON.stringify(await x.call('windowsSandbox/readiness')));
    const r=await x.call('account/login/start',{type:'chatgpt'});log('login url',new URL(r.authUrl).origin);await x.call('account/login/cancel',{loginId:r.loginId});x.stop();
    const claude=await c.claude();log('claude',(await run(claude,['--version'])).out.trim());
    const {initWhisper}=require('@fugood/whisper.node');
    await initWhisper({filePath:path.join(dir,'nope.bin'),useGpu:false}).then(()=>{throw Error('unexpected')},e=>{if(/dlopen|specified module|not found for|procedure/i.test(e.message)&&!/model|file/i.test(e.message))throw e;log('whisper loaded:',e.message)});
    // Справжнє оновлення: стара версія бачить останній реліз на GitHub, качає його, ставить і запускає.
    const {Updater}=require('../lib/updater.cjs');let shown=0;
    const u=new Updater({repo:'LikeJuggger/Maria-Studio',version:'0.0.1',dir:path.join(dir,'update'),emit:e=>{shown=e.progress},quit:()=>log('app would close now')});
    log('update found',JSON.stringify(await u.check()));log('installed',await u.install(),'progress',shown);
    log('SMOKE OK');app.exit(0);
  }catch(e){log('SMOKE FAIL',e.stack);app.exit(1)}
});
