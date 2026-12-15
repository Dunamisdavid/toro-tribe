import 'server-only';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { getAddress, isAddress, verifyMessage } from 'viem';
import type { WalletKind } from '@/generated/prisma/client';
import { db } from './db';
import { unauthorized } from './errors';
import { applyAdminWallets } from './roles';

/*
  Sessions and wallet sign-in (Phase 3).

  Session cookie: "<userId>.<expiry>.<signature>", signed with SESSION_SECRET (HMAC-SHA256),
  httpOnly, 30 days. A visitor can't forge one without the secret.

  Two ways to prove wallet ownership:
  1. Browser wallet (MetaMask-style): the server issues a one-time nonce; the wallet signs a message
     containing it; we recover the signer with viem.verifyMessage. No password ever leaves the device.
  2. ToroNet custodial wallet: address + password, checked by the ToroNet API (verifykey).
     The password is passed straight through and never stored or logged.
*/
export const SESSION_COOKIE = 'tt_session';
const NONCE_COOKIE = 'tt_nonce';
const SESSION_DAYS = 30;
const NONCE_MINUTES = 10;

function secret() {
    const s = process.env.SESSION_SECRET;
    if (!s || s.length < 32) throw new Error('SESSION_SECRET is missing or shorter than 32 characters — see .env.example');
    return s;
}
const sign = (data: string) => createHmac('sha256', secret()).update(data).digest('base64url');
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cookieOpts = (maxAge: number) => ({ httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/', maxAge });

/** The signed-in user's id, or null. */
export async function readSession(): Promise<string | null> {
    const raw = (await cookies()).get(SESSION_COOKIE)?.value;
    if (!raw) return null;
    const [uid, exp, sig] = raw.split('.');
    if (!uid || !exp || !sig || !same(sig, sign(`${uid}.${exp}`))) return null;
    if (Number(exp) < Date.now()) return null;
    return uid;
}

export async function startSession(userId: string) {
    const exp = Date.now() + SESSION_DAYS * 86_400_000;
    (await cookies()).set(SESSION_COOKIE, `${userId}.${exp}.${sign(`${userId}.${exp}`)}`, cookieOpts(SESSION_DAYS * 86_400));
}

export async function endSession() {
    const jar = await cookies();
    jar.delete(SESSION_COOKIE);
    jar.delete('tt_wallet'); // phase 2 demo cookie
}

/* ---------- browser wallet: nonce + signed message ---------- */

export const signInMessage = (address: string, nonce: string, host: string) =>
    `Sign in to Toro Tribe\n\nWallet: ${address}\nSite: ${host}\nNonce: ${nonce}\n\nThis only proves you own this wallet. It costs nothing and sends no transaction.`;

/** Issues a one-time nonce (kept in a signed, 10-minute cookie) and the exact message to sign. */
export async function issueNonce(address: string, host: string) {
    if (!isAddress(address)) throw unauthorized('That is not a valid wallet address.');
    const nonce = randomBytes(16).toString('hex');
    const exp = Date.now() + NONCE_MINUTES * 60_000;
    const payload = `${address.toLowerCase()}.${nonce}.${exp}`;
    (await cookies()).set(NONCE_COOKIE, `${payload}.${sign(payload)}`, cookieOpts(NONCE_MINUTES * 60));
    return { message: signInMessage(getAddress(address), nonce, host) };
}

/** Checks the signature against the nonce we issued; returns the lower-case address. One use only. */
export async function verifySignature(address: string, signature: string, host: string) {
    const jar = await cookies();
    const raw = jar.get(NONCE_COOKIE)?.value;
    jar.delete(NONCE_COOKIE); // a nonce works once, success or not
    if (!raw || !isAddress(address)) throw unauthorized('Sign-in expired — please try again.');
    const [addr, nonce, exp, sig] = raw.split('.');
    if (!sig || !same(sig, sign(`${addr}.${nonce}.${exp}`)) || Number(exp) < Date.now() || addr !== address.toLowerCase())
        throw unauthorized('Sign-in expired — please try again.');
    const ok = await verifyMessage({
        address: getAddress(address),
        message: signInMessage(getAddress(address), nonce, host),
        signature: signature as `0x${string}`,
    }).catch(() => false);
    if (!ok) throw unauthorized('The signature does not match this wallet.');
    return address.toLowerCase();
}

/* ---------- members ---------- */

/** Finds the member for this wallet, or creates one on first sign-in. */
export async function findOrCreateMember(address: string, kind: WalletKind) {
    const walletAddress = address.toLowerCase();
    const existing = await db.user.findUnique({ where: { walletAddress } });
    if (existing) {
        return applyAdminWallets(await db.user.update({ where: { id: existing.id }, data: { walletKind: kind, walletVerified: true, lastSignInAt: new Date() } }));
    }
    const short = walletAddress.slice(2, 8);
    let handle = `@toro_${short}`;
    for (let i = 2; await db.user.findUnique({ where: { handle }, select: { id: true } }); i++) handle = `@toro_${short}${i}`;
    return applyAdminWallets(await db.user.create({
        data: {
            walletAddress, handle, name: `Member ${walletAddress.slice(0, 6)}…${walletAddress.slice(-4)}`,
            walletKind: kind, walletVerified: true, lastSignInAt: new Date(), projectId: 'community',
        },
    }));
}