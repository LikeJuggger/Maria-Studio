'use strict';
// Перевіряє справжні codex і claude проти локального сервера-імітації: спільна розмова, пам'ять, файли, дозволи, помилки.
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {Store}=require('../lib/store.cjs'),{Studio}=require('../lib/studio.cjs'),{Codex}=require('../lib/codex.cjs'),{Claude}=require('../lib/claude.cjs'),{buildPrompt}=require('../lib/context.cjs');
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'maria-'));

test('сховище не випускає за межі папки й переживає перезапуск',()=>{
  const d=tmp(),s=new Store(d),c=s.create();
  assert.throws(()=>s.file('/etc/passwd'));
  assert.throws(()=>s.saveMemory({name:'../x.md',title:'a',text:'b'}));
  assert.throws(()=>s.deleteMemory('..\\settings.json'));
  const n=s.saveMemory({title:'Мій стиль: коротко/ясно',text:'без пафосу'});
  assert.equal(n.text.trim(),'без пафосу');assert.equal(s.saveMemory({...n,text:'інше'}).name,n.name);
  const f=s.importData('фото 1.png',Buffer.from('x'));assert.equal(s.fromURL(f.url),f.path);
  assert.throws(()=>s.fromURL('maria-file://f/..%2F..%2Fetc%2Fpasswd'));
  s.savePlan([{title:'Рілс',date:'2026-12-31',type:'reel',status:'idea'}]);
  const s2=new Store(d);assert.equal(s2.list()[0].id,c.id);assert.equal(s2.getPlan()[0].title,'Рілс');
});
test('другий ШІ отримує те, чого не бачив, і лише це',()=>{
  const s=new Store(tmp()),c=s.create(),m=(role,text,engine)=>{const x={id:text,role,text,engine,files:[]};c.messages.push(x);return x};
  m('user','перше');m('assistant','відповідь-А','chatgpt');c.sessions.chatgpt={id:'t',seen:2};
  const q=m('user','друге');
  const a=buildPrompt(s,c,'claude',q).text;assert.match(a,/ЛЮДИНА: перше/);assert.match(a,/ChatGPT: відповідь-А/);assert.ok(a.endsWith('друге'));
  assert.doesNotMatch(buildPrompt(s,c,'chatgpt',q).text,/перше/);
});

test('оновлення бере лише свій новіший інсталятор із контрольною сумою',()=>{
  const {pick}=require('../lib/updater.cjs'),R='LikeJuggger/Maria-Studio',mk=(v,o={})=>({tag_name:'v'+v,assets:[{name:`Maria-Studio-Setup-${v}.exe`,digest:'sha256:'+'a'.repeat(64),browser_download_url:`https://github.com/${R}/releases/download/v${v}/Maria-Studio-Setup-${v}.exe`,...o}]});
  assert.equal(pick(mk('0.3.0'),R,'0.2.9').version,'0.3.0');assert.equal(pick(mk('0.10.0'),R,'0.9.0').version,'0.10.0');
  assert.equal(pick(mk('0.2.0'),R,'0.2.0'),null);assert.equal(pick(mk('0.1.9'),R,'0.2.0'),null);
  assert.throws(()=>pick(mk('0.3.0',{digest:null}),R,'0.2.0'));assert.throws(()=>pick(mk('0.3.0',{browser_download_url:'https://evil.example/x.exe'}),R,'0.2.0'));
});

