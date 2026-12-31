import * as THREE from 'three';

const looks = new Map<string, THREE.MeshDepthMaterial>();
/**
 * Three.js draws every shadow with one and the same material, and works out anew which program it needs whenever a body with bones, a row of
 * copies and a plain shape follow each other, many times a frame. So each of these sorts gets a material to itself here. Whatever is cut
 * out of a picture has one already.
 */
export function sortShadows(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.castShadow || o.customDepthMaterial) return;
    const bones = o instanceof THREE.SkinnedMesh, copies = o instanceof THREE.InstancedMesh;
    if (!bones && !copies) return;
    if (([o.material].flat() as THREE.MeshStandardMaterial[]).some((m) => m.alphaTest > 0 && (m.map || m.alphaMap) || m.displacementMap || m.alphaToCoverage)) return;
    const sort = `${bones} ${copies && !!o.instanceColor} ${!!o.geometry.morphAttributes.position}`;
    let m = looks.get(sort);
    if (!m) looks.set(sort, (m = new THREE.MeshDepthMaterial()));
    o.customDepthMaterial = m;
  });
}
