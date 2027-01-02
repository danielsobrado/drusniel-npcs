import { faceDirection, float, mix, step } from 'three/tsl';

type Any = any;

/**
 * Default interior-light multiplier for back-facing cloth (the inside of a hem, sleeve, hood or cloak).
 * Adapted from Ara 3D Gen (`src/three/cloth-inside.ts`, MIT).
 */
export const CLOTH_INSIDE_SHADE = 0.42;

/**
 * Returns `1` on front faces and `shade` on back faces in TSL fragment shading.
 * Useful for darkening double-sided cloth interiors so hems and hoods sit in natural self-shadow.
 */
export function clothInsideFactor(shade = CLOTH_INSIDE_SHADE): Any {
  return mix(float(shade), float(1), step(0, faceDirection));
}

export interface ClothInsideResult {
  readonly color: Any;
  readonly sheen: Any;
  readonly roughness: Any;
}

/**
 * Darkens back-facing cloth albedo and microfiber sheen while pushing interior roughness toward matte.
 * Front faces are completely unaffected (`faceDirection >= 0`).
 */
export function applyClothInside(
  clothMask: Any,
  color: Any,
  sheen: Any,
  roughness: Any,
  shade = CLOTH_INSIDE_SHADE
): ClothInsideResult {
  const backCloth = clothMask.mul(float(1).sub(step(0, faceDirection)));
  return {
    color: color.mul(mix(float(1), float(shade), backCloth)),
    sheen: sheen.mul(mix(float(1), float(shade * 0.6), backCloth)),
    roughness: mix(roughness, float(0.95), backCloth.mul(0.5))
  };
}
