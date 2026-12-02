import { createSeededRandom as seededRand } from '../seededRandom';

export function paintPineNeedleCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sprucePatternCanvas: CanvasImageSource
): void {
  ctx.clearRect(0, 0, w, h);
  const spPat = ctx.createPattern(sprucePatternCanvas, 'repeat')!;

  const drawPineQuad = (q: number, ox: number, oy: number) => {
    const rand = seededRand(302 + q * 43);
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox + 6, oy + 6, 500, 500);
    ctx.clip();
    ctx.translate(ox, oy);

    const branches: Array<[number, number, number, number, number, number]> =
      q === 0
        ? [
            [256, 492, 246, 174, 11, 22],
            [252, 368, 78, 176, 7.5, -24],
            [250, 336, 434, 168, 7.5, 24],
            [158, 272, 74, 270, 5.2, -12],
            [354, 254, 444, 266, 5.2, 12],
            [248, 228, 166, 98, 5.0, -14],
            [248, 220, 352, 102, 5.0, 14],
          ]
        : q === 1
          ? [
              [256, 492, 270, 152, 9.5, -26],
              [260, 352, 96, 144, 6.5, -22],
              [262, 310, 424, 142, 6.5, 20],
              [178, 242, 124, 90, 4.5, -14],
              [348, 224, 396, 92, 4.5, 14],
            ]
          : q === 2
            ? [
                [256, 490, 212, 166, 10.5, 34],
                [236, 362, 76, 210, 7.2, -18],
                [232, 304, 412, 192, 6.8, 28],
                [154, 282, 102, 134, 4.8, -16],
                [324, 242, 404, 112, 4.6, 14],
              ]
            : [
                [256, 488, 256, 142, 9.0, 12],
                [256, 356, 118, 178, 6.4, -18],
                [256, 346, 396, 172, 6.4, 18],
                [256, 256, 162, 96, 5.2, -12],
                [256, 252, 354, 98, 5.2, 12],
              ];

    const tipCenters: Array<{ x: number; y: number; outer: boolean }> = [];
    ctx.lineCap = 'round';
    for (const [x0, y0, x1, y1, lw, bend] of branches) {
      const cpx = (x0 + x1) * 0.5 + bend;
      const cpy = (y0 + y1) * 0.5;
      ctx.strokeStyle = '#5c3822';
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cpx, cpy, x1, y1);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(182,102,56,0.52)';
      ctx.lineWidth = lw * 0.42;
      ctx.beginPath();
      ctx.moveTo(x0, y0 - lw * 0.16);
      ctx.quadraticCurveTo(cpx, cpy - lw * 0.16, x1, y1 - lw * 0.16);
      ctx.stroke();

      for (let s = 0; s < 7; s++) {
        const t = 0.35 + (s / 6) * 0.65;
        const omt = 1 - t;
        const px = omt * omt * x0 + 2 * omt * t * cpx + t * t * x1;
        const py = omt * omt * y0 + 2 * omt * t * cpy + t * t * y1;
        tipCenters.push({ x: px, y: py, outer: t > 0.68 || py < 190 });
      }
    }

    const clusterCount = q === 3 ? 114 : q === 1 ? 86 : 98;
    for (let c = 0; c < clusterCount; c++) {
      const anchor = tipCenters[Math.floor(rand() * tipCenters.length)];
      const spread = 14 + rand() * 48;
      const ang = rand() * Math.PI * 2;
      const cx = anchor.x + Math.cos(ang) * spread;
      const cy = anchor.y + Math.sin(ang) * spread * 0.86;
      if (cx < 26 || cx > 486 || cy < 24 || cy > 468) continue;

      const needles = 22 + Math.floor(rand() * 8);
      for (let n = 0; n < needles; n++) {
        const na = (n / needles) * Math.PI * 2 + rand() * 0.25;
        const nLen = 22 + rand() * 24;
        ctx.strokeStyle = spPat;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(na) * nLen, cy + Math.sin(na) * nLen);
        ctx.stroke();

        ctx.strokeStyle = !anchor.outer
          ? 'rgba(26,54,30,0.34)'
          : rand() > 0.36
            ? 'rgba(136,174,88,0.40)'
            : 'rgba(66,112,68,0.34)';
        ctx.lineWidth = 1.7;
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  drawPineQuad(0, 0, 0);
  drawPineQuad(1, 512, 0);
  drawPineQuad(2, 0, 512);
  drawPineQuad(3, 512, 512);
}

