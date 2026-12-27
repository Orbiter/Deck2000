'use strict';

// Spatial primitives shared by the worker solvers. Vectors are in SI units
// except for explicitly named assembly points. A basis contains its columns.
function DeckRigid() {
  const zero=[0,0,0],unit=[[1,0,0],[0,1,0],[0,0,1]];
  const add=(a,b,k=1)=>[a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]];
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const scale=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const map=(rows,v)=>[dot(rows[0],v),dot(rows[1],v),dot(rows[2],v)];
  const rotate=(basis,v)=>[0,1,2].map(j=>basis[0][j]*v[0]+basis[1][j]*v[1]+basis[2][j]*v[2]);
  const arm=(pointMm,originMm)=>scale(sub(pointMm,originMm),.001);
  const point=(p,xyzMm)=>add(p.offset,rotate(p.basis,xyzMm));
  const velocity=(p,xyzMm)=>add(p.velocity,cross(p.rate,arm(xyzMm,p.origin)));
  function acceleration(a,omega,alpha,r) {
    return add(add(a,cross(alpha,r)),cross(omega,cross(omega,r)));
  }
  function turn(v,axis,c,s) {
    const j=(axis+1)%3,k=(axis+2)%3,out=v.slice();
    out[j]=c*v[j]-s*v[k];
    out[k]=c*v[k]+s*v[j];
    return out;
  }
  function matrix([xx,yy,zz,xy,xz,yz]) {
    return [[xx,xy,xz],[xy,yy,yz],[xz,yz,zz]];
  }
  function tensor(axes,local) {
    const I=matrix(local);
    return w=>rotate(axes,map(I,map(axes,w)));
  }
  const torque=(I,w,alpha)=>add(I(alpha),cross(w,I(w)));
  function rows([x,y,z,w]) {
    return [[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
      [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
      [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]];
  }
  // With body rates q' = q ω/2. With world rates q' = ω q/2.
  function integrate(q,[u,v,r],dt,world=false) {
    const [x,y,z,w]=q,k=world?-1:1;
    q[0]+=.5*dt*(w*u+k*y*r-k*z*v);
    q[1]+=.5*dt*(w*v+k*z*u-k*x*r);
    q[2]+=.5*dt*(w*r+k*x*v-k*y*u);
    q[3]-=.5*dt*(x*u+y*v+z*r);
    const length=Math.hypot(...q);
    if (!(length>0 && Number.isFinite(length))) throw Error('Invalid rigid body rotation.');
    for (let i=0;i<4;i++) q[i]/=length;
  }
  return {zero,unit,add,sub,scale,cross,dot,map,rotate,arm,point,velocity,acceleration,turn,matrix,tensor,torque,rows,integrate};
}

// A common symmetric system for joint and base accelerations or velocity
// increments. Only the lower triangle is read. A stop eliminates one DOF
// with its prescribed value and transfers the reaction to all others.
function DeckMassSystem(n) {
  const matrix=new Float64Array(n*n),rhs=new Float64Array(n);
  const rows=Array.from({length:n},(_,i)=>matrix.subarray(i*n,(i+1)*n));
  const saved=new Float64Array(n*n),forces=new Float64Array(n),fixed=new Uint8Array(n);
  function solve(bound) {
    if (bound) {saved.set(matrix);forces.set(rhs);fixed.fill(0);}
    let limited=false;
    for (;;) {
      // LDLᵀ factorization and triangular solves, in place.
      for (let i=0;i<n;i++) {
        for (let j=0;j<=i;j++) {
          let v=matrix[n*i+j];
          for (let k=0;k<j;k++) v-=matrix[n*i+k]*matrix[n*j+k]*matrix[(n+1)*k];
          if (j===i) {
            if (!(v>0 && Number.isFinite(v))) throw Error('Singular rigid body inertia. Check masses and joint constraints.');
            matrix[(n+1)*i]=v;
          } else {
            matrix[n*i+j]=v/matrix[(n+1)*j];
            rhs[i]-=matrix[n*i+j]*rhs[j];
          }
        }
      }
      for (let i=n-1;i>=0;i--) {
        rhs[i]/=matrix[(n+1)*i];
        for (let j=i+1;j<n;j++) rhs[i]-=matrix[n*j+i]*rhs[j];
        if (!Number.isFinite(rhs[i])) throw Error('Invalid rigid body acceleration.');
      }
      if (!bound) return false;
      let changed=false;
      for (let k=0;k<n;k++) {
        if (fixed[k]) continue;
        const value=bound(k,rhs[k]);
        if (value==null) continue;
        for (let j=0;j<n;j++) {
          const index=n*Math.max(j,k)+Math.min(j,k);
          forces[j]-=saved[index]*value;
          saved[index]=0;
        }
        forces[k]=value;
        saved[(n+1)*k]=1;
        fixed[k]=1;
        changed=limited=true;
      }
      if (!changed) return limited;
      matrix.set(saved);rhs.set(forces);
    }
  }

  // Solve the factored system for one more impulse without changing the
  // integrated velocities. A locked coordinate has no impulse response.
  function response(input) {
    const out=Float64Array.from(input);
    for (let i=0;i<n;i++) {
      if (fixed[i]) out[i]=0;
      for (let k=0;k<i;k++) out[i]-=matrix[n*i+k]*out[k];
    }
    for (let i=n-1;i>=0;i--) {
      out[i]/=matrix[(n+1)*i];
      for (let k=i+1;k<n;k++) out[i]-=matrix[n*k+i]*out[k];
    }
    return out;
  }
  // Recheck shaft limits after a contact impulse. Use the same inverse
  // mass to transmit the reaction to all coupled coordinates.
  function constrain(bound) {
    for (let i=0;i<n;i++) {
      if (fixed[i]) continue;
      const limit=bound(i,rhs[i]);
      if (limit==null || Math.abs(limit-rhs[i])<1e-12) continue;
      const unit=new Float64Array(n);
      unit[i]=1;
      const direction=response(unit),impulse=(limit-rhs[i])/direction[i];
      for (let k=0;k<n;k++) rhs[k]+=impulse*direction[k];
    }
  }
  return {matrix,rows,rhs,fixed,solve,response,constrain};
}
