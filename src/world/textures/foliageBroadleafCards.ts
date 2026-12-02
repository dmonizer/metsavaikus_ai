import { createSeededRandom as seededRand } from '../seededRandom';

export function paintBirchLeafCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  leafPatternCanvas: CanvasImageSource
): void {
  ctx.clearRect(0, 0, w, h);
  const leafPat = ctx.createPattern(leafPatternCanvas, 'repeat')!;

  const drawBirchLeaf = (
    cx: number,
    cy: number,
    leafLen: number,
    leafWid: number,
    rot: number,
    shadeMode: 'inner' | 'mid' | 'sun'
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = leafPat;
    ctx.beginPath();
    ctx.moveTo(0, -leafLen * 0.62);
    ctx.quadraticCurveTo(leafWid * 0.52, -leafLen * 0.14, leafWid * 0.46, leafLen * 0.18);
    ctx.quadraticCurveTo(leafWid * 0.24, leafLen * 0.5, 0, leafLen * 0.54);
    ctx.quadraticCurveTo(-leafWid * 0.24, leafLen * 0.5, -leafWid * 0.46, leafLen * 0.18);
    ctx.quadraticCurveTo(-leafWid * 0.52, -leafLen * 0.14, 0, -leafLen * 0.62);
    ctx.fill();

    ctx.fillStyle =
      shadeMode === 'sun'
        ? 'rgba(182,218,86,0.36)'
        : shadeMode === 'mid'
          ? 'rgba(98,144,44,0.22)'
          : 'rgba(26,56,20,0.36)';
    ctx.fill();

    ctx.strokeStyle = shadeMode === 'sun' ? 'rgba(214,240,126,0.38)' : 'rgba(162,196,86,0.22)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(0, -leafLen * 0.46);
    ctx.lineTo(0, leafLen * 0.44);
    ctx.stroke();
    ctx.restore();
  };

  const drawBirchQuad = (q: number, ox: number, oy: number) => {
    const rand = seededRand(301 + q * 37);
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox + 6, oy + 6, 500, 500);
    ctx.clip();
    ctx.translate(ox, oy);

    ctx.strokeStyle = '#382a1e';
    ctx.lineCap = 'round';
    const twigs: Array<[number, number, number, number, number, number]> =
      q === 0
        ? [
            [256, 496, 256, 62, 5.2, -16],
            [256, 420, 108, 178, 3.6, -42],
            [256, 398, 404, 184, 3.6, 42],
            [162, 272, 62, 344, 2.2, -32],
            [350, 266, 452, 336, 2.2, 32],
            [256, 260, 128, 92, 2.6, -24],
            [256, 240, 386, 98, 2.6, 24],
            [190, 168, 98, 210, 1.8, -18],
            [322, 162, 418, 206, 1.8, 18],
          ]
        : q === 1
          ? [
              [256, 498, 248, 56, 5.6, 20],
              [256, 426, 76, 160, 3.8, -28],
              [256, 404, 434, 150, 3.8, 28],
              [252, 284, 96, 74, 3.0, -18],
              [252, 262, 412, 78, 3.0, 18],
              [164, 290, 54, 248, 2.3, -15],
              [348, 278, 460, 246, 2.3, 15],
            ]
          : q === 2
            ? [
                [256, 498, 264, 46, 6.2, -14],
                [256, 430, 82, 194, 4.2, -26],
                [256, 412, 426, 198, 4.2, 24],
                [258, 316, 86, 102, 3.4, -22],
                [258, 292, 422, 106, 3.4, 22],
                [260, 194, 146, 58, 2.5, -14],
                [260, 186, 372, 62, 2.5, 14],
                [156, 274, 60, 304, 2.2, -16],
                [352, 270, 452, 298, 2.2, 16],
              ]
            : [
                [256, 498, 256, 34, 4.8, 10],
                [256, 416, 134, 138, 3.2, -18],
                [256, 394, 378, 134, 3.2, 18],
                [256, 272, 148, 62, 2.6, -12],
                [256, 256, 366, 66, 2.6, 12],
                [194, 242, 92, 182, 2.0, -14],
                [318, 236, 420, 178, 2.0, 14],
              ];

    const twigPoints: Array<{ x: number; y: number; dx: number; dy: number }> = [];
    for (const [x0, y0, x1, y1, lw, bend] of twigs) {
      const cpx = (x0 + x1) * 0.5 + bend;
      const cpy = (y0 + y1) * 0.5;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cpx, cpy, x1, y1);
      ctx.stroke();

      const steps = 11;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const omt = 1 - t;
        const px = omt * omt * x0 + 2 * omt * t * cpx + t * t * x1;
        const py = omt * omt * y0 + 2 * omt * t * cpy + t * t * y1;
        const dx = 2 * omt * (cpx - x0) + 2 * t * (x1 - cpx);
        const dy = 2 * omt * (cpy - y0) + 2 * t * (y1 - cpy);
        twigPoints.push({ x: px, y: py, dx, dy });
      }
    }

    const leafCount = q === 2 ? 290 : q === 3 ? 210 : 245;
    for (let i = 0; i < leafCount; i++) {
      const anchor = twigPoints[Math.floor(rand() * twigPoints.length)];
      const spread = (q === 2 ? 44 : 36) * (0.25 + rand() * 0.85);
      const ang = rand() * Math.PI * 2;
      const cx = anchor.x + Math.cos(ang) * spread;
      const cy = anchor.y + Math.sin(ang) * spread;
      if (cx < 22 || cx > 490 || cy < 20 || cy > 488) continue;

      const distFromCenter = Math.hypot(cx - 256, cy - 248);
      const leafLen = (q === 0 ? 15 : 17) + rand() * 17;
      const leafWid = leafLen * (0.68 + rand() * 0.22);
      const twigAng = Math.atan2(anchor.dy, anchor.dx) + Math.PI * 0.5;
      const rot = twigAng + (rand() - 0.5) * 1.45;
      const shadeMode: 'inner' | 'mid' | 'sun' =
        distFromCenter < 98 && rand() > 0.3
          ? 'inner'
          : distFromCenter > 138 || cy < 150
            ? rand() > 0.3
              ? 'sun'
              : 'mid'
            : 'mid';

      drawBirchLeaf(cx, cy, leafLen, leafWid, rot, shadeMode);
    }

    ctx.restore();
  };

  drawBirchQuad(0, 0, 0);
  drawBirchQuad(1, 512, 0);
  drawBirchQuad(2, 0, 512);
  drawBirchQuad(3, 512, 512);
}

