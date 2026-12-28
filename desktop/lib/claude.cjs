'use strict';
// Claude: звичайний незмінений Claude Code, у який людина увійшла сама. Вхід веде сам Claude Code, програма його даних не бачить.
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const {line}=require('./codex.cjs');
const {run}=require('./components.cjs');
const {cmdLabel}=require('./codex.cjs');
const MIME={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp'};

class Claude{
  constructor({components,env=()=>({})}){Object.assign(this,{components,env});this.live=new Set()}
  async _env(){const e={...process.env,...await this.env()};if(!process.env.MARIA_TEST){delete e.ANTHROPIC_API_KEY;delete e.ANTHROPIC_AUTH_TOKEN}delete e.ELECTRON_RUN_AS_NODE;return e}
  async account(){
    const bin=await this.components.claudePath();if(!bin)return null;
    const r=await run(bin,['auth','status'],{env:await this._env()});
    try{const s=JSON.parse(r.out);return s.loggedIn?{type:'claude',email:s.email||s.account?.email||null}:null}catch{return null}
  }
  async login(signal){
    const bin=await this.components.claude();
    if(await this.account())return;
    const env=await this._env();
    await new Promise((ok,no)=>{
      // Власне вікно Claude Code: якщо браузер попросить код, його є куди вставити.
      const p=process.platform==='win32'
        ?spawn('cmd.exe',['/d','/c','start','"Claude"','/wait',`"${bin}"`,'auth','login'],{env,windowsHide:true,windowsVerbatimArguments:true})
        :spawn(bin,['auth','login'],{env,stdio:'ignore'});
      const poll=setInterval(async()=>{if(await this.account().catch(()=>null))end(ok)},4000);
      const timer=setTimeout(()=>end(()=>no(Error('Вхід не завершено. Спробуй ще раз.'))),10*60000);
      const end=f=>{clearInterval(poll);clearTimeout(timer);signal?.removeEventListener('abort',stop);f()};
      const stop=()=>{p.kill();end(()=>no(Error('Вхід скасовано.')))};
      signal?.addEventListener('abort',stop);
      p.on('error',()=>end(()=>no(Error('Не вдалося відкрити вхід у Claude.'))));
      p.on('close',async()=>{const a=await this.account().catch(()=>null);end(()=>a?ok():no(Error('Вхід у Claude не завершено. Спробуй ще раз.')))});
    });
  }
  async run({session,cwd,writable,instructions,text,images=[],signal,on,approve}){
    const bin=await this.components.claude(),env=await this._env();
    signal.throwIfAborted();
    // Довгі інструкції кладемо у файл: командний рядок Windows має обмежену довжину.
    const rules=path.join(cwd,'work','.instructions.md');fs.mkdirSync(path.dirname(rules),{recursive:true});fs.writeFileSync(rules,instructions);
    const args=['-p','--input-format','stream-json','--output-format','stream-json','--verbose','--include-partial-messages',
      '--permission-prompt-tool','stdio','--permission-mode','acceptEdits','--setting-sources','project','--strict-mcp-config',
      '--append-system-prompt-file',rules,'--allowedTools','Read,Glob,Grep,WebSearch,WebFetch,Bash(ffmpeg:*),PowerShell(ffmpeg:*)','--add-dir',...writable];
    if(session)args.push('--resume',session);
    return new Promise((ok,no)=>{
      const p=spawn(bin,args,{cwd,env,windowsHide:true});this.live.add(p);
      let buf='',err='',result=null,any=false,streamed=false,killer;
      const write=m=>{if(p.stdin.writable)p.stdin.write(line(m))};
      p.stdin.on('error',()=>{});
      const stop=()=>{write({type:'control_request',request_id:'stop',request:{subtype:'interrupt'}});killer=setTimeout(()=>p.kill(),4000)};
      signal.addEventListener('abort',stop);
      const say=t=>{on.text(t);any=true};
      const handle=async m=>{
        if(m.type==='system'&&m.subtype==='init')on.session(m.session_id);
        else if(m.type==='stream_event'&&!m.parent_tool_use_id){
          const e=m.event;
          if(e.type==='message_start')streamed=false;
          if(e.type==='content_block_start'&&e.content_block.type==='text'&&any)say('\n\n');
          if(e.type==='content_block_delta'&&e.delta.type==='text_delta'){streamed=true;say(e.delta.text)}
        }
        else if(m.type==='assistant'&&!m.parent_tool_use_id){
          for(const b of m.message.content){
            if(b.type==='tool_use')on.step({id:b.id,label:label(b),done:false});
            else if(b.type==='text'&&!streamed&&b.text&&!m.error)say(b.text);
          }
        }
        else if(m.type==='user'&&!m.parent_tool_use_id&&Array.isArray(m.message?.content)){for(const b of m.message.content)if(b.type==='tool_result')on.step({id:b.tool_use_id,done:true})}
        else if(m.type==='control_request'&&m.request?.subtype==='can_use_tool'){
          const r=m.request;let a='no';
          try{a=await approve({title:'Claude хоче виконати дію на комп\'ютері',detail:[r.input?.description,r.input?.command||r.input?.file_path||r.input?.url||r.tool_name].filter(Boolean).join('\n')})}catch{}
          write({type:'control_response',response:{subtype:'success',request_id:m.request_id,response:a==='no'?{behavior:'deny',message:'Людина не дозволила. Запропонуй інший шлях.'}:{behavior:'allow',updatedInput:r.input}}});
        }
        else if(m.type==='result'){result=m;p.stdin.end()}
      };
      p.stdout.setEncoding('utf8');
      p.stdout.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\n'))>=0){const l=buf.slice(0,i).trim();buf=buf.slice(i+1);if(l){let m;try{m=JSON.parse(l)}catch{continue}handle(m)}}});
      p.stderr.on('data',d=>{err=(err+d).slice(-4000)});
      const end=f=>{clearTimeout(killer);this.live.delete(p);signal.removeEventListener('abort',stop);f()};
      p.on('error',()=>end(()=>no(Error('Claude не запустився. Підключи його ще раз у налаштуваннях.'))));
      p.on('close',()=>end(()=>{
        if(signal.aborted)return ok({stopped:true,files:[]});
        if(result&&!result.is_error&&result.subtype==='success')return ok({files:[]});
        const t=[result?.result,...(result?.errors||[]),err].filter(Boolean).join(' ');
        if(session&&/No conversation found/i.test(t))return no(Object.assign(Error(t),{lostSession:true}));
        no(Error(explain(t)));
      }));
      write({type:'user',session_id:'',parent_tool_use_id:null,message:{role:'user',content:[
        ...images.filter(f=>MIME[path.extname(f).toLowerCase()]).map(f=>({type:'image',source:{type:'base64',media_type:MIME[path.extname(f).toLowerCase()],data:fs.readFileSync(f).toString('base64')}})),
        {type:'text',text}]}});
    });
  }
  stop(){for(const p of this.live)p.kill()}
}
function label(b){
  const f=String(b.input?.file_path||b.input?.command||'');
  if(/^(Write|Edit|MultiEdit|NotebookEdit)$/.test(b.name))return/memory[\\/]/.test(f)?'Записую в пам\'ять':'Створюю файли';
  if(/^(Bash|PowerShell)$/.test(b.name))return cmdLabel(f);
  if(/^Web/.test(b.name))return'Шукаю в інтернеті';
  if(/^(Read|Glob|Grep)$/.test(b.name))return/memory[\\/]/.test(f)?'Звіряюсь із пам\'яттю':'Дивлюся файли';
  return'Працюю над завданням';
}
function explain(t){
  if(/limit/i.test(t)&&/usage|reached|hit|reset/i.test(t))return'Ліміт Claude на зараз вичерпано. Перемкнись на ChatGPT: розмова збережеться. Або зачекай, поки ліміт оновиться.';
  if(/log ?in|authenticat|401|OAuth/i.test(t))return'Claude просить увійти ще раз. Відкрий налаштування й натисни «Підключити».';
  if(/connect|network|ENOTFOUND|ECONN|fetch failed/i.test(t))return'Немає зв\'язку з Claude. Перевір інтернет і спробуй ще раз.';
  return'Claude не зміг відповісти. '+t.trim().slice(0,300);
}
module.exports={Claude,explain};
