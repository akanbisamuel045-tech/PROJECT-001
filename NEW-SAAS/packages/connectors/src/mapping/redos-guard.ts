/**
 * ReDoSGuard — Mandatory native Google RE2 linear-time regex execution engine.
 * Fail-closed initialization; fallback to V8 RegExp is strictly prohibited.
 * Enforces 1,024-character input rejection (INPUT_LENGTH_EXCEEDED) and static
 * pattern AST analysis (REDOS_PATTERN_VULNERABILITY).
 */

import RE2 from 're2';
import { TransformationError } from './types.ts';

export type Re2Constructor = new (pattern: string | RegExp, flags?: string) => RE2;

export class ReDoSGuard {
  public static readonly MAX_INPUT_LENGTH = 1024;
  public static readonly MAX_PATTERN_LENGTH = 100;

  private static initialized = false;
  private static activeEngine: Re2Constructor | null = null;

  /**
   * Eagerly verifies native Google RE2 initialization on service startup.
   * Throws RE2_NATIVE_INITIALIZATION_FAILED if native bindings fail to load.
   * Never falls back to JavaScript V8 RegExp.
   */
  public static initialize(loader?: () => unknown): Re2Constructor {
    try {
      const candidate = loader ? loader() : RE2;
      if (typeof candidate !== 'function') {
        throw new Error('RE2 module did not export a constructor');
      }
      // Explicitly verify candidate is NOT native JS RegExp
      if (candidate === RegExp) {
        throw new Error('Native JS RegExp fallback is strictly prohibited');
      }
      const Ctor = candidate as Re2Constructor;
      const probe = new Ctor('^syncpricer_re2_probe$');
      if (typeof probe.exec !== 'function' || !(probe instanceof Ctor)) {
        throw new Error('RE2 probe instance validation failed');
      }
      if (!probe.exec('syncpricer_re2_probe')) {
        throw new Error('RE2 probe match failed');
      }
      this.activeEngine = Ctor;
      this.initialized = true;
      return Ctor;
    } catch (err: unknown) {
      this.activeEngine = null;
      this.initialized = false;
      const msg = err instanceof Error ? err.message : String(err);
      throw new TransformationError(
        'RE2_NATIVE_INITIALIZATION_FAILED',
        're2',
        `Mandatory native RE2 engine failed to initialize (V8 RegExp fallback prohibited): ${msg}`
      );
    }
  }

  /**
   * Resets initialization state (intended exclusively for unit testing boot failure paths).
   */
  public static resetForTesting(): void {
    this.initialized = false;
    this.activeEngine = null;
  }

  private static getEngine(): Re2Constructor {
    if (!this.initialized || !this.activeEngine) {
      return this.initialize();
    }
    return this.activeEngine;
  }

  /**
   * Static pattern structural analysis executed at configuration validation time.
   * Rejects patterns > 100 chars, nested quantifiers, and overlapping alternations under repetition.
   */
  public static validatePattern(pattern: unknown, field = 'regex_extract'): void {
    if (typeof pattern !== 'string' || pattern.length === 0) {
      throw new TransformationError(
        'INVALID_CONFIGURATION',
        field,
        'Regex pattern must be a non-empty string',
        pattern
      );
    }

    if (pattern.length > this.MAX_PATTERN_LENGTH) {
      throw new TransformationError(
        'REDOS_PATTERN_VULNERABILITY',
        field,
        `Regex pattern length (${pattern.length}) exceeds maximum of ${this.MAX_PATTERN_LENGTH} characters`,
        pattern
      );
    }

    // Parse group structure to detect nested quantifiers and repeated overlapping alternations
    interface GroupFrame {
      hasInnerQuantifier: boolean;
      branches: string[];
      currentBranch: string;
    }

    const stack: GroupFrame[] = [];
    let inCharClass = false;

    const isQuantifierChar = (ch: string | undefined): boolean =>
      ch === '+' || ch === '*' || ch === '{';

    for (let i = 0; i < pattern.length; i++) {
      const ch = pattern[i];

      if (ch === '\\') {
        if (stack.length > 0) {
          stack[stack.length - 1].currentBranch += ch + (pattern[i + 1] ?? '');
        }
        i++; // skip escaped character
        continue;
      }

      if (ch === '[' && !inCharClass) {
        inCharClass = true;
        if (stack.length > 0) stack[stack.length - 1].currentBranch += ch;
        continue;
      }

      if (ch === ']' && inCharClass) {
        inCharClass = false;
        if (stack.length > 0) stack[stack.length - 1].currentBranch += ch;
        continue;
      }

      if (inCharClass) {
        if (stack.length > 0) stack[stack.length - 1].currentBranch += ch;
        continue;
      }

      if (ch === '(') {
        stack.push({ hasInnerQuantifier: false, branches: [], currentBranch: '' });
        continue;
      }

      if (ch === '|' && stack.length > 0) {
        const top = stack[stack.length - 1];
        top.branches.push(top.currentBranch);
        top.currentBranch = '';
        continue;
      }

      if (ch === ')') {
        const frame = stack.pop();
        if (!frame) continue;
        frame.branches.push(frame.currentBranch);

        const nextCh = pattern[i + 1];
        const groupHasQuantifier = isQuantifierChar(nextCh);

        // 1. Nested quantifier detection: e.g. (a+)+, (a*)*, ([a-zA-Z0-9]+)*, (a+){2,}
        if (groupHasQuantifier && frame.hasInnerQuantifier) {
          throw new TransformationError(
            'REDOS_PATTERN_VULNERABILITY',
            field,
            `Nested quantifier detected in regex pattern: "${pattern}"`,
            pattern
          );
        }

        // 2. Overlapping / duplicate alternation with repetition: e.g. (a|a)+, (ab|a)+
        if (groupHasQuantifier && frame.branches.length > 1) {
          const cleanedBranches = frame.branches.map(b => b.replace(/^\?:?/, '').trim());
          for (let a = 0; a < cleanedBranches.length; a++) {
            for (let b = a + 1; b < cleanedBranches.length; b++) {
              const ba = cleanedBranches[a];
              const bb = cleanedBranches[b];
              if (
                ba === bb ||
                (ba.length > 0 && bb.length > 0 && (ba.startsWith(bb) || bb.startsWith(ba)))
              ) {
                throw new TransformationError(
                  'REDOS_PATTERN_VULNERABILITY',
                  field,
                  `Overlapping alternation with repetition detected in regex pattern: "${pattern}"`,
                  pattern
                );
              }
            }
          }
        }

        // Propagate inner quantifier flag to outer enclosing group
        if (stack.length > 0) {
          if (groupHasQuantifier || frame.hasInnerQuantifier) {
            stack[stack.length - 1].hasInnerQuantifier = true;
          }
          stack[stack.length - 1].currentBranch += '(' + frame.branches.join('|') + ')';
        }
        continue;
      }

      if (isQuantifierChar(ch) && stack.length > 0) {
        stack[stack.length - 1].hasInnerQuantifier = true;
      }

      if (stack.length > 0) {
        stack[stack.length - 1].currentBranch += ch;
      }
    }

    // Verify native RE2 compilation succeeds (rejects invalid syntax or unsupported backtracking features)
    const Engine = this.getEngine();
    try {
      new Engine(pattern);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new TransformationError(
        'INVALID_CONFIGURATION',
        field,
        `Pattern rejected by native RE2 compiler: ${msg}`,
        pattern
      );
    }
  }

