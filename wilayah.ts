#!/usr/bin/env -S npx tsx
/**
 * Indeks wilayah Indonesia: provinsi → kabupaten/kota → kecamatan → desa/kelurahan,
 * lengkap dengan koordinat. Dipakai `prayer.ts` supaya jadwal sholat bisa dicari
 * sampai level desa/kecamatan di seluruh Indonesia, tanpa geocoding online.
 *
 * Sumber data: open-admin-data/indonesia-administrative-divisions (CC-BY-4.0),
 * disusun dari Kepmendagri via cahyadsn/wilayah.
 *
 *   npx tsx wilayah.ts sync
 *   npx tsx wilayah.ts cari Cibiru --dekat Bandung
 *   npx tsx wilayah.ts cari Sukamaju --kecamatan --dekat Bogor
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { gunzipSync, gzipSync } from "node:zlib";

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = join(HERE, "data", "wilayah-id.json.gz");
const SUMBER = "https://github.com/open-admin-data/indonesia-administrative-divisions";
const LISENSI = "CC-BY-4.0";
const RAW =
  "https://raw.githubusercontent.com/open-admin-data/indonesia-administrative-divisions/main/data/village-by-province/";

/** 34 file provinsi (nama file mengikuti repo sumber). */
const FILES = [
  "aceh-11.json",
  "bali-51.json",
  "bangka-belitung-islands-19.json",
  "banten-36.json",
  "bengkulu-17.json",
  "central-java-33.json",
  "central-kalimantan-62.json",
  "central-sulawesi-72.json",
  "east-java-35.json",
  "east-kalimantan-64.json",
  "east-nusa-tenggara-53.json",
  "gorontalo-75.json",
  "jakarta-31.json",
  "jambi-15.json",
  "lampung-18.json",
  "maluku-81.json",
  "north-kalimantan-65.json",
  "north-maluku-82.json",
  "north-sulawesi-71.json",
  "north-sumatra-12.json",
  "papua-94.json",
  "riau-14.json",
  "riau-islands-21.json",
  "south-kalimantan-63.json",
  "south-sulawesi-73.json",
  "south-sumatra-16.json",
  "southeast-sulawesi-74.json",
  "west-java-32.json",
  "west-kalimantan-61.json",
  "west-nusa-tenggara-52.json",
  "west-papua-91.json",
  "west-sulawesi-76.json",
  "west-sumatra-13.json",
  "yogyakarta-34.json",
];

interface RawVillage {
  id?: string;
  name?: { local?: string };
  parent?: { id?: string; name?: { local?: string } };
  ancestors?: { id?: string; level?: number; name?: { local?: string } }[];
  zip_codes?: string[];
  geo?: { lat?: string | number; lon?: string | number };
}

/** [kode, nama desa, indeks kecamatan, lat, lng, kode pos] */
type DesaRow = [string, string, number, number, number, string];

interface RawData {
  versi: 1;
  sumber: string;
  lisensi: string;
  dibuat: string;
  provinsi: string[];
  /** [kode, nama, indeks provinsi] */
  kabupaten: [string, string, number][];
  /** [kode, nama, indeks kabupaten] */
  kecamatan: [string, string, number][];
  desa: DesaRow[];
}

interface Kecamatan {
  code: string;
  name: string;
  norm: string;
  kab: number;
  lat: number;
  lng: number;
  n: number;
}

interface Kabupaten {
  code: string;
  name: string;
  norm: string;
  prov: number;
}

interface Desa {
  code: string;
  name: string;
  norm: string;
  kec: number;
  lat: number;
  lng: number;
  zip: string;
}

interface Db {
  provinsi: string[];
  provNorm: string[];
  kabupaten: Kabupaten[];
  kecamatan: Kecamatan[];
  desa: Desa[];
}

let db: Db | null = null;

/** Huruf kecil, tanpa diakritik/tanda baca, spasi tunggal. */
function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const PREFIX = /^(kecamatan|kec|kelurahan|kel|desa|kabupaten|kab)\s+/;

function cleanQuery(s: string): string {
  return norm(s).replace(PREFIX, "").trim();
}

