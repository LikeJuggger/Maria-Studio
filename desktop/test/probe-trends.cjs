'use strict';
// Проба на справжніх сторінках: той самий шлях, що й у програмі, а замість ШІ готовий план. Сирі дані йдуть у журнал.
const {app}=require('electron');const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Pages}=require('../lib/trend-pages.cjs'),{Trends}=require('../lib/trends.cjs'),{Store}=require('../lib/store.cjs');
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
  const p=new Pages(),log=[],o={log,asks:[]},store=new Store(fs.mkdtempSync(path.join(os.tmpdir(),'ms-')));
  for(const m of['popular','youtube','channel','followers','search','image']){const f=p[m].bind(p);p[m]=async(...a)=>{const t=Date.now();let r,e;try{return r=await f(...a)}catch(x){e=x.message;throw x}finally{log.push({m,a:a.slice(0,2).filter(x=>typeof x==='string'),ms:Date.now()-t,r:m==='image'?undefined:r,e,why:m==='youtube'?p.last:undefined})}}}
  const plan={instagram:['learning drums','stage fright','public speaking','female drummer','drum lessons','life coach','performance anxiety','adult beginner','confidence coach','music therapy','страх сцены','уроки барабанов','коучинг','beginner drummer','impostor syndrome','drummer life'],youtube:['как побороть страх сцены','барабаны для начинающих взрослых','як навчитися грати на барабанах','коучинг впевненість у собі','learning drums as an adult','how to overcome stage fright musician','начать музыку после 40'],google:[{q:'уроки вокалу',geo:'UA'},{q:'страх сцены',geo:'UA'},{q:'stage fright',geo:''}]};
  const t=new Trends({store,source:p,emit:()=>{},ready:()=>true,ask:async x=>{o.asks.push(x);if(o.asks.length===1)return JSON.stringify(plan);const ids=[...x.matchAll(/^([iy]:[\w-]+) \| ([^|]+)/gm)];return JSON.stringify({items:[{title:'Проба',why:'',people:'',gap:'',angle:'',reels:ids.slice(0,3).map(m=>m[1])}]})}});
  t.setTopics(['барабани','страх сцени','коучинг']);const at=Date.now();t.start();
  while(t.run&&Date.now()-at<420000)await new Promise(r=>setTimeout(r,500));
  o.ms=Date.now()-at;o.error=t.error;o.report=t.data.reports[0]||null;o.thumbs=fs.readdirSync(path.join(t.dir,'thumbs')).length;
  fs.writeFileSync('probe.json',JSON.stringify(o));app.exit(0)});
