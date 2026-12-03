import * as THREE from 'three';

export interface ReflectionDisc {
  centerX: number;
  centerZ: number;
  radius: number;
}

export interface ReflectiveWaterTarget extends ReflectionDisc {
  id: string;
  waterY: number;
  footprint?: readonly ReflectionDisc[];
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  textureMatrix: THREE.Matrix4;
  /** Optional dynamic visibility override (defaults to mesh.visible). */
  isVisible?: () => boolean;
}

export interface ReflectionCandidate extends ReflectionDisc {
  footprint?: readonly ReflectionDisc[];
  horizon?: number;
  id: string;
  waterY: number;
  visible: boolean;
}

function footprintIntersectsView(
  discs: readonly ReflectionDisc[], frustum: THREE.Frustum, waterY: number,
  x: number, z: number, horizon: number, scratch: THREE.Vector3
): boolean {
  for (const disc of discs) {
    const dx = x - disc.centerX;
    const dz = z - disc.centerZ;
    const range = horizon + disc.radius;
    if (dx * dx + dz * dz >= range * range) continue;
    if (isHorizontalDiscInFrustum(frustum, disc.centerX, waterY, disc.centerZ, disc.radius, scratch)) return true;
  }
  return false;
}

export const REFLECTION_HYSTERESIS_METERS = 6.0;
const SAME_ELEVATION_EPS = 0.05;

function isTargetVisibleInScene(mesh: THREE.Object3D, scene: THREE.Scene): boolean {
  let cur: THREE.Object3D | null = mesh;
  while (cur) {
    if (!cur.visible) return false;
    if (cur === scene) return true;
    cur = cur.parent;
  }
  return false;
}

/**
 * Conservative horizontal-disc frustum test matching waterSurface.ts invariants:
 * preserves partial-disc views even when the camera is inside the disc radius.
 */
export function isHorizontalDiscInFrustum(
  frustum: THREE.Frustum,
  centerX: number,
  waterY: number,
  centerZ: number,
  radius: number,
  scratchCenter: THREE.Vector3
): boolean {
  scratchCenter.set(centerX, waterY, centerZ);
  const paddedRadiusSq = (radius + 0.001) * (radius + 0.001);
  for (let i = 0; i < frustum.planes.length; i++) {
    const plane = frustum.planes[i];
    const distance = plane.distanceToPoint(scratchCenter) + 0.001;
    const { x, z } = plane.normal;
    if (distance < 0 && distance * distance > paddedRadiusSq * (x * x + z * z)) {
      return false;
    }
  }
  return true;
}

/**
 * Selects the single highest-priority visible standing-water plane for this frame's
 * shared planar reflection pass, using edge distance + sticky hysteresis so standing
 * between two water elevations never flickers.
 */
export function selectActiveReflectionTarget<T extends ReflectionCandidate>(
  candidates: readonly T[],
  frustum: THREE.Frustum,
  camX: number,
  camY: number,
  camZ: number,
  prevActiveId: string | null,
  scratchCenter: THREE.Vector3
): T | null {
  let winner: T | null = null;
  let bestScore = Infinity;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!c.visible) continue;
    if (camY <= c.waterY + 0.03) continue;
    if (!isHorizontalDiscInFrustum(frustum, c.centerX, c.waterY, c.centerZ, c.radius, scratchCenter)) {
      continue;
    }
    const edgeDist = Math.max(0, Math.hypot(camX - c.centerX, camZ - c.centerZ) - c.radius);
    const horizon = c.horizon ?? Infinity;
    if (edgeDist >= horizon) continue;
    if (c.footprint && !footprintIntersectsView(c.footprint, frustum, c.waterY, camX, camZ, horizon, scratchCenter)) continue;
    const hysteresis = c.id === prevActiveId ? -REFLECTION_HYSTERESIS_METERS : 0;
    const score = edgeDist + hysteresis;
    if (score < bestScore) {
      bestScore = score;
      winner = c;
    }
  }

  return winner;
}

export interface ReflectionPassScope {
  edgeDist: number;
  waterY: number;
  horizon: number;
}

export interface ReflectionScissorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const OCTAGON_SCALE = 1 / Math.cos(Math.PI / 8) + 0.02;
const OCTAGON_COS = Array.from({ length: 8 }, (_, i) => Math.cos((i * Math.PI) / 4));
const OCTAGON_SIN = Array.from({ length: 8 }, (_, i) => Math.sin((i * Math.PI) / 4));