function load(): Db {
  if (db) return db;
  const raw = JSON.parse(gunzipSync(readFileSync(DATA)).toString("utf8")) as RawData;

  const kabupaten: Kabupaten[] = raw.kabupaten.map(([code, name, prov]) => ({
    code,
    name,
    norm: norm(name),
    prov,
  }));

  const kecamatan: Kecamatan[] = raw.kecamatan.map(([code, name, kab]) => ({
    code,
    name,
    norm: norm(name),
    kab,
    lat: 0,
    lng: 0,
    n: 0,
  }));

  const desa: Desa[] = raw.desa.map(([code, name, kec, lat, lng, zip]) => ({
    code,
    name,
    norm: norm(name),
    kec,
    lat,
    lng,
    zip,
  }));

  // Titik kecamatan = rata-rata koordinat desa/kelurahannya.
  // Sebagian kecil desa tidak punya koordinat di sumber; nanti diisi titik kecamatan.
  for (const v of desa) {
    if (!v.lat && !v.lng) continue;
    const k = kecamatan[v.kec];
    if (!k) continue;
    k.lat += v.lat;
    k.lng += v.lng;
    k.n++;
  }
  for (const k of kecamatan) {
    if (k.n) {
      k.lat /= k.n;
      k.lng /= k.n;
    }
  }

  // Kecamatan tanpa desa berkoordinat: pakai rata-rata kecamatan lain di kabupaten itu.
  const kabSum = kabupaten.map(() => ({ lat: 0, lng: 0, n: 0 }));
  for (const k of kecamatan) {
    const s = kabSum[k.kab];
    if (!s || !k.n) continue;
    s.lat += k.lat;
    s.lng += k.lng;
    s.n++;
  }
  for (const k of kecamatan) {
    if (k.n) continue;
    const s = kabSum[k.kab];
    if (s?.n) {
      k.lat = s.lat / s.n;
      k.lng = s.lng / s.n;
    }
  }

  // Isi desa tanpa koordinat dengan titik kecamatannya.
  for (const v of desa) {
    if (v.lat || v.lng) continue;
    const k = kecamatan[v.kec];
    if (k && (k.lat || k.lng)) {
      v.lat = k.lat;
      v.lng = k.lng;
    }
  }

  db = {
    provinsi: raw.provinsi,
    provNorm: raw.provinsi.map(norm),
    kabupaten,
    kecamatan,
    desa,
  };
  return db;
}

/** Apakah indeks lokal sudah tersedia (tanpa mengunduh). */
export function wilayahTersedia(): boolean {
  return existsSync(DATA);
}

export interface WilayahHit {
  code: string;
  /** 3 = kecamatan, 4 = desa/kelurahan */
  level: 3 | 4;
  name: string;
  desa?: string;
  kecamatan: string;
  kabupaten: string;
  provinsi: string;
  lat: number;
  lng: number;
  kodePos?: string;
}

export interface CariWilayah {
  /** teks bebas: nama desa/kecamatan, boleh disertai kabupaten/provinsi */
  query: string;
  /** konteks tambahan, mis. "Bogor" atau "Jawa Barat" */
  near?: string;
  /** batasi ke desa/kelurahan atau kecamatan */
  level?: "desa" | "kecamatan";
  limit?: number;
}

function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur: number[] = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Semua kata kunci cocok dengan awal salah satu kata di teks. */
function hasWords(text: string, toks: string[]): boolean {
  const words = text.split(" ");
  return toks.every((t) => words.some((w) => w.startsWith(t)));
}

function matchScore(name: string, q: string, toks: string[], hay: string): number {
  if (name === q) return 1200 - name.length;
  if (name.startsWith(q)) return 900 - name.length;
  if (hasWords(name, toks)) return 700 - name.length;
  // salah ejaan ringan: "Tanjung Priuk" vs "Tanjung Priok"
  if (q.length >= 4 && editDistance(name, q, 1) <= 1) return 650 - name.length;
  if (hasWords(hay, toks)) return 350 - name.length;
  return -1;
}