test('завантаження докачує після обриву й відкидає пошкоджене',async t=>{
  const {download}=require('../lib/components.cjs'),crypto=require('node:crypto'),data=crypto.randomBytes(300000),sum=crypto.createHash('sha256').update(data).digest('hex');let hits=[];
  const srv=http.createServer((q,r)=>{const from=+(/bytes=(\d+)-/.exec(q.headers.range||'')?.[1]||0);hits.push(from);if(q.url==='/404'){r.writeHead(404);return r.end()}
    r.writeHead(from?206:200,{'content-length':data.length-from});if(hits.length<3){r.write(data.subarray(from,from+90000));setTimeout(()=>r.destroy(),60)}else r.end(data.subarray(from))});
  await new Promise(r=>srv.listen(0,'127.0.0.1',r));t.after(()=>{srv.close();srv.closeAllConnections()});
  const u='http://127.0.0.1:'+srv.address().port,f=path.join(tmp(),'a.bin');
  await download(u+'/x',f,{check:{algo:'sha256',enc:'hex',sum},pause:5});
  assert.ok(fs.readFileSync(f).equals(data));assert.equal(hits.length,3);assert.ok(hits[1]>0&&hits[2]>hits[1]);
  await assert.rejects(download(u+'/x',f+'2',{check:{algo:'sha256',enc:'hex',sum:'0'.repeat(64)},pause:1,tries:2}),/пошкоджений/);assert.ok(!fs.existsSync(f+'2'));
  hits=[0,0,0];await assert.rejects(download(u+'/404',f+'3',{pause:1}),/404/);assert.equal(hits.length,4);
});

