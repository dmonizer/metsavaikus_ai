import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { t } from '../../../i18n/i18n';
import { distToRoadDetail, getTerrainHeight } from '../../terrainMath';
import { freezeStaticLeaf } from '../../staticTransforms';
import type { WorldBlueprint } from '../../worldBlueprint';
import { PropSharedAssets, makeBoxPart, makeCylPart, prepNonIndexed } from '../propMaterials';
import { PropBuildContext } from '../propTypes';
import { computeFenceRoadGateSpans } from './fenceLayout';

export interface SplitPoleFenceBuilder {
  buildSplitPoleFence: (x0: number, z0: number, x1: number, z1: number) => void;
}

export function createSplitPoleFenceBuilder(
  ctx: PropBuildContext,
  assets: PropSharedAssets,
  bp: WorldBlueprint
): SplitPoleFenceBuilder {
  let gateCounter = 0;

  function appendSplitPoleSpanParts(
    parts: THREE.BufferGeometry[],
    x0: number,
    z0: number,
    x1: number,
    z1: number
  ): void {
    const spanLen = Math.hypot(x1 - x0, z1 - z0);
    if (spanLen < 0.5) return;
    const dx = (x1 - x0) / spanLen;
    const dz = (z1 - z0) / spanLen;
    const yaw = Math.atan2(dx, dz);
    const bays = Math.max(1, Math.floor(spanLen / 1.9));
    const segLen = spanLen / bays;
    const railLen = Math.min(2.45, segLen * 1.24);

    for (let i = 0; i <= bays; i++) {
      const px = x0 + dx * (i / bays) * spanLen;
      const pz = z0 + dz * (i / bays) * spanLen;
      const py = getTerrainHeight(px, pz);
      for (const side of [-0.07, 0.07]) {
        const sx = px - dz * side;
        const sz = pz + dx * side;
        parts.push(makeCylPart(0.036, 0.044, 1.18, 5, sx, py + 0.54, sz, 0, 0, 0));
      }
      if (i < bays) {
        const nx = x0 + dx * ((i + 0.5) / bays) * spanLen;
        const nz = z0 + dz * ((i + 0.5) / bays) * spanLen;
        const ny = getTerrainHeight(nx, nz);
        for (let r = 0; r < 3; r++) {
          const g = new THREE.CylinderGeometry(0.025, 0.032, railLen, 5, 1);
          g.rotateX(Math.PI * 0.5 - 0.22);
          g.rotateY(yaw);
          g.translate(nx, ny + 0.32 + r * 0.25, nz);
          parts.push(prepNonIndexed(g));
        }

        const bw = Math.abs(dx * segLen) + Math.abs(dz * 0.34);
        const bd = Math.abs(dz * segLen) + Math.abs(dx * 0.34);
        const col = ctx.addBoxCollider(nx, nz, bw, bd, ny, 0.92, true);
        col.frame = { x: nx, z: nz, yaw, halfW: 0.17, halfD: segLen * 0.5 };
      }
    }
  }

  function buildRoadFenceGate(
    gx0: number,
    gz0: number,
    gx1: number,
    gz1: number,
    postParts: THREE.BufferGeometry[]
  ): void {
    const gateW = Math.hypot(gx1 - gx0, gz1 - gz0);
    if (gateW < 0.8) return;
    const dx = (gx1 - gx0) / gateW;
    const dz = (gz1 - gz0) / gateW;
    const yaw = Math.atan2(dx, dz);
    const midX = (gx0 + gx1) * 0.5;
    const midZ = (gz0 + gz1) * 0.5;
    const y0 = getTerrainHeight(gx0, gz0);
    const y1 = getTerrainHeight(gx1, gz1);
    const yMid = getTerrainHeight(midX, midZ);
    const gateY = Math.max(y0, y1, yMid);

    postParts.push(makeCylPart(0.072, 0.084, 1.24, 7, gx0, y0 + 0.58, gz0));
    postParts.push(makeCylPart(0.072, 0.084, 1.24, 7, gx1, y1 + 0.58, gz1));

    const bw = Math.abs(dx * gateW) + Math.abs(dz * 0.34);
    const bd = Math.abs(dz * gateW) + Math.abs(dx * 0.34);
    const gateCollider = ctx.addBoxCollider(midX, midZ, bw, bd, gateY, 0.92, true);
    gateCollider.frame = { x: midX, z: midZ, yaw, halfW: 0.17, halfD: gateW * 0.5 };

    const isDoubleLeaf = gateW > 2.6;
    const leafSpan = isDoubleLeaf ? gateW * 0.5 - 0.08 : gateW - 0.14;
    const gateId = `fence_gate_${gateCounter++}`;

    const buildLeafGeometry = (len: number, dirSign: 1 | -1): THREE.BufferGeometry => {
      const leafParts: THREE.BufferGeometry[] = [];
      const halfL = len * 0.5;
      const midL = dirSign * halfL;
      for (const railY of [0.24, 0.54, 0.84]) {
        leafParts.push(makeBoxPart(0.065, 0.095, len, 0, railY, midL));
      }
      leafParts.push(makeBoxPart(0.08, 0.86, 0.085, 0, 0.5, dirSign * 0.06));
      leafParts.push(makeBoxPart(0.08, 0.86, 0.085, 0, 0.5, dirSign * (len - 0.06)));

      const braceLen = Math.hypot(len - 0.14, 0.58);
      const bracePitch = Math.atan2(0.58, len - 0.14) * dirSign;
      const braceGeo = new THREE.BoxGeometry(0.055, 0.075, braceLen);
      braceGeo.rotateX(-bracePitch);
      braceGeo.translate(0, 0.54, midL);
      leafParts.push(prepNonIndexed(braceGeo));
      return mergeGeometries(leafParts)!;
    };

    const gateRoot = new THREE.Group();
    gateRoot.userData.debugLayer = 'fence_gate';
    gateRoot.userData.debugName = 'Wooden Farm Gate';
    gateRoot.userData.debugMeta = { gateId, gateW };
    ctx.resources.add(gateRoot);
    ctx.structureNodes.push({
      obj: gateRoot,
      x: midX,
      z: midZ,
      maxDistSq: 220 * 220,
    });

    const pivots: Array<{ pivot: THREE.Group; closedYaw: number; openYaw: number }> = [];
    const leafMeshes: THREE.Mesh[] = [];

    const addLeaf = (hx: number, hz: number, hy: number, dirSign: 1 | -1) => {
      const pivot = new THREE.Group();
      pivot.position.set(hx, hy, hz);
      pivot.rotation.y = yaw;
      const leafGeo = buildLeafGeometry(leafSpan, dirSign);
      ctx.resources.own(leafGeo);
      const leafMesh = new THREE.Mesh(leafGeo, assets.timberTrimMat);
      leafMesh.castShadow = ctx.shadows;
      leafMesh.receiveShadow = true;
      leafMesh.userData.debugLayer = 'fence_gate';
      leafMesh.userData.debugName = 'Wooden Farm Gate';
      leafMesh.userData.debugMeta = { gateId };
      pivot.add(leafMesh);
      gateRoot.add(pivot);
      pivots.push({
        pivot,
        closedYaw: yaw,
        openYaw: yaw + dirSign * Math.PI * 0.56,
      });
      leafMeshes.push(leafMesh);
    };

    addLeaf(gx0 + dx * 0.07, gz0 + dz * 0.07, gateY, 1);
    if (isDoubleLeaf) {
      addLeaf(gx1 - dx * 0.07, gz1 - dz * 0.07, gateY, -1);
    }

    let gateOpen = false;
    const toggleGate = () => {
      gateOpen = !gateOpen;
      gateCollider.active = !gateOpen;
      for (const p of pivots) {
        p.pivot.rotation.y = gateOpen ? p.openYaw : p.closedYaw;
      }
      ctx.markLightShadowsDirty();
      if (ctx.handlers?.onDoorToggle) {
        ctx.handlers.onDoorToggle({
          doorId: gateId,
          buildingId: gateId,
          open: gateOpen,
          abandoned: false,
          x: midX,
          y: gateY + 0.65,
          z: midZ,
        });
      } else {
        ctx.sound.playImpact(0.65);
      }
      ctx.showToast(gateOpen ? t('prop.gateOpened') : t('prop.gateClosed'));
    };

    for (const leafMesh of leafMeshes) {
      ctx.registerInteractive(leafMesh, {
        name: t('prop.fenceGate'),
        desc: t('prop.fenceGateDesc'),
        getName: () => t('prop.fenceGate'),
        getDesc: () => t('prop.fenceGateDesc'),
        ownCollider: gateCollider,
        onUse: toggleGate,
        onTouch: () => ctx.showToast(t('prop.gateTouch')),
      });
    }
  }

  function buildSplitPoleFence(x0: number, z0: number, x1: number, z1: number): void {
    const totalLen = Math.hypot(x1 - x0, z1 - z0);
    if (totalLen < 0.5) return;
    const dx = (x1 - x0) / totalLen;
    const dz = (z1 - z0) / totalLen;

    const layout = computeFenceRoadGateSpans(x0, z0, x1, z1, (px, pz) => distToRoadDetail(px, pz, bp));
    const parts: THREE.BufferGeometry[] = [];

    for (const span of layout.fenceSpans) {
      appendSplitPoleSpanParts(
        parts,
        x0 + dx * span.startS,
        z0 + dz * span.startS,
        x0 + dx * span.endS,
        z0 + dz * span.endS
      );
    }

    for (const gate of layout.gates) {
      buildRoadFenceGate(
        x0 + dx * gate.startS,
        z0 + dz * gate.startS,
        x0 + dx * gate.endS,
        z0 + dz * gate.endS,
        parts
      );
    }

    if (parts.length > 0) {
      const fenceGeo = mergeGeometries(parts)!;
      const fenceMesh = new THREE.Mesh(fenceGeo, assets.timberTrimMat);
      fenceMesh.castShadow = ctx.shadows;
      fenceMesh.receiveShadow = true;
      ctx.resources.add(fenceMesh);
      freezeStaticLeaf(fenceMesh);
      ctx.structureNodes.push({
        obj: fenceMesh,
        x: (x0 + x1) * 0.5,
        z: (z0 + z1) * 0.5,
        maxDistSq: 220 * 220,
      });
      ctx.resources.own(fenceGeo);
    }
  }

  return { buildSplitPoleFence };
}
