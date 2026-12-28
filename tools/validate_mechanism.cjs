'use strict';

// Read data on stdin. Only the shipped offline libraries are executable.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const context=vm.createContext({structuredClone});
for (const name of ['capabilities','simulation/physical','simulation/mechanism']) {
  const filename=path.join(__dirname,'../docs/lib',name+'.js');
  vm.runInContext(fs.readFileSync(filename,'utf8'),context,{filename});
}
try {
  const mechanism=vm.runInContext('DeckMechanism',context);
  mechanism.validateModel(JSON.parse(fs.readFileSync(0,'utf8')));
} catch (error) {
  console.error(error.message);
  process.exitCode=1;
}
