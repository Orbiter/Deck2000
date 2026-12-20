'use strict';

const DeckNavigation = (() => {
  // Outward normal, label right and label down in Deck2000 world axes.
  const sides = [
    ['Front',[0,-1,0],[1,0,0],[0,0,-1]],
    ['Right',[1,0,0],[0,1,0],[0,0,-1]],
    ['Back',[0,1,0],[-1,0,0],[0,0,-1]],
    ['Left',[-1,0,0],[0,-1,0],[0,0,-1]],
    ['Top',[0,0,1],[1,0,0],[0,-1,0]],
    ['Bottom',[0,0,-1],[1,0,0],[0,1,0]]
  ];
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const directionName = direction => sides.filter(([,normal]) => dot(direction,normal)>0)
    .map(([name]) => name).join(' / ');

  // Local scale and direction of each axis at the object's center. The
  // homogeneous divisor is constant in parallel projection and varies with
  // depth in perspective.
  function basis(projection,w,h,point=new THREE.Vector3()) {
    const m = projection.elements;
    const divisor = m[3]*point.x + m[7]*point.y + m[11]*point.z + m[15];
    const projected = point.clone().applyMatrix4(projection);
    return [0,4,8].map(i => [
      (m[i]-projected.x*m[i+3])*w/(2*divisor),
      (projected.y*m[i+3]-m[i+1])*h/(2*divisor),
      m[i+3]/divisor
    ]);
  }

  function attach(view,change,focus) {
    const {panel,canvas,session} = view;
    const tools = document.querySelector('#camera-tools').content.firstElementChild.cloneNode(true);
    const cube = tools.querySelector('.view-cube');
    const dial = cube.querySelector('svg');
    const home = panel.querySelector('.reset');
    const oldIcon = home.innerHTML, oldTitle = home.title;
    const button = name => tools.querySelector('[data-camera="'+name+'"]');
    home.innerHTML = button('home').innerHTML;
    home.title = 'Home view';
    home.setAttribute('aria-label',home.title);
    button('home').replaceWith(home);
    panel.append(tools);
    const projection = button('projection');
    const refocus = () => canvas.focus({preventScroll:true});
    function setProjection(perspective) {
      session.perspective = perspective;
      const title = perspective ? 'Switch to orthographic view' : 'Switch to perspective view';
      projection.title = title;
      projection.setAttribute('aria-label',title);
      projection.setAttribute('aria-pressed',String(perspective));
      if (session.ready) change(view);
    }
    setProjection(false);
    projection.onclick = () => setProjection(!session.perspective);
    button('fit').onclick = () => { if (session.ready && view.projection) focus(); };
    button('in').onclick = () => change(view,0,0,1.25);
    button('out').onclick = () => change(view,0,0,1/1.25);
    tools.onclick = refocus;

    function orient([x,y,z]) {
      if (!session.ready) return;
      view.state.angle = x || y ? Math.atan2(y,x) : -Math.PI/2;
      view.state.elevation = Math.atan2(z,Math.hypot(x,y));
      change(view);
    }

    // Subdivide each visible face into nine targets. Adjacent faces share
    // edge and corner targets, giving 26 distinct camera directions.
    const ns = dial.namespaceURI;
    function node(tag,parent,attrs) {
      const el = document.createElementNS(ns,tag);
      for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
      parent.append(el);
      return el;
    }
    const faces = sides.map(([name,normal,u,v]) => {
      const face = node('g',dial,{'data-face':name});
      node('rect',face,{x:-30,y:-30,width:60,height:60,rx:2,class:'surface'});
      const stops = [-30,-19,19,30];
      for (let i=0;i<3;i++) for (let j=0;j<3;j++) {
        const direction = normal.map((n,k) => n+(i-1)*u[k]+(j-1)*v[k]);
        const target = node('rect',face,{
          x:stops[i],y:stops[j],width:stops[i+1]-stops[i],height:stops[j+1]-stops[j],
          'data-direction':direction.join(',')
        });
        node('title',target,{}).textContent = directionName(direction);
      }
      node('text',face,{x:0,y:3,'text-anchor':'middle'}).textContent = name.toUpperCase();
      return {face,normal,u,v};
    });
    let last, drag;
    function render(m) {
      const {angle,elevation} = view.state;
      if (last && last.angle===angle && last.elevation===elevation) return;
      last = {angle,elevation};
      const right = [m[0],m[4],m[8]], down = [-m[1],-m[5],-m[9]], eye = [m[2],m[6],m[10]];
      for (const {face,normal,u,v} of faces) {
        const facing = dot(eye,normal);
        face.style.display = facing > .0001 ? '' : 'none';
        if (facing <= .0001) continue;
        face.setAttribute('transform','matrix('+[dot(u,right),dot(u,down),dot(v,right),dot(v,down),
          60+30*dot(normal,right),60+30*dot(normal,down)].join(' ')+')');
      }
      const aligned = eye.some(c => Math.abs(c) > .999999);
      for (const [i,arrow] of [...cube.querySelectorAll('button')].entries()) {
        arrow.hidden = !aligned;
        if (!aligned) continue;
        const direction = [right,down][i%2].map(n=>Math.round(n*(i<2?1:-1)));
        arrow.title = directionName(direction) + ' view';
        arrow.setAttribute('aria-label',arrow.title);
        arrow.onclick = () => orient(direction);
      }
    }
    function highlight(direction) {
      for (const tile of dial.querySelectorAll('[data-direction]')) {
        tile.classList.toggle('aim',tile.dataset.direction === direction);
      }
    }
    dial.onpointerover = e => { if (!drag) highlight(e.target.dataset.direction); };
    dial.onpointerleave = () => highlight();
    dial.onpointerdown = e => {
      if (!session.ready || drag || e.button !== 0) return;
      e.preventDefault();
      refocus();
      dial.setPointerCapture(e.pointerId);
      drag = {id:e.pointerId,x:e.clientX,y:e.clientY,direction:e.target.dataset.direction};
    };
    dial.onpointermove = e => {
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
      if (drag.direction && Math.hypot(dx,dy)<3) return;
      drag.direction = null;
      drag.x = e.clientX;
      drag.y = e.clientY;
      highlight();
      change(view,dx*.012,dy*.012);
    };
    dial.onpointerup = e => {
      if (drag?.id !== e.pointerId) return;
      if (drag.direction) orient(drag.direction.split(',').map(Number));
      drag = null;
      highlight();
    };
    dial.onlostpointercapture = () => { drag = null; };
    return {
      render,
      remove() {
        panel.querySelector('.expand').before(home);
        home.innerHTML = oldIcon;
        home.title = oldTitle;
        home.setAttribute('aria-label',oldTitle);
        tools.remove();
      }
    };
  }
  return {attach,basis};
})();
