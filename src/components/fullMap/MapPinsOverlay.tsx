import React, { useEffect, useRef } from 'react';
import { Crosshair, MapPin as MapPinIcon, Navigation, Pencil, Trash2, X } from 'lucide-react';
import { formatCardinalDirection } from '../../world/minimapMath';
import { useLanguage } from '../../i18n/i18n';
import { HoldActionButton } from '../HoldActionButton';
import type { MapPin, MapPinsState } from '../worldRuntimeContracts';

export interface PinDraft {
  mode: 'create' | 'edit';
  pinId?: string;
  x: number;
  z: number;
  sx: number;
  sy: number;
  label: string;
}

interface MapPinsOverlayProps {
  pinsOpen: boolean;
  pinsState: MapPinsState;
  hasLivePos: boolean;
  playerX: number;
  playerZ: number;
  draft: PinDraft | null;
  containerW: number;
  containerH: number;
  onDraftLabelChange: (label: string) => void;
  onSubmitDraft: () => void;
  onCancelDraft: () => void;
  onStartRenamePin: (pin: MapPin, sx: number, sy: number) => void;
  onSelectPin: (id: string | null) => void;
  onDeletePin: (id: string) => void;
  onCenterOnPin: (pin: MapPin) => void;
  onAddPinAtSpot: () => void;
  onClosePanel: () => void;
}

function formatPinDistanceAndBearing(
  pin: MapPin,
  playerX: number,
  playerZ: number
): string {
  const dx = pin.x - playerX;
  const dz = pin.z - playerZ;
  const distM = Math.round(Math.hypot(dx, dz));
  const headingDeg = (Math.atan2(dx, -dz) * 180) / Math.PI;
  const dir = formatCardinalDirection(headingDeg);
  return `${distM} m · ${dir}`;
}

