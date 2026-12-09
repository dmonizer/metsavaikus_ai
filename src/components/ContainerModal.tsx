import React, { useEffect, useRef } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Hand, Package, X } from 'lucide-react';
import type { ContainerSnapshot } from '../game/containerState';
import {
  getBottleWeightKg,
  ITEM_CATALOG,
  type InventoryState,
  type ItemId,
} from '../game/itemCatalog';
import { getItemName, getWaterQualityShort, useLanguage } from '../i18n/i18n';
import { HoldActionButton } from './HoldActionButton';
import { ItemArtwork } from './ItemArtwork';
import { LanguageSwitcher } from './LanguageSwitcher';

const CONTAINER_TRANSFER_HOLD_MS = 850;

interface ContainerModalProps {
  container: ContainerSnapshot;
  inventory: InventoryState;
  controllerConnected: boolean;
  onTakeStack: (itemId: ItemId, qty: number) => void;
  onStoreStack: (itemId: ItemId, qty: number) => void;
  onTakeBottle: (uid: string) => void;
  onStoreBottle: (uid: string) => void;
  onLootAll: () => void;
  onCarryCrate: () => void;
  onClose: () => void;
}

const rowBtnClass =
  'rounded border border-white/12 bg-[#1a2920] hover:bg-[#273d30] px-2.5 py-1 text-[11px] font-medium text-[#e4efe2] disabled:opacity-35 enabled:cursor-pointer flex items-center gap-1';

