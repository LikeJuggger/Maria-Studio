'use strict';
// Диспетчер: розмови, перемикання ШІ зі спільним контекстом, дозволи, розбір відео.
const fs=require('node:fs');
const path=require('node:path');
const {uid,now}=require('./store.cjs');
const {instructions,buildPrompt}=require('./context.cjs');
const ENGINES=['chatgpt','claude'];
const LOOKABLE=/\.(png|jpe?g|webp|gif)$/i;

const REEL_TASK=`Розбери це відео для Марії. Спирайся тільки на кадри, склейки й розшифровку з даних розбору. Чого не видно або не чути, так і скажи.
Структура відповіді:
**Суть** одним реченням.
**Перші 3 секунди**: що показано, сказано й написано, чим це чіпляє.
**Структура** з таймкодами у вигляді 0:03.
**Монтаж і картинка**: темп склейок, плани, текст на екрані, звук.
**Чому може працювати**: це припущення, бо внутрішньої статистики чужого відео ми не бачимо.
**Що взяти тобі**: 2–3 ідеї під досвід Марії, без копіювання тексту автора.
Коротко, без води.`;

class Studio{
  constructor({store,engines,media,record,emit}){
    Object.assign(this,{store,engines,media,record,emit});
    this.runs=new Map();this.approvals=new Map();this.trusted=new Set();this.connecting=new Map();
    this.states=Object.fromEntries(ENGINES.map(e=>[e,{status:'off',progress:null,account:null,error:null}]));
  }
  engineOk(e){if(!ENGINES.includes(e))throw Error('Невідомий ШІ.');return e}
  setEngine(e,patch){this.states[e]={...this.states[e],progress:null,error:null,...patch};this.emit({type:'engine',engine:e,state:this.states[e]})}
  chats(){this.emit({type:'chats',chats:this.store.list()})}
  async refresh(){
    await Promise.all(ENGINES.map(async e=>{
      try{
        if(!await this.engines[e].installed())return;
        const a=await this.engines[e].account();
        if(!this.connecting.has(e))this.setEngine(e,a?{status:'ready',account:a.email||null}:{status:'off',account:null});
      }catch(err){if(!this.connecting.has(e))this.setEngine(e,{status:'error',error:err.message})}
    }));
  }
  async connect(e){
    this.engineOk(e);
    this.connecting.get(e)?.abort();
    const ctl=new AbortController();this.connecting.set(e,ctl);
    try{
      this.setEngine(e,{status:'installing',progress:0});
      await this.engines[e].install(p=>{if(this.connecting.get(e)===ctl)this.setEngine(e,{status:'installing',progress:p})});
      ctl.signal.throwIfAborted();
      if(!await this.engines[e].account()){this.setEngine(e,{status:'login'});await this.engines[e].login(ctl.signal)}
      const a=await this.engines[e].account();
      if(!a)throw Error('Вхід не завершено. Спробуй ще раз.');
      // Якщо раніше обраний ШІ не підключений, обираємо цей.
      if(this.states[this.store.settings.engine].status!=='ready')this.store.saveSettings({engine:e});
      if(this.connecting.get(e)===ctl)this.setEngine(e,{status:'ready',account:a.email||null});
    }catch(err){if(this.connecting.get(e)===ctl)this.setEngine(e,{status:'error',error:err.message})}
    finally{if(this.connecting.get(e)===ctl)this.connecting.delete(e)}
  }
  async disconnect(e){
    this.engineOk(e);this.connecting.get(e)?.abort();this.connecting.delete(e);
    if([...this.runs.values()].some(r=>r.engine===e))throw Error('Спершу зупини розмову, що зараз триває.');
    await this.engines[e].logout();this.setEngine(e,{status:'off',account:null});
  }
  async send({chatId,text='',files=[],engine,context,images=[]}){
    const chat=this.store.get(chatId);engine=this.engineOk(engine||chat.engine);
    text=String(text).trim();
    if(chat.busy)throw Error('Дочекайся відповіді або зупини її.');
    if(!text&&!files.length)throw Error('Напиши щось або додай файл.');
    if(this.states[engine].status!=='ready')throw Error((engine==='claude'?'Claude':'ChatGPT')+' ще не підключений.');
    const inbox=path.join(this.store.chatDir(chatId),'inbox');
    const own=files.map(f=>{const r=this.store.inside(f);return r.startsWith(this.store.chatDir(chatId)+path.sep)?this.store.file(r):this.store.importFile(r,inbox)});
    // Повтор після помилки замінює невдалу спробу, а не дублює її.
    const[u,a]=chat.messages.slice(-2);
    if(a?.error&&!a.text&&u?.role==='user'&&u.text===text){chat.messages.splice(-2);if(u.context&&!context){context=u.context;images=u.images||[]}for(const s of Object.values(chat.sessions))s.seen=Math.min(s.seen||0,chat.messages.length)}
    const msg={id:uid(),role:'user',engine:null,text,files:own,steps:[],error:null,time:now(),...(context?{context,images}:{})};
    chat.messages.push(msg);chat.engine=engine;chat.updated=now();chat.busy=true;
    if(chat.title==='Нова розмова')chat.title=(text.split('\n')[0]||own[0]?.name||'Розмова').slice(0,60);
    this.store.save(chat);
    if(this.store.settings.engine!==engine)this.store.saveSettings({engine});
    const{context:_,images:__,...shown}=msg;
    this.emit({type:'message',chatId,message:shown});
    this.chats();
    this._reply(chat,engine,msg,[...images,...own.map(f=>f.path)].filter(f=>LOOKABLE.test(f)).slice(0,12)).catch(e=>console.error(e));
    return shown;
  }
  async _reply(chat,engine,msg,images){
    const id=chat.id,ctl=new AbortController(),before=this.store.snapshot(id);
    this.runs.set(id,{ctl,engine});
    const ans={id:uid(),role:'assistant',engine,text:'',files:[],steps:[],error:null,time:now()};
    chat.messages.push(ans);this.emit({type:'message',chatId:id,message:{...ans}});
    let lastSave=Date.now();
    const on={
      session:s=>{chat.sessions[engine]={...chat.sessions[engine],id:s}},
      text:t=>{if(!ans.text)t=t.trimStart();if(!t)return;ans.text+=t;this.emit({type:'delta',chatId:id,messageId:ans.id,text:t});if(Date.now()-lastSave>3000){lastSave=Date.now();this.store.save(chat)}},
      step:s=>{
        const old=ans.steps.find(x=>x.id===s.id);if(!old&&!s.label)return;
        const step=old?Object.assign(old,{done:s.done}):{id:s.id,label:s.label,done:!!s.done};
        if(!old)ans.steps.push(step);
        this.emit({type:'step',chatId:id,messageId:ans.id,step:{...step}});
      }
    };
    const go=async()=>{
      const p=buildPrompt(this.store,chat,engine,msg);
      const r=await this.engines[engine].run({session:chat.sessions[engine]?.id,cwd:this.store.chatDir(id),writable:[this.store.chatDir(id),this.store.memoryDir,path.join(this.store.root,'plan')],
        instructions:instructions(this.store,chat),text:p.text,images,signal:ctl.signal,on,approve:a=>this._approve(chat,a,ctl.signal)});
      return{...r,memHash:p.memHash};
    };
    try{
      let r;
      // Якщо ШІ загубив свою сесію, починаємо нову і передаємо всю розмову зі свого зошита.
      try{r=await go()}catch(e){if(!e.lostSession)throw e;delete chat.sessions[engine];r=await go()}
      chat.sessions[engine]={...chat.sessions[engine],seen:chat.messages.length,memHash:r.memHash};
      for(const f of r.files||[])try{this.store.importFile(f,path.join(this.store.chatDir(id),'result'))}catch{}
      if(r.stopped&&!ans.text)ans.text='_Зупинено._';
    }catch(e){
      if(ctl.signal.aborted){if(!ans.text)ans.text='_Зупинено._'}
      else ans.error=e.message;
    }
    for(const s of ans.steps)s.done=true;
    ans.files=this.store.fresh(id,before);
    chat.busy=false;chat.updated=now();this.runs.delete(id);
    for(const a of chat.pending||[])this.answer(a.id,'no');
    if(!this.store.chats.has(id))return;
    this.store.save(chat);
    this.emit({type:'message',chatId:id,message:JSON.parse(JSON.stringify(ans))});
    this.emit({type:'memory'});this.emit({type:'plan'});this.chats();
    return ans;
  }
  _approve(chat,{title,detail},signal){
    if(signal.aborted)return Promise.resolve('no');
    if(this.trusted.has(chat.id))return Promise.resolve('once');
    const a={id:uid(),chatId:chat.id,title,detail:String(detail||'').slice(0,2000)};
    (chat.pending=chat.pending||[]).push(a);
    return new Promise(ok=>{
      const stop=()=>this.answer(a.id,'no');
      signal.addEventListener('abort',stop,{once:true});
      this.approvals.set(a.id,{chat,ok:v=>{signal.removeEventListener('abort',stop);ok(v)}});
      this.emit({type:'approval',approval:a});
    });
  }
  answer(id,v){
    const a=this.approvals.get(id);if(!a)return;
    this.approvals.delete(id);a.chat.pending=a.chat.pending.filter(x=>x.id!==id);
    if(v==='session'){this.trusted.add(a.chat.id);for(const p of[...a.chat.pending])this.answer(p.id,'once')}
    a.ok(['once','session'].includes(v)?v:'no');this.emit({type:'approval-done',id});
  }
  stop(id){this.runs.get(id)?.ctl.abort()}
  remove(id){this.stop(id);this.store.remove(id);this.trusted.delete(id);this.chats()}

