import { checkBrowserFixture } from './check-browser-fixture.mjs';

await checkBrowserFixture('water-standing-rendering.html', 'Phase 03 standing-water GPU checks', [
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
]);