/** Cari desa/kecamatan di seluruh Indonesia dari indeks lokal. */
export function searchWilayah(opts: CariWilayah): WilayahHit[] {
  if (!db) {
    if (!existsSync(DATA)) return [];
    load();
  }
  const d = db!;
  const q = cleanQuery(opts.query);
  if (!q) return [];
  const toks = q.split(" ");
  const near = opts.near ? cleanQuery(opts.near) : "";
  const nearToks = near ? near.split(" ") : [];
  const limit = opts.limit ?? 10;

  const found: { hit: WilayahHit; score: number }[] = [];

  if (opts.level !== "kecamatan") {
    for (const v of d.desa) {
      if (!v.lat && !v.lng) continue;
      const k = d.kecamatan[v.kec];
      if (!k) continue;
      const kab = d.kabupaten[k.kab];
      if (!kab) continue;
      const prov = d.provNorm[kab.prov] ?? "";
      const ctx = `${k.norm} ${kab.norm} ${prov}`;
      if (nearToks.length && !hasWords(ctx, nearToks)) continue;
      const score = matchScore(v.norm, q, toks, `${v.norm} ${ctx}`);
      if (score < 0) continue;
      found.push({
        score,
        hit: {
          code: v.code,
          level: 4,
          name: v.name,
          desa: v.name,
          kecamatan: k.name,
          kabupaten: kab.name,
          provinsi: d.provinsi[kab.prov] ?? "",
          lat: v.lat,
          lng: v.lng,
          kodePos: v.zip || undefined,
        },
      });
    }
  }

  if (opts.level !== "desa") {
    for (const k of d.kecamatan) {
      if (!k.lat && !k.lng) continue;
      const kab = d.kabupaten[k.kab];
      if (!kab) continue;
      const prov = d.provNorm[kab.prov] ?? "";
      const ctx = `${kab.norm} ${prov}`;
      if (nearToks.length && !hasWords(ctx, nearToks)) continue;
      const score = matchScore(k.norm, q, toks, `${k.norm} ${ctx}`);
      if (score < 0) continue;
      found.push({
        score,
        hit: {
          code: k.code,
          level: 3,
          name: k.name,
          kecamatan: "",
          kabupaten: kab.name,
          provinsi: d.provinsi[kab.prov] ?? "",
          lat: Math.round(k.lat * 1e6) / 1e6,
          lng: Math.round(k.lng * 1e6) / 1e6,
        },
      });
    }
  }

  found.sort(
    (a, b) =>
      b.score - a.score ||
      a.hit.name.length - b.hit.name.length ||
      a.hit.name.localeCompare(b.hit.name, "id") ||
      b.hit.level - a.hit.level,
  );
  return found.slice(0, limit).map((x) => x.hit);
}

/** Zona waktu Indonesia menurut kode provinsi (2 digit pertama). */
export function tzWilayah(code: string): string {
  const p = code.slice(0, 2);
  if (
    ["11", "12", "13", "14", "15", "16", "17", "18", "19", "21",
     "31", "32", "33", "34", "35", "36", "61", "62"].includes(p)
  ) {
    return "Asia/Jakarta";
  }
  if (["51", "52", "53", "63", "64", "65", "71", "72", "73", "74", "75", "76"].includes(p)) {
    return "Asia/Makassar";
  }
  return "Asia/Jayapura";
}

// ------------------------------------------------------------------ sinkron

