import 'server-only';
import https from 'node:https';
import http from 'node:http';

/*
  Minimal ToroNet API client (https://api.toronet.org on mainnet).

  Why not the official `torosdk` package? Its verifyKey() prints the wallet password to the
  console, which would leak members' passwords into our server logs. This client never logs
  request bodies.

  ToroNet's read calls are GET requests with a JSON body, which fetch() refuses, so requests are
  sent with node:https directly.

  Endpoints used (from torosdk 0.5.0 and the Tórónet Portal API manual):
    keystore/   verifykey   { addr, pwd }          → { result: true } when the password matches
    token/toro  getbalance  { addr }               → { result: true, balance: "400" }  (whole TORO)
*/
const BASE = (process.env.TORONET_API_URL || 'https://api.toronet.org').replace(/\/+$/, '');
const TIMEOUT_MS = 15_000;

export class ToronetError extends Error {}

type Param = { name: string; value: string };
type Reply = { result?: boolean; error?: string; message?: string; [k: string]: unknown };

function call(path: string, op: string, params: Param[], method: 'GET' | 'POST' = 'GET'): Promise<Reply> {
  const url = new URL(`${BASE}/${path.replace(/^\/+/, '')}`);
  const body = JSON.stringify({ op, params });
  const lib = url.protocol === 'http:' ? http : https;
  return new Promise((resolve, reject) => {
    const req = lib.request(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout: TIMEOUT_MS,
    }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { raw += c; if (raw.length > 1_000_000) req.destroy(new ToronetError('ToroNet reply too large')); });
      res.on('end', () => {
        try { resolve(JSON.parse(raw) as Reply); }
        catch { reject(new ToronetError(`ToroNet ${op}: unexpected reply (HTTP ${res.statusCode})`)); }
      });
    });
    req.on('timeout', () => req.destroy(new ToronetError(`ToroNet ${op}: no answer after ${TIMEOUT_MS / 1000}s`)));
    req.on('error', (e) => reject(e instanceof ToronetError ? e : new ToronetError(`ToroNet ${op}: ${e.message}`)));
    req.end(body);
  });
}

/** True when the password unlocks this ToroNet custodial wallet. Never logs the password. */
export async function verifyWalletPassword(address: string, password: string): Promise<boolean> {
  const r = await call('keystore/', 'verifykey', [{ name: 'addr', value: address }, { name: 'pwd', value: password }]);
  return r.result === true;
}

/** TORO balance of an address, in whole TORO (as a string, e.g. "400.5"). */
export async function getToroBalance(address: string): Promise<string> {
  const r = await call('token/toro', 'getbalance', [{ name: 'addr', value: address }]);
  if (r.result !== true || typeof r.balance !== 'string') throw new ToronetError(r.error || r.message || 'ToroNet getbalance failed');
  return r.balance;
}