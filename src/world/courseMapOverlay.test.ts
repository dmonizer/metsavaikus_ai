import assert from 'node:assert/strict';
import test from 'node:test';
import { computeLegDebrief } from '../game/navigationCourse';
import { generateNavigationCourse } from '../game/navigationCourseGenerator';
import { setActiveWorldSeed } from './terrainMath';
import { drawCourseMapOverlay } from './minimapMath/courseMapOverlay';

interface CanvasSpy {
  labels: string[];
  arcs: number;
  beginPaths: number;
  lineTos: number;
}

function createMockCtx(): { ctx: CanvasRenderingContext2D; spy: CanvasSpy } {
  const spy: CanvasSpy = { labels: [], arcs: 0, beginPaths: 0, lineTos: 0 };
  const ctx = {
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {},
    restore() {},
    setLineDash() {},
    beginPath() {
      spy.beginPaths += 1;
    },
    closePath() {},
    moveTo() {},
    lineTo() {
      spy.lineTos += 1;
    },
    arc() {
      spy.arcs += 1;
    },
    stroke() {},
    fill() {},
    fillRect() {},
    measureText(text: string) {
      return { width: text.length * 6 };
    },
    fillText(text: string) {
      spy.labels.push(text);
    },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, spy };
}

test('drawCourseMapOverlay renders according to Easy, Easy+, Manual, and Debrief modes', () => {
  const bp = setActiveWorldSeed(2026);
  const legs = generateNavigationCourse(bp);
  const project = (wx: number, wz: number) => ({ sx: 400 + wx * 0.1, sy: 400 + wz * 0.1 });

  const manual = createMockCtx();
  drawCourseMapOverlay(
    manual.ctx,
    { difficulty: 'manual', activeLegIndex: 0, legs, debrief: null },
    project
  );
  assert.equal(manual.spy.beginPaths, 0);
  assert.equal(manual.spy.labels.length, 0);

  const easyPlus = createMockCtx();
  drawCourseMapOverlay(
    easyPlus.ctx,
    { difficulty: 'easy_plus', activeLegIndex: 1, legs, debrief: null },
    project
  );
  assert.deepEqual(easyPlus.spy.labels, [`2 · #${legs[1].targetCode}`]);

  const lastIdx = legs.length - 1;
  const easyPlusLast = createMockCtx();
  drawCourseMapOverlay(
    easyPlusLast.ctx,
    { difficulty: 'easy_plus', activeLegIndex: lastIdx, legs, debrief: null },
    project
  );
  assert.deepEqual(easyPlusLast.spy.labels, [`${lastIdx + 1} · #${legs[lastIdx].targetCode}`]);
  assert.equal(easyPlusLast.spy.lineTos, 0);

  const easy = createMockCtx();
  drawCourseMapOverlay(
    easy.ctx,
    { difficulty: 'easy', activeLegIndex: 0, legs, debrief: null },
    project
  );
  assert.equal(easy.spy.labels.length, legs.length);

  const debrief = computeLegDebrief(
    legs[0],
    [
      { x: legs[0].startX, z: legs[0].startZ, tSec: 0 },
      { x: (legs[0].startX + legs[0].targetX) * 0.5 + 20, z: (legs[0].startZ + legs[0].targetZ) * 0.5, tSec: 12 },
      { x: legs[0].targetX, z: legs[0].targetZ, tSec: 25 },
    ],
    0,
    0,
    25,
    true
  );
  const debriefCtx = createMockCtx();
  drawCourseMapOverlay(
    debriefCtx.ctx,
    { difficulty: 'manual', activeLegIndex: 0, legs, debrief },
    project
  );
  assert.deepEqual(debriefCtx.spy.labels, [`1 · #${legs[0].targetCode}`]);
  assert.ok(debriefCtx.spy.lineTos >= 5);
});
