import * as THREE from 'three';
import { getNavigationMode } from '../../game/itemCatalog';
import { clampMouseLookDelta, safeRequestPointerLock } from '../../game/gameLogic';
import { consumeGameKeyDown } from '../../game/keyboardInput';
import { showHoldFeedback } from '../holdFeedback';
import { pushSurvivalSnapshot, rejectIfSwimming } from './metsavaikusWorldRuntimeOperations';
import type { WorldRuntime } from './metsavaikusWorldRuntime';

export interface WorldInput {
  applyPlayerLook(yawDelta: number, pitchDelta: number): void;
  handleOverlayControl(code: string): void;
  handleGameplayControl(code: string): void;
  bind(): void;
  dispose(): void;
}

export function createWorldInput(runtime: WorldRuntime): WorldInput {
  const onWebGlContextLost = (ev: Event) => {
    ev.preventDefault();
    runtime.perfLogger.recordEvent('webglcontextlost', performance.now());
  };
  const onWebGlContextRestored = () => {
    runtime.perfLogger.recordEvent('webglcontextrestored', performance.now());
  };
  let lastPointerLockExitAt = 0;

  const onPointerLockChange = () => {
    const wasLocked = runtime.pointerLocked;
    runtime.pointerLocked = document.pointerLockElement === runtime.renderer.domElement;
    if (wasLocked && !runtime.pointerLocked) {
      lastPointerLockExitAt = performance.now();
    }
  };

  const onPointerLockError = () => {
    runtime.pointerLocked = document.pointerLockElement === runtime.renderer.domElement;
    lastPointerLockExitAt = performance.now();
  };

  const onMouseDown = (e: MouseEvent) => {
    if (runtime.phaseRef.current !== 'playing' || runtime.uiModalOpen || runtime.diagnosticsOpen) return;
    if (e.target !== runtime.renderer.domElement) return;
    runtime.renderer.domElement.focus({ preventScroll: true });
    runtime.sound.init();
    if (runtime.debugCtrl.pickTargetActive && e.button === 0) {
      const rect = runtime.renderer.domElement.getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ndcY = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
      const hit = runtime.debugCtrl.inspectAtNdc(ndcX, ndcY, 'cursor');
      if (hit) {
        runtime.debugCtrl.pickedHit = hit;
        runtime.debugCtrl.pushDebugEvent(
          'debug',
          'debug.pick_target',
          `Picked [${hit.layer}] ${hit.name} @ (${hit.point.x.toFixed(1)}, ${hit.point.z.toFixed(1)})`
        );
        if (runtime.debugCtrl.autoSpawnOnPick) {
          runtime.debugCtrl.actions.spawnEntry(runtime.debugCtrl.selectedSpawnId, 'picked');
        }
      }
      return;
    }
    if (runtime.debugPanelOpen) return;
    if (e.button === 2) {
      const navMode = getNavigationMode(runtime.inventory);
      const hasCompass = navMode === 'compass' || navMode === 'both';
      if (
        runtime.hudBridge.getNavigationUiStyle() === 'realistic' &&
        runtime.hudBridge.getAlwaysShowCompass() &&
        hasCompass
      ) {
        if (runtime.hudBridge.setCompassSightingActive(true)) {
          pushSurvivalSnapshot(runtime);
        }
      }
      return;
    }
    runtime.mouseDragging = true;
    safeRequestPointerLock(
      runtime.renderer.domElement,
      performance.now(),
      lastPointerLockExitAt,
      runtime.pointerLocked,
      () => {
        lastPointerLockExitAt = performance.now();
      }
    );
  };

  const onMouseUp = (e: MouseEvent) => {
    if (e.button === 2 && runtime.hudBridge.setCompassSightingActive(false)) {
      pushSurvivalSnapshot(runtime);
    }
    runtime.mouseDragging = false;
  };

  const onContextMenu = (e: MouseEvent) => {
    if (
      runtime.phaseRef.current === 'playing' &&
      runtime.hudBridge.getNavigationUiStyle() === 'realistic' &&
      !runtime.uiModalOpen &&
      !runtime.debugPanelOpen
    ) {
      e.preventDefault();
    }
  };

  const onMouseMove = (e: MouseEvent) => {
    if (runtime.phaseRef.current !== 'playing' || runtime.uiModalOpen) return;
    if (!runtime.pointerLocked && !runtime.mouseDragging) return;
    const { dx, dy } = clampMouseLookDelta(e.movementX, e.movementY);
    if (dx === 0 && dy === 0) return;
    const sens = 0.0022;
    applyPlayerLook(dx * sens, dy * sens);
  };

  const applyPlayerLook = (yawDelta: number, pitchDelta: number): void => {
    runtime.player.yaw -= yawDelta;
    if (runtime.player.seatedTent) {
      const rel = THREE.MathUtils.clamp(runtime.player.yaw - runtime.player.seatedBaseYaw, -1.48, 1.48);
      runtime.player.yaw = runtime.player.seatedBaseYaw + rel;
      runtime.player.pitch = THREE.MathUtils.clamp(runtime.player.pitch - pitchDelta, -0.46, 0.52);
    } else {
      runtime.player.pitch = THREE.MathUtils.clamp(
        runtime.player.pitch - pitchDelta,
        -Math.PI * 0.48,
        Math.PI * 0.48
      );
    }
  };

  const handleOverlayControl = (code: string) => {
    if (code === 'Tab' || code === 'KeyB') {
      if (runtime.phaseRef.current === 'playing') {
        if (rejectIfSwimming(runtime)) return;
        runtime.gamepad.reset();
        runtime.callbacksRef.current.onToggleBackpack();
      }
      return;
    }

    if (code === 'KeyM') {
      if (runtime.phaseRef.current === 'playing') {
        runtime.gamepad.reset();
        runtime.callbacksRef.current.onToggleFullMap();
      }
      return;
    }

    runtime.gamepad.reset();
    if (runtime.uiModalOpen) {
      runtime.callbacksRef.current.onCloseModals();
      return;
    }
    if (runtime.phaseRef.current === 'playing') {
      if (document.pointerLockElement) document.exitPointerLock?.();
      runtime.player.resetIdleMotionFlags(false);
      runtime.soundscape.engine.stopMovementLoops();
      runtime.sound.suspend();
      runtime.callbacksRef.current.onPhaseChange('paused');
    } else if (runtime.phaseRef.current === 'paused') {
      runtime.actionsRef.current?.resumePlaying();
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (
      !consumeGameKeyDown(e, {
        phase: runtime.phaseRef.current,
        modalOpen: runtime.uiModalOpen || runtime.diagnosticsOpen || runtime.debugPanelOpen,
        pointerLocked: runtime.pointerLocked,
      })
    ) {
      return;
    }

    if ((code === 'KeyN' || code === 'KeyV') && e.repeat) return;

    if (code === 'F8') {
      if (runtime.phaseRef.current === 'playing' || runtime.phaseRef.current === 'paused') {
        if (document.pointerLockElement) document.exitPointerLock?.();
        runtime.keysHeld.clear();
        runtime.keysJustPressed.clear();
        runtime.mouseDragging = false;
        runtime.callbacksRef.current.onToggleDebugPanel?.();
      }
      return;
    }

    if (code === 'F9') {
      if (runtime.phaseRef.current === 'playing' || runtime.phaseRef.current === 'paused') {
        if (document.pointerLockElement) document.exitPointerLock?.();
        runtime.keysHeld.clear();
        runtime.keysJustPressed.clear();
        runtime.mouseDragging = false;
        runtime.callbacksRef.current.onToggleDiagnostics?.();
      }
      return;
    }

    if (code === 'Tab' || code === 'KeyB' || code === 'KeyM' || code === 'KeyP' ||
        (code === 'Escape' && !runtime.pointerLocked)) {
      if (code === 'Escape' && (runtime.diagnosticsOpen || runtime.debugPanelOpen) && !runtime.uiModalOpen) return;
      handleOverlayControl(code);
      return;
    }

    if (runtime.phaseRef.current !== 'playing' || runtime.uiModalOpen) return;

    if (!runtime.keysHeld.has(code)) {
      runtime.keysJustPressed.add(code);
    }
    runtime.keysHeld.add(code);

    handleGameplayControl(code);
  };

  const handleGameplayControl = (code: string) => {
    if (runtime.hudBridge.getNavigationUiStyle() === 'realistic') {
      if (code === 'KeyN') runtime.actionsRef.current?.paceAction('reset');
      if (code === 'KeyV') runtime.actionsRef.current?.paceAction('bead');
    }
    if (code === 'KeyL') runtime.actionsRef.current?.toggleFlashlight();
    if (code === 'KeyJ') runtime.actionsRef.current?.toggleWearItem('rain_jacket');
    if (code === 'KeyT') runtime.actionsRef.current?.advanceTime();
    if (code === 'KeyY') runtime.actionsRef.current?.cycleWeather();

    if (runtime.player.seatedTent) {
      if (code === 'KeyE') {
        runtime.actionsRef.current?.openSleepForSeatedTent();
      } else if (
        code === 'Space' ||
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD'
      ) {
        runtime.player.exitTentSeat(false);
      }
      return;
    }

    if (code === 'KeyE') runtime.interaction.handleInteractE();
    if (code === 'KeyF') runtime.interaction.handleInteractF();
    if (code === 'KeyR') runtime.interaction.handleInteractR();
    if (code === 'KeyG') runtime.actionsRef.current?.placeCampfireFromWood();
    if (code === 'KeyH') runtime.actionsRef.current?.pitchTent();
    if (
      (code === 'BracketLeft' || code === 'BracketRight') &&
      runtime.hudBridge.getNavigationUiStyle() === 'realistic'
    ) {
      const step = runtime.keysHeld.has('ShiftLeft') || runtime.keysHeld.has('ShiftRight') ? 10 : 2;
      runtime.actionsRef.current?.adjustCompassBezelBearing(code === 'BracketLeft' ? -step : step);
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    runtime.keysHeld.delete(e.code);
  };

  const clearInputs = () => {
    runtime.gamepad.reset();
    showHoldFeedback(runtime.hudRefs.minimapHoldEl.current, 0);
    runtime.keysHeld.clear();
    runtime.keysJustPressed.clear();
    runtime.mouseDragging = false;
    if (runtime.hudBridge.setCompassSightingActive(false)) {
      pushSurvivalSnapshot(runtime);
    }
    runtime.lastTime = performance.now();
    runtime.perfCapture.breakInterval();
  };

  const onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    runtime.camera.aspect = w / h;
    runtime.camera.updateProjectionMatrix();
    runtime.renderer.setSize(w, h);
    runtime.qualityCtrl.onResize(w, h, runtime.renderer, runtime.weatherSky);
  };

  const bind = (): void => {
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('pointerlockerror', onPointerLockError);
    runtime.renderer.domElement.addEventListener('webglcontextlost', onWebGlContextLost);
    runtime.renderer.domElement.addEventListener('webglcontextrestored', onWebGlContextRestored);
    runtime.renderer.domElement.addEventListener('mousedown', onMouseDown);
    runtime.renderer.domElement.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', clearInputs);
    window.addEventListener('resize', onResize);
  };

  const dispose = (): void => {
    document.removeEventListener('pointerlockchange', onPointerLockChange);
    document.removeEventListener('pointerlockerror', onPointerLockError);
    runtime.renderer.domElement.removeEventListener('webglcontextlost', onWebGlContextLost);
    runtime.renderer.domElement.removeEventListener('webglcontextrestored', onWebGlContextRestored);
    runtime.renderer.domElement.removeEventListener('mousedown', onMouseDown);
    runtime.renderer.domElement.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('mouseup', onMouseUp);
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', clearInputs);
    document.removeEventListener('visibilitychange', clearInputs);
    window.removeEventListener('resize', onResize);
  };

  return {
    applyPlayerLook,
    handleOverlayControl,
    handleGameplayControl,
    bind,
    dispose,
  };
}
