import { checkBrowserFixture } from './check-browser-fixture.mjs';

await checkBrowserFixture('water-stream-rendering.html', 'Phase 02 stream GPU checks', [
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
]);