export const ContainerModal: React.FC<ContainerModalProps> = ({
  container,
  inventory,
  controllerConnected,
  onTakeStack,
  onStoreStack,
  onTakeBottle,
  onStoreBottle,
  onLootAll,
  onCarryCrate,
  onClose,
}) => {
  const { lang, t } = useLanguage();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const containerStacks = Object.entries(container.stacks).filter(
    (entry): entry is [ItemId, number] => Boolean(entry[1] && entry[1] > 0)
  );
  const packStacks = Object.entries(inventory.stacks).filter(
    (entry): entry is [ItemId, number] => Boolean(entry[1] && entry[1] > 0)
  );
  const remainingCap = Math.max(0, container.capacityKg - container.contentsMassKg);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.contains(document.activeElement)) return;
    const preferred =
      dialog.querySelector<HTMLButtonElement>('[data-hold-action]:not(:disabled)') ??
      dialog.querySelector<HTMLButtonElement>('button:not(:disabled)');
    preferred?.focus({ preventScroll: true });
  }, [container, inventory]);

  return (
    <div
      ref={dialogRef}
      data-testid="container-modal"
      role="dialog"
      aria-modal="true"
      aria-label={t('container.ariaLabel')}
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#070b09]/76 p-4 md:p-6"
    >
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-[#0e1511] border border-white/12 rounded-lg overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
        <header className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-[#ecf3e8] flex items-center gap-2">
              <Package className="w-4 h-4 text-[#d6a26d]" />
              {container.label}
            </h2>
            <div className="text-[11px] font-mono tabular-nums text-[#95aa94] mt-0.5">
              {t('container.massSummary', {
                total: container.totalMassKg.toFixed(2),
                empty: container.emptyMassKg.toFixed(2),
                contents: container.contentsMassKg.toFixed(2),
                cap: container.capacityKg.toFixed(0),
              })}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            <HoldActionButton
              holdMs={0}
              onAction={onClose}
              kbShortcut="Esc"
              gamepadAction="menuBack"
              aria-label={t('container.closeAria')}
              className="h-8 px-2 flex items-center justify-center gap-1.5 rounded bg-[#16211a] hover:bg-[#223227] border border-white/10 text-[#d0ddd0] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </HoldActionButton>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/10">
          <section data-gamepad-column="container" className="p-4 flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9db49d]">
              {t('container.contentsTitle')}
            </h3>
            {containerStacks.length === 0 && container.bottles.length === 0 ? (
              <p className="text-xs text-[#7e917e] py-6 text-center">{t('container.emptyHint')}</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {containerStacks.map(([itemId, qty]) => {
                  const unitKg = ITEM_CATALOG[itemId].weightKg;
                  return (
                    <li
                      key={itemId}
                      className="flex items-center justify-between gap-2 rounded border border-white/8 bg-[#121c16] px-2.5 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ItemArtwork itemId={itemId} className="w-8 h-8 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#eaf2e8] truncate">
                            {getItemName(itemId, lang)}{' '}
                            <span className="font-mono text-[#d6c294]">×{qty}</span>
                          </div>
                          <div className="text-[10px] font-mono text-[#8da38c]">
                            {(unitKg * qty).toFixed(2)} kg
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <HoldActionButton
                          holdMs={CONTAINER_TRANSFER_HOLD_MS}
                          onAction={() => onTakeStack(itemId, 1)}
                          className={rowBtnClass}
                        >
                          <ArrowDownToLine className="w-3 h-3" />
                          {t('container.takeOne')}
                        </HoldActionButton>
                        {qty > 1 && (
                          <HoldActionButton
                            onAction={() => onTakeStack(itemId, qty)}
                            className={rowBtnClass}
                          >
                            {t('container.takeAllItem')}
                          </HoldActionButton>
                        )}
                      </div>
                    </li>
                  );
                })}
                {container.bottles.map((b) => (
                  <li
                    key={b.uid}
                    className="flex items-center justify-between gap-2 rounded border border-white/8 bg-[#121c16] px-2.5 py-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ItemArtwork itemId={b.itemId} className="w-8 h-8 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#eaf2e8] truncate">
                          {getItemName(b.itemId, lang)}
                        </div>
                        <div className="text-[10px] font-mono text-[#8fb4c2]">
                          {b.waterLiters.toFixed(2)} L · {getWaterQualityShort(b.waterQuality, lang)} ·{' '}
                          {getBottleWeightKg(b).toFixed(2)} kg
                        </div>
                      </div>
                    </div>
                    <HoldActionButton
                      holdMs={CONTAINER_TRANSFER_HOLD_MS}
                      onAction={() => onTakeBottle(b.uid)}
                      className={rowBtnClass}
                    >
                      <ArrowDownToLine className="w-3 h-3" />
                      {t('container.takeOne')}
                    </HoldActionButton>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section data-gamepad-column="pack" className="p-4 flex flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9db49d]">
              {t('container.packTitle')}
            </h3>
            {packStacks.length === 0 && inventory.bottles.length === 0 ? (
              <p className="text-xs text-[#7e917e] py-6 text-center">{t('container.packEmpty')}</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {packStacks.map(([itemId, qty]) => {
                  const unitKg = ITEM_CATALOG[itemId].weightKg;
                  const canFit = unitKg <= remainingCap + 1e-4;
                  return (
                    <li
                      key={itemId}
                      className="flex items-center justify-between gap-2 rounded border border-white/8 bg-[#121c16] px-2.5 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ItemArtwork itemId={itemId} className="w-8 h-8 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#eaf2e8] truncate">
                            {getItemName(itemId, lang)}{' '}
                            <span className="font-mono text-[#d6c294]">×{qty}</span>
                          </div>
                          <div className="text-[10px] font-mono text-[#8da38c]">
                            {unitKg.toFixed(2)} kg
                          </div>
                        </div>
                      </div>
                      <HoldActionButton
                        holdMs={CONTAINER_TRANSFER_HOLD_MS}
                        disabled={!canFit}
                        onAction={() => onStoreStack(itemId, 1)}
                        className={rowBtnClass}
                      >
                        <ArrowUpFromLine className="w-3 h-3" />
                        {t('container.storeOne')}
                      </HoldActionButton>
                    </li>
                  );
                })}
                {inventory.bottles.map((b) => {
                  const wKg = getBottleWeightKg(b);
                  const canFit = wKg <= remainingCap + 1e-4;
                  return (
                    <li
                      key={b.uid}
                      className="flex items-center justify-between gap-2 rounded border border-white/8 bg-[#121c16] px-2.5 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ItemArtwork itemId={b.itemId} className="w-8 h-8 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#eaf2e8] truncate">
                            {getItemName(b.itemId, lang)}
                          </div>
                          <div className="text-[10px] font-mono text-[#8fb4c2]">
                            {b.waterLiters.toFixed(2)} L · {getWaterQualityShort(b.waterQuality, lang)} ·{' '}
                            {wKg.toFixed(2)} kg
                          </div>
                        </div>
                      </div>
                      <HoldActionButton
                        holdMs={CONTAINER_TRANSFER_HOLD_MS}
                        disabled={!canFit}
                        onAction={() => onStoreBottle(b.uid)}
                        className={rowBtnClass}
                      >
                        <ArrowUpFromLine className="w-3 h-3" />
                        {t('container.storeOne')}
                      </HoldActionButton>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <footer className="px-5 py-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <HoldActionButton
            data-testid="container-carry-btn"
            onAction={onCarryCrate}
            className="rounded border border-[#6c8f73] bg-[#2a4230] hover:bg-[#37563e] px-3.5 py-1.5 text-xs font-semibold text-[#eef5ec] flex items-center gap-1.5 cursor-pointer"
          >
            <Hand className="w-3.5 h-3.5" />
            {t('container.carryCrate')}
          </HoldActionButton>
          {controllerConnected && (
            <span className="text-[11px] font-mono text-[#9db49d]">
              {t('container.controllerHint')}
            </span>
          )}
          <HoldActionButton
            data-testid="container-loot-all-btn"
            disabled={container.isEmpty}
            onAction={onLootAll}
            className="rounded border border-[#72997a] bg-[#3b5a42] hover:bg-[#4b7254] px-3.5 py-1.5 text-xs font-semibold text-[#f4f7f2] disabled:opacity-40 enabled:cursor-pointer"
          >
            {t('container.lootAll')}
          </HoldActionButton>
        </footer>
      </div>
    </div>
  );
};
