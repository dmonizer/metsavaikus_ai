import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { loadGlbModel } from '../src/world/props/authoredModel';
import { verifyGrassWorker, verifyPackedGrass } from './grass-worker';
import { verifyReflectedTransforms } from './reflected-transforms';
import { verifyTerrainWorker } from './terrain-worker';
import { ShelterGeometry, excludeShelterVegetation } from '../src/world/shelterGeometry';
import { extractFrustumPlanes } from '../src/world/forestFrustumCuller';
import { ComputeEngine } from '../src/world/wasmCompute';
import { TerrainChunkManager } from '../src/world/terrainChunkManager';
import { WeatherAndSkySystem } from '../src/world/weatherAndSky';
import { buildArchitectureAndProps } from '../src/world/architectureAndProps';
import { getActiveBlueprint, setActiveWorldSeed } from '../src/world/terrainMath';
import type { WorldTextures } from '../src/world/proceduralTextures';
import type { SoundEngine } from '../src/world/soundEngine';

// Read pixels from the real shaders and generated house geometry, without loading game UI.
async function verify() {
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.debug.onShaderError = () => {
    throw new Error('Shader compilation failed');
  };
  renderer.setSize(128, 128);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const target = new THREE.WebGLRenderTarget(128, 128);
  renderer.setRenderTarget(target);
  const pixels = new Uint8Array(128 * 128 * 4);
  function luminance(scene: THREE.Scene, camera: THREE.Camera) {
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, 128, 128, pixels);
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i + 1] + pixels[i + 2];
    return sum;
  }
  // GPU exclusion: packed plants disappear immediately after pitching and return after packing.
  const shelters = new ShelterGeometry(),
    scene = new THREE.Scene();
  scene.background = new THREE.Color(0);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 30);
  camera.position.set(0, 1.5, 4);
  camera.lookAt(0, 0.5, 0);
  const mat = new THREE.MeshBasicMaterial({ color: 0x00ff00 });
  excludeShelterVegetation(mat, shelters);
  const plants = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 1, 0.5), mat, 1);
  plants.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0.5, 0));
  scene.add(plants);
  const grassBefore = luminance(scene, camera);
  shelters.add({
    id: 'tent',
    x: 0,
    z: 0,
    yaw: Math.PI / 3,
    halfW: 1,
    halfD: 1.3,
    floorY: 0,
    temporary: true,
    roof: { eaveY: 0, rise: 1.4, axis: 'x' },
  });
  const grassPitched = luminance(scene, camera);
  shelters.remove('tent');
  const grassPacked = luminance(scene, camera);
  // Real rain shader: retain outdoor rain while removing fragments beneath an intact cover.
  const weatherScene = new THREE.Scene();
  weatherScene.background = new THREE.Color(0);
  const weather = new WeatherAndSkySystem(weatherScene, true, 1, true);
  weather.setShelterGeometry(shelters);
  weather.setWeather('rain', true);
  const rain = weather.group.children.find(
    (node) =>
      node instanceof THREE.Mesh &&
      node.material instanceof THREE.ShaderMaterial &&
      node.material.uniforms.uRainCenter
  ) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  const rainScene = new THREE.Scene();
  rainScene.background = new THREE.Color(0);
  rainScene.add(rain);
  rain.material.uniforms.uRainCenter.value.set(0, 1.5, -3);
  rain.material.uniforms.uOpacity.value = 1;
  rain.material.uniforms.uCamFwd.value.set(0, 0, -1);
  rain.material.uniforms.uTime.value = 3;
  camera.position.set(0, 1.5, 0);
  camera.lookAt(0, 1.5, -5);
  const rainBefore = luminance(rainScene, camera);
  shelters.add({
    id: 'house',
    x: 0,
    z: -3,
    yaw: 0,
    halfW: 20,
    halfD: 20,
    floorY: 0,
    roof: { eaveY: 100, rise: 0, axis: 'z' },
  });
  const rainCovered = luminance(rainScene, camera);
  shelters.remove('house');
  const rainRestored = luminance(rainScene, camera);
  // Use generated house meshes and the actual pooled-light shadow configuration.
  setActiveWorldSeed(2026);
  const world = new THREE.Scene();
  world.background = new THREE.Color(0);
  const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  texture.needsUpdate = true;
  // WorldTextures is borrowed by props and intentionally outlives their scope.
  renderer.initTexture(texture);
  const geometryBaseline = renderer.info.memory.geometries;
  const textures = new Proxy({}, { get: () => texture }) as WorldTextures;
  const lampCanvas = document.createElement('canvas');
  lampCanvas.width = lampCanvas.height = 2;
  const lampContext = lampCanvas.getContext('2d')!;
  lampContext.fillStyle = '#e08030';
  lampContext.fillRect(0, 0, 2, 2);
  const lampTexture = new THREE.CanvasTexture(lampCanvas);
  const lampSource = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.2),
    new THREE.MeshBasicMaterial({ map: lampTexture }));
  lampSource.name = 'FixtureLamp';
  lampSource.position.set(1, 2, 3);
  const lampBinary = await new GLTFExporter().parseAsync(lampSource, { binary: true });
  const lampUrl = URL.createObjectURL(new Blob([lampBinary as ArrayBuffer], { type: 'model/gltf-binary' }));
  const lampModel = await loadGlbModel(lampUrl).finally(() => URL.revokeObjectURL(lampUrl));
  lampSource.geometry.dispose();
  lampSource.material.dispose();
  lampTexture.dispose();

  const props = buildArchitectureAndProps(
    world,
    textures,
    { playImpact() {} } as unknown as SoundEngine,
    () => {},
    true,
    undefined,
    false,
    undefined,
    { lamp: lampModel }
  );
  const lamps = props.interactiveObjects.filter(entry => entry.mesh.getObjectByName('FixtureLamp'));
  const meshes = lamps.map(entry => entry.mesh.getObjectByName('FixtureLamp') as THREE.Mesh);
  if (meshes.length < 2 || meshes[0] === meshes[1] || meshes[0].geometry !== meshes[1].geometry ||
      !(meshes[0].material instanceof THREE.MeshBasicMaterial && meshes[0].material.map)) {
    throw new Error('Authored lantern instances must share the textured GLB render resources');
  }
  const lamp = lamps[0].mesh;
  const lampBounds = new THREE.Box3().setFromObject(meshes[0]);
  if (Math.abs(lampBounds.min.y - lamp.position.y + 0.18) > 0.0001 ||
      Math.abs(lampBounds.getCenter(new THREE.Vector3()).x - lamp.position.x) > 0.0001 ||
      Math.abs(lampBounds.getSize(new THREE.Vector3()).y - 0.6) > 0.0001) {
    throw new Error('Authored lantern must double its source size and rest on the placement surface');
  }
  const village = getActiveBlueprint().villages[0],
    house = village.buildings[0];
  const x = village.x + house.offsetX,
    z = village.z + house.offsetZ;
  const building = world.children.find((n) => n.position.x === x && n.position.z === z)!;
  const lights = world.children.filter((n): n is THREE.PointLight => n instanceof THREE.PointLight);
  for (const n of world.children) n.visible = n === building || n instanceof THREE.PointLight;
  building.traverse((n) => {
    if (n instanceof THREE.Mesh) n.material = new THREE.MeshLambertMaterial({ color: 0xeeeeee });
  });
  lights[0].position.set(x + house.w / 2 + 1, building.position.y + 2, z);
  lights[0].intensity = 50;
  lights[0].distance = 20;
  lights[1].intensity = 0;
  camera.position.set(x, building.position.y + 1.7, z);
  camera.lookAt(x - house.w / 2, building.position.y + 1.7, z);
  lights[0].castShadow = false;
  const leakingLight = luminance(world, camera);
  // The first lit render also uploads renderer-owned fallback textures.
  // Compare against this warm baseline before allocating actual shadow maps.
  const propsMemoryBaseline = { geometries: geometryBaseline, textures: renderer.info.memory.textures };
  const sceneCamera = camera.clone();
  const lampScene = new THREE.Scene();
  lampScene.add(lamp);
  lamp.visible = true;
  sceneCamera.position.copy(lamp.position).add(new THREE.Vector3(0, 0, 0.65));
  sceneCamera.lookAt(lamp.position);
  const importedLampPixels = luminance(lampScene, sceneCamera);
  lights[0].castShadow = true;
  lights[0].shadow.needsUpdate = true;
  const blockedLight = luminance(world, camera);
  // Use the production disc, depth map and mirror pass with fixed time and camera poses.
  const water = world.children.find(node => node.userData.debugLayer === 'water')!;
  const waterScene = new THREE.Scene();
  waterScene.background = new THREE.Color(0x98c0ea);
  waterScene.add(water);
  water.visible = true;
  const waterCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 350);
  const pool = getActiveBlueprint().bogPools[0];
  const { centerX, centerZ, radius } = props.getBogShoreDepthInfo(pool.x, pool.z)!;
  waterCamera.position.set(pool.x, 8, pool.z);
  waterCamera.lookAt(pool.x + 1, -3, pool.z);
  const downReflection = props.renderWaterReflection(renderer, waterScene, waterCamera, true);
  const waterDown = luminance(waterScene, waterCamera);
  const waterPixels = pixels.slice();
  water.visible = false;
  luminance(waterScene, waterCamera);
  const waterDrawn = waterPixels.some((value, i) => value !== pixels[i]);
  water.visible = true;
  waterCamera.lookAt(pool.x, 30, pool.z);
  props.renderWaterReflection(renderer, waterScene, waterCamera, false);
  const skyReflection = props.renderWaterReflection(renderer, waterScene, waterCamera, true);
  const waterSky = luminance(waterScene, waterCamera);
  waterCamera.position.set(centerX + radius - 2, 2, centerZ);
  waterCamera.lookAt(waterCamera.position.x, 1, centerZ - 10);
  props.renderWaterReflection(renderer, waterScene, waterCamera, false);
  const edgeReflection = props.renderWaterReflection(renderer, waterScene, waterCamera, true);
  const reflectedTransforms = verifyReflectedTransforms(renderer, waterScene, waterCamera, pool.x, pool.z,
    water as THREE.Mesh, enabled => props.renderWaterReflection(renderer, waterScene, waterCamera, enabled));
  world.add(water);
  props.dispose();
  const propsMemoryAfter = { ...renderer.info.memory };
  const restartMemoryCounts: Array<typeof propsMemoryBaseline> = [];
  for (let cycle = 0; cycle < 2; cycle++) {
    const restarted = buildArchitectureAndProps(world, textures,
      { playImpact() {} } as unknown as SoundEngine, () => {}, true);
    const houseRoot = world.children.find(node => node.position.x === x && node.position.z === z)!;
    for (const node of world.children) node.visible = node === houseRoot || node instanceof THREE.PointLight;
    houseRoot.traverse(node => {
      if (node instanceof THREE.Mesh) node.material = new THREE.MeshLambertMaterial({ color: 0xeeeeee });
    });
    const light = world.children.find(node => node instanceof THREE.PointLight) as THREE.PointLight;
    light.intensity = 50;
    light.shadow.needsUpdate = true;
    luminance(world, camera);
    restarted.dispose();
    restartMemoryCounts.push({ ...renderer.info.memory });
  }
  // Exercise the production terrain shader across a depth gradient at two swash phases.
  const terrain = new TerrainChunkManager(await ComputeEngine.create(), texture);
  const depth = new THREE.DataTexture(new Uint8Array([42, 0, 0, 255, 80, 0, 0, 255]), 2, 1);
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  depth.needsUpdate = true;
  terrain.setBogShoreDepthMap(depth, centerX, centerZ, 18);
  const groundScene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xffe6bb, 3);
  sun.position.set(5, 3, 1);
  groundScene.add(terrain.group, sun, new THREE.HemisphereLight(0xbcd8ee, 0x38472b, 1));
  waterCamera.position.set(centerX, 9, centerZ + 8);
  waterCamera.lookAt(centerX, -1, centerZ);
  terrain.update(waterCamera);
  function shorelineHash(time: number, wind: number) {
    terrain.setLightingState(0.8, time, wind);
    luminance(groundScene, waterCamera);
    let hash = 2166136261;
    for (const channel of pixels) hash = Math.imul(hash ^ channel, 16777619);
    return hash >>> 0;
  }
  const shoreCalm = shorelineHash(2, 0.25);
  const shoreWind = shorelineHash(7, 1.8);
  terrain.dispose();
  depth.dispose();
  // Stand on the southeast leg and turn in place. Isolate deck pixels from the sleepers and scenery.
  const trailWorld = new THREE.Scene();
  const trailProps = buildArchitectureAndProps(trailWorld, textures, {} as SoundEngine, () => {}, true);
  const deck = trailWorld.children.find(node => node.userData.debugName === 'Swamp Boardwalk Planks')!;
  const deckScene = new THREE.Scene();
  deckScene.background = new THREE.Color(0);
  deckScene.add(deck, new THREE.AmbientLight(0xffffff, 1));
  const zone = trailProps.boardwalkZones[Math.floor(trailProps.boardwalkZones.length * 0.64)];
  const trailCamera = new THREE.PerspectiveCamera(70, 1, 0.1, 250);
  trailCamera.position.set(zone.cx!, zone.y + 1.65, zone.cz!);
  function deckLuminance(direction: number) {
    trailCamera.lookAt(zone.cx! + direction, trailCamera.position.y - 0.65, zone.cz! + direction);
    const planes = extractFrustumPlanes(trailCamera, new Float32Array(24));
    trailProps.updateDynamicProps(0, zone.cx!, zone.cz!, undefined, planes, 110);
    return luminance(deckScene, trailCamera);
  }
  const deckNW = deckLuminance(-1);
  const deckSE = deckLuminance(1);
  trailProps.dispose();
  texture.dispose();
  weather.dispose();
  shelters.dispose();
  renderer.dispose();
  const workerTerrainMeshes = await verifyTerrainWorker();
  const workerGrassTiles = await verifyGrassWorker();
  const packedGrassInstances = await verifyPackedGrass();
  const result = {
    importedLampPixels, reflectedTransforms, packedGrassInstances, workerGrassTiles, workerTerrainMeshes, deckNW, deckSE, shoreCalm, shoreWind, waterDown, waterSky, waterDrawn, downReflection, skyReflection, edgeReflection,
    grassBefore,
    grassPitched,
    grassPacked,
    rainBefore,
    rainCovered,
    rainRestored,
    leakingLight,
    blockedLight,
    propsMemoryBaseline,
    propsMemoryAfter,
    restartMemoryCounts,
  };
  function check(condition: boolean, message: string) {
    if (!condition) throw new Error(message + ': ' + JSON.stringify(result));
  }
  check(importedLampPixels > 0, 'Authored lamp must render');
  check(propsMemoryAfter.geometries === propsMemoryBaseline.geometries, 'Prop geometry memory must return to baseline');
  check(propsMemoryAfter.textures === propsMemoryBaseline.textures, 'Prop texture/shadow memory must return to baseline');
  check(restartMemoryCounts.every(count => count.geometries === propsMemoryBaseline.geometries &&
    count.textures === propsMemoryBaseline.textures), 'Restarts must release rendered geometries and shadow textures');
  check(deckNW > 0 && deckSE > 0, 'Boardwalk deck must render facing NW and SE');
  check(shoreCalm !== shoreWind, 'The two shoreline states must produce different pixels');
  check(!skyReflection, 'Looking above the lake must skip the mirror pass');
  check(waterDrawn && downReflection && edgeReflection, 'Water and partial-disc reflections must render');
  check(result.grassBefore > 0, 'Vegetation fixture must render');
  check(result.grassPitched === 0, 'Tent must exclude vegetation');
  check(result.grassPacked === result.grassBefore, 'Packing must restore vegetation');
  check(result.rainBefore > 0, 'Rain fixture must render');
  check(result.rainCovered === 0, 'Intact roof must exclude rain');
  check(result.rainRestored === result.rainBefore, 'Uncovered rain must remain visible');
  check(result.leakingLight > 0, 'Unshadowed fixture must show leaking light');
  check(result.blockedLight < result.leakingLight * 0.05, 'House must occlude the pooled light');
  return result;
}

const output = document.querySelector<HTMLPreElement>('#results')!;
try {
  output.textContent = JSON.stringify(await verify(), null, 2);
  output.dataset.status = 'passed';
} catch (error) {
  output.textContent = error instanceof Error ? error.stack! : String(error);
  output.dataset.status = 'failed';
}
