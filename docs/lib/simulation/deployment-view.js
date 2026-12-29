'use strict';

// Manual routes and the optional physical session share one snapshot.
function DeckDeploymentView(button,signal,current,openHardware,openBuilds,checks) {
  let dialog,life,canClose,flashing=false;
  function dismiss() {
    if (canClose && !canClose()) return;
    if (!flashing || window.confirm('Interrupt flash writing? The firmware may be incomplete and the board may need recovery.')) close();
  }
  function close() {
    life?.abort();
    canClose=undefined;
    flashing=false;
    dialog?.close();
    dialog?.remove();
    dialog=undefined;
  }
  signal.addEventListener('abort',close,{once:true});
  window.addEventListener('pagehide',close,{signal});
  function open(selection) {
    if (signal.aborted || dialog) return;
    life=new AbortController();
    const snapshot=current();
    const {plan,path,changed,origin,dirty,guide,download}=snapshot;
    const {profile,virtual,robot,reason}=DeckDeployment.resolve(plan);
    const direct=!robot && !virtual && (!profile?.build || plan.mode==='nano') && profile?.direct;
    const esp=direct==='esp-flash';
    const pi=!robot && !virtual && profile?.helper==='sftp';
    const nano=direct==='nano-stk500';
    const board=profile && DeckPages.entries[profile.id];
    dialog=document.createElement('dialog');
    dialog.className='library-dialog deployment-panel';
    dialog.setAttribute('aria-labelledby','deployment-board');
    dialog.onkeydown=event=>event.stopPropagation();
    dialog.oncancel=event=>{event.preventDefault();dismiss();};
    function add(parent,tag,text,style) {
      const node=document.createElement(tag);
      if (text) node.textContent=text;
      if (style) node.className=style;
      parent.append(node);
      return node;
    }
    function link(parent,href,title,style) {
      const anchor=add(parent,'a',title,style);
      anchor.href=DeckResources.urlFor(href);
      anchor.target='_blank';
      anchor.rel='noopener';
    }
    const header=add(dialog,'div','','parameter-heading');
    const heading=add(header,'div');
    add(heading,'small',pi?'Put on controller · Raspberry Pi OS':esp?'Put on controller · ESP firmware':nano?'Put on controller · Nano firmware':direct?'Put on controller · MicroPython':'Put on controller · Manual transfer');
    const title=add(heading,'h2',board?.short || 'Select a physical controller');
    title.id='deployment-board';
    title.tabIndex=-1;
    title.autofocus=true;
    const body=add(dialog,'div','','parameter-body');
    if (!direct && !pi) add(body,'p','Download the source and use the manual instructions below.');
    if (profile) {
      add(body,'strong',(direct?'Web Serial or ':'')+profile.tool+' · '+profile.language+' · '+profile.port);
      if (path) add(body,'p',origin+' · '+path.split('/').pop()+(dirty?' · Unsaved edits':''),'deployment-file');
      if (guide && /^wiring\/[a-z0-9-]+\.html$/.test(guide))
        link(body,guide+'#setup','Check the wiring guide and its source ↗');
      if (virtual) add(body,'p',DeckPages.entries[virtual].short+' is a virtual substitute. The physical DUO uses '+board.short+'.');
      if (robot) {
        const name=robot==='robot-duo'?'DUO':'STRIDE';
        add(body,'p','Use the hardware source in the '+name+' guide. Virtual controls and motion routines may depend on the simulator.');
        link(body,DeckPages.entries[robot].guide,'Open '+name+' build guide ↗');
      }
    }
    const mismatch=profile && path && !path.endsWith(profile.extension);
    if (changed || reason || mismatch && !virtual)
      add(body,'p',changed?'The assignment or file changed. Check the draft and controller before continuing.':
        reason || 'The open file differs from the '+profile.extension+' format used below. Check its language before continuing.','deployment-warning');
    let serial,build,source;
    if (profile) {
      add(body,'p',DeckDeployment.safety,'deployment-warning');
      const report=DeckHardwareCheckView(body,checks,current,life.signal,'deploy',
        direct==='pico-raw-repl' && !DeckHardware.browser().unavailable?'Pico run':null);
      function occupy(busy,writing=false) {
        if (serial) serial.disabled=busy;
        if (build) build.disabled=busy;
        flashing=writing;
      }
      if (nano || esp) source=DeckFlashView(body,add,snapshot,current,life.signal,occupy,
        nano?DeckNanoView(snapshot,selection):DeckEspView(profile),report);
      else if (direct==='pico-raw-repl') DeckPicoView(body,add,snapshot,current,life.signal,occupy,report);
      else if (pi) canClose=DeckPiView(body,add,snapshot,current,life.signal,report);
      const manual=direct || pi?add(body,'details'):body;
      if (direct || pi) add(manual,'summary','Setup, recovery and '+profile.tool+' instructions');
      if (!robot || profile.transport==='carrier') add(manual,'p',DeckDeployment.warning(profile));
      const steps=add(manual,'ol');
      for (const step of profile.steps) add(steps,'li',step);
      if (direct) add(manual,'p',profile.help);
    }
    const actions=add(dialog,'div','','parameter-actions');
    const done=add(actions,'button','Close','btn');
    done.type='button';
    done.onclick=dismiss;
    if (profile && !changed && !reason && !mismatch && !robot && download && profile.transport!=='linux') {
      const save=add(actions,'button','Download draft','btn');
      save.type='button';
      if (path) save.title=path;
      save.onclick=download;
    }
    if (profile?.build && !robot && !virtual && plan.mode==='nano') {
      build=add(actions,'button','Firmware builds…','btn');
      build.type='button';
      build.setAttribute('aria-haspopup','dialog');
      build.onclick=()=>{
        const processor=source?.processor?.();
        close();
        return openBuilds(processor);
      };
    }
    if (profile && profile.transport!=='linux') {
      serial=add(actions,'button','Hardware serial…','btn');
      serial.type='button';
      serial.setAttribute('aria-haspopup','dialog');
      serial.onclick=()=>{close();openHardware();};
    }
    link(actions,DeckDeployment.link(board),'Programming manual ↗','btn primary');
    document.body.append(dialog);
    dialog.showModal();
  }
  button.onclick=()=>open();
  return {open,close};
}
