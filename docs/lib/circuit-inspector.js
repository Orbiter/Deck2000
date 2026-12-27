'use strict';

// One electrical inspector for an accepted revision. Read physical occupancy
// from the session and simulated continuity and voltages from its current
// experiment. Never infer one from the drawing or start a second simulation.
const DeckCircuitInspector=(()=>{
  const B=DeckBoard,C=DeckBoardContacts;
  const el=id=>document.getElementById(id);
  const scope=link=>link.states?.join(', ')||'all states';
  const guidance={
    'address-conflict':'Check the two device addresses on this bus.',
    'bypassed-switch':'Trace the path joining these contacts while the switch is open.',
    'bridged-lines':'Inspect the jumpers and clips shared by these signal lines.',
    'used-open-contact':'This contact should be unused. Check its leads and clip.',
    'unexpected-connection':'This part should be disconnected in this state. Check the scope of its leads.',
    'shorted-source':'Trace the path between the two supply terminals.',
    'parallel-sources':'Inspect the links joining independent supply outputs.',
    'bypassed-fuse':'Trace the connection around the fuse.',
    'fuse-loop':'Inspect the supply paths through the fuses.',
    'insufficient-input-voltage':'Check the source and regulator settings.',
    'check-backfeed':'Check which supplies feed this rail.'
  };
  function advice(issue) {
    if (issue.maximumV!=null) return issue.actualV+' V exceeds '+issue.maximumV+' V. Check the source and destination.';
    if (issue.expected==='connected') return 'Expected a connection. Trace each end to find the gap.';
    return guidance[issue.rule]||'These contacts should be separate. Trace their shared path and inspect its leads.';
  }
  function bind(workspace,{title,showInspector,selectState}) {
    const {add,button,listen,tools,canvas}=workspace;
    const session=()=>workspace.session;
    const picker=workspace.contactPicker('inspect',{inspect:true,changed:()=>{
      const [id,no]=picker.value();
      if (no) open([id,no],true);
      else if (id) tools.select({part:id},false);
    }});
    let result,contacts,point,details,live,revision,selection,trip;
    // The host controls the surrounding panel or tab.
    el('checks').hidden=false;

    function open(ref,locate=false) {
      if (!session()) return;
      if (ref) {
        tools.use('select');
        tools.select({contact:ref});
      }
      showInspector?.(point);
      if (point && locate && !canvas.locate(point))
        tools.hint(contacts.label(point)+' · No illustrated location for this contact.');
    }
    function inState(name,action) {
      const current=session();
      if (current.result.state===name) return action();
      const changed=selectState?selectState(name):current.setOperatingState(name);
      function finish(ok) {
        if (current!==session()) return;
        if (ok && current.result.state===name) return action();
        tools.hint('Cannot switch to '+name+' while an edit is pending.',true);
      }
      return changed?.then?changed.then(finish):finish(changed);
    }
    function contactButton(parent,ref,label=contacts.endpoint(ref),state=result.state) {
      const b=button(parent,label,()=>inState(state,()=>open(ref,true)),'wire-entry');
      b.dataset.inspect=B.key(ref);
      b.disabled=!session().results.some(r=>r.state===state);
      return b;
    }
    function issueRow(parent,issue,simulated=false) {
      const row=add(parent,'div',null,'inspect-issue');
      row.dataset.rule=issue.rule;
      row.dataset.state=issue.state;
      row.dataset.severity=issue.severity;
      const name=issue.rule.replaceAll('-',' ');
      add(row,'strong',(simulated?'Simulation · ':'')+issue.state+' · '+issue.severity+' · '+name);
      add(row,'p',advice(issue));
      const available=session().results.some(r=>r.state===issue.state);
      if (!available) add(row,'p','This state is outside the current experiment.');
      for (const ref of issue.contacts) {
        if (Array.isArray(ref)) {
          contactButton(row,ref,contacts.label(ref),issue.state);
        } else {
          // Some diagnostics identify devices, for example an I²C address collision.
          const b=button(row,'Edit '+ref,()=>inState(issue.state,()=>workspace.parts.choosePart(ref,true)),'wire-entry');
          b.disabled=!available;
        }
      }
      return row;
    }
    function diagnostics() {
      const list=el('inspect-issues'),plan=live?.plan;
      list.replaceChildren();
      const others=session().diagnostics.filter(d=>d.state!==result.state);
      const simulated=plan?.resolved && plan.resolved!==result?plan.resolved.diagnostics.filter(d=>
        !result.diagnostics.some(saved=>JSON.stringify(saved)===JSON.stringify(d))):[];
      const errors=result.diagnostics.filter(d=>d.severity==='error').length;
      const warnings=result.diagnostics.length-errors;
      const totals=[];
      if (errors) totals.push(errors+' error'+(errors===1?'':'s'));
      if (warnings) totals.push(warnings+' warning'+(warnings===1?'':'s'));
      if (simulated.length) totals.push(simulated.length+' simulation '+(simulated.length===1?'issue':'issues'));
      const status=el('inspect-status');
      status.textContent=totals.join(' · ')||(plan?.problem?'Check the simulation requirements.':'No known connection conflicts in this state.');
      status.toggleAttribute('data-error',!!errors);
      const count=session().diagnostics.length+simulated.length;
      el('inspect-circuit').textContent=count?'Inspect · '+count:'Inspect';
      el('inspect-circuit').toggleAttribute('data-error',!!errors || !!plan?.problem);
      const block=el('inspect-block');
      const reason=plan?.problem || trip || (result.document.scope==='continuity'?'Continuity test only. Keep the circuit unpowered.':'');
      block.hidden=!reason;
      block.textContent=(plan?.problem?'Run blocked · ':'')+reason;
      el('inspect-problem').hidden=!plan?.problem;
      for (const d of result.diagnostics) issueRow(list,d);
      for (const d of simulated) issueRow(list,d,true);
      if (others.length) {
        const group=add(list,'details');
        add(group,'summary','Other states · '+others.length);
        for (const d of others) issueRow(group,d);
      }
    }
    function overview() {
      const nets=el('inspect-nets'),lines=el('inspect-lines');
      nets.replaceChildren();
      lines.replaceChildren();
      el('inspect-state').textContent=result.state;
      el('inspect-overview-title').textContent='Active nets · '+result.connectedNets.length;
      for (const pins of result.connectedNets) {
        const key=pins.find(k=>!contacts.get(k).board)||pins.find(k=>contacts.get(k).occupied)||pins[0];
        contactButton(nets,C.ref(key),contacts.path(key,4));
      }
      if (!nets.childElementCount) add(nets,'p','No connected nets in this state.');
      for (const bus of result.buses) {
        add(lines,'strong',bus.kind.toUpperCase()+' · expected lines');
        for (const line of bus.lines) {
          add(lines,'p',line.role);
          for (const ref of line.contacts) contactButton(lines,ref);
        }
      }
      for (const note of result.document.limitations) add(lines,'p',note);
      el('inspect-reference').hidden=!lines.childElementCount;
    }
    function showContact() {
      const net=el('net'),members=el('inspect-members');
      net.replaceChildren();
      members.replaceChildren();
      el('inspect-contact').hidden=!point;
      details=point && contacts.inspect(point);
      if (!details) {
        if (selection.part) picker.choose(selection.part,'');
        else el('inspect-pin').value='';
        return;
      }
      picker.choose(...point);
      const {contact:c,connections,source,pins,inactive,issues}=details;
      el('inspect-name').textContent=contacts.endpoint(point);
      const owner=source && B.connections.part(session().data,source);
      el('inspect-supply').hidden=!owner;
      el('inspect-supply').textContent=owner?'Supply · '+source+' · '+(owner.label||title(owner.definition)):'';
      const def=DeckCircuitCatalog.definitions[c.part.definition];
      const covered=c.board && !c.occupied && DeckPlacement.covered(session().data,point);
      const occupancy=def.isolated?'Layout only':covered?'Covered by a component':
        c.seat?'Seated':c.occupied?'Occupied':!c.direct.length && !c.board?'No direct lead':'';
      el('inspect-detail').textContent=[c.role,occupancy,contacts.detail(point)].filter(Boolean).join(' · ');
      const wire=el('inspect-wire');
      wire.textContent=selection.pin?'Continue wiring':c.role==='connector'?'Start cable':'Start wire';
      wire.disabled=!selection.pin && !!(def.isolated || covered || (c.occupied && !c.seat) || ['reserved','nc'].includes(c.role) ||
        !result.active(c.id));
      if (issues.length) add(net,'p','On this net · '+issues.map(d=>d.rule.replaceAll('-',' ')).join(', '),'inspect-warning');
      if (c.seat) {
        add(net,'p','Inserted pin · '+contacts.label(c.seat.a)+' → '+contacts.inserted(c.seat)+' · '+scope(c.seat));
      }
      if (connections.filter(item=>item.direct && B.connections.isLead(item.link)).length>1)
        add(net,'p','Several leads meet here. Select the one to move.');
      for (const nearby of [true,false]) {
        const items=connections.filter(item=>!!item.end===nearby);
        if (!items.length) continue;
        add(net,'strong',nearby?'At this contact or clip':'Elsewhere on this net');
        for (const {link,end} of items)
          tools.wireEntry(net,link,end,link.kind+' · '+scope(link)+' · '+contacts.wire(link));
      }
      for (const link of inactive) {
        const state=session().results.find(r=>link.states.includes(r.state))?.state;
        const b=button(net,'In '+scope(link)+' only · '+contacts.wire(link),
          ()=>inState(state,()=>open(C.ref(c.key))),'wire-entry');
        b.disabled=!state;
      }
      el('inspect-path-title').textContent='Physical net · '+pins.length+' contact'+(pins.length===1?'':'s');
      for (const key of pins) {
        const b=contactButton(members,C.ref(key),contacts.describe(key));
        b.setAttribute('aria-pressed',String(key===c.key));
      }
    }
    function simulatedPath() {
      const plan=live?.plan,node=el('inspect-simulated');
      node.hidden=true;
      node.textContent='';
      el('inspect-probe').disabled=!!plan?.problem;
      if (!point || !plan?.resolved) return;
      const operating=live.operating?.(plan.resolved.net(point));
      if (operating!==undefined) {
        node.hidden=!operating;
        node.textContent=operating;
        return;
      }
      if (plan.resolved===result) return;
      const observed=C.forResult(plan.resolved);
      const missing=result.group(details.contact.net).wires.some(id=>!observed.link(id));
      const path=observed.path(point,6);
      if (missing || contacts.path(point)!==observed.path(point)) {
        node.hidden=false;
        node.textContent=(missing?'Open in simulation · ':'Simulated net · ')+path+' · Physical wiring unchanged.';
      }
    }
    function reading() {
      const {plan,frame}=live||{};
      const value=point && frame && !plan.problem?C.voltage(live.reading(plan.resolved.net(point)),3):'—';
      const output=el('inspect-reading');
      if (output.textContent!==value) output.textContent=value;
    }
    function sync() {
      const edits=session();
      if (!edits) return;
      const changed=result!==edits.result,layout=revision!==edits.data;
      if (!changed && !layout && selection===tools.selection) return;
      revision=edits.data;
      selection=tools.selection;
      if (changed) {
        result=edits.result;
        contacts=C.forResult(result);
        live=trip=null;
        picker.rebuild();
        picker.populate();
        overview();
        diagnostics();
      }
      point=selection.contact||selection.probe||selection.pin||contacts.link(selection.link)?.[selection.end||'a'];
      showContact();
      simulatedPath();
      reading();
    }
    function present(snapshot) {
      if (!result || snapshot.plan.base!==result) return;
      const changed=live?.plan!==snapshot.plan,stop=snapshot.frame?.power?.trip?.message;
      const before=live?.frame?.operating,after=snapshot.frame?.operating;
      live=snapshot;
      if (changed || stop!==trip) {
        trip=stop;
        diagnostics();
        simulatedPath();
      } else if (before?.length!==after?.length || before?.some((v,i)=>v!==after[i])) simulatedPath();
      reading();
    }
    function reset() {
      result=contacts=point=details=revision=selection=live=trip=null;
      for (const id of ['inspect-part','inspect-pin','inspect-issues','inspect-members','inspect-lines','inspect-nets','net'])
        el(id).replaceChildren();
      for (const id of ['inspect-path','inspect-reference','inspect-overview']) el(id).open=false;
      el('inspect-contact').hidden=el('inspect-problem').hidden=true;
      el('inspect-reading').textContent='—';
    }
    listen(el('inspect-locate'),'click',()=>open(point,true));
    listen(el('inspect-wire'),'click',()=>tools.startWire(point));
    listen(el('inspect-probe'),'click',()=>tools.probe(B.key(point)));
    listen(el('inspect-edit'),'click',()=>workspace.parts.choosePart(point[0],true));
    listen(el('inspect-problem'),'click',()=>{
      const issue=result.blocking||result.diagnostics[0];
      const ref=issue?.contacts.find(Array.isArray);
      open(ref,!!ref);
    });
    return {open,sync,present,reset};
  }
  return {bind};
})();
