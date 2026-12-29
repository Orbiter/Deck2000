'use strict';

// Optional publication audit. Build the actual hardware listings, not the
// simulator versions. Keep unqualified images out of the generated site.
const fs=require('node:fs'),path=require('node:path');
const Build=require('../../docs/lib/simulation/firmware-build.js');
const {compile}=require('./build.cjs');
const docs=path.resolve(__dirname,'../../docs');
async function examples(directory) {
  if (directory) fs.mkdirSync(directory);
  const groups=new Map();
  function add(file,source) {
    if (!groups.has(source)) groups.set(source,[]);
    groups.get(source).push(file);
  }
  for (const file of fs.readdirSync(path.join(docs,'wiring')).sort()) {
    if (!/^arduino-nano-v3-to-.+\.html$/.test(file)) continue;
    const html=fs.readFileSync(path.join(docs,'wiring',file),'utf8');
    const code=html.match(/<h3 id="example-code">[^<]*Arduino[^<]*<\/h3><pre><code>([\s\S]+?)<\/code>/);
    if (!code) continue;
    add('wiring/'+file,code[1].replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&amp;','&')+'\n');
  }
  const stride='models/robot-stride/Stride/Stride.ino';
  if (!groups.size) throw Error('No published Nano sketches found.');
  add(stride,fs.readFileSync(path.join(docs,stride),'utf8'));
  let passed=0,total=0;
  for (const [source,files] of groups) {
    const name=path.basename(files[0]).replace(/\.html$/,'.ino');
    const request=await Build.request('nano-atmega328',source,name,await Build.hash(JSON.stringify(files)));
    const result=await Build.verify(await compile(request),request);
    if (directory) fs.writeFileSync(path.join(directory,name+'.result.json'),JSON.stringify(result),{flag:'wx'});
    if (result.success) passed+=files.length;
    total+=files.length;
    console.log(files.join(', '),result.success?result.flash+' flash · '+result.ram+' RAM':result.diagnostics[0]?.message || result.log.slice(0,200));
  }
  console.log(groups.size+' unique builds · '+passed+' / '+total+' published listings compiled.');
  if (passed!==total) process.exitCode=1;
}
examples(process.argv[2]).catch(error=>{console.error(error.message);process.exitCode=1;});
