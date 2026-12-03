import type { InventoryState } from '../../game/itemCatalog';
import { refillBottlesFromSource, type WaterRefillSource } from '../../game/survivalEngine';
import type { SimulatorSoundscape } from '../../world/soundscapeAdapter';
import type { SoundEngine } from '../../world/soundEngine';

interface RefillDependencies {
  getInventory: () => InventoryState;
  getSimClockMs: () => number;
  onToast: (message: string) => void;
  onFinishInventoryChange: () => void;
  sound: SoundEngine;
  soundscape: SimulatorSoundscape;
}

export function refillPlayerBottle(
  deps: RefillDependencies,
  source: WaterRefillSource,
  { x, y, z }: { x: number; y: number; z: number }
): void {
  const result = refillBottlesFromSource(deps.getInventory(), source);
  deps.onToast(result.message);
  if (!result.refilledCount) return;
  const { uid, itemId, waterLiters, waterQuality } = result.bottle;
  deps.soundscape.engine.emitEvent({
    type: 'player.water.refill',
    origin: 'player',
    simulationTimestamp: deps.getSimClockMs(),
    position: { x, y, z },
    payload: { source, bottleUid: uid, itemId, waterLiters, waterQuality },
  });
  deps.sound.playFootstep('water');
  deps.onFinishInventoryChange();
}
