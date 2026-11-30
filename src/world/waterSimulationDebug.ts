import * as THREE from 'three';
import type { WaterDebugMode } from '../game/debugTypes';
import type { WaterSimSharedUniforms } from './waterSimulation';

export interface WaterSimulationDebugOverlay {
  render: (renderer: THREE.WebGLRenderer, mode: WaterDebugMode) => void;
  dispose: () => void;
}

const DEBUG_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const DEBUG_FRAGMENT = /* glsl */ `
uniform sampler2D uHeightTex;
uniform sampler2D uFieldTex;
uniform int uMode; // 1=height, 2=normals, 3=obstacles, 4=foam, 5=velocity
varying vec2 vUv;

void main() {
  vec4 h = texture2D(uHeightTex, vUv);
  vec4 f = texture2D(uFieldTex, vUv);

  vec3 col = vec3(0.08, 0.1, 0.09);

  if (uMode == 1) {
    // Height: blue = trough, dark slate = 0, warm cyan/white = crest; red outline on solid
    float v = clamp(h.r * 9.0, -1.0, 1.0);
    vec3 neg = mix(vec3(0.10, 0.14, 0.22), vec3(0.08, 0.36, 0.92), -min(v, 0.0));
    vec3 pos = mix(vec3(0.10, 0.14, 0.22), vec3(0.45, 0.96, 0.92), max(v, 0.0));
    col = v < 0.0 ? neg : pos;
    col = mix(col, vec3(0.72, 0.24, 0.18), smoothstep(0.45, 0.75, f.r));
  } else if (uMode == 2) {
    // Normals: tangent-space visualization of (dh/dx, dh/dz)
    vec3 n = normalize(vec3(-h.b * 3.5, 1.0, -h.a * 3.5));
    col = n.xzy * 0.5 + 0.5;
    col = mix(col, vec3(0.2, 0.12, 0.12), smoothstep(0.45, 0.75, f.r));
  } else if (uMode == 3) {
    // Obstacles: deep green = open water, orange/red = solid mask
    col = mix(vec3(0.06, 0.22, 0.16), vec3(0.95, 0.38, 0.14), clamp(f.r, 0.0, 1.0));
  } else if (uMode == 4) {
    // Foam: navy -> crisp white aerated foam
    col = mix(vec3(0.05, 0.12, 0.18), vec3(0.94, 0.98, 1.0), clamp(f.a * 1.35, 0.0, 1.0));
    col = mix(col, vec3(0.48, 0.22, 0.16), smoothstep(0.45, 0.75, f.r) * 0.65);
  } else if (uMode == 5) {
    // Velocity: R = vx, G = vz, B = speed magnitude; dark red = solid obstacle
    float speed = length(f.gb);
    vec2 dir = speed > 0.005 ? (f.gb / speed) : vec2(0.0);
    col = vec3(dir.x * 0.5 + 0.5, dir.y * 0.5 + 0.5, clamp(speed * 0.55, 0.0, 1.0));
    col *= 0.22 + 0.78 * clamp(speed * 0.85, 0.0, 1.0);
    col = mix(col, vec3(0.55, 0.14, 0.10), smoothstep(0.45, 0.75, f.r));
  }

  // Crisp subtle 1px-style border + center crosshair marking player focus
  vec2 dCenter = abs(vUv - 0.5);
  if ((dCenter.x < 0.005 && dCenter.y < 0.035) || (dCenter.y < 0.005 && dCenter.x < 0.035)) {
    col = mix(col, vec3(1.0, 0.92, 0.45), 0.85);
  }
  float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
  if (edge < 0.012) {
    col = vec3(0.62, 0.80, 0.68);
  }

  gl_FragColor = vec4(col, 0.94);
}
`;

function modeToInt(mode: WaterDebugMode): number {
  switch (mode) {
    case 'height':
      return 1;
    case 'normals':
      return 2;
    case 'obstacles':
      return 3;
    case 'foam':
      return 4;
    case 'velocity':
      return 5;
    default:
      return 0;
  }
}

/**
 * Renders a compact GPU-only PIP corner quad of the live WaterSimulation textures.
 * Zero GPU->CPU readback overhead.
 */
export function createWaterSimulationDebugOverlay(
  simUniforms: WaterSimSharedUniforms
): WaterSimulationDebugOverlay {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    vertexShader: DEBUG_VERTEX,
    fragmentShader: DEBUG_FRAGMENT,
    uniforms: {
      uHeightTex: simUniforms.uWaterSimHeight,
      uFieldTex: simUniforms.uWaterSimField,
      uMode: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
    transparent: true,
  });
  const quad = new THREE.Mesh(geometry, material);
  quad.frustumCulled = false;
  scene.add(quad);

  const prevViewport = new THREE.Vector4();
  const prevScissor = new THREE.Vector4();
  const sizeVec = new THREE.Vector2();

  return {
    render: (renderer: THREE.WebGLRenderer, mode: WaterDebugMode) => {
      const m = modeToInt(mode);
      if (m === 0) return;
      material.uniforms.uMode.value = m;

      renderer.getDrawingBufferSize(sizeVec);
      const dpr = renderer.getPixelRatio();
      const px = Math.round(Math.min(220 * dpr, sizeVec.x * 0.28, sizeVec.y * 0.28));
      const pad = Math.round(14 * dpr);
      const x = Math.max(0, sizeVec.x - px - pad);
      const y = Math.max(0, pad);

      renderer.getViewport(prevViewport);
      renderer.getScissor(prevScissor);
      const prevScissorTest = renderer.getScissorTest();
      const prevAutoClear = renderer.autoClear;

      renderer.autoClear = false;
      renderer.setScissorTest(true);
      renderer.setViewport(x / dpr, y / dpr, px / dpr, px / dpr);
      renderer.setScissor(x / dpr, y / dpr, px / dpr, px / dpr);
      renderer.render(scene, camera);

      renderer.setViewport(prevViewport);
      renderer.setScissor(prevScissor);
      renderer.setScissorTest(prevScissorTest);
      renderer.autoClear = prevAutoClear;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
