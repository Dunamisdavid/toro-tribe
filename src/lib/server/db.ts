import 'server-only';
import { PrismaClient } from '@/generated/prisma/client';
import { makePgAdapter, transactionOptions } from './pgAdapter';

/*
  One Prisma client for the whole app.
  In development Next.js reloads modules on every edit, so the client is kept on
  globalThis to avoid opening a new database pool each time.
*/
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db = globalForPrisma.prisma ?? new PrismaClient({ adapter: makePgAdapter(), transactionOptions });
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db;