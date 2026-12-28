'use strict';
const {app}=require('electron');const fs=require('node:fs');const {Pages}=require('../lib/trend-pages.cjs');const {measure}=require('../lib/trends.cjs');
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{const o={pages:{},followers:{},search:{},t:{}},p=new Pages(),s=new AbortController().signal,raw=[];
  const step=async(n,f)=>{const t=Date.now();try{return await f()}catch(e){return{err:e.message}}finally{o.t[n]=Date.now()-t}};
  for(const q of ['drum-lessons','stage-fright','public-speaking','music-teacher','learning-drums','female-drummer','страх-сцены','life-coach','уроки-барабанов','music-practice']){const r=await step(q,()=>p.popular(q,s));o.pages[q]=r;for(const x of r.reels||[])raw.push({...x,site:'instagram',topic:q});await new Promise(r=>setTimeout(r,2000))}
  const yq={};for(const q of ['страх сцены','як навчитися грати на барабанах','how to overcome stage fright','барабаны для взрослых с нуля','коучинг уверенность','learn drums as an adult'])for(const k of ['relevant','popular']){const r=await step('yt '+k+' '+q,()=>p.youtube(q,k,s));yq[k+' '+q]=r;if(!r.length)o.t['why '+k+q]=p.last;await new Promise(r=>setTimeout(r,1000))}o.youtube=yq;o.channels={};for(const c of [...new Set(Object.values(yq).flat().filter(x=>x.channel&&x.views>1000).map(x=>x.channel))].slice(0,8))o.channels[c]=await step('ch'+c,()=>p.channel(c,s));
  const top=measure(raw).slice(0,8);for(const r of top)o.followers[r.author]=await step(r.author,()=>p.followers(r.author,s));
  for(const q of ['уроки гітари','страх сцени'])o.search[q]=await step(q,()=>p.search(q,'UA',s));
  const im=(raw[0]||{}).image;if(im)o.image=await step('image',async()=>{await p.image(im,'probe.jpg',s);return fs.existsSync('probe.jpg')&&fs.statSync('probe.jpg').size});
  fs.writeFileSync('probe.json',JSON.stringify(o));p.close();app.exit(0)});
