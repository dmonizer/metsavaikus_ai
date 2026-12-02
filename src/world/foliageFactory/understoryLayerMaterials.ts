import * as THREE from 'three';
import type { WorldTextures } from '../proceduralTextures';
import type { WindUniformSet } from '../vegetation/foliageShaders';
import {
  addBoulderMossLichenShader,
  addDistanceFade,
  addWindSway,
} from '../vegetation/foliageShaders';
import type { FoliageFadeUniforms } from './fadeUniforms';

export interface UnderstoryMaterials {
  readonly hazel: { readonly stem: THREE.Material; readonly leaf: THREE.Material };
  readonly juniper: THREE.Material;
  readonly deadfall: THREE.Material;
  readonly grass: THREE.Material;
  readonly shortGrass: THREE.Material;
  readonly mossCarpet: THREE.Material;
  readonly tallUndergrowth: THREE.Material;
  readonly fern: THREE.Material;
  readonly shrub: THREE.Material;
  readonly mossHummock: THREE.Material;
  readonly reed: THREE.Material;
  readonly boulder: THREE.Material;
}

export function buildUnderstoryMaterials(
  textures: WorldTextures,
  wind: WindUniformSet,
  fades: FoliageFadeUniforms
): UnderstoryMaterials {
  const hazelStemMat = new THREE.MeshStandardMaterial({
    map: textures.spruceBark,
    normalMap: textures.spruceNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.4,
  });
  addWindSway(hazelStemMat, wind, {
    bendStart: 0.08,
    bendSpan: 1.5,
    bendAmp: 0.14,
    leafAmp: 0,
    leafFreq: 0,
    fade: fades.bush,
  });
  const hazelLeafMat = new THREE.MeshLambertMaterial({
    map: textures.bushLeafCard,
    alphaTest: 0.44,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(hazelLeafMat, wind, {
    bendStart: 0.08,
    bendSpan: 1.5,
    bendAmp: 0.14,
    leafAmp: 0.08,
    leafFreq: 4.3,
    sssStrength: 0.5,
    fade: fades.bush,
  });

  const juniperMat = new THREE.MeshLambertMaterial({
    map: textures.pineNeedleCard,
    alphaTest: 0.44,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(juniperMat, wind, {
    bendStart: 0.08,
    bendSpan: 1.35,
    bendAmp: 0.11,
    leafAmp: 0.045,
    leafFreq: 3.4,
    sssStrength: 0.36,
    fade: fades.bush,
  });

  const deadfallMat = new THREE.MeshStandardMaterial({
    map: textures.spruceBark,
    normalMap: textures.spruceNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.3,
  });
  addDistanceFade(deadfallMat, fades.bush);

  const bladeMat = new THREE.MeshLambertMaterial({
    map: textures.grassClumpCard,
    alphaTest: 0.38,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(bladeMat, wind, {
    bendStart: 0.02,
    bendSpan: 0.48,
    bendAmp: 0.16,
    leafAmp: 0.05,
    leafFreq: 5.0,
    sssStrength: 0.44,
    fade: fades.grass,
    heightFadeScale: 0.34,
  });

  const shortGrassMat = new THREE.MeshLambertMaterial({
    map: textures.shortGrassCard,
    alphaTest: 0.36,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(shortGrassMat, wind, {
    bendStart: 0.015,
    bendSpan: 0.24,
    bendAmp: 0.075,
    leafAmp: 0.028,
    leafFreq: 5.4,
    sssStrength: 0.4,
    fade: fades.shortGrass,
    heightFadeScale: 0.3,
  });

  const mossCarpetMat = new THREE.MeshStandardMaterial({
    map: textures.mossCarpetTex,
    normalMap: textures.mossNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.32,
    vertexColors: true,
  });
  addDistanceFade(mossCarpetMat, fades.mossCarpet);

  const tallMat = new THREE.MeshLambertMaterial({
    map: textures.tallUndergrowthCard,
    alphaTest: 0.4,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(tallMat, wind, {
    bendStart: 0.06,
    bendSpan: 1.05,
    bendAmp: 0.24,
    leafAmp: 0.065,
    leafFreq: 4.3,
    sssStrength: 0.46,
    fade: fades.tallGrass,
    heightFadeScale: 0.36,
  });

  const fernMat = new THREE.MeshLambertMaterial({
    map: textures.fernFrondCard,
    alphaTest: 0.42,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(fernMat, wind, {
    bendStart: 0.04,
    bendSpan: 0.56,
    bendAmp: 0.11,
    leafAmp: 0.035,
    leafFreq: 3.9,
    sssStrength: 0.52,
    fade: fades.understory,
  });

  const shrubMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  addWindSway(shrubMat, wind, {
    bendStart: 0.05,
    bendSpan: 0.48,
    bendAmp: 0.08,
    leafAmp: 0.025,
    leafFreq: 4.2,
    sssStrength: 0.36,
    fade: fades.understory,
  });

  const mossMat = new THREE.MeshStandardMaterial({
    map: textures.mossCarpetTex,
    normalMap: textures.mossNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.34,
    vertexColors: true,
  });
  addDistanceFade(mossMat, fades.understory);

  const reedMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  addWindSway(reedMat, wind, {
    bendStart: 0.06,
    bendSpan: 1.15,
    bendAmp: 0.22,
    leafAmp: 0.05,
    leafFreq: 4.1,
    sssStrength: 0.4,
    fade: fades.bog,
  });

  const boulderMat = new THREE.MeshStandardMaterial({
    map: textures.boulderGranite,
    normalMap: textures.boulderNormal,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughness: 0.86,
    metalness: 0.02,
    envMapIntensity: 0.42,
    vertexColors: true,
  });
  addDistanceFade(boulderMat, fades.boulder);
  addBoulderMossLichenShader(boulderMat, textures.boulderMossCoat, textures.boulderLichenCoat);

  return {
    hazel: { stem: hazelStemMat, leaf: hazelLeafMat },
    juniper: juniperMat,
    deadfall: deadfallMat,
    grass: bladeMat,
    shortGrass: shortGrassMat,
    mossCarpet: mossCarpetMat,
    tallUndergrowth: tallMat,
    fern: fernMat,
    shrub: shrubMat,
    mossHummock: mossMat,
    reed: reedMat,
    boulder: boulderMat,
  };
}
