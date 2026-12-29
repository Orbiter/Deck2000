'use strict';

// SFTP only. The local user pairs a model and an OpenSSH destination at
// installation. The page cannot select an address, path, key or command.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes}=require('node:crypto');
const {execFile}=require('node:child_process');
const Pi=require('../../docs/lib/simulation/pi-deployment.js');

function pairing(env=process.env) {
  if (!env.DECK_PI_MODEL || !env.DECK_PI_HOST)
    throw Error('No Pi paired. Run the local installer with --pi MODEL HOST first.');
  return Pi.pair(env.DECK_PI_MODEL,env.DECK_PI_HOST);
}
function options(host) {
  return ['-b','-','-oBatchMode=yes','-oStrictHostKeyChecking=yes','-oUpdateHostKeys=no',
    '-oClearAllForwardings=yes','-oForwardAgent=no','-oControlPath=none','-oConnectTimeout=12',host];
}
function sftp(host,cwd,batch,signal) {
  return new Promise((resolve,reject)=>{
    const client=execFile('/usr/bin/sftp',options(host),{cwd,signal,timeout:60000,maxBuffer:65536},(error,stdout,stderr)=>{
      if (!error) return resolve();
      if (signal?.aborted || error.killed) return reject(Error('Transfer interrupted. Check the new folder on the Pi.'));
      if (/host key|identification has changed/i.test(stderr))
        return reject(Error('SSH host identity check failed. Verify the Pi fingerprint independently in a terminal.'));
      if (/permission denied|authentication failed/i.test(stderr))
        return reject(Error('Check SSH key authentication and folder permissions in a terminal.'));
      reject(Error('SFTP failed. Check the paired destination, SSH service, network and write access.'));
    });
    client.stdin?.on('error',()=>{}); // Early exit is reported by execFile.
    client.stdin?.end(batch);
  });
}
async function transfer(input,target,signal,send=sftp) {
  const {id,board,host,sha256,source}=await Pi.validate(input,target);
  signal?.throwIfAborted();
  const folder='deck2000-'+randomBytes(12).toString('hex');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'deck-pi-'));
  try {
    const bytes=Buffer.from(source,'utf8');
    fs.writeFileSync(path.join(root,'main.py'),bytes,{mode:0o600,flag:'wx'});
    // Batch mode aborts on mkdir failure. Never enter an existing directory.
    const batch=['mkdir '+folder,'chmod 700 '+folder,'cd '+folder,'put main.py main.py',
      'chmod 600 main.py','get main.py readback.py','bye',''].join('\n');
    await send(host,root,batch,signal);
    signal?.throwIfAborted();
    const readback=path.join(root,'readback.py');
    if (fs.statSync(readback).size!==bytes.length || !fs.readFileSync(readback).equals(bytes))
      throw Error('The transferred bytes differ from the reviewed file.');
    return {id,board,host,sha256,folder};
  } catch (error) {
    if (signal?.aborted) throw error;
    const message=error.code?'Could not stage or read back the file.':error.message;
    throw Error(message+' Do not run any partial file in '+folder+'.');
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
module.exports={pairing,options,transfer};
