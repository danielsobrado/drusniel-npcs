import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import { attribute, diffuseColor, normalView, positionViewDirection, varying, vec3 } from 'three/tsl';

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
      if (primary || !source.light?.isDirectionalLight) return;
      primary = true;
      if (!source.shadowNode) return;
      this.userData.skinLightUnavailable = false;
      const mask = varying(attribute('npcTissue', 'vec4'));
      const back = normalView
        .dot(input.lightDirection as typeof normalView)
        .negate()
        .max(0);
      const rim = normalView.dot(positionViewDirection).saturate().oneMinus();
      const light = vec3(1, 0.53, 0.36)
        .mul(diffuseColor.rgb)
        .mul(input.lightColor as typeof normalView);
      const extra = light.mul(mask.x).mul(0.085).mul(back.mul(back)).mul(rim.mul(rim));
      (input.reflectedLight.directDiffuse as any).addAssign(extra);
    };
    return model;
  }
}
