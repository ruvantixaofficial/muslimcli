#!/usr/bin/env -S npx tsx
/**
 * Jadwal sholat per daerah dari API Muslim Daily - tanpa HP, tanpa login.
 *
 * Waktu sholat dihitung server dari koordinat, jadi tiap daerah otomatis beda.
 * Pilih kota dari cities.json (159 kota), desa/kecamatan dari indeks wilayah
 * lokal (80 ribu desa), atau kirim lat/lng sendiri.
 *
 * Contoh:
 *   npx tsx prayer.ts --city Bandung
 *   npx tsx prayer.ts --desa Sukamaju --dekat Bogor
 *   npx tsx prayer.ts --kecamatan Cibiru --dekat Bandung
 *   npx tsx prayer.ts --city "Jakarta Selatan" --days 10
 *   npx tsx prayer.ts --compare Jakarta,Surabaya,Medan,Makassar,Jayapura
 *   npx tsx prayer.ts --lat -6.2088 --lng 106.8456 --method 20
 *   npx tsx prayer.ts --search jawa
 *   npx tsx prayer.ts --city Makassar --json > makassar.json
 *
 * Token tamu (visitor) dibuat otomatis dan disimpan di visitor_token.txt.
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import {
  UA, cacheDirectory, clearCache, configureHttp, describeReply, httpJson, httpOffline, shapeError,
  type ApiReply,
} from "./net.ts";
import { muatWilayah, searchWilayah, syncWilayah, tzWilayah, wilayahTersedia } from "./wilayah.ts";

export {
  UA, cacheDirectory, clearCache, configureHttp, describeReply, httpJson, httpOffline, shapeError,
} from "./net.ts";
export type { ApiReply, HttpOptions } from "./net.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const TOKEN_FILE = join(HERE, "visitor_token.txt");
const CITY_FILE = join(HERE, "cities.json");

export const APP_ID = "muslim.files.phoneclean.booster";
export const APP_VERSION = "10501081";
export const API = "https://api.mymuslimdaily.com";
export const TOKEN_HOST = "https://user.mymuslimdaily.com";
export const LOC_HOST = "https://sz-loc.mymuslimdaily.com";

/** Penomoran metode mengikuti Aladhan; dicocokkan dengan hasil server ini. */
const METHODS: Record<number, string> = {
  0: "Shia Ithna-Ashari",
  1: "Univ. of Islamic Sciences, Karachi",
  2: "ISNA (Amerika Utara)",
  3: "Muslim World League",
  4: "Umm al-Qura (Makkah)",
  5: "Egyptian General Authority",
  7: "Inst. of Geophysics, Univ. of Tehran",
  8: "Gulf Region",
  9: "Kuwait",
  10: "Qatar",
  11: "Majlis Ugama Islam Singapura",
  12: "Union des Organisations Islamiques de France",
  13: "Diyanet (Turki)",
  14: "Spiritual Adm. of Muslims of Russia",
  15: "Moonsighting Committee",
  16: "Dubai",
  17: "JAKIM (Malaysia)",
  18: "Tunisia",
  19: "Aljazair",
  20: "Kemenag RI (Indonesia)",
  21: "Maroko",
  22: "Portugal",
  23: "Yordania",
};

