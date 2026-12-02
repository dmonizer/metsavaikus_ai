import type * as THREE from 'three';
import { createSeededRandom as seededRand } from '../seededRandom';
import type { TextureFactoryScope } from './textureUtils';

export type { FoliageCardTextures } from './foliageCardTextures';
export { createFoliageCardTextures } from './foliageCardTextures';

export interface BarkTextures {
  birchBark: THREE.CanvasTexture;
  birchBarkBase: THREE.CanvasTexture;
  birchNormal: THREE.CanvasTexture;
  pineBark: THREE.CanvasTexture;
  pineBarkUpper: THREE.CanvasTexture;
  pineNormal: THREE.CanvasTexture;
  spruceBark: THREE.CanvasTexture;
  spruceNormal: THREE.CanvasTexture;
}

export function createBarkTextures(
  scope: TextureFactoryScope,
  imgPineBark: HTMLImageElement
): BarkTextures {
  const { aniso, makeCanvasTex, makeSobelNormalTex } = scope;

  // 1. High-Res Silver Birch Bark
  const birchBark = makeCanvasTex(
    1024,
    1024,
    (ctx, w, h) => {
      const rand = seededRand(101);
      const baseGrad = ctx.createLinearGradient(0, 0, w, 0);
      baseGrad.addColorStop(0, '#dad4c8');
      baseGrad.addColorStop(0.26, '#ebe7de');
      baseGrad.addColorStop(0.54, '#e3ded3');
      baseGrad.addColorStop(0.82, '#ebe6dc');
      baseGrad.addColorStop(1, '#dad4c8');
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 65; i++) {
        const x = rand() * w;
        const sw = 18 + rand() * 58;
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(255,253,247,0.16)' : 'rgba(138,130,116,0.11)';
        ctx.fillRect(x, 0, sw, h);
      }

      for (let i = 0; i < 480; i++) {
        const y = rand() * h;
        const x = rand() * w;
        const bw = 34 + rand() * 165;
        const bh = 2 + rand() * 11;
        const tone = rand();
        ctx.fillStyle =
          tone > 0.62
            ? 'rgba(255,252,245,0.42)'
            : tone > 0.34
              ? 'rgba(164,152,134,0.22)'
              : 'rgba(196,162,128,0.20)';
        ctx.fillRect(x, y, bw, bh);
        if (x + bw > w) ctx.fillRect(x - w, y, bw, bh);
      }

      for (let i = 0; i < 780; i++) {
        const y = rand() * h;
        const x = rand() * w;
        const lw = 12 + rand() * 78;
        const lh = 1.4 + rand() * 4.4;
        const dark = rand() > 0.24;
        ctx.fillStyle = dark ? 'rgba(34,31,27,0.84)' : 'rgba(92,84,74,0.58)';
        const rot = (rand() - 0.5) * 0.06;
        for (const ox of [0, -w, w]) {
          if (x + ox + lw < 0 || x + ox - lw > w) continue;
          ctx.beginPath();
          ctx.ellipse(x + ox, y, lw * 0.5, lh * 0.5, rot, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      for (let i = 0; i < 24; i++) {
        const cx = rand() * w;
        const cy = rand() * h;
        const span = 22 + rand() * 44;
        const rise = 14 + rand() * 26;
        const thick = 5 + rand() * 11;

        for (const ox of [0, -w, w]) {
          if (cx + ox + span < 0 || cx + ox - span > w) continue;
          const px = cx + ox;
          ctx.fillStyle = 'rgba(28,25,22,0.92)';
          ctx.beginPath();
          ctx.moveTo(px - span, cy + rise * 0.55);
          ctx.quadraticCurveTo(px - span * 0.32, cy - rise * 0.45, px, cy - rise * 0.82);
          ctx.quadraticCurveTo(px + span * 0.32, cy - rise * 0.45, px + span, cy + rise * 0.55);
          ctx.quadraticCurveTo(px + span * 0.25, cy + thick * 0.35, px, cy + thick * 0.72);
          ctx.quadraticCurveTo(px - span * 0.25, cy + thick * 0.35, px - span, cy + rise * 0.55);
          ctx.fill();

          ctx.fillStyle = 'rgba(62,54,46,0.72)';
          ctx.beginPath();
          ctx.ellipse(px, cy - rise * 0.1, span * 0.24, thick * 0.42, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(18,16,14,0.85)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(px - span * 0.72, cy + rise * 0.25);
          ctx.lineTo(px + span * 0.72, cy + rise * 0.25);
          ctx.stroke();
        }
      }

      for (let i = 0; i < 45; i++) {
        const lx = rand() * w;
        const ly = rand() * h;
        const lr = 8 + rand() * 20;
        ctx.fillStyle = 'rgba(148,162,134,0.18)';
        ctx.beginPath();
        ctx.ellipse(lx, ly, lr * 1.2, lr * 0.75, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { repeatX: 1, repeatY: 3, anisotropy: aniso }
  );
  const birchNormal = makeSobelNormalTex(birchBark.image as HTMLCanvasElement, 512, 512, 2.4, {
    repeatX: 1,
    repeatY: 3,
  });

  // 1b. Silver Birch Fissured Basal Bark
  const birchBarkBase = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rand = seededRand(109);
      ctx.fillStyle = '#2d2a26';
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 240; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const rw = 6 + rand() * 18;
        const rh = 24 + rand() * 78;
        const isPaleCrest = rand() > 0.62;
        ctx.fillStyle = isPaleCrest
          ? 'rgba(138,132,122,0.52)'
          : rand() > 0.45
            ? 'rgba(66,62,56,0.75)'
            : 'rgba(20,18,16,0.88)';
        for (const ox of [0, -w, w]) {
          if (x + ox + rw < 0 || x + ox - rw > w) continue;
          ctx.beginPath();
          ctx.moveTo(x + ox, y - rh * 0.5);
          ctx.lineTo(x + ox + rw * 0.5, y);
          ctx.lineTo(x + ox, y + rh * 0.5);
          ctx.lineTo(x + ox - rw * 0.5, y);
          ctx.closePath();
          ctx.fill();
        }
      }
      for (let i = 0; i < 65; i++) {
        const x = rand() * w;
        const y = rand() * h;
        ctx.fillStyle = 'rgba(72,96,46,0.26)';
        ctx.beginPath();
        ctx.ellipse(x, y, 5 + rand() * 14, 7 + rand() * 18, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { repeatX: 2, repeatY: 2, anisotropy: aniso }
  );

  // 2. High-Res Scots Pine Lower Plated Bark
  const pineBark = makeCanvasTex(
    1024,
    1024,
    (ctx, w, h) => {
      const rand = seededRand(202);
      ctx.drawImage(imgPineBark, 0, 0, w * 0.5, h * 0.5);
      ctx.drawImage(imgPineBark, w * 0.5, 0, w * 0.5, h * 0.5);
      ctx.drawImage(imgPineBark, 0, h * 0.5, w * 0.5, h * 0.5);
      ctx.drawImage(imgPineBark, w * 0.5, h * 0.5, w * 0.5, h * 0.5);

      ctx.fillStyle = 'rgba(62,52,44,0.34)';
      ctx.fillRect(0, 0, w, h);

      const cols = 14;
      for (let c = 0; c < cols; c++) {
        const baseX = (c / cols) * w;
        ctx.strokeStyle = 'rgba(22,16,13,0.88)';
        ctx.lineWidth = 7 + rand() * 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        let px = baseX;
        ctx.moveTo(px, 0);
        for (let seg = 1; seg <= 10; seg++) {
          const py = (seg / 10) * h;
          px = baseX + (seg === 10 ? 0 : (rand() - 0.5) * 32);
          ctx.lineTo(px, py);
        }
        ctx.stroke();

        ctx.strokeStyle = 'rgba(136,72,42,0.34)';
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }

      for (let i = 0; i < 420; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const pw = 20 + rand() * 44;
        const ph = 38 + rand() * 115;
        const tone = rand();
        ctx.fillStyle =
          tone > 0.62
            ? 'rgba(132,114,98,0.44)'
            : tone > 0.3
              ? 'rgba(94,76,62,0.46)'
              : 'rgba(154,102,72,0.28)';
        for (const ox of [0, -w, w]) {
          if (x + ox + pw < 0 || x + ox - pw > w) continue;
          ctx.beginPath();
          ctx.roundRect(x + ox - pw * 0.5, y - ph * 0.5, pw, ph, 6);
          ctx.fill();
          ctx.strokeStyle = 'rgba(26,18,14,0.52)';
          ctx.lineWidth = 2.0;
          ctx.stroke();
        }
      }
      for (let i = 0; i < 75; i++) {
        ctx.fillStyle = rand() > 0.4 ? 'rgba(168,162,148,0.16)' : 'rgba(128,146,112,0.16)';
        ctx.beginPath();
        ctx.ellipse(rand() * w, rand() * h, 8 + rand() * 20, 12 + rand() * 32, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { repeatX: 1, repeatY: 3, anisotropy: aniso }
  );
  const pineNormal = makeSobelNormalTex(pineBark.image as HTMLCanvasElement, 512, 512, 3.6, {
    repeatX: 1,
    repeatY: 3,
  });

  // 2b. Scots Pine Upper Foxy-Orange Flaking Bark
  const pineBarkUpper = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rand = seededRand(209);
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, '#c86a38');
      grad.addColorStop(0.5, '#d97c44');
      grad.addColorStop(1, '#c86a38');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.globalAlpha = 0.22;
      ctx.drawImage(imgPineBark, 0, 0, w, h);
      ctx.globalAlpha = 1.0;

      for (let i = 0; i < 360; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const fw = 12 + rand() * 34;
        const fh = 18 + rand() * 68;
        const t = rand();
        ctx.fillStyle =
          t > 0.65
            ? 'rgba(232,148,86,0.52)'
            : t > 0.3
              ? 'rgba(176,84,42,0.48)'
              : 'rgba(124,58,32,0.44)';
        for (const ox of [0, -w, w]) {
          if (x + ox + fw < 0 || x + ox - fw > w) continue;
          ctx.beginPath();
          ctx.roundRect(x + ox - fw * 0.5, y - fh * 0.5, fw, fh, 4);
          ctx.fill();
          ctx.strokeStyle = 'rgba(72,32,16,0.42)';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }
      for (let i = 0; i < 120; i++) {
        const x = rand() * w;
        const y = rand() * h;
        ctx.strokeStyle = 'rgba(246,184,126,0.34)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 10 + rand() * 24, y + (rand() - 0.5) * 6);
        ctx.stroke();
      }
    },
    { repeatX: 1, repeatY: 3, anisotropy: aniso }
  );

  // 2c. Dedicated Norway Spruce Bark
  const spruceBark = makeCanvasTex(
    1024,
    1024,
    (ctx, w, h) => {
      const rand = seededRand(233);
      ctx.fillStyle = '#5c4136';
      ctx.fillRect(0, 0, w, h);

      ctx.globalAlpha = 0.25;
      ctx.drawImage(imgPineBark, 0, 0, w * 0.5, h * 0.5);
      ctx.drawImage(imgPineBark, w * 0.5, 0, w * 0.5, h * 0.5);
      ctx.drawImage(imgPineBark, 0, h * 0.5, w * 0.5, h * 0.5);
      ctx.drawImage(imgPineBark, w * 0.5, h * 0.5, w * 0.5, h * 0.5);
      ctx.globalAlpha = 1.0;

      ctx.fillStyle = 'rgba(104,64,48,0.38)';
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 1150; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const rx = 10 + rand() * 22;
        const ry = 14 + rand() * 34;
        const t = rand();
        ctx.fillStyle =
          t > 0.68
            ? 'rgba(136,92,74,0.58)'
            : t > 0.36
              ? 'rgba(104,78,68,0.62)'
              : t > 0.14
                ? 'rgba(72,52,44,0.68)'
                : 'rgba(148,118,98,0.44)';
        const rot = (rand() - 0.5) * 0.32;
        for (const ox of [0, -w, w]) {
          if (x + ox + rx < 0 || x + ox - rx > w) continue;
          ctx.beginPath();
          ctx.ellipse(x + ox, y, rx, ry, rot, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(32,20,16,0.58)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }

      for (let i = 0; i < 28; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const len = 34 + rand() * 88;
        ctx.strokeStyle = 'rgba(218,210,192,0.34)';
        ctx.lineWidth = 2.4 + rand() * 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 8, y + len);
        ctx.stroke();
      }
      for (let i = 0; i < 85; i++) {
        const x = rand() * w;
        const y = rand() * h;
        ctx.fillStyle = rand() > 0.45 ? 'rgba(148,164,132,0.22)' : 'rgba(92,118,62,0.18)';
        ctx.beginPath();
        ctx.ellipse(x, y, 7 + rand() * 18, 9 + rand() * 22, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { repeatX: 1, repeatY: 3, anisotropy: aniso }
  );
  const spruceNormal = makeSobelNormalTex(spruceBark.image as HTMLCanvasElement, 512, 512, 3.1, {
    repeatX: 1,
    repeatY: 3,
  });

  return {
    birchBark,
    birchBarkBase,
    birchNormal,
    pineBark,
    pineBarkUpper,
    pineNormal,
    spruceBark,
    spruceNormal,
  };
}