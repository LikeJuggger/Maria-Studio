'use strict';
// Усе, що знає програма, лежить звичайними файлами в одній папці:
//   memory/*.md  – спільна пам'ять обох ШІ;  plan/plan.json – план;  chats/<id>/chat.json – розмови;
//   chats/<id>/inbox – що додала людина;  chats/<id>/result – готові файли;  chats/<id>/work – чорнові.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');

const KINDS={image:/\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i,video:/\.(mp4|webm|mov|m4v|mkv)$/i,audio:/\.(mp3|wav|m4a|ogg|flac|aac|opus)$/i};
const kindOf=name=>Object.keys(KINDS).find(k=>KINDS[k].test(name))||'doc';
const uid=()=>crypto.randomUUID();
const now=()=>new Date().toISOString();

function writeAtomic(file,data){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const tmp=file+'.'+process.pid+'.tmp';
  fs.writeFileSync(tmp,data);
  fs.renameSync(tmp,file);
}
function readJSON(file,fallback){
  try{return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))}
  catch(err){
    // Зіпсований файл не затираємо: відкладаємо копію поруч.
    if(err.code!=='ENOENT'){try{fs.copyFileSync(file,file+'.broken-'+Date.now())}catch{}}
    return fallback;
  }
}
const cleanName=s=>String(s||'').replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').replace(/\s+/g,' ').replace(/[. ]+$/,'').trim().slice(0,80);

const FIRST_NOTES={
  about:'# Про Марію\n\nБарабанщиця, музикантка, коуч.\n',
  rules:'# Правила роботи з Марією\n\nСюди ШІ записує, що Марія виправила або попросила робити інакше.\n'
};