const DAY_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const MONTH_ID = ["", "Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

// ------------------------------------------------------------------ tipe

export interface PrayerRow {
  fajr: string;
  sunrise: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
  date_world_timestamp: number;
  date_islamic: string;
  is_summertime?: boolean;
}

export interface Place {
  name: string;
  lat: number;
  lng: number;
  tz?: string;
  country?: string;
  admin1?: string;
  admin2?: string;
  admin3?: string;
  /** kode wilayah Kemendagri, mis. 3273110004 */
  code?: string;
}

// ------------------------------------------------------------------ http

export async function getToken(force = false): Promise<string> {
  if (!force && existsSync(TOKEN_FILE)) {
    const cached = readFileSync(TOKEN_FILE, "utf8").trim();
    if (cached) return cached;
  }
  const body = {
    app_id: APP_ID,
    app_version: APP_VERSION,
    os_type: "1",
    os_version: "33",
    api_version: "2",
    beyla_id: randomUUID(),
    country: "ID",
    nick_name: "",
    user_type: "visitor",
    type: "visitor",
    gaid: "00000000-0000-0000-0000-000000000000",
    nation: "ID",
    net: "WIFI",
    locale: "in_ID",
    release_channel: "googleplay",
    screen_width: "1080",
    screen_height: "2400",
    device_model: "Pixel 6",
    manufacturer: "Google",
  };
  const [status, json] = await httpJson(`${TOKEN_HOST}/user/token/v2/get`, body, { attempts: 3 });
  const token: string | undefined = json?.data?.identity_id ?? json?.identity_id;
  if (status === 200 && token) {
    writeFileSync(TOKEN_FILE, token, "utf8");
    return token;
  }
  fail(`Gagal membuat token tamu: HTTP ${status}; ${describeReply(json)}`);
}

export interface GeoLocation {
  country: string;
  country_name: string;
  province: string;
  city: string;
  lat: number;
  lng: number;
}

/** Perkiraan lokasi dari alamat IP (endpoint `sz-loc`, tidak butuh token). */
export async function ip2geo(): Promise<GeoLocation> {
  const params = new URLSearchParams({
    app_id: APP_ID,
    app_version: APP_VERSION,
    os_type: "1",
    os_version: "33",
    api_version: "1",
    beyla_id: randomUUID(),
    country: "ID",
    nation: "ID",
    net: "WIFI",
    locale: "in_ID",
    release_channel: "googleplay",
    screen_width: "1080",
    screen_height: "2400",
    device_model: "Pixel 6",
    manufacturer: "Google",
  });
  const [status, json] = await httpJson(`${LOC_HOST}/location/ip2geo?${params}`);
  const d = json?.data;
  if (status !== 200 || !d?.coordinate) {
    const lokasi = !d?.coordinate && status === 200 ? "balasan tidak berisi koordinat" : describeReply(json);
    fail(`Gagal mendeteksi lokasi dari IP: HTTP ${status}; ${lokasi}`);
  }
  return {
    country: d.country?.code ?? "",
    country_name: d.country?.name ?? "",
    province: d.province?.name ?? "",
    city: d.city ?? "",
    lat: Number(d.coordinate.lat),
    lng: Number(d.coordinate.lng),
  };
}

interface TimesQuery {
  token: string;
  place: Place;
  method: number;
  asr: number;
  tz: string;
  startTs?: number;
  beyla: string;
}

const TIME_FIELDS = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"] as const;

/** Satu baris jadwal dianggap sah kalau tanggal dan keenam waktunya ada. */
function isPrayerRow(value: unknown): value is PrayerRow {
  if (!value || typeof value !== "object") return false;
  const r = value as Record<string, unknown>;
  if (typeof r.date_world_timestamp !== "number" || !Number.isFinite(r.date_world_timestamp)) {
    return false;
  }
  if (typeof r.date_islamic !== "string") return false;
  return TIME_FIELDS.every((f) => typeof r[f] === "string" && (r[f] as string).trim() !== "");
}

async function fetchTimes(
  q: TimesQuery,
  sudahSegarkanToken = false,
): Promise<{ status: number; json: ApiReply; rows: PrayerRow[] }> {
  const params = new URLSearchParams({
    app_id: APP_ID,
    app_version: APP_VERSION,
    os_type: "1",
    os_version: "33",
    api_version: "2",
    beyla_id: q.beyla,
    country: "ID",
    nation: "ID",
    net: "WIFI",
    locale: "in_ID",
    release_channel: "googleplay",
    screen_width: "1080",
    screen_height: "2400",
    device_model: "Pixel 6",
    manufacturer: "Google",
    identity_id: q.token,
    start_timestamp: String(Math.trunc(q.startTs ?? Date.now())),
    time_zone: q.tz || "Asia/Jakarta",
    calculation_method: String(q.method),
    asr: String(q.asr),
    city_code: q.place.name ?? "",
    city_name: q.place.name ?? "",
    lat: String(q.place.lat),
    lng: String(q.place.lng),
  });
  const url = `${API}/muslim/prayer/times?${params}`;
  const [status, json] = await httpJson(url, undefined, {
    cacheKey: `tz=${q.tz}&method=${q.method}&asr=${q.asr}`,
  });

  // Token tamu bisa kedaluwarsa (result_code 20200). Buat token baru sekali.
  if (!sudahSegarkanToken && json?.result_code === 20200) {
    const baru = await getToken(true);
    return fetchTimes({ ...q, token: baru }, true);
  }
  if (status === 0) {
    throw new Error(json?.msg || "Tidak bisa menghubungi API jadwal sholat.");
  }
  if (json?.result_code !== undefined && json.result_code !== 200) {
    throw new Error(
      `API menolak permintaan jadwal (result_code=${json.result_code}` +
        `${json.msg ? `: ${json.msg}` : ""}).`,
    );
  }

  const raw = json?.data?.prayer_times;
  if (!Array.isArray(raw)) throw shapeError("jadwal sholat", url, status, json);
  const rows = raw.filter(isPrayerRow);
  if (raw.length && !rows.length) throw shapeError("jadwal sholat", url, status, json);
  return { status, json, rows };
}

export interface Qibla {
  bearing: number;
  distance_km: number;
}

const KAABA = { lat: 21.4225, lng: 39.8262 };

/** Arah kiblat (derajat dari utara) dan jarak ke Ka'bah. */
export function qibla(lat: number, lng: number): Qibla {
  const rad = (d: number) => (d * Math.PI) / 180;
  const deg = (r: number) => (r * 180) / Math.PI;
  const dLng = rad(KAABA.lng - lng);
  const p1 = rad(lat);
  const p2 = rad(KAABA.lat);
  const x = Math.sin(dLng) * Math.cos(p2);
  const y = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dLng);
  const bearing = (deg(Math.atan2(x, y)) + 360) % 360;
  const dLat = p2 - p1;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dLng / 2) ** 2;
  const distance = 6371.0088 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return { bearing: Math.round(bearing * 10) / 10, distance_km: Math.round(distance) };
}