export function paintSpruceBoughCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sprucePatternCanvas: CanvasImageSource
): void {
  ctx.clearRect(0, 0, w, h);
  const spPat = ctx.createPattern(sprucePatternCanvas, 'repeat')!;

  const drawNeedleShoot = (
    rand: () => number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    needleLen: number,
    twigW: number,
    tipBright: boolean,
    hangFringe: boolean,
    darkCore = false
  ) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const px = -uy;
    const py = ux;

    ctx.strokeStyle = darkCore ? 'rgba(18, 36, 16, 0.92)' : 'rgba(28, 52, 22, 0.88)';
    ctx.lineWidth = Math.max(twigW * 2.2, needleLen * 0.72);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + dx * 0.88, y0 + dy * 0.88);
    ctx.stroke();

    ctx.strokeStyle = '#3b2619';
    ctx.lineWidth = twigW * 0.82;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + dx * 0.82, y0 + dy * 0.82);
    ctx.stroke();

    const stepPx = 3.9;
    const steps = Math.max(5, Math.floor(dist / stepPx));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const bx = x0 + dx * t;
      const by = y0 + dy * t;
      const taper = 0.72 + 0.48 * Math.sin(t * Math.PI * 0.88);
      const nL = needleLen * taper * (0.82 + rand() * 0.42);
      for (const side of [-1, 1]) {
        const forward = 0.56 + rand() * 0.30;
        const spread = 0.78 + rand() * 0.28;
        const nx = bx + (ux * forward + px * side * spread) * nL;
        let ny = by + (uy * forward + py * side * spread) * nL;
        if (hangFringe && (side === 1 || rand() < 0.35)) {
          ny += nL * (0.48 + rand() * 0.56);
        }
        ctx.strokeStyle = spPat;
        ctx.lineWidth = 3.2 + (1 - t) * 1.15;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(nx, ny);
        ctx.stroke();

        ctx.strokeStyle = darkCore
          ? 'rgba(16,34,15,0.58)'
          : tipBright && t > 0.62
            ? 'rgba(128,174,68,0.52)'
            : t > 0.52
              ? 'rgba(84,132,46,0.44)'
              : t < 0.28
                ? 'rgba(18,38,16,0.54)'
                : 'rgba(38,72,28,0.38)';
        ctx.lineWidth = 2.0;
        ctx.stroke();
      }
    }
  };

  const drawInnerCoreCushion = (
    rand: () => number,
    widthScale: number,
    topY: number,
    bottomY: number
  ) => {
    const rows = 15;
    for (let r = 0; r < rows; r++) {
      const prog = r / (rows - 1);
      const y = bottomY - prog * (bottomY - topY);
      const halfSpan =
        (32 + Math.pow(Math.sin(Math.min(1, prog * 0.94 + 0.06) * Math.PI), 0.72) * 116) * widthScale;
      const tuftCount = Math.max(3, Math.round(halfSpan / 22));
      for (let k = 0; k < tuftCount; k++) {
        const u = tuftCount === 1 ? 0 : (k / (tuftCount - 1)) * 2 - 1;
        const cx = 256 + u * halfSpan * (0.72 + rand() * 0.35);
        const cy = y + (rand() - 0.5) * 20;
        const rx = (22 + rand() * 20) * widthScale * (1 - prog * 0.32);
        const ry = 18 + rand() * 16;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((rand() - 0.5) * 0.9);
        ctx.fillStyle = spPat;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle =
          Math.abs(u) < 0.45
            ? 'rgba(15, 33, 14, 0.56)'
            : prog > 0.65
              ? 'rgba(54, 92, 34, 0.34)'
              : 'rgba(26, 52, 20, 0.44)';
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.92, ry * 0.92, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  };

  const drawSpruceQuad = (q: number, ox: number, oy: number) => {
    const rand = seededRand(303 + q * 53);
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox + 6, oy + 6, 500, 500);
    ctx.clip();
    ctx.translate(ox, oy);
    ctx.lineCap = 'round';

    if (q === 3) {
      drawInnerCoreCushion(rand, 0.68, 76, 476);
      drawNeedleShoot(rand, 256, 496, 256, 16, 23, 6.8, true, false);

      const whorls = [
        { y: 468, len: 212, rise: 108 },
        { y: 416, len: 196, rise: 112 },
        { y: 360, len: 174, rise: 108 },
        { y: 304, len: 148, rise: 100 },
        { y: 248, len: 122, rise: 92 },
        { y: 194, len: 94, rise: 82 },
        { y: 142, len: 68, rise: 68 },
        { y: 92, len: 42, rise: 52 },
      ];
      for (const wh of whorls) {
        for (const side of [-1, 1]) {
          const jitterLen = wh.len * (0.86 + rand() * 0.24);
          const ex = 256 + side * jitterLen;
          const ey = wh.y - wh.rise * (0.86 + rand() * 0.24);
          drawNeedleShoot(rand, 256, wh.y, ex, ey, 19.5, 4.0, true, false);
          if (wh.len > 75) {
            for (let sub = 0; sub < 2; sub++) {
              const st = 0.34 + sub * 0.34;
              const mx = 256 + side * jitterLen * st;
              const my = wh.y - wh.rise * st;
              drawNeedleShoot(
                rand,
                mx,
                my,
                mx + side * jitterLen * (0.38 - sub * 0.08),
                my - wh.rise * (0.28 - sub * 0.06) + (sub === 0 ? 18 : -8),
                15.5,
                2.8,
                true,
                false
              );
            }
          }
        }
      }
      ctx.restore();
      return;
    }

    const widthScale = q === 0 ? 1.14 : q === 1 ? 1.04 : 0.94;
    const hangFringe = q === 0 || q === 1;
    const brightTips = q === 2 || q === 1;

    drawInnerCoreCushion(rand, widthScale * 0.92, 64, 476);

    const backYs = [466, 412, 358, 304, 250, 196, 144, 96];
    for (let p = 0; p < backYs.length; p++) {
      const y = backYs[p] + (rand() - 0.5) * 14;
      const prog = (470 - y) / 410;
      const profile = Math.pow(Math.sin(Math.min(1, prog * 0.93 + 0.07) * Math.PI), 0.68);
      for (const side of [-1, 1]) {
        const span = (56 + profile * 165) * widthScale * (0.82 + rand() * 0.34);
        const rise = (q === 2 ? 58 : 34) * (0.6 + prog * 0.45) + rand() * 18;
        const ex = Math.max(18, Math.min(494, 256 + side * span));
        const ey = Math.max(20, y - rise);
        drawNeedleShoot(rand, 256, y, ex, ey, 20, 4.4, false, hangFringe, true);
      }
    }

    drawNeedleShoot(rand, 256, 496, 256, 22, 20.5, q === 0 ? 7.6 : 6.4, brightTips, false);

    const plumeCount = q === 0 ? 13 : q === 1 ? 12 : 11;
    for (let p = 0; p < plumeCount; p++) {
      const frac = p / (plumeCount - 1);
      const y = 472 - frac * 408 + (rand() - 0.5) * 12;
      const prog = (476 - y) / 416;
      const profile = Math.pow(Math.sin(Math.min(1, prog * 0.92 + 0.08) * Math.PI), 0.66);

      for (const side of [-1, 1]) {
        const asym = 0.78 + rand() * 0.42;
        const span = (58 + profile * 176) * widthScale * asym;
        const rise = (q === 2 ? 72 : q === 1 ? 52 : 34) * (0.62 + prog * 0.45) + rand() * 22;
        const ex = Math.max(16, Math.min(496, 256 + side * span));
        const ey = Math.max(18, y - rise);

        drawNeedleShoot(
          rand,
          256,
          y,
          ex,
          ey,
          q === 2 ? 18.5 : 21.0,
          4.2,
          brightTips,
          hangFringe
        );

        if (span > 68) {
          for (let sub = 0; sub < 3; sub++) {
            const st = 0.28 + sub * 0.26;
            const sx = 256 + (ex - 256) * st;
            const sy = y + (ey - y) * st;
            const subLen = span * (0.46 - sub * 0.08) * (0.8 + rand() * 0.36);
            const isHanging = sub !== 1;
            const sEx = Math.max(14, Math.min(498, sx + side * subLen * (isHanging ? 0.64 : 0.76)));
            const sEy = Math.max(
              18,
              Math.min(492, sy + (isHanging ? (hangFringe ? 38 + rand() * 18 : 18) : -subLen * 0.64))
            );
            drawNeedleShoot(
              rand,
              sx,
              sy,
              sEx,
              sEy,
              16.0,
              2.8,
              brightTips || sub === 2,
              hangFringe && isHanging
            );
          }
        }
      }
    }
    ctx.restore();
  };

  drawSpruceQuad(0, 0, 0);
  drawSpruceQuad(1, 512, 0);
  drawSpruceQuad(2, 0, 512);
  drawSpruceQuad(3, 512, 512);
}