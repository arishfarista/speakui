import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { A2UI_PROTOCOL_VERSION } from '../src/index.js';

const coreDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const repoRoot = resolve(coreDir, '../..');

function collectSourceFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx|mts|js|mjs)$/.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

describe('@speakui/core package boundary', () => {
  it('pins A2UI protocol version 1.0', () => {
    expect(A2UI_PROTOCOL_VERSION).toBe('1.0');
  });

  it('has zero React or DOM dependencies in package.json', () => {
    const pkg = JSON.parse(readFileSync(join(coreDir, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
    };

    const allDeps = [
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.peerDependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {}),
      ...Object.keys(pkg.optionalDependencies ?? {}),
    ];

    const forbidden = ['react', 'react-dom', '@types/react', '@types/react-dom'];
    for (const dep of forbidden) {
      expect(allDeps).not.toContain(dep);
    }
  });

  it('does not enable DOM TypeScript libs in packages/core/tsconfig.json', () => {
    const baseTsconfig = JSON.parse(readFileSync(join(repoRoot, 'tsconfig.base.json'), 'utf8')) as {
      compilerOptions?: { lib?: string[] };
    };
    const coreTsconfig = JSON.parse(readFileSync(join(coreDir, 'tsconfig.json'), 'utf8')) as {
      compilerOptions?: { lib?: string[] };
    };

    const effectiveLibs =
      coreTsconfig.compilerOptions?.lib ?? baseTsconfig.compilerOptions?.lib ?? [];

    expect(effectiveLibs).not.toContain('DOM');
    expect(effectiveLibs).not.toContain('DOM.Iterable');
  });

  it('contains no React imports or DOM global references in src/', () => {
    const srcFiles = collectSourceFiles(join(coreDir, 'src'));
    expect(srcFiles.length).toBeGreaterThan(0);

    const reactImportPattern = /from\s+["']react(-dom)?(\/[^"']*)?["']/;
    const domGlobalPattern =
      /\b(window|document|HTMLElement|Element|MutationObserver|localStorage|sessionStorage)\b/;

    for (const file of srcFiles) {
      const content = readFileSync(file, 'utf8');
      expect(content, `${file} must not import React`).not.toMatch(reactImportPattern);
      expect(content, `${file} must not reference DOM globals`).not.toMatch(domGlobalPattern);
    }
  });
});
