import {
  getStandardGamepad,
  NEUTRAL_GAMEPAD_INPUT,
  resolveGamepadBindings,
  TOUCHPAD_BUTTON,
} from '../../game/gamepadInput';
import { computeFrameTiming } from '../../game/frameTiming';
import { smoothFps } from '../../game/gameLogic';
import { showHoldFeedback } from '../holdFeedback';
import { createWorldFrame, type WorldFrame } from './metsavaikusWorldFrameState';
import { updateWorldFrameCamera } from './metsavaikusWorldFrameCamera';
import { stepWorldFrameAtmosphere } from './metsavaikusWorldFrameAtmosphere';
import { stepWorldFrameSoundscape } from './metsavaikusWorldFrameSoundscape';
import { stepWorldFrameScene } from './metsavaikusWorldFrameScene';
import { renderWorldFrame } from './metsavaikusWorldFrameRender';
import { updateWorldFramePerf } from './metsavaikusWorldFramePerf';
import type { WorldRuntime } from './metsavaikusWorldRuntime';

export interface WorldFrameLoop {
  start(): void;
  stop(): void;
}

export function createWorldFrameLoop(runtime: WorldRuntime): WorldFrameLoop {
  let frameId = 0;
  let isTimeoutFrame = false;

  function afterDraw(cb: () => void): void {
    const gl = runtime.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (runtime.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        isTimeoutFrame = true;
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        isTimeoutFrame = true;
        frameId = window.setTimeout(cb, 80);
      }
    };
    isTimeoutFrame = true;
    frameId = window.setTimeout(poll, 5);
  }

  function beginWorldFrame(frame: WorldFrame): void {
    frame.now = performance.now();
    frame.rawDtMs = Math.max(0.1, frame.now - runtime.lastTime);
    frame.rawDt = frame.rawDtMs / 1000;
    frame.timing = computeFrameTiming(frame.rawDt);
    frame.dt = frame.timing.deltaSec;
    runtime.lastTime = frame.now;
    runtime.elapsed += frame.dt;

    frame.curPhase = runtime.phaseRef.current;
    frame.isSimFrozen = frame.curPhase === 'playing' && runtime.debugCtrl.debugSimPaused;
    frame.eligibleForCapture = frame.curPhase === 'playing' && !frame.isSimFrozen &&
      !runtime.uiModalOpen && !runtime.debugPanelOpen && !runtime.diagnosticsOpen && !document.hidden;
    if (runtime.captureOnPlay && frame.eligibleForCapture) {
      runtime.captureOnPlay = false;
      runtime.perfCapture.start();
    }
    frame.captureFrame = runtime.perfCapture.active && frame.eligibleForCapture;
    frame.probe = frame.captureFrame ? runtime.debugCtrl.getCaptureProbe() : null;
    if (!frame.captureFrame && runtime.perfCapture.active) runtime.perfCapture.breakInterval();
    if (!frame.isSimFrozen && frame.curPhase !== 'paused' && frame.curPhase !== 'collapsed') {
      runtime.simElapsed += frame.dt;
    }

    runtime.fpsEma = smoothFps(runtime.fpsEma, frame.rawDt);
    runtime.hudTimer += frame.rawDt;
    runtime.snapshotTimer += frame.rawDt;
    runtime.minimapTimer += frame.rawDt;
    runtime.diagResetTimer += frame.rawDt;
    runtime.inspectRaycastTimer += frame.rawDt;

    if (frame.curPhase !== runtime.prevTickPhase) {
      if (frame.curPhase !== 'playing') {
        runtime.player.resetIdleMotionFlags(
          frame.curPhase === 'collapsing' || frame.curPhase === 'collapsed' || frame.curPhase === 'title'
        );
      }
      if (frame.curPhase === 'paused' || frame.curPhase === 'collapsed') {
        runtime.sound.suspend();
      }
      runtime.prevTickPhase = frame.curPhase;
    }
  }

  function readWorldFrameGamepad(frame: WorldFrame): void {
    frame.gamepadInput = NEUTRAL_GAMEPAD_INPUT;
    if (frame.curPhase === 'playing' && !frame.isSimFrozen && !runtime.debugPanelOpen && !runtime.diagnosticsOpen &&
        !runtime.uiModalOpen && !document.hidden && document.hasFocus()) {
      const pad = getStandardGamepad();
      const settings = runtime.gamepadSettingsRef.current;
      const { swapSticks, invertLook, sensitivity } = settings;
      const bindings = pad ? resolveGamepadBindings(settings.bindings, !!pad.buttons[TOUCHPAD_BUTTON]) : settings.bindings;
      runtime.gamepad.update(pad, swapSticks, { bindings, now: frame.now });
      const menuAction = runtime.gamepad.menuAction(bindings, frame.now);
      showHoldFeedback(runtime.hudRefs.minimapHoldEl.current, runtime.gamepad.mapHoldProgress);
      if (menuAction === 'pause') {
        runtime.input.handleOverlayControl('KeyP');
      } else if (runtime.gamepad.wasPressed(bindings.backpack)) {
        runtime.input.handleOverlayControl('KeyB');
      } else if (menuAction === 'map') {
        runtime.input.handleOverlayControl('KeyM');
      } else {
        if (runtime.gamepad.wasPressed(bindings.flashlight)) runtime.input.handleGameplayControl('KeyL');
        if (runtime.gamepad.wasPressed(bindings.interact)) runtime.input.handleGameplayControl('KeyE');
        else if (runtime.gamepad.wasPressed(bindings.push)) runtime.input.handleGameplayControl('KeyF');
        else if (runtime.gamepad.wasPressed(bindings.inspect)) runtime.input.handleGameplayControl('KeyR');

        const jumpPressed = runtime.gamepad.wasPressed(bindings.jump);
        if (runtime.player.seatedTent && (jumpPressed || Math.hypot(runtime.gamepad.move.x, runtime.gamepad.move.y) > 0.25)) {
          runtime.player.exitTentSeat(false);
        } else {
          frame.gamepadInput = {
            move: runtime.gamepad.move,
            look: {
              x: runtime.gamepad.look.x * sensitivity,
              y: runtime.gamepad.look.y * sensitivity * (invertLook ? -1 : 1),
            },
            sprint: runtime.gamepad.isHeld(bindings.sprint),
            crouch: runtime.gamepad.isHeld(bindings.crouch),
            jump: runtime.gamepad.isHeld(bindings.jump),
            jumpPressed,
          };
        }
      }
    } else {
      runtime.gamepad.reset();
      showHoldFeedback(runtime.hudRefs.minimapHoldEl.current, 0);
    }
  }

  function tick(): void {
    if (runtime.disposed) return;
    const frame = createWorldFrame();
    beginWorldFrame(frame);
    readWorldFrameGamepad(frame);
    updateWorldFrameCamera(runtime, frame);
    if (frame.curPhase !== 'paused' && frame.curPhase !== 'collapsed') {
      const atmosphere = stepWorldFrameAtmosphere(runtime, frame);
      stepWorldFrameSoundscape(runtime, frame, atmosphere);
      stepWorldFrameScene(runtime, frame, atmosphere);
    } else if (runtime.diagnosticsOpen) {
      runtime.soundscape.engine.stepAuditionVoices(frame.dt);
    }
    renderWorldFrame(runtime, frame);
    updateWorldFramePerf(runtime, frame);
    if (runtime.gpu.isSoftwareGl) {
      afterDraw(tick);
    } else {
      isTimeoutFrame = false;
      frameId = requestAnimationFrame(tick);
    }
  }

  return {
    start(): void {
      runtime.lastTime = performance.now();
      tick();
    },
    stop(): void {
      if (isTimeoutFrame) window.clearTimeout(frameId);
      else cancelAnimationFrame(frameId);
    },
  };
}
