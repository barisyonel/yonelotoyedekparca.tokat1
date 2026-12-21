import { unstable_cache } from 'next/cache';
import { getConnection, sql } from '../db';
import { CACHE_REVALIDATE, CACHE_TAGS, generateCacheKey } from '../cache';
import { Product, CreateProductDto, UpdateProductDto } from '../models/Product';
import { toPlainProduct, type PlainCategory, type PlainProduct } from '../serializeDb';
import CategoriesRepository from './CategoriesRepository';

/** Türkçe İ/ı dahil "iveco" eşleşmesi */
function categoryMatchesIveco(name: string): boolean {
  return name
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/\u0307/g, '')
    .includes('iveco');
}

function collectIvecoCategoryIds(categories: PlainCategory[]): number[] {
  const ids = new Set<number>();
  for (const cat of categories) {
    if (categoryMatchesIveco(cat.Name)) {
      ids.add(cat.Id);
      cat.SubCategories?.forEach((sub) => ids.add(sub.Id));
    } else {
      cat.SubCategories?.forEach((sub) => {
        if (categoryMatchesIveco(sub.Name)) ids.add(sub.Id);
      });
    }
  }
  return [...ids];
}

async function fetchFeaturedIvecoForHome(): Promise<{
  products: PlainProduct[];
  total: number;
}> {
  if (process.env.NEXT_PHASE === 'phase-production-build') {
    return { products: [], total: 0 };
  }
  // Hata durumunda throw edilir: boş sonuç unstable_cache'e yazılmasın (çağıran taraf yakalar)
  const categories = await CategoriesRepository.findAll();
  const ivecoIds = collectIvecoCategoryIds(categories);

  let result = { products: [] as Product[], total: 0 };

  if (ivecoIds.length > 0) {
    result = await ProductsRepository.findAll({
      limit: 6,
      categoryIds: ivecoIds,
      sort: 'newest',
    });
  }

  if (result.products.length === 0) {
    result = await ProductsRepository.findAll({
      limit: 6,
      search: 'iveco',
      sort: 'newest',
    });
  }

  if (result.products.length === 0) {
    result = await ProductsRepository.findAll({ limit: 6, sort: 'newest' });
  }

  return {
    products: result.products.map(toPlainProduct),
    total: result.total,
  };
}

