import { GoogleGenAI, Type } from '@google/genai';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/errors';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MODEL = 'gemini-2.5-flash';

export interface GeneratedProductDetails {
  name: string;
  category: string;
  categoryId: string | null;
  shortDescription: string;
  description: string;
  tags: string[];
  attributes: {
    fit?: string;
    length?: string;
    closure?: string;
    color?: string;
    neckline?: string;
    fabricFeel?: string;
  };
}

function assertSafeImageUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError(400, 'Invalid image URL');
  }
  if (parsed.protocol !== 'https:') {
    throw new AppError(400, 'Image URL must use HTTPS');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new AppError(400, 'Image URL host is not allowed');
  }
  return parsed;
}

async function fetchImageAsBase64(imageUrl: string): Promise<{ data: string; mimeType: string }> {
  const url = assertSafeImageUrl(imageUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    if (!res.ok) throw new AppError(400, `Could not download product image (${res.status})`);

    const rawType = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    const mimeType = ALLOWED_MIME.has(rawType) ? rawType : '';
    if (!mimeType) {
      throw new AppError(400, `Unsupported image format (${rawType || 'unknown'}). Use JPG, PNG, WebP, or GIF.`);
    }

    const declaredLen = Number(res.headers.get('content-length') ?? 0);
    if (declaredLen > MAX_IMAGE_BYTES) {
      throw new AppError(413, 'Image is too large (max 5 MB)');
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0) throw new AppError(400, 'Image file is empty');
    if (buf.byteLength > MAX_IMAGE_BYTES) throw new AppError(413, 'Image is too large (max 5 MB)');

    return { data: buf.toString('base64'), mimeType };
  } catch (err) {
    if (err instanceof AppError) throw err;
    if ((err as Error)?.name === 'AbortError') {
      throw new AppError(504, 'Timed out while downloading product image');
    }
    throw new AppError(400, 'Failed to read product image');
  } finally {
    clearTimeout(timer);
  }
}

export async function generateProductDetailsFromImage(input: {
  imageUrl?: string;
  imageBase64?: string;
  mimeType?: string;
}): Promise<GeneratedProductDetails> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AppError(503, 'AI auto-fill is not configured yet (missing GEMINI_API_KEY on server)');
  }

  // 1. Load live image bytes
  let imagePart: { data: string; mimeType: string };
  if (input.imageBase64 && input.mimeType) {
    const cleanMime = input.mimeType.split(';')[0].trim().toLowerCase();
    if (!ALLOWED_MIME.has(cleanMime)) {
      throw new AppError(400, 'Unsupported image format. Use JPG, PNG, WebP, or GIF.');
    }
    const stripped = input.imageBase64.replace(/^data:[^;]+;base64,/, '');
    const byteLen = Buffer.byteLength(stripped, 'base64');
    if (byteLen === 0 || byteLen > MAX_IMAGE_BYTES) {
      throw new AppError(413, 'Image must be between 1 byte and 5 MB');
    }
    imagePart = { data: stripped, mimeType: cleanMime };
  } else if (input.imageUrl) {
    imagePart = await fetchImageAsBase64(input.imageUrl);
  } else {
    throw new AppError(400, 'Provide an imageUrl or imageBase64 to analyze');
  }

  // 2. Load real store categories from PostgreSQL
  const categories = await prisma.category.findMany({
    where: { isActive: true },
    select: { id: true, name: true, slug: true, parent: { select: { name: true } } },
    orderBy: [{ parentId: 'asc' }, { sortOrder: 'asc' }],
  });

  const catLabels = categories.map((c) => (c.parent ? `${c.parent.name} > ${c.name}` : c.name));
  const categoryListText = catLabels.length
    ? catLabels.map((l) => `- ${l}`).join('\n')
    : '- General';

  const ai = new GoogleGenAI({ apiKey });

  const prompt = [
    'You are an expert fashion e-commerce merchandiser for Lavish Things (Bangladesh).',
    'Analyze the uploaded product photo carefully and generate accurate, ready-to-publish listing copy in English.',
    'Choose the single best matching category strictly from this exact list of store categories:',
    categoryListText,
    'Guidelines:',
    '- name: Concise, SEO-friendly product title (5–10 words). Do not invent brand names.',
    '- category: Must exactly match one of the listed store category strings above.',
    '- shortDescription: 1–2 punchy sentences ideal for product cards/previews.',
    '- description: Clean, engaging description highlighting style, fit, fabric feel, details, and styling ideas.',
    '- tags: 6–12 concise, searchable style, feature, occasion, and colour tags (e.g. "Y2K", "Two-Way Zip", "Ribbed Knit").',
    '- attributes: Include only visible specs (fit, length, closure, color, neckline, fabricFeel). Leave unknown fields empty.',
  ].join('\n');

  let rawText = '';
  try {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: [
        { inlineData: { mimeType: imagePart.mimeType, data: imagePart.data } },
        prompt,
      ],
      config: {
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingBudget: 0 },
        responseSchema: {
          type: Type.OBJECT,
          required: ['name', 'category', 'shortDescription', 'description', 'tags', 'attributes'],
          properties: {
            name: { type: Type.STRING },
            category: { type: Type.STRING },
            shortDescription: { type: Type.STRING },
            description: { type: Type.STRING },
            tags: { type: Type.ARRAY, items: { type: Type.STRING } },
            attributes: {
              type: Type.OBJECT,
              properties: {
                fit: { type: Type.STRING },
                length: { type: Type.STRING },
                closure: { type: Type.STRING },
                color: { type: Type.STRING },
                neckline: { type: Type.STRING },
                fabricFeel: { type: Type.STRING },
              },
            },
          },
        },
      },
    });
    rawText = response.text ?? '';
  } catch (err) {
    console.error('Gemini API error:', err);
    throw new AppError(502, 'Gemini AI could not analyze this image right now. Please try again.');
  }

  let parsed: Omit<GeneratedProductDetails, 'categoryId'>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new AppError(502, 'AI returned an invalid response. Please try again.');
  }

  // 3. Match category strictly back to a real DB categoryId
  const target = (parsed.category ?? '').trim().toLowerCase();
  const matched =
    categories.find((c) => {
      const full = (c.parent ? `${c.parent.name} > ${c.name}` : c.name).toLowerCase();
      return full === target || c.name.toLowerCase() === target || c.slug.toLowerCase() === target;
    }) ??
    categories.find((c) => target.includes(c.name.toLowerCase()) || c.name.toLowerCase().includes(target)) ??
    null;

  return {
    name: String(parsed.name ?? '').trim(),
    category: matched ? (matched.parent ? `${matched.parent.name} > ${matched.name}` : matched.name) : '',
    categoryId: matched?.id ?? null,
    shortDescription: String(parsed.shortDescription ?? '').trim(),
    description: String(parsed.description ?? '').trim(),
    tags: Array.isArray(parsed.tags)
      ? [...new Set(parsed.tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 12)
      : [],
    attributes: parsed.attributes ?? {},
  };
}