export const MapPinsOverlay: React.FC<MapPinsOverlayProps> = ({
  pinsOpen,
  pinsState,
  hasLivePos,
  playerX,
  playerZ,
  draft,
  containerW,
  containerH,
  onDraftLabelChange,
  onSubmitDraft,
  onCancelDraft,
  onStartRenamePin,
  onSelectPin,
  onDeletePin,
  onCenterOnPin,
  onAddPinAtSpot,
  onClosePanel,
}) => {
  const { t } = useLanguage();
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (draft) {
      const id = window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 0);
      return () => window.clearTimeout(id);
    }
  }, [draft?.mode, draft?.pinId, draft?.x, draft?.z]);

  const activePin = pinsState.activePinId
    ? pinsState.pins.find((p) => p.id === pinsState.activePinId) ?? null
    : null;

  const popoverLeft = draft
    ? Math.max(12, Math.min(Math.max(12, containerW - 244), draft.sx + 12))
    : 12;
  const popoverTop = draft
    ? Math.max(12, Math.min(Math.max(12, containerH - 138), draft.sy - 20))
    : 12;

  return (
    <>
      {activePin && !pinsOpen && (
        <div
          data-testid="full-map-active-pin-banner"
          className="absolute top-3 left-3 z-10 flex items-center gap-2 rounded-md bg-[#111914]/92 border border-[#f4b942]/45 px-2.5 py-1.5 text-xs text-[#fde4a6] shadow-lg"
        >
          <Navigation className="w-3.5 h-3.5 text-[#f4b942] shrink-0" />
          <span className="font-medium truncate max-w-[180px]">
            {t('fullMap.pins.navigatingTo', { label: activePin.label })}
          </span>
          {hasLivePos && (
            <span className="font-mono text-[11px] text-[#e6cf95] tabular-nums">
              {formatPinDistanceAndBearing(activePin, playerX, playerZ)}
            </span>
          )}
          <HoldActionButton
            holdMs={0}
            data-testid="full-map-clear-active-pin"
            onAction={() => onSelectPin(null)}
            aria-label={t('fullMap.pins.stopNav')}
            className="ml-1 px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] text-[#f5e7c2] cursor-pointer"
          >
            {t('fullMap.pins.stopNav')}
          </HoldActionButton>
        </div>
      )}

      {pinsOpen && (
        <div
          data-testid="full-map-pins-panel"
          className="absolute top-3 left-3 z-10 w-64 max-h-[calc(100%-24px)] flex flex-col rounded-lg bg-[#0c130f]/94 border border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.65)] overflow-hidden"
        >
          <div className="flex items-center justify-between px-3 py-2 border-b border-white/10">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#e8efe7]">
              <MapPinIcon className="w-3.5 h-3.5 text-[#f4b942]" />
              <span>{t('fullMap.pins.title')}</span>
            </div>
            <button
              type="button"
              onClick={onClosePanel}
              aria-label={t('fullMap.closeAria')}
              className="p-0.5 rounded text-[#9cb09b] hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-2 border-b border-white/10">
            <HoldActionButton
              holdMs={0}
              data-testid="full-map-add-pin-btn"
              onAction={onAddPinAtSpot}
              className="w-full h-7 px-2.5 flex items-center justify-center gap-1.5 rounded bg-[#1b2921] hover:bg-[#273a2f] border border-[#6c9273]/35 text-[11px] font-medium text-[#e4efe3] cursor-pointer"
            >
              <MapPinIcon className="w-3 h-3 text-[#f4b942]" />
              {hasLivePos ? t('fullMap.pins.addPlayer') : t('fullMap.pins.addCenter')}
            </HoldActionButton>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1">
            {pinsState.pins.length === 0 ? (
              <p className="px-2 py-3 text-[11px] leading-snug text-[#8fa38e]">
                {t('fullMap.pins.empty')}
              </p>
            ) : (
              pinsState.pins.map((pin) => {
                const isActive = pin.id === pinsState.activePinId;
                return (
                  <div
                    key={pin.id}
                    data-testid={`full-map-pin-item-${pin.id}`}
                    className={`flex items-center gap-1.5 rounded px-2 py-1.5 border text-xs transition-colors ${
                      isActive
                        ? 'bg-[#2a2212]/90 border-[#f4b942]/55 text-[#fde4a6]'
                        : 'bg-[#131d17]/80 border-white/8 text-[#d4dfd3] hover:bg-[#1a2820]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectPin(isActive ? null : pin.id)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="font-medium truncate">{pin.label}</div>
                      {hasLivePos && (
                        <div className="text-[10px] font-mono text-[#9bb09a] tabular-nums">
                          {formatPinDistanceAndBearing(pin, playerX, playerZ)}
                        </div>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onCenterOnPin(pin)}
                      aria-label={t('fullMap.pins.centerOnPinAria')}
                      title={t('fullMap.pins.centerOnPinAria')}
                      className="p-1 rounded hover:bg-white/10 text-[#adc0ac] hover:text-white cursor-pointer"
                    >
                      <Crosshair className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartRenamePin(pin, 280, 140)}
                      aria-label={t('fullMap.pins.renameAria')}
                      title={t('fullMap.pins.renameAria')}
                      className="p-1 rounded hover:bg-white/10 text-[#adc0ac] hover:text-white cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      data-testid={`full-map-delete-pin-${pin.id}`}
                      onClick={() => onDeletePin(pin.id)}
                      aria-label={t('fullMap.pins.deleteAria')}
                      title={t('fullMap.pins.deleteAria')}
                      className="p-1 rounded hover:bg-[#492222]/80 text-[#c9918b] hover:text-[#ffb4ab] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {draft && (
        <div
          data-testid="full-map-pin-popover"
          style={{ left: popoverLeft, top: popoverTop }}
          className="absolute z-20 w-[232px] rounded-lg bg-[#0d1510]/96 border border-[#f4b942]/45 shadow-[0_14px_34px_rgba(0,0,0,0.75)] p-2.5"
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold text-[#f3e3be]">
              {draft.mode === 'create' ? t('fullMap.pins.newTitle') : t('fullMap.pins.editTitle')}
            </span>
            <button
              type="button"
              onClick={onCancelDraft}
              aria-label={t('fullMap.pins.cancel')}
              className="p-0.5 rounded text-[#9cb09b] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSubmitDraft();
            }}
            className="space-y-2"
          >
            <input
              ref={inputRef}
              type="text"
              data-testid="full-map-pin-label-input"
              maxLength={32}
              value={draft.label}
              onChange={(e) => onDraftLabelChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  onCancelDraft();
                }
              }}
              placeholder={t('fullMap.pins.labelPlaceholder')}
              className="w-full h-7 px-2 rounded bg-[#070b09] border border-white/15 focus:border-[#f4b942]/70 focus:outline-none text-xs text-[#eef4ed] placeholder:text-[#6f806e]"
            />
            <div className="flex items-center justify-end gap-1.5">
              {draft.mode === 'edit' && draft.pinId && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectPin(
                        pinsState.activePinId === draft.pinId ? null : draft.pinId!
                      );
                      onCancelDraft();
                    }}
                    className="h-7 px-2 rounded bg-[#18241d] hover:bg-[#223329] border border-white/10 text-[11px] text-[#dfe8de] cursor-pointer"
                  >
                    {pinsState.activePinId === draft.pinId
                      ? t('fullMap.pins.stopNav')
                      : t('fullMap.pins.navigate')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeletePin(draft.pinId!);
                      onCancelDraft();
                    }}
                    aria-label={t('fullMap.pins.deleteAria')}
                    className="h-7 px-2 rounded bg-[#2b1616] hover:bg-[#411f1f] border border-[#b8635d]/40 text-[11px] text-[#f4b8b2] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </>
              )}
              <button
                type="submit"
                data-testid="full-map-pin-submit"
                className="h-7 px-2.5 rounded bg-[#2d3b20] hover:bg-[#3b4e29] border border-[#f4b942]/50 text-[11px] font-medium text-[#f8e7bc] cursor-pointer"
              >
                {draft.mode === 'create' ? t('fullMap.pins.save') : t('fullMap.pins.update')}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