class ProductsRepository {
  // GET - All products with pagination and filters
  static async findAll(params?: {
    page?: number;
    limit?: number;
    search?: string;
    categoryId?: number;
    /** Ana kategori + alt kategoriler dahil filtre (categoryId yerine öncelikli) */
    categoryIds?: number[];
    subCategory?: string;
    sort?: string;
  }): Promise<{ products: Product[]; total: number }> {
    const pool = await getConnection();
    const page = params?.page || 1;
    const limit = params?.limit || 30;
    const offset = (page - 1) * limit;
    const sort = params?.sort || 'newest';

    let queryStr = `
      SELECT 
        p.Id, p.Name, p.Description, p.ImageUrl, p.CloudinaryPublicId,
        p.CategoryId, p.SubCategoryId, p.CreatedAt,
        c.Name as CategoryName,
        sc.Name as SubCategoryName
      FROM Products p
      LEFT JOIN Categories c ON p.CategoryId = c.Id
      LEFT JOIN Categories sc ON p.SubCategoryId = sc.Id
      WHERE 1=1
    `;

    const request = pool.request();

    if (params?.search) {
      queryStr += ` AND (
        p.Name COLLATE Latin1_General_CI_AI LIKE '%' + @search + '%'
        OR p.Description COLLATE Latin1_General_CI_AI LIKE '%' + @search + '%'
        OR c.Name COLLATE Latin1_General_CI_AI LIKE '%' + @search + '%'
        OR sc.Name COLLATE Latin1_General_CI_AI LIKE '%' + @search + '%'
      )`;
      request.input('search', sql.NVarChar, params.search);
    }

    // Kategori filtreleme — tek ID veya ana+alt kategori listesi
    const filterIds =
      params?.categoryIds && params.categoryIds.length > 0
        ? params.categoryIds
        : params?.categoryId
          ? [params.categoryId]
          : [];

    if (filterIds.length === 1) {
      queryStr += ` AND (p.CategoryId = @categoryId OR p.SubCategoryId = @categoryId)`;
      request.input('categoryId', sql.Int, filterIds[0]);
    } else if (filterIds.length > 1) {
      const placeholders = filterIds.map((_, i) => `@catId${i}`).join(', ');
      queryStr += ` AND (p.CategoryId IN (${placeholders}) OR p.SubCategoryId IN (${placeholders}))`;
      filterIds.forEach((id, i) => {
        request.input(`catId${i}`, sql.Int, id);
      });
    }

    if (params?.subCategory && params.subCategory !== 'all') {
      queryStr += ` AND sc.Name = @subCategory`;
      request.input('subCategory', sql.NVarChar, params.subCategory);
    }

    // Count total
    const countQuery = queryStr.replace(/SELECT[\s\S]+FROM/, 'SELECT COUNT(*) as Total FROM');
    const countResult = await request.query(countQuery);
    const total = countResult.recordset[0].Total;

    // Add sorting
    let orderBy = 'p.CreatedAt DESC'; // Default: newest
    switch (sort) {
      case 'oldest':
        orderBy = 'p.CreatedAt ASC';
        break;
      case 'name-asc':
        orderBy = 'p.Name ASC';
        break;
      case 'name-desc':
        orderBy = 'p.Name DESC';
        break;
      case 'newest':
      default:
        orderBy = 'p.CreatedAt DESC';
        break;
    }

    // Get products with pagination
    queryStr += ` ORDER BY ${orderBy} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`;
    request.input('offset', sql.Int, offset);
    request.input('limit', sql.Int, limit);

    const result = await request.query(queryStr);
    return { products: result.recordset, total };
  }

  /** Ürünler sayfası — kısa süreli cache (Vercel'de tekrarlayan DB yükünü azaltır) */
  static async findAllForCatalog(params?: {
    page?: number;
    limit?: number;
    search?: string;
    categoryIds?: number[];
    sort?: string;
  }): Promise<{ products: Product[]; total: number }> {
    if (process.env.NEXT_PHASE === 'phase-production-build') {
      return { products: [], total: 0 };
    }

    const cacheKey = generateCacheKey('catalog-products', {
      page: params?.page ?? 1,
      limit: params?.limit ?? 12,
      search: params?.search ?? '',
      categoryIds: (params?.categoryIds ?? []).join(','),
      sort: params?.sort ?? 'newest',
    });

    return unstable_cache(
      () => ProductsRepository.findAll(params),
      [cacheKey],
      {
        tags: [CACHE_TAGS.PRODUCTS],
        revalidate: CACHE_REVALIDATE.PRODUCTS,
      },
    )();
  }

  // GET - Single product by ID
  static async findById(id: number): Promise<Product | null> {
    const pool = await getConnection();
    const result = await pool
      .request()
      .input('id', sql.Int, id)
      .query(`
        SELECT 
          p.*, 
          c.Name as CategoryName,
          sc.Name as SubCategoryName
        FROM Products p
        LEFT JOIN Categories c ON p.CategoryId = c.Id
        LEFT JOIN Categories sc ON p.SubCategoryId = sc.Id
        WHERE p.Id = @id
      `);
    return result.recordset[0] || null;
  }

  // GET - Ürün detay sayfası için cache'li okuma (DB hatasında throw eder, hata cache'lenmez)
  static async findByIdCached(id: number): Promise<PlainProduct | null> {
    return unstable_cache(
      async () => {
        const product = await ProductsRepository.findById(id);
        return product ? toPlainProduct(product) : null;
      },
      ['product-by-id-v1', String(id)],
      {
        tags: [CACHE_TAGS.PRODUCTS, `${CACHE_TAGS.PRODUCT_DETAIL}-${id}`],
        revalidate: CACHE_REVALIDATE.PRODUCT_DETAIL,
      },
    )();
  }

