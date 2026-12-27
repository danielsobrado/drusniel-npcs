import * as THREE from 'three/webgpu';

/**
 * Does something on a target of its own, on nothing and without tone mapping, and puts the renderer back whatever
 * happens. `work` must do its drawing before it first waits: between two frames the renderer belongs to the stage.
 */
export function onTarget<Result>(renderer: THREE.WebGPURenderer, target: THREE.RenderTarget, work: () => Result): Result {
  const before = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color() as never).clone(), alpha: renderer.getClearAlpha(), tone: renderer.toneMapping };
  try {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(target);
    return work();
  } finally {
    renderer.setRenderTarget(before.target);
    renderer.setClearColor(before.color, before.alpha);
    renderer.toneMapping = before.tone;
  }
}

/**
 * Gets the shaders of a scene ready for a target, while the stage goes on drawing. Three goes back to the target it began
 * with after every step, and frames of the stage run between steps: so the target must not be set, or they end up in it.
 * As the output target it is only read at the beginning. Colours stay linear and unmapped, as they are on any target.
 */
export function compileFor(renderer: THREE.WebGPURenderer, target: THREE.RenderTarget, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
  const before = { target: renderer.getRenderTarget(), output: renderer.getOutputRenderTarget(), tone: renderer.toneMapping, space: renderer.outputColorSpace };
  try {
    renderer.setRenderTarget(null);
    renderer.setOutputRenderTarget(target);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.ColorManagement.workingColorSpace;
    return renderer.compileAsync(scene, camera);
  } finally {
    renderer.setRenderTarget(before.target);
    renderer.setOutputRenderTarget(before.output);
    renderer.toneMapping = before.tone;
    renderer.outputColorSpace = before.space;
  }
}
