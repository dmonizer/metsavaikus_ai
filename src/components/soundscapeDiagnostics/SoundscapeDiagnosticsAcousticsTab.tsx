import React from 'react';
import type { DiagnosticsSnapshot } from '../../soundscape/types';

export interface SoundscapeDiagnosticsAcousticsTabProps {
  snapshot: DiagnosticsSnapshot;
}

export const SoundscapeDiagnosticsAcousticsTab: React.FC<SoundscapeDiagnosticsAcousticsTabProps> = ({
  snapshot,
}) => (
  <>
    <div className="rounded bg-[#111914] border border-white/10 p-3">
      <div className="text-[10px] uppercase tracking-wider text-[#95ab94] mb-2">
        Environmental Acoustics
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
        <div>
          <div className="text-[#839782]">Profile</div>
          <div className="text-[#e6efe4]">{snapshot.acoustics.profileId}</div>
        </div>
        <div>
          <div className="text-[#839782]">Enclosure / Roof</div>
          <div className="text-[#e6efe4] tabular-nums">
            {snapshot.acoustics.enclosure.toFixed(2)} /{' '}
            {snapshot.acoustics.roofCoverage.toFixed(2)}
          </div>
        </div>
        <div>
          <div className="text-[#839782]">Portal Openness</div>
          <div className="text-[#e6efe4] tabular-nums">
            {snapshot.acoustics.portalOpenness.toFixed(2)}
          </div>
        </div>
        <div>
          <div className="text-[#839782]">Exterior Gain / LPF</div>
          <div className="text-[#e6efe4] tabular-nums">
            {snapshot.acoustics.exteriorGain.toFixed(2)} ·{' '}
            {Math.round(snapshot.acoustics.exteriorLowpassHz)}Hz
          </div>
        </div>
      </div>
      {snapshot.unsupportedBackendFeatures.length > 0 && (
        <div className="mt-2 pt-2 border-t border-white/10 text-[11px] text-[#dfb86c]">
          Unsupported backend features:{' '}
          {snapshot.unsupportedBackendFeatures.join(', ')}
        </div>
      )}
    </div>

    <div className="rounded bg-[#111914] border border-white/10 p-3">
      <div className="text-[10px] uppercase tracking-wider text-[#95ab94] mb-2">
        Active Disturbances ({snapshot.disturbances.length})
      </div>
      {snapshot.disturbances.length === 0 ? (
        <div className="text-[#7c907b] font-mono text-[11px]">
          No active disturbance suppressions
        </div>
      ) : (
        <div className="space-y-2 font-mono text-[11px]">
          {snapshot.disturbances.map((d) => (
            <div
              key={d.instanceId}
              className="p-2 rounded bg-[#0c130f] border border-white/8"
            >
              <div className="flex justify-between text-[#f0d090]">
                <span>{d.profileId}</span>
                <span className="tabular-nums">
                  {d.distanceFromListenerM.toFixed(1)}m / {d.radiusM}m (att{' '}
                  {d.attenuationAtListener.toFixed(2)})
                </span>
              </div>
              <div className="mt-1 space-y-0.5 text-[10px] text-[#a6baa5]">
                {d.effects.map((ef) => (
                  <div key={ef.target} className="flex justify-between">
                    <span>{ef.target}</span>
                    <span className="tabular-nums">
                      gain×{ef.currentGainMult.toFixed(2)} ·{' '}
                      {ef.blockingNewEvents ? 'blocking' : 'recovering'} · delay{' '}
                      {ef.remainingRecoveryDelaySimSec.toFixed(1)}s / fade{' '}
                      {ef.remainingRecoveryFadeSimSec.toFixed(1)}s
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>

    <div className="rounded bg-[#111914] border border-white/10 p-3">
      <div className="text-[10px] uppercase tracking-wider text-[#95ab94] mb-2">
        Recent Event Trace ({snapshot.recentEvents.length})
      </div>
      <div className="space-y-1 font-mono text-[10.5px]">
        {snapshot.recentEvents.length === 0 ? (
          <div className="text-[#7c907b]">No events dispatched yet</div>
        ) : (
          [...snapshot.recentEvents].reverse().map((ev) => (
            <div
              key={ev.id}
              className="flex items-center justify-between gap-2 py-0.5 border-b border-white/5"
            >
              <span className="text-[#d9e7d7]">{ev.type}</span>
              <span className="text-[#8ca18b]">
                {ev.origin} · d{ev.chainDepth}
                {ev.correlationId ? ` · ${ev.correlationId.slice(0, 14)}` : ''}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  </>
);
