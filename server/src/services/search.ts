import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

// Typo-tolerant search that runs against the real product table (no hard-coded data).
// It needs two PostgreSQL extensions (installed by `npm run db:extensions`): pg_trgm and fuzzystrmatch.
//
// How a product is scored for a query like "Nkie shos":
//  1. The query is split into words ("nkie", "shos").
//  2. Each query word is compared with every word of the product's name + brand + category + tags using
//     the BEST of: prefix match (nik -> nike = 1.0), trigram word similarity, edit-distance similarity,
//     and a floor of 0.6 for words within 2 edits (catches swapped letters like nkie -> nike).
//  3. The product score = 50% average + 50% weakest word, so "nike shoes" does not match Adidas shoes.
//  4. SKU exact/prefix matches and description phrase matches can also qualify a product.
// Products scoring below MIN_SCORE are dropped. Fine for a shop-sized catalogue (hundreds to a few
// thousand products); see docs/ARCHITECTURE.md for scaling notes.

const MIN_SCORE = 0.45;

export function tokenize(q: string): string[] {
  return q
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .map((t) => t.slice(0, 40))
    .filter(Boolean)
    .slice(0, 6);
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => '\\' + m);

export async function rankProducts(q: string, limit = 200): Promise<{ id: string; score: number }[]> {
  const tokens = tokenize(q);
  if (tokens.length === 0) return [];
  const exact = escapeLike(q.trim().toLowerCase());

  return prisma.$queryRaw<{ id: string; score: number }[]>(Prisma.sql`
    WITH docs AS (
      SELECT p.id, p.sku,
             lower(concat_ws(' ', p.name, b.name, c.name, array_to_string(p.tags, ' '))) AS doc,
             lower(coalesce(p.description, '') || ' ' || coalesce(p."shortDescription", '')) AS descr
      FROM "Product" p
      LEFT JOIN "Brand" b ON b.id = p."brandId"
      LEFT JOIN "Category" c ON c.id = p."categoryId"
      WHERE p.status = 'ACTIVE'
    )
    SELECT id, score FROM (
      SELECT d.id,
        GREATEST(
          0.5 * agg.a + 0.5 * agg.m,
          CASE WHEN lower(d.sku) = ${q.trim().toLowerCase()} THEN 1.0
               WHEN lower(d.sku) LIKE ${exact + '%'} THEN 0.9 ELSE 0 END,
          CASE WHEN d.descr LIKE ${'%' + exact + '%'} THEN 0.5 ELSE 0 END
        )::float8 AS score
      FROM docs d
      CROSS JOIN LATERAL (
        SELECT COALESCE(AVG(x.s), 0) AS a, COALESCE(MIN(x.s), 0) AS m
        FROM unnest(${tokens}::text[]) AS t
        CROSS JOIN LATERAL (
          SELECT COALESCE(MAX(
            CASE WHEN w.word LIKE t || '%' THEN 1.0
            ELSE GREATEST(
              word_similarity(t, w.word),
              CASE WHEN length(t) >= 3 THEN 1.0 - levenshtein(t, left(w.word, 40))::float / GREATEST(length(t), length(left(w.word, 40))) ELSE 0 END,
              CASE WHEN length(t) >= 4 AND length(w.word) >= 4 AND levenshtein(t, left(w.word, 40)) <= 2 THEN 0.6 ELSE 0 END
            ) END
          ), 0) AS s
          FROM regexp_split_to_table(d.doc, '\\s+') AS w(word)
        ) x
      ) agg
    ) r
    WHERE score >= ${MIN_SCORE}
    ORDER BY score DESC
    LIMIT ${limit}
  `);
}

export async function recordSearch(q: string) {
  const term = tokenize(q).join(' ');
  if (term.length < 2) return;
  await prisma.searchTerm
    .upsert({ where: { term }, update: { count: { increment: 1 } }, create: { term } })
    .catch(() => undefined);
}

export async function popularSearches(limit = 8) {
  const rows = await prisma.searchTerm.findMany({ orderBy: [{ count: 'desc' }, { updatedAt: 'desc' }], take: limit });
  return rows.map((r) => r.term);
}