export function paintBushLeafCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  leafPatternCanvas: CanvasImageSource
): void {
  const rand = seededRand(309);
  ctx.clearRect(0, 0, w, h);
  const leafPat = ctx.createPattern(leafPatternCanvas, 'repeat')!;
  ctx.strokeStyle = '#34271c';
  ctx.lineCap = 'round';
  for (let b = 0; b < 9; b++) {
    const bx = 256 + (b - 4) * 52 + (rand() - 0.5) * 20;
    ctx.lineWidth = 5.0;
    ctx.beginPath();
    ctx.moveTo(256, 502);
    ctx.quadraticCurveTo((256 + bx) * 0.5, 330, bx, 86 + rand() * 88);
    ctx.stroke();
  }
  for (let i = 0; i < 340; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = Math.pow(rand(), 0.52) * 224;
    const cx = 256 + Math.cos(ang) * rad;
    const cy = 268 + Math.sin(ang) * rad * 0.86;
    if (cx < 20 || cx > w - 20 || cy < 24 || cy > h - 20) continue;
    const leafLen = 26 + rand() * 26;
    const leafWid = leafLen * 0.78;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang + (rand() - 0.5) * 1.1);
    ctx.fillStyle = leafPat;
    ctx.beginPath();
    ctx.moveTo(0, -leafLen * 0.52);
    ctx.quadraticCurveTo(leafWid * 0.88, 0, 0, leafLen * 0.56);
    ctx.quadraticCurveTo(-leafWid * 0.88, 0, 0, -leafLen * 0.52);
    ctx.fill();
    ctx.fillStyle =
      rad < 115
        ? 'rgba(20,42,14,0.42)'
        : rand() > 0.45
          ? 'rgba(132,172,54,0.24)'
          : 'rgba(42,74,26,0.22)';
    ctx.fill();
    ctx.restore();
  }
}