const COMPASS = ["utara", "timur laut", "timur", "tenggara", "selatan", "barat daya", "barat", "barat laut"];
function compassPoint(bearing: number): string {
  return COMPASS[Math.round(bearing / 45) % 8];
}

// ------------------------------------------------------------------ kota

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/-/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
}

function loadCities(): Place[] {
  if (!existsSync(CITY_FILE)) return [];
  try {
    const raw = JSON.parse(readFileSync(CITY_FILE, "utf8"));
    return (raw.cities ?? []) as Place[];
  } catch {
    return [];
  }
}

function findCity(name: string): Place | undefined {
  const cities = loadCities();
  const q = norm(name);
  const exact = cities.filter((c) => norm(c.name) === q);
  if (exact.length) return exact[0];
  const withProvince = cities.find(
    (c) => q.startsWith(norm(c.name)) && c.admin1 && q.endsWith(norm(c.admin1)),
  );
  if (withProvince) return withProvince;
  return cities.find((c) => norm(c.name).includes(q));
}

async function geocode(name: string): Promise<Place | undefined> {
  if (httpOffline()) return undefined;
  try {
    const url =
      "https://geocoding-api.open-meteo.com/v1/search?name=" +
      encodeURIComponent(name) +
      "&count=1&language=id&format=json";
    const res = await fetch(url, { headers: { "User-Agent": "muslimcli/1.0" }, signal: AbortSignal.timeout(25_000) });
    const json: any = await res.json();
    const hit = json?.results?.[0];
    if (!hit) return undefined;
    return {
      name,
      lat: hit.latitude,
      lng: hit.longitude,
      tz: hit.timezone ?? "",
      country: hit.country_code ?? "",
      admin1: hit.admin1 ?? "",
      admin2: hit.admin2 ?? "",
      admin3: hit.admin3 ?? "",
    };
  } catch {
    return undefined;
  }
}

/** Label lokasi lengkap, mis. "Sukamaju, Cigudeg, Bogor, Jawa Barat". */
export function placeLabel(p: Place): string {
  const parts: string[] = [];
  for (const x of [p.name, p.admin3, p.admin2, p.admin1, p.country === "ID" ? "" : p.country]) {
    if (x && !parts.includes(x)) parts.push(x);
  }
  return parts.join(", ");
}

interface NominatimHit {
  lat: string;
  lon: string;
  name?: string;
  class?: string;
  type?: string;
  importance?: number;
  address?: Record<string, string>;
}

/** Urutan jenis hasil: wilayah administratif diutamakan, stasiun/jalan dibelakang. */
const ADMIN_RANK: Record<string, number> = {
  administrative: 0,
  municipality: 1,
  city: 2,
  town: 3,
  village: 4,
  district: 5,
  suburb: 6,
  neighbourhood: 7,
  hamlet: 8,
  quarter: 9,
  isolated_dwelling: 10,
};

/**
 * Cari desa/kecamatan/kelurahan. Untuk Indonesia dipakai indeks lokal
 * (80 ribu desa, hasilnya instan dan tanpa internet); kalau tidak ketemu
 * atau untuk luar Indonesia, jatuh ke OpenStreetMap.
 */
