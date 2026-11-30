/**
 * FinancialKeyMatcher — Deterministic 4-stage tokenization and boundary-aware
 * compound detection algorithm for internal financial key confidentiality.
 * Secondary defense-in-depth; StorefrontProductDto remains the primary allowlist.
 */

export class FinancialKeyMatcher {
  private static readonly EXACT_FINANCIAL_TOKENS = new Set<string>([
    'cost', 'costs', 'wholesale', 'supplier', 'suppliers',
    'margin', 'margins', 'markup', 'markups', 'purchase',
    'cogs', 'landed', 'buyprice', 'buyingprice',
    'costprice', 'unitcost', 'landedcost'
  ]);

  private static readonly SAFE_EXEMPT_TOKENS = new Set<string>([
    'costume', 'costumes', 'customer', 'customers',
    'custom', 'customs', 'accost', 'accosted', 'accosting', 'accosts'
  ]);

  // Ordered longest-first for greedy prefix/suffix stripping on repeated compounds
  private static readonly EXEMPT_BOUNDARY_WORDS = [
    'accosting', 'customers', 'accosted', 'costumes',
    'customer', 'costume', 'customs', 'accosts', 'custom', 'accost'
  ] as const;

  // Checked BEFORE exemption stripping so overlapping terms (e.g. 'accostprice') are never hidden
  private static readonly STRONG_COMPOUND_STEMS = [
    'wholesale', 'supplier', 'margin', 'markup', 'purchase',
    'buyingprice', 'buyprice', 'landedcost', 'costprice', 'unitcost'
  ] as const;

  private static readonly SHORT_BOUNDARY_STEMS = ['cost', 'cogs', 'landed'] as const;

  private static readonly COMPOUND_SUFFIX_MODIFIERS = [
    'percent', 'amount', 'value', 'total', 'price', 'cents', 'basis',
    'gross', 'rate', 'base', 'val', 'pct', 'net',
    'usd', 'eur', 'gbp', 'ngn', 'cad', 'aud', 'jpy', 'inr', 'chf'
  ] as const;

  public static isProtectedFinancialKey(rawKey: string): boolean {
    if (!rawKey || typeof rawKey !== 'string') return false;

    const segments = rawKey.split(/[./\\]/).filter(s => s.length > 0);
    for (const rawSeg of segments) {
      // Strip array index brackets like items[0] -> items
      const seg = rawSeg.replace(/\[[^\]]*\]/g, ' ');
      const tokens = seg
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2') // Acronym boundary: COGSAmount -> COGS Amount
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')    // camelCase / PascalCase boundary
        .replace(/[_\-:\s"']+/g, ' ')
        .toLowerCase()
        .split(' ')
        .map(t => t.replace(/[^a-z0-9]/g, ''))
        .filter(t => t.length > 0);

      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];

        // Stage 3a: Exact safe token skipped for THIS token only
        if (this.SAFE_EXEMPT_TOKENS.has(token)) {
          continue;
        }

        // Stage 3b: Exact financial token match
        if (this.EXACT_FINANCIAL_TOKENS.has(token)) {
          return true;
        }

        // Stage 3c: Two-token financial phrases ('buy price', 'buying price')
        if ((token === 'buy' || token === 'buying') && tokens[i + 1] === 'price') {
          return true;
        }

        // Stage 4: Single-token boundary-aware compound detection
        if (this.matchesCompoundFinancialToken(token)) {
          return true;
        }
      }
    }

    return false;
  }

  private static matchesCompoundFinancialToken(token: string): boolean {
    // 4a. Strong unambiguous stems checked BEFORE exemption stripping (prevents overlap hiding like 'accostprice')
    for (const stem of this.STRONG_COMPOUND_STEMS) {
      if (token.includes(stem)) {
        return true;
      }
    }

    // 4b. Iteratively strip exact leading/trailing exempt words (handles repeated occurrences cleanly)
    let rem = token;
    let changed = true;
    while (changed && rem.length > 0) {
      changed = false;
      for (const exempt of this.EXEMPT_BOUNDARY_WORDS) {
        if (rem.startsWith(exempt)) {
          rem = rem.slice(exempt.length);
          changed = true;
          break;
        }
        if (rem.endsWith(exempt)) {
          rem = rem.slice(0, rem.length - exempt.length);
          changed = true;
          break;
        }
      }
    }

    if (rem.length === 0) return false;
    if (this.EXACT_FINANCIAL_TOKENS.has(rem)) return true;

    // 4c. Strip trailing financial value/currency modifiers (e.g. 'unitcostusd' -> 'unitcost')
    let stripped = rem;
    let modChanged = true;
    while (modChanged && stripped.length > 0) {
      modChanged = false;
      for (const suffix of this.COMPOUND_SUFFIX_MODIFIERS) {
        if (stripped.length > suffix.length && stripped.endsWith(suffix)) {
          stripped = stripped.slice(0, stripped.length - suffix.length);
          modChanged = true;
          break;
        }
      }
    }

    if (this.EXACT_FINANCIAL_TOKENS.has(stripped)) return true;

    // Boundary-only short stem check (prefix or suffix only — rejects mid-word benign substrings like 'lacoste')
    for (const shortStem of this.SHORT_BOUNDARY_STEMS) {
      if (
        rem.startsWith(shortStem) || rem.endsWith(shortStem) ||
        stripped.startsWith(shortStem) || stripped.endsWith(shortStem)
      ) {
        return true;
      }
    }

    return false;
  }
}
