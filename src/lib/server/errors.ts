import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

/** An error the API can show to the user, with the HTTP status to send. */
export class ApiError extends Error {
  constructor(public status: number, message: string, public code = 'error') {
    super(message);
  }
}

export const badRequest = (msg: string, code = 'bad_request') => new ApiError(400, msg, code);
export const unauthorized = (msg = 'Connect your ToroNet Wallet first.') => new ApiError(401, msg, 'unauthorized');
export const forbidden = (msg: string, code = 'forbidden') => new ApiError(403, msg, code);
export const notFound = (msg = 'Not found.') => new ApiError(404, msg, 'not_found');
export const conflict = (msg: string, code = 'conflict') => new ApiError(409, msg, code);

/** Wraps a route handler: turns ApiError / ZodError into clean JSON responses. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<unknown>) {
  return async (...args: A) => {
    try {
      const data = await fn(...args);
      return data instanceof Response ? data : NextResponse.json(data);
    } catch (e) {
      unstable_rethrow(e); // let Next.js's own signals (e.g. "this route is dynamic") pass through
      if (e instanceof ApiError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
      if (e instanceof ZodError) {
        const first = e.issues[0];
        const field = first?.path.join('.') || 'input';
        return NextResponse.json({ error: `${field}: ${first?.message ?? 'invalid'}`, code: 'invalid', issues: e.issues }, { status: 400 });
      }
      console.error('[api]', e);
      return NextResponse.json({ error: 'Something went wrong. Please try again.', code: 'server_error' }, { status: 500 });
    }
  };
}

/** Reads a JSON body; an empty or broken body becomes {}. */
export async function readJson(req: Request): Promise<unknown> {
  try { return await req.json(); } catch { return {}; }
}