'use strict';
const {app}=require('electron');const fs=require('node:fs');const {Pages}=require('../lib/trend-pages.cjs');const {measure}=require('../lib/trends.cjs');
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{const o={pages:{},followers:{},search:{},t:{}},p=new Pages(),s=new AbortController().signal,raw=[];
  const step=async(n,f)=>{const t=Date.now();try{return await f()}catch(e){return{err:e.message}}finally{o.t[n]=Date.now()-t}};
  for(const q of ['drum-lessons','drums','drummer','stage-fright','performance-anxiety','public-speaking','music-teacher','adult-beginner','learning-drums','female-drummer','барабаны','барабанщица','страх-сцены','коучинг','ритм','барабани']){const r=await step(q,()=>p.popular(q,s));o.pages[q]=r;for(const x of r.reels||[])raw.push({...x,topic:q});await new Promise(r=>setTimeout(r,2000))}
  const top=measure(raw).slice(0,8);for(const r of top)o.followers[r.author]=await step(r.author,()=>p.followers(r.author,s));
  for(const q of ['уроки барабанів','страх сцени','як навчитися грати на барабанах'])o.search[q]=await step(q,()=>p.search(q,s));
  const im=(raw[0]||{}).image;if(im)o.image=await step('image',async()=>{await p.image(im,'probe.jpg',s);return fs.existsSync('probe.jpg')&&fs.statSync('probe.jpg').size});
  fs.writeFileSync('probe.json',JSON.stringify(o));p.close();app.exit(0)});
