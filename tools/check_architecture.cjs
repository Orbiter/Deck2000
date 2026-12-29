'use strict';
// Classic file:// scripts share one global scope. Verify the dependency
// convention even for declarations used only inside a deferred callback.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const modules=require('../docs/lib/simulation/modules.js');
const {entries,boardControls}=require('./simulation/editor_page.cjs');
const docs=path.resolve(__dirname,'../docs');
const dir='lib/simulation/';
const read=name=>fs.readFileSync(path.join(docs,name+'.js'),'utf8');

function dependencies() {
  const names=[dir+'modules',...modules.engine,...modules.editor];
  const files=fs.readdirSync(path.join(docs,dir)).filter(f=>f.endsWith('.js')).map(f=>dir+f.slice(0,-3));
  assert.deepEqual(names.slice().sort(),files.sort(),'Register each simulation script exactly once in modules.js');
  const owners=new Map(),references=new Map();
  for (const name of names) {
    // Deck-prefixed identifiers are reserved for shared globals. This is
    // a source convention, not a parser for arbitrary JavaScript or Python.
    const code=read(name).replace(/^\s*\/\/.*$/gm,'');
    const declarations=code.matchAll(/^(?:const|class|(?:async )?function) (Deck[A-Z]\w*)\b/gm);
    for (const [,id] of declarations) {
      assert.ok(!owners.has(id),id+' declared in '+owners.get(id)+' and '+name);
      owners.set(id,name);
    }
    references.set(name,new Set(code.match(/\bDeck[A-Z]\w*/g)));
    function exclude(pattern) {
      const match=code.match(pattern);
      if (match) assert.fail(name+' must not depend on '+match[0]);
    }
    if (modules.engine.includes(name)) {
      exclude(/\b(?:window|localStorage|indexedDB)\.\w+|\bdocument\.(?:getElementById|createElement|querySelector)\b/);
    }
    if (name!==dir+'workers') exclude(/\bnew\s+Worker\s*\(|\bURL\.createObjectURL\s*\(/);
    if (name!==dir+'hardware') exclude(/\bnavigator\??\.serial\b|\.requestPort\(|\.getPorts\(/);
    if (modules.engine.includes(name)) exclude(/\bDeck(?:Hardware|FirmwareBuild)\w*/);
    if (name.startsWith(dir+'firmware-build')) exclude(/\bDeck(?:Hardware|Pico|Sources|Firmware)\b|\.requestPort\(|\bfetch\(/);
    if (name!==dir+'engine') exclude(/\bDeckCircuit\.resolve\b|\bDeckFirmware\.worker\b/);
    if (name!==dir+'experiment') exclude(/\bDeckSimulation\.workerSource\b/);
  }
  const external=new Set(['DeckPotentiometer','DeckTrackSplit','DeckCircuit','DeckBoard','DeckCapabilities','DeckCircuitCatalog',
    'DeckCatalog','DeckLoadMicroPython','DeckFiles','DeckPages','DeckPlacement','DeckResources']);
  const views=new Set(['DeckModelScene','DeckBoardContacts','DeckCircuitSession','DeckDesignStore','DeckFootprints','DeckLab','DeckWiring']);
  const loaded=new Set();
  for (const [name,ids] of references) {
    loaded.add(name);
    for (const id of ids) {
      const provider=owners.get(id);
      if (provider) assert.ok(loaded.has(provider),name+' uses '+id+' before '+provider+' in modules.js');
      else assert.ok(external.has(id) || modules.editor.includes(name) && views.has(id),name+' depends on unknown or editor-only '+id);
    }
  }
  return owners.size;
}

// The three editors depend on the same classic scripts, in dependency
// order, even when opened directly from disk without a module loader.
function boardDependencies() {
  // Wiring decisions belong to the shared connection and placement rules.
  // A page may inspect geometry, never perform an edit around its session.
  for (const layer of ['lib/circuit-connections','lib/axial-resistor','lib/potentiometer','lib/component-generators','lib/board','lib/placement']) {
    assert.doesNotMatch(read(layer),/\b(?:document|window|localStorage|indexedDB)\.|\bDeck(?:BoardView|BoardCanvas|CircuitSession|SimulationPanel|DesignStore)\b/,layer);
  }
  const owner='lib/circuit-workspace';
  for (const host of [owner,...new Set(Object.values(entries).map(entry=>entry.host))]) {
    const code=read(host);
    assert.doesNotMatch(code,/\b(?:P|B|DeckPlacement|DeckBoard)\.(?:rewire|route|connect|add|remove|move|arrange|lift|mount|eraseLink)\(/,host);
    assert.doesNotMatch(code,/\b(?:DeckHistoryControls|DeckEditHistory|setPointerCapture|releasePointerCapture)\b/,host);
    assert.doesNotMatch(code,/\bsvg\.addEventListener\(['"]pointer(?:up|move|cancel)['"]/,host);
    assert.doesNotMatch(code,/\b(?:DeckSimulation\.planResolved|(?:simulation|panel)\.inspect)\(/);
    assert.doesNotMatch(code,/\b(?:svg\.onpointer\w+|DeckBoardView\.draw|svg\.getScreenCTM)\b/);
    if (host===owner) {
      for (const call of ['DeckComponentConfigurator.circuit','DeckCircuitPerspectives','DeckSimulationPanel','DeckBoardCanvas.mount',
        'DeckCircuitSession.open','DeckDesignRecovery.bind'])
        assert.equal(code.split(call+'(').length,2,'One workspace binding for '+call);
      assert.match(code,/\bpanel\.draw\(edits\b/);
      assert.equal(code.split('DeckCircuitTools.bind(').length,2);
      assert.equal(code.split('DeckCircuitParts.bind(').length,2);
      assert.equal(code.split('DeckCircuitInspector.bind(').length,2);
    } else {
      assert.equal(code.split('DeckCircuitWorkspace.mount(').length,2,host+' must mount one workspace');
      assert.doesNotMatch(code,/\b(?:DeckComponentConfigurator\.circuit|DeckBoardCanvas\.mount|DeckSimulationPanel|DeckCircuitSession\.open|DeckDesignRecovery\.bind|(?:canvas|panel)\.draw)\(/,host);
      assert.match(code,/\bworkspace\.draw\(/,host+' must synchronize the drawn session');
      assert.doesNotMatch(code,/\b(?:workspace|panel)\.hide\(|(?:studio-|wb-)transport|['"](?:studio-run|wb-clock|wb-status)['"]/,
        host+' must keep the shared transport active across panel switches');
      assert.doesNotMatch(code,/\bDeckCircuitInspector\.bind|\.connectedNets\b|\bDeckCircuit\.describe\(/,host+' must use the common inspector');
      assert.doesNotMatch(code,/\bpick\(\{|\b(?:edits|selected\.edits)\.(?:connect|removeWire|moveWireEnd|setWireColor|routeWire)\(/,
        host+' must delegate board tools');
      assert.doesNotMatch(code,/\.(?:addComponent|rotateComponent|liftComponent|removeComponent|updateComponent)\(|['"]#?(?:electronics|find-parts|placed|component-detail)['"]/,
        host+' must delegate the library and part editor');
    }
  }
  const perspectives=read('lib/circuit-perspectives');
  for (const binding of ['DeckLabView','DeckWorkbenchTools.timeline','DeckWorkbenchTools.selection','DeckWorkbenchTools.project']) {
    assert.equal(perspectives.split(binding+'(').length,2,'One shared binding for '+binding);
    for (const {host} of Object.values(entries)) assert.ok(!read(host).includes(binding+'('),host+' must delegate '+binding);
  }
  assert.doesNotMatch(perspectives,/new Worker|setInterval|requestAnimationFrame|DeckDesignStore|DeckSimulationPanel\(/);
  assert.equal(read('lib/simulation/panel').split('DeckOperatingPanel(').length,2);
  assert.doesNotMatch(read('lib/simulation/operating-view'),/new Worker|setPointerCapture|DeckDesignStore|DeckCircuitSession/);
  for (const {host} of Object.values(entries))
    assert.doesNotMatch(read(host),/DeckOperatingPanel|sim-wiper|sim-operating|data-operate/,host+' must delegate operating controls');
  const store=read('lib/design-store').replace(/^\s*\/\/.*$/gm,'');
  assert.doesNotMatch(store,/\b(?:document|window|indexedDB|localStorage)\.|\bDeck(?:Board|Circuit|DesignRecovery)\w*/);
  for (const host of ['lib/designs','lib/workbench','lib/workspace/studio-simulation']) {
    assert.match(read(host),/\bstore\??\.session\(/,host+' must use the shared design store');
    assert.match(read(host),host==='lib/designs'?/\bDeckDesignRecovery\.bind\(/:/\bworkspace\.bindRecovery\(/,host+' must share save recovery');
    assert.doesNotMatch(read(host),/\b(?:store\.update|DeckFiles\.write|fileSystem\.write)\(/);
  }
  const sync=read('lib/simulation/sync');
  assert.doesNotMatch(sync,/\b(?:document|window|indexedDB|localStorage)\.|\bDeck(?:BoardCanvas|SimulationPanel|DesignStore)\b/);
  assert.match(read('lib/simulation/panel'),/DeckSimulationSync\.create\(/);
  assert.doesNotMatch(read('lib/simulation/program-session'),/\b(?:document|window|localStorage|indexedDB|ace)\b/);
  for (const host of ['lib/simulation/program-workspace','lib/workspace/studio-simulation']) {
    assert.match(read(host),/\bDeckProgramEditor\./,host+' must use the shared controller editor');
    assert.doesNotMatch(read(host),/\b(?:createVfsAceSession|setAnnotations|gotoLine)\(/);
  }
  const panel=read('lib/simulation/panel');
  assert.equal(panel.split('DeckProgramWorkspace(').length,2);
  assert.equal(read('lib/simulation/program-workspace').split('DeckHardwareMonitor(').length,2);
  assert.doesNotMatch(read('lib/measurement-view'),/requestPort|\.writable|\.send\(|output:\s*true/);
  assert.doesNotMatch(read('lib/simulation/hardware-view'),/\b(?:innerHTML|DeckSources|DeckExperiment|localStorage|indexedDB)\b/);
  assert.doesNotMatch(panel,/DeckSources\.|DeckProgramEditor\./);
  for (const host of ['lib/workspace/studio-simulation','lib/workbench']) {
    assert.doesNotMatch(read(host),/DeckSources\.build\(|DeckFiles\.commit\(/);
    assert.doesNotMatch(read(host),/['"](?:program-(?:verify|compile|debug)|sim-debug-start)['"]/);
  }
  assert.doesNotMatch(read('lib/model-simulations'),/\bDeck(?!ModelSimulations\b)\w+/);
  for (const name of ['lib/model-simulations','lib/circuit-templates','lib/circuit-creation'])
    assert.doesNotMatch(read(name),/\b(?:document|window|localStorage|indexedDB|DeckCircuitDesigner|DeckBoardView|DeckSimulationPanel)\b/);
  assert.doesNotMatch(read('lib/circuit-templates'),/\b(?:DeckDesignStore|DeckSources|DeckFiles)\b/);
  for (const host of ['lib/circuit-gallery','lib/workbench','lib/workspace/studio-simulation','lib/designs'])
    assert.doesNotMatch(read(host),/\b(?:DeckCircuitDocuments|DeckMovingScene|DeckRobotProject|DeckMechanism\.capture|DeckBoard\.create|createWithSimulation|DeckSources\.initialFiles)\b/);
  const history=read('lib/edit-history');
  assert.doesNotMatch(history,/\b(?:document|window|indexedDB|localStorage)\.|\bDeck(?:Circuit|Editor|DesignStore|Board)\w*/);
  for (const host of ['lib/model-session','lib/circuit-session'])
    assert.match(read(host),/\bDeckEditHistory\.create\(/,host+' must use shared history');
  assert.doesNotMatch(read('lib/model-session'),/\b(?:document|window|localStorage|indexedDB|DeckDesignStore|DeckViewer|DeckEditor)\b/);
  assert.doesNotMatch(read('lib/editor'),/\b(?:DeckEditHistory|DeckDesignStore|localStorage|VirtualFileSystem)\b/);
  for (const host of ['lib/editor','lib/joint-tools','lib/lift-tools','lib/model-session','lib/simulation/mechanism'])
    assert.doesNotMatch(read(host),/DeckMechanics\.resolve\(/,host+' must consume the neutral assembly');
  assert.match(read('lib/library'),/DeckModelWorkspace\.open\(/);
  assert.match(read('lib/model-workspace'),/DeckModelDrafts\.workspace\(/);
  assert.match(read('lib/model-workspace'),/DeckEditor\.bind\(/);
  assert.match(read('lib/model-workspace'),/DeckModelMechanics\(/);
  for (const host of ['lib/model-mechanics','lib/simulation/mechanism-view'])
    assert.match(read(host),/DeckJointFields\(el\)/);
  assert.doesNotMatch(read('lib/model-mechanics'),/DeckSimulation|DeckCircuitSession|new Worker/);
  const viewer=read('lib/viewer');
  assert.match(viewer,/DeckModelPlayback\.create\(/);
  assert.match(viewer,/\.clock\.transition\(/);
  assert.equal(viewer.match(/\brequestAnimationFrame\(/g)?.length,1,'Only a queued redraw belongs in the viewer');
  assert.equal(read('lib/model-playback').match(/\brequestAnimationFrame\(/g)?.length,1,'Use the same scheduler for each motion source');
  for (const host of ['lib/editor','lib/model-workspace','lib/model-motion','lib/editor-controls','lib/navigation'])
    assert.doesNotMatch(read(host),/requestAnimationFrame|setInterval|performance\.now|view\.(?:edit|inspect)\(/,host);
  for (const file of ['lib/library.css','lib/editor.css','lib/model-workspace.js','lib/library.js'])
    assert.doesNotMatch(fs.readFileSync(path.join(docs,file),'utf8'),/\.editing\b|classList\.\w+\(['"]editing['"]/,file);
  for (const host of ['lib/model-tests','lib/simulation/mechanism-view'])
    assert.match(read(host),/DeckRigidFields\(/);
  assert.match(read('lib/model-dynamics'),/DeckShafts\(/);
  assert.match(read('lib/model-dynamics'),/DeckMassSystem\(/);
  assert.doesNotMatch(read('lib/model-dynamics'),/document\.|window\.|THREE|DeckCircuit|requestAnimationFrame|new Worker/);
  assert.doesNotMatch(read('lib/model-tests'),/requestAnimationFrame|DeckCircuit|DeckViewer|DeckModelScene/);
  for (const host of ['lib/model-motion','lib/simulation/mechanism-view'])
    assert.match(read(host),/DeckPrescribedMotion\(/);
  for (const model of ['chick','robot-twin-gripper','robot-duo','robot-stride','feetech-st3215'])
    assert.doesNotMatch(read('models/'+model+'/motion'),/requestAnimationFrame|setInterval|performance\.now/,
      model+' must use the shared playback clock');
  assert.doesNotMatch(read('lib/simulation/joint-fields'),/DeckDesignStore|DeckModelSession|DeckCircuitSession/);
  assert.doesNotMatch(read('lib/library'),/DeckEditor\.|view\.inspect\(/);
  assert.match(read('lib/editor'),/draft\.subscribe\(/);
  assert.match(read('lib/viewer'),/DeckModelScene\.create\(/);
  const robots=['lib/simulation/leg-view','lib/simulation/mechanism-view'];
  for (const host of robots) {
    assert.match(read(host),/DeckRobotView\(/);
    assert.match(read(host),/DeckRobotAssembly\(/);
    assert.doesNotMatch(read(host),/setPointerCapture|requestAnimationFrame|new ResizeObserver|\.render\(/);
  }
  const robotView=read('lib/simulation/robot-view');
  for (const method of ['create','render']) assert(robotView.includes('DeckModelScene.'+method+'('));
  assert.doesNotMatch(robotView,/WebGLRenderer|OrthographicCamera|requestAnimationFrame|new Worker/);
  assert.match(read('lib/workbench-tools'),/DeckModelScene\.pick\(/);
  for (const host of ['lib/viewer','lib/editor','lib/editor-controls','lib/model-workspace',...robots])
    assert.doesNotMatch(read(host),/\b(?:OBJLoader|STLLoader|WebGLRenderer|PerspectiveCamera|OrthographicCamera|placeInstance|explodedOffsets|pickAssembly|preparePart)\b/,
      host+' must use the shared scene');
  assert.doesNotMatch(read('lib/model-scene'),/\b(?:DeckEditor|DeckModelDrafts|DeckModelSession|DeckEditHistory|localStorage|indexedDB|requestAnimationFrame)\b/);
  const session=read('lib/circuit-session');
  assert.doesNotMatch(session,/\b(?:document|window|indexedDB|localStorage)\.|\bDeck(?:BoardView|DesignStore|SimulationPanel)\b/);
  assert.doesNotMatch(read('lib/board-view'),/\b(?:addEventListener|onpointer\w+|setPointerCapture)\b/);
  assert.doesNotMatch(read('lib/board-contacts'),/\b(?:window|indexedDB|localStorage|DeckBoardView|DeckBoardCanvas|DeckSimulationPanel)\b|\bdocument\.create/);
  for (const host of ['lib/board-view','lib/board-canvas','lib/circuit-workspace','lib/simulation/panel','lib/workbench','lib/laboratory-view']) {
    assert.match(read(host),/\bDeckBoardContacts\.forResult\(/,host+' must share contact descriptions');
    assert.doesNotMatch(read(host),/\b(?:pinText|connectedPosts)\(/);
  }
  assert.match(read('lib/circuit-inspector'),/\.inspect\(point\)/);
  assert.doesNotMatch(read('lib/circuit-inspector'),/\b(?:DeckSimulation|DeckCircuitSession|DeckDesignStore|DeckBoardView|localStorage|indexedDB)\b/);
  for (const host of ['lib/simulation/panel','lib/laboratory-view'])
    assert.doesNotMatch(read(host),/\[data-(?:end|link)\]/,host+' must delegate markers to the canvas');
  assert.doesNotMatch(read('lib/board-geometry'),/\b(?:document|window|DeckCircuitCatalog|DeckPlacement|DeckBoardView)\b/);
  assert.doesNotMatch(read('lib/board-canvas'),/\b(?:localStorage|indexedDB|DeckDesignStore|DeckSimulationPanel|DeckCircuitDesigner)\b/);
  const chain=['lib/resources','lib/workspace/vfs','lib/workspace/files','lib/design-store','lib/design-recovery',
    'lib/pages','lib/circuit','lib/capabilities','circuits/catalog','lib/board-geometry','lib/circuit-connections',
    'lib/axial-resistor','lib/potentiometer','lib/component-generators','lib/component-configurator','lib/board','lib/breadboard-parts','lib/placement','lib/edit-history','lib/circuit-session','lib/board-contacts',
    'lib/board-view','lib/board-canvas','lib/model-simulations','lib/circuit-templates','lib/circuit-creation','lib/circuit-wires','lib/circuit-tools','lib/circuit-parts','lib/circuit-inspector',
    'lib/model-session','lib/workbench-tools','lib/laboratory','lib/laboratory-view','lib/circuit-perspectives',owner];
  const interactive=fs.readdirSync(docs).filter(file=>file.endsWith('.html') &&
    /id="circuit-board"|src="lib\/board-canvas\.js"/.test(fs.readFileSync(path.join(docs,file),'utf8')));
  assert.deepEqual(interactive.sort(),Object.keys(entries).sort(),'Include every full-size breadboard in the workspace tests');
  const projectMarkup=page=>{
    const html=fs.readFileSync(path.join(docs,page),'utf8');
    for (const id of ['wb-design','sim-open-program','wb-laboratory','wb-robot','wb-analysis','wb-project','circuit-done'])
      assert.equal(html.split('id="'+id+'"').length,2,page+' workspace action '+id);
    return html.slice(html.indexOf('<select id="wb-project"'),html.indexOf('<p class="wb-foot">'));
  };
  assert.equal(projectMarkup('user_circuits.html'),projectMarkup('simulation.html'),'Saved and temporary circuits must share the complete project UI');
  for (const [page,{host,mode}] of Object.entries(entries)) {
    const html=fs.readFileSync(path.join(docs,page),'utf8');
    assert.equal(html.split('data-circuit-workspace="'+mode+'"').length,2,page+' workspace layout');
    assert.doesNotMatch(html,/<template data-slot=|\{\{[A-Z_]+\}\}/,page+' unexpanded workspace slot');
    for (const id of ['bench','wb-center','wb-stage','wb-views','wb-board','board-hint','wb-right','simulate','leg-stage',
      'wb-scenes','wb-model','wb-body','wb-revision','wb-frame','wb-dock','wb-lab','lab-tool','lab-pin','lab-probes','lab-export','wb-world','wb-mechanics',
      'wb-instrument-toggle','wb-timeline','wb-prev','wb-next','wb-time','wb-latest',
      'board-tools','wires','wire-kind','wire-scope','from-part','from-pin','pick-pin','wire-colors','links',
      'wire-create','wire-edit','wire-summary','wire-move','wire-end','end-part','end-pin',
      'wire-destination','move-end','wire-done','wire-filter','net','link-detail',
      'wire-contact','checks','inspect-circuit','inspect-state','inspect-status','inspect-block','inspect-issues','inspect-problem',
      'inspect-part','inspect-pin','inspect-contact','inspect-name','inspect-detail','inspect-supply','inspect-reading',
      'inspect-simulated','inspect-locate','inspect-wire','inspect-probe','inspect-edit','inspect-members','inspect-nets','inspect-lines',
      'add-component','components','part-count','find-parts','part-group','electronics','component-detail','arrange','placed'])
      assert.equal(html.split('id="'+id+'"').length,2,page+' needs one #'+id);
    for (const id of ['select','wire','probe','pan']) {
      assert.equal(html.split('id="tool-'+id+'"').length,2,page+' tool '+id);
      assert.ok(html.includes('id="tool-'+id+'" aria-pressed="'+(id==='select')+'" aria-keyshortcuts='));
    }
    const scripts=[...html.matchAll(/<script defer src="([^"]+)\.js"/g)].map(m=>m[1]);
    assert.deepEqual(scripts.filter(name=>chain.includes(name)),chain,page+' circuit dependencies');
    assert.ok(scripts.indexOf(host)>scripts.indexOf(chain.at(-1)),page+' host must follow the shared editor scripts');
    assert.equal(new Set(scripts).size,scripts.length,page+' has duplicate scripts');
    assert.equal(scripts.includes('lib/circuit-gallery'),page==='user_circuits.html');
    assert.doesNotMatch(html,/circuit-designer|data-tab=|id="(?:open-workbench|inspect-body|studio-parameters|studio-components|studio-connections|studio-inspector)"/);
    for (const id of ['inspect','components','wires','controls'])
      assert.equal(html.split('data-side="'+id+'"').length,2,page+' shared side panel '+id);
    // Run and the reason it is disabled must stay outside the optional
    // details and the instruments that disappear when a plan is blocked.
    const launch=fs.readFileSync(path.join(__dirname,'workspace/circuit-transport.html'),'utf8').trim();
    assert.ok(html.includes(launch) && html.indexOf(launch)<html.indexOf('id="wb-center"'),
      page+' needs the shared simulation controls outside the board and instrument panels');
    assert.doesNotMatch(html,/id="(?:studio-run|wb-clock|wb-status|wb-transport)"/);
    const actions=fs.readFileSync(path.join(__dirname,'workspace/program-actions.html'),'utf8').trim();
    assert.equal(html.split(actions).length,2,page+' shared program actions');
    for (const id of ['verify','compile','debug','result','download'])
      assert.equal(html.split('id="program-'+id+'"').length,2,page+' one program '+id);
    assert.equal(html.split('id="program-code"').length,page==='ide.html'?1:2);
    assert.doesNotMatch(html,/id="(?:studio-(?:verify|compile|debug)|wb-(?:verify|code|experiment))"/);
    for (const id of ['transport','run','step','stop','reset','state','clock','problem','replay','trigger','power-warning',
      'operating','operating-part','wiper','contact','operating-value','operating-reading','operating-default']) {
      const key='id="sim-'+id+'"';
      assert.ok(launch.includes(key) && html.indexOf(key)===html.lastIndexOf(key),page+' '+key);
    }
    const boards=html.match(/<svg\b[^>]*\bid="circuit-board"[^>]*>/g)||[];
    assert.equal(boards.length,1,page);
    assert.match(boards[0],/tabindex="0"/,page+' keyboard focus');
    for (const id of Object.values(boardControls)) {
      const buttons=html.match(new RegExp('<button\\b[^>]*\\bid="'+id+'"[^>]*>','g'))||[];
      assert.equal(buttons.length,1,page+' '+id);
      if (id.endsWith('clips')) assert.match(buttons[0],/aria-pressed="false"/);
    }
  }
}

// Exercise a common controller-to-servo circuit without a DOM, workspace,
// model geometry, MicroPython binary, worker factory or wall clock. Reopen
// plain JSON in a different realm so no cached plan or closure can survive.
function headless() {
  const context=vm.createContext({structuredClone,Date:undefined});
  vm.runInContext('Math.random=()=>{throw Error("Use deterministic simulation inputs.")}',context);
  for (const file of ['lib/circuit','lib/capabilities','lib/board-geometry','lib/circuit-connections','lib/axial-resistor','lib/potentiometer','lib/component-generators','lib/board','circuits/catalog','circuits/motor_sg90',...modules.engine])
    vm.runInContext(read(file),context,{filename:file+'.js'});
  return vm.runInContext('({circuit:DeckCircuit,board:DeckBoard,library:DeckCircuitCatalog,docs:DeckCircuitDocuments,'+
    'profiles:DeckCapabilities,simulation:DeckSimulation,experiment:DeckExperiment})',context);
}

function isolation() {
  const a=headless(),b=headless();
  for (const {id,kind} of a.profiles.controllers) {
    const doc=a.board.create(a.library,a.docs.get(id+'--motor_sg90')).circuit;
    const before=JSON.stringify(doc),view=a.circuit.resolve(doc,a.library,doc.states[0]);
    const plan=a.simulation.planResolved(view,a.library);
    assert.ok(!plan.problem,id+' · '+plan.problem);
    assert.equal(plan.mode,kind,id);
    assert.equal(plan.resolved,view);
    const {snapshot,message}=a.experiment.prepare(plan,{step:true});
    const saved=JSON.parse(JSON.stringify(a.experiment.finish(snapshot,{now:100,actions:[]})));
    const rebuilt=b.experiment.rebuild(saved.snapshot);
    const replay=b.experiment.prepare(rebuilt,{step:true,replay:saved}).message;
    assert.deepEqual(structuredClone(replay),structuredClone({...message,replay:saved.run}),id);
    assert.deepEqual([...plan.channels.outputs.keys()],[...rebuilt.channels.outputs.keys()],id);
    assert.equal(JSON.stringify(doc),before,id);
  }
  return a.profiles.controllers.length;
}

boardDependencies();
console.log('Verified '+modules.engine.length+' headless and '+modules.editor.length+' view scripts, '+
  dependencies()+' shared declarations and independent replay planning for '+isolation()+' controllers.');
