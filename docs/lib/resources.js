'use strict';

// Relative to this file, independent of the current article, in-page
// navigation or file:// installation directory. Only shipped scripts are
// dependencies. A design or an assigned source file is always data.
const DeckResources=(()=>{
  const src=globalThis.document?.currentScript?.src;
  const root=src && new URL('../',src);
  const urlFor=path=>root?new URL(path,root).href:path;
  const requests=new Map();
  // A grid has already evaluated its deferred classic scripts when a
  // workspace opens. Adopt those exact URLs before loading optional modules.
  function provided(paths) {
    for (const path of paths) {
      const url=urlFor(path);
      if (!requests.has(url)) requests.set(url,Promise.resolve());
    }
  }
  function script(path,meshes=false) {
    if (!/^(?:lib|models|circuits|components|parts)\/(?:[\w.-]+\/)*[\w.-]+\.js(?:\?v=[\w-]+)?$/.test(path) ||
        path.split('/').some(part=>part==='.' || part==='..'))
      throw Error('Invalid offline resource path.');
    const url=urlFor(path);
    if (requests.has(url)) return requests.get(url);
    const pending=new Promise((resolve,reject)=>{
      const tag=document.createElement('script');
      // Start requests together, execute classic scripts in insertion order.
      tag.async=false;
      tag.src=url;
      tag.onerror=()=>{
        tag.remove();
        reject(Error('Could not load '+path+'. Check the offline library and try again.'));
      };
      tag.onload=()=>{
        if (meshes && !tag.meshes) return tag.onerror();
        if (meshes) tag.remove();
        resolve(tag.meshes);
      };
      document.head.append(tag);
    });
    requests.set(url,pending);
    pending.catch(()=>requests.delete(url));
    return pending;
  }
  const scripts=paths=>Promise.all(paths.map(path=>script(path)));
  function download(name,blob) {
    const link=document.createElement('a');
    const url=URL.createObjectURL(blob);
    try {
      link.href=url;
      link.download=name;
      document.body.append(link);
      link.click();
    } finally {
      link.remove();
      // Leave time for the browser to start reading the URL.
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    }
  }
  const json=(name,data)=>download(name,new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
  return Object.freeze({script,scripts,provided,download,json,urlFor});
})();
