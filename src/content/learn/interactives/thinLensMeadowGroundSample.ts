/**
 * Shared meadow-ground albedo sample. Terrain and grass blades both mix the
 * same three tiled taps so blade feet pick up the lawn color underfoot.
 */
export const THIN_LENS_MEADOW_GROUND_SAMPLE_GLSL = /* glsl */ `
vec3 thinLensMeadowGroundAlbedo(vec2 xz) {
  vec3 genA = sRGBTransferEOTF(vec4(texture2D(uGroundAlbedo, xz * 0.0026).rgb, 1.0)).rgb;
  vec3 genB = sRGBTransferEOTF(vec4(texture2D(uGroundAlbedo, xz * 0.011 + vec2(0.37, 0.19)).rgb, 1.0)).rgb;
  vec3 genC = sRGBTransferEOTF(vec4(texture2D(uGroundAlbedo, xz * 0.027 + vec2(0.11, 0.53)).rgb, 1.0)).rgb;
  return mix(mix(genA, genB, 0.46), genC, 0.24);
}
`;