async function unduh(file: string): Promise<RawVillage[]> {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(RAW + file, {
        headers: { "User-Agent": "muslimcli/1.0 (wilayah)" },
        signal: AbortSignal.timeout(90_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as RawVillage[];
    } catch (err) {
      last = err;
    }
  }
  throw new Error(`Gagal mengunduh ${file}: ${last instanceof Error ? last.message : String(last)}`);
}

/**
 * Unduh data wilayah dari repo sumber lalu simpan indeks ringkas
 * (~2 MB gzip) di `data/wilayah-id.json.gz`.
 */
export async function syncWilayah(opts: { quiet?: boolean } = {}): Promise<{
  provinsi: number;
  kabupaten: number;
  kecamatan: number;
  desa: number;
}> {
  const log = (s: string) => {
    if (!opts.quiet) process.stderr.write(`${s}\n`);
  };

  const provinsi: string[] = [];
  const provIdx = new Map<string, number>();
  const kabupaten: [string, string, number][] = [];
  const kabIdx = new Map<string, number>();
  const kecamatan: [string, string, number][] = [];
  const kecIdx = new Map<string, number>();
  const desa: DesaRow[] = [];
  const desaIdx = new Set<string>();

  const ambilProv = (code: string, name: string): number => {
    let i = provIdx.get(code);
    if (i === undefined) {
      i = provinsi.length;
      provinsi.push(name);
      provIdx.set(code, i);
    }
    return i;
  };
  const ambilKab = (code: string, name: string, prov: number): number => {
    let i = kabIdx.get(code);
    if (i === undefined) {
      i = kabupaten.length;
      kabupaten.push([code, name, prov]);
      kabIdx.set(code, i);
    }
    return i;
  };
  const ambilKec = (code: string, name: string, kab: number): number => {
    let i = kecIdx.get(code);
    if (i === undefined) {
      i = kecamatan.length;
      kecamatan.push([code, name, kab]);
      kecIdx.set(code, i);
    }
    return i;
  };

  let selesai = 0;
  let dilewati = 0;
  for (let i = 0; i < FILES.length; i += 4) {
    const batch = FILES.slice(i, i + 4);
    const hasil = await Promise.all(batch.map((f) => unduh(f)));
    for (const rows of hasil) {
      for (const r of rows) {
        const anc = r.ancestors ?? [];
        const p = anc.find((a) => a.level === 1);
        const k = anc.find((a) => a.level === 2);
        const c = anc.find((a) => a.level === 3);
        const nama = r.name?.local?.trim();
        const lat = Number(r.geo?.lat);
        const lng = Number(r.geo?.lon);
        const punyaGeo = Number.isFinite(lat) && Number.isFinite(lng);
        const code = r.id ?? "";
        if (!nama || !code || !p?.id || !k?.id || !c?.id) {
          dilewati++;
          continue;
        }
        if (desaIdx.has(code)) continue;
        const pi = ambilProv(p.id, p.name?.local?.trim() || p.id);
        const ki = ambilKab(k.id, k.name?.local?.trim() || k.id, pi);
        const ci = ambilKec(c.id, c.name?.local?.trim() || c.id, ki);
        desa.push([
          code,
          nama,
          ci,
          punyaGeo ? Math.round(lat * 1e5) / 1e5 : 0,
          punyaGeo ? Math.round(lng * 1e5) / 1e5 : 0,
          r.zip_codes?.[0] ?? "",
        ]);
        desaIdx.add(code);
      }
      selesai++;
      log(`  ${selesai}/${FILES.length} provinsi  (${desa.length.toLocaleString("id-ID")} desa)`);
    }
  }

  const data: RawData = {
    versi: 1,
    sumber: SUMBER,
    lisensi: LISENSI,
    dibuat: new Date().toISOString().slice(0, 10),
    provinsi,
    kabupaten,
    kecamatan,
    desa,
  };

  if (dilewati) log(`  ${dilewati} entri dilewati karena data sumber tidak lengkap`);

  mkdirSync(dirname(DATA), { recursive: true });
  writeFileSync(DATA, gzipSync(Buffer.from(JSON.stringify(data)), { level: 9 }));
  db = null;

  return {
    provinsi: provinsi.length,
    kabupaten: kabupaten.length,
    kecamatan: kecamatan.length,
    desa: desa.length,
  };
}

/** Muat indeks kalau filenya ada. */
export function muatWilayah(): boolean {
  if (!existsSync(DATA)) return false;
  load();
  return true;
}

// ------------------------------------------------------------------ CLI

const USAGE = `Indeks wilayah Indonesia (desa/kecamatan + koordinat)

pemakaian:
  npx tsx wilayah.ts sync                 unduh/segarkan data (sekali, ±100 MB)
  npx tsx wilayah.ts cari NAMA [opsi]

opsi cari:
  --kecamatan        cari kecamatan saja
  --desa             cari desa/kelurahan saja
  --dekat KONTEKS    batasi, mis. --dekat Bogor / "Jawa Barat"
  --limit N          jumlah hasil (default 10)
  --json             keluarkan JSON

contoh:
  npx tsx wilayah.ts cari Cibiru --dekat Bandung
  npx tsx wilayah.ts cari Sukamaju --dekat Bogor --limit 5
  npx tsx wilayah.ts cari Cilandak --kecamatan
`;

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      sync: { type: "boolean", default: false },
      kecamatan: { type: "boolean", default: false },
      desa: { type: "boolean", default: false },
      dekat: { type: "string" },
      limit: { type: "string", default: "10" },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help || (!values.sync && positionals.length === 0)) {
    console.log(USAGE);
    return;
  }

  if (values.sync || positionals[0] === "sync") {
    console.log("Mengunduh data wilayah Indonesia (sekali saja)...");
    const n = await syncWilayah();
    console.log(
      `Selesai: ${n.provinsi} provinsi, ${n.kabupaten} kabupaten/kota, ` +
        `${n.kecamatan.toLocaleString("id-ID")} kecamatan, ` +
        `${n.desa.toLocaleString("id-ID")} desa/kelurahan.`,
    );
    console.log(`Disimpan: ${DATA}`);
    return;
  }

  let q = positionals.join(" ");
  if (positionals[0] === "cari") q = positionals.slice(1).join(" ");
  if (!q) {
    console.log(USAGE);
    return;
  }

  if (!muatWilayah()) {
    console.log("Data belum ada. Jalankan dulu: npx tsx wilayah.ts sync");
    process.exitCode = 1;
    return;
  }

  const level = values.kecamatan ? "kecamatan" : values.desa ? "desa" : undefined;
  const hits = searchWilayah({
    query: q,
    near: values.dekat,
    level,
    limit: Number(values.limit) || 10,
  });

  if (values.json) {
    console.log(JSON.stringify(hits, null, 2));
    return;
  }
  if (!hits.length) {
    console.log(`Tidak ada hasil untuk "${q}".`);
    return;
  }
  hits.forEach((h, i) => {
    const ket = h.level === 4 ? `${h.kecamatan}, ${h.kabupaten}` : h.kabupaten;
    console.log(
      `  ${String(i + 1).padStart(2)}. ${h.lat}, ${h.lng}  ` +
        `${h.desa ?? h.name}, ${ket}, ${h.provinsi}  [${h.code}]`,
    );
  });
}

if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
