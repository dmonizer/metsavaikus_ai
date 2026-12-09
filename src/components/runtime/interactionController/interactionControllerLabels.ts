import { buildInteractionPrompt, InteractionPromptData } from '../../../game/gameLogic';
import { t } from '../../../i18n/i18n';
import { getActiveBlueprint } from '../../../world/terrainMath';
import type { InteractiveEntry } from '../../../world/architectureAndProps';
import type { DeadfallLogTarget } from '../../../world/foliageFactory';
import type { StreamBoulderHoverTarget } from '../../../world/streamBoulderPromotion';

export const getEntryName = (entry: InteractiveEntry): string =>
  entry.getName ? entry.getName() : entry.name;
export const getEntryDesc = (entry: InteractiveEntry): string =>
  entry.getDesc ? entry.getDesc() : entry.desc;
export const getEntryPickupLabel = (entry: InteractiveEntry): string | undefined =>
  entry.getPickupLabel ? entry.getPickupLabel() : entry.pickupLabel;
export const getEntrySecondaryActionLabel = (entry: InteractiveEntry): string | undefined =>
  entry.getSecondaryActionLabel ? entry.getSecondaryActionLabel() : undefined;

export interface HoverPromptInput {
  hoveredObj: InteractiveEntry | null;
  hoveredStreamBoulder: StreamBoulderHoverTarget | null;
  hoveredDeadfall: DeadfallLogTarget | null;
  canRefillBogWater: boolean;
  bottleCount: number;
  playerX: number;
  playerZ: number;
}

export const buildHoverPrompt = (input: HoverPromptInput): InteractionPromptData | null => {
  const {
    hoveredObj,
    hoveredStreamBoulder,
    hoveredDeadfall,
    canRefillBogWater,
    bottleCount,
    playerX,
    playerZ,
  } = input;

  let nextPrompt: InteractionPromptData | null = null;
  if (hoveredObj) {
    const isContainer = Boolean(hoveredObj.container);
    nextPrompt = buildInteractionPrompt(
      {
        name: getEntryName(hoveredObj),
        desc: getEntryDesc(hoveredObj),
        gatherable: hoveredObj.gatherable,
        carryable: isContainer ? false : hoveredObj.carryable,
        kickable: hoveredObj.kickable,
        breakable: hoveredObj.breakable,
        pickupLabel: isContainer ? t('prop.openContainerAction') : getEntryPickupLabel(hoveredObj),
        secondaryActionLabel: getEntrySecondaryActionLabel(hoveredObj),
        hasUse: !!hoveredObj.onUse,
      },
      false
    );
  } else if (hoveredStreamBoulder) {
    const isCarry = hoveredStreamBoulder.mobility === 'carry_kick';
    nextPrompt = buildInteractionPrompt(
      {
        name: isCarry ? t('prop.streamCobbleName') : t('prop.streamBoulderName'),
        desc: isCarry ? t('prop.streamCobbleDesc') : t('prop.streamBoulderDesc'),
        carryable: isCarry,
        kickable: true,
      },
      false
    );
  } else if (hoveredDeadfall) {
    nextPrompt = {
      title: t('prompt.fallenLogTitle'),
      actionsText:
        hoveredDeadfall.kicksRemaining <= 1
          ? t('prompt.fallenLogShatter')
          : t('prompt.fallenLogBreak'),
    };
  } else if (canRefillBogWater && bottleCount > 0) {
    const bp = getActiveBlueprint();
    const nearestStream = bp.streams.find((st) =>
      st.points.some((pt) => Math.hypot(pt.x - playerX, pt.z - playerZ) < 6.5)
    );
    const nearestLake = !nearestStream
      ? bp.lakes.find((lk) => Math.hypot(lk.x - playerX, lk.z - playerZ) < Math.max(lk.rx, lk.rz) * 1.35 + 8)
      : undefined;
    nextPrompt = {
      title: nearestStream
        ? `${nearestStream.name} (Forest Stream)`
        : nearestLake
          ? `${nearestLake.name} (Forest Lake)`
          : t('prompt.bogWaterTitle'),
      actionsText: t('prompt.bogWaterAction'),
    };
  }

  return nextPrompt;
};
