import { checkBrowserFixture } from './check-browser-fixture.mjs';

await checkBrowserFixture('navigation-training.html', 'Navigation training browser checks', [
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
]);
