import { checkBrowserFixture } from './check-browser-fixture.mjs';

await checkBrowserFixture('water-sim-core.html', 'Phase 01 water sim GPU checks', [
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
]);
