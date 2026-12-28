interface Segment { a: number; b: number }

/** Only boundary edges can cross while every triangle retains its orientation. */
export function boundaryOf(rings: readonly (readonly Segment[])[], start: number) {
  const edges: Segment[] = [];
  for (const [k, ring] of rings.entries()) {
    for (const {a} of ring) {
      if (!ring.some(edge => edge.b === a)) edges.push({a:2*(start+k), b:a});
    }
  }
  return edges;
}

/** Pin both segments before retrying a step that would close an opening. */
export function pinCrossings(edges: Segment[], uv: number[], pinned: Set<number>): boolean {
  const side = (a:number,b:number,c:number) =>
    (uv[b]!-uv[a]!)*(uv[c+1]!-uv[a+1]!)-(uv[b+1]!-uv[a+1]!)*(uv[c]!-uv[a]!);
  const left = ({a,b}:Segment) => Math.min(uv[a]!,uv[b]!);
  edges.sort((a,b) => left(a)-left(b));
  let crossed = false;
  for (let i=0; i<edges.length; i++) {
    const {a,b} = edges[i]!;
    const right = Math.max(uv[a]!,uv[b]!);
    for (let j=i+1; j<edges.length && left(edges[j]!)<=right; j++) {
      const {a:c,b:d} = edges[j]!;
      if (a===c || a===d || b===c || b===d) continue;
      if (Math.min(uv[a+1]!,uv[b+1]!)>Math.max(uv[c+1]!,uv[d+1]!) ||
          Math.min(uv[c+1]!,uv[d+1]!)>Math.max(uv[a+1]!,uv[b+1]!)) continue;
      if (side(a,b,c)*side(a,b,d)>0 || side(c,d,a)*side(c,d,b)>0) continue;
      for (const id of [a,b,c,d]) pinned.add(id);
      crossed = true;
    }
  }
  return crossed;
}
