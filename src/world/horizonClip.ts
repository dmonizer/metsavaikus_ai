import * as THREE from 'three';

export interface HorizonFadeUniforms {
  uHorizonFadeStart: { value: number };
  uHorizonFadeEnd: { value: number };
}

export interface HorizonFadeRange {
  fadeStart: number;
  fadeEnd: number;
}

/**
 * Matches TerrainChunkManager's effective horizon fade window, staying slightly inside
 * terrain's fadeEnd so streams, streambeds, water planes, and long boardwalks never poke
 * past unloaded terrain chunks into empty sky.
 */
export function computeHorizonFadeRange(maxRenderDist: number): HorizonFadeRange {
  const safeMax = Number.isFinite(maxRenderDist) ? maxRenderDist : 225;
  const clampedMax = Math.max(72, Math.min(264, safeMax));
  const effectiveFadeMax = Math.min(clampedMax, 238);
  const fadeEnd = effectiveFadeMax - 4;
  const fadeStart = Math.max(40, Math.min(fadeEnd - 12, effectiveFadeMax - 38));
  return { fadeStart, fadeEnd };
}

export function createHorizonFadeUniforms(initialMaxRenderDist = 240): HorizonFadeUniforms {
  const { fadeStart, fadeEnd } = computeHorizonFadeRange(initialMaxRenderDist);
  return {
    uHorizonFadeStart: { value: fadeStart },
    uHorizonFadeEnd: { value: fadeEnd },
  };
}

export function syncHorizonFadeUniforms(
  uniforms: HorizonFadeUniforms,
  maxRenderDist: number
): void {
  const { fadeStart, fadeEnd } = computeHorizonFadeRange(maxRenderDist);
  uniforms.uHorizonFadeStart.value = fadeStart;
  uniforms.uHorizonFadeEnd.value = fadeEnd;
}

/**
 * Patches any standard/instanced Three.js material with a world-XZ horizon fade & discard
 * synchronized to TerrainChunkManager's chunk rim (handles both regular and instanced meshes).
 */
export function applyHorizonDistanceClip(
  material: THREE.Material,
  horizonUniforms: HorizonFadeUniforms
): void {
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    prevCompile.call(this, shader, renderer);
    shader.uniforms.uHorizonFadeStart = horizonUniforms.uHorizonFadeStart;
    shader.uniforms.uHorizonFadeEnd = horizonUniforms.uHorizonFadeEnd;

    shader.vertexShader =
      `varying vec3 vHorizonWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `
        #include <worldpos_vertex>
        vec4 hzLocal = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          hzLocal = instanceMatrix * hzLocal;
        #endif
        vHorizonWorldPos = (modelMatrix * hzLocal).xyz;
        `
      );

    shader.fragmentShader =
      `
      uniform float uHorizonFadeStart;
      uniform float uHorizonFadeEnd;
      varying vec3 vHorizonWorldPos;
      ` +
      shader.fragmentShader
        .replace(
          '#include <clipping_planes_fragment>',
          `
          #include <clipping_planes_fragment>
          float hzDist = length(vHorizonWorldPos.xz - cameraPosition.xz);
          if (hzDist >= uHorizonFadeEnd) discard;
          `
        )
        .replace(
          '#include <fog_fragment>',
          `
          #include <fog_fragment>
          #ifdef USE_FOG
            float hzFade = smoothstep(uHorizonFadeStart, max(uHorizonFadeStart + 1.0, uHorizonFadeEnd), hzDist);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, hzFade);
          #endif
          `
        );
  };
  material.customProgramCacheKey = () => prevKey + '_horizon_clip_v1';
  material.needsUpdate = true;
}
