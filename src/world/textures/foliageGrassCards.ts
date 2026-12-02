import { createSeededRandom as seededRand } from '../seededRandom';

export function paintGrassClumpCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  grassPatternCanvas: CanvasImageSource
): void {
  const rand = seededRand(317);
  ctx.clearRect(0, 0, w, h);
  const gPat = ctx.createPattern(grassPatternCanvas, 'repeat')!;

  for (let i = 0; i < 48; i++) {
    const bx = w * 0.06 + (i / 47) * (w * 0.88) + (rand() - 0.5) * 20;
    const by = h - 1 - rand() * 8;
    const bh = 85 + rand() * 145;
    const lean = (bx - w * 0.5) * 0.55 + (rand() - 0.5) * 115;
    const bw = 6.5 + rand() * 6.5;
    const cpx = bx + lean * 0.45;
    const cpy = by - bh * 0.6;
    const tx = Math.max(6, Math.min(w - 6, bx + lean));
    const ty = Math.max(24, by - bh);

    ctx.beginPath();
    ctx.moveTo(bx - bw * 0.5, by);
    ctx.quadraticCurveTo(cpx - bw * 0.25, cpy, tx, ty);
    ctx.quadraticCurveTo(cpx + bw * 0.25, cpy, bx + bw * 0.5, by);
    ctx.closePath();
    ctx.fillStyle = gPat;
    ctx.fill();

    const shade = ctx.createLinearGradient(bx, by, tx, ty);
    shade.addColorStop(0, 'rgba(22,38,14,0.62)');
    shade.addColorStop(0.55, 'rgba(54,88,28,0.28)');
    shade.addColorStop(1, 'rgba(118,156,56,0.34)');
    ctx.fillStyle = shade;
    ctx.fill();
  }

  for (let i = 0; i < 116; i++) {
    const u = (i + rand()) / 116;
    const spread = u * 0.72 + rand() * 0.28;
    const bx = w * 0.08 + spread * (w * 0.84) + (rand() - 0.5) * 24;
    const edgeFrac = Math.abs(bx - w * 0.5) / (w * 0.46);
    const by = h - 2 - edgeFrac * edgeFrac * 14;
    const bh = (150 + rand() * 320) * (1.0 - edgeFrac * 0.14);
    const lean = (bx - w * 0.5) * 0.62 + (rand() - 0.5) * 165;
    const bw = 3.6 + rand() * 5.2;
    const isDryStraw = rand() < 0.15;
    const isBrightTip = rand() < 0.5;

    const cpx = bx + lean * 0.44;
    const cpy = by - bh * 0.58;
    const tx = Math.max(8, Math.min(w - 8, bx + lean));
    const ty = Math.max(10, by - bh);

    ctx.beginPath();
    ctx.moveTo(bx - bw * 0.46, by);
    ctx.quadraticCurveTo(cpx - bw * 0.22, cpy, tx, ty);
    ctx.quadraticCurveTo(cpx + bw * 0.22, cpy, bx + bw * 0.46, by);
    ctx.closePath();

    ctx.fillStyle = gPat;
    ctx.fill();

    const shade = ctx.createLinearGradient(bx, by, tx, ty);
    if (isDryStraw) {
      shade.addColorStop(0, 'rgba(34,40,18,0.52)');
      shade.addColorStop(0.55, 'rgba(138,130,64,0.42)');
      shade.addColorStop(1, 'rgba(196,178,94,0.58)');
    } else if (isBrightTip) {
      shade.addColorStop(0, 'rgba(26,46,18,0.48)');
      shade.addColorStop(0.52, 'rgba(84,126,42,0.18)');
      shade.addColorStop(1, 'rgba(164,198,74,0.44)');
    } else {
      shade.addColorStop(0, 'rgba(24,42,16,0.5)');
      shade.addColorStop(0.6, 'rgba(52,88,28,0.22)');
      shade.addColorStop(1, 'rgba(116,154,54,0.32)');
    }
    ctx.fillStyle = shade;
    ctx.fill();
  }

  for (let i = 0; i < 32; i++) {
    const cx = 36 + rand() * (w - 72);
    const cy = h - 24 - rand() * 165;
    const r = 9 + rand() * 11;
    for (let l = 0; l < 3; l++) {
      const a = (l / 3) * Math.PI * 2 + rand() * 0.5;
      ctx.fillStyle = rand() > 0.4 ? 'rgba(92,136,44,0.9)' : 'rgba(60,98,28,0.92)';
      ctx.beginPath();
      ctx.ellipse(
        cx + Math.cos(a) * r * 0.75,
        cy + Math.sin(a) * r * 0.6,
        r * 0.68,
        r * 0.5,
        a,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }

  for (let i = 0; i < 9; i++) {
    const sx = 64 + rand() * (w - 128);
    const sy = 44 + rand() * 145;
    ctx.strokeStyle = 'rgba(186,174,106,0.84)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(sx, h - 8);
    ctx.quadraticCurveTo(sx + (rand() - 0.5) * 44, (h + sy) * 0.5, sx + (rand() - 0.5) * 65, sy);
    ctx.stroke();
    const tipX = sx + (rand() - 0.5) * 42;
    for (let k = 0; k < 6; k++) {
      ctx.fillStyle = 'rgba(208,194,122,0.88)';
      ctx.beginPath();
      ctx.ellipse(tipX + (rand() - 0.5) * 14, sy + k * 7, 3.2, 5.5, (rand() - 0.5) * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function paintShortGrassCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  grassPatternCanvas: CanvasImageSource
): void {
  const rand = seededRand(329);
  ctx.clearRect(0, 0, w, h);
  const gPat = ctx.createPattern(grassPatternCanvas, 'repeat')!;

  for (let i = 0; i < 64; i++) {
    const u = (i + rand()) / 64;
    const cx = w * 0.09 + u * (w * 0.82);
    const edge = Math.abs(cx - w * 0.5) / (w * 0.44);
    const cy = h - 4 - rand() * 44 * (1 - edge * 0.45);
    const rx = (22 + rand() * 26) * (1 - edge * 0.25);
    const ry = (14 + rand() * 22) * (1 - edge * 0.25);
    ctx.fillStyle = gPat;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, (rand() - 0.5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rand() > 0.45 ? 'rgba(56,92,28,0.46)' : 'rgba(34,62,18,0.54)';
    ctx.fill();
  }

  for (let i = 0; i < 150; i++) {
    const u = (i + rand()) / 150;
    const bx = w * 0.08 + u * (w * 0.84) + (rand() - 0.5) * 20;
    const edgeFrac = Math.abs(bx - w * 0.5) / (w * 0.44);
    const by = h - 2 - edgeFrac * edgeFrac * 18;
    const bh = (115 + rand() * 255) * (1.0 - edgeFrac * 0.34);
    const lean = (bx - w * 0.5) * 0.72 + (rand() - 0.5) * 150;
    const bw = 3.8 + rand() * 4.8;
    const cpx = bx + lean * 0.46;
    const cpy = by - bh * 0.62;
    const tx = Math.max(10, Math.min(w - 10, bx + lean));
    const ty = Math.max(26, by - bh);

    ctx.beginPath();
    ctx.moveTo(bx - bw * 0.5, by);
    ctx.quadraticCurveTo(cpx - bw * 0.22, cpy, tx, ty);
    ctx.quadraticCurveTo(cpx + bw * 0.22, cpy, bx + bw * 0.5, by);
    ctx.closePath();

    ctx.fillStyle = gPat;
    ctx.fill();

    const shade = ctx.createLinearGradient(bx, by, tx, ty);
    if (rand() < 0.14) {
      shade.addColorStop(0, 'rgba(38,52,20,0.5)');
      shade.addColorStop(0.55, 'rgba(116,134,54,0.34)');
      shade.addColorStop(1, 'rgba(176,184,84,0.48)');
    } else if (rand() < 0.55) {
      shade.addColorStop(0, 'rgba(26,50,16,0.48)');
      shade.addColorStop(0.5, 'rgba(76,120,38,0.22)');
      shade.addColorStop(1, 'rgba(148,186,66,0.42)');
    } else {
      shade.addColorStop(0, 'rgba(24,44,16,0.52)');
      shade.addColorStop(0.6, 'rgba(54,94,30,0.24)');
      shade.addColorStop(1, 'rgba(112,152,50,0.36)');
    }
    ctx.fillStyle = shade;
    ctx.fill();
  }

  for (let i = 0; i < 48; i++) {
    const cx = 42 + rand() * (w - 84);
    const cy = h - 22 - rand() * 210;
    const r = 8.5 + rand() * 11.5;
    for (let l = 0; l < 3; l++) {
      const a = (l / 3) * Math.PI * 2 + rand() * 0.6;
      ctx.fillStyle =
        rand() > 0.45
          ? 'rgba(98,144,44,0.92)'
          : rand() > 0.4
            ? 'rgba(66,108,30,0.94)'
            : 'rgba(124,164,54,0.88)';
      ctx.beginPath();
      ctx.ellipse(
        cx + Math.cos(a) * r * 0.72,
        cy + Math.sin(a) * r * 0.56,
        r * 0.66,
        r * 0.48,
        a,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }
}