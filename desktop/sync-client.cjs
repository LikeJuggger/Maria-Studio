'use strict';
function syncEndpoint(input){
  if(typeof input!=='string'||input.length>2048)throw Error('Enter the sync server URL.');
  let url;
  try{url=new URL(input.trim())}catch{throw Error('Enter a valid HTTPS sync server URL.')}
  const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if((url.protocol!=='https:'&&!(url.protocol==='http:'&&local))||url.username||url.password||url.search||url.hash)
    throw Error('Use HTTPS for your sync server. HTTP is only permitted for localhost.');
  if(!['/','/api/state'].includes(url.pathname))throw Error('The sync endpoint must be /api/state.');
  url.pathname='/api/state';
  return url.href;
}
async function syncRequest(url,token,method,payload,expectedTag){
  const endpoint=syncEndpoint(url);
  if(typeof token!=='string'||token.length<20||token.length>1024||/[\x00-\x20\x7f]/.test(token))throw Error('Enter a valid sync token.');
  if(method!=='GET'&&method!=='PUT')throw Error('Only GET and PUT are supported.');
  const headers={'Authorization':'Bearer '+token,'Accept':'application/json'};
  let body;
  if(method==='PUT'){
    if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('Expected a workspace state object.');
    body=JSON.stringify(payload);
    if(Buffer.byteLength(body)>16*1024*1024)throw Error('Sync state is too large.');
    headers['Content-Type']='application/json';
    if(expectedTag==='*')headers['If-None-Match']='*';
    else if(expectedTag!==undefined&&expectedTag!==null&&expectedTag!==''){
      if(typeof expectedTag!=='string'||!/^"[a-f0-9]{64}"$/i.test(expectedTag))throw Error('Invalid sync version.');
      headers['If-Match']=expectedTag;
    }
  }
  const response=await fetch(endpoint,{method,headers,body,redirect:'error',signal:AbortSignal.timeout(20000)});
  const chunks=[];
  let bytes=0;
  if(response.body){
    for await(const chunk of response.body){
      bytes+=chunk.byteLength;
      if(bytes>16*1024*1024)throw Error('Sync response is too large.');
      chunks.push(Buffer.from(chunk));
    }
  }
  let data=null;
  try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{}
  return{status:response.status,etag:response.headers.get('etag'),data};
}
module.exports={syncEndpoint,syncRequest};
