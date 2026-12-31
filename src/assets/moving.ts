import * as THREE from 'three';

/**
 * A picture for a canvas that is drawn anew many times a second. In sRGB the browser cannot copy it on the graphics card: it fetches the
 * canvas back and sends it up again, and the game waits some 40 ms each time. So it goes over as plain numbers, and whoever shows it turns
 * them into light: a material of three.js with DECODES among its defines, a shader of ours with sRGBTransferEOTF().
 */
export function movingPicture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.NoColorSpace; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
  return map;
}

/** three.js does the same for videos. */
export const DECODES = { DECODE_VIDEO_TEXTURE: '' };

/** A material that shows such a picture. */
export function movingMaterial(map: THREE.CanvasTexture, more: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ map, ...more });
  m.defines = { ...DECODES };
  return m;
}
