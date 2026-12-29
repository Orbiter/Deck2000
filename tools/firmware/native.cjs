'use strict';

const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {compile,check}=require('./build.cjs');
const pi=require('./pi.cjs');
const root=pathToFileURL(path.resolve(__dirname,'../../docs')+path.sep).href;
function allowed(url,hosted) {
  const page=new URL(url);
  page.search=page.hash='';
  const route=page.href.startsWith(root)?page.href.slice(root.length):
    hosted && page.origin==='https://deck2000.org'?page.pathname.slice(1):'';
  return /^(simulation|user_circuits|ide|user_models|deck2000_models|models\/[a-z0-9-]+-(?:editor|3d))\.html$/.test(route);
}
async function respond(message,hosted,signal) {
  if (!allowed(message.url,hosted)) throw Error('This page is not paired with the local builder.');
  const {url,session,...operation}=message;
  if (session!==undefined && session!==true) throw Error('Invalid builder session.');
  const keys=Object.keys(operation);
  if (keys.length!==1) throw Error('Unknown local builder operation.');
  if (keys[0]==='check' && operation.check===true) return check(signal);
  if (keys[0]==='request') return compile(operation.request,signal);
  if (keys[0]==='piCheck' && operation.piCheck===true) return pi.pairing();
  if (keys[0]==='piTransfer') return pi.transfer(operation.piTransfer,pi.pairing(),signal);
  throw Error('Unknown local builder operation.');
}
// One operation per port. Keep stdin open during an interactive operation
// so losing the requesting document also aborts its compiler.
function host() {
  const controller=new AbortController();
  const abort=()=>controller.abort();
  process.once('SIGTERM',abort);
  process.stdout.once('error',abort);
  let bytes=Buffer.alloc(0),started=false;
  process.stdin.on('data',async chunk=>{
    if (started) {abort();process.stdin.destroy();return;}
    bytes=Buffer.concat([bytes,chunk]);
    if (bytes.length<4) return;
    const length=bytes.readUInt32LE(0);
    if (length>512000 || bytes.length>length+4) {process.stdin.destroy();process.exitCode=1;return;}
    if (bytes.length<length+4) return;
    started=true;
    let message,result;
    try {
      message=JSON.parse(bytes.subarray(4).toString('utf8'));
      if (message.session===true) process.stdin.once('end',abort);
      result=await respond(message,process.argv[2]==='hosted',controller.signal);
    } catch (error) {
      result={id:message?.request?.id,error:error.message};
    }
    process.stdin.destroy();
    if (controller.signal.aborted) return;
    let payload=Buffer.from(JSON.stringify(result));
    if (payload.length>1024*1024) payload=Buffer.from(JSON.stringify({id:message.request?.id,error:'Result exceeds the native message limit.'}));
    const size=Buffer.alloc(4);
    size.writeUInt32LE(payload.length);
    process.stdout.write(Buffer.concat([size,payload]));
  });
}
if (require.main===module) host();
module.exports={allowed,respond};