class Store{
  constructor(root){
    fs.mkdirSync(root,{recursive:true});
    this.root=fs.realpathSync(path.resolve(root));
    for(const d of ['memory','plan','chats','inbox'])fs.mkdirSync(path.join(this.root,d),{recursive:true});
    this.settingsFile=path.join(this.root,'settings.json');
    this.settings={name:'',goal:'',lang:'uk',engine:'chatgpt',...readJSON(this.settingsFile,{})};
    if(!fs.readdirSync(this.memoryDir).length)for(const [n,t] of Object.entries(FIRST_NOTES))fs.writeFileSync(path.join(this.memoryDir,n+'.md'),t);
    this.chats=new Map();
    for(const id of fs.readdirSync(path.join(this.root,'chats'))){
      const c=readJSON(path.join(this.root,'chats',id,'chat.json'),null);
      if(c&&c.id===id&&Array.isArray(c.messages)){
        c.busy=false;c.pending=[];c.sessions=c.sessions||{};
        if(c.reel&&!['done','error'].includes(c.reel.status))c.reel={...c.reel,status:'error',error:'Програму закрили до завершення розбору. Спробуй ще раз.'};
        this.chats.set(id,c);
      }
    }
  }
  get memoryDir(){return path.join(this.root,'memory')}
  chatDir(id){return path.join(this.root,'chats',id)}
  inside(file){
    if(typeof file!=='string'||!file)throw Error('Файл не вказано.');
    let real;try{real=fs.realpathSync(file)}catch{throw Error('Файл не знайдено.')}
    const rel=path.relative(this.root,real);
    if(!rel||rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('Цей файл поза папкою програми.');
    return real;
  }
  file(p){
    const real=this.inside(p),rel=path.relative(this.root,real).split(path.sep).map(encodeURIComponent).join('/');
    const st=fs.statSync(real);
    return{path:real,name:path.basename(real),kind:kindOf(real),url:'maria-file://f/'+rel+'?v='+Math.round(st.mtimeMs),size:st.size};
  }
  fromURL(url){
    const u=new URL(url);
    return this.inside(path.join(this.root,...u.pathname.split('/').filter(Boolean).map(decodeURIComponent)));
  }
  importFile(src,dir=path.join(this.root,'inbox')){
    fs.mkdirSync(dir,{recursive:true});
    if(!fs.statSync(src).isFile())throw Error('Папку додати не можна, вибери файли.');
    return this.file(this._place(dir,path.basename(src),to=>fs.copyFileSync(src,to)));
  }
  importData(name,data,dir=path.join(this.root,'inbox')){
    fs.mkdirSync(dir,{recursive:true});
    return this.file(this._place(dir,name,to=>fs.writeFileSync(to,data)));
  }
  _place(dir,name,write){
    const ext=path.extname(name).replace(/[^.\w]/g,'').slice(0,12),base=cleanName(path.basename(name,path.extname(name)))||'file';
    let to=path.join(dir,base+ext);
    for(let i=2;fs.existsSync(to);i++)to=path.join(dir,base+'-'+i+ext);
    write(to);return to;
  }
  meta(c){return{id:c.id,title:c.title,kind:c.kind,engine:c.engine,updated:c.updated,busy:!!c.busy}}
  list(){return[...this.chats.values()].sort((a,b)=>b.updated.localeCompare(a.updated)).map(c=>this.meta(c))}
  get(id){const c=this.chats.get(id);if(!c)throw Error('Розмову не знайдено.');return c}
  view(id){
    const c=this.get(id);
    return JSON.parse(JSON.stringify({...this.meta(c),messages:c.messages.map(({context,images,...m})=>m),reel:c.reel||null,pending:c.pending||[]}));
  }
  create(kind='chat',title='Нова розмова'){
    const c={id:uid(),title,kind,engine:this.settings.engine,updated:now(),messages:[],sessions:{},reel:null,pending:[]};
    for(const d of ['inbox','result','work'])fs.mkdirSync(path.join(this.chatDir(c.id),d),{recursive:true});
    this.chats.set(c.id,c);this.save(c);return c;
  }
  save(c){
    if(!this.chats.has(c.id))return;
    const{busy,pending,...rest}=c;
    writeAtomic(path.join(this.chatDir(c.id),'chat.json'),JSON.stringify(rest,null,1));
  }
  remove(id){this.get(id);this.chats.delete(id);fs.rmSync(this.chatDir(id),{recursive:true,force:true,maxRetries:3})}
  saveSettings(p){
    for(const k of ['name','goal'])if(typeof p?.[k]==='string')this.settings[k]=p[k].trim().slice(0,600);
    if(['uk','ru'].includes(p?.lang))this.settings.lang=p.lang;
    if(['chatgpt','claude'].includes(p?.engine))this.settings.engine=p.engine;
    writeAtomic(this.settingsFile,JSON.stringify(this.settings,null,1));
    return{...this.settings};
  }
  listMemory(){
    return fs.readdirSync(this.memoryDir).filter(f=>/\.md$/i.test(f)).map(f=>{
      const full=path.join(this.memoryDir,f),raw=fs.readFileSync(full,'utf8').replace(/^\uFEFF/,''),m=/^#\s+(.+)(?:\r?\n)*/.exec(raw);
      return{name:f,title:m?m[1].trim():f.replace(/\.md$/i,''),text:m?raw.slice(m[0].length):raw,updated:fs.statSync(full).mtime.toISOString()};
    }).sort((a,b)=>b.updated.localeCompare(a.updated));
  }
  _memFile(name){if(typeof name!=='string'||/[\\/:]/.test(name)||name!==path.basename(name)||!/\.md$/i.test(name))throw Error('Неправильна назва нотатки.');return path.join(this.memoryDir,name)}
  saveMemory({name,title,text}={}){
    title=String(title||'').replace(/\s+/g,' ').trim().slice(0,120)||'Нотатка';
    if(!name){const base=cleanName(title)||'note';name=base+'.md';for(let i=2;fs.existsSync(path.join(this.memoryDir,name));i++)name=base+'-'+i+'.md'}
    writeAtomic(this._memFile(name),'# '+title+'\n\n'+String(text||'').trim()+'\n');
    return this.listMemory().find(n=>n.name===name);
  }
  deleteMemory(name){fs.rmSync(this._memFile(name),{force:true})}
  memoryText(limit=40000){
    // Правила і «про неї» завжди першими, решта за алфавітом: порядок сталий, тож пам'ять не надсилається зайвий раз.
    const rank=n=>n.name==='rules.md'?0:n.name==='about.md'?1:2;
    let out='';
    for(const n of this.listMemory().sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name))){
      const part='\n## '+n.title+'  (memory/'+n.name+')\n'+n.text.trim()+'\n';
      out+=out.length+part.length>limit?'\n(Нотатка «'+n.title+'» не вмістилась, за потреби прочитай memory/'+n.name+')\n':part;
    }
    return out.trim();
  }
  getPlan(){
    const raw=readJSON(path.join(this.root,'plan','plan.json'),[]);
    return(Array.isArray(raw)?raw:[]).filter(x=>x&&typeof x==='object'&&x.title).map((x,i)=>({
      id:String(x.id||'p'+i),title:String(x.title).slice(0,300),date:/^\d{4}-\d{2}-\d{2}$/.test(x.date)?x.date:'',
      type:['reel','story','post','task'].includes(x.type)?x.type:'task',status:['idea','draft','ready','done'].includes(x.status)?x.status:'idea',notes:String(x.notes||'')}));
  }
  savePlan(items){
    if(!Array.isArray(items))throw Error('Неправильний план.');
    writeAtomic(path.join(this.root,'plan','plan.json'),JSON.stringify(items,null,1));
    return this.getPlan();
  }
  /** Відбиток готових файлів: щоб після відповіді показати лише нові. */
  snapshot(id){return new Map(walk(path.join(this.chatDir(id),'result')).map(f=>[f.file,f.stamp]))}
  fresh(id,before){return[...this.snapshot(id)].filter(([f,s])=>before.get(f)!==s).slice(0,30).map(([f])=>this.file(f))}
}
function walk(dir,depth=0,out=[]){
  if(depth>4||out.length>400)return out;
  let list;try{list=fs.readdirSync(dir,{withFileTypes:true})}catch{return out}
  for(const e of list){
    if(e.name.startsWith('.')||e.name==='node_modules')continue;
    const file=path.join(dir,e.name);
    if(e.isDirectory())walk(file,depth+1,out);
    else if(e.isFile()){const s=fs.statSync(file);out.push({file,stamp:s.mtimeMs+':'+s.size})}
  }
  return out;
}
module.exports={Store,kindOf,uid,now};
