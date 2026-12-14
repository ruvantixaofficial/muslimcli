/**
 * Lapisan HTTP bersama: retry/backoff, cache respons GET, dan pesan error
 * yang menjelaskan bentuk balasan. Dipakai `prayer.ts` dan `muslim.ts`.
 *
 * Cache disimpan di `data/cache/` sebagai JSON kecil. Kunci cache membuang
 * parameter yang berubah tiap request (beyla_id, identity_id, user_id) dan
 * membucket `start_timestamp` per 30 hari, jadi jadwal bulan yang sama tidak
 * diunduh berulang-ulang.
 */
import { createHash } from "node:crypto";
import {
  existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = join(HERE, "data", "cache");
const CACHE_VERSION = 1;
const MAX_CACHE_FILES = 400;
const KEEP_CACHE_FILES = 250;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const UA = "MuslimDaily/5.1.8.1";

export interface ApiReply {
  result_code?: number;
  msg?: string;
  data?: any;
  identity_id?: string;
  /** balasan diambil dari cache */
  cached?: boolean;
  /** cache lama dipakai karena jaringan gagal */
  stale?: boolean;
}

export interface HttpOptions {
  /** aktifkan cache (default: ikut konfigurasi global) */
  cache?: boolean;
  /** TTL khusus, milidetik */
  ttlMs?: number;
  /** tambahan pembeda kunci cache */
  cacheKey?: string;
  /** jumlah percobaan total (default 3 untuk GET, 1 untuk POST) */
  attempts?: number;
  /** timeout per percobaan, milidetik (default 25 detik) */
  timeoutMs?: number;
}

interface HttpConfig {
  cache: boolean;
  refresh: boolean;
  offline: boolean;
}

function envOn(name: string): boolean {
  const v = process.env[name];
  return v === "1" || v === "true" || v === "yes";
}

const config: HttpConfig = {
  cache: !envOn("MUSLIMCLI_NO_CACHE"),
  refresh: envOn("MUSLIMCLI_REFRESH"),
  offline: envOn("MUSLIMCLI_OFFLINE"),
};

/** Atur perilaku HTTP dari flag CLI (--offline, --no-cache, --refresh). */
export function configureHttp(p: Partial<HttpConfig>): void {
  if (p.cache !== undefined) config.cache = p.cache;
  if (p.refresh !== undefined) config.refresh = p.refresh;
  if (p.offline !== undefined) config.offline = p.offline;
}

/** Lokasi direktori cache (untuk dokumentasi/--clear-cache). */
export function cacheDirectory(): string {
  return CACHE_DIR;
}

/** true bila mode offline aktif (--offline / MUSLIMCLI_OFFLINE=1). */
export function httpOffline(): boolean {
  return config.offline;
}

/** Hapus semua file cache. Mengembalikan jumlah file yang dihapus. */
export function clearCache(): number {
  try {
    if (!existsSync(CACHE_DIR)) return 0;
    let n = 0;
    for (const name of readdirSync(CACHE_DIR)) {
      if (!name.endsWith(".json")) continue;
      try {
        unlinkSync(join(CACHE_DIR, name));
        n++;
      } catch {
        // abaikan file yang sedang dipakai
      }
    }
    return n;
  } catch {
    return 0;
  }
}

function safePath(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

function snippet(text: string, max = 180): string {
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}

/** Ringkasan balasan untuk pesan error, tanpa membocorkan seluruh isi. */
export function describeReply(json: unknown, max = 240): string {
  if (json === null || json === undefined) return "balasan kosong";
  if (Array.isArray(json)) return `array(${json.length})`;
  if (typeof json === "string") return snippet(json, max);
  if (typeof json !== "object") return String(json);
  const j = json as ApiReply;
  const parts: string[] = [];
  if (j.result_code !== undefined) parts.push(`result_code=${j.result_code}`);
  if (j.msg) parts.push(String(j.msg));
  if (j.data && typeof j.data === "object") {
    const keys = Object.keys(j.data);
    if (keys.length) {
      parts.push(`data=[${keys.slice(0, 8).join(", ")}${keys.length > 8 ? ", ..." : ""}]`);
    }
  }
  return snippet(parts.join("; ") || "balasan kosong", max);
}

/** Error bentuk respons yang menyebut endpoint, status, dan isi balasan. */
export function shapeError(what: string, url: string, status: number, json: unknown): Error {
  return new Error(
    `Bentuk respons tidak sesuai untuk ${what} (${safePath(url)}). ` +
      `HTTP ${status}; ${describeReply(json)}`,
  );
}

/** validasi array dengan pesan yang seragam */
export function expectArray(
  value: unknown,
  what: string,
  url: string,
  status: number,
  json: unknown,
): any[] {
  if (!Array.isArray(value)) throw shapeError(what, url, status, json);
  return value;
}

const VOLATILE = new Set(["beyla_id", "identity_id", "user_id"]);

function defaultTtl(pathname: string): number {
  if (pathname.startsWith("/muslim/prayer/times")) return 6 * HOUR;
  if (pathname === "/muslim/quran/audio") return 24 * HOUR;
  if (pathname.startsWith("/muslim/quran/") || pathname === "/muslim/nameandpray/links") {
    return 7 * DAY;
  }
  if (pathname === "/location/ip2geo") return 6 * HOUR;
  if (pathname.startsWith("/user/")) return 0;
  return HOUR;
}

function cacheTarget(url: string, extra?: string): { key: string; file: string } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const pairs: [string, string][] = [];
  for (const [k, v] of u.searchParams) {
    if (VOLATILE.has(k)) continue;
    if (k === "start_timestamp") {
      // bucket per 30 hari supaya offset 0/30/60 tidak saling menimpa
      const n = Number(v);
      pairs.push(["start_window", Number.isFinite(n) ? String(Math.floor(n / (30 * DAY))) : v]);
      continue;
    }
    if (k === "lat" || k === "lng") {
      const n = Number(v);
      pairs.push([k, Number.isFinite(n) ? n.toFixed(4) : v]);
      continue;
    }
    pairs.push([k, v]);
  }
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const key = `${u.origin}${u.pathname}?${new URLSearchParams(pairs).toString()}` +
    (extra ? `#${extra}` : "");
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 40);
  return { key, file: join(CACHE_DIR, `${hash}.json`) };
}

