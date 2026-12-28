'use strict';
// ChatGPT: офіційний codex app-server, вхід через підписку людини. Токени зберігає сам Codex, програма їх не бачить.
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const {EventEmitter}=require('node:events');

// Рядок, обрізаний посеред смайлика, рушій мовчки відкидає й не відповідає, тому такі половинки прибираємо.
const line=m=>JSON.stringify(m,(k,v)=>typeof v==='string'?v.toWellFormed():v)+'\n';

class Codex extends EventEmitter{
  constructor({components,home,version,env=()=>({})}){super();Object.assign(this,{components,home,version,env});this.proc=null;this.wait=new Map();this.turns=new Map();this.seq=1;this.loaded=new Set()}
  async start(onProgress){
    if(this.proc)return;
    if(this.starting)return this.starting;
    return this.starting=(async()=>{
      const bin=await this.components.codex(onProgress);
      fs.mkdirSync(this.home,{recursive:true});
      const extra=process.env.MARIA_CODEX_ARGS?JSON.parse(process.env.MARIA_CODEX_ARGS):[];
      const env={...process.env,...await this.env(),CODEX_HOME:this.home};
      delete env.OPENAI_API_KEY;delete env.ELECTRON_RUN_AS_NODE;
      const p=spawn(bin,[...extra,'app-server','--listen','stdio://'],{env,windowsHide:true,stdio:['pipe','pipe','pipe']});
      this.proc=p;this.errTail='';let buf='';
      p.stdout.setEncoding('utf8');
      p.stdout.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\n'))>=0){const l=buf.slice(0,i).trim();buf=buf.slice(i+1);if(l){let m;try{m=JSON.parse(l)}catch{continue}this._message(m)}}});
      p.stderr.on('data',d=>{this.errTail=(this.errTail+d).slice(-4000)});
      p.stdin.on('error',()=>{});
      const gone=()=>{if(this.proc!==p)return;this.proc=null;this.loaded.clear();const e=Error('ChatGPT несподівано зупинився. Спробуй ще раз.');for(const w of this.wait.values())w.no(e);this.wait.clear();for(const t of this.turns.values())t.no(e);this.turns.clear();this.emit('exit')};
      p.on('error',gone);p.on('close',gone);
      await this.call('initialize',{clientInfo:{name:'maria_studio',title:'Maria Studio',version:this.version},capabilities:{experimentalApi:false,requestAttestation:false}});
      this._send({method:'initialized'});
      if(process.platform==='win32')await this._sandbox();
    })().catch(e=>{this.stop();throw e}).finally(()=>{this.starting=null});
  }
  async _sandbox(){
    // Захист Windows: ШІ може змінювати файли лише у своїй папці.
    try{
      const r=await this.call('windowsSandbox/readiness');
      if(r.status==='ready')return;
      const done=new Promise(ok=>{const t=setTimeout(ok,60000);this.once('windowsSandbox/setupCompleted',()=>{clearTimeout(t);ok()})});
      await this.call('windowsSandbox/setupStart',{mode:'unelevated'});await done;
    }catch{}
  }
  _send(m){if(!this.proc)throw Error('ChatGPT не запущено.');this.proc.stdin.write(line(m))}
  call(method,params){const id=this.seq++;return new Promise((ok,no)=>{this.wait.set(id,{ok,no});try{this._send({id,method,params})}catch(e){this.wait.delete(id);no(e)}})}
  _message(m){
    if(m.id!==undefined&&!m.method){const w=this.wait.get(m.id);if(!w)return;this.wait.delete(m.id);m.error?w.no(Object.assign(Error(m.error.message||'Помилка ChatGPT'),{rpc:true})):w.ok(m.result);return}
    if(m.id!==undefined)return void this._ask(m);
    const p=m.params||{},t=p.threadId&&this.turns.get(p.threadId);
    if(t)t.on(m.method,p);
    if(m.method!=='error')this.emit(m.method,p);   // подія 'error' без слухача зупинила б усю програму
  }
  async _ask(m){
    const p=m.params||{},t=this.turns.get(p.threadId);let result;
    try{
      if(m.method==='item/commandExecution/requestApproval'||m.method==='item/fileChange/requestApproval'){
        const a=t?await t.approve({title:m.method.includes('fileChange')?'ChatGPT хоче змінити файли поза своєю папкою':'ChatGPT хоче виконати дію на комп\'ютері',detail:[p.reason,p.command||p.grantRoot].filter(Boolean).join('\n')}):'no';
        result={decision:a==='once'?'accept':a==='session'?'acceptForSession':'decline'};
      }
    }catch{}
    if(!this.proc)return;
    if(result)this._send({id:m.id,result});
    else this._send({id:m.id,error:{code:-32601,message:'Not supported by this client'}});
  }
  async account(){await this.start();const r=await this.call('account/read',{refreshToken:false});return r.account||(r.requiresOpenaiAuth?null:{type:'local'})}
  async login(open,signal){
    await this.start();
    const r=await this.call('account/login/start',{type:'chatgpt'});
    return new Promise((ok,no)=>{
      const end=f=>{clearTimeout(timer);this.off('account/login/completed',done);this.off('exit',gone);signal?.removeEventListener('abort',stop);f()};
      const done=p=>{if(p.loginId&&p.loginId!==r.loginId)return;end(()=>p.success?ok():no(Error('Вхід не завершено. Спробуй ще раз.')))};
      const gone=()=>end(()=>no(Error('ChatGPT зупинився під час входу. Спробуй ще раз.')));
      const stop=()=>{this.call('account/login/cancel',{loginId:r.loginId}).catch(()=>{});end(()=>no(Error('Вхід скасовано.')))};
      const timer=setTimeout(stop,10*60000);
      this.on('account/login/completed',done);this.on('exit',gone);signal?.addEventListener('abort',stop);
      Promise.resolve(open(r.authUrl)).catch(()=>stop());
    });
  }
  async logout(){await this.start();await this.call('account/logout')}
  async run({session,cwd,writable,instructions,text,images=[],signal,on,approve}){
    await this.start();
    const common={cwd,approvalPolicy:'on-request',sandbox:'workspace-write',developerInstructions:instructions};
    let id=session;
    if(id&&!this.loaded.has(id)){try{await this.call('thread/resume',{threadId:id,...common,excludeTurns:true})}catch(e){if(!e.rpc)throw e;throw Object.assign(e,{lostSession:true})}}
    if(!id)id=(await this.call('thread/start',common)).thread.id;
    this.loaded.add(id);on.session(id);
    signal.throwIfAborted();
    return new Promise((ok,no)=>{
      let turnId=null,stopped=false,extra=[],mute;const texts=new Map();
      let over=false;const finish=(f,v)=>{if(over)return;over=true;clearTimeout(mute);this.turns.delete(id);signal.removeEventListener('abort',stop);f(v)};
      const stop=()=>{stopped=true;if(turnId)this.call('turn/interrupt',{threadId:id,turnId}).catch(()=>{});setTimeout(()=>finish(ok,{stopped:true,files:extra}),5000)};   // не чекаємо на рушій, що мовчить
      signal.addEventListener('abort',stop);
      this.turns.set(id,{approve,no:e=>finish(no,e),on:(method,p)=>{
        const it=p.item;
        if(method==='turn/started'){turnId=p.turn.id;if(stopped)stop()}
        else if(method==='item/agentMessage/delta'){if(!texts.has(p.itemId)&&texts.size)on.text('\n\n');texts.set(p.itemId,(texts.get(p.itemId)||'')+p.delta);on.text(p.delta)}
        else if(method==='item/started'||method==='item/completed'){
          const done=method==='item/completed';
          if(it.type==='agentMessage'){if(done&&!texts.has(it.id)&&it.text){if(texts.size)on.text('\n\n');texts.set(it.id,it.text);on.text(it.text)}}
          else if(it.type==='imageGeneration'&&done&&it.savedPath)extra.push(it.savedPath);
          const label=LABEL[it.type]?.(it);if(label)on.step({id:it.id,label,done});
        }
        else if(method==='turn/completed'){
          const s=p.turn.status;
          if(s==='completed'||s==='interrupted')finish(ok,{stopped:s==='interrupted',files:extra});
          else finish(no,Error(explain(p.turn.error)));
        }
      }});
      mute=setTimeout(()=>finish(no,Error('ChatGPT не відповів. Спробуй ще раз.')),90000);
      this.call('turn/start',{threadId:id,cwd,approvalPolicy:'on-request',
        sandboxPolicy:{type:'workspaceWrite',writableRoots:writable,networkAccess:true,excludeTmpdirEnvVar:false,excludeSlashTmp:false},
        input:[{type:'text',text,text_elements:[]},...images.map(f=>({type:'localImage',path:f}))]
      }).then(r=>{clearTimeout(mute);turnId=turnId||r.turn.id;if(stopped)stop()},e=>{clearTimeout(mute);finish(no,e)});
    });
  }
  stop(){const p=this.proc;this.proc=null;p?.kill()}
}
const cmdLabel=c=>/ffmpeg/i.test(c)?'Працюю з відео та звуком':/memory[\\/]/.test(c)?'Звіряюсь із пам\'яттю':'Працюю з файлами';
const LABEL={
  commandExecution:i=>cmdLabel(i.command||''),
  fileChange:i=>i.changes?.some(c=>/memory[\\/]/.test(c.path))?'Записую в пам\'ять':'Створюю файли',
  webSearch:()=>'Шукаю в інтернеті',imageGeneration:()=>'Малюю зображення',imageView:()=>'Дивлюся зображення',
  mcpToolCall:()=>'Користуюся інструментом',reasoning:()=>'Думаю'
};
function explain(e){
  const t=String(e?.message||''),i=JSON.stringify(e?.codexErrorInfo||'');
  if(/usageLimit|usage limit/i.test(i+t))return'Ліміт ChatGPT на зараз вичерпано. Перемкнись на Claude: розмова збережеться. Або зачекай, поки ліміт оновиться.';
  if(/unauthorized|401|log ?in/i.test(i+t))return'ChatGPT просить увійти ще раз. Відкрий налаштування й натисни «Підключити».';
  if(/connection|stream|network|disconnected/i.test(i+t))return'Немає зв\'язку з ChatGPT. Перевір інтернет і спробуй ще раз.';
  return'ChatGPT не зміг відповісти. '+t.slice(0,300);
}
module.exports={Codex,line,explain,cmdLabel};
