import * as THREE from 'three';

const POINT_LIGHT_LOOP_TARGET = `\t\tpointLight = pointLights[ i ];
\t\tgetPointLightInfo( pointLight, geometryPosition, directLight );
\t\t#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS ) && ( defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_BASIC ) )
\t\tpointLightShadow = pointLightShadows[ i ];
\t\tdirectLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;
\t\t#endif
\t\tRE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );`;

const POINT_LIGHT_LOOP_REPLACEMENT = `\t\tpointLight = pointLights[ i ];
\t\tif ( any( greaterThan( pointLight.color, vec3( 0.0 ) ) ) ) {
\t\t\tvec3 plVec = pointLight.position - geometryPosition;
\t\t\tif ( pointLight.distance <= 0.0 || dot( plVec, plVec ) < pointLight.distance * pointLight.distance ) {
\t\t\t\tgetPointLightInfo( pointLight, geometryPosition, directLight );
\t\t\t\tif ( directLight.visible ) {
\t\t\t\t\t#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS ) && ( defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_BASIC ) )
\t\t\t\t\tpointLightShadow = pointLightShadows[ i ];
\t\t\t\t\tdirectLight.color *= receiveShadow ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;
\t\t\t\t\t#endif
\t\t\t\t\tRE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
\t\t\t\t}
\t\t\t}
\t\t}`;

const SPOT_LIGHT_LOOP_TARGET = `\t\tspotLight = spotLights[ i ];
\t\tgetSpotLightInfo( spotLight, geometryPosition, directLight );
\t\t#if ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
\t\t#define SPOT_LIGHT_MAP_INDEX UNROLLED_LOOP_INDEX
\t\t#elif ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
\t\t#define SPOT_LIGHT_MAP_INDEX NUM_SPOT_LIGHT_MAPS
\t\t#else
\t\t#define SPOT_LIGHT_MAP_INDEX ( UNROLLED_LOOP_INDEX - NUM_SPOT_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
\t\t#endif
\t\t#if ( SPOT_LIGHT_MAP_INDEX < NUM_SPOT_LIGHT_MAPS )
\t\t\tspotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;
\t\t\tinSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );
\t\t\tspotColor = texture2D( spotLightMap[ SPOT_LIGHT_MAP_INDEX ], spotLightCoord.xy );
\t\t\tdirectLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;
\t\t#endif
\t\t#undef SPOT_LIGHT_MAP_INDEX
\t\t#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
\t\tspotLightShadow = spotLightShadows[ i ];
\t\tdirectLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
\t\t#endif
\t\tRE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );`;

const SPOT_LIGHT_LOOP_REPLACEMENT = `\t\tspotLight = spotLights[ i ];
\t\tif ( any( greaterThan( spotLight.color, vec3( 0.0 ) ) ) ) {
\t\t\tgetSpotLightInfo( spotLight, geometryPosition, directLight );
\t\t\tif ( directLight.visible ) {
\t\t\t\t#if ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
\t\t\t\t#define SPOT_LIGHT_MAP_INDEX UNROLLED_LOOP_INDEX
\t\t\t\t#elif ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
\t\t\t\t#define SPOT_LIGHT_MAP_INDEX NUM_SPOT_LIGHT_MAPS
\t\t\t\t#else
\t\t\t\t#define SPOT_LIGHT_MAP_INDEX ( UNROLLED_LOOP_INDEX - NUM_SPOT_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
\t\t\t\t#endif
\t\t\t\t#if ( SPOT_LIGHT_MAP_INDEX < NUM_SPOT_LIGHT_MAPS )
\t\t\t\t\tspotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;
\t\t\t\t\tinSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );
\t\t\t\t\tspotColor = texture2D( spotLightMap[ SPOT_LIGHT_MAP_INDEX ], spotLightCoord.xy );
\t\t\t\t\tdirectLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;
\t\t\t\t#endif
\t\t\t\t#undef SPOT_LIGHT_MAP_INDEX
\t\t\t\t#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
\t\t\t\tspotLightShadow = spotLightShadows[ i ];
\t\t\t\tdirectLight.color *= receiveShadow ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
\t\t\t\t#endif
\t\t\t\tRE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
\t\t\t}
\t\t}`;