export async function searchPlaces(
  query: string,
  near?: string,
  level?: "desa" | "kecamatan",
): Promise<Place[]> {
  let local = localPlaces(query, near, level);
  if (!local.length && level && !wilayahTersedia()) {
    console.error("Data wilayah Indonesia belum ada; mengunduh sekali (±100 MB)...");
    try {
      await syncWilayah({ quiet: true });
      local = localPlaces(query, near, level);
    } catch {
      // biarkan jatuh ke pencarian online
    }
  }

  // Hasil lokal yang namanya mengandung kata kunci utama sudah cukup;
  // kalau tidak ada (mis. desa yang tidak tercatat di sumber), cek OSM.
  const q = norm(query);
  const kepala = q.split(" ")[0] ?? q;
  const kuat = local.some((p) => {
    const n = norm(p.name);
    return n === q || n.startsWith(q) || n.includes(q) || (kepala.length >= 3 && n.includes(kepala));
  });
  if (local.length && (kuat || !level)) return local;

  const osm = await osmPlaces(query, near);
  const osmExact = osm.filter((p) => norm(p.name) === q);
  const merged = local.length ? [...osmExact.slice(0, 1), ...local] : osm;
  const seen = new Set<string>();
  return merged.filter((p) => {
    const k = `${norm(p.name)}|${p.lat.toFixed(3)}|${p.lng.toFixed(3)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Pencarian cadangan lewat OpenStreetMap (Nominatim). */
async function osmPlaces(query: string, near?: string): Promise<Place[]> {
  if (httpOffline()) return [];
  const q = near ? `${query}, ${near}` : query;
  const url =
    "https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=12" +
    "&accept-language=id&q=" +
    encodeURIComponent(q);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "muslimcli/1.0 (prayer times)" },
      signal: AbortSignal.timeout(20_000),
    });
    const hits = (await res.json()) as NominatimHit[];
    const mapped = hits.map((h) => {
      const a = h.address ?? {};
      const place: Place = {
        name: h.name || a.village || a.town || a.city || q,
        lat: Number(h.lat),
        lng: Number(h.lon),
        country: (a.country_code ?? "").toUpperCase(),
        admin1: a.state ?? a.region ?? a.province ?? "",
        admin2: a.county ?? a.city ?? a.municipality ?? a.state_district ?? "",
        admin3: a.city_district ?? a.district ?? a.town ?? a.village ?? a.suburb ?? "",
      };
      const administrative = h.class === "boundary" || h.class === "place";
      return {
        place,
        rank: ADMIN_RANK[h.type ?? ""] ?? 50,
        score: h.importance ?? 0,
        administrative,
      };
    });
    const good = mapped.filter((m) => m.administrative);
    const use = (good.length ? good : mapped).sort((a, b) => a.rank - b.rank || b.score - a.score);
    return use.slice(0, 8).map((m) => m.place);
  } catch {
    return [];
  }
}

/** Pencarian dari indeks wilayah lokal (tanpa jaringan). */
function localPlaces(query: string, near?: string, level?: "desa" | "kecamatan"): Place[] {
  if (!muatWilayah()) return [];
  let hits = searchWilayah({ query, near, level, limit: 10 });
  if (!hits.length && level) hits = searchWilayah({ query, near, limit: 10 });
  return hits.map((h) => ({
    name: h.desa ?? h.name,
    lat: h.lat,
    lng: h.lng,
    country: "ID",
    tz: tzWilayah(h.code),
    admin1: h.provinsi,
    admin2: h.kabupaten,
    admin3: h.kecamatan,
    code: h.code,
  }));
}

/** Zona waktu IANA dari koordinat (dipakai kalau hasil pencarian tidak membawa zona). */
export async function timezoneFor(lat: number, lng: number): Promise<string | undefined> {
  if (httpOffline()) return undefined;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&timezone=auto&forecast_days=1`;
    const res = await fetch(url, {
      headers: { "User-Agent": "muslimcli/1.0" },
      signal: AbortSignal.timeout(20_000),
    });
    const json: any = await res.json();
    return typeof json?.timezone === "string" ? json.timezone : undefined;
  } catch {
    return undefined;
  }
}

async function resolvePlace(name: string, allowGeocode: boolean): Promise<Place> {
  const found = findCity(name) ?? (allowGeocode ? await geocode(name) : undefined);
  if (found) return found;
  fail(
    `Kota '${name}' tidak ditemukan. Coba: npx tsx prayer.ts --search ${name.split(/\s+/)[0]}\n` +
      "atau kirim koordinat sendiri: --lat ... --lng ...",
  );
}

// ------------------------------------------------------------------ tanggal

interface DateParts {
  year: number;
  month: number;
  day: number;
  dow: number;
  iso: string;
}

/** Tanggal Gregorian dari timestamp (server memakai midnight UTC tanggal setempat). */
function dateParts(ms: number): DateParts {
  const d = new Date(ms);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  return { year, month, day, dow: d.getUTCDay(), iso: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` };
}

function localToday(tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: tz || "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return dateParts(Date.now()).iso;
  }
}

// ------------------------------------------------------------------ data

export type DataSource = "network" | "cache" | "stale";

interface GatherResult {
  rows: PrayerRow[];
  source: DataSource;
}

async function gather(
  token: string,
  place: Place,
  method: number,
  asr: number,
  days: number,
  beyla: string,
  tzOverride?: string,
): Promise<GatherResult> {
  const tz = tzOverride || place.tz || "Asia/Jakarta";
  const today = localToday(tz);
  const rows = new Map<number, PrayerRow>();
  let source: DataSource = "network";

  for (const offsetDays of [0, 30, 60]) {
    const startTs = Date.now() + offsetDays * 86_400_000;
    const { status, json, rows: batch } = await fetchTimes({ token, place, method, asr, tz, startTs, beyla });
    if (json.stale) source = "stale";
    else if (json.cached && source === "network") source = "cache";
    if (!batch.length) {
      if (offsetDays === 0) fail(`Gagal ambil jadwal: HTTP ${status}; ${describeReply(json)}`);
      break;
    }
    for (const row of batch) rows.set(row.date_world_timestamp, row);
    const future = [...rows.values()].filter((r) => dateParts(r.date_world_timestamp).iso >= today);
    if (future.length >= (days || 28)) break;
  }

  const ordered = [...rows.values()].sort((a, b) => a.date_world_timestamp - b.date_world_timestamp);
  const future = ordered.filter((r) => dateParts(r.date_world_timestamp).iso >= today);
  return { rows: days ? future.slice(0, days) : future, source };
}

// ------------------------------------------------------------------ output

const pad = (s: string | number, n: number): string => String(s ?? "").padEnd(n);

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

function printTable(rows: PrayerRow[], place: Place, method: number, asr: number, tz: string): void {
  if (!rows.length) {
    console.log("(tidak ada data)");
    return;
  }
  let where = placeLabel(place);

  const asrLabel = String(asr) === "1" ? "Syafi'i" : `Hanafi (${asr})`;
  console.log(`Jadwal sholat - ${where}`);
  console.log(
    `  koordinat ${place.lat}, ${place.lng}  |  zona ${tz}  |  metode ${method} (${METHODS[method] ?? "?"})  |  asr ${asrLabel}\n`,
  );

  console.log(
    pad("Tanggal", 18) + pad("Hijriah", 11) + pad("Fajr", 7) + pad("Syuruq", 8) +
      pad("Dzuhur", 8) + pad("Ashar", 7) + pad("Maghrib", 9) + pad("Isya", 7),
  );
  console.log("-".repeat(79));

  const today = localToday(tz);
  for (const r of rows) {
    const d = dateParts(r.date_world_timestamp);
    const label = `${DAY_ID[d.dow]} ${String(d.day).padStart(2, " ")} ${MONTH_ID[d.month]} ${d.year}`;
    const mark = d.iso === today ? " *" : "";
    console.log(
      pad(label, 18) + pad(r.date_islamic, 11) + pad(r.fajr, 7) + pad(r.sunrise, 8) +
        pad(r.dhuhr, 8) + pad(r.asr, 7) + pad(r.maghrib, 9) + pad(r.isha, 7) + mark,
    );
  }
  if (rows.some((r) => dateParts(r.date_world_timestamp).iso === today)) {
    console.log("\n* = hari ini (waktu setempat sesuai koordinat)");
  }
  const q = qibla(place.lat, place.lng);
  console.log(
    `\nArah kiblat ${q.bearing}° (${compassPoint(q.bearing)}) dari utara, ` +
      `${q.distance_km.toLocaleString("id-ID")} km ke Ka'bah.`,
  );
}

// ------------------------------------------------------------------ command

interface Cli {
  city?: string;
  lat?: number;
  lng?: number;
  label?: string;
  place?: string;
  placeLevel?: "desa" | "kecamatan";
  near?: string;
  pick?: number;
  hits: boolean;
  auto: boolean;
  compare?: string;
  days: number;
  method: number;
  asr: number;
  tz?: string;
  list: boolean;
  search?: string;
  noGeocode: boolean;
  resetToken: boolean;
  syncWilayah: boolean;
  offline: boolean;
  noCache: boolean;
  refresh: boolean;
  clearCache: boolean;
  json: boolean;
}

/** parseArgs menolak nilai yang diawali '-', padahal lintang/bujur Indonesia negatif. */
function normalizeArgs(argv: string[]): string[] {
  const numeric = new Set(["--lat", "--lng", "--days", "--method", "--asr"]);
  const teks = new Set([
    "--city", "--label", "--desa", "--kecamatan", "--kelurahan", "--tempat",
    "--dekat", "--compare", "--search", "--tz",
  ]);
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (numeric.has(arg) && i + 1 < argv.length && /^-(\d|\.\d)/.test(argv[i + 1])) {
      out.push(`${arg}=${argv[i + 1]}`);
      i++;
    } else if (teks.has(arg) && i + 1 < argv.length && !argv[i + 1].startsWith("-")) {
      // "Tanjung Priok" tanpa tanda kutip ikut jadi satu nilai.
      let v = argv[++i];
      while (i + 1 < argv.length && !argv[i + 1].startsWith("-")) v += ` ${argv[++i]}`;
      out.push(`${arg}=${v}`);
    } else {
      out.push(arg);
    }
  }
  return out;
}