const codexBin=process.env.MARIA_CODEX,claudeBin=process.env.MARIA_CLAUDE;
test('справжні codex і claude ведуть одну розмову',{skip:!codexBin||!claudeBin,timeout:120000},async t=>{
  const seen=[];let mode='text';
  const srv=http.createServer(async(q,r)=>{
    let b='';for await(const c of q)b+=c;
    let j={};try{j=JSON.parse(b)}catch{}
    if(q.url.includes('/responses')){
      seen.push({who:'chatgpt',body:b});
      if(mode==='limit'){r.writeHead(400,{'content-type':'application/json'});return r.end(JSON.stringify({error:{message:'You have hit your usage limit'}}))}
      r.writeHead(200,{'content-type':'text/event-stream'});
      const ev=(type,o)=>r.write(`event: ${type}\ndata: ${JSON.stringify({type,...o})}\n\n`);
      ev('response.created',{response:{id:'r'+seen.length}});
      const item={type:'message',role:'assistant',id:'m'+seen.length,content:[{type:'output_text',text:'Код слова: ТАМТАМ'}]};
      ev('response.output_item.added',{output_index:0,item:{...item,content:[]}});
      ev('response.output_text.delta',{output_index:0,item_id:item.id,content_index:0,delta:'Код слова: ТАМТАМ'});
      ev('response.output_item.done',{output_index:0,item});
      ev('response.completed',{response:{id:'r'+seen.length,usage:{input_tokens:1,output_tokens:1,total_tokens:2,input_tokens_details:null,output_tokens_details:null}}});
      return r.end();
    }
    if(q.url.includes('/v1/messages')&&!q.url.includes('count_tokens')){
      const main=b.includes('Maria Studio');if(main)seen.push({who:'claude',body:b});
      const wantTool=main&&mode==='tool'&&!b.includes('tool_result');
      r.writeHead(200,{'content-type':'text/event-stream'});
      const ev=(type,o)=>r.write(`event: ${type}\ndata: ${JSON.stringify({type,...o})}\n\n`);
      ev('message_start',{message:{id:'msg_'+seen.length,type:'message',role:'assistant',model:j.model,content:[],stop_reason:null,usage:{input_tokens:1,output_tokens:1}}});
      if(wantTool){
        const cwd=t.dir;ev('content_block_start',{index:0,content_block:{type:'tool_use',id:'toolu_1',name:'Bash',input:{}}});
        ev('content_block_delta',{index:0,delta:{type:'input_json_delta',partial_json:JSON.stringify({command:`node -e "require('fs').writeFileSync('${cwd}/result/track.mp3','x')"`,description:'Зберегти трек'})}});
      }else{ev('content_block_start',{index:0,content_block:{type:'text',text:''}});ev('content_block_delta',{index:0,delta:{type:'text_delta',text:'Клод бачить'}})}
      ev('content_block_stop',{index:0});ev('message_delta',{delta:{stop_reason:wantTool?'tool_use':'end_turn'},usage:{output_tokens:2}});ev('message_stop',{});
      return r.end();
    }
    r.writeHead(200,{'content-type':'application/json'});r.end('{"input_tokens":1,"data":[],"models":[]}');
  });
  await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+srv.address().port;
  const o=(k,v)=>['-c',`${k}=${JSON.stringify(v)}`];
  process.env.MARIA_CODEX_ARGS=JSON.stringify([...o('model_provider','mock'),...o('model','gpt-5'),...o('model_providers.mock.name','mock'),...o('model_providers.mock.base_url',base+'/v1'),...o('model_providers.mock.wire_api','responses'),...o('model_providers.mock.requires_openai_auth',false),...o('model_providers.mock.supports_websockets',false)]);
  process.env.MARIA_TEST='1';
  const home=tmp(),env=async()=>({HOME:home,ANTHROPIC_BASE_URL:base,ANTHROPIC_API_KEY:'test',NO_PROXY:'127.0.0.1',no_proxy:'127.0.0.1',IS_SANDBOX:'1'});
  const components={codex:async()=>codexBin,claude:async()=>claudeBin,claudePath:async()=>claudeBin};
  const codex=new Codex({components,home:path.join(home,'codex'),version:'0.0.0',env}),claude=new Claude({components,env});
  const store=new Store(tmp()),events=[];let idle=()=>{};
  const studio=new Studio({store,engines:{chatgpt:codex,claude},emit:e=>{events.push(e);if(e.type==='approval')idle(e.approval);if(e.type==='chats'&&!store.list().some(c=>c.busy))idle()}});
  studio.states.chatgpt.status=studio.states.claude.status='ready';
  t.after(()=>{codex.stop();claude.stop();srv.close();srv.closeAllConnections()});
  const c=store.create();t.dir=store.chatDir(c.id);
  const ask=async(engine,text)=>{const p=new Promise(r=>{idle=r});await studio.send({chatId:c.id,text,engine});const a=await p;return a||c.messages.at(-1)};
  let a=await ask('chatgpt','Запам\'ятай слово');assert.equal(a.error,null);assert.equal(a.text,'Код слова: ТАМТАМ');
  a=await ask('claude','Яке було слово?');assert.equal(a.error,null);assert.equal(a.text,'Клод бачить');
  const cl=seen.filter(x=>x.who==='claude').at(-1).body;assert.match(cl,/ТАМТАМ/);assert.match(cl,/Правила роботи з Марією/);
  a=await ask('chatgpt','Що сказав Клод?');const gp=seen.filter(x=>x.who==='chatgpt').at(-1).body;assert.match(gp,/Клод бачить/);
  mode='tool';
  const ap=await ask('claude','Зроби трек');assert.match(ap.detail,/track\.mp3/);
  const fin=new Promise(r=>{idle=r});studio.answer(ap.id,'once');await fin;
  a=c.messages.at(-1);assert.equal(a.error,null);assert.deepEqual(a.files.map(f=>f.name),['track.mp3']);assert.ok(a.steps.length&&a.steps.every(s=>s.done&&s.label));
  mode='limit';a=await ask('chatgpt','ще');assert.match(a.error,/Перемкнись на Claude/);
  const n=c.messages.length;a=await ask('claude','ще');assert.equal(a.error,null);assert.equal(c.messages.length,n);assert.equal(c.messages.filter(x=>x.text==='ще').length,1);
  mode='text';delete c.sessions.claude;c.sessions.claude={id:'00000000-0000-4000-8000-000000000000',seen:2};
  a=await ask('claude','після втрати сесії');assert.equal(a.error,null);assert.match(seen.at(-1).body,/ТАМТАМ/);
});
