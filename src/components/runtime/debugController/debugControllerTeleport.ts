import * as THREE from 'three';
import type { DebugEventSource, DebugTargetHit, TeleportLocation } from '../../../game/debugTypes';
import { getActiveBlueprint, WORLD_HALF } from '../../../world/terrainMath';
import type { DebugControllerDeps } from './debugControllerTypes';

export interface DebugTeleportHost {
  readonly deps: Pick<
    DebugControllerDeps,
    | 'player'
    | 'camera'
    | 'discovery'
    | 'fogOfWar'
    | 'hudBridge'
    | 'getMinimap'
    | 'getInventory'
    | 'onSetLastFogReveal'
    | 'onSyncHudAndSnapshot'
  >;
  readonly noClip: boolean;
  pushDebugEvent(
    source: DebugEventSource,
    type: string,
    summary: string,
    payload?: Record<string, unknown>
  ): void;
}

export interface DebugTeleportLocationHost {
  readonly deps: Pick<DebugControllerDeps, 'player' | 'getPropsCtx'>;
  readonly pickedHit: DebugTargetHit | null;
}

export function teleportDebugPlayer(
  host: DebugTeleportHost,
  x: number,
  z: number,
  label?: string
): void {
  const { player, camera, discovery, fogOfWar, hudBridge } = host.deps;
  if (player.seatedTent) player.exitTentSeat(true);
  const limit = WORLD_HALF - 18;
  const cx = THREE.MathUtils.clamp(x, -limit, limit);
  const cz = THREE.MathUtils.clamp(z, -limit, limit);
  const sy = player.getSurfaceHeightAt(cx, cz);
  player.pos.set(cx, host.noClip ? Math.max(player.pos.y, sy + 0.5) : sy, cz);
  player.vel.set(0, 0, 0);
  player.fallPeakY = player.pos.y;
  player.waterFallEmitted = false;
  player.climbingOutOfWater = false;
  camera.position.set(player.pos.x, player.pos.y + player.currentEye, player.pos.z);
  camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
  camera.updateMatrixWorld();
  discovery.markAroundWorldPos(cx, cz, 1);
  fogOfWar.revealAt(cx, cz);
  host.deps.onSetLastFogReveal(cx, cz);
  hudBridge.drawMinimapImmediate(
    host.deps.getMinimap(),
    host.deps.getInventory(),
    fogOfWar,
    cx,
    cz,
    player.yaw,
    true
  );
  host.pushDebugEvent(
    'game',
    'debug.teleport',
    `Teleported to ${label ?? `${cx.toFixed(1)}, ${cz.toFixed(1)}`}`,
    { x: cx, z: cz }
  );
  host.deps.onSyncHudAndSnapshot();
}

export function collectTeleportLocations(host: DebugTeleportLocationHost): TeleportLocation[] {
  const bp = getActiveBlueprint();
  const { player } = host.deps;
  const propsCtx = host.deps.getPropsCtx();
  const locs: TeleportLocation[] = [
    { id: 'homestead', label: 'Start Homestead Road', kind: 'homestead', x: player.spawnX, z: player.spawnZ },
    { id: 'bog_lake', label: 'Kõrgesoo Bog Center', kind: 'bog', x: bp.bogCenterX, z: bp.bogCenterZ },
  ];
  if (bp.bogPools.length > 0) {
    const p0 = bp.bogPools[0];
    locs.push({
      id: 'bog_pool_0',
      label: 'Bog Lake Pool (Laugas)',
      kind: 'bog',
      x: p0.x,
      z: p0.z,
    });
  }
  bp.villages.forEach((v, idx) => {
    locs.push({
      id: `village_${idx}`,
      label: `${v.estonianLabel} (${v.buildings.length}h)`,
      kind: 'village',
      x: v.x,
      z: v.z,
    });
  });
  bp.lakes.forEach((lk, idx) => {
    locs.push({
      id: `lake_${idx}`,
      label: `${lk.name} (Lake)`,
      kind: 'lake',
      x: lk.x + lk.rx + 6,
      z: lk.z,
    });
  });
  bp.streams.forEach((st, idx) => {
    if (st.points.length < 4) return;
    // Pick steepest interior vertex for cascade streams, or mid-run for gentler brooks
    let pickIdx = Math.floor(st.points.length * 0.45);
    if (st.regime === 'cascade') {
      let maxSlope = -1;
      for (let i = 2; i < st.points.length - 4; i++) {
        if (st.points[i].slope > maxSlope) {
          maxSlope = st.points[i].slope;
          pickIdx = i;
        }
      }
    }
    const pt = st.points[pickIdx];
    const perpX = -pt.flowZ;
    const perpZ = pt.flowX;
    locs.push({
      id: `stream_${idx}`,
      label: `${st.name} (${st.regime})`,
      kind: 'stream',
      x: pt.x + perpX * (pt.halfWidth + 1.35),
      z: pt.z + perpZ * (pt.halfWidth + 1.35),
    });
    const mouthAnchor = st.points[Math.max(0, st.points.length - 3)];
    const mPerpX = -mouthAnchor.flowZ;
    const mPerpZ = mouthAnchor.flowX;
    locs.push({
      id: `stream_mouth_${idx}`,
      label: `${st.name} Mouth (${st.targetKind})`,
      kind: 'stream',
      x: mouthAnchor.x + mPerpX * (mouthAnchor.halfWidth + 2.4),
      z: mouthAnchor.z + mPerpZ * (mouthAnchor.halfWidth + 2.4),
    });
  });
  if (bp.hillMassifs.length > 0) {
    const highestHill = bp.hillMassifs.reduce((best, cur) =>
      cur.height > best.height ? cur : best
    );
    locs.push({
      id: 'hill_peak',
      label: `High Moraine Hill (+${Math.round(highestHill.height)}m)`,
      kind: 'hill',
      x: highestHill.x,
      z: highestHill.z,
    });
  }
  bp.forestHuts.forEach((fh, idx) => {
    locs.push({
      id: `forest_hut_${idx}`,
      label: `${fh.name} (${fh.decayState})`,
      kind: 'forest_hut',
      x: fh.x + 8,
      z: fh.z + 8,
    });
  });
  bp.swampIslands.forEach((isl, idx) => {
    locs.push({
      id: `island_${idx}`,
      label: isl.hut ? `${isl.name} (Hut)` : isl.name,
      kind: 'island',
      x: isl.x,
      z: isl.z,
    });
  });
  if (propsCtx?.heroMushroomPos) {
    locs.push({
      id: 'hero_shroom',
      label: 'Hero Chanterelle Clearing',
      kind: 'mushroom',
      x: propsCtx.heroMushroomPos.x,
      z: propsCtx.heroMushroomPos.z,
    });
  }
  if (host.pickedHit) {
    locs.push({
      id: 'picked_hit',
      label: `Picked Target (${host.pickedHit.name})`,
      kind: 'picked',
      x: host.pickedHit.point.x,
      z: host.pickedHit.point.z,
    });
  }
  return locs;
}
