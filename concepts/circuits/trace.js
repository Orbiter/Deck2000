'use strict';

// Design experiment for DUO's two I²C lines. The model and contact IDs in
// this fixed example are checked against the repository by check.cjs.
const DuoTrace = (() => {
  const key = ([instance, contact]) => instance + '/' + contact;

  function scenario(reference, edit) {
    const links = reference.links.filter(link => edit !== 'open' || link.id !== 'data');
    if (edit === 'bridge') links.push({
      id:'bridge', kind:'jumper', a:['breadboard','B6'], b:['breadboard','B7']
    });
    return {...reference, links};
  }

  // The example only uses terminal strips. Never infer rail continuity.
  function strip(hole) {
    const match = /^([A-J])([1-9]|[12][0-9]|30)$/.exec(hole);
    if (!match) throw Error('Unknown terminal hole ' + hole);
    return [...(match[1] <= 'E' ? 'ABCDE' : 'FGHIJ')].map(col => col + match[2]);
  }

  function analyze(circuit) {
    const edges = new Map(), used = new Set();
    function join(a, b) {
      for (const [x, y] of [[a,b], [b,a]]) {
        if (!edges.has(x)) edges.set(x, new Set());
        edges.get(x).add(y);
      }
    }
    for (const {a,b,through} of circuit.links) {
      for (const end of [a,b]) {
        if (end[0] !== 'breadboard') continue;
        if (used.has(end[1])) throw Error('Occupied hole ' + end[1]);
        used.add(end[1]);
        for (const hole of strip(end[1])) join(key(end), key(['breadboard',hole]));
      }
      if (through) {
        join(key(a), key(through));
        join(key(through), key(b));
      } else join(key(a), key(b));
    }
    const nets = [], index = new Map();
    for (const start of [...edges.keys()].sort()) {
      if (index.has(start)) continue;
      const contacts = new Set([start]);
      for (const x of contacts) {
        index.set(x, nets.length);
        for (const y of edges.get(x)) contacts.add(y);
      }
      nets.push([...contacts].sort());
    }

    // Intent is an independent check. It cannot create a path.
    const {controller,targets} = circuit.buses[0];
    const net = (board, role) => index.get(key([board.instance,board[role]]));
    const data = net(controller,'sda'), clock = net(controller,'scl');
    const bridged = data !== undefined && data === clock;
    const checks = ['sda','scl'].map(role => {
      const source = net(controller,role);
      const missing = targets.filter(t => source === undefined || net(t,role) !== source);
      return {role, missing:missing.map(t => t.instance), source};
    });
    return {nets, index, bridged, checks};
  }

  return {scenario, analyze, key, strip};
})();
if (typeof module !== 'undefined') module.exports = DuoTrace;
