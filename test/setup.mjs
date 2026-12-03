import fs from 'node:fs';
import dotenv from 'dotenv';

// Suppress verbose dotenv v18 injection banners during test output
process.env.DOTENV_QUIET = 'true';
process.env.DOTENV_CONFIG_QUIET = 'true';

if (fs.existsSync('.env.cloud')) {
  dotenv.config({ path: '.env.cloud', quiet: true });
} else {
  dotenv.config({ quiet: true });
}

// Normalize legacy `sslmode=require` alias to explicit `sslmode=verify-full`
// before server/db.mjs initializes pg.Pool, eliminating pg-connection-string deprecation warnings.
const PG_URL_KEYS = [
  'DATABASE_URL',
  'DATABASE_URL_UNPOOLED',
  'DATABASE_POSTGRES_URL',
  'DATABASE_POSTGRES_PRISMA_URL',
  'DATABASE_POSTGRES_URL_NON_POOLING',
];

for (const key of PG_URL_KEYS) {
  const val = process.env[key];
  if (typeof val === 'string' && /sslmode=require\b/i.test(val)) {
    process.env[key] = val.replace(/sslmode=require\b/gi, 'sslmode=verify-full');
  }
}
