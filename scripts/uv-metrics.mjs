const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const area = poly => poly.slice(2).reduce((s,c,i)=>s+cross(poly[0],poly[i+1],c),0)/2;

export function intersection(subject, clip) {
  const sign = Math.sign(area(clip));
  for (let i=0;i<3 && subject.length;i++) {
    const distance = p => sign*cross(clip[i],clip[(i+1)%3],p);
    const out = [];
    let a = subject.at(-1), da = distance(a);
    for (const b of subject) {
      const db = distance(b);
      if ((da<0)!==(db<0)) out.push(a.map((x,j)=>x+(b[j]-x)*da/(da-db)));
      if (db>=0) out.push(b);
      a=b;
      da=db;
    }
    subject=out;
  }
  return Math.abs(area(subject));
}

export function chartMetrics(mesh,chart,faces) {
  const {width,height,role,start}=chart;
  const bins=new Map(), failures=[], stretch=[], hotspots=[];
  const extent=Math.max(width,height);
  let surface=0, mapped=0, flips=0, orientation=0, minDensity=Infinity;
  for (const face of faces) {
    const ids=mesh.index.subarray(3*face,3*face+3);
    const p=Array.from(ids,i=>[mesh.uv[i*2]/extent,mesh.uv[i*2+1]/extent]);
    if (p.flat().some(v=>!Number.isFinite(v)||v < -1e-5 || v>1.00001)) { failures.push([face,"bounds"]); continue; }
    const signed=area(p);
    if (!Number.isFinite(signed)||Math.abs(signed)<1e-14) { failures.push([face,'collapsed']); continue; }
    orientation ||= Math.sign(signed);
    if (orientation*signed<0) flips++;
    const edge=j=>[0,1,2].map(k=>mesh.position[3*ids[j]+k]-mesh.position[3*ids[0]+k]);
    const e=edge(1), f=edge(2), base=Math.hypot(...e);
    const projection=e.reduce((sum,x,k)=>sum+x*f[k],0)/base;
    const rise=Math.hypot(...f.map((x,k)=>x-e[k]*projection/base));
    if (!(base*rise>0)) { failures.push([face,'degenerate']); continue; }
    const det=2*Math.abs(signed)*extent**2/(base*rise);
    let trace=0;
    for (const k of [0,1]) {
      const x=(p[1][k]-p[0][k])*extent/base;
      const y=((p[2][k]-p[0][k])*extent-x*projection)/rise;
      trace+=x*x+y*y;
    }
    stretch.push((trace+Math.sqrt(Math.max(0,trace*trace-4*det*det)))/(2*det));
    if (stretch.at(-1)>8) hotspots.push([face,stretch.at(-1)]);
    minDensity=Math.min(minDensity,Math.sqrt(det));
    surface+=base*rise/2;
    mapped+=Math.abs(signed)*extent**2;
    const n=Math.ceil(Math.sqrt(faces.length));
    const range=k=>p.map(a=>Math.floor(a[k]*n));
    const x=range(0), y=range(1), seen=new Set();
    for(let i=Math.min(...x);i<=Math.max(...x);i++) for(let j=Math.min(...y);j<=Math.max(...y);j++){
      const key=i+','+j;
      if (!bins.has(key)) bins.set(key,[]);
      for (const [other,q] of bins.get(key)) if(!seen.has(other)){
        seen.add(other);
        if(intersection(p,q)>1e-12) failures.push([face,other]);
      }
      bins.get(key).push([face,p]);
    }
  }
  stretch.sort((a,b)=>a-b);
  return {role,start,vertices:chart.count,triangles:faces.length,surface,mapped,minDensity,
    hotspots,stretch:[0.5,0.95,1].map(q=>stretch[Math.ceil(stretch.length*q)-1]),flips,failures};
}
