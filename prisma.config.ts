import 'dotenv/config';
import { defineConfig } from 'prisma/config';

/*
  DATABASE_URL is only needed for commands that talk to the database
  (migrate, db seed, studio). `prisma generate` — which runs on every
  install, including Vercel builds — works without it, so don't require it here.
*/
const url = process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  ...(url ? { datasource: { url } } : {}),
});