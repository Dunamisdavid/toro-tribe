import fs from 'node:fs';
import path from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';

/*
  Builds the Postgres adapter for Prisma, used by the app (db.ts) and by prisma/seed.ts.
  Amazon RDS certificates are signed by Amazon's own CA, which Node does not trust
  by default, so we load the public RDS bundle from certs/ and verify against it.
*/
function loadRdsCa() {
  const file = path.join(process.cwd(), 'certs', 'rds-global-bundle.pem');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
}

export function makePgAdapter() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error('DATABASE_URL is not set — copy .env.example to .env and fill it in.');

  // sslmode in the URL would override the ssl options below, so strip it here.
  const url = new URL(raw);
  const sslmode = url.searchParams.get('sslmode');
  url.searchParams.delete('sslmode');

  // sslmode=disable is only for a local database on your own computer.
  const ca = loadRdsCa();
  const ssl = sslmode === 'disable' ? false : ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: true };

  return new PrismaPg({ connectionString: url.toString(), ssl, connectionTimeoutMillis: 30_000 });
}

// The database is far away (Oregon), so give transactions more time than Prisma's 2s/5s defaults.
export const transactionOptions = { maxWait: 20_000, timeout: 60_000 };