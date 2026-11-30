import { normalizeHeader } from './sanitizer.ts';

/**
 * Standard column aliases for intelligent, flexible header resolution.
 * Supports standard ecommerce terms across Shopify, WooCommerce, Amazon, and ERP pricelists.
 */
export const COLUMN_ALIASES: Record<string, string[]> = {
  name: [
    'product name', 'item name', 'name', 'product', 'item', 'title',
    'product title', 'item title', 'model name', 'description title'
  ],
  sku: [
    'sku', 'supplier sku', 'item code', 'product sku', 'part number',
    'part #', 'part no', 'item #', 'item no', 'product code', 'model',
    'code', 'internal sku', 'catalog sku'
  ],
  category: [
    'category', 'product category', 'cat', 'group', 'type',
    'classification', 'collection', 'department'
  ],
  brand: [
    'brand', 'manufacturer', 'mfr', 'make', 'brand name', 'vendor'
  ],
  retail_price: [
    'selling price', 'retail price', 'price', 'rate', 'price (usd)',
    'price (ngn)', 'price (eur)', 'price (gbp)', 'unit price',
    'regular price', 'standard price', 'msrp', 'list price'
  ],
  cost_price: [
    'cost price', 'supplier cost', 'wholesale price', 'cost',
    'unit cost', 'purchase price', 'buying price', 'dealer price'
  ],
  compare_at_price: [
    'compare at price', 'was price', 'original price', 'old price',
    'previous price', 'strikethrough price'
  ],
  stock_quantity: [
    'stock quantity', 'quantity', 'qty', 'stock qty', 'units',
    'available stock', 'units available', 'stock', 'inventory', 'quantity available',
    'stock level', 'on hand'
  ],
  stock_status: [
    'stock status', 'availability', 'stock state', 'status',
    'inventory status', 'availability status'
  ],
  short_description: [
    'short description', 'brief', 'summary', 'tagline', 'excerpt',
    'mini description'
  ],
  description: [
    'full description', 'description', 'details', 'overview',
    'product description', 'body'
  ],
  image_url: [
    'image url', 'image', 'photo', 'picture url', 'photo url',
    'thumbnail', 'featured image', 'image link'
  ]
};

/**
 * Resolves a field key from an incoming header string using aliases or custom mappings
 */
export function matchFieldKey(headerText: string, customMapping: Record<string, string> = {}): string | null {
  const norm = normalizeHeader(headerText);
  if (!norm) return null;

  // 1. Check custom user mapping first
  for (const [canonicalKey, mappedCol] of Object.entries(customMapping)) {
    if (normalizeHeader(mappedCol) === norm) {
      return canonicalKey;
    }
  }

  // 2. Check canonical alias dictionary
  for (const [key, aliases] of Object.entries(COLUMN_ALIASES)) {
    if (aliases.includes(norm)) {
      return key;
    }
  }

  return null;
}
