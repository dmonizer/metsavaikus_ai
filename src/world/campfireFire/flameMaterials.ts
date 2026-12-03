import * as THREE from 'three';

const NOISE_GLSL = /* glsl */ `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 3; i++) {
      v += a * valueNoise(p);
      p = rot * p * 2.07 + vec2(13.1, 7.7);
      a *= 0.5;
    }
    return v;
  }
`;

export function createFlameMaterial(seedPhase: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeedPhase: { value: seedPhase },
      uIntensityScale: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aFlame;
      attribute vec3 aAnchor;

      uniform float uTime;
      uniform float uSeedPhase;
      uniform float uIntensityScale;

      varying vec2 vUv;
      varying vec4 vFlame;
      varying float vLife;

      void main() {
        vUv = uv;
        vFlame = aFlame;

        float t = uTime + uSeedPhase;
        float fSeed = aFlame.x;
        float fPhase = aFlame.y;
        float fRate = aFlame.z;

        // Asynchronous surge & decay cycle per tongue (flames grow, flicker, die down, and re-ignite)
        float macroA = 0.5 + 0.5 * sin(t * fRate * 6.2831853 + fPhase * 6.2831853);
        float macroB = 0.5 + 0.5 * sin(t * (fRate * 1.63) * 6.2831853 + fSeed * 17.3);
        float rapidFlicker = 0.5 + 0.5 * sin(t * (7.2 + fSeed * 6.5) + fPhase * 21.0);
        float life = clamp(
          (0.14 + 0.62 * pow(macroA * 0.65 + macroB * 0.35, 0.9) + 0.30 * rapidFlicker) * uIntensityScale,
          0.0,
          1.45
        );
        vLife = life;

        vec3 rel = position - aAnchor;
        float v = uv.y;

        rel.y *= (0.34 + 0.74 * life);
        rel.xz *= (0.70 + 0.34 * life) * (1.0 - 0.25 * pow(v, 1.5));

        float swayAmp = v * v * (0.065 + 0.055 * life);
        float waveA = sin(t * (4.6 + fSeed * 3.8) - v * 5.2 + fPhase * 12.0);
        float waveB = cos(t * (3.9 + fRate * 2.4) - v * 4.4 + fSeed * 9.0);
        rel.x += waveA * swayAmp;
        rel.z += waveB * swayAmp;

        vec3 pos = aAnchor + rel;
        pos.xz = mix(pos.xz, pos.xz * 0.72, v * (0.28 + 0.15 * aFlame.w));

        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeedPhase;
      uniform float uIntensityScale;

      varying vec2 vUv;
      varying vec4 vFlame;
      varying float vLife;

      ${NOISE_GLSL}

      void main() {
        if (uIntensityScale <= 0.01) discard;

        float t = uTime + uSeedPhase;
        float fSeed = vFlame.x;
        float fRate = vFlame.z;
        float fTier = vFlame.w;

        vec2 nUv = vec2(
          vUv.x * 3.1 + fSeed * 13.7,
          vUv.y * 3.8 - t * (2.35 + fRate * 1.35)
        );
        float turb = fbm(nUv);
        float fineTurb = fbm(vec2(
          vUv.x * 6.8 - fSeed * 5.9,
          vUv.y * 7.6 - t * (4.2 + fSeed * 1.8)
        ));

        float edgeDist = abs(vUv.x - 0.5) * 2.0;
        float taper = (1.0 - pow(vUv.y, 1.25)) * (0.76 + 0.42 * turb);
        float lateralMask = 1.0 - smoothstep(0.05, max(0.14, taper), edgeDist + (turb - 0.48) * 0.44);

        float topCut = 0.40 + 0.48 * vLife;
        float vertMask = smoothstep(0.0, 0.13, vUv.y) * (1.0 - smoothstep(topCut * 0.52, topCut + 0.16, vUv.y + (0.5 - turb) * 0.34));

        float mask = clamp(lateralMask * vertMask * (0.62 + 0.58 * fineTurb), 0.0, 1.0);
        if (mask < 0.035) discard;

        // Heat maps along yellowish -> orangeish -> brownish dying sienna gradient
        float heat = clamp(
          mask * (0.42 + 0.68 * vLife) * (1.12 - 0.54 * vUv.y) * mix(1.06, 0.84, fTier) + (fineTurb - 0.45) * 0.16,
          0.0,
          1.25
        );

        vec3 dyingBrown   = vec3(0.21, 0.055, 0.014);
        vec3 warmBrownOrg = vec3(0.56, 0.155, 0.024);
        vec3 richOrange   = vec3(1.02, 0.36,  0.032);
        vec3 goldenYellow = vec3(1.36, 0.80,  0.13);
        vec3 hotYellow    = vec3(1.58, 1.34,  0.64);

        vec3 col = dyingBrown;
        col = mix(col, warmBrownOrg, smoothstep(0.06, 0.28, heat));
        col = mix(col, richOrange,   smoothstep(0.26, 0.54, heat));
        col = mix(col, goldenYellow, smoothstep(0.52, 0.80, heat));
        col = mix(col, hotYellow,    smoothstep(0.78, 1.12, heat));

        float alpha = smoothstep(0.035, 0.38, mask) * clamp((0.62 + 0.36 * vLife) * min(1.0, uIntensityScale * 1.15), 0.0, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

export function createEmberBedMaterial(seedPhase: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeedPhase: { value: seedPhase },
      uBoost: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vLocalXZ;
      void main() {
        vLocalXZ = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeedPhase;
      uniform float uBoost;
      varying vec2 vLocalXZ;

      ${NOISE_GLSL}

      void main() {
        float r = length(vLocalXZ) / 0.62;
        if (r > 1.0) discard;

        float t = uTime + uSeedPhase;
        float cracks = fbm(vLocalXZ * 8.5 + vec2(0.0, t * 0.06));
        float pulse = 0.5 + 0.5 * sin(t * 2.6 + cracks * 7.5);
        float glow = smoothstep(0.28, 0.82, cracks + 0.16 * pulse + uBoost * 0.14) * (1.0 - smoothstep(0.35, 1.0, r));

        vec3 darkChar = vec3(0.055, 0.025, 0.015);
        vec3 brownEmber = vec3(0.42, 0.10, 0.018);
        vec3 orangeEmber = vec3(1.05, 0.34, 0.03);
        vec3 yellowCoal = vec3(1.42, 0.85, 0.24);

        vec3 col = darkChar;
        col = mix(col, brownEmber, smoothstep(0.05, 0.35, glow));
        col = mix(col, orangeEmber, smoothstep(0.32, 0.68, glow));
        col = mix(col, yellowCoal, smoothstep(0.66, 0.96, glow));

        float alpha = (1.0 - smoothstep(0.68, 1.0, r)) * (0.45 + 0.55 * smoothstep(0.04, 0.45, glow));
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
}

export function createBurningLogMaterial(seedPhase: number, initialChar = 0, initialHeat = 0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeedPhase: { value: seedPhase },
      uChar: { value: initialChar },
      uHeat: { value: initialHeat },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vLocalPos;
      void main() {
        vUv = uv;
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeedPhase;
      uniform float uChar;
      uniform float uHeat;
      varying vec2 vUv;
      varying vec3 vLocalPos;

      ${NOISE_GLSL}

      void main() {
        float t = uTime + uSeedPhase;
        float grain = fbm(vec2(vUv.x * 10.0, vUv.y * 4.5));
        float crack = fbm(vec2(vUv.x * 16.0 + 3.1, vUv.y * 9.0 - 1.7));

        // Fresh split/birch wood darkens toward charcoal as uChar rises
        vec3 freshWood = mix(vec3(0.24, 0.17, 0.11), vec3(0.46, 0.38, 0.27), smoothstep(0.35, 0.72, grain));
        vec3 charWood = mix(vec3(0.04, 0.025, 0.02), vec3(0.09, 0.055, 0.035), grain);
        vec3 baseCol = mix(freshWood, charWood, clamp(uChar, 0.0, 1.0));

        // Underside & ends heat up first, spreading glowing orange/yellow ember cracks
        float endHeat = smoothstep(0.14, 0.32, abs(vLocalPos.y));
        float heatMask = clamp(uHeat * (0.72 + 0.45 * endHeat) - (1.0 - crack) * 0.42, 0.0, 1.0);
        float pulse = 0.78 + 0.22 * sin(t * 4.2 + crack * 9.0);
        float ember = smoothstep(0.15, 0.75, heatMask) * pulse;

        vec3 emberDark = vec3(0.55, 0.12, 0.02);
        vec3 emberHot = vec3(1.45, 0.68, 0.12);
        vec3 emberCol = mix(emberDark, emberHot, smoothstep(0.25, 0.88, ember));

        vec3 col = mix(baseCol, emberCol, ember * 0.92);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}
