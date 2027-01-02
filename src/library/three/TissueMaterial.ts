import { abs, attribute, diffuseColor, floor, mix, normalView, normalize, positionViewDirection, pow, step, varying, vec3 } from 'three/tsl';
import { ZONE } from '../body/MeshDraft';
import { coolSkin, SkinMaterial } from './SkinMaterial';

/** The light colour supplied by Three already includes the light's shadow visibility. */
export class TissueMaterial extends SkinMaterial {
  public override setupLightingModel() {
    const model = super.setupLightingModel();
    const direct = model.direct.bind(model);
    let primary = false;
    this.userData.skinLightUnavailable = true;
    model.direct = (input, builder) => {
      direct(input, builder);
      const source = input.lightNode as unknown as { light?: { isDirectionalLight?: boolean }; shadowNode?: unknown };
      if (!primary && source.light?.isDirectionalLight) {
        primary = true;
        if (source.shadowNode) this.userData.skinLightUnavailable = false;
      }
      const mask = varying(attribute('npcTissue', 'vec4'));
      const traits = varying(attribute('traits', 'vec4'));
      const zone = floor(traits.x.add(0.5));
      const hairMask = step(abs(zone.sub(ZONE.hair)), 0.5);
      const lightDir = input.lightDirection as typeof normalView;
      const lightColor = input.lightColor as typeof normalView;
      const ndotl = normalView.dot(lightDir);
      // Warm hemoglobin scatter for normal skin; cool subdermal tint for blue-skinned races.
      const tint = mix(vec3(1, 0.42, 0.28), vec3(0.45, 0.44, 0.92), coolSkin());
      const scattered = tint.mul(diffuseColor.rgb).mul(lightColor);
      // Back-lit thin-tissue transmission through ears, nostrils, and lips.
      const back = ndotl.negate().max(0);
      const rim = normalView.dot(positionViewDirection).saturate().oneMinus();
      const transmit = scattered.mul(mask.x).mul(0.095).mul(back.mul(back)).mul(rim.mul(rim));
      (input.reflectedLight.directDiffuse as any).addAssign(transmit);

      // Marschner-inspired secondary transmitted hair lobe (TRT) tinted by hair pigment.
      const halfVec = normalize(lightDir.add(positionViewDirection));
      const shiftedN = normalize(normalView.add(vec3(0, -0.14, 0)));
      const ndoth = shiftedN.dot(halfVec).saturate();
      const hairLobe = pow(ndoth, 18).mul(ndotl.max(0).add(0.18).saturate());
      const hairTint = diffuseColor.rgb.mul(diffuseColor.rgb.mul(0.85).add(0.25));
      const hairScatter = hairTint.mul(lightColor).mul(hairMask).mul(hairLobe).mul(0.24);
      (input.reflectedLight.directSpecular as any).addAssign(hairScatter);
    };
    return model;
  }
}
