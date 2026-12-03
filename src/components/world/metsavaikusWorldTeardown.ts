import { saveSoundscapeSnapshotToStorage } from '../../world/soundscapeAdapter';
import { showHoldFeedback } from '../holdFeedback';
import type { WorldRuntime } from './metsavaikusWorldRuntime';
import type { WorldFrameLoop } from './metsavaikusWorldFrame';

export function disposeWorldRuntime(runtime: WorldRuntime, frameLoop: WorldFrameLoop): void {
  if (runtime.cleanedUp) return;
  runtime.cleanedUp = true;
  showHoldFeedback(runtime.hudRefs.minimapHoldEl.current, 0);

  runtime.asyncInitHandle?.cancel();
  runtime.unsubscribeLang();
  runtime.unsubscribeSoundEvents();
  frameLoop.stop();

  runtime.input.dispose();

  runtime.terrainMgr?.dispose();
  runtime.terrainMgr = null;
  runtime.vegetation?.dispose();
  runtime.vegetation = null;
  runtime.weatherSky.dispose();
  runtime.propsCtx?.dispose();
  runtime.propsCtx = null;
  runtime.waterSimDebug?.dispose();
  runtime.waterSimDebug = null;
  runtime.waterSplashVfx?.dispose();
  runtime.waterSplashVfx = null;
  runtime.streamBaseFlow?.dispose();
  runtime.streamBaseFlow = null;
  runtime.waterSim?.dispose();
  runtime.waterSim = null;
  runtime.minimap?.dispose();
  runtime.minimap = null;
  runtime.textures?.dispose();
  runtime.textures = null;
  runtime.envTarget?.dispose();
  runtime.envTarget = null;
  if (runtime.worldInitReady) {
    saveSoundscapeSnapshotToStorage(runtime.worldSeed, runtime.soundscape.engine);
  }
  runtime.sound.dispose();
  runtime.debugCtrl.interactiveProbe?.finish();
  runtime.debugCtrl.replayProbe?.finish();
  runtime.debugCtrl.replayProbe = null;
  runtime.renderer.dispose();
  void runtime.computeEngine;
  runtime.computeEngine = null;

  if (runtime.actionsRef.current === runtime.instanceActions) {
    runtime.actionsRef.current = null;
  }
  const win = window as unknown as {
    __metsavaikusDebug?: unknown;
    dumpMetsavaikusPerf?: unknown;
  };
  if (win.__metsavaikusDebug === runtime.instanceDebugApi) {
    delete win.__metsavaikusDebug;
  }
  if (win.dumpMetsavaikusPerf === runtime.dumpPerfFn) {
    delete win.dumpMetsavaikusPerf;
  }

  if (runtime.renderer.domElement.parentNode === runtime.mountEl) {
    runtime.mountEl.removeChild(runtime.renderer.domElement);
  }
}
