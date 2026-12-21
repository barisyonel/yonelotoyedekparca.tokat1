/**
 * Cache configuration for different data types
 * Next.js 14 Data Cache (unstable_cache)
 */

export const CACHE_TAGS = {
  PRODUCTS: 'products',
  CATEGORIES: 'categories',
  SLIDERS: 'sliders',
  HOME_SLIDERS: 'home-sliders',
  PRODUCT_DETAIL: 'product-detail',
} as const;

export const CACHE_REVALIDATE = {
  PRODUCTS: 60 * 10, // 10 minutes — katalog listesi
  CATEGORIES: 60 * 60, // 1 hour
  SLIDERS: 60 * 30, // 30 minutes
  PRODUCT_DETAIL: 60 * 15, // 15 minutes
} as const;

/**
 * Generate cache key from parameters
 */
export function generateCacheKey(prefix: string, params: Record<string, unknown>): string {
  const sortedParams = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return `${prefix}:${sortedParams}`;
}

/**
 * Cache invalidation helpers
 * (Bu fonksiyonlar Server Actions'da kullanılacak)
 */
export async function revalidateProducts() {
  const { revalidateTag } = await import('next/cache');
  revalidateTag(CACHE_TAGS.PRODUCTS);
}

export async function revalidateSliders() {
  const { revalidateTag } = await import('next/cache');
  revalidateTag(CACHE_TAGS.SLIDERS);
}

export async function revalidateHomeSliders() {
  const { revalidateTag } = await import('next/cache');
  revalidateTag(CACHE_TAGS.HOME_SLIDERS);
}

