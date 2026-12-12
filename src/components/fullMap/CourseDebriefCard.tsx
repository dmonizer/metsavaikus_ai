import React from 'react';
import { Award, CheckCircle2, Compass, Flag, RotateCcw, XCircle } from 'lucide-react';
import type { NavigationCourseSnapshot, NavigationDifficulty } from '../../game/navigationCourse';
import { useLanguage } from '../../i18n/i18n';

interface CourseDebriefCardProps {
  course: NavigationCourseSnapshot;
  onAdvanceLeg?: () => void;
  onRetryLeg?: () => void;
  onCheckDebrief?: () => void;
  onDismissDebrief?: () => void;
  onStopCourse?: () => void;
  onChangeDifficulty?: (difficulty: NavigationDifficulty) => void;
}

const DIFF_ORDER: NavigationDifficulty[] = ['easy', 'easy_plus', 'manual'];

function formatDifficultyLabel(diff: NavigationDifficulty, t: (k: never) => string): string {
  if (diff === 'easy') return t('navCourse.diffEasy' as never);
  if (diff === 'easy_plus') return t('navCourse.diffEasyPlus' as never);
  return t('navCourse.diffManual' as never);
}

export const CourseDebriefCard: React.FC<CourseDebriefCardProps> = ({
  course,
  onAdvanceLeg,
  onRetryLeg,
  onCheckDebrief,
  onDismissDebrief,
  onStopCourse,
  onChangeDifficulty,
}) => {
  const { t } = useLanguage();

  if (!course.active) return null;

  const debrief = course.activeDebrief;
  const leg = course.currentLeg;

  if (debrief) {
    const isFinal = debrief.legIndex >= course.totalLegs - 1;
    return (
      <div
        data-testid="course-debrief-card"
        onMouseDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className="absolute bottom-3 left-3 z-20 w-[300px] max-w-[calc(100%-24px)] rounded-lg bg-[#0d1510]/94 border border-[#7fa886]/50 shadow-[0_12px_36px_rgba(0,0,0,0.68)] p-3.5 text-xs text-[#dfeadd] space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-[#f3ebd2]">
            {debrief.punchedTarget ? (
              <CheckCircle2 className="w-4 h-4 text-[#7fe097] shrink-0" />
            ) : (
              <Compass className="w-4 h-4 text-[#6dd8f2] shrink-0" />
            )}
            <span>
              {debrief.punchedTarget
                ? t('navCourse.debriefTitle', {
                    leg: debrief.legIndex + 1,
                    code: debrief.targetCode,
                  })
                : t('navCourse.debriefCheckTitle', { code: debrief.targetCode })}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 font-mono tabular-nums text-[11px]">
          <div className="rounded bg-black/35 border border-white/8 px-2 py-1">
            <div className="text-[9.5px] text-[#92a791]">{t('navCourse.metricStraight')}</div>
            <div className="text-[#eef5ec] font-semibold">{debrief.straightDistanceM} m</div>
          </div>
          <div className="rounded bg-black/35 border border-white/8 px-2 py-1">
            <div className="text-[9.5px] text-[#92a791]">{t('navCourse.metricWalked')}</div>
            <div className="text-[#eef5ec] font-semibold">{debrief.walkedDistanceM} m</div>
          </div>
          <div className="rounded bg-black/35 border border-white/8 px-2 py-1">
            <div className="text-[9.5px] text-[#92a791]">{t('navCourse.metricEfficiency')}</div>
            <div className="text-[#7ee29a] font-semibold">{debrief.routeEfficiencyPct}%</div>
          </div>
          <div className="rounded bg-black/35 border border-white/8 px-2 py-1">
            <div className="text-[9.5px] text-[#92a791]">{t('navCourse.metricMaxDrift')}</div>
            <div className="text-[#f4d48c] font-semibold">{debrief.maxLateralDriftM} m</div>
          </div>
          <div className="rounded bg-black/35 border border-white/8 px-2 py-1">
            <div className="text-[9.5px] text-[#92a791]">{t('navCourse.metricBearingErr')}</div>
            <div className="text-[#e8c682] font-semibold">{debrief.meanBearingErrorDeg}°</div>
          </div>
          <div className="rounded bg-black/35 border border-white/8 px-2 py-1">
            <div className="text-[9.5px] text-[#92a791]">
              {debrief.punchedWrongDecoyCount > 0
                ? t('navCourse.metricDecoys')
                : t('navCourse.metricTime')}
            </div>
            <div
              className={
                debrief.punchedWrongDecoyCount > 0
                  ? 'text-[#f08b78] font-semibold'
                  : 'text-[#dfeadd] font-semibold'
              }
            >
              {debrief.punchedWrongDecoyCount > 0
                ? debrief.punchedWrongDecoyCount
                : `${debrief.elapsedSec.toFixed(0)} s`}
            </div>
          </div>
        </div>

        {debrief.breadcrumbs.some((pt) => Math.abs(pt.strideVeerRad ?? 0) > 0.001) && (
          <p data-testid="stride-drift-feedback" className="text-amber-200 text-[11px]">
            {t('navTraining.driftFeedback', { degrees: Math.round(
              Math.abs(debrief.breadcrumbs.reduce((value, pt) => pt.strideVeerRad ?? value, 0)) * 180 / Math.PI
            ) })}
          </p>
        )}
        <div className="text-[10.5px] text-[#9ab4ab] leading-snug">
          {t('navCourse.debriefTrackHint')}
        </div>

        <div className="flex items-center gap-1.5 pt-0.5">
          {debrief.punchedTarget ? (
            <button
              type="button"
              data-testid="course-debrief-next-btn"
              onClick={onAdvanceLeg}
              className="flex-1 px-2.5 py-1.5 rounded bg-[#2d4e36] hover:bg-[#3a6345] border border-[#72a87d]/60 text-[11px] font-semibold text-[#f3faf2] cursor-pointer"
            >
              {isFinal ? t('navCourse.btnFinishCourse') : t('navCourse.btnNextLeg')}
            </button>
          ) : (
            <button
              type="button"
              data-testid="course-debrief-continue-btn"
              onClick={onDismissDebrief}
              className="flex-1 px-2.5 py-1.5 rounded bg-[#23382b] hover:bg-[#314e3c] border border-[#72a87d]/50 text-[11px] font-semibold text-[#f3faf2] cursor-pointer"
            >
              {t('navCourse.btnContinueLeg')}
            </button>
          )}
          <button
            type="button"
            data-testid="course-debrief-retry-btn"
            onClick={onRetryLeg}
            className="px-2.5 py-1.5 rounded bg-[#18221c] hover:bg-[#243229] border border-white/15 text-[11px] text-[#cfdcd0] inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            {t('navCourse.btnRetryLeg')}
          </button>
        </div>
      </div>
    );
  }

  if (course.completed) {
    return (
      <div
        data-testid="course-completed-card"
        onMouseDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        className="absolute bottom-3 left-3 z-20 w-[280px] rounded-lg bg-[#0d1510]/94 border border-[#89ba91]/55 shadow-[0_12px_36px_rgba(0,0,0,0.68)] p-3.5 text-xs text-[#e3efe1] space-y-2.5"
      >
        <div className="flex items-center gap-2 font-semibold text-[#f5ecd0]">
          <Award className="w-4 h-4 text-[#f0c75e] shrink-0" />
          <span>{t('navCourse.completedBanner', { count: course.totalLegs })}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onRetryLeg}
            className="px-2.5 py-1 rounded bg-[#27402e] hover:bg-[#34543d] border border-[#729e7a]/50 text-[11px] text-[#edf6ec] cursor-pointer"
          >
            {t('navCourse.btnRetryLeg')}
          </button>
          <button
            type="button"
            onClick={onStopCourse}
            className="px-2.5 py-1 rounded bg-[#18221c] hover:bg-[#243229] border border-white/15 text-[11px] text-[#c7d7c6] cursor-pointer"
          >
            {t('navCourse.exitCourseBtn')}
          </button>
        </div>
      </div>
    );
  }

  if (!leg) return null;

  const legTitle = t(`navCourse.legTitle.${leg.id}` as never);
  const legBrief = t(`navCourse.legBrief.${leg.id}` as never, { dist: leg.distanceM });

  return (
    <div
      data-testid="course-briefing-card"
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="absolute bottom-3 left-3 z-20 w-[290px] max-w-[calc(100%-24px)] rounded-lg bg-[#0c130f]/92 border border-white/16 shadow-[0_10px_28px_rgba(0,0,0,0.58)] p-3 text-xs text-[#d9e5d7] space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-[#f5ebd2] min-w-0">
          <Flag className="w-3.5 h-3.5 text-[#ea68b6] shrink-0" />
          <span className="truncate">
            {t('navCourse.cardBriefTitle', {
              leg: leg.index + 1,
              total: course.totalLegs,
              title: legTitle,
            })}
          </span>
        </div>
        {onStopCourse && (
          <button
            type="button"
            onClick={onStopCourse}
            title={t('navCourse.exitCourseBtn')}
            className="text-[#8da18c] hover:text-[#e2ece1] cursor-pointer shrink-0"
          >
            <XCircle className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex items-center justify-between gap-1.5">
        <div className="font-mono text-[10.5px] text-[#f2b3d8]">
          {t('navCourse.cardTargetMeta', {
            code: leg.targetCode,
            dist: leg.distanceM,
            bearing: leg.magneticBearingDeg,
          })}
        </div>
        {onChangeDifficulty && (
          <div className="inline-flex rounded bg-black/45 border border-white/10 p-0.5 gap-0.5 shrink-0">
            {DIFF_ORDER.map((diff) => (
              <button
                key={diff}
                type="button"
                data-testid={`course-diff-${diff}`}
                onClick={() => onChangeDifficulty(diff)}
                className={`px-1.5 py-0.5 rounded text-[9.5px] cursor-pointer ${
                  course.difficulty === diff
                    ? 'bg-[#314c38] text-[#eff7ee]'
                    : 'text-[#8ea18d] hover:text-[#dce7da]'
                }`}
              >
                {formatDifficultyLabel(diff, t)}
              </button>
            ))}
          </div>
        )}
      </div>

      <p className="text-[11px] text-[#b4c6b2] leading-snug">{legBrief}</p>

      {course.difficulty === 'manual' && (
        <div
          data-testid="course-manual-clue"
          className="rounded bg-[#1a221d] border border-[#f2b3d8]/30 px-2 py-1.5 font-mono text-[10.5px] text-[#f4d7a0]"
        >
          {t('navCourse.cardManualClue', {
            grid: leg.targetGridRef,
            trueDeg: leg.trueBearingDeg,
            magDeg: leg.magneticBearingDeg,
            dist: leg.distanceM,
          })}
        </div>
      )}

      {leg.unknownStart && leg.resectionLandmarks.length > 0 && (
        <div className="rounded bg-[#141f22] border border-[#6cb8ce]/30 px-2 py-1.5 space-y-0.5 text-[10px]">
          <div className="font-semibold text-[#9ed9eb]">{t('navCourse.cardResectionHeader')}</div>
          {leg.resectionLandmarks.map((lm) => (
            <div key={lm.name} className="font-mono text-[#c8e4ec]">
              {t('navCourse.cardResectionItem', {
                name: lm.name,
                deg: lm.magneticBearingFromStartDeg,
                dist: lm.distanceM,
              })}
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          data-testid="course-check-debrief-btn"
          onClick={onCheckDebrief}
          className="flex-1 px-2.5 py-1 rounded bg-[#1b2c22] hover:bg-[#273f31] border border-[#729e7a]/45 text-[10.5px] font-medium text-[#dceadd] cursor-pointer"
        >
          {t('navCourse.checkDebriefBtn')}
        </button>
      </div>
    </div>
  );
};