  // GET - Aynı (alt) kategoriden benzer ürünler (ürün detay sayfası iç linkleme)
  static async findRelatedCached(id: number, limit = 6): Promise<PlainProduct[]> {
    return unstable_cache(
      async () => {
        const product = await ProductsRepository.findById(id);
        const categoryId = product?.SubCategoryId ?? product?.CategoryId;
        if (!product || !categoryId) return [];

        const { products } = await ProductsRepository.findAll({
          categoryIds: [categoryId],
          limit: limit + 1,
          sort: 'newest',
        });
        return products
          .filter((item) => item.Id !== id)
          .slice(0, limit)
          .map(toPlainProduct);
      },
      ['product-related-v1', String(id), String(limit)],
      {
        tags: [CACHE_TAGS.PRODUCTS],
        revalidate: CACHE_REVALIDATE.PRODUCT_DETAIL,
      },
    )();
  }

  // POST - Create product
  static async create(data: CreateProductDto): Promise<Product> {
    const pool = await getConnection();
    const result = await pool
      .request()
      .input('name', sql.NVarChar(200), data.Name)
      .input('description', sql.NVarChar(sql.MAX), data.Description || null)
      .input('imageUrl', sql.NVarChar(500), data.ImageUrl || null)
      .input('cloudinaryPublicId', sql.NVarChar(200), data.CloudinaryPublicId || null)
      .input('categoryId', sql.Int, data.CategoryId || null)
      .input('subCategoryId', sql.Int, data.SubCategoryId || null)
      .query(`
        INSERT INTO Products (Name, Description, ImageUrl, CloudinaryPublicId, CategoryId, SubCategoryId, CreatedAt)
        OUTPUT INSERTED.*
        VALUES (@name, @description, @imageUrl, @cloudinaryPublicId, @categoryId, @subCategoryId, GETDATE())
      `);
    return result.recordset[0];
  }

  // PUT - Update product
  static async update(id: number, data: UpdateProductDto): Promise<Product | null> {
    const pool = await getConnection();
    const updates: string[] = [];
    const request = pool.request();

    if (data.Name !== undefined) {
      updates.push('Name = @name');
      request.input('name', sql.NVarChar(200), data.Name);
    }

    if (data.Description !== undefined) {
      updates.push('Description = @description');
      request.input('description', sql.NVarChar(sql.MAX), data.Description);
    }

    if (data.ImageUrl !== undefined) {
      updates.push('ImageUrl = @imageUrl');
      request.input('imageUrl', sql.NVarChar(500), data.ImageUrl);
    }

    if (data.CloudinaryPublicId !== undefined) {
      updates.push('CloudinaryPublicId = @cloudinaryPublicId');
      request.input('cloudinaryPublicId', sql.NVarChar(200), data.CloudinaryPublicId);
    }

    if (data.CategoryId !== undefined) {
      updates.push('CategoryId = @categoryId');
      request.input('categoryId', sql.Int, data.CategoryId);
    }

    if (data.SubCategoryId !== undefined) {
      updates.push('SubCategoryId = @subCategoryId');
      request.input('subCategoryId', sql.Int, data.SubCategoryId);
    }

    if (updates.length === 0) return null;

    request.input('id', sql.Int, id);
    const result = await request.query(`
      UPDATE Products 
      SET ${updates.join(', ')}
      OUTPUT INSERTED.*
      WHERE Id = @id
    `);

    return result.recordset[0] || null;
  }

  /** Ana sayfa — cache ile (her istekte DB'ye gitmez) */
  static async findFeaturedForHome(): Promise<{ products: PlainProduct[]; total: number }> {
    return unstable_cache(fetchFeaturedIvecoForHome, ['home-featured-v4'], {
      tags: [CACHE_TAGS.PRODUCTS],
      revalidate: CACHE_REVALIDATE.PRODUCTS,
    })();
  }

  // DELETE - Delete product
  static async delete(id: number): Promise<boolean> {
    const pool = await getConnection();
    const result = await pool
      .request()
      .input('id', sql.Int, id)
      .query('DELETE FROM Products WHERE Id = @id');
    return result.rowsAffected[0] > 0;
  }
}

export default ProductsRepository;

