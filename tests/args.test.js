import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, getUsageMessage } from '../src/lib/args.js';

describe('parseArgs', () => {
  it('parses /runner:<id> with a numeric ID', () => {
    const result = parseArgs(['/runner:12345']);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.mode, 'runner');
      assert.equal(result.value.runnerId, '12345');
    }
  });

  it('parses /runner:<id> case-insensitively', () => {
    const result = parseArgs(['/Runner:ABC123']);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.mode, 'runner');
      assert.equal(result.value.runnerId, 'ABC123');
    }
  });

  it('trims whitespace from runner ID', () => {
    const result = parseArgs(['/runner:  999  ']);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.runnerId, '999');
    }
  });

  it('parses /challenges', () => {
    const result = parseArgs(['/challenges']);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.mode, 'challenges');
    }
  });

  it('parses /challenges case-insensitively', () => {
    const result = parseArgs(['/Challenges']);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.mode, 'challenges');
    }
  });

  it('parses /plan:<id>', () => {
    const result = parseArgs(['/plan:12345']);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.mode, 'plan');
      assert.equal(result.value.runnerId, '12345');
    }
  });

  it('parses /plan:<id> case-insensitively', () => {
    const result = parseArgs(['/Plan:999']);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.mode, 'plan');
      assert.equal(result.value.runnerId, '999');
    }
  });

  it('parses /runner without an explicit ID', () => {
    const result = parseArgs(['/runner']);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.mode, 'runner');
      assert.equal(result.value.runnerId, null);
    }
  });

  it('parses /plan without an explicit ID', () => {
    const result = parseArgs(['/plan']);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.mode, 'plan');
      assert.equal(result.value.runnerId, null);
    }
  });

  it('rejects missing arguments', () => {
    const result = parseArgs([]);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /no arguments/i);
    }
  });

  it('rejects multiple arguments', () => {
    const result = parseArgs(['/runner:1', '/challenges']);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /only one switch/i);
    }
  });

  it('rejects empty runner ID', () => {
    const result = parseArgs(['/runner:']);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /must not be empty/i);
    }
  });

  it('rejects whitespace-only runner ID', () => {
    const result = parseArgs(['/runner:   ']);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /must not be empty/i);
    }
  });

  it('rejects unrecognised arguments', () => {
    const result = parseArgs(['/help']);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /unrecognised argument/i);
    }
  });
});

describe('getUsageMessage', () => {
  it('returns usage text for all switches', () => {
    const usage = getUsageMessage();
    assert.match(usage, /\/runner/);
    assert.match(usage, /\/challenges/);
    assert.match(usage, /\/plan/);
    assert.match(usage, /config\.local\.json/i);
  });
});
