import { PrismaPg } from '@prisma/adapter-pg';
import { RDS_CA } from './rds-ca';

/*
  Builds the Postgres adapter for Prisma, used by the app (db.ts) and by prisma/seed.ts.
  Amazon RDS certificates are signed by Amazon's own CA, which Node does not trust by default,
  so we verify against the public RDS bundle. It is embedded in rds-ca.ts (generated from
  certs/rds-global-bundle.pem by scripts/embed-rds-ca.mjs) so it ships with the server code.
*/
export function makePgAdapter() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error('DATABASE_URL is not set — copy .env.example to .env and fill it in.');

  // sslmode in the URL would override the ssl options below, so strip it here.
  const url = new URL(raw);
  const sslmode = url.searchParams.get('sslmode');
  url.searchParams.delete('sslmode');

  // sslmode=disable is only for a local database on your own computer.
  const ssl = sslmode === 'disable' ? false : { ca: RDS_CA, rejectUnauthorized: true };

  return new PrismaPg({ connectionString: url.toString(), ssl, connectionTimeoutMillis: 30_000 });
}

// The database is far away (Oregon), so give transactions more time than Prisma's 2s/5s defaults.
export const transactionOptions = { maxWait: 20_000, timeout: 60_000 };