function parseCli(): Cli {
  const { values, positionals } = parseArgs({
    args: normalizeArgs(process.argv.slice(2)),
    allowPositionals: true,
    options: {
      city: { type: "string" },
      lat: { type: "string" },
      lng: { type: "string" },
      label: { type: "string" },
      desa: { type: "string" },
      kecamatan: { type: "string" },
      kelurahan: { type: "string" },
      tempat: { type: "string" },
      dekat: { type: "string" },
      pilih: { type: "string" },
      hits: { type: "boolean", default: false },
      auto: { type: "boolean", default: false },
      compare: { type: "string" },
      days: { type: "string", default: "7" },
      method: { type: "string", default: "20" },
      asr: { type: "string", default: "1" },
      tz: { type: "string" },
      list: { type: "boolean", default: false },
      search: { type: "string" },
      "no-geocode": { type: "boolean", default: false },
      "reset-token": { type: "boolean", default: false },
      "sync-wilayah": { type: "boolean", default: false },
      offline: { type: "boolean", default: false },
      "no-cache": { type: "boolean", default: false },
      refresh: { type: "boolean", default: false },
      "clear-cache": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help) {
    console.log(USAGE);
    process.exit(0);
  }

  const days = Number(values.days);
  if (!Number.isFinite(days) || days < 0) fail("--days harus angka >= 0");
  const method = Number(values.method);
  const asr = Number(values.asr);

  // "Tanjung Priok" tanpa tanda kutip: sisa kata dianggap bagian nama tempat.
  const sisa = positionals.join(" ").trim();
  const tempat = values.desa ?? values.kecamatan ?? values.kelurahan ?? values.tempat;
  const place = [tempat, sisa].filter((x) => x !== undefined && x !== "").join(" ") || undefined;

  return {
    city: values.city,
    lat: values.lat !== undefined ? Number(values.lat) : undefined,
    lng: values.lng !== undefined ? Number(values.lng) : undefined,
    label: values.label,
    place,
    placeLevel:
      values.desa !== undefined || values.kelurahan !== undefined
        ? "desa"
        : values.kecamatan !== undefined
          ? "kecamatan"
          : undefined,
    near: values.dekat,
    pick: values.pilih !== undefined ? Number(values.pilih) : undefined,
    hits: values.hits,
    auto: values.auto,
    compare: values.compare,
    days,
    method,
    asr,
    tz: values.tz,
    list: values.list,
    search: values.search,
    noGeocode: values["no-geocode"],
    resetToken: values["reset-token"],
    syncWilayah: values["sync-wilayah"],
    offline: values.offline,
    noCache: values["no-cache"],
    refresh: values.refresh,
    clearCache: values["clear-cache"],
    json: values.json,
  };
}

const USAGE = `Jadwal sholat per daerah (API Muslim Daily, tanpa HP/login)

pemakaian: npx tsx prayer.ts [opsi]

  --city NAMA        pilih kota dari cities.json (atau di-geocode online)
  --desa NAMA        cari desa/kelurahan (80 ribu desa, offline)
  --kecamatan NAMA   cari kecamatan/distrik
  --dekat KOTA       tambah konteks, mis. --desa Sukamaju --dekat Bogor
  --hits             tampilkan semua hasil pencarian tempat
  --pilih N          ambil hasil ke-N dari --hits
  --lat / --lng      koordinat manual
  --label NAMA       nama lokasi untuk --lat/--lng
  --auto             deteksi lokasi dari IP (tanpa isi kota/koordinat)
  --compare A,B,C    bandingkan beberapa kota (waktu hari ini)
  --days N           jumlah hari mulai hari ini (default 7, 0 = semua)
  --method N         metode hitung (default 20 = Kemenag RI)
  --asr N            1 = Syafi'i (default), 2 = Hanafi
  --tz ZONA          paksa zona waktu IANA (mis. Asia/Riyadh)
  --list             tampilkan semua kota
  --search KATA      cari kota
  --no-geocode       jangan cari kota ke internet
  --sync-wilayah     unduh ulang data desa/kecamatan Indonesia
  --reset-token      buat token tamu baru
  --offline          hanya pakai cache, tanpa jaringan
  --refresh          abaikan cache, ambil ulang dari API
  --no-cache         jangan baca/tulis cache
  --clear-cache      hapus cache tersimpan lalu keluar
  --json             keluarkan JSON mentah
  -h, --help         bantuan

lingkungan:
  MUSLIMCLI_OFFLINE=1, MUSLIMCLI_REFRESH=1, MUSLIMCLI_NO_CACHE=1,
  MUSLIMCLI_DEBUG=1 (tampilkan stack trace)

contoh:
  npx tsx prayer.ts --city Bandung
  npx tsx prayer.ts --auto
  npx tsx prayer.ts --desa Sukamaju --dekat Bogor
  npx tsx prayer.ts --kecamatan Cibiru --dekat Bandung --days 3
  npx tsx prayer.ts --desa Sukamaju --hits
  npx tsx prayer.ts --city Surabaya --days 7
  npx tsx prayer.ts --compare Jakarta,Bandung,Surabaya,Medan,Makassar,Jayapura
  npx tsx prayer.ts --search bali
  npx tsx prayer.ts --lat -6.2088 --lng 106.8456 --label "Rumah saya"`;

function cmdList(args: Cli): void {
  const cities = loadCities();
  if (!cities.length) fail("cities.json tidak ditemukan.");
  const ordered = [...cities].sort((a, b) => {
    const ga = a.country !== "ID" ? 1 : 0;
    const gb = b.country !== "ID" ? 1 : 0;
    if (ga !== gb) return ga - gb;
    return (a.admin1 ?? "").localeCompare(b.admin1 ?? "") || a.name.localeCompare(b.name);
  });
  console.log(`${ordered.length} kota tersedia`);
  let prev = "";
  for (const c of ordered) {
    const key = `${c.country ?? ""}|${c.admin1 ?? ""}`;
    if (key !== prev) {
      prev = key;
      console.log(`\n${c.country ?? "-"} - ${c.admin1 ?? "-"}`);
    }
    console.log(`   ${c.name}`);
  }
}

function cmdSearch(args: Cli): void {
  const q = norm(args.search ?? "");
  const hits = loadCities().filter(
    (c) => norm(c.name).includes(q) || norm(c.admin1 ?? "").includes(q) || norm(c.country ?? "").includes(q),
  );
  if (!hits.length) {
    console.log("Tidak ada. Coba kata lain, atau pakai --lat/--lng.");
    return;
  }
  for (const c of hits) {
    console.log(`  ${pad(c.name, 18)} ${pad(c.admin1 ?? "-", 26)} ${c.country ?? "-"}  ${c.lat}, ${c.lng}`);
  }
}

async function cmdCompare(args: Cli): Promise<void> {
  const token = await getToken(args.resetToken);
  const names = (args.compare ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (names.length < 2) fail("--compare butuh minimal 2 kota, pisahkan dengan koma");

  const beyla = randomUUID();
  let adaCache = false;
  console.log(`Perbandingan waktu sholat hari ini - metode ${args.method} (${METHODS[args.method] ?? "?"})\n`);
  console.log(pad("Kota", 22) + pad("Fajr", 7) + pad("Syuruq", 8) + pad("Dzuhur", 8) + pad("Ashar", 7) + pad("Maghrib", 9) + pad("Isya", 7));
  console.log("-".repeat(68));

  for (const name of names) {
    const place = await resolvePlace(name, !args.noGeocode);
    const { rows, source } = await gather(token, place, args.method, args.asr, 1, beyla, args.tz);
    if (source !== "network") adaCache = true;
    const label = pad(place.name.slice(0, 21), 22);
    if (!rows.length) {
      console.log(`${label}(gagal)`);
      continue;
    }
    const r = rows[0];
    console.log(
      label + pad(r.fajr, 7) + pad(r.sunrise, 8) + pad(r.dhuhr, 8) + pad(r.asr, 7) + pad(r.maghrib, 9) + pad(r.isha, 7),
    );
  }
  console.log("\nSelisih antar kota itu normal: dihitung dari lintang/bujur masing-masing.");
  if (adaCache) console.log("Sebagian data berasal dari cache. Pakai --refresh untuk memperbarui.");
}

function printCandidates(query: string, places: Place[]): void {
  console.log(`${places.length} hasil untuk "${query}":\n`);
  places.forEach((p, i) => {
    const kode = p.code ? `  [${p.code}]` : "";
    console.log(`  ${String(i + 1).padStart(2)}. ${p.lat}, ${p.lng}  ${placeLabel(p)}${kode}`);
  });
  console.log("\nPakai hasil tertentu: tambahkan --pilih N (mis. --pilih 2).");
}

async function cmdTimes(args: Cli): Promise<void> {
  let candidates: Place[] | undefined;
  if (args.place) {
    candidates = await searchPlaces(args.place, args.near, args.placeLevel);
    if (!candidates.length) {
      fail(
        `Tempat '${args.place}' tidak ditemukan.\n` +
          "Coba tulis lebih lengkap atau beri konteks: --dekat Bogor, atau pakai --lat/--lng.",
      );
    }
    if (args.hits) {
      printCandidates(args.place, candidates);
      return;
    }
  }

  const token = await getToken(args.resetToken);
  let place: Place;

  if (args.city) {
    place = await resolvePlace(args.city, !args.noGeocode);
  } else if (candidates) {
    const idx = (args.pick ?? 1) - 1;
    if (!Number.isInteger(idx) || idx < 0 || idx >= candidates.length) {
      fail(`--pilih harus 1-${candidates.length}. Lihat pilihan: --hits`);
    }
    place = candidates[idx];
    if (!place.tz) place.tz = await timezoneFor(place.lat, place.lng);
    if (candidates.length > 1) {
      console.log(`Ditemukan ${candidates.length} hasil; dipakai: ${placeLabel(place)}`);
      console.log("Lihat semua: --hits, pilih lain: --pilih N\n");
    }
    if (!place.tz && place.country && place.country !== "ID") {
      console.log("Catatan: zona waktu tidak terdeteksi; dipakai Asia/Jakarta. Tambahkan --tz bila perlu.\n");
    }
  } else if (args.lat !== undefined && args.lng !== undefined) {
    if (!Number.isFinite(args.lat) || !Number.isFinite(args.lng)) fail("--lat/--lng harus angka");
    place = { name: args.label ?? "Koordinat", lat: args.lat, lng: args.lng };
    if (!args.tz) {
      console.log("Catatan: --tz tidak diisi, dipakai Asia/Jakarta. Untuk luar Indonesia tambahkan --tz, mis. --tz Asia/Riyadh.\n");
    }
  } else if (args.auto) {
    const geo = await ip2geo();
    const label = geo.city || geo.province || geo.country_name || "Lokasi IP";
    place = { name: label, lat: geo.lat, lng: geo.lng, country: geo.country };
    if (!args.tz && geo.country && geo.country !== "ID") {
      fail(
        `Lokasi dari IP ada di ${geo.country_name || geo.country}. ` +
          "Tambahkan --tz, mis. --tz Asia/Riyadh.",
      );
    }
  } else {
    fail("Sebutkan daerahnya: --city Bandung, --auto, --desa/--kecamatan, atau --lat/--lng.\nLihat daftar: npx tsx prayer.ts --list");
  }

  const tz = args.tz || place.tz || "Asia/Jakarta";
  const { rows, source } = await gather(token, place, args.method, args.asr, args.days, randomUUID(), args.tz);

  if (args.json) {
    console.log(
      JSON.stringify(
        {
          place, method: args.method, asr: args.asr, time_zone: tz,
          source, qibla: qibla(place.lat, place.lng), times: rows,
        },
        null,
        2,
      ),
    );
    return;
  }
  if (source === "stale") {
    console.log(
      "Catatan: jaringan tidak tersedia atau mode offline; dipakai data cache terakhir. " +
        "Coba lagi atau pakai --refresh.\n",
    );
  } else if (source === "cache") {
    console.log("Catatan: data dari cache. Pakai --refresh untuk mengambil yang terbaru.\n");
  }
  printTable(rows, place, args.method, args.asr, tz);
}

async function main(): Promise<void> {
  const args = parseCli();
  configureHttp({
    offline: args.offline || undefined,
    refresh: args.refresh || undefined,
    cache: args.noCache ? false : undefined,
  });
  if (args.clearCache) {
    const n = clearCache();
    console.log(`Cache dihapus: ${n} berkas di ${cacheDirectory()}`);
    return;
  }
  if (args.syncWilayah) {
    if (args.offline) fail("--sync-wilayah butuh internet; lepaskan --offline.");
    console.log("Mengunduh data wilayah Indonesia (sekali saja)...");
    const n = await syncWilayah();
    console.log(
      `Selesai: ${n.desa.toLocaleString("id-ID")} desa/kelurahan, ` +
        `${n.kecamatan.toLocaleString("id-ID")} kecamatan, ${n.kabupaten} kabupaten/kota.`,
    );
    return;
  }
  if (args.list) return cmdList(args);
  if (args.search) return cmdSearch(args);
  if (args.compare) return cmdCompare(args);
  return cmdTimes(args);
}

// ------------------------------------------------------------------ API

export interface PrayerOptions {
  /** nama kota dari cities.json, atau nama apa pun untuk di-geocode */
  city?: string;
  /** desa/kecamatan/kelurahan; dicari di indeks wilayah lokal atau OpenStreetMap */
  place?: string;
  /** batasi pencarian place ke desa atau kecamatan */
  placeLevel?: "desa" | "kecamatan";
  /** konteks tambahan untuk place, mis. nama kabupaten/kota */
  near?: string;
  /** hasil ke-N kalau pencarian place menghasilkan beberapa kandidat (mulai 1) */
  pick?: number;
  /** koordinat manual; dipakai kalau city kosong */
  lat?: number;
  lng?: number;
  label?: string;
  /** deteksi lokasi dari IP (endpoint /location/ip2geo) */
  auto?: boolean;
  /** paksa zona waktu IANA; default dari kota */
  tz?: string;
  /** default 20 = Kemenag RI */
  method?: number;
  /** 1 = Syafi'i (default), 2 = Hanafi */
  asr?: number;
  /** jumlah hari mulai hari ini; 0 = semua (~25 hari) */
  days?: number;
  noGeocode?: boolean;
  /** pakai token yang sudah ada, kalau tidak dibaca/dibuat dari visitor_token.txt */
  token?: string;
}

export interface PrayerResult {
  place: Place;
  time_zone: string;
  method: number;
  asr: number;
  /** asal data: jaringan, cache, atau cache lama karena jaringan gagal */
  source: DataSource;
  qibla: Qibla;
  times: PrayerRow[];
}

/** Ambil jadwal sholat tanpa CLI. */
export async function prayerTimes(opts: PrayerOptions = {}): Promise<PrayerResult> {
  const method = opts.method ?? 20;
  const asr = opts.asr ?? 1;
  const days = opts.days ?? 7;
  const token = opts.token ?? (await getToken(false));

  let place: Place;
  if (opts.city) {
    place = await resolvePlace(opts.city, !opts.noGeocode);
  } else if (opts.place) {
    const cands = await searchPlaces(opts.place, opts.near, opts.placeLevel);
    if (!cands.length) throw new Error(`Tempat '${opts.place}' tidak ditemukan`);
    const idx = (opts.pick ?? 1) - 1;
    if (idx < 0 || idx >= cands.length) throw new Error(`pick harus 1-${cands.length}`);
    place = cands[idx];
    if (!place.tz) place.tz = await timezoneFor(place.lat, place.lng);
  } else if (opts.lat !== undefined && opts.lng !== undefined) {
    place = { name: opts.label ?? "Koordinat", lat: opts.lat, lng: opts.lng, tz: opts.tz };
  } else if (opts.auto) {
    const geo = await ip2geo();
    place = {
      name: geo.city || geo.province || geo.country_name || "Lokasi IP",
      lat: geo.lat,
      lng: geo.lng,
      country: geo.country,
      tz: opts.tz,
    };
  } else {
    throw new Error("prayerTimes butuh city, place, lat/lng, atau auto");
  }

  const tz = opts.tz || place.tz || "Asia/Jakarta";
  const { rows: times, source } = await gather(token, place, method, asr, days, randomUUID(), opts.tz);
  return {
    place, time_zone: tz, method, asr, source,
    qibla: qibla(place.lat, place.lng), times,
  };
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  main().catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    const detail = err instanceof Error && err.stack ? err.stack : msg;
    fail(process.env.MUSLIMCLI_DEBUG ? detail : msg);
  });
}
