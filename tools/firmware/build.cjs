'use strict';

// Optional, local-only Arduino toolchain. The request never supplies an
// executable, filesystem path, command-line flags, package or serial port.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFile}=require('node:child_process');
const Build=require('../../docs/lib/simulation/firmware-build.js');
const home=os.homedir();
const data=process.env.DECK_ARDUINO_DATA?path.resolve(process.env.DECK_ARDUINO_DATA):(process.platform==='darwin'?path.join(home,'Library/Arduino15'):
  process.platform==='win32'?path.join(process.env.LOCALAPPDATA,'Arduino15'):path.join(home,'.arduino15'));
const mac='/Applications/Arduino IDE.app/Contents/Resources/app/lib/backend/resources/arduino-cli';
const cli=process.env.DECK_ARDUINO_CLI?path.resolve(process.env.DECK_ARDUINO_CLI):(fs.existsSync(mac)?mac:'arduino-cli');
// CLI environment overrides take precedence over our private config file.
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^ARDUINO_/i.test(key)));
function invoke(args,cwd,signal) {
  return new Promise((resolve,reject)=>{
    signal?.throwIfAborted();
    execFile(cli,args,{cwd,env,signal,timeout:120000,maxBuffer:4*1024*1024,windowsHide:true},(error,stdout,stderr)=>{
      if (error?.code==='ENOENT') return reject(Error('Install Arduino CLI or set DECK_ARDUINO_CLI on this computer.'));
      if (error?.killed || signal?.aborted) return reject(Error('Compilation cancelled or timed out.'));
      let json;
      try {json=JSON.parse(stdout);} catch {return reject(Error(error?.message || stderr || 'Invalid Arduino CLI response.'));}
      if (error && !json.success && json.error) return resolve(json);
      if (error) return reject(error);
      resolve(json);
    });
  });
}
function checkSketch(source) {
  // Restrict header references to library names. Only compile trusted source
  // with trusted, locally installed Arduino packages.
  const text=source.replace(/\\\r?\n/g,'').replace(/\/\*[\s\S]*?\*\//g,' ');
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*#\s*(include|import)/.test(line) &&
      !/^\s*#\s*include\s*(?:<[A-Za-z0-9_][\w.+-]*>|"[A-Za-z0-9_][\w.+-]*")\s*(?:\/\/.*)?$/.test(line))
      throw Error('Use plain library header names. Include paths and computed includes are unavailable.');
  }
}
function libraryPaths() {
  const bases=[path.join(data,'libraries'),path.join(home,'Documents/Arduino/libraries'),path.join(home,'Arduino/libraries')];
  return Object.keys(Build.libraries).flatMap(name=>{
    const dir=bases.map(base=>path.join(base,name)).find(p=>fs.existsSync(path.join(p,'library.properties')));
    return dir?[dir]:[];
  });
}
function configFile(root) {
  const config=path.join(root,'arduino-cli.yaml');
  fs.writeFileSync(config,JSON.stringify({directories:{data,user:path.join(root,'empty')},
    build_cache:{path:path.join(root,'cache')},updater:{enable_notification:false}}));
  return config;
}
async function toolchain(target,root,config,signal) {
  const version=await invoke(['version','--json','--config-file',config],root,signal);
  if (!version.VersionString) throw Error('Use a current Arduino CLI with JSON output.');
  const platform=path.join(data,'packages/arduino/hardware/avr',target.version);
  if (!fs.existsSync(path.join(platform,'boards.txt'))) throw Error('Install Arduino AVR Boards '+target.version+' with Boards Manager.');
  return version.VersionString;
}
function propertiesOf(result) {
  return new Map((result.build_properties||[]).map(line=>{
    const i=line.indexOf('=');
    return [line.slice(0,i),line.slice(i+1)];
  }));
}
function checkTarget(target,version,properties) {
  const gcc=properties.get('runtime.tools.avr-gcc.path');
  if (version!==target.version || properties.get('build.fqbn')!==target.fqbn ||
      properties.get('build.mcu')!==target.chip || properties.get('build.f_cpu')!==target.clock+'L' ||
      properties.get('build.board')!=='AVR_NANO' || +properties.get('upload.maximum_size')!==target.flash ||
      +properties.get('upload.maximum_data_size')!==target.ram || !gcc)
    throw Error('Check Arduino AVR Boards '+target.version+' and the Nano processor, clock and memory settings.');
  const binary=path.join(gcc,'bin',process.platform==='win32'?'avr-g++.exe':'avr-g++');
  try {fs.accessSync(binary,fs.constants.X_OK);}
  catch {throw Error('Missing AVR compiler. Reinstall Arduino AVR Boards '+target.version+' in Boards Manager.');}
  return 'avr-gcc '+path.basename(gcc);
}
// No sketch, serial discovery or install commands. Report only fixed profiles
// and recognized packages, never user paths or raw CLI output.
async function check(signal) {
  const info={type:'deck2000.builder',version:1,cli:'',core:'',compiler:'',profiles:[],libraries:[],problem:''};
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'deck-check-'));
  try {
    const config=configFile(root);
    info.cli=await toolchain(Build.profiles[0],root,config,signal);
    for (const target of Build.profiles) {
      const board=await invoke(['board','details','--config-file',config,'--json','--show-properties=expanded',
        '--fqbn',target.fqbn],root,signal);
      info.compiler=checkTarget(target,board.version,propertiesOf(board));
      info.core=target.core+'@'+board.version;
      info.profiles.push(target.fqbn);
    }
    for (const dir of libraryPaths()) {
      const version=fs.readFileSync(path.join(dir,'library.properties'),'utf8').match(/^version\s*=\s*([\w.+-]+)\s*$/m);
      if (version) info.libraries.push(path.basename(dir)+'@'+version[1]);
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    info.problem=/^(Install Arduino |Use a current |Missing AVR compiler|Check Arduino AVR Boards)/.test(error.message)?
      error.message:'Cannot inspect the local toolchain. Check Arduino CLI, the AVR package and library permissions.';
  } finally {fs.rmSync(root,{recursive:true,force:true});}
  Build.builderStatus(info);
  return info;
}
async function compile(request,signal) {
  const target=await Build.validate(request);
  checkSketch(request.source);
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'deck-build-'));
  const work=path.join(root,'build'),out=path.join(root,'out'),sketch=path.join(root,'DeckSketch');
  const clean=text=>String(text||'').replaceAll(root,'<build>').replaceAll(data,'<Arduino>').replaceAll(home,'~');
  const result={time:Date.now(),success:false,cli:'unknown',compiler:'unknown',core:'unknown',
    libraries:[],diagnostics:[],log:''};
  try {
    fs.mkdirSync(sketch);
    fs.writeFileSync(path.join(sketch,'DeckSketch.ino'),request.source);
    const config=configFile(root);
    result.cli=await toolchain(target,root,config,signal);
    const response=await invoke(['compile','--json','--clean','--jobs','2','--config-file',config,
      '--fqbn',target.fqbn,'--build-path',work,'--output-dir',out,...libraryPaths().flatMap(dir=>['--library',dir]),sketch],root,signal);
    const b=response.builder_result||{},properties=propertiesOf(b);
    const gcc=properties.get('runtime.tools.avr-gcc.path');
    if (b.board_platform?.id) result.core=b.board_platform.id+'@'+b.board_platform.version;
    if (gcc) result.compiler='avr-gcc '+path.basename(gcc);
    result.libraries=(b.used_libraries||[]).map(l=>l.name+'@'+l.version).sort();
    result.diagnostics=(b.diagnostics||[]).slice(0,100).map(d=>({
      severity:({WARNING:'warning',NOTE:'note'})[d.severity]||'error',file:path.basename(d.file||'compiler'),
      message:clean(d.message).replace(/[\x00-\x1f]+/g,' ').slice(0,2048)||'Compiler diagnostic',
      line:Number(d.line)||0,column:Number(d.column)||0
    }));
    result.log=clean([response.compiler_err,response.error,response.compiler_out].filter(Boolean).join('\n')).slice(0,16384);
    if (response.success) {
      result.compiler=checkTarget(target,b.board_platform?.version,properties);
      if (b.board_platform?.id!==target.core || result.libraries.some(name=>name.endsWith('@undefined')))
        throw Error('The installed platform, processor, clock or dependencies differ from the build profile.');
      const size=(name,max)=>{
        const section=b.executable_sections_size?.find(s=>s.name===name);
        if (!section || section.max_size!==max) throw Error('Unexpected '+name+' capacity in the board package.');
        return section.size;
      };
      const flash=size('text',target.flash),ram=size('data',target.ram);
      // The export directory also contains bootloader, EEPROM and ELF files.
      const hex=fs.readFileSync(path.join(out,'DeckSketch.ino.hex'),'utf8');
      if (Build.inspectHex(hex,target)!==flash) throw Error('Application HEX and linker disagree.');
      Object.assign(result,{success:true,hex,ram,flash});
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    result.log=clean(error.message).slice(0,16384);
  } finally {fs.rmSync(root,{recursive:true,force:true});}
  return Build.finish(request,result);
}
async function main(file) {
  if (file==='--check') {
    const info=await check();
    console.log(JSON.stringify(info,null,2));
    if (info.problem) process.exitCode=1;
    return;
  }
  if (!file || !/\.json$/i.test(file)) throw Error('Usage: node tools/firmware/build.cjs --check | <request.json>');
  if (fs.statSync(file).size>500000) throw Error('Build request too large.');
  const result=await compile(Build.parse(fs.readFileSync(file,'utf8')));
  const dest=file.slice(0,-5)+'.result.json';
  fs.writeFileSync(dest,JSON.stringify(result),{flag:'wx',mode:0o600});
  console.log((result.success?'Compiled':'Failed')+' · '+dest);
  if (!result.success) {console.error(result.log);process.exitCode=1;}
}
if (require.main===module) main(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={compile,check};
