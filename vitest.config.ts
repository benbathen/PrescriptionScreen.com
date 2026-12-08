import { defineConfig, Plugin } from 'vitest/config';
import fs from 'node:fs';
import path from 'node:path';

function angularTemplateInlinePlugin(): Plugin {
  return {
    name: 'angular-template-inline',
    transform(code: string, id: string) {
      const cleanId = id.split('?')[0];
      if (!cleanId.endsWith('.ts') || cleanId.includes('node_modules')) {
        return;
      }
      let transformed = code;

      // Replace templateUrl: './foo.html' with template: `...`
      transformed = transformed.replace(/templateUrl:\s*['"]([^'"]+)['"]/g, (_match: string, relPath: string) => {
        const fullPath = path.resolve(path.dirname(id), relPath);
        if (fs.existsSync(fullPath)) {
          const content = fs.readFileSync(fullPath, 'utf-8');
          return `template: ${JSON.stringify(content)}`;
        }
        return _match;
      });
      // Replace styleUrl: './foo.css' with styles: []
      transformed = transformed.replace(/styleUrl:\s*['"]([^'"]+)['"]/g, 'styles: []');
      // Replace styleUrls: [...] with styles: []
      transformed = transformed.replace(/styleUrls:\s*\[[^\]]*\]/g, 'styles: []');
      return { code: transformed };
    },
  };
}

export default defineConfig({
  plugins: [angularTemplateInlinePlugin()],
  test: {
    environment: 'happy-dom',
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.spec.ts'],
    hookTimeout: 25000,
    testTimeout: 25000,
    isolate: false,
    onConsoleLog() {
      return false;
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/app/**/*.ts'],
      exclude: [
        'src/app/**/*.spec.ts',
        'src/app/**/*.models.ts',
        'src/app/models/**',
        'src/app/app.config.ts',
        'src/app/app.config.server.ts',
        'src/app/app.routes.ts',
        'src/app/app.routes.server.ts',
        'src/app/services/pdf-report.ts',
        'src/app/services/safety-engine.ts',
      ],
    },
  },
});
