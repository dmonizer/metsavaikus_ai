import { NEUTRAL_GAMEPAD_INPUT } from '../../game/gamepadInput';
import type { FrameTiming } from '../../game/frameTiming';
import type { DebugController } from '../runtime/debugController';
import type { GamePhase } from '../worldRuntimeContracts';

export type WorldFrameGamepadInput = typeof NEUTRAL_GAMEPAD_INPUT;
export type WorldFrameProbe = ReturnType<DebugController['getCaptureProbe']>;

export interface WorldFrame {
  now: number;
  rawDtMs: number;
  rawDt: number;
  dt: number;
  timing: FrameTiming;
  curPhase: GamePhase;
  isSimFrozen: boolean;
  eligibleForCapture: boolean;
  captureFrame: boolean;
  probe: WorldFrameProbe | null;
  gamepadInput: WorldFrameGamepadInput;
  playerMs: number;
  propsMs: number;
  skyMs: number;
  skyEndMs: number;
  terrainMs: number;
  vegMs: number;
  minimapMs: number;
  soundscapeMs: number;
  soundscapeSaveMs: number;
  skyTimeLabel: string;
  skyWindStrength: number;
  skyTimeScale: number;
  jumpedThisFrame: boolean;
  shadowUpdateRequested: boolean;
  tr0: number;
  reflected: boolean;
  reflectionEnd: number;
  mainRenderStart: number;
  tr1: number;
  renderMs: number;
  tickCpuMs: number;
  externalWaitMs: number;
}

export function createWorldFrame(): WorldFrame {
  return {
    now: 0,
    rawDtMs: 0,
    rawDt: 0,
    dt: 0,
    timing: null as unknown as FrameTiming,
    curPhase: 'title',
    isSimFrozen: false,
    eligibleForCapture: false,
    captureFrame: false,
    probe: null,
    gamepadInput: NEUTRAL_GAMEPAD_INPUT,
    playerMs: 0,
    propsMs: 0,
    skyMs: 0,
    skyEndMs: 0,
    terrainMs: 0,
    vegMs: 0,
    minimapMs: 0,
    soundscapeMs: 0,
    soundscapeSaveMs: 0,
    skyTimeLabel: '',
    skyWindStrength: 0,
    skyTimeScale: 1,
    jumpedThisFrame: false,
    shadowUpdateRequested: false,
    tr0: 0,
    reflected: false,
    reflectionEnd: 0,
    mainRenderStart: 0,
    tr1: 0,
    renderMs: 0,
    tickCpuMs: 0,
    externalWaitMs: 0,
  };
}
