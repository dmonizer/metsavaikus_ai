import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MushroomSpecies } from '../../../game/gameLogic';
import { prepNonIndexed } from '../propMaterials';
import type { PropBuildContext } from '../propTypes';
import type { MushroomMaterialPalette } from './mushroomMaterialPalette';
import type { MushroomSpeciesGeometries } from './mushroomSpeciesGeometries';

export function addMushroomSpeciesMeshes(
  group: THREE.Group,
  species: MushroomSpecies,
  ctx: PropBuildContext,
  geometries: MushroomSpeciesGeometries,
  materials: MushroomMaterialPalette
): void {
  const {
    chanterelleBodyGeo,
    saffronBodyGeo,
    porciniStemGeo,
    porciniCapGeo,
    porciniPoreGeo,
    birchBoleteStemGeo,
    birchBoleteCapGeo,
    birchBoletePoreGeo,
    flyAgaricStemGeo,
    flyAgaricCapGeo,
    flyAgaricGillsGeo,
    flyAgaricWartsGeo,
    flyAgaricButtonCapGeo,
    flyAgaricButtonStemGeo,
    destroyingAngelStemGeo,
    destroyingAngelCapGeo,
    destroyingAngelGillsGeo,
  } = geometries;
  const {
    chanterelleMat,
    saffronCapMat,
    porciniCapMat,
    porciniStemMat,
    birchBoleteCapMat,
    birchBoleteStemMat,
    boletePoreMat,
    bitterCapMat,
    bitterPoreMat,
    flyAgaricCapMat,
    destroyingAngelCapMat,
    amanitaGillsMat,
    amanitaStemMat,
    amanitaWartMat,
  } = materials;

  if (species === 'kukeseen' || species === 'kuuseriisikas') {
    const baseGeo = species === 'kukeseen' ? chanterelleBodyGeo : saffronBodyGeo;
    const mat = species === 'kukeseen' ? chanterelleMat : saffronCapMat;
    const count = species === 'kukeseen' ? 6 : 3;
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < count; i++) {
      const clone = baseGeo.clone();
      const s = i === 0 ? 1.18 : 0.68 + ctx.rand() * 0.42;
      const ang = (i / count) * Math.PI * 2 + ctx.rand() * 0.6;
      const off = i === 0 ? 0 : 0.08 + ctx.rand() * 0.11;
      clone.scale(s, s, s);
      clone.rotateX((ctx.rand() - 0.5) * 0.16);
      clone.rotateZ((ctx.rand() - 0.5) * 0.16);
      clone.rotateY(ctx.rand() * Math.PI * 2);
      clone.translate(Math.cos(ang) * off, 0, Math.sin(ang) * off);
      parts.push(clone);
    }
    const clusterGeo = mergeGeometries(parts)!;
    ctx.resources.own(clusterGeo);
    const m = new THREE.Mesh(clusterGeo, mat);
    m.castShadow = ctx.shadows;
    m.receiveShadow = true;
    group.add(m);
  } else if (species === 'punakarbseseen') {
    const stemParts: THREE.BufferGeometry[] = [];
    const capParts: THREE.BufferGeometry[] = [];
    const gillParts: THREE.BufferGeometry[] = [];
    const wartParts: THREE.BufferGeometry[] = [];

    const specs = [
      { s: 1.22, off: 0, ang: 0, isButton: false },
      { s: 0.84, off: 0.17, ang: ctx.rand() * Math.PI * 2, isButton: false },
      { s: 0.95, off: 0.14, ang: ctx.rand() * Math.PI * 2 + 2.2, isButton: true },
    ];
    for (const sp of specs) {
      const rx = (ctx.rand() - 0.5) * 0.1;
      const ry = ctx.rand() * Math.PI * 2;
      const rz = (ctx.rand() - 0.5) * 0.1;
      const dx = Math.cos(sp.ang) * sp.off;
      const dz = Math.sin(sp.ang) * sp.off;
      const xf = (src: THREE.BufferGeometry) => {
        const c = prepNonIndexed(src.clone());
        c.scale(sp.s, sp.s, sp.s);
        c.rotateX(rx);
        c.rotateZ(rz);
        c.rotateY(ry);
        c.translate(dx, 0, dz);
        return c;
      };
      if (sp.isButton) {
        stemParts.push(xf(flyAgaricButtonStemGeo));
        capParts.push(xf(flyAgaricButtonCapGeo));
      } else {
        stemParts.push(xf(flyAgaricStemGeo));
        capParts.push(xf(flyAgaricCapGeo));
        gillParts.push(xf(flyAgaricGillsGeo));
        wartParts.push(xf(flyAgaricWartsGeo));
      }
    }
    const mStem = mergeGeometries(stemParts)!;
    const mCap = mergeGeometries(capParts)!;
    const mGills = mergeGeometries(gillParts)!;
    const mWarts = mergeGeometries(wartParts)!;
    ctx.resources.own(mStem, mCap, mGills, mWarts);
    const capMesh = new THREE.Mesh(mCap, flyAgaricCapMat);
    capMesh.castShadow = ctx.shadows;
    capMesh.receiveShadow = true;
    group.add(
      new THREE.Mesh(mStem, amanitaStemMat),
      capMesh,
      new THREE.Mesh(mGills, amanitaGillsMat),
      new THREE.Mesh(mWarts, amanitaWartMat)
    );
  } else if (species === 'valgekarbseseen') {
    const stemParts: THREE.BufferGeometry[] = [];
    const capParts: THREE.BufferGeometry[] = [];
    const gillParts: THREE.BufferGeometry[] = [];

    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1.16 : 0.76 + ctx.rand() * 0.18;
      const ang = ctx.rand() * Math.PI * 2;
      const off = i === 0 ? 0 : 0.14 + ctx.rand() * 0.06;
      const rx = (ctx.rand() - 0.5) * 0.11;
      const ry = ctx.rand() * Math.PI * 2;
      const rz = (ctx.rand() - 0.5) * 0.11;
      const dx = Math.cos(ang) * off;
      const dz = Math.sin(ang) * off;
      const xf = (src: THREE.BufferGeometry) => {
        const c = prepNonIndexed(src.clone());
        c.scale(s, s, s);
        c.rotateX(rx);
        c.rotateZ(rz);
        c.rotateY(ry);
        c.translate(dx, 0, dz);
        return c;
      };
      stemParts.push(xf(destroyingAngelStemGeo));
      capParts.push(xf(destroyingAngelCapGeo));
      gillParts.push(xf(destroyingAngelGillsGeo));
    }
    const mStem = mergeGeometries(stemParts)!;
    const mCap = mergeGeometries(capParts)!;
    const mGills = mergeGeometries(gillParts)!;
    ctx.resources.own(mStem, mCap, mGills);
    const capMesh = new THREE.Mesh(mCap, destroyingAngelCapMat);
    capMesh.castShadow = ctx.shadows;
    capMesh.receiveShadow = true;
    group.add(
      new THREE.Mesh(mStem, amanitaStemMat),
      capMesh,
      new THREE.Mesh(mGills, amanitaGillsMat)
    );
  } else {
    const isBirch = species === 'kasepuravik';
    const isBitter = species === 'sapipuravik';
    const stemGeo = isBirch ? birchBoleteStemGeo : porciniStemGeo;
    const capGeo = isBirch ? birchBoleteCapGeo : porciniCapGeo;
    const poreGeo = isBirch ? birchBoletePoreGeo : porciniPoreGeo;
    const stemMat = isBirch ? birchBoleteStemMat : porciniStemMat;
    const capMat = isBitter ? bitterCapMat : isBirch ? birchBoleteCapMat : porciniCapMat;
    const poreMat = isBitter ? bitterPoreMat : boletePoreMat;

    const stemParts: THREE.BufferGeometry[] = [];
    const capParts: THREE.BufferGeometry[] = [];
    const poreParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1.18 : 0.68 + ctx.rand() * 0.24;
      const ang = ctx.rand() * Math.PI * 2;
      const off = i === 0 ? 0 : 0.12 + ctx.rand() * 0.06;
      const rx = (ctx.rand() - 0.5) * 0.12;
      const ry = ctx.rand() * Math.PI * 2;
      const rz = (ctx.rand() - 0.5) * 0.12;
      const dx = Math.cos(ang) * off;
      const dz = Math.sin(ang) * off;
      const xf = (src: THREE.BufferGeometry) => {
        const c = prepNonIndexed(src.clone());
        c.scale(s, s, s);
        c.rotateX(rx);
        c.rotateZ(rz);
        c.rotateY(ry);
        c.translate(dx, 0, dz);
        return c;
      };
      stemParts.push(xf(stemGeo));
      capParts.push(xf(capGeo));
      poreParts.push(xf(poreGeo));
    }
    const mStem = mergeGeometries(stemParts)!;
    const mCap = mergeGeometries(capParts)!;
    const mPore = mergeGeometries(poreParts)!;
    ctx.resources.own(mStem, mCap, mPore);
    const capMesh = new THREE.Mesh(mCap, capMat);
    capMesh.castShadow = ctx.shadows;
    capMesh.receiveShadow = true;
    group.add(new THREE.Mesh(mStem, stemMat), capMesh, new THREE.Mesh(mPore, poreMat));
  }
}
