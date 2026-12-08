// Library-only Vitest run for @wc/ui (used when the whole app build is unavailable).
// npx vitest run -c projects/wc-ui/vitest.lib.config.mjs
import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: false } },
  esbuild: { tsconfigRaw: { compilerOptions: { experimentalDecorators: true } } },
  test: {
    root: 'projects/wc-ui/src',
    include: ['**/*.spec.ts'],
    // Component specs need the Angular compiler (signal inputs): they run through `ng test` (libraries.spec.ts).
    exclude: ['lib/forms/forms.spec.ts', 'lib/core/icon.component.spec.ts'],
    globals: true,
    environment: 'jsdom',
  },
});