const scissorPolyIn = Array.from({ length: 8 }, () => new THREE.Vector3());
const scissorPolyOut = Array.from({ length: 16 }, () => new THREE.Vector3());

function projectDiscToUvBounds(
  disc: ReflectionDisc,
  waterY: number,
  nearZ: number,
  viewMatrix: THREE.Matrix4,
  projMatrix: THREE.Matrix4,
  bounds: [number, number, number, number]
): boolean {
  const r = disc.radius * OCTAGON_SCALE;
  for (let i = 0; i < 8; i++) {
    scissorPolyIn[i]
      .set(disc.centerX + OCTAGON_COS[i] * r, waterY, disc.centerZ + OCTAGON_SIN[i] * r)
      .applyMatrix4(viewMatrix);
  }
  let outCount = 0;
  for (let i = 0; i < 8; i++) {
    const a = scissorPolyIn[i];
    const b = scissorPolyIn[(i + 1) & 7];
    const aIn = a.z <= nearZ;
    const bIn = b.z <= nearZ;
    if (aIn !== bIn) {
      const t = (nearZ - a.z) / (b.z - a.z);
      scissorPolyOut[outCount++].set(
        a.x + (b.x - a.x) * t,
        a.y + (b.y - a.y) * t,
        nearZ
      );
    }
    if (bIn) {
      scissorPolyOut[outCount++].copy(b);
    }
  }
  if (outCount === 0) return false;
  const pe = projMatrix.elements;
  for (let i = 0; i < outCount; i++) {
    const p = scissorPolyOut[i];
    const w = p.x * pe[3] + p.y * pe[7] + p.z * pe[11] + pe[15];
    if (w <= 1e-6) continue;
    const invW = 0.5 / w;
    const u = (p.x * pe[0] + p.y * pe[4] + p.z * pe[8] + pe[12]) * invW + 0.5;
    const v = (p.x * pe[1] + p.y * pe[5] + p.z * pe[9] + pe[13]) * invW + 0.5;
    if (u < bounds[0]) bounds[0] = u;
    if (u > bounds[1]) bounds[1] = u;
    if (v < bounds[2]) bounds[2] = v;
    if (v > bounds[3]) bounds[3] = v;
  }
  return bounds[0] <= bounds[1] && bounds[2] <= bounds[3];
}

export function computeReflectionScissorRect(
  discs: readonly ReflectionDisc[],
  waterY: number,
  reflectionCamera: THREE.PerspectiveCamera,
  rtWidth: number,
  rtHeight: number,
  uvPad: number,
  out: ReflectionScissorRect
): boolean {
  const bounds: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity];
  const nearZ = -Math.max(0.05, reflectionCamera.near);
  let any = false;
  for (let i = 0; i < discs.length; i++) {
    if (
      projectDiscToUvBounds(
        discs[i],
        waterY,
        nearZ,
        reflectionCamera.matrixWorldInverse,
        reflectionCamera.projectionMatrix,
        bounds
      )
    ) {
      any = true;
    }
  }
  if (!any) {
    out.x = 0;
    out.y = 0;
    out.width = 0;
    out.height = 0;
    return false;
  }
  const u0 = Math.max(0, bounds[0] - uvPad);
  const u1 = Math.min(1, bounds[1] + uvPad);
  const v0 = Math.max(0, bounds[2] - uvPad);
  const v1 = Math.min(1, bounds[3] + uvPad);
  const x = Math.floor(u0 * rtWidth);
  const y = Math.floor(v0 * rtHeight);
  const width = Math.min(rtWidth - x, Math.ceil(u1 * rtWidth) - x);
  const height = Math.min(rtHeight - y, Math.ceil(v1 * rtHeight) - y);
  out.x = x;
  out.y = y;
  out.width = Math.max(0, width);
  out.height = Math.max(0, height);
  return out.width > 0 && out.height > 0;
}

