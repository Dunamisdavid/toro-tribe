'use client';
/*
  App state for Toro Tribe.
  Everything that matters lives in the database and comes from the API: wallet, bounties,
  the Integrity Board, Opportunities, Ambassadors and News read status. localStorage only keeps
  small browser preferences (sound, saved views, news read by signed-out visitors).
  Phase 3 routes wallet sign-in and escrow through ToroNet.
*/
import { createContext, use, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { browser } from 'react-dom';
import { P, seed } from './data';
import { api, type ApiErr, type MeDto, type SignInMethod, signInRequest, toBounty, toWallet } from './api';
import type { BountyDto } from './server/bounties';
import type { MemberDto } from './server/members';
import type { AmbDto } from './server/ambassadors';
import type { OppDto } from './server/opportunities';
import type { AppState, Bounty, Member, ProjectId } from './types';
import { burst, setMuted, sfx } from './fx';
import { clone, fmt } from './utils';
import { Check, Coin, Lock, Spark, Trash, WalletIcon } from '@/components/icons';

const KEY = 'toro-tribe-v1';
let welcomed = false;

/* ---------- toasts ---------- */
export type ToastType = 'default' | 'success' | 'danger' | 'info';
export interface Toast { id: number; msg: ReactNode; type: ToastType; icon?: ReactNode; action?: { label: string; fn: () => void }; dur: number }
type ToastInput = Omit<Toast, 'id' | 'type' | 'dur'> & { type?: ToastType; dur?: number };

/* ---------- overlays ---------- */
export type Drawer = { type: 'wallet' } | { type: 'bounty'; id: string } | null;
export interface ModalConfig { kind?: 'connect'; title: ReactNode; sub?: ReactNode; body?: ReactNode; okLabel?: string; danger?: boolean; onOk?: (box: HTMLElement) => boolean | void; onCancel?: () => void }

interface Store {
  S: AppState;
  update: (fn: (s: AppState) => void) => void;
  toasts: Toast[];
  toast: (t: ToastInput) => void;
  dismissToast: (id: number) => void;
  drawer: Drawer;
  openDrawer: (d: Drawer) => void;
  closeDrawer: () => void;
  modal: ModalConfig | null;
  openModal: (m: ModalConfig) => void;
  closeModal: () => void;
  connectModal: (after?: () => void) => void;
  requireWallet: (fn: () => void) => boolean;
  bounty: (id: string) => Bounty | undefined;
  boardRows: () => Member[];
  myRank: () => number;
  doClaim: (id: string) => void;
  cancelBounty: (id: string) => void;
  /** true once the first load from the API has finished */
  ready: boolean;
  refresh: () => Promise<void>;
  signIn: (method: SignInMethod, data?: { address?: string; password?: string }) => Promise<boolean>;
  signOut: () => Promise<void>;
  /** runs a bounty action on the server (claim, unclaim, deliver, review, cancel); false if it failed */
  act: (id: string, action: string, body?: unknown) => Promise<boolean>;
  toggleWatch: (id: string) => void;
  /** posts a new bounty (locks escrow) or edits one of yours (re-balances escrow); the saved bounty, or null if it failed */
  saveBounty: (input: BountyInput, editId?: string | null) => Promise<Bounty | null>;
  /** courses, mentors, hackathons and incubator from the server; null until the Opportunities page loads them */
  opp: OppDto | null;
  loadOpp: () => Promise<void>;
  /** runs an Opportunities action (course-lesson, mentor-book…); the updated data, or null if it failed */
  oppAct: (action: string, body?: unknown) => Promise<OppDto | null>;
  /** coin sound + burst + toast for Toro$ the server just paid you (doesn't change the balance itself) */
  celebrate: (amount: number, ig: number, label: ReactNode, origin?: Element | null) => void;
  /** your Ambassador profile, activities and stats; null until the Ambassadors page loads them */
  amb: AmbDto | null;
  loadAmb: () => Promise<void>;
  /** runs an Ambassador action (apply, activity-submit…); the updated data, or null if it failed */
  ambAct: (action: string, body?: unknown) => Promise<AmbDto | null>;
  /** marks a news update as read (saved to your account when signed in) */
  markRead: (id: string) => void;
  /** subscribes an email to The Weekly Aspiration; true if it worked */
  subscribe: (email: string) => Promise<boolean>;
}

export interface BountyInput { title: string; description: string; terms: string[]; category: string; reward: number; minIntegrity: number; projectId: string }

const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore must be used inside <StoreProvider>');
  return s;
};

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      // the server decides who is signed in, so start disconnected until /api/me answers
      if (s && s.v === 1 && s.wallet && Array.isArray(s.bounties)) return { ...s, wallet: { ...s.wallet, connected: false, admin: false } };
    }
  } catch { /* ignore */ }
  const s = seed();
  return { ...s, wallet: { ...s.wallet, connected: false } };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  // The whole store lives in localStorage, so it renders in the browser only.
  use(browser('Toro Tribe keeps its demo state in localStorage.'));

  const [S, setS] = useState<AppState>(load);
  // `ref` always holds the latest state; every write goes through update().
  const ref = useRef(S);

  const update = useCallback((fn: (s: AppState) => void) => {
    const next = clone(ref.current);
    fn(next);
    ref.current = next;
    setS(next);
  }, []);

  useEffect(() => {
    setMuted(S.muted);
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* ignore */ }
  }, [S]);

  /* toasts */
  const [toasts, setToasts] = useState<Toast[]>([]);
  const tid = useRef(0);
  const toast = useCallback((t: ToastInput) => {
    const item: Toast = { type: 'default', dur: 5200, ...t, id: ++tid.current };
    setToasts((list) => [...list.slice(-2), item]); // max 3 on screen
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((l) => l.filter((x) => x.id !== id)), []);

  /* overlays */
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [modal, setModal] = useState<ModalConfig | null>(null);
  const afterConnect = useRef<null | (() => void)>(null);
  const openDrawer = useCallback((d: Drawer) => setDrawer(d), []);
  const closeDrawer = useCallback(() => setDrawer(null), []);
  const openModal = useCallback((m: ModalConfig) => setModal(m), []);
  const closeModal = useCallback(() => setModal(null), []);

  const bounty = useCallback((id: string) => ref.current.bounties.find((b) => b.id === id), []);

  const boardRows = useCallback(() => {
    const s = ref.current;
    // members come ranked from the server (/api/members), with your own row marked you: true
    const rows: Member[] = s.members.map((m) => ({ ...m }));
    if (s.wallet.connected && !rows.some((r) => r.you))
      rows.push({ id: 'you', name: s.wallet.name, handle: s.wallet.handle, project: 'community', earned: s.wallet.earned, integrity: s.wallet.integrity, tier: null, region: s.wallet.region, you: true });
    return rows.sort((a, b) => b.integrity - a.integrity || b.earned - a.earned);
  }, []);
  const myRank = useCallback(() => boardRows().findIndex((r) => r.you) + 1, [boardRows]);

  const celebrate = useCallback((amount: number, ig: number, label: ReactNode, origin?: Element | null) => {
    sfx('coin');
    burst(origin || document.getElementById('walletSlot'));
    const chip = document.querySelector('#walletSlot .wchip');
    if (chip) { chip.classList.remove('pulse'); void (chip as HTMLElement).offsetWidth; chip.classList.add('pulse'); }
    toast({ msg: <><b>+{fmt(amount)} Toro$</b> · {label}{ig ? <> · Integrity +{ig}</> : null}</>, type: 'success', icon: <Coin s={16} />, dur: 6000 });
  }, [toast]);

  /* ---------- server sync ---------- */
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);
  const [opp, setOpp] = useState<OppDto | null>(null);
  const oppOn = useRef(false); // only fetch Opportunities once its page has asked for them
  const [amb, setAmb] = useState<AmbDto | null>(null);
  const ambOn = useRef(false);
  const fail = useCallback((e: unknown) => { sfx('err'); toast({ msg: (e as Error).message, type: 'danger', icon: <Lock s={14} /> }); }, [toast]);

  const upsert = useCallback((d: BountyDto) => update((s) => {
    const b = toBounty(d);
    const i = s.bounties.findIndex((x) => x.id === b.id);
    if (i >= 0) s.bounties[i] = b; else s.bounties.unshift(b);
    s.watch = s.watch.filter((x) => x !== b.id);
    if (d.you.watching) s.watch.push(b.id);
  }), [update]);

  const refresh = useCallback(async () => {
    try {
      const [me, list, board, news] = await Promise.all([
        api<{ member: MeDto | null }>('/me'),
        api<{ items: BountyDto[] }>('/bounties?status=open,claimed,review,done,cancelled&limit=100'),
        api<{ items: MemberDto[] }>('/members'),
        api<{ member: boolean; read: string[]; subscribed: boolean }>('/news/state'),
      ]);
      if (oppOn.current) api<OppDto>('/opportunities').then(setOpp).catch(() => { /* next refresh retries */ });
      if (ambOn.current) api<AmbDto>('/ambassador').then(setAmb).catch(() => { /* next refresh retries */ });
      update((s) => {
        // signed in: read status and newsletter come from your account; signed out: this browser remembers
        if (news.member) {
          // updates read in this browser but not yet on the account (e.g. before signing in) are saved now
          const onServer = new Set(news.read);
          Object.keys(s.newsRead).filter((id) => s.newsRead[id] && !onServer.has(id))
            .forEach((id) => { api(`/news/${id}/read`, { body: {} }).catch(() => { /* retried next refresh */ }); });
          s.newsRead = { ...s.newsRead, ...Object.fromEntries(news.read.map((id) => [id, true])) };
          s.subscribed = news.subscribed;
        }
        s.members = board.items.map((m) => ({ ...m, project: (m.project in P ? m.project : 'community') as ProjectId }));
        if (me.member) s.wallet = toWallet(me.member); else s.wallet.connected = false;
        // cancelled bounties only matter to the Builder who posted them
        s.bounties = list.items.map(toBounty).filter((b) => b.status !== 'cancelled' || b.mine);
        s.watch = list.items.filter((d) => d.you.watching).map((d) => d.id);
      });
    } catch (e) {
      if (!loaded.current) fail(e); // only shout about the first load; background refreshes retry quietly
    } finally {
      loaded.current = true;
      setReady(true);
    }
  }, [update, fail]);

  const act = useCallback(async (id: string, action: string, body?: unknown) => {
    try {
      upsert(await api<BountyDto>(`/bounties/${id}/${action}`, { body: body ?? {} }));
      void refresh(); // balances, Integrity and the board all move together
      return true;
    } catch (e) {
      fail(e);
      if ((e as ApiErr).status === 409) void refresh(); // someone else changed it: show the latest
      return false;
    }
  }, [upsert, refresh, fail]);

  const saveBounty = useCallback(async (input: BountyInput, editId?: string | null) => {
    try {
      const d = await api<BountyDto>(editId ? `/bounties/${editId}` : '/bounties', { method: editId ? 'PATCH' : 'POST', body: input });
      upsert(d);
      void refresh(); // balance changed: escrow locked or refunded
      return toBounty(d);
    } catch (e) {
      fail(e);
      if ((e as ApiErr).status === 409) void refresh();
      return null;
    }
  }, [upsert, refresh, fail]);

  const loadOpp = useCallback(async () => {
    oppOn.current = true;
    try { setOpp(await api<OppDto>('/opportunities')); } catch (e) { fail(e); }
  }, [fail]);

  const oppAct = useCallback(async (action: string, body?: unknown) => {
    try {
      const d = await api<OppDto>(`/opportunities/${action}`, { body: body ?? {} });
      setOpp(d);
      void refresh(); // rewards change balance, Integrity and the board
      return d;
    } catch (e) {
      fail(e);
      return null;
    }
  }, [fail, refresh]);

  const loadAmb = useCallback(async () => {
    ambOn.current = true;
    try { setAmb(await api<AmbDto>('/ambassador')); } catch (e) { fail(e); }
  }, [fail]);

  const ambAct = useCallback(async (action: string, body?: unknown) => {
    try {
      const d = await api<AmbDto>(`/ambassador/${action}`, { body: body ?? {} });
      setAmb(d);
      void refresh(); // rewards change balance, Integrity, tiers and the board
      return d;
    } catch (e) {
      fail(e);
      return null;
    }
  }, [fail, refresh]);

  const markRead = useCallback((id: string) => {
    if (ref.current.newsRead[id]) return;
    update((s) => { s.newsRead[id] = true; });
    if (ref.current.wallet.connected) api(`/news/${id}/read`, { body: {} }).catch(() => { /* stays read in this browser */ });
  }, [update]);

  const subscribe = useCallback(async (email: string) => {
    try {
      await api('/newsletter', { body: { email } });
      update((s) => { s.subscribed = true; });
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [update, fail]);

    const signIn = useCallback(async (method: SignInMethod, data: { address?: string; password?: string } = {}) => {
    try {
      await signInRequest(method, data);
      await refresh();
      const w = ref.current.wallet;
      sfx('connect');
      toast({ msg: <>Wallet connected · Integrity <b>{w.integrity}</b> · {fmt(w.balance)} Toro$</>, type: 'success', icon: <WalletIcon s={16} /> });
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }, [refresh, toast, fail]);

  const signOut = useCallback(async () => {
    try { await api('/session', { method: 'DELETE' }); } catch { /* signing out locally is enough */ }
    await refresh();
    toast({ msg: 'Wallet disconnected — your history stays safe.', type: 'info', icon: <WalletIcon s={14} /> });
  }, [refresh, toast]);

  // first load, then keep the board fresh (other members claim and approve too)
  useEffect(() => {
    const t0 = setTimeout(() => { void refresh(); }, 0);
    const iv = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 20000);
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    return () => { clearTimeout(t0); clearInterval(iv); window.removeEventListener('focus', onFocus); };
  }, [refresh]);

  const connectModal = useCallback((after?: () => void) => {
    afterConnect.current = after || null;
    setModal({
      title: 'Sign in with ToroNet Wallet',
      sub: 'One identity across the whole ecosystem — your Toro$, your Integrity, your history.',
           kind: 'connect', // the modal renders the sign-in choices for this kind (Overlays.tsx)
      okLabel: 'Sign in',
      onCancel: () => { afterConnect.current = null; },
      onOk: (box) => {
        const method = (box.querySelector('[data-method]') as HTMLElement | null)?.dataset.method as SignInMethod | undefined;
        const address = (box.querySelector('#cwAddr') as HTMLInputElement | null)?.value.trim() || '';
        const pwdEl = box.querySelector('#cwPwd') as HTMLInputElement | null;
        const password = pwdEl?.value || '';
        if (pwdEl) pwdEl.value = ''; // don't keep the password in the page
        if (method === 'password' && (!address || !password)) { sfx('err'); toast({ msg: 'Enter your ToroNet wallet address and password.', type: 'info' }); return false; }
        const fn = afterConnect.current;
        afterConnect.current = null;
                void signIn(method || 'password', { address, password }).then((ok) => { if (ok && fn) setTimeout(fn, 0); });
      },
    });
  }, [signIn, toast]);

  const requireWallet = useCallback((fn: () => void) => {
    if (ref.current.wallet.connected) { fn(); return true; }
    connectModal(fn);
    return false;
  }, [connectModal]);

  const doClaim = useCallback((id: string) => {
    const b0 = ref.current.bounties.find((x) => x.id === id);
    if (!b0 || b0.status !== 'open') return;
    requireWallet(async () => {
      const s = ref.current;
      const b = s.bounties.find((x) => x.id === id);
      if (!b || b.status !== 'open') return;
      if (b.minInt > s.wallet.integrity) {
        sfx('err');
        toast({ msg: <>Needs Integrity <b>{b.minInt}+</b> — you&apos;re at {s.wallet.integrity}. <a href="/opportunities?tab=academy" style={{ color: 'var(--cyan)', fontWeight: 800 }}>Raise it →</a></>, type: 'info', icon: <Lock s={14} /> });
        setDrawer({ type: 'bounty', id });
        return;
      }
      if (!(await act(id, 'claim'))) return;
      sfx('tick');
      toast({ msg: <>Claimed <b>{b.title.slice(0, 36)}…</b> — deliver to earn {fmt(b.reward)} Toro$</>, type: 'success', icon: <Check s={15} />, action: { label: 'Deliver', fn: () => setDrawer({ type: 'bounty', id }) } });
      setDrawer({ type: 'bounty', id });
    });
  }, [requireWallet, toast, act]);

  const cancelBounty = useCallback(async (id: string) => {
    const b = ref.current.bounties.find((x) => x.id === id);
    if (!b || !b.mine || b.status !== 'open') return;
    if (!(await act(id, 'cancel'))) return;
    sfx('tick');
    setDrawer((d) => (d && d.type === 'bounty' && d.id === id ? null : d));
    toast({ msg: <>Bounty cancelled · <b>{fmt(b.reward)} Toro$</b> refunded from escrow</>, type: 'danger', icon: <Trash s={15} />, dur: 6500 });
  }, [toast, act]);

  const toggleWatch = useCallback((id: string) => {
    requireWallet(() => {
      const on = !ref.current.watch.includes(id);
      const flip = (want: boolean) => update((s) => { s.watch = s.watch.filter((x) => x !== id); if (want) s.watch.push(id); });
      flip(on); // instant, then confirm with the server
      api(`/bounties/${id}/watch`, { method: on ? 'POST' : 'DELETE', body: on ? {} : undefined }).catch((e) => { flip(!on); fail(e); });
    });
  }, [requireWallet, update, fail]);

  /* live countdowns ([data-due] spans) */
  useEffect(() => {
    const iv = setInterval(() => {
      const t = Date.now();
      document.querySelectorAll<HTMLElement>('[data-due]').forEach((el) => { const d = +el.dataset.due! - t; el.textContent = d > 0 ? Math.ceil(d / 1000) + 's' : '…'; });
    }, 500);
    return () => clearInterval(iv);
  }, []);

  /* first-visit welcome */
  useEffect(() => {
    if (!ref.current.fresh || welcomed) return;
    welcomed = true;
    update((s) => { s.fresh = false; });
    setTimeout(() => toast({
      msg: <>Karibu to the tribe 🐂 Connect your ToroNet Wallet to start earning — Integrity <b>{ref.current.wallet.integrity}</b> is waiting.</>,
      type: 'info', icon: <Spark s={14} />, dur: 7000, action: { label: 'Connect', fn: () => connectModal() },
    }), 900);
  }, [update, toast, connectModal]);

  const value = useMemo<Store>(() => ({
    S, update, toasts, toast, dismissToast, drawer, openDrawer, closeDrawer, modal, openModal, closeModal,
    connectModal, requireWallet, bounty, boardRows, myRank, doClaim, cancelBounty,
    ready, refresh, signIn, signOut, act, toggleWatch, saveBounty, opp, loadOpp, oppAct, celebrate,
    amb, loadAmb, ambAct, markRead, subscribe,
  }), [S, update, toasts, toast, dismissToast, drawer, openDrawer, closeDrawer, modal, openModal, closeModal, connectModal, requireWallet, bounty, boardRows, myRank, doClaim, cancelBounty,
    ready, refresh, signIn, signOut, act, toggleWatch, saveBounty, opp, loadOpp, oppAct, celebrate,
    amb, loadAmb, ambAct, markRead, subscribe]);

  return <Ctx value={value}>{children}</Ctx>;
}