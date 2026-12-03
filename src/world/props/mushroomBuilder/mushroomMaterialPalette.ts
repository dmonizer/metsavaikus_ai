import * as THREE from 'three';
import type { PropBuildContext } from '../propTypes';

export interface MushroomMaterialPalette {
  chanterelleMat: THREE.MeshStandardMaterial;
  saffronCapMat: THREE.MeshStandardMaterial;
  porciniCapMat: THREE.MeshStandardMaterial;
  porciniStemMat: THREE.MeshStandardMaterial;
  birchBoleteCapMat: THREE.MeshStandardMaterial;
  birchBoleteStemMat: THREE.MeshStandardMaterial;
  boletePoreMat: THREE.MeshStandardMaterial;
  bitterCapMat: THREE.MeshStandardMaterial;
  bitterPoreMat: THREE.MeshStandardMaterial;
  flyAgaricCapMat: THREE.MeshStandardMaterial;
  destroyingAngelCapMat: THREE.MeshStandardMaterial;
  amanitaGillsMat: THREE.MeshStandardMaterial;
  amanitaStemMat: THREE.MeshStandardMaterial;
  amanitaWartMat: THREE.MeshStandardMaterial;
  mushShadowMat: THREE.MeshBasicMaterial;
  hitProxyMat: THREE.MeshBasicMaterial;
  hitProxyGeo: THREE.SphereGeometry;
  mushShadowGeo: THREE.PlaneGeometry;
}

export function createMushroomMaterialPalette(
  ctx: PropBuildContext
): MushroomMaterialPalette {
  const chanterelleMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.chanterelleTex,
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.0,
    envMapIntensity: 0.72,
  });
  const saffronCapMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.saffronCapTex,
    roughness: 0.34,
    metalness: 0.0,
    envMapIntensity: 0.78,
  });
  const porciniCapMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.boleteCap,
    normalMap: ctx.textures.boleteNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: 0xd4966c,
    roughness: 0.3,
    metalness: 0.0,
    envMapIntensity: 0.85,
  });
  const porciniStemMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.boleteStem,
    roughness: 0.74,
    metalness: 0.0,
    envMapIntensity: 0.5,
  });
  const birchBoleteCapMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.boleteCap,
    normalMap: ctx.textures.boleteNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    color: 0xbda38a,
    roughness: 0.36,
    metalness: 0.0,
    envMapIntensity: 0.75,
  });
  const birchBoleteStemMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.birchBoleteStem,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.45,
  });
  const boletePoreMat = new THREE.MeshStandardMaterial({
    color: 0xdccda4,
    roughness: 0.88,
    metalness: 0.0,
  });
  const bitterCapMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.boleteCap,
    normalMap: ctx.textures.boleteNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    color: 0x9c8260,
    roughness: 0.38,
    metalness: 0.0,
  });
  const bitterPoreMat = new THREE.MeshStandardMaterial({
    color: 0xdca0a4,
    roughness: 0.84,
    metalness: 0.0,
  });
  const flyAgaricCapMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.flyAgaricCap,
    normalMap: ctx.textures.flyAgaricNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.24,
    metalness: 0.02,
    envMapIntensity: 1.0,
  });
  const destroyingAngelCapMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.destroyingAngelCap,
    roughness: 0.22,
    metalness: 0.02,
    envMapIntensity: 0.95,
  });
  const amanitaGillsMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.amanitaGills,
    roughness: 0.72,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const amanitaStemMat = new THREE.MeshStandardMaterial({
    color: 0xf6f3ea,
    roughness: 0.68,
    metalness: 0.0,
    envMapIntensity: 0.55,
  });
  const amanitaWartMat = new THREE.MeshStandardMaterial({
    color: 0xf2ead6,
    roughness: 0.82,
    metalness: 0.0,
    envMapIntensity: 0.45,
  });

  const mushShadowMat = new THREE.MeshBasicMaterial({
    map: ctx.textures.contactShadowTex,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const hitProxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitProxyGeo = new THREE.SphereGeometry(0.32, 6, 6);
  const mushShadowGeo = new THREE.PlaneGeometry(0.46, 0.46);
  mushShadowGeo.rotateX(-Math.PI / 2);
  mushShadowGeo.translate(0, 0.012, 0);

  ctx.resources.own(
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
    mushShadowMat,
    hitProxyMat,
    hitProxyGeo,
    mushShadowGeo
  );

  return {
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
    mushShadowMat,
    hitProxyMat,
    hitProxyGeo,
    mushShadowGeo,
  };
}
