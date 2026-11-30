import { checkBrowserFixture } from './check-browser-fixture.mjs';

await checkBrowserFixture('water-splashes-rendering.html', 'Phase 06 3D water splashes GPU checks', [
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
]);
