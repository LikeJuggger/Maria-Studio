'use strict';
// «Тренди» на вигаданих сторінках: відбір, докази, зупинка, збої.
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),M=require('node:module');
const load=M._load;M._load=(r,...a)=>r==='electron'?{}:load(r,...a);
const {Trends,measure,solid,stateOf,parseJSON,searchTrend,postedAt}=require('../lib/trends.cjs'),{Store}=require('../lib/store.cjs'),{viewsOf,daysOf,countFrom,secondsOf}=require('../lib/trend-pages.cjs');
const ABC='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const code=(days,salt=0)=>{let n=(BigInt(Date.now()-days*864e5)-1314220021721n)<<23n|BigInt(salt),s='';while(n){s=ABC[Number(n%64n)]+s;n/=64n}return s};
const yt=(c,o={})=>({code:c,caption:'про '+c,author:'автор '+c,channel:'ch'+c,views:5000,days:9,seconds:60,image:'https://i.ytimg.com/'+c,...o});
const plan={instagram:['stage fright','drums','coach'],youtube:['страх сцени','барабани з нуля'],google:[{q:'drum lessons',geo:''}]};
const answer={items:[{title:'Тема',why:'бо',people:'',gap:'нема вправи',angle:'покажи',reels:['y:A','y:B','y:немає'],search:'drum lessons'},{title:'Один автор',reels:['y:C']},{title:'Повтор тих самих',reels:['y:A','y:B']}]};
function make(over={},replies=[plan,{fit:['y:A','y:B','y:C']},answer]){
  const store=new Store(fs.mkdtempSync(path.join(os.tmpdir(),'tr-'))),asks=[];let n=0;
  const source={pause:0,popular:async()=>({reels:[{code:code(20),author:'inst',views:90000,caption:'x',image:''}],related:[]}),youtube:async()=>[yt('A'),yt('B'),yt('C'),yt('JUNK',{views:9e6})],
    channel:async()=>[1000,1000,1000,1000],followers:async()=>1000,search:async()=>({points:Array.from({length:92},(_,i)=>i>77?60:40),rising:[]}),image:async(u,f)=>fs.writeFileSync(f,'x'),close(){this.closed=true},...over};
  const t=new Trends({store,source,emit(){},ready:()=>true,ask:async(x,s)=>{asks.push(x);const r=replies[Math.min(n++,replies.length-1)];return typeof r==='function'?r(s):typeof r==='string'?r:JSON.stringify(r)}});
  return{t,store,asks,source,done:async()=>{while(t.run)await new Promise(r=>setTimeout(r,5));return t}};
}
test('числа, дати й тривалість зі сторінок різними мовами',()=>{
  assert.deepEqual(['796 thousand views','2.7 million views','1,234 views','2,7 млн просмотров','12 тис. переглядів','No views'].map(viewsOf),[796000,2700000,1234,2700000,12000,0]);
  assert.deepEqual(['2w ago','12d ago','1mo ago','3 нед. назад','2 тижні тому','5 hours ago'].map(daysOf),[14,12,30,21,14,1]);
  assert.equal(countFrom('Подписчики: 231K, Подписки: 109'),231000);assert.equal(secondsOf('1:02:03'),3723);
  assert.ok(Math.abs(postedAt(code(40))-(Date.now()-40*864e5))<1000);assert.equal(postedAt('!!'),null);
});
test('порівняння з автором не ведеться на рекламу й крихітні канали',()=>{
  const m=(views,u)=>measure([{...yt('A',{views}),site:'youtube',topic:'t'}],{usual:{chA:u}})[0].usual;
  assert.equal(m(5000,1000),1000);assert.equal(m(30000,21),null);assert.equal(m(900000,1000),null);
});
test('тема без доказів не проходить',()=>{
  const r=(author,days,views,usual)=>({author,days,views,usual});
  assert.ok(solid([r('a',5,2000),r('b',300,10)]));assert.ok(!solid([r('a',5,2000),r('A',5,2000)]));assert.ok(!solid([r('a',90,2000),r('b',90,2000)]));assert.ok(!solid([r('a',5,20),r('b',5,20)]));
  assert.equal(stateOf([r('a',5,2000,500),r('b',5,2000,500)]),'rising');assert.equal(stateOf([r('a',5,2000),r('b',5,2000)]),'new');assert.equal(stateOf([r('a',5,2000),r('b',90,2000)]),'steady');
  assert.equal(searchTrend(Array(92).fill(0)),null);assert.equal(searchTrend(null),null);
  assert.deepEqual(parseJSON('ось:\n```json\n{"a":1}\n```'),{a:1});assert.equal(parseJSON('ні'),null);
});
test('повний звіт: стороннє відсіяно, числа від коду, у план, не моє, перезапуск',async()=>{
  const x=make();x.t.setTopics([' барабани ','Барабани','страх сцени']);assert.deepEqual(x.t.data.topics,['барабани','страх сцени']);
  x.t.start();await x.done();assert.equal(x.t.error,null);assert.ok(x.source.closed);
  assert.doesNotMatch(x.asks[2],/JUNK/);assert.match(x.asks[2],/у 5\.0 раза/);
  const r=x.t.view().report;assert.equal(r.items.length,1);assert.deepEqual(r.items[0].reels.map(q=>q.id),['y:A','y:B']);
  assert.equal(r.items[0].state,'rising');assert.equal(r.items[0].search.change,50);assert.match(r.items[0].reels[0].thumb,/^maria-file:/);
  const id=r.items[0].id;x.t.plan(id);x.t.plan(id);assert.equal(x.store.getPlan().length,1);assert.match(x.t.task(id),/youtube\.com\/watch\?v=A/);
  x.t.hide(id,true);assert.deepEqual(x.t.data.hidden,['Тема']);x.t.hide(id,false);assert.deepEqual(x.t.data.hidden,[]);
  const again=new Trends({store:x.store,source:x.source,emit(){},ready:()=>true});assert.equal(again.view().report.items[0].id,id);
  assert.ok(!again.due());assert.ok(again.due(Date.now()+8*864e5));again.setAuto(false);assert.ok(!again.due(Date.now()+8*864e5));
});
test('збої: стіна, без мережі, поганий ШІ, нічого сильного, зупинка',async()=>{
  let x=make({popular:async()=>({wall:true,reels:[],related:[]}),search:async()=>{throw Error('x')}});x.t.setTopics(['a']);x.t.start();await x.done();
  assert.equal(x.t.error,null);assert.match(x.t.view().report.note,/Instagram.*Google Trends/s);assert.equal(x.t.view().report.items.length,1);
  x=make({popular:async()=>{throw Error("Немає зв'язку")},youtube:async()=>[]});x.t.setTopics(['a']);x.t.start();await x.done();assert.match(x.t.error,/зв'язку/);assert.equal(x.t.view().report,null);
  x=make({},['не json']);x.t.setTopics(['a']);x.t.start();await x.done();assert.match(x.t.error,/ШІ не зміг/);
  x=make({},[plan,'не json','не json',answer]);x.t.setTopics(['a']);x.t.start();await x.done();assert.equal(x.t.error,null);assert.equal(x.t.view().report.items.length,1);
  x=make({},[plan,{fit:[]},{items:[]}]);x.t.setTopics(['a']);x.t.start();await x.done();assert.equal(x.t.error,null);assert.equal(x.t.view().report.items.length,0);
  x=make({},[s=>new Promise((_,no)=>s.addEventListener('abort',()=>no(Error('stop'))))]);x.t.setTopics(['a']);x.t.start();setTimeout(()=>x.t.stop(),20);await x.done();assert.equal(x.t.error,null);assert.equal(x.t.view().running,null);
  assert.throws(()=>{x.t.setTopics([]);x.t.start()},/тему/);
});
test('обрізаний посеред смайлика підпис не ламає запит до ШІ',async()=>{
  const {line}=require('../lib/codex.cjs');assert.doesNotMatch(line({t:'a🥁'.slice(0,2),n:['🥁'.slice(1)]}),/\\ud/i);
  const x=make({youtube:async()=>[yt('A',{caption:'б'.repeat(109)+'🥁'}),yt('B',{caption:'в'.repeat(219)+'🥁'}),yt('C')]});
  x.t.setTopics(['a']);x.t.start();await x.done();assert.equal(x.t.error,null);assert.ok(x.asks.every(q=>q.isWellFormed()));
});
