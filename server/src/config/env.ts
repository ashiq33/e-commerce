import 'dotenv/config';
import { z } from 'zod';

const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
  CLIENT_URL: z
    .string()
    .url()
    .default('http://localhost:5173')
    .transform((v) => v.replace(/\/+$/, '')),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  COOKIE_DOMAIN: optional,
  // Number of proxies in front of the API (Vercel + Render = 2). Used for correct client IPs in rate limiting.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(2),
  CLOUDINARY_CLOUD_NAME: optional,
  CLOUDINARY_API_KEY: optional,
  CLOUDINARY_API_SECRET: optional,
  BKASH_APP_KEY: optional,
  BKASH_APP_SECRET: optional,
  NAGAD_MERCHANT_ID: optional,
  NAGAD_PRIVATE_KEY: optional,
  // Autonomous Sourcing Agent (all optional so existing server deploys keep working unchanged)
  SOURCING_AGENT_ENABLED: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  SOURCING_AI_PROVIDER: z.enum(['gemini', 'openai']).optional(),
  SOURCING_AI_API_KEY: optional,
  SOURCING_AI_MODEL: optional,
  SOURCING_PINDUODUO_STORAGE_STATE: optional,
  SOURCING_CRON_SECRET: optional,
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
