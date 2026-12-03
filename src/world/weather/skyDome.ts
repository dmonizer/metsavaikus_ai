import * as THREE from 'three';

export interface SkyDome {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  readonly geometry: THREE.SphereGeometry;
  dispose(): void;
}

/**
 * Single-draw-call Atmospheric Baltic Sky Dome with Rayleigh zenith-to-horizon scattering,
 * Mie solar aureole, crisp sun/moon disks, and 2-octave drifting volumetric-feel FBM clouds.
 */
export function createAtmosphericSkyDome(): SkyDome {
  const geometry = new THREE.SphereGeometry(390, 32, 20);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.3).normalize() },
      uZenithColor: { value: new THREE.Color(0x2e649c) },
      uMidSkyColor: { value: new THREE.Color(0x6d9cc2) },
      uHorizonColor: { value: new THREE.Color(0xc2d8e4) },
      uSunGlowColor: { value: new THREE.Color(0xffe7b8) },
      uCloudBright: { value: new THREE.Color(0xf6f8fa) },
      uCloudDark: { value: new THREE.Color(0x7c8e9e) },
      uCloudCover: { value: 0.36 },
      uDayFactor: { value: 1.0 },
      uGoldenFactor: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunGlowColor;
      uniform vec3 uCloudBright;
      uniform vec3 uCloudDark;
      uniform float uCloudCover;
      uniform float uDayFactor;
      uniform float uGoldenFactor;
      uniform float uTime;

      varying vec3 vLocalDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float cloudFbm(vec2 p) {
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        float v = 0.62 * noise2(p);
        p = rot * p * 2.04 + vec2(1.7, 3.1);
        v += 0.34 * noise2(p);
        return v;
      }

      void main() {
        vec3 dir = normalize(vLocalDir);
        float elev = clamp(dir.y, 0.0, 1.0);

        // Smooth 3-stop Rayleigh atmospheric gradient
        vec3 col = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.24, elev));
        col = mix(col, uZenithColor, smoothstep(0.18, 0.86, elev));

        // Subtle warm horizon scattering band near sunrise/sunset (skipped cleanly at dark night)
        float sunCos = dot(dir, uSunDir);
        float dayOrGold = max(uDayFactor, uGoldenFactor * 0.7);
        if (dayOrGold > 0.01) {
          float horizonBand = exp(-elev * 7.5);
          float mieWide = pow(max(sunCos, 0.0), 4.0) * (0.22 + uGoldenFactor * 0.45) * (1.0 - uCloudCover * 0.65);
          float mieTight = pow(max(sunCos, 0.0), 42.0) * 0.48 * (1.0 - uCloudCover * 0.82);
          float sunDisk = smoothstep(0.9990, 0.99965, sunCos) * 2.1 * (1.0 - uCloudCover * 0.88) * smoothstep(-0.04, 0.05, uSunDir.y);
          col += uSunGlowColor * (mieWide * (0.45 + 0.55 * horizonBand) + mieTight + sunDisk) * dayOrGold;
        }

        // Soft moon disk & lunar halo opposite the sun at clear night (skipped in daytime & heavy overcast)
        float nightVis = clamp(1.0 - uDayFactor * 1.6, 0.0, 1.0) * (1.0 - uCloudCover * 0.75);
        if (nightVis > 0.02) {
          float moonCos = dot(dir, -uSunDir);
          float moonDisk = smoothstep(0.99925, 0.99965, moonCos) * 1.25 * nightVis;
          float moonHalo = pow(max(moonCos, 0.0), 28.0) * 0.22 * nightVis;
          col += vec3(0.76, 0.86, 1.0) * (moonDisk + moonHalo);
        }

        // Projected planar Baltic cloud layer above horizon (fast 1-octave overcast night path avoids 12-hash stall when looking up!)
        if (dir.y > 0.015) {
          float horizFade = smoothstep(0.015, 0.19, dir.y);
          if (uDayFactor < 0.08 && uCloudCover > 0.72) {
            float planeT = 1.0 / (dir.y + 0.14);
            vec2 cloudUv = dir.xz * planeT * 0.42 + vec2(uTime * 0.0055, uTime * 0.0022);
            float cVal = noise2(cloudUv);
            vec3 cloudCol = mix(uCloudDark, uCloudBright, clamp(0.35 + cVal * 0.45, 0.0, 1.0));
            col = mix(col, cloudCol, horizFade * 0.86);
          } else {
            float planeT = 1.0 / (dir.y + 0.14);
            vec2 cloudUv = dir.xz * planeT * 0.46 + vec2(uTime * 0.0055, uTime * 0.0022);
            float cVal = cloudFbm(cloudUv);
            float thresh = mix(0.55, 0.22, uCloudCover);
            float density = smoothstep(thresh, thresh + 0.28, cVal);

            // Single-tap light offset toward sun for volumetric sunlit cloud rims
            vec2 sunOff = uSunDir.xz * 0.14;
            float cLight = noise2(cloudUv + sunOff);
            float litFactor = clamp(0.58 + (cVal - cLight) * 2.2 + max(sunCos, 0.0) * 0.38, 0.0, 1.0);
            vec3 cloudCol = mix(uCloudDark, uCloudBright, litFactor);
            if (dayOrGold > 0.01) {
              cloudCol += uSunGlowColor * pow(max(sunCos, 0.0), 7.0) * 0.34 * (1.0 - density * 0.4) * max(uDayFactor, uGoldenFactor);
            }
            col = mix(col, cloudCol, density * horizFade * (0.82 + uCloudCover * 0.16));
          }
        }

        // Below-horizon mirror blends cleanly into fog color
        float belowFade = smoothstep(-0.06, 0.02, dir.y);
        col = mix(uHorizonColor * 0.96, col, belowFade);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  // Render LAST in the opaque pass (after terrain, water, cabins & foliage fill Z-buffer)
  // so Hardware Early-Z skips 60-75% of procedural sky/cloud fragment shading!
  mesh.renderOrder = 500;
  const dispose = (): void => {
    geometry.dispose();
    material.dispose();
  };

  return { mesh, material, geometry, dispose };
}
