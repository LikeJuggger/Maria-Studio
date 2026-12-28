'use strict';
// Проба на справжніх сторінках: той самий шлях, що й у програмі, а замість ШІ готовий план. Сирі дані йдуть у журнал.
const {app}=require('electron');const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Pages}=require('../lib/trend-pages.cjs'),{Trends,LIMIT}=require('../lib/trends.cjs'),{Store}=require('../lib/store.cjs');
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
  const p=new Pages(),log=[],o={log,asks:[]},store=new Store(fs.mkdtempSync(path.join(os.tmpdir(),'ms-')));
  for(const m of['popular','youtube','channel','followers','search','image']){const f=p[m].bind(p);p[m]=async(...a)=>{const t=Date.now();let r,e;try{return r=await f(...a)}catch(x){e=x.message;throw x}finally{log.push({m,a:a.slice(0,2).filter(x=>typeof x==='string'),ms:Date.now()-t,r:m==='image'?undefined:r,e,why:m==='youtube'?p.last:undefined})}}}
  const plan={"instagram":["public speaking","stage fright","learning drums","drummer","life coaching","performance anxiety","drum cover","confidence coach","drum lessons","female drummer","mindset coach","fear of public speaking","drum practice","coaching tips","self confidence","страх сцены","уроки барабанов","коучинг"],"youtube":["как перестать бояться сцены и выступлений","как научиться играть на барабанах с нуля дома","як подолати страх сцени перед виступом","що таке коучинг і чи він мені допоможе","how to get over stage fright when performing music","how to start playing drums as an adult beginner","how to stop doubting yourself and build confidence"],"google":[{"q":"страх сцени","geo":"UA"},{"q":"коучинг","geo":"UA"},{"q":"drum lessons","geo":""}]};LIMIT.channels=60; // більше авторів, ніж у програмі: щоб потім повторити прохід без мережі
  const t=new Trends({store,source:p,emit:()=>{},ready:()=>true,ask:async x=>{o.asks.push(x);if(o.asks.length===1)return JSON.stringify(plan);if(o.asks.length===2)return'{"fit":[]}';const ids=[...x.matchAll(/^([iy]:[\w-]+) \| ([^|]+)/gm)];return JSON.stringify({items:[{title:'Проба',why:'',people:'',gap:'',angle:'',reels:ids.slice(0,3).map(m=>m[1])}]})}});
  t.setTopics(['барабани','страх сцени','коучинг']);const at=Date.now();t.start();
  while(t.run&&Date.now()-at<420000)await new Promise(r=>setTimeout(r,500));
  o.ms=Date.now()-at;o.error=t.error;o.report=t.data.reports[0]||null;o.thumbs=fs.readdirSync(path.join(t.dir,'thumbs')).length;
  fs.writeFileSync('probe.json',JSON.stringify(o));app.exit(0)});
