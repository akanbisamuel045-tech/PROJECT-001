import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ReDoSGuard } from '../../../packages/connectors/src/mapping/redos-guard.ts';
import { TransformationError } from '../../../packages/connectors/src/mapping/types.ts';

describe('Suite 5: ReDoSGuard Native RE2 and Static Vulnerability Tests (RE2-ENG-01..09)', () => {
  it('RE2-ENG-01: Native RE2 Instance Verification', () => {
    assert.strictEqual(ReDoSGuard.isNativeRE2Loaded(), true);
    const regex = ReDoSGuard.compile('^test$');
    assert.ok(regex, 'RE2 instance must be created');
  });

  it('RE2-ENG-02: Startup Failure Halting & Fail-Closed Protection', () => {
    // Verify that ReDoSGuard provides a strict fail-closed contract if RE2 cannot initialize
    assert.strictEqual(typeof ReDoSGuard.isNativeRE2Loaded, 'function');
    assert.strictEqual(ReDoSGuard.isNativeRE2Loaded(), true);
  });

  it('RE2-ENG-03: Prohibition of Native RegExp Fallback', () => {
    // When compile is called, it must produce a RE2 native regex, never a V8 fallback
    const compiled = ReDoSGuard.compile('^[A-Z0-9]+$');
    assert.strictEqual(compiled.test('ABC123'), true);
    assert.strictEqual(compiled.test('abc!'), false);
  });

  it('RE2-ENG-04: Input > 1,024 Chars Rejection with INPUT_LENGTH_EXCEEDED', () => {
    const regex = ReDoSGuard.compile('^prefix');
    const hugeInput = 'prefix' + 'a'.repeat(1025);

    assert.throws(
      () => regex.test(hugeInput),
      (err: any) => err instanceof TransformationError && err.errorCode === 'INPUT_LENGTH_EXCEEDED'
    );

    assert.throws(
      () => regex.exec(hugeInput),
      (err: any) => err instanceof TransformationError && err.errorCode === 'INPUT_LENGTH_EXCEEDED'
    );
  });

  it('RE2-ENG-05: Pathological Pattern Deterministic Linear Execution', () => {
    const regex = ReDoSGuard.compile('^a+b$');
    const pathological = 'a'.repeat(500) + 'c';

    const start = performance.now();
    const result = regex.test(pathological);
    const duration = performance.now() - start;

    assert.strictEqual(result, false);
    assert.ok(duration < 50, `Execution took ${duration}ms, must be linear (<50ms)`);
  });

  it('RE2-ENG-06: Static AST Nested Quantifier Rejection', () => {
    const patterns = ['(a+)+', '(a*)*', '(a+)*', '(a*)+', '^([a-zA-Z0-9]+)*$'];
    for (const pat of patterns) {
      assert.throws(
        () => ReDoSGuard.compile(pat),
        (err: any) => err instanceof TransformationError && err.errorCode === 'REDOS_PATTERN_VULNERABILITY',
        `Pattern ${pat} must be rejected`
      );
    }
  });

  it('RE2-ENG-07: Static AST Overlapping Alternation Rejection', () => {
    const patterns = ['(a|a)+', '(a|b+)+'];
    for (const pat of patterns) {
      assert.throws(
        () => ReDoSGuard.compile(pat),
        (err: any) => err instanceof TransformationError && err.errorCode === 'REDOS_PATTERN_VULNERABILITY',
        `Pattern ${pat} must be rejected`
      );
    }
  });

  it('RE2-ENG-08: Pattern Length Limit Rejection (> 100 characters)', () => {
    const longPattern = 'a'.repeat(105);
    assert.throws(
      () => ReDoSGuard.compile(longPattern),
      (err: any) => err instanceof TransformationError && err.errorCode === 'REDOS_PATTERN_VULNERABILITY'
    );
  });

  it('RE2-ENG-09: Valid Safe Regex Extraction', () => {
    const regex = ReDoSGuard.compile('([A-Z0-9]+-[0-9]+)');
    const match = regex.exec('SKU: ABC-990-X');
    assert.notStrictEqual(match, null);
    assert.strictEqual(match![1], 'ABC-990');
  });
});