export const FAST_LIGHTS_BEGIN_CHUNK = THREE.ShaderChunk.lights_fragment_begin
  .replace(POINT_LIGHT_LOOP_TARGET, POINT_LIGHT_LOOP_REPLACEMENT)
  .replace(SPOT_LIGHT_LOOP_TARGET, SPOT_LIGHT_LOOP_REPLACEMENT)
  .replace(
    'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ],',
    'directLight.color *= ( directLight.visible && receiveShadow && directionalLightShadow.shadowIntensity > 0.001 && dot( geometryNormal, directLight.direction ) > 0.0 ) ? getShadow( directionalShadowMap[ i ],'
  );

const FAST_VOGEL_PCF_TARGET = `float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;\n\t\t\t\tshadow = (\n\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 5, phi ) * radius, shadowCoord.z ) ) +\n\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 1, 5, phi ) * radius, shadowCoord.z ) ) +\n\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 2, 5, phi ) * radius, shadowCoord.z ) ) +\n\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 3, 5, phi ) * radius, shadowCoord.z ) ) +\n\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 4, 5, phi ) * radius, shadowCoord.z ) )\n\t\t\t\t) * 0.2;`;

const FAST_VOGEL_PCF_REPLACEMENT = `float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
\t\t\t\tfloat vc = cos( phi );
\t\t\t\tfloat vs = sin( phi );
\t\t\t\tmat2 vRot = mat2( vc, vs, -vs, vc );
\t\t\t\tshadow = (
\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + ( vRot * vec2( 0.3162278, 0.0 ) ) * radius, shadowCoord.z ) ) +
\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + ( vRot * vec2( -0.4038736, 0.3699813 ) ) * radius, shadowCoord.z ) ) +
\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + ( vRot * vec2( 0.0618193, -0.7043993 ) ) * radius, shadowCoord.z ) ) +
\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + ( vRot * vec2( 0.5090565, 0.6639740 ) ) * radius, shadowCoord.z ) ) +
\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + ( vRot * vec2( -0.9341812, -0.1652435 ) ) * radius, shadowCoord.z ) )
\t\t\t\t) * 0.2;`;

export const FAST_SHADOWMAP_PARS_CHUNK = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
  FAST_VOGEL_PCF_TARGET,
  FAST_VOGEL_PCF_REPLACEMENT
);

function buildOutdoorDiffuseFillSnippet(envFill: number): string {
  const f = envFill.toFixed(3);
  return `
#if defined( RE_IndirectDiffuse )
\tfloat envScale = uEnvScale * ${f};
\tfloat envUpT = clamp( 0.5 * dot( geometryNormal, viewMatrix[ 1 ].xyz ) + 0.5, 0.0, 1.0 );
\tfloat envNv = clamp( dot( geometryNormal, geometryViewDir ), 0.0, 1.0 );
\tfloat envOneMinusNv = 1.0 - envNv;
\tfloat envFresnel = 0.04 + 0.36 * envOneMinusNv * envOneMinusNv * sqrt( envOneMinusNv );
\tvec3 envDiff = mix( vec3( 0.14, 0.18, 0.12 ), vec3( 0.48, 0.60, 0.72 ), envUpT ) * envScale;
\tvec3 envSpec = mix( vec3( 0.16, 0.21, 0.14 ), vec3( 0.70, 0.82, 0.90 ), envUpT ) * envScale;
\tirradiance += PI * ( 1.0 - envFresnel ) * envDiff;
\ttotalEmissiveRadiance += envFresnel * envSpec;
#endif`;
}

export function patchZeroIntensityShadowSkip(
  shader: THREE.WebGLProgramParametersWithUniforms,
  envFill = 0,
  envScaleUniform?: { value: number }
): void {
  const useEnvFill = envFill > 0 && envScaleUniform !== undefined;
  if (useEnvFill) {
    shader.uniforms.uEnvScale = envScaleUniform;
    shader.fragmentShader = `uniform float uEnvScale;\n` + shader.fragmentShader;
  }
  const lightsChunk = useEnvFill
    ? FAST_LIGHTS_BEGIN_CHUNK + buildOutdoorDiffuseFillSnippet(envFill)
    : FAST_LIGHTS_BEGIN_CHUNK;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <shadowmap_pars_fragment>', FAST_SHADOWMAP_PARS_CHUNK)
    .replace('#include <lights_fragment_begin>', lightsChunk);
}