interface CacheEntry {
  v: number;
  key: string;
  savedAt: number;
  status: number;
  json: unknown;
}

function readCache(file: string, key: string): CacheEntry | null {
  try {
    if (!existsSync(file)) return null;
    const data = JSON.parse(readFileSync(file, "utf8")) as CacheEntry;
    if (data?.v !== CACHE_VERSION || data.key !== key || typeof data.savedAt !== "number") {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

function writeCache(file: string, key: string, status: number, json: unknown): void {
  try {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(
      tmp,
      JSON.stringify({ v: CACHE_VERSION, key, savedAt: Date.now(), status, json }),
      "utf8",
    );
    renameSync(tmp, file);
    pruneCache();
  } catch {
    // cache bersifat opsional; kegagalan menulis tidak boleh menghentikan perintah
  }
}

/** Jaga jumlah berkas cache tetap kecil: sisakan yang paling baru. */
function pruneCache(): void {
  try {
    const files = readdirSync(CACHE_DIR).filter((name) => name.endsWith(".json"));
    if (files.length <= MAX_CACHE_FILES) return;
    const urut = files
      .map((name) => {
        const path = join(CACHE_DIR, name);
        let waktu = 0;
        try {
          waktu = statSync(path).mtimeMs;
        } catch {
          // berkas sudah hilang; biarkan di urutan paling awal
        }
        return { path, waktu };
      })
      .sort((a, b) => b.waktu - a.waktu);
    for (const { path } of urut.slice(KEEP_CACHE_FILES)) {
      try {
        unlinkSync(path);
      } catch {
        // abaikan
      }
    }
  } catch {
    // pemangkasan bersifat opsional
  }
}

const RETRY_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoff(attempt: number): number {
  const base = Math.min(4000, 400 * 2 ** (attempt - 1));
  return base + Math.floor(Math.random() * 150);
}

function retryAfter(res: Response): number | undefined {
  const h = res.headers.get("retry-after");
  if (!h) return undefined;
  const secs = Number(h);
  if (Number.isFinite(secs)) return Math.min(secs * 1000, 6000);
  const at = Date.parse(h);
  if (Number.isFinite(at)) return Math.min(Math.max(0, at - Date.now()), 6000);
  return undefined;
}

function cacheableResponse(json: unknown): boolean {
  if (json === null || json === undefined) return true;
  if (typeof json !== "object" || Array.isArray(json)) return true;
  const code = (json as ApiReply).result_code;
  return code === undefined || code === 200;
}

/** Tambahkan penanda cache ke balasan; array/string dibiarkan apa adanya. */
function withFlags(json: unknown, flags: { cached: true; stale?: true }): any {
  if (json && typeof json === "object" && !Array.isArray(json)) {
    return { ...(json as Record<string, unknown>), ...flags };
  }
  return json;
}

async function request(
  url: string,
  body: unknown,
  opts: HttpOptions,
): Promise<[number, any]> {
  const method = body === undefined ? "GET" : "POST";
  const pathname = safePath(url);
  const ttl = opts.ttlMs ?? defaultTtl(pathname);
  const bolehCache = method === "GET" && (opts.cache ?? config.cache) && ttl > 0;
  const target = bolehCache ? cacheTarget(url, opts.cacheKey) : null;

  if (target && !config.refresh) {
    const hit = readCache(target.file, target.key);
    if (hit && Date.now() - hit.savedAt < ttl) {
      return [hit.status, withFlags(hit.json, { cached: true })];
    }
  }

  if (config.offline) {
    const hit = target ? readCache(target.file, target.key) : null;
    if (hit) return [hit.status, withFlags(hit.json, { cached: true, stale: true })];
    return [
      0,
      {
        result_code: -1,
        msg: `Mode offline: cache untuk ${pathname} belum ada. Jalankan sekali tanpa --offline.`,
      },
    ];
  }

  const headers: Record<string, string> = { "User-Agent": UA };
  const init: RequestInit = { method, headers };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  const attempts = Math.max(1, opts.attempts ?? (method === "GET" ? 3 : 1));
  const timeout = opts.timeoutMs ?? 25_000;
  let lastError = "";
  let lastStatus = 0;
  let lastJson: unknown;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    let status = 0;
    let ok = false;
    let text = "";
    let wait: number | undefined;

    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
      status = res.status;
      ok = res.ok;
      wait = retryAfter(res);
      text = await res.text();
    } catch (err) {
      lastError = `${(err as Error).name}: ${(err as Error).message}`;
      if (attempt < attempts) {
        await sleep(backoff(attempt));
        continue;
      }
      break;
    }

    lastStatus = status;
    let json: unknown;
    if (!text.trim()) {
      json = {};
    } else {
      try {
        json = JSON.parse(text);
      } catch {
        json = { result_code: -1, msg: `Respons bukan JSON: ${snippet(text)}` };
      }
    }
    lastJson = json;

    if ((status >= 500 || RETRY_STATUS.has(status)) && attempt < attempts) {
      await sleep(wait ?? backoff(attempt));
      continue;
    }

    if (ok && cacheableResponse(json)) {
      if (target) writeCache(target.file, target.key, status, json);
      return [status, json];
    }

    // 5xx/429: kalau ada cache lama, pakai itu daripada gagal total.
    if (target && (status >= 500 || status === 429)) {
      const hit = readCache(target.file, target.key);
      if (hit) return [hit.status, withFlags(hit.json, { cached: true, stale: true })];
    }
    return [status, json];
  }

  if (target) {
    const hit = readCache(target.file, target.key);
    if (hit) return [hit.status, withFlags(hit.json, { cached: true, stale: true })];
  }
  return [
    0,
    {
      result_code: -1,
      msg:
        `Gagal terhubung ke ${pathname} setelah ${attempts} percobaan: ` +
        (lastError || `HTTP ${lastStatus}`) +
        (lastJson ? `; ${describeReply(lastJson)}` : ""),
    },
  ];
}

/** GET/POST JSON dengan retry dan cache transparan. */
export async function httpJson(
  url: string,
  body?: unknown,
  opts: HttpOptions = {},
): Promise<[number, ApiReply]> {
  return (await request(url, body, opts)) as [number, ApiReply];
}

/** GET JSON apa pun (array/objek), tetap dengan retry dan cache. */
export async function httpJsonAny(
  url: string,
  opts: HttpOptions = {},
): Promise<[number, any]> {
  return request(url, undefined, opts);
}