  // ---- Розбір відео ----
  startReel({url,file}){
    let link=null;
    if(url)link=this.record.parseLink(url);else if(!file)throw Error('Встав посилання або додай відеофайл.');
    const chat=this.store.create('reel',link?'Розбір відео':path.basename(file,path.extname(file)));
    chat.reel={url:link||'',status:'opening',progress:null,video:null,error:null,transcript:null};
    this.store.save(chat);this.chats();this._reel(chat,file);
    return this.store.view(chat.id);
  }
  retry(id){const c=this.store.get(id);if(!c.reel)throw Error('Це не розбір відео.');if(c.busy)return;this._reel(c,c.reel.video?.path)}
  attach(id,file){const c=this.store.get(id);if(!c.reel)throw Error('Це не розбір відео.');if(c.busy)throw Error('Дочекайся завершення або зупини розбір.');this._reel(c,file)}
  async _reel(chat,file){
    const id=chat.id,ctl=new AbortController(),dir=this.store.chatDir(id),work=path.join(dir,'work'),inbox=path.join(dir,'inbox');
    const set=p=>{chat.reel={...chat.reel,progress:null,error:null,...p};if(this.store.chats.has(id))this.emit({type:'reel',chatId:id,reel:JSON.parse(JSON.stringify(chat.reel))})};
    chat.busy=true;this.runs.set(id,{ctl,engine:null});this.chats();
    try{
      const engine=[chat.engine,this.store.settings.engine,...ENGINES].find(e=>this.states[e].status==='ready');
      if(!engine)throw Error('Спершу підключи ChatGPT або Claude: саме він розбирає відео.');
      let video=file;
      const ready=path.join(inbox,'video.mp4');
      if(video!==ready){
        // Спершу інструменти, щоб не чекати їх посеред запису.
        set({status:'preparing'});await this.media.components.ffmpeg(p=>set({status:'preparing',progress:p}));
        let opt={},src=video&&this.store.inside(video);
        if(!src){
          src=path.join(work,'recording.webm');
          opt=await this.record.recordReel({url:chat.reel.url,out:src,signal:ctl.signal,onState:set});
          set({status:'preparing'});
        }
        const tmp=path.join(work,'video.mp4');
        await this.media.normalize(src,tmp,opt);
        fs.rmSync(ready,{force:true});fs.renameSync(tmp,ready);fs.rmSync(path.join(work,'recording.webm'),{force:true});
      }
      ctl.signal.throwIfAborted();
      const info=await this.media.probe(ready);
      if(!info.video||!info.duration)throw Error('У цьому файлі немає відео.');
      set({status:'preparing',video:this.store.file(ready)});this.store.save(chat);
      const[sheets,cuts]=[await this.media.sheets(ready,path.join(work,'frames'),info.duration),await this.media.cuts(ready)];
      let speech=null,speechNote='У відео немає звуку.';
      if(info.audio){
        try{speech=await this.media.transcribe(ready);speechNote=speech.segments.length?'':'Мови не чути: музика, шум або тиша.'}
        catch(e){speechNote='Розшифрувати мову не вдалося. Скажи про це Марії і не вигадуй, що говорять.'}
      }
      ctl.signal.throwIfAborted();
      set({status:'analyzing',transcript:speech?.segments||null});
      const ts=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
      const context=[chat.reel.url&&'Посилання: '+chat.reel.url,`Тривалість: ${info.duration.toFixed(1)} с, ${info.width}x${info.height}`,
        `Склейки (автоматично, приблизно): ${cuts.length?cuts.map(t=>t.toFixed(1)).join(', ')+' с':'не знайдено'}`,...sheets.map(s=>s.note),
        speech?.segments.length?'Розшифровка (автоматична, можливі помилки):\n'+speech.segments.map(s=>ts(s.t)+' '+s.text).join('\n'):speechNote,'Відео: '+ready].filter(Boolean).join('\n');
      chat.busy=false;this.runs.delete(id);
      await this.send({chatId:id,text:'Розбери це відео',engine,context:REEL_TASK+'\n\n'+context,images:sheets.map(s=>s.file)});
      await new Promise(r=>{const t=setInterval(()=>{if(!chat.busy){clearInterval(t);r()}},150)});
      const a=chat.messages.at(-1);
      set(a.error?{status:'error',error:a.error}:{status:'done'});
      const m=/\*\*Суть\*\*[\s:.–—-]*([^\n]{5,})/.exec(a.text);
      if(m&&/^(Розбір відео|video|recording)/i.test(chat.title))chat.title=m[1].replace(/[*_]/g,'').slice(0,60);
    }catch(e){set({status:'error',error:ctl.signal.aborted?'Розбір зупинено.':e.message})}
    finally{if(this.runs.get(id)?.ctl===ctl){this.runs.delete(id);chat.busy=false}if(this.store.chats.has(id)){this.store.save(chat);this.chats()}}
  }
}
module.exports={Studio,REEL_TASK};
