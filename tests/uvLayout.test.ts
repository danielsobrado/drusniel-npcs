import { expect, it } from 'vitest';
import { buildNpcMesh, normalizeNpcRecipe, resolveNpc } from '../src/library';
import { closureShift } from '../src/library/body/faceField';

it('retains the rest position and blink deformation on both sides of each seam', () => {
  const dna = resolveNpc(normalizeNpcRecipe({npcId:'uv-audit-1',race:'orc',revision:3}));
  const mesh = buildNpcMesh(dna);
  const blink = closureShift(dna,mesh);
  const shifts = new Map(Array.from(blink.vertices,(id,i)=>[id,blink.position.slice(3*i,3*i+3)] as const));
  let duplicates = 0;
  const seen = new Map<string,number>();
  for (const {start,portrait} of mesh.charts) if (portrait) {
    portrait.points.forEach((point,i)=>{
      const key = portrait.piece+'/'+point, id = start+i, previous = seen.get(key);
      if (previous !== undefined) {
        duplicates++;
        expect(mesh.position.slice(id*3,id*3+3)).toEqual(mesh.position.slice(previous*3,previous*3+3));
        expect(shifts.get(id)).toEqual(shifts.get(previous));
      }
      seen.set(key,id);
    });
  }
  expect(duplicates).toBeGreaterThan(0);
});

it('rejects a moving boundary crossing while allowing adjacent edges to meet', async () => {
  const { pinCrossings } = await import('../src/library/body/uvBoundary');
  const edges = [{a:0,b:2},{a:2,b:4},{a:4,b:6},{a:6,b:0}];
  const held = new Set<number>();
  expect(pinCrossings(edges,[0,0,1,0,1,1,0,1],held)).toBe(false);
  expect(pinCrossings(edges,[0,0,1,1,1,0,0,1],held)).toBe(true);
  expect(held.size).toBe(4);
});

it('develops two folded triangles without losing winding or surface distances', async () => {
  const { developFolds } = await import('../src/library/body/uvSlivers');
  const points = [0,0,0, 1,0,0, 0,1,0, 1,0,1];
  const face = {position:points, source:[0,1,2,3], index:[0,1,2,1,0,3], uv:[], width:1, height:1, bad:[0,3]};
  const islands = [...developFolds(face)];
  expect(islands).toHaveLength(1);
  const {uv,index,source} = islands[0]!;
  expect(index.map(i=>source[i])).toEqual(face.index);
  for (let t=0;t<index.length;t+=3) {
    const a=2*index[t]!, b=2*index[t+1]!, c=2*index[t+2]!;
    expect((uv[b]!-uv[a]!)*(uv[c+1]!-uv[a+1]!)-(uv[b+1]!-uv[a+1]!)*(uv[c]!-uv[a]!)).toBeCloseTo(1);
  }
});
