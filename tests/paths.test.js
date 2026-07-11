import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getProjectRoot, isPackaged } from '../src/lib/paths.js';

describe('paths', () => {
  it('reports not packaged during development', () => {
    assert.equal(isPackaged(), false);
  });

  it('resolves project root to repository root in development', () => {
    const expectedRoot = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '..',
    );
    assert.equal(getProjectRoot(), expectedRoot);
  });
});