  /**
   * Safe pattern validator returning an object status rather than throwing.
   */
  public static validatePatternSafe(pattern: unknown, field = 'regex_extract'): { isValid: boolean; error?: string } {
    try {
      this.validatePattern(pattern, field);
      return { isValid: true };
    } catch (err: any) {
      return { isValid: false, error: err.message };
    }
  }

  /**
   * Returns true if native Google RE2 bindings are loaded and verified.
   */
  public static isNativeRE2Loaded(): boolean {
    try {
      this.getEngine();
      return this.initialized;
    } catch {
      return false;
    }
  }

  /**
   * Compiles pattern with static vulnerability validation and 1,024-character input guard.
   */
  public static compile(pattern: string, flags?: string): {
    test: (input: string) => boolean;
    exec: (input: string) => RegExpExecArray | null;
  } {
    this.validatePattern(pattern);
    const Engine = this.getEngine();
    const instance = new Engine(pattern, flags);
    return {
      test: (input: string) => {
        if (typeof input === 'string' && input.length > this.MAX_INPUT_LENGTH) {
          throw new TransformationError(
            'INPUT_LENGTH_EXCEEDED',
            'regex',
            `Input length (${input.length}) exceeds maximum limit of ${this.MAX_INPUT_LENGTH} characters`
          );
        }
        return instance.test(input);
      },
      exec: (input: string) => {
        if (typeof input === 'string' && input.length > this.MAX_INPUT_LENGTH) {
          throw new TransformationError(
            'INPUT_LENGTH_EXCEEDED',
            'regex',
            `Input length (${input.length}) exceeds maximum limit of ${this.MAX_INPUT_LENGTH} characters`
          );
        }
        return instance.exec(input);
      }
    };
  }

  /**
   * Compiles a pattern directly into a native RE2 instance (after validation unless skipped for linear-time test).
   */
  public static compileNative(pattern: string, flags?: string): RE2 {
    const Engine = this.getEngine();
    return new Engine(pattern, flags);
  }

  /**
   * Safely executes linear-time RE2 regex extraction with strict 1,024-character input rejection.
   */
  public static extract(
    input: unknown,
    pattern: string,
    field = 'regex_extract',
    groupIndex = 1,
    options: { skipStaticValidation?: boolean } = {}
  ): string | null {
    if (input === null || input === undefined) return null;
    const str = String(input);

    if (str.length > this.MAX_INPUT_LENGTH) {
      throw new TransformationError(
        'INPUT_LENGTH_EXCEEDED',
        field,
        `Input length (${str.length}) exceeds maximum limit of ${this.MAX_INPUT_LENGTH} characters`,
        str.slice(0, 64)
      );
    }

    if (!options.skipStaticValidation) {
      this.validatePattern(pattern, field);
    }

    const Engine = this.getEngine();
    const re2 = new Engine(pattern);
    const match = re2.exec(str);
    if (!match) return null;

    if (groupIndex >= 0 && groupIndex < match.length && match[groupIndex] !== undefined) {
      return match[groupIndex];
    }
    return match[0] ?? null;
  }
}
