import type * as THREE from 'three/webgpu';
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import { abs, anisotropyB, anisotropyT, attribute, diffuseColor, diffuseContribution, dFdx, dFdy, floor, length, mix, normalView, normalViewGeometry, normalize, positionView, smoothstep, step, varying, vec3 } from 'three/tsl';
import skin from '../../config/skin.generated.json';
import { ZONE } from '../body/MeshDraft';
import { RELIEF, SPREAD } from './skinScatter';

type Any = any;

/** 1 under blue or violet skin, whose blood is not red. */
export const coolSkin = (): Any => smoothstep(1.2, 1.8, diffuseColor.b.div(diffuseColor.r.max(0.001)));

/** Light goes into skin and comes out beside where it went in: `scattered` of skinScatter.ts, for each colour. */
export class SkinMaterial extends MeshPhysicalNodeMaterial {
  /** Three takes both ways of a brushed shine from the map, and where that is drawn out they are not square: white streaks. */
  public override setupVariants(builder: THREE.NodeBuilder) {
    super.setupVariants(builder);
    const [n, t, b] = [normalView, anisotropyT, anisotropyB] as Any[];
    t.assign(normalize(t.sub(n.mul(t.dot(n)))));
    b.assign(normalize(b.sub(n.mul(b.dot(n))).sub(t.mul(b.dot(t)))));
  }

  public override setupLightingModel() {
    const model = super.setupLightingModel();
    const direct = model.direct.bind(model);
    model.direct = (input, builder) => {
      direct(input, builder);
      const zone = floor((varying(attribute('traits', 'vec4')) as Any).x.add(0.5));
      const mask = step(abs(zone.sub(ZONE.skin)), 0.5);
      const light = input.lightDirection as Any;
      const [plain, fine] = [(normalViewGeometry as Any).dot(light), (normalView as Any).dot(light)];
      const cool = coolSkin();
      const swap = (v: Any): Any => mix(v, v.zyx, cool);
      const cosine = mix(vec3(plain), vec3(fine), swap(vec3(...RELIEF)));
      // How round it is here: how far the normal turns over how far the skin goes.
      const turned = length(dFdx(normalViewGeometry)).add(length(dFdy(normalViewGeometry)));
      const gone = length(dFdx(positionView)).add(length(dFdy(positionView)));
      const round = turned.div(gone.max(1e-6)).min(1000 / skin.sharpest);
      const soft = swap(vec3(...SPREAD)).mul(round).mul(0.8);
      const lit = cosine.add(cosine.mul(cosine).add(soft.mul(soft)).sqrt()).mul(0.5);
      const change = lit.sub(fine.max(0)).mul(diffuseContribution as Any).mul(input.lightColor as Any).mul(mask).div(Math.PI);
      (input.reflectedLight.directDiffuse as Any).addAssign(change);
    };
    return model;
  }
}
