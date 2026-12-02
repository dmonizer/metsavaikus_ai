import * as THREE from 'three';
import type { WorldTextures } from '../proceduralTextures';
import type { WindUniformSet } from '../vegetation/foliageShaders';
import { addDualBarkBlend, addWindSway } from '../vegetation/foliageShaders';
import type { FoliageFadeUniforms } from './fadeUniforms';

export interface TreeSpeciesMaterials {
  readonly bark0: THREE.Material;
  readonly leaf0: THREE.Material;
  readonly bark1: THREE.Material;
  readonly leaf1: THREE.Material;
  readonly bark2: THREE.Material;
  readonly leaf2: THREE.Material;
}

export interface TreeMaterials {
  readonly birch: TreeSpeciesMaterials;
  readonly pine: TreeSpeciesMaterials;
  readonly bogPine: { readonly bark: THREE.Material; readonly leaf: THREE.Material };
  readonly spruce: TreeSpeciesMaterials;
  readonly sapling: { readonly trunk: THREE.Material; readonly leaf: THREE.Material };
}

export function buildTreeMaterials(
  textures: WorldTextures,
  wind: WindUniformSet,
  fades: FoliageFadeUniforms
): TreeMaterials {
  const birchBark0Mat = new THREE.MeshStandardMaterial({
    map: textures.birchBark,
    normalMap: textures.birchNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.45,
    vertexColors: true,
  });
  addWindSway(birchBark0Mat, wind, {
    bendStart: 0.3,
    bendSpan: 12.0,
    bendAmp: 0.28,
    leafAmp: 0,
    leafFreq: 0,
    fade: fades.lod0Out,
  });
  addDualBarkBlend(birchBark0Mat, textures.birchBarkBase, {
    id: 'birch_base',
    yLow: 0.48,
    yHigh: 1.72,
    noiseAmp: 0.48,
    invert: true,
    uvScaleX: 1.8,
    uvScaleY: 1.8,
  });

  const birchLeaf0Mat = new THREE.MeshLambertMaterial({
    map: textures.birchLeafCard,
    alphaTest: 0.44,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(birchLeaf0Mat, wind, {
    bendStart: 0.3,
    bendSpan: 12.0,
    bendAmp: 0.28,
    leafAmp: 0.13,
    leafFreq: 3.6,
    sssStrength: 0.48,
    fade: fades.lod0Out,
  });

  const birchLeaf1Mat = new THREE.MeshLambertMaterial({
    map: textures.birchLeafCard,
    alphaTest: 0.44,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(birchLeaf1Mat, wind, {
    bendStart: 0.3,
    bendSpan: 12.0,
    bendAmp: 0.28,
    leafAmp: 0.12,
    leafFreq: 3.6,
    sssStrength: 0.48,
    lodIn: fades.lod0In,
    fade: fades.lod1Out,
  });

  const birchLeaf2Mat = new THREE.MeshLambertMaterial({
    map: textures.birchLeafCard,
    alphaTest: 0.44,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(birchLeaf2Mat, wind, {
    bendStart: 0.3,
    bendSpan: 12.0,
    bendAmp: 0.28,
    leafAmp: 0.1,
    leafFreq: 3.4,
    sssStrength: 0.48,
    lodIn: fades.lod1In,
    fade: fades.tree,
  });

  const pineBark0Mat = new THREE.MeshStandardMaterial({
    map: textures.pineBark,
    normalMap: textures.pineNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.93,
    metalness: 0.0,
    envMapIntensity: 0.42,
    vertexColors: true,
  });
  addWindSway(pineBark0Mat, wind, {
    bendStart: 0.4,
    bendSpan: 15.0,
    bendAmp: 0.28,
    leafAmp: 0,
    leafFreq: 0,
    fade: fades.lod0Out,
  });
  addDualBarkBlend(pineBark0Mat, textures.pineBarkUpper, {
    id: 'pine_upper',
    yLow: 4.5,
    yHigh: 8.6,
    noiseAmp: 1.55,
    invert: false,
    uvScaleX: 1.2,
    uvScaleY: 1.2,
  });

  const pineLeaf0Mat = new THREE.MeshLambertMaterial({
    map: textures.pineNeedleCard,
    alphaTest: 0.45,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(pineLeaf0Mat, wind, {
    bendStart: 0.4,
    bendSpan: 15.0,
    bendAmp: 0.28,
    leafAmp: 0.08,
    leafFreq: 3.0,
    sssStrength: 0.38,
    fade: fades.lod0Out,
  });

  const pineLeaf1Mat = new THREE.MeshLambertMaterial({
    map: textures.pineNeedleCard,
    alphaTest: 0.45,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(pineLeaf1Mat, wind, {
    bendStart: 0.4,
    bendSpan: 15.0,
    bendAmp: 0.28,
    leafAmp: 0.08,
    leafFreq: 3.0,
    sssStrength: 0.38,
    lodIn: fades.lod0In,
    fade: fades.lod1Out,
  });

  const pineLeaf2Mat = new THREE.MeshLambertMaterial({
    map: textures.pineNeedleCard,
    alphaTest: 0.45,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(pineLeaf2Mat, wind, {
    bendStart: 0.4,
    bendSpan: 15.0,
    bendAmp: 0.28,
    leafAmp: 0.07,
    leafFreq: 2.9,
    sssStrength: 0.38,
    lodIn: fades.lod1In,
    fade: fades.tree,
  });

  const bogPineBarkMat = new THREE.MeshStandardMaterial({
    map: textures.pineBark,
    normalMap: textures.pineNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.4,
  });
  addWindSway(bogPineBarkMat, wind, {
    bendStart: 0.2,
    bendSpan: 2.8,
    bendAmp: 0.14,
    leafAmp: 0,
    leafFreq: 0,
    fade: fades.bog,
  });
  const bogPineLeafMat = new THREE.MeshLambertMaterial({
    map: textures.pineNeedleCard,
    alphaTest: 0.44,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(bogPineLeafMat, wind, {
    bendStart: 0.2,
    bendSpan: 2.8,
    bendAmp: 0.14,
    leafAmp: 0.06,
    leafFreq: 3.2,
    sssStrength: 0.42,
    fade: fades.bog,
  });

  const spruceBark0Mat = new THREE.MeshStandardMaterial({
    map: textures.spruceBark,
    normalMap: textures.spruceNormal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.4,
    vertexColors: true,
  });
  addWindSway(spruceBark0Mat, wind, {
    bendStart: 0.4,
    bendSpan: 13.6,
    bendAmp: 0.22,
    leafAmp: 0,
    leafFreq: 0,
    fade: fades.lod0Out,
  });

  const spruceLeaf0Mat = new THREE.MeshLambertMaterial({
    map: textures.spruceBoughCard,
    alphaTest: 0.36,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(spruceLeaf0Mat, wind, {
    bendStart: 0.4,
    bendSpan: 13.6,
    bendAmp: 0.22,
    leafAmp: 0.075,
    leafFreq: 2.9,
    sssStrength: 0.36,
    fade: fades.lod0Out,
  });

  const spruceLeaf1Mat = new THREE.MeshLambertMaterial({
    map: textures.spruceBoughCard,
    alphaTest: 0.35,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(spruceLeaf1Mat, wind, {
    bendStart: 0.4,
    bendSpan: 13.6,
    bendAmp: 0.22,
    leafAmp: 0.075,
    leafFreq: 2.9,
    sssStrength: 0.36,
    lodIn: fades.lod0In,
    fade: fades.lod1Out,
  });

  const spruceLeaf2Mat = new THREE.MeshLambertMaterial({
    map: textures.spruceBoughCard,
    alphaTest: 0.34,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(spruceLeaf2Mat, wind, {
    bendStart: 0.4,
    bendSpan: 13.6,
    bendAmp: 0.22,
    leafAmp: 0.06,
    leafFreq: 2.8,
    sssStrength: 0.36,
    lodIn: fades.lod1In,
    fade: fades.tree,
  });

  const saplingTrunkMat = new THREE.MeshStandardMaterial({
    map: textures.spruceBark,
    normalMap: textures.spruceNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.36,
    vertexColors: true,
  });
  addWindSway(saplingTrunkMat, wind, {
    bendStart: 0.12,
    bendSpan: 2.4,
    bendAmp: 0.14,
    leafAmp: 0,
    leafFreq: 0,
    fade: fades.bush,
  });
  const saplingLeafMat = new THREE.MeshLambertMaterial({
    map: textures.spruceBoughCard,
    alphaTest: 0.38,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  addWindSway(saplingLeafMat, wind, {
    bendStart: 0.12,
    bendSpan: 2.4,
    bendAmp: 0.14,
    leafAmp: 0.055,
    leafFreq: 3.6,
    sssStrength: 0.52,
    fade: fades.bush,
  });

  const birchBark1Mat = new THREE.MeshLambertMaterial({ map: textures.birchBark, vertexColors: true });
  addWindSway(birchBark1Mat, wind, {
    bendStart: 0.3,
    bendSpan: 12.0,
    bendAmp: 0.28,
    leafAmp: 0,
    leafFreq: 0,
    lodIn: fades.lod0In,
    fade: fades.lod1Out,
  });
  addDualBarkBlend(birchBark1Mat, textures.birchBarkBase, {
    id: 'birch_base_l1',
    yLow: 0.48,
    yHigh: 1.72,
    noiseAmp: 0.48,
    invert: true,
    uvScaleX: 1.8,
    uvScaleY: 1.8,
  });
  const birchBark2Mat = new THREE.MeshLambertMaterial({ map: textures.birchBark, vertexColors: true });
  addWindSway(birchBark2Mat, wind, {
    bendStart: 0.3,
    bendSpan: 12.0,
    bendAmp: 0.28,
    leafAmp: 0,
    leafFreq: 0,
    lodIn: fades.lod1In,
    fade: fades.tree,
  });
  addDualBarkBlend(birchBark2Mat, textures.birchBarkBase, {
    id: 'birch_base_l2',
    yLow: 0.48,
    yHigh: 1.72,
    noiseAmp: 0.48,
    invert: true,
    uvScaleX: 1.8,
    uvScaleY: 1.8,
  });

  const pineBark1Mat = new THREE.MeshLambertMaterial({ map: textures.pineBark, vertexColors: true });
  addWindSway(pineBark1Mat, wind, {
    bendStart: 0.4,
    bendSpan: 15.0,
    bendAmp: 0.28,
    leafAmp: 0,
    leafFreq: 0,
    lodIn: fades.lod0In,
    fade: fades.lod1Out,
  });
  addDualBarkBlend(pineBark1Mat, textures.pineBarkUpper, {
    id: 'pine_upper_l1',
    yLow: 4.5,
    yHigh: 8.6,
    noiseAmp: 1.55,
    invert: false,
    uvScaleX: 1.2,
    uvScaleY: 1.2,
  });
  const pineBark2Mat = new THREE.MeshLambertMaterial({ map: textures.pineBark, vertexColors: true });
  addWindSway(pineBark2Mat, wind, {
    bendStart: 0.4,
    bendSpan: 15.0,
    bendAmp: 0.28,
    leafAmp: 0,
    leafFreq: 0,
    lodIn: fades.lod1In,
    fade: fades.tree,
  });
  addDualBarkBlend(pineBark2Mat, textures.pineBarkUpper, {
    id: 'pine_upper_l2',
    yLow: 4.5,
    yHigh: 8.6,
    noiseAmp: 1.55,
    invert: false,
    uvScaleX: 1.2,
    uvScaleY: 1.2,
  });

  const spruceBark1Mat = new THREE.MeshLambertMaterial({ map: textures.spruceBark, vertexColors: true });
  addWindSway(spruceBark1Mat, wind, {
    bendStart: 0.4,
    bendSpan: 13.6,
    bendAmp: 0.22,
    leafAmp: 0,
    leafFreq: 0,
    lodIn: fades.lod0In,
    fade: fades.lod1Out,
  });
  const spruceBark2Mat = new THREE.MeshLambertMaterial({ map: textures.spruceBark, vertexColors: true });
  addWindSway(spruceBark2Mat, wind, {
    bendStart: 0.4,
    bendSpan: 13.6,
    bendAmp: 0.22,
    leafAmp: 0,
    leafFreq: 0,
    lodIn: fades.lod1In,
    fade: fades.tree,
  });
  return {
    birch: {
      bark0: birchBark0Mat,
      leaf0: birchLeaf0Mat,
      bark1: birchBark1Mat,
      leaf1: birchLeaf1Mat,
      bark2: birchBark2Mat,
      leaf2: birchLeaf2Mat,
    },
    pine: {
      bark0: pineBark0Mat,
      leaf0: pineLeaf0Mat,
      bark1: pineBark1Mat,
      leaf1: pineLeaf1Mat,
      bark2: pineBark2Mat,
      leaf2: pineLeaf2Mat,
    },
    bogPine: { bark: bogPineBarkMat, leaf: bogPineLeafMat },
    spruce: {
      bark0: spruceBark0Mat,
      leaf0: spruceLeaf0Mat,
      bark1: spruceBark1Mat,
      leaf1: spruceLeaf1Mat,
      bark2: spruceBark2Mat,
      leaf2: spruceLeaf2Mat,
    },
    sapling: { trunk: saplingTrunkMat, leaf: saplingLeafMat },
  };
}
