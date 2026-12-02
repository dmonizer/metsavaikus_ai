import type { SchedulableAudioParam } from './types';

export function scheduleGainTarget(
  param: SchedulableAudioParam,
  target: number,
  now: number,
  timeConstant: number
): void {
  if (typeof param.cancelAndHoldAtTime === 'function') {
    param.cancelAndHoldAtTime(now);
  } else {
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
  }
  param.setTargetAtTime(target, now, timeConstant);
}
