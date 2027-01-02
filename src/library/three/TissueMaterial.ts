import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import { abs, attribute, diffuseColor, floor, mix, normalView, normalize, positionViewDirection, pow, smoothstep, step, varying, vec3 } from 'three/tsl';
import { ZONE } from '../body/MeshDraft';

/** The light colour supplied by Three already includes the light's shadow visibility. */
export class TissueMaterial extends MeshPhysicalNodeMaterial {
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
      const skinMask = step(0.01, mask.x);
      const lightDir = input.lightDirection as typeof normalView;
      const lightColor = input.lightColor as typeof normalView;
      const ndotl = normalView.dot(lightDir);
      // Warm hemoglobin scatter for normal skin; cool subdermal tint for blue-skinned races.
      const cool = smoothstep(1.2, 1.8, diffuseColor.b.div(diffuseColor.r.max(0.001)));
      const tint = mix(vec3(1, 0.42, 0.28), vec3(0.45, 0.44, 0.92), cool);
      const scattered = tint.mul(diffuseColor.rgb).mul(lightColor);
      // Pre-integrated wrap-diffuse approximation peaking across the shadow terminator.
      const wrap = smoothstep(-0.32, 0.32, ndotl).mul(ndotl.saturate().oneMinus());
      const terminator = scattered.mul(skinMask).mul(0.13).mul(wrap);
      // Back-lit thin-tissue transmission through ears, nostrils, and lips.
      const back = ndotl.negate().max(0);
      const rim = normalView.dot(positionViewDirection).saturate().oneMinus();
      const transmit = scattered.mul(mask.x).mul(0.095).mul(back.mul(back)).mul(rim.mul(rim));
      (input.reflectedLight.directDiffuse as any).addAssign(terminator.add(transmit));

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
