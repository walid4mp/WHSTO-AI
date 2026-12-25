import { z } from 'zod';

const optional = z.string().trim().optional().transform((v) => v || undefined);
const flag = z.enum(['true', 'false', '']).optional().transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().default(4000),
  LOG_LEVEL: z.string().default('info'),
  /** Comma-separated web origins allowed to call the API. */
  CORS_ORIGINS: z.string().default('http://localhost:3000').transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),
  /** Number of reverse proxies in front of the API, so rate limits see the real client address. */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  SUPABASE_SECRET_KEY: z.string().min(20),

  ANTHROPIC_API_KEY: optional,
  OPENAI_API_KEY: optional,
  OPENAI_BASE_URL: optional,
  TAVILY_API_KEY: optional,
  GEMINI_API_KEY: optional,
  GROQ_API_KEY: optional,
  OPENROUTER_API_KEY: optional,
  /** Both are needed for Workers AI pictures. */
  CLOUDFLARE_API_TOKEN: optional,
  CLOUDFLARE_ACCOUNT_ID: optional,
  /** Cloudflare R2 for files. The bucket and both keys are needed, with CLOUDFLARE_ACCOUNT_ID or R2_ENDPOINT. Without them files stay in Supabase Storage. */
  R2_BUCKET: optional,
  R2_ACCESS_KEY_ID: optional,
  R2_SECRET_ACCESS_KEY: optional,
  R2_ENDPOINT: optional,
  R2_REGION: z.string().default('auto'),
  /** Client ID of a GitHub App with device flow. Lets people connect their own account to read private repositories. */
  GITHUB_APP_CLIENT_ID: optional,
  /** Where the website is, with its path. People come back there after paying. */
  WEB_URL: optional,
  /** Where this API is reached from outside. Lets the payment provider report to it. */
  API_URL: optional,
  /** Chargily Pay. A key that starts with test_ only lets administrators try a payment. */
  CHARGILY_SECRET_KEY: optional,
  /** Built-in simulator for development and tests. Refused in production. */
  AI_MOCK: flag,

  EXPO_ACCESS_TOKEN: optional,
  /** Set to false on extra API instances if you want one dedicated worker. Running several is safe. */
  REMINDER_WORKER: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid configuration:\n${lines.join('\n')}\nSee apps/api/.env.example.`);
  }
  if (parsed.data.AI_MOCK && parsed.data.NODE_ENV === 'production') {
    throw new Error('AI_MOCK cannot be enabled in production.');
  }
  return parsed.data;
}
