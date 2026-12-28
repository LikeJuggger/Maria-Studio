'use strict';
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const MIME = {
  '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json',
  '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml',
  '.ico':'image/x-icon','.webp':'image/webp','.woff':'font/woff','.woff2':'font/woff2',
  '.txt':'text/plain; charset=utf-8','.pdf':'application/pdf'
};

function etag(b) { return '"'+crypto.createHash('sha256').update(b).digest('hex')+'"'; }
function safeEqual(secret, candidate) {
  const a=crypto.createHash('sha256').update(secret).digest();
  const b=crypto.createHash('sha256').update(candidate).digest();
  return crypto.timingSafeEqual(a,b);
}
function isInside(base, file) {
  const relative=path.relative(base,file);
  return relative!=='' && !relative.startsWith('..'+path.sep) && relative!=='..' && !path.isAbsolute(relative);
}

async function createServer({
  appRoot=path.resolve(__dirname,'../app'),
  stateFile=path.join(os.homedir(),'.maria-workspace','state.json'),
  token=process.env.MARIA_SYNC_TOKEN,
  maxBytes=16*1024*1024
}={}) {
  if (typeof token!=='string' || token.length<20) throw Error('MARIA_SYNC_TOKEN must be at least 20 characters.');
  appRoot=await fs.realpath(appRoot);
  await fs.mkdir(path.dirname(stateFile),{recursive:true,mode:0o700});

  // Serialize writes so an If-Match check and replacement happen together.
  let writeQueue=Promise.resolve();
  const enqueue=(work)=>{
    const p=writeQueue.then(work);
    writeQueue=p.catch(()=>{});
    return p;
  };
  const readState=async()=>{
    try{return await fs.readFile(stateFile)}catch(err){if(err.code==='ENOENT')return null;throw err}
  };
  return http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    const json=(status,content,headers={})=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});
      return res.end(JSON.stringify(content));
    };
    const fail=(status,message)=>json(status,{error:message});
    try{
      // Reject ambiguous or unsafe URL forms before parsing.
      if(!req.url || !req.url.startsWith('/') || req.url.startsWith('//')) return fail(400,'Invalid request.');
      const rawPath=req.url.split('?')[0];
      if(/%2e|%2f|%5c|\\|\0/i.test(rawPath) || rawPath.split('/').includes('..')) return fail(400,'Invalid path.');
      const url=new URL(req.url,'http://localhost');
      if(url.pathname==='/api/state'){
        const auth=req.headers.authorization||'';
        if(!auth.startsWith('Bearer ') || !safeEqual(token,auth.slice(7))){
          res.setHeader('WWW-Authenticate','Bearer realm="Maria Workspace"');
          return fail(401,'Authentication required.');
        }
        if(req.method==='GET'){
          const body=await readState();
          if(body===null)return fail(404,'No state saved yet.');
          res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','ETag':etag(body)});
          return res.end(body);
        }
        if(req.method==='PUT'){
          if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')) return fail(415,'Expected application/json.');
          if(Number(req.headers['content-length'])>maxBytes)return fail(413,'State is too large.');
          let size=0; const chunks=[];
          for await(const chunk of req){
            size+=chunk.length;
            if(size>maxBytes){ res.writeHead(413,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'State is too large.'}));return; }
            chunks.push(chunk);
          }
          let data;
          try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return fail(400,'Invalid JSON.')}
          if(!data||typeof data!=='object'||Array.isArray(data))return fail(400,'Expected a state object.');
          const body=Buffer.from(JSON.stringify(data));
          await enqueue(async()=>{
            const current=await readState();
            if(req.headers['if-match'] && (!current || (req.headers['if-match']!=='*' && req.headers['if-match']!==etag(current))))return json(412,{error:'State changed. Reload before saving.'},current?{ETag:etag(current)}:{});
            if(req.headers['if-none-match']==='*' && current)return json(412,{error:'State already exists.'},{ETag:etag(current)});
            const tmp=stateFile+'.'+crypto.randomUUID()+'.tmp';
            try{
              await fs.writeFile(tmp,body,{mode:0o600,flag:'wx'});
              await fs.rename(tmp,stateFile);
            }finally{await fs.rm(tmp,{force:true}).catch(()=>{})}
            return json(200,{saved:true},{ETag:etag(body)});
          });
          return;
        }
        res.setHeader('Allow','GET, PUT');
        return fail(405,'Method not allowed.');
      }
      if(url.pathname.startsWith('/api/'))return fail(404,'Unknown API endpoint.');
      if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD');return fail(405,'Method not allowed.')}
      let pathname;
      try{pathname=decodeURIComponent(url.pathname)}catch{return fail(400,'Invalid path.')}
      if(pathname==='/'||pathname.endsWith('/')) pathname+='index.html';
      const candidate=path.resolve(appRoot,'.'+pathname);
      if(!isInside(appRoot,candidate))return fail(403,'Forbidden.');
      let real;
      try{real=await fs.realpath(candidate)}catch(err){if(err.code==='ENOENT')return fail(404,'Not found.');throw err;}
      if(!isInside(appRoot,real))return fail(403,'Forbidden.');
      if(!(await fs.stat(real)).isFile())return fail(404,'Not found.');
      const body=await fs.readFile(real);
      res.writeHead(200,{'Content-Type':MIME[path.extname(real).toLowerCase()]||'application/octet-stream','Content-Length':body.length,'Cache-Control':'no-cache'});
      return res.end(req.method==='HEAD'?undefined:body);
    }catch(err){
      console.error('Request failed:',err.message);
      if(!res.headersSent)fail(500,'Server error.');
      else res.end();
    }
  });
}
if(require.main===module){
  const host=process.env.MARIA_HOST||'127.0.0.1';
  const port=Number(process.env.MARIA_PORT||'8765');
  if(!Number.isInteger(port)||port<1||port>65535){console.error('Invalid MARIA_PORT');process.exit(1);}
  createServer({stateFile:process.env.MARIA_STATE_FILE||undefined}).then(server=>{
    server.requestTimeout=30000;
    server.listen(port,host,()=>console.log('Maria Workspace: http://'+host+':'+port+' (private sync enabled)'));
    server.on('error',err=>{console.error(err.message);process.exitCode=1;});
    if(host!=='127.0.0.1'&&host!=='::1'&&host!=='localhost')console.warn('LAN/public binding enabled. Use HTTPS reverse proxy or a private trusted network.');
  }).catch(err=>{console.error(err.message);process.exitCode=1;});
}
module.exports={createServer};
