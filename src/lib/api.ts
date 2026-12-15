/*
  Browser-side client for the Toro Tribe API (/api/...).
  Converts the API's shapes into the shapes the pages already use (types.ts),
  so components keep working unchanged.
*/
import type { BountyDto } from './server/bounties';
import type { getMe } from './server/me';
import type { Bounty, ProjectId, Wallet } from './types';

export type MeDto = Awaited<ReturnType<typeof getMe>>;

/** Demo sign-in ("sign in as any wallet") shows only when NEXT_PUBLIC_DEMO_AUTH=true — local testing. */
export const DEMO_AUTH = process.env.NEXT_PUBLIC_DEMO_AUTH === 'true';
export const DEMO_WALLET = process.env.NEXT_PUBLIC_DEMO_WALLET || '0x0000000000000000000000000000000000000001';

export class ApiErr extends Error {
  constructor(message: string, public status: number, public code: string) { super(message); }
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api' + path, {
      method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
      headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiErr('Can’t reach Toro Tribe — check your connection.', 0, 'network');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiErr(data.error || 'Something went wrong. Please try again.', res.status, data.code || 'error');
  return data as T;
}

export const toBounty = (d: BountyDto): Bounty => ({
  id: d.id,
  title: d.title,
  desc: d.description,
  project: d.project.id as ProjectId,
  cat: d.category,
  reward: d.reward,
  minInt: d.minIntegrity,
  builder: { name: d.builder.name, integrity: d.builder.integrity },
  status: d.status,
  claimer: d.you.isClaimer ? 'you' : d.claimer?.name ?? null,
  delivery: d.delivery && d.delivery.decision === 'pending'
    ? { note: d.delivery.note, link: d.delivery.proofUrl ?? '', at: new Date(d.delivery.submittedAt).getTime() }
    : null,
  changesNote: d.delivery?.decision === 'changes_requested' ? d.delivery.reviewNote : null,
  dueAt: null,
  mine: d.you.isBuilder,
  createdAt: new Date(d.createdAt).getTime(),
  review: d.review,
  terms: d.terms,
  simClaimAt: null,
  simDeliverAt: null,
});

export const toWallet = (m: MeDto): Wallet => ({
  connected: true,
  name: m.name,
  handle: m.handle,
  address: m.walletAddress,
  region: m.region ?? '',
  balance: m.balance,
  earned: m.earned,
  integrity: m.integrity,
  verified: m.walletVerified,
  admin: m.role === 'ADMIN',
});


/* ---------- wallet sign-in ---------- */

type Eip1193 = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };
const injected = () => (typeof window !== 'undefined' ? (window as unknown as { ethereum?: Eip1193 }).ethereum : undefined);
export const hasBrowserWallet = () => !!injected();

export type SignInMethod = 'browser' | 'password' | 'demo';

/** Browser wallet (MetaMask-style): pick an account, sign a one-time message. Nothing is sent on-chain. */
async function browserSignIn(): Promise<MeDto> {
  const eth = injected();
  if (!eth) throw new ApiErr('No browser wallet found. Install MetaMask (or open this page in your wallet app), or use your ToroNet address + password.', 0, 'no_wallet');
  let address: string;
  try {
    const accounts = (await eth.request({ method: 'eth_requestAccounts' })) as string[];
    address = accounts[0];
  } catch {
    throw new ApiErr('Wallet connection was cancelled.', 0, 'cancelled');
  }
  if (!address) throw new ApiErr('Your wallet did not share an account.', 0, 'no_account');
  const { message } = await api<{ message: string }>('/auth/nonce', { body: { address } });
  let signature: string;
  try {
    signature = (await eth.request({ method: 'personal_sign', params: [message, address] })) as string;
  } catch {
    throw new ApiErr('Signature was cancelled — you stay signed out.', 0, 'cancelled');
  }
  return api<MeDto>('/auth/signature', { body: { address, signature } });
}

export function signInRequest(method: SignInMethod, data: { address?: string; password?: string }): Promise<MeDto> {
  if (method === 'browser') return browserSignIn();
  if (method === 'password') return api<MeDto>('/auth/password', { body: { address: data.address, password: data.password } });
  return api<MeDto>('/session', { body: { walletAddress: data.address } });
}