export function computeVisibleWaterEdgeDist(
  target: ReflectionCandidate,
  frustum: THREE.Frustum,
  camX: number,
  camZ: number,
  scratch: THREE.Vector3
): number {
  const horizon = target.horizon ?? Infinity;
  if (!target.footprint) {
    return Math.max(0, Math.hypot(camX - target.centerX, camZ - target.centerZ) - target.radius);
  }
  let best = Infinity;
  for (let i = 0; i < target.footprint.length; i++) {
    const disc = target.footprint[i];
    const dist = Math.max(0, Math.hypot(camX - disc.centerX, camZ - disc.centerZ) - disc.radius);
    if (dist >= horizon) continue;
    if (!isHorizontalDiscInFrustum(frustum, disc.centerX, target.waterY, disc.centerZ, disc.radius, scratch)) {
      continue;
    }
    if (dist < best) best = dist;
  }
  return best;
}

export interface SharedWaterReflectionController {
  readonly texture: THREE.Texture;
  readonly texelSize: THREE.Vector2;
  registerTarget: (target: ReflectiveWaterTarget) => void;
  unregisterTarget: (id: string) => void;
  getActiveTargetId: () => string | null;
  render: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.PerspectiveCamera,
    enabled: boolean,
    onBeforeRender?: (scope: ReflectionPassScope) => (() => void) | void
  ) => boolean;
  dispose: () => void;
}

/**
 * Single-pass dynamic planar reflection controller shared across all standing-water bodies
 * (bog pools, freshwater lakes, and future trail puddles).
 * Reuses one aspect-aware WebGLRenderTarget and aligns the mirrored camera + Eric Lengyel oblique
 * near-plane to whichever visible water elevation is active each frame (at most 1 reflection pass/frame).
 */
export function createSharedWaterReflectionController(
  isSoftwareGl: boolean,
  isLowPowerGpu: boolean
): SharedWaterReflectionController {
  // Widescreen 1024x512 on desktop eliminates blocky horizontal pixelation on distant lake shores
  const rtWidth = isSoftwareGl ? 256 : isLowPowerGpu ? 512 : 1024;
  const rtHeight = isSoftwareGl ? 256 : isLowPowerGpu ? 384 : 512;
  const texelSize = new THREE.Vector2(1 / rtWidth, 1 / rtHeight);
  const reflectionRT = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    stencilBuffer: false,
  });
  reflectionRT.texture.generateMipmaps = false;

  const targets: ReflectiveWaterTarget[] = [];
  const candidateScratch: Array<ReflectionCandidate & { ref: ReflectiveWaterTarget }> = [];
  const hiddenDuringPass: THREE.Mesh[] = [];
  const visibleDiscsScratch: ReflectionDisc[] = [];
  const scissorRectScratch: ReflectionScissorRect = { x: 0, y: 0, width: rtWidth, height: rtHeight };

  // Pre-allocated scratch math objects (zero per-frame allocations)
  const reflectionCamera = new THREE.PerspectiveCamera();
  const mainFrustum = new THREE.Frustum();
  const viewProjection = new THREE.Matrix4();
  const discCenter = new THREE.Vector3();
  const worldPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const viewPlane = new THREE.Plane();
  const clipVec = new THREE.Vector4();
  const qVec = new THREE.Vector4();
  const camWorldPos = new THREE.Vector3();
  const camForward = new THREE.Vector3();
  const reflTarget = new THREE.Vector3();
  const sharedMatrix = new THREE.Matrix4();
  const biasMatrix = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0
  );

  let activeTargetId: string | null = null;
  let reflFrame = 0;

  function clearAllReflectionFlags(): void {
    for (let i = 0; i < targets.length; i++) {
      targets[i].material.uniforms.uHasReflection.value = 0.0;
    }
  }

  return {
    texture: reflectionRT.texture,
    texelSize,
    registerTarget: (target: ReflectiveWaterTarget) => {
      const idx = targets.findIndex((t) => t.id === target.id);
      if (idx >= 0) targets[idx] = target;
      else targets.push(target);
      target.material.uniforms.uReflectionMap.value = reflectionRT.texture;
      if (target.material.uniforms.uReflectionTexelSize) {
        target.material.uniforms.uReflectionTexelSize.value.copy(texelSize);
      }
      target.material.uniforms.uHasReflection.value = 0.0;
    },
    unregisterTarget: (id: string) => {
      const idx = targets.findIndex((t) => t.id === id);
      if (idx >= 0) {
        targets.splice(idx, 1);
        if (activeTargetId === id) activeTargetId = null;
      }
    },
    getActiveTargetId: () => activeTargetId,
    render: (
      renderer: THREE.WebGLRenderer,
      scene: THREE.Scene,
      mainCamera: THREE.PerspectiveCamera,
      enabled: boolean,
      onBeforeRender?: (scope: ReflectionPassScope) => (() => void) | void
    ) => {
      if (!enabled || targets.length === 0) {
        clearAllReflectionFlags();
        activeTargetId = null;
        return false;
      }

      mainCamera.getWorldPosition(camWorldPos);
      viewProjection.multiplyMatrices(mainCamera.projectionMatrix, mainCamera.matrixWorldInverse);
      mainFrustum.setFromProjectionMatrix(
        viewProjection,
        mainCamera.coordinateSystem,
        mainCamera.reversedDepth
      );

      candidateScratch.length = targets.length;
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        const vis = t.isVisible ? t.isVisible() : isTargetVisibleInScene(t.mesh, scene);
        const slot = candidateScratch[i];
        if (slot) {
          slot.id = t.id;
          slot.waterY = t.waterY;
          slot.centerX = t.centerX;
          slot.centerZ = t.centerZ;
          slot.radius = t.radius;
          slot.horizon = t.material.uniforms.uHorizonFadeEnd?.value;
          slot.visible = vis;
          slot.footprint = t.footprint;
          slot.ref = t;
        } else {
          candidateScratch[i] = {
            id: t.id,
            waterY: t.waterY,
            centerX: t.centerX,
            centerZ: t.centerZ,
            radius: t.radius,
            footprint: t.footprint,
            horizon: t.material.uniforms.uHorizonFadeEnd?.value,
            visible: vis,
            ref: t,
          };
        }
      }

      const selected = selectActiveReflectionTarget(
        candidateScratch,
        mainFrustum,
        camWorldPos.x,
        camWorldPos.y,
        camWorldPos.z,
        activeTargetId,
        discCenter
      );

      if (!selected) {
        clearAllReflectionFlags();
        activeTargetId = null;
        return false;
      }

      const winner = selected.ref;
      const sameTargetAsLast = winner.id === activeTargetId;
      if (
        isSoftwareGl &&
        sameTargetAsLast &&
        (reflFrame++ & 1) === 1 &&
        winner.material.uniforms.uHasReflection.value > 0.5
      ) {
        return false;
      }

      const waterY = winner.waterY;
      activeTargetId = winner.id;
      mainCamera.getWorldDirection(camForward);

      visibleDiscsScratch.length = 0;
      let minVisibleEdgeDist = Infinity;
      let maxHorizon = 0;
      for (let i = 0; i < candidateScratch.length; i++) {
        const c = candidateScratch[i];
        if (!c.visible || Math.abs(c.waterY - waterY) > SAME_ELEVATION_EPS) continue;
        const horizon = c.horizon ?? mainCamera.far;
        if (horizon > maxHorizon) maxHorizon = horizon;
        if (c.footprint) {
          for (let j = 0; j < c.footprint.length; j++) {
            const d = c.footprint[j];
            const edge = Math.max(0, Math.hypot(camWorldPos.x - d.centerX, camWorldPos.z - d.centerZ) - d.radius);
            if (edge >= horizon) continue;
            if (!isHorizontalDiscInFrustum(mainFrustum, d.centerX, waterY, d.centerZ, d.radius, discCenter)) continue;
            visibleDiscsScratch.push(d);
            if (edge < minVisibleEdgeDist) minVisibleEdgeDist = edge;
          }
        } else {
          const edge = Math.max(0, Math.hypot(camWorldPos.x - c.centerX, camWorldPos.z - c.centerZ) - c.radius);
          if (edge < horizon && isHorizontalDiscInFrustum(mainFrustum, c.centerX, waterY, c.centerZ, c.radius, discCenter)) {
            visibleDiscsScratch.push(c);
            if (edge < minVisibleEdgeDist) minVisibleEdgeDist = edge;
          }
        }
      }
      if (!Number.isFinite(minVisibleEdgeDist)) minVisibleEdgeDist = 0;
      const effectiveFar = maxHorizon > 0 && Number.isFinite(maxHorizon)
        ? Math.min(mainCamera.far, maxHorizon + 32)
        : mainCamera.far;

      reflectionCamera.fov = mainCamera.fov;
      reflectionCamera.aspect = mainCamera.aspect;
      reflectionCamera.near = mainCamera.near;
      reflectionCamera.far = effectiveFar;
      reflectionCamera.position.set(
        camWorldPos.x,
        2 * waterY - camWorldPos.y,
        camWorldPos.z
      );
      reflTarget.set(
        camWorldPos.x + camForward.x * 10,
        2 * waterY - (camWorldPos.y + camForward.y * 10),
        camWorldPos.z + camForward.z * 10
      );
      reflectionCamera.up.set(0, 1, 0);
      reflectionCamera.lookAt(reflTarget);
      reflectionCamera.updateMatrixWorld(true);
      reflectionCamera.updateProjectionMatrix();

      sharedMatrix.copy(biasMatrix);
      sharedMatrix.multiply(reflectionCamera.projectionMatrix);
      sharedMatrix.multiply(reflectionCamera.matrixWorldInverse);

      const uvPad = Math.min(0.20, 0.16 / (0.35 + minVisibleEdgeDist * 0.015) + 0.02);
      const hasScissor = computeReflectionScissorRect(
        visibleDiscsScratch,
        waterY,
        reflectionCamera,
        rtWidth,
        rtHeight,
        uvPad,
        scissorRectScratch
      );
      if (!hasScissor) {
        clearAllReflectionFlags();
        activeTargetId = null;
        return false;
      }

      worldPlane.setComponents(0, 1, 0, -(waterY - 0.03));
      viewPlane.copy(worldPlane).applyMatrix4(reflectionCamera.matrixWorldInverse);
      clipVec.set(viewPlane.normal.x, viewPlane.normal.y, viewPlane.normal.z, viewPlane.constant);
      const proj = reflectionCamera.projectionMatrix.elements;
      if (clipVec.w < -0.01) {
        qVec.set(
          (Math.sign(clipVec.x) + proj[8]) / proj[0],
          (Math.sign(clipVec.y) + proj[9]) / proj[5],
          -1.0,
          (1.0 + proj[10]) / proj[14]
        );
        const dotCQ = clipVec.dot(qVec);
        if (dotCQ > 0.001) {
          const scale = 2.0 / dotCQ;
          proj[2] = clipVec.x * scale;
          proj[6] = clipVec.y * scale;
          proj[10] = clipVec.z * scale + 1.0;
          proj[14] = clipVec.w * scale;
        }
      }

      hiddenDuringPass.length = 0;
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        const samePlane = Math.abs(t.waterY - waterY) <= SAME_ELEVATION_EPS;
        if (samePlane) {
          if (t.mesh.visible) {
            t.mesh.visible = false;
            hiddenDuringPass.push(t.mesh);
          }
        } else {
          t.material.uniforms.uHasReflection.value = 0.0;
        }
      }

      const prevRenderTarget = renderer.getRenderTarget();
      const prevShadowAutoUpdate = renderer.shadowMap.autoUpdate;
      const prevXrEnabled = renderer.xr.enabled;
      renderer.shadowMap.autoUpdate = false;
      renderer.xr.enabled = false;

      reflectionRT.scissor.set(
        scissorRectScratch.x,
        scissorRectScratch.y,
        scissorRectScratch.width,
        scissorRectScratch.height
      );
      reflectionRT.scissorTest =
        scissorRectScratch.x > 0 ||
        scissorRectScratch.y > 0 ||
        scissorRectScratch.width < rtWidth ||
        scissorRectScratch.height < rtHeight;

      const restoreHook = onBeforeRender?.({
        edgeDist: minVisibleEdgeDist,
        waterY,
        horizon: effectiveFar,
      });

      try {
        renderer.setRenderTarget(reflectionRT);
        renderer.state.buffers.depth.setMask(true);
        if (!renderer.autoClear) renderer.clear();
        renderer.render(scene, reflectionCamera);
      } finally {
        restoreHook?.();
        renderer.setRenderTarget(prevRenderTarget);
        renderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
        renderer.xr.enabled = prevXrEnabled;

        for (let i = 0; i < hiddenDuringPass.length; i++) {
          hiddenDuringPass[i].visible = true;
        }
        hiddenDuringPass.length = 0;
      }

      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        if (Math.abs(t.waterY - waterY) <= SAME_ELEVATION_EPS) {
          t.textureMatrix.copy(sharedMatrix);
          t.material.uniforms.uTextureMatrix.value = t.textureMatrix;
          t.material.uniforms.uHasReflection.value = 1.0;
        }
      }

      return true;
    },
    dispose: () => {
      targets.length = 0;
      candidateScratch.length = 0;
      activeTargetId = null;
      reflectionRT.dispose();
    },
  };
}
