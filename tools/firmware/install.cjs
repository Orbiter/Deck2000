'use strict';

// Run explicitly after loading the unpacked extension. The compiler does
// not install itself, change browser settings or download board packages.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const [id,...args]=process.argv.slice(2);
const site=args[0]==='--hosted' && args.shift();
if (!/^[a-p]{32}$/.test(id||'') || args.length && (args.length!==3 || args[0]!=='--pi'))
  throw Error('Usage: node tools/firmware/install.cjs <Chrome extension ID> [--hosted] [--pi MODEL HOST]');
const pi=args.length && require('../../docs/lib/simulation/pi-deployment.js').pair(args[1],args[2]);
if (!['linux','darwin'].includes(process.platform) || os.endianness()!=='LE')
  throw Error('Use the JSON request workflow on this platform.');
const directory=path.join(os.homedir(),process.platform==='darwin'?
  'Library/Application Support/Google/Chrome':'.config/google-chrome','NativeMessagingHosts');
fs.mkdirSync(directory,{recursive:true});
const name='org.deck2000.builder',launcher=path.join(directory,name+'.sh');
const manifest=path.join(directory,name+'.json');
const quote=value=>"'"+value.replaceAll("'","'\\''")+"'";
// Chrome launched from the desktop may have a different PATH and environment.
// Retain explicit tool overrides. A plain reinstall disables Pi transfers.
const paths=['DECK_ARDUINO_CLI','DECK_ARDUINO_DATA'].filter(key=>process.env[key])
  .map(key=>'export '+key+'='+quote(path.resolve(process.env[key]))+'\n').join('');
const command=[process.execPath,path.join(__dirname,'native.cjs'),site?'hosted':'offline'].map(quote).join(' ');
const destination=pi?'export DECK_PI_MODEL='+quote(args[1])+'\nexport DECK_PI_HOST='+quote(pi.host)+'\n':
  'unset DECK_PI_MODEL DECK_PI_HOST\n';
fs.writeFileSync(launcher,'#!/bin/sh\n'+paths+destination+'exec '+command+' "$@"\n',{mode:0o700});
fs.writeFileSync(manifest,JSON.stringify({name,description:'Deck2000 local builder and optional Pi file transfer',
  path:launcher,type:'stdio',allowed_origins:['chrome-extension://'+id+'/']},null,2)+'\n',{mode:0o600});
console.log('Paired this checkout'+(site?' and https://deck2000.org':'')+'. Remove both files to uninstall:\n'+launcher+'\n'+manifest);
if (pi) console.log('SFTP enabled for '+pi.board+' at '+pi.host+'. No remote program will run.');
