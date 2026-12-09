import { addItemToInventory, CAMPFIRE_WOOD_COST, ITEM_CATALOG, MUSHROOM_TO_ITEM_ID } from '../../../game/itemCatalog';
import { MUSHROOM_SPECIES_INFO } from '../../../game/gameLogic';
import { refillPlayerBottle } from '../refillPlayerBottle';
import { getItemName, getMushroomCopy, t } from '../../../i18n/i18n';
import { getEntryName } from './interactionControllerLabels';
import type { InteractionActionHost } from './interactionControllerTypes';

export const handleInteractionPrimaryAction = (host: InteractionActionHost): void => {
  const { player, sound, getPropsCtx, getInventory, getSurvival } = host.deps;
  const propsCtx = getPropsCtx();
  const inventory = getInventory();
  const survival = getSurvival();

  if (player.carrying) {
    player.dropCarried(1.5);
    sound.playImpact(0.4);
    return;
  }
  host.updateInteractionHover();
  if (!host.hoveredObj) {
    if (host.hoveredStreamBoulder && propsCtx) {
      if (host.hoveredStreamBoulder.mobility === 'carry_kick') {
        const promoted = propsCtx.promoteStreamBoulder(host.hoveredStreamBoulder.instanceIndex);
        if (promoted) {
          player.carrying = promoted;
          host.hoveredStreamBoulder = null;
          host.lastPromptKey = '';
          host.deps.onPromptChange(null);
          host.deps.onCarryChange(t('hud.carrying', { name: getEntryName(promoted) }));
          sound.playImpact(0.35);
        }
      } else {
        host.deps.onToast(t('prop.streamBoulderDesc'));
      }
      return;
    }
    if (!host.hoveredDeadfall && host.canRefillBogWater && inventory.bottles.length > 0) {
      refillPlayerBottle(host.deps, 'bog_lake', player.pos);
    }
    return;
  }

  if (host.hoveredObj.gatherable && propsCtx) {
    const gatheredSpecies = propsCtx.gatherMushroom(host.hoveredObj);
    if (gatheredSpecies) {
      const meta = MUSHROOM_SPECIES_INFO[gatheredSpecies];
      const localizedName = getMushroomCopy(gatheredSpecies).name;
      addItemToInventory(inventory, MUSHROOM_TO_ITEM_ID[gatheredSpecies], 1);
      host.deps.onGatherMushroom(gatheredSpecies);
      if (meta.edibility === 'poisonous') {
        host.deps.onToast(t('toast.gatherPoisonous', { name: localizedName }));
      } else if (meta.edibility === 'inedible') {
        host.deps.onToast(t('toast.gatherInedible', { name: localizedName }));
      } else {
        host.deps.onToast(t('toast.gatherEdible', { name: localizedName }));
      }
      host.hoveredObj = null;
      host.lastPromptKey = '';
      host.deps.onPromptChange(null);
      host.deps.onFinishInventoryChange();
    }
    return;
  }

  if (host.hoveredObj.pickupItemId && propsCtx) {
    const preservedBottle = host.hoveredObj.droppedBottle;
    const pickedId = propsCtx.collectPickupItem(host.hoveredObj);
    if (pickedId) {
      if (preservedBottle) {
        inventory.bottles.push({
          ...preservedBottle,
          uid: `b${inventory.nextBottleUid++}`,
        });
      } else {
        addItemToInventory(inventory, pickedId, 1);
      }
      host.deps.onFinishInventoryChange(() => {
        const woodCount = inventory.stacks.firewood ?? 0;
        const totalKg = survival.backpackWeightKg.toFixed(2);
        const readyHint =
          pickedId === 'firewood' && woodCount >= CAMPFIRE_WOOD_COST
            ? t('toast.packedWoodReady')
            : pickedId === 'firewood'
              ? t('toast.packedWoodCount', { have: woodCount, need: CAMPFIRE_WOOD_COST })
              : '';
        host.deps.onToast(
          t('toast.packedItem', {
            name: getItemName(pickedId),
            unitKg: ITEM_CATALOG[pickedId].weightKg.toFixed(2),
            totalKg,
            hint: readyHint,
          })
        );
        host.hoveredObj = null;
        host.lastPromptKey = '';
        host.deps.onPromptChange(null);
      });
    }
    return;
  }

  if (host.hoveredObj.container && host.hoveredObj.onUse) {
    host.hoveredObj.onUse();
  } else if (host.hoveredObj.carryable) {
    player.carrying = host.hoveredObj;
    host.deps.onCarryChange(t('hud.carrying', { name: getEntryName(host.hoveredObj) }));
    sound.playImpact(0.35);
  } else if (host.hoveredObj.onUse) {
    host.hoveredObj.onUse();
  }
};
