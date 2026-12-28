'use strict';

function moveHandles(panel) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.classList.add('move-handles');
  svg.style.visibility = 'hidden';
  svg.setAttribute('aria-hidden','true');
  const overlay = svg.cloneNode();
  overlay.setAttribute('class','mount-overlay');
  const rotations = svg.cloneNode();
  rotations.setAttribute('class','turn-handles');
  const dial = svg.cloneNode();
  dial.setAttribute('class','angle-guide');
  // The outside edge of the scale is also the snap boundary.
  const ticks = Array.from({length:16},(_,i) =>
    `<path transform="rotate(${i*22.5})" d="M${i%2 ? 110 : 103} 0H120"/>`).join('');
  dial.innerHTML = `<g><g class="scale">
    <circle r="114" class="band"/><circle r="120"/>
    ${ticks}<circle class="sweep" r="114" pathLength="360"/>
    <path class="needle" d="M52 0H120M114 -5L120 0 114 5"/>
    </g><rect x="-46" y="-22" width="92" height="44" rx="7"/>
    <text y="-3"/><text y="13" class="step"/></g>`;
  const scale = dial.querySelector('.scale');
  const needle = dial.querySelector('.needle');
  const sweep = dial.querySelector('.sweep');
  const [reading,increment] = dial.querySelectorAll('text');
  let reach;
  const turnOffset = 28, rimOffset = 22;
  const tip = document.createElement('div');
  tip.className = 'mount-tip';
  tip.hidden = true;
  panel.append(overlay,dial,svg,rotations,tip);
  let markers = [];
  const handles = ['X','Y','Z'].map((name, axis) => {
    const handle = document.createElementNS(svg.namespaceURI,'g');
    handle.innerHTML = '<line/><circle r="13"/><text y="4">' + name + '</text><title>Drag along ' + name + ' · Shift for 0.1 mm</title>';
    handle.dataset.axis = axis;
    svg.append(handle);
    const turn = document.createElementNS(svg.namespaceURI,'g');
    turn.dataset.turn = axis;
    turn.innerHTML = '<circle r="10"/><path d="M-5 2a5 5 0 1 1 5 3M-5 -3v5h5"/><title>Rotate around ' + name + ' · Inside 22.5° · Outside 1° · Shift 45°</title>';
    rotations.append(turn);
    let direction;
    turn.onpointerenter = () => {
      if (dial.classList.contains('active')) return;
      scale.setAttribute('transform',`rotate(${direction*180/Math.PI})`);
      dial.style.visibility = 'visible';
      dial.style.color = getComputedStyle(turn).color;
    };
    turn.onpointerleave = () => {
      if (!dial.classList.contains('active')) dial.style.visibility = 'hidden';
    };
    const line = handle.querySelector('line');
    return (cx,cy,axes) => {
      let [dx,dy] = axes[axis];
      // In an axial view, hide translation into the screen but keep
      // rotation accessible opposite the other two handles.
      const pixelsPerMm = Math.hypot(...axes.map(([x]) => x));
      const endOn = Math.hypot(dx,dy) < pixelsPerMm*.08;
      handle.style.display = endOn ? 'none' : '';
      if (endOn) {
        const [a,b] = axes[(axis+1)%3], [c,d] = axes[(axis+2)%3];
        dx = -a-c;
        dy = -b-d;
      }
      direction = Math.atan2(dy,dx);
      const ux = Math.cos(direction), uy = Math.sin(direction);
      const x = ux*reach, y = uy*reach;
      line.setAttribute('x1',-x);
      line.setAttribute('y1',-y);
      turn.setAttribute('transform',`translate(${cx+x+ux*turnOffset} ${cy+y+uy*turnOffset})`);
      handle.setAttribute('transform',`translate(${cx+x} ${cy+y})`);
    };
  });
  return {
    get radius() { return reach+turnOffset+rimOffset; },
    turn(axis,angle,sign,snap) {
      if (axis != null && !dial.classList.contains('active')) {
        dial.style.color = getComputedStyle(rotations.children[axis]).color;
        scale.setAttribute('transform',`rotate(${angle*180/Math.PI})`);
      }
      dial.classList.toggle('active',axis != null);
      dial.style.visibility = axis == null ? 'hidden' : 'visible';
      if (axis == null) return;
      const {delta,step} = snap;
      const screenDelta = sign*delta;
      needle.setAttribute('transform',`rotate(${screenDelta})`);
      sweep.setAttribute('transform',`rotate(${Math.min(0,screenDelta)})`);
      sweep.setAttribute('stroke-dasharray',Math.abs(delta)%360+' 360');
      reading.textContent = 'XYZ'[axis]+' '+(delta > 0 ? '+' : '')+delta+'°';
      increment.textContent = step+'° step';
    },
    guide(points,source,target,caption,select) {
      tip.hidden = !caption;
      tip.textContent = caption || '';
      overlay.replaceChildren();
      markers = [];
      function mark(point,css,r) {
        const node = document.createElementNS(svg.namespaceURI,'circle');
        node.setAttribute('class',css);
        node.setAttribute('r',r);
        overlay.append(node);
        markers.push({node,point});
        return node;
      }
      points.forEach((point,index) => {
        const node = mark(point.position,'station',3);
        const title = document.createElementNS(svg.namespaceURI,'title');
        title.textContent = point.label;
        node.append(title);
        node.onclick = () => select(index);
      });
      if (target && source) {
        const node = document.createElementNS(svg.namespaceURI,'line');
        overlay.append(node);
        markers.push({node,point:source,end:target});
      }
      if (target) mark(target,'target',10);
      if (source) mark(source,'origin',6);
    },
    render(position,offset,projection,moving) {
      svg.style.visibility = position && moving ? 'visible' : 'hidden';
      rotations.style.visibility = position && moving ? 'visible' : 'hidden';
      overlay.style.visibility = position ? 'visible' : 'hidden';
      tip.hidden = !position || !tip.textContent;
      if (!position || (!moving && !markers.length)) return;
      const w = panel.clientWidth, h = panel.clientHeight;
      const center = position.clone().add(offset);
      const axes = DeckNavigation.basis(projection,w,h,center);
      const origin = center.applyMatrix4(projection);
      const cx = (1+origin.x)*w/2, cy = (1-origin.y)*h/2;
      reach = Math.min(80,Math.min(w,h)*.18);
      dial.firstElementChild.setAttribute('transform',`translate(${cx} ${cy}) scale(${this.radius/120})`);
      for (const draw of handles) draw(cx,cy,axes);
      function plot(node,point,x,y) {
        const p = point.clone().add(offset).applyMatrix4(projection);
        node.setAttribute(x,(p.x+1)*w/2);
        node.setAttribute(y,(1-p.y)*h/2);
      }
      for (const {node,point,end} of markers) {
        if (end) {
          plot(node,point,'x1','y1');
          plot(node,end,'x2','y2');
        } else plot(node,point,'cx','cy');
      }
    },
    remove() { svg.remove(); rotations.remove(); dial.remove(); overlay.remove(); tip.remove(); }
  };
}
