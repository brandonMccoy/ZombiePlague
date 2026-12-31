import * as THREE from 'three';

/** The torch fades by this power of distance, which also marks it out from the other lights below. */
export const TORCH_DECAY = 1.35;

const chunk = THREE.ShaderChunk;
// A real torch spreads from a lens, not from a point, so it does not burn out whatever comes within arm's reach.
chunk.lights_pars_begin = chunk.lights_pars_begin.replace('max( pow( lightDistance, decayExponent ), 0.01 )',
  `max( pow( lightDistance, decayExponent ), abs( decayExponent - ${TORCH_DECAY} ) < 0.01 ? 7.0 : 0.01 )`);

const LIT = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';

/**
 * Three.js writes out all that one light does once for every light, so what is under a dozen lights has a program a dozen times as long, and
 * drivers take that much longer to build it. Then it works out the shine of each light, however far off it is. Here the lights without a
 * shadow share one loop, and a light that does not reach a point is skipped there. The picture is the same.
 *
 * Direct3D's compiler writes a loop out again if it can tell how often it runs. So the end of these is worked out from a number that it cannot
 * know, the light that comes from everywhere, though it never makes a difference.
 */
const END = (many: string) => `min( ${many}, int( ambientLightColor.r ) + 99 )`;
export function shortenLights(source: string): string {
  let s = source;
  const swap = (from: string, to: string) => { if (!s.includes(from)) throw new Error(`three.js has other lights now: ${from}`); s = s.replace(from, () => to); };
  s = s.replaceAll(LIT, `if ( directLight.color != vec3( 0.0 ) ) { ${LIT} }`);
  // No point light in the game has a shadow.
  const points = s.slice(s.indexOf('#pragma unroll_loop_start'), s.indexOf('#if ( NUM_SPOT_LIGHTS > 0 )'));
  swap(points, `
	for ( int i = 0; i < ${END('NUM_POINT_LIGHTS')}; i ++ ) {
		pointLight = pointLights[ i ];
		getPointLightInfo( pointLight, geometryPosition, directLight );
		if ( directLight.visible ) { ${LIT} }
	}
#endif
`);
  // Those with a shadow come first.
  swap('for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ )', 'for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ )');
  const sun = s.indexOf('#if ( NUM_SUN_LIGHTS > 0 )'), end = s.lastIndexOf('#endif', sun);
  return `${s.slice(0, end)}
	for ( int i = NUM_SPOT_LIGHT_SHADOWS; i < ${END('NUM_SPOT_LIGHTS')}; i ++ ) {
		spotLight = spotLights[ i ];
		getSpotLightInfo( spotLight, geometryPosition, directLight );
		if ( directLight.visible ) { ${LIT} }
	}
${s.slice(end)}`;
}
chunk.lights_fragment_begin = shortenLights(chunk.lights_fragment_begin);
