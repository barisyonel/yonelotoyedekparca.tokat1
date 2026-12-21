import type { PlainCategory } from '../serializeDb';
import { slugify } from './slugify';

/** Ürünler listesi / filtre ile aynı: /urunler/ana veya /urunler/ana/alt */
export function generateCategoryPagePath(
  category: Pick<PlainCategory, 'Name'>,
  parent?: Pick<PlainCategory, 'Name'> | null,
): string {
  if (parent) {
    return `${slugify(parent.Name)}/${slugify(category.Name)}`;
  }
  return slugify(category.Name);
}

/**
 * Kategori sayfasının tek (canonical) yolu.
 * Alt kategori: ana/alt, yalnızca ana veya alt kategorisiz marka: ana.
 */
export function getCanonicalCategoryPath(
  activeCategory: Pick<PlainCategory, 'Id' | 'Name'> | null,
  parentCategory: Pick<PlainCategory, 'Id' | 'Name'> | null,
): string | null {
  if (activeCategory && parentCategory && activeCategory.Id !== parentCategory.Id) {
    return generateCategoryPagePath(activeCategory, parentCategory);
  }
  const single = activeCategory ?? parentCategory;
  return single ? generateCategoryPagePath(single, null) : null;
}

/** DB ağacından sitemap için benzersiz kategori path listesi */
export function collectCategoryPathsFromTree(categories: PlainCategory[]): string[] {
  const paths = new Set<string>();

  for (const cat of categories) {
    if (cat.SubCategories && cat.SubCategories.length > 0) {
      paths.add(generateCategoryPagePath(cat));
      for (const sub of cat.SubCategories) {
        paths.add(generateCategoryPagePath(sub, cat));
      }
    } else {
      paths.add(generateCategoryPagePath(cat));
    }
  }

  return [...paths];
}
