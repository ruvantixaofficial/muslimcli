#!/usr/bin/env -S npx tsx
/**
 * Endpoint Muslim Daily lain: lokasi IP, profil tamu, Al-Quran, Asmaul Husna,
 * panduan sholat, dan deeplink. Tanpa HP, tanpa login.
 *
 * Contoh:
 *   npx tsx muslim.ts geo
 *   npx tsx muslim.ts user
 *   npx tsx muslim.ts readers
 *   npx tsx muslim.ts audio --surah 112 --reader 1
 *   npx tsx muslim.ts surah 112
 *   npx tsx muslim.ts surah 36 --lang en
 *   npx tsx muslim.ts links --lang id
 *   npx tsx muslim.ts names
 *   npx tsx muslim.ts pray --lang id
 *   npx tsx muslim.ts deeplink
 *
 * Teks Quran dibaca dari dalam APK (assets/id.zip, assets/en.zip) sehingga
 * tidak butuh jaringan. Pakai `--cdn` untuk mengunduh dari server.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { inflateRawSync } from "node:zlib";
import {
  API, APP_ID, APP_VERSION, LOC_HOST, TOKEN_HOST, UA,
  cacheDirectory, clearCache, configureHttp, describeReply, httpOffline,
  getToken, httpJson, placeLabel, prayerTimes, searchPlaces, timezoneFor, type ApiReply,
} from "./prayer.ts";
import { httpJsonAny } from "./net.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const APK = join(HERE, "muslim-daily-5-1-8-1-mcd.apk");
const CDN = "https://zj-s.dalyfeds.com";
const PB = "https://pb.dalyfeds.com";

const SURAH_ID = [
  "", "Al-Fatihah", "Al-Baqarah", "Ali Imran", "An-Nisa", "Al-Ma'idah", "Al-An'am",
  "Al-A'raf", "Al-Anfal", "At-Taubah", "Yunus", "Hud", "Yusuf", "Ar-Ra'd", "Ibrahim",
  "Al-Hijr", "An-Nahl", "Al-Isra", "Al-Kahf", "Maryam", "Ta-Ha", "Al-Anbiya", "Al-Hajj",
  "Al-Mu'minun", "An-Nur", "Al-Furqan", "Asy-Syu'ara", "An-Naml", "Al-Qasas",
  "Al-Ankabut", "Ar-Rum", "Luqman", "As-Sajdah", "Al-Ahzab", "Saba", "Fatir", "Ya-Sin",
  "As-Saffat", "Sad", "Az-Zumar", "Ghafir", "Fussilat", "Asy-Syura", "Az-Zukhruf",
  "Ad-Dukhan", "Al-Jasiyah", "Al-Ahqaf", "Muhammad", "Al-Fath", "Al-Hujurat", "Qaf",
  "Az-Zariyat", "At-Tur", "An-Najm", "Al-Qamar", "Ar-Rahman", "Al-Waqi'ah", "Al-Hadid",
  "Al-Mujadilah", "Al-Hasyr", "Al-Mumtahanah", "As-Saff", "Al-Jumu'ah", "Al-Munafiqun",
  "At-Tagabun", "At-Talaq", "At-Tahrim", "Al-Mulk", "Al-Qalam", "Al-Haqqah", "Al-Ma'arij",
  "Nuh", "Al-Jinn", "Al-Muzzammil", "Al-Mudassir", "Al-Qiyamah", "Al-Insan", "Al-Mursalat",
  "An-Naba", "An-Nazi'at", "Abasa", "At-Takwir", "Al-Infitar", "Al-Mutaffifin",
  "Al-Insyiqaq", "Al-Buruj", "At-Tariq", "Al-A'la", "Al-Gasyiyah", "Al-Fajr", "Al-Balad",
  "Asy-Syams", "Al-Lail", "Ad-Duha", "Asy-Syarh", "At-Tin", "Al-'Alaq", "Al-Qadr",
  "Al-Bayyinah", "Az-Zalzalah", "Al-'Adiyat", "Al-Qari'ah", "At-Takasur", "Al-'Asr",
  "Al-Humazah", "Al-Fil", "Quraisy", "Al-Ma'un", "Al-Kausar", "Al-Kafirun", "An-Nasr",
  "Al-Lahab", "Al-Ikhlas", "Al-Falaq", "An-Nas",
];

const pad = (s: string | number, n: number): string => String(s ?? "").padEnd(n);

/** Isi APK dibaca sekali per proses (dipakai Quran, dzikir, kalender). */
let apkCache: Buffer | undefined;
function apk(): Buffer {
  return (apkCache ??= readFileSync(APK));
}

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Terima nomor (112) atau nama (al-ikhlas, ikhlas). */
function resolveSurah(input: string | undefined, def = 1): number {
  if (!input) return def;
  const n = Number(input);
  if (Number.isInteger(n) && n >= 1 && n <= 114) return n;
  const q = norm(input);
  if (!q) return def;
  const exact = SURAH_ID.findIndex((s, i) => i > 0 && norm(s) === q);
  if (exact > 0) return exact;
  const hits = SURAH_ID.map((s, i) => ({ s, i })).filter((x) => x.i > 0 && norm(x.s).includes(q));
  if (hits.length === 1) return hits[0].i;
  if (hits.length > 1) {
    fail(`'${input}' cocok dengan beberapa surat: ${hits.map((h) => `${h.i} ${h.s}`).join(", ")}`);
  }
  fail(`Surat '${input}' tidak dikenal. Pakai nomor 1-114 atau nama, mis. 112 / al-ikhlas.`);
}

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

function common(beyla = randomUUID()): Record<string, string> {
  return {
    app_id: APP_ID,
    app_version: APP_VERSION,
    os_type: "1",
    os_version: "33",
    api_version: "2",
    beyla_id: beyla,
    country: "ID",
    nation: "ID",
    net: "WIFI",
    locale: "in_ID",
    release_channel: "googleplay",
    screen_width: "1080",
    screen_height: "2400",
    device_model: "Pixel 6",
    manufacturer: "Google",
  };
}

/** GET endpoint RMI dengan token tamu sebagai query `identity_id`. */
async function apiGet(path: string, extra: Record<string, string> = {}): Promise<ApiReply> {
  const token = await getToken();
  const params = new URLSearchParams({ ...common(), ...extra, identity_id: token, user_id: token });
  const [status, json] = await httpJson(`${API}${path}?${params}`);
  if (status !== 200 || (json.result_code ?? 200) !== 200) {
    fail(`${path} gagal: HTTP ${status}; ${describeReply(json)}`);
  }
  return json;
}

async function apiPost(path: string, host = TOKEN_HOST): Promise<ApiReply> {
  const token = await getToken();
  const [status, json] = await httpJson(`${host}${path}`, { ...common(), identity_id: token, user_id: token });
  if (status !== 200 || (json.result_code ?? 200) !== 200) {
    fail(`${path} gagal: HTTP ${status}; ${describeReply(json)}`);
  }
  return json;
}

async function fetchJson(url: string): Promise<any> {
  const [status, data] = await httpJsonAny(url, { ttlMs: 7 * 86_400_000 });
  if (status !== 200 || data === null || data === undefined) {
    fail(`${url} gagal: HTTP ${status}; ${describeReply(data)}`);
  }
  return data;
}

// ------------------------------------------------------------------ zip

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  offset: number;
}

/** Baca satu entri dari zip (Buffer) tanpa dependensi. Mendukung stored & deflate. */
function readZipEntry(zip: Buffer, wanted: string): Buffer {
  let eocd = -1;
  const stop = Math.max(0, zip.length - 65_557);
  for (let i = zip.length - 22; i >= stop; i--) {
    if (zip.readUInt32LE(i) === 0x0605_4b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) fail("Bukan file zip yang valid.");

  const total = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  for (let i = 0; i < total; i++) {
    if (zip.readUInt32LE(p) !== 0x0201_4b50) break;
    const method = zip.readUInt16LE(p + 10);
    const compressedSize = zip.readUInt32LE(p + 20);
    const size = zip.readUInt32LE(p + 24);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    const offset = zip.readUInt32LE(p + 42);
    const name = zip.toString("utf8", p + 46, p + 46 + nameLen);
    if (name === wanted) {
      const entry: ZipEntry = { name, method, compressedSize, size, offset };
      return extractZipEntry(zip, entry);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  fail(`Entri '${wanted}' tidak ada di dalam zip.`);
}

function extractZipEntry(zip: Buffer, e: ZipEntry): Buffer {
  if (zip.readUInt32LE(e.offset) !== 0x0403_4b50) fail(`Header zip rusak: ${e.name}`);
  const nameLen = zip.readUInt16LE(e.offset + 26);
  const extraLen = zip.readUInt16LE(e.offset + 28);
  const start = e.offset + 30 + nameLen + extraLen;
  const raw = zip.subarray(start, start + e.compressedSize);
  if (e.method === 0) return Buffer.from(raw);
  if (e.method === 8) return inflateRawSync(raw);
  fail(`Metode kompresi zip ${e.method} belum didukung.`);
}

// ------------------------------------------------------------------ xml

function unescapeXml(s: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (all, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : all;
    }
    return named[code] ?? all;
  });
}

interface Verse {
  verse: number;
  arabic: string;
  translations: { author: string; text: string }[];
}

function parseSurahXml(xml: string): Verse[] {
  const out: Verse[] = [];
  for (const m of xml.matchAll(/<verse>([\s\S]*?)<\/verse>/g)) {
    const body = m[1];
    const tag = (name: string): string => {
      const hit = body.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
      return hit ? unescapeXml(hit[1].trim()) : "";
    };
    const translations: { author: string; text: string }[] = [];
    for (const t of body.matchAll(/<translation>([\s\S]*?)<\/translation>/g)) {
      const author = t[1].match(/<author>([\s\S]*?)<\/author>/)?.[1] ?? "";
      const text = t[1].match(/<text>([\s\S]*?)<\/text>/)?.[1] ?? "";
      translations.push({ author: unescapeXml(author.trim()), text: unescapeXml(text.trim()) });
    }
    out.push({ verse: Number(tag("verseId")), arabic: tag("textIndopak"), translations });
  }
  return out;
}

async function loadSurahXml(surah: number, lang: string, cdn: boolean): Promise<string> {
  if (!cdn && lang !== "id" && lang !== "en") {
    fail(`APK hanya berisi bahasa id dan en. Untuk '${lang}' pakai --cdn.`);
  }
  if (cdn) {
    if (httpOffline()) fail("--cdn butuh internet; lepaskan --offline atau baca dari APK (tanpa --cdn).");
    const links = await apiGet("/muslim/quran/links");
    const hit = (links.data?.download_urls ?? []).find((d: any) => d.language === lang);
    if (!hit) fail(`Bahasa '${lang}' tidak tersedia. Coba --lang id atau en.`);
    const res = await fetch(hit.url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) fail(`Unduh ${hit.url} gagal: HTTP ${res.status}`);
    return readZipEntry(Buffer.from(await res.arrayBuffer()), `${surah}.xml`).toString("utf8");
  }
  const outer = apk();
  const inner = readZipEntry(outer, lang === "en" ? "assets/en.zip" : "assets/id.zip");
  return readZipEntry(inner, `${surah}.xml`).toString("utf8");
}

// ------------------------------------------------------------------ perintah

async function cmdGeo(json: boolean): Promise<void> {
  const [status, reply] = await httpJson(
    `${LOC_HOST}/location/ip2geo?` + new URLSearchParams({ ...common(), api_version: "1" }),
  );
  const d = reply.data;
  if (status !== 200 || !d) fail(`ip2geo gagal: HTTP ${status} ${JSON.stringify(reply)}`);
  if (json) {
    console.log(JSON.stringify(reply, null, 2));
    return;
  }
  console.log("Lokasi dari IP");
  console.log(`  negara   ${d.country?.name ?? "-"} (${d.country?.code ?? "-"})`);
  console.log(`  provinsi ${d.province?.name || "-"}`);
  console.log(`  kota     ${d.city || "-"}`);
  console.log(`  koordinat ${d.coordinate?.lat}, ${d.coordinate?.lng}`);
  console.log("\nPakai: npx tsx prayer.ts --auto");
}

async function cmdUser(json: boolean): Promise<void> {
  const reply = await apiPost("/user/info/v2/get");
  if (json) {
    console.log(JSON.stringify(reply, null, 2));
    return;
  }
  const d = reply.data ?? {};
  console.log("Profil tamu");
  for (const [k, v] of Object.entries(d)) console.log(`  ${pad(k, 12)} ${String(v)}`);
  console.log("\nTidak ada email/telepon: akun tamu hanya punya id & nama panggilan.");
}

async function cmdReaders(json: boolean): Promise<void> {
  const reply = await apiGet("/muslim/quran/readers");
  const readers: any[] = reply.data?.readers ?? [];
  if (json) {
    console.log(JSON.stringify(reply, null, 2));
    return;
  }
  console.log(`${readers.length} qari\n`);
  for (const r of readers) {
    console.log(`  ${pad(r.reader_name ?? "-", 30)} ${r.reader_id}`);
  }
  console.log('\nContoh: npx tsx muslim.ts audio --surah 112 --reader 1');
}

async function cmdAudio(opts: Record<string, string | boolean | undefined>): Promise<void> {
  const surah = opts.surah ? resolveSurah(String(opts.surah)) : 1;
  const reader = (opts.reader as string) ?? "1";
  const reply = await apiGet("/muslim/quran/audio", {
    chapter_id: String(surah),
    reader_id: reader,
  });
  const audio = reply.data?.audio;
  if (opts.json) {
    console.log(JSON.stringify(reply, null, 2));
    return;
  }
  if (!audio?.verses?.length) {
    console.log(`Tidak ada audio untuk surat ${surah} qari '${reader}'.`);
    console.log("Coba: npx tsx muslim.ts readers");
    return;
  }
  console.log(`Surat ${surah} ${SURAH_ID[surah] ?? ""} - qari ${reader}`);
  console.log(`total ${(audio.chapter_duration / 1000).toFixed(1)} detik, ${audio.verses.length} ayat\n`);
  console.log(pad("Ayat", 6) + pad("Detik", 8) + pad("KB", 8) + "URL");
  for (const v of audio.verses) {
    console.log(
      pad(v.verse_id, 6) + pad((v.duration / 1000).toFixed(1), 8) +
        pad(Math.round((v.file_size ?? 0) / 1024), 8) + v.url,
    );
  }
}

async function cmdSurah(opts: Record<string, string | boolean | undefined>): Promise<void> {
  if (!opts.surah) {
    console.log("114 surat Al-Quran\n");
    for (let i = 1; i <= 114; i++) console.log(`  ${String(i).padStart(3)}  ${SURAH_ID[i]}`);
    console.log('\nContoh: npx tsx muslim.ts surah 112   atau   npx tsx muslim.ts surah "al-ikhlas"');
    return;
  }
  const surah = resolveSurah(String(opts.surah));
  const lang = (opts.lang as string) ?? "id";
  const xml = await loadSurahXml(surah, lang, Boolean(opts.cdn));
  const verses = parseSurahXml(xml);
  if (opts.json) {
    console.log(JSON.stringify({ surah, name: SURAH_ID[surah], lang, verses }, null, 2));
    return;
  }
  console.log(`Surat ${surah} - ${SURAH_ID[surah] ?? "?"} (${verses.length} ayat, bahasa ${lang})\n`);
  for (const v of verses) {
    console.log(`${v.verse}. ${v.arabic}`);
    for (const t of v.translations) {
      const who = t.author ? ` [${t.author}]` : "";
      console.log(`   ${t.text}${who}`);
    }
    console.log("");
  }
  if (!opts.cdn) console.log(`Sumber: assets/${lang}.zip di dalam APK (tanpa internet).`);
}

async function cmdLinks(opts: Record<string, string | boolean | undefined>): Promise<void> {
  const reply = await apiGet("/muslim/quran/links");
  const urls: any[] = reply.data?.download_urls ?? [];
  if (opts.json) {
    console.log(JSON.stringify(reply, null, 2));
    return;
  }
  const lang = opts.lang as string | undefined;
  const rows = lang ? urls.filter((u) => u.language === lang) : urls;
  if (!rows.length) fail(`Bahasa '${lang}' tidak ada. Tersedia: ${urls.map((u) => u.language).join(", ")}`);
  for (const u of rows) console.log(`  ${pad(u.language, 5)} ${u.url}`);
}

async function cmdNames(opts: Record<string, string | boolean | undefined>): Promise<void> {
  const names: any[] = await fetchJson(`${CDN}/muslim/names/names.json`);
  if (opts.json) {
    console.log(JSON.stringify(names, null, 2));
    return;
  }
  const ordered = [...names].sort((a, b) => (a.serial_no ?? 0) - (b.serial_no ?? 0));
  console.log(`Asmaul Husna - ${ordered.length} nama\n`);
  for (const n of ordered) {
    console.log(`  ${pad(n.serial_no ?? "-", 4)} ${pad(n.name_simple ?? "-", 20)} ${n.name ?? ""}`);
  }
  console.log("\nGambar/audio tiap nama: pakai --json (kolom name_arabic berisi URL gambar).");
}

async function cmdPray(opts: Record<string, string | boolean | undefined>): Promise<void> {
  const lang = (opts.lang as string) ?? "id";
  const links = await apiGet("/muslim/nameandpray/links");
  const hit = (links.data?.pray_urls ?? []).find((p: any) => p.language === lang);
  if (!hit) {
    const avail = (links.data?.pray_urls ?? []).map((p: any) => p.language).join(", ");
    fail(`Bahasa '${lang}' tidak ada. Tersedia: ${avail}`);
  }
  const data: any[] = await fetchJson(hit.url);
  if (opts.json) {
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  console.log(`Panduan sholat & doa (${lang}) - ${data.length} kategori\n`);
  for (const cat of data) {
    console.log(`  ${pad(cat.category_no ?? "-", 4)} ${cat.category_name}  (${cat.chapter_count} bab)`);
    for (const ch of (cat.chapters ?? []).slice(0, 5)) {
      console.log(`        - ${ch.chapter_name ?? ch.title ?? ch.name ?? ""}`);
    }
    if ((cat.chapters ?? []).length > 5) console.log(`        ... ${cat.chapters.length - 5} lagi`);
  }
}

async function cmdDeeplink(json: boolean): Promise<void> {
  const url = `${PB}/mi/deeplink/get?${new URLSearchParams({ pkg_name: "com.muslim.app" })}`;
  const reply = await fetchJson(url);
  if (json) {
    console.log(JSON.stringify(reply, null, 2));
    return;
  }
  const link = reply.data?.detail?.deeplink ?? "-";
  console.log("Deeplink Play Store/Market");
  console.log(`  ${link}`);
}

// ------------------------------------------------------------------ dzikir

interface AthkarItem {
  audio_url: string;
  period: "Morning" | "Evening";
  order: number;
  content_ar: string;
  read_times: number;
  content_en: string;
  content_id: string;
  desc: string;
  title: string;
  duration: number;
}

const PERIOD_ID: Record<string, string> = { Morning: "Pagi", Evening: "Sore" };

let athkarCache: AthkarItem[] | undefined;
function loadAthkar(): AthkarItem[] {
  if (!athkarCache) {
    const raw = readZipEntry(apk(), "assets/athkar/athkar.json").toString("utf8");
    athkarCache = (JSON.parse(raw) as AthkarItem[]).sort((a, b) => a.order - b.order);
  }
  return athkarCache;
}

function showAthkar(item: AthkarItem, index: number, total: number, lang: string): void {
  const period = PERIOD_ID[item.period] ?? item.period;
  console.log(`\nDzikir ${period} - ${item.title}  (${index}/${total}, dibaca ${item.read_times}x)\n`);
  console.log(item.content_ar.trim());
  const translit = lang === "en" ? item.content_en : lang === "ar" ? "" : item.content_id;
  if (translit) console.log(`\nTransliterasi (${lang.toUpperCase()}):\n${translit.trim()}`);
  if (item.desc.trim()) console.log(`\nKeutamaan:\n${item.desc.trim()}`);
  console.log(`\nAudio (${Math.round(item.duration / 1000)} dtk): ${item.audio_url}`);
}

async function cmdDzikir(opts: Record<string, string | boolean | undefined>): Promise<void> {
  const raw = String(opts.period ?? "all").toLowerCase();
  const period = ["pagi", "morning"].includes(raw)
    ? "Morning"
    : ["sore", "evening"].includes(raw)
      ? "Evening"
      : "all";
  const items = loadAthkar().filter((x) => period === "all" || x.period === period);

  if (opts.json) {
    console.log(JSON.stringify(items, null, 2));
    return;
  }

  const lang = String(opts.lang ?? "id");
  if (opts.nomor !== undefined) {
    const n = Number(opts.nomor);
    if (!Number.isInteger(n) || n < 1 || n > items.length) fail(`Nomor dzikir harus 1-${items.length}`);
    showAthkar(items[n - 1], n, items.length, lang);
    return;
  }

  let current = "";
  items.forEach((x, i) => {
    if (x.period !== current) {
      current = x.period;
      console.log(`\nDzikir ${PERIOD_ID[x.period] ?? x.period} (${items.filter((y) => y.period === x.period).length})`);
    }
    console.log(`  ${String(i + 1).padStart(3)}. ${x.title}  dibaca ${x.read_times}x`);
  });
  console.log("\nBuka isi: npx tsx muslim.ts dzikir --nomor 1   (bisa tambah --period pagi|sore)");
}

// ------------------------------------------------------------------ kalender

interface HolidayName {
  id: number;
  name: Record<string, string>;
}

interface HolidayEvent {
  timestamp: number;
  wiki_url: string;
  festival_id: number;
}

interface HolidayYear {
  year: number;
  festival: HolidayEvent[];
}

let holidayCache: { names: Map<number, HolidayName>; years: HolidayYear[] } | undefined;
function loadHolidays(): { names: Map<number, HolidayName>; years: HolidayYear[] } {
  if (!holidayCache) {
    const raw = JSON.parse(readZipEntry(apk(), "assets/holidays.json").toString("utf8"));
    holidayCache = {
      names: new Map((raw.festival_names as HolidayName[]).map((n) => [n.id, n])),
      years: (raw.festival_year as HolidayYear[]).sort((a, b) => a.year - b.year),
    };
  }
  return holidayCache;
}

function festivalName(names: Map<number, HolidayName>, id: number, lang: string): string {
  const entry = names.get(id);
  if (!entry) return `Festival ${id}`;
  const keys = lang === "id" ? ["text_id", "text_ms", "text_en"] : [`text_${lang}`, "text_en"];
  for (const key of keys) if (entry.name[key]) return entry.name[key];
  return `Festival ${id}`;
}

const DATE_FMT = new Intl.DateTimeFormat("id-ID", {
  weekday: "short",
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

interface HolidayRow {
  date: string;
  timestamp: number;
  festival_id: number;
  name: string;
  wiki_url: string;
}

function holidayRows(events: HolidayEvent[], names: Map<number, HolidayName>, lang: string): HolidayRow[] {
  return events
    .map((e) => ({
      date: new Date(e.timestamp * 1000).toISOString().slice(0, 10),
      timestamp: e.timestamp,
      festival_id: e.festival_id,
      name: festivalName(names, e.festival_id, lang),
      wiki_url: e.wiki_url,
    }))
    .sort((a, b) => a.timestamp - b.timestamp);
}

async function cmdCalendar(opts: Record<string, string | boolean | undefined>): Promise<void> {
  const { names, years } = loadHolidays();
  const lang = String(opts.lang ?? "id");

  if (opts.json) {
    console.log(JSON.stringify(years, null, 2));
    return;
  }

  if (opts.next) {
    const now = Date.now();
    const upcoming = years
      .flatMap((y) => holidayRows(y.festival, names, lang))
      .filter((e) => e.timestamp * 1000 >= now)
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(0, 6);
    console.log("Hari besar Islam berikutnya\n");
    for (const e of upcoming) console.log(`  ${pad(DATE_FMT.format(new Date(e.timestamp * 1000)), 18)} ${e.name}`);
    return;
  }

  if (opts.all) {
    for (const y of years) {
      console.log(`\n${y.year}`);
      for (const e of holidayRows(y.festival, names, lang)) {
        console.log(`  ${pad(DATE_FMT.format(new Date(e.timestamp * 1000)), 18)} ${e.name}`);
      }
    }
    return;
  }

  const year = Number(opts.year ?? new Date().getUTCFullYear());
  const hit = years.find((y) => y.year === year);
  if (!hit) fail(`Tahun ${year} tidak ada. Tersedia: ${years.map((y) => y.year).join(", ")}`);

  console.log(`Hari besar Islam ${year}\n`);
  const today = new Date().toISOString().slice(0, 10);
  for (const e of holidayRows(hit.festival, names, lang)) {
    const mark = e.date === today ? "  *" : "";
    console.log(`  ${pad(DATE_FMT.format(new Date(e.timestamp * 1000)), 18)} ${e.name}${mark}`);
  }
  console.log("\nSumber: assets/holidays.json di APK (2016-2028). Pakai --next untuk yang akan datang.");
}

// ------------------------------------------------------------------ interaktif

type Ask = (q: string, def?: string) => Promise<string>;

async function askPick(ask: Ask, max: number, label = "Pilih"): Promise<number> {
  const a = await ask(`${label} [1-${max}]: `);
  const n = Number(a);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`Masukkan angka 1-${max}.`);
  return n;
}

async function askSurah(ask: Ask): Promise<number | undefined> {
  const q = await ask("Cari surat (nomor/nama, kosong = semua): ");
  let hits: { no: number; name: string }[];
  if (!q) {
    hits = Array.from({ length: 114 }, (_, i) => ({ no: i + 1, name: SURAH_ID[i + 1] }));
  } else {
    const n = Number(q);
    if (Number.isInteger(n) && n >= 1 && n <= 114) return n;
    const k = norm(q);
    hits = SURAH_ID.map((s, i) => ({ no: i, name: s })).filter((x) => x.no > 0 && norm(x.name).includes(k));
  }
  if (!hits.length) {
    console.log("Tidak ada surat yang cocok.");
    return undefined;
  }
  for (const h of hits) console.log(`  ${String(h.no).padStart(3)}  ${h.name}`);
  if (hits.length === 1) return hits[0].no;
  return hits[(await askPick(ask, hits.length, "Surat")) - 1].no;
}

async function availableLangs(): Promise<{ lang: string; cdn: boolean }[]> {
  const langs = [
    { lang: "id", cdn: false },
    { lang: "en", cdn: false },
  ];
  try {
    const token = await getToken();
    const params = new URLSearchParams({ ...common(), identity_id: token, user_id: token });
    const [status, reply] = await httpJson(`${API}/muslim/quran/links?${params}`);
    if (status === 200) {
      const seen = new Set(langs.map((l) => l.lang));
      for (const u of reply.data?.download_urls ?? []) {
        if (!seen.has(u.language)) {
          langs.push({ lang: u.language, cdn: true });
          seen.add(u.language);
        }
      }
    }
  } catch {
    // jaringan bermasalah: tetap tawarkan id/en (offline)
  }
  return langs;
}

async function askLang(ask: Ask): Promise<{ lang: string; cdn: boolean }> {
  const langs = await availableLangs();
  langs.forEach((l, i) => console.log(`  ${i + 1}) ${l.lang}${l.cdn ? " (server)" : " (offline)"}`));
  return langs[(await askPick(ask, langs.length, "Bahasa")) - 1];
}

function printPrayer(res: Awaited<ReturnType<typeof prayerTimes>>): void {
  const where = placeLabel(res.place) || res.place.name;
  console.log(`\n${where} (${res.time_zone}) - ${res.times.length} hari\n`);
  console.log(
    pad("Tanggal", 13) + pad("Hijriah", 11) + pad("Fajr", 7) + pad("Dzuhur", 8) +
      pad("Ashar", 7) + pad("Maghrib", 9) + "Isya",
  );
  for (const t of res.times) {
    const d = new Date(t.date_world_timestamp).toISOString().slice(0, 10);
    console.log(
      pad(d, 13) + pad(t.date_islamic, 11) + pad(t.fajr, 7) + pad(t.dhuhr, 8) +
        pad(t.asr, 7) + pad(t.maghrib, 9) + t.isha,
    );
  }
}

interface Prompter {
  ask: Ask;
  close: () => void;
}

/**
 * Pembaca baris yang aman untuk pipa maupun terminal.
 * readline bawaan menutup diri saat input habis; di sini baris yang sudah
 * masuk tetap dikonsumsi satu per satu sebelum dianggap selesai.
 */
function createPrompter(): Prompter {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const queue: string[] = [];
  const waiters: ((s: string) => void)[] = [];
  let ended = false;

  rl.on("line", (line) => {
    const w = waiters.shift();
    if (w) w(line);
    else queue.push(line);
  });
  rl.on("close", () => {
    ended = true;
    while (waiters.length) waiters.shift()?.("");
  });

  const ask: Ask = (q, def = "") => {
    process.stdout.write(q);
    const next = (): Promise<string> => {
      if (queue.length) return Promise.resolve(queue.shift()!);
      if (ended) return Promise.resolve("");
      return new Promise((resolve) => waiters.push(resolve));
    };
    return next().then((a) => a.trim() || def);
  };

  return { ask, close: () => rl.close() };
}

async function interactive(): Promise<void> {
  const ui = createPrompter();
  const { ask } = ui;
  try {
    for (;;) {
      console.log(`
Muslim Daily CLI
  1) Jadwal sholat
  2) Baca surat Al-Quran
  3) Audio surat per ayat
  4) Dzikir pagi/sore
  5) Kalender hari besar
  6) Asmaul Husna
  7) Panduan sholat & doa
  8) Lokasi dari IP
  9) Profil tamu
 10) Deeplink Play Store
  0) Keluar`);
      const choice = (await ask("Pilih: ")).toLowerCase();
      if (choice === "" || choice === "0" || choice === "q" || choice === "keluar") break;

      try {
        switch (choice) {
        case "1": {
          console.log("  1) Kota   2) Desa/kecamatan   3) Deteksi dari IP");
          const mode = (await ask("Pilih [1]: ", "1")) || "1";
          const days = Number(await ask("Jumlah hari [3]: ", "3")) || 3;

          if (mode === "2") {
            const nama = await ask("Nama desa/kecamatan: ");
            if (!nama) break;
            const jenis = (await ask("Cari (desa/kecamatan) [desa]: ", "desa")).toLowerCase();
            const level = jenis.startsWith("kec") ? "kecamatan" : "desa";
            const dekat = await ask("Kabupaten/kota (opsional): ");
            const cands = await searchPlaces(nama, dekat || undefined, level);
            if (!cands.length) {
              console.log(`Tidak ditemukan: ${nama}. Coba tulis lebih lengkap.`);
              break;
            }
            cands.forEach((c, i) => {
              const kode = c.code ? `  [${c.code}]` : "";
              console.log(`  ${String(i + 1).padStart(2)}. ${placeLabel(c)}${kode}`);
            });
            const n = Number(await ask(`Pilih [1]: `, "1")) || 1;
            const p = cands[Math.min(Math.max(n, 1), cands.length) - 1];
            const tz = p.tz ?? (await timezoneFor(p.lat, p.lng));
            printPrayer(
              await prayerTimes({
                lat: p.lat,
                lng: p.lng,
                label: placeLabel(p),
                tz,
                days,
              }),
            );
            break;
          }

          const city = mode === "3" ? "" : await ask("Kota (kosong = deteksi dari IP): ");
          printPrayer(await prayerTimes(city ? { city, days } : { auto: true, days }));
          break;
        }
        case "2": {
          const surah = await askSurah(ask);
          if (surah) {
            const l = await askLang(ask);
            await cmdSurah({ surah: String(surah), lang: l.lang, cdn: l.cdn });
          }
          break;
        }
        case "3": {
          const surah = await askSurah(ask);
          if (!surah) break;
          const readers: any[] = (await apiGet("/muslim/quran/readers")).data?.readers ?? [];
          readers.forEach((r, i) => console.log(`  ${String(i + 1).padStart(3)}. ${r.reader_name}`));
          const n = await askPick(ask, readers.length, "Qari");
          await cmdAudio({ surah: String(surah), reader: String(readers[n - 1].reader_id) });
          break;
        }
        case "4": {
          const items = loadAthkar();
          let current = "";
          items.forEach((x, i) => {
            if (x.period !== current) {
              current = x.period;
              console.log(`\nDzikir ${PERIOD_ID[x.period]}`);
            }
            console.log(`  ${String(i + 1).padStart(3)}. ${x.title}  dibaca ${x.read_times}x`);
          });
          const n = await askPick(ask, items.length, "Nomor dzikir");
          const lang = await ask("Transliterasi (id/en/ar) [id]: ", "id");
          showAthkar(items[n - 1], n, items.length, lang);
          break;
        }
        case "5": {
          const now = String(new Date().getUTCFullYear());
          await cmdCalendar({ year: await ask(`Tahun [${now}]: `, now) });
          break;
        }
        case "6":
          await cmdNames({});
          break;
        case "7": {
          const lang = await ask("Bahasa (id/en/ms/ar) [id]: ", "id");
          await cmdPray({ lang });
          break;
        }
        case "8":
          await cmdGeo(false);
          break;
        case "9":
          await cmdUser(false);
          break;
        case "10":
          await cmdDeeplink(false);
          break;
        default:
          console.log("Pilihan tidak dikenal.");
        }
      } catch (err) {
        console.log(`\nError: ${err instanceof Error ? err.message : String(err)}`);
      }
      await ask("\nEnter untuk kembali ke menu...");
    }
  } finally {
    ui.close();
  }
}

const USAGE = `Endpoint Muslim Daily lain (tanpa HP/login)

pemakaian: npx tsx muslim.ts <perintah> [opsi]
           npx tsx muslim.ts menu          (mode interaktif)

  menu                pilih menu interaktif (surat, bahasa, qari, dzikir, ...)
  geo                 lokasi perkiraan dari IP (dipakai oleh prayer.ts --auto)
  user                profil tamu
  readers             daftar qari Al-Quran
  audio               daftar audio per ayat
      --surah N|NAMA    surat (default 1)
      --reader ID       id/nama qari (default 1)
  surah [N|NAMA]      teks surat + terjemahan (tanpa arg = daftar 114 surat)
      --lang id|en      bahasa (default id; bahasa lain pakai --cdn)
      --cdn             ambil dari server, bukan dari APK
  links               URL unduhan Quran per bahasa
      --lang KODE       filter bahasa
  dzikir              dzikir pagi & sore (dari APK)
      --period pagi|sore|semua
      --nomor N         tampilkan satu dzikir
      --lang id|en|ar   transliterasi (default id; ar = hanya Arab)
  kalender            kalender hari besar Islam
      --year N          tahun 2016-2028 (default tahun ini)
      --next            hari besar berikutnya
      --all             semua tahun
      --lang id|en|ms|ar
  names               Asmaul Husna (99 nama)
  pray                panduan sholat & doa
      --lang id|en|ms|ar (default id)
  deeplink            tautan ke Play Store

  --json              keluarkan JSON mentah
  --offline           hanya pakai cache, tanpa jaringan
  --refresh           abaikan cache, ambil ulang dari server
  --no-cache          jangan baca/tulis cache
  --clear-cache       hapus cache tersimpan lalu keluar
  -h, --help          bantuan

Teks Quran, dzikir, dan kalender dibaca dari dalam APK (offline).`;

function parseSimple(argv: string[], positionalsAllowed: boolean) {
  return parseArgs({
    args: argv,
    allowPositionals: positionalsAllowed,
    options: {
      surah: { type: "string" },
      reader: { type: "string" },
      lang: { type: "string" },
      period: { type: "string" },
      nomor: { type: "string" },
      year: { type: "string" },
      all: { type: "boolean", default: false },
      next: { type: "boolean", default: false },
      cdn: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      offline: { type: "boolean", default: false },
      "no-cache": { type: "boolean", default: false },
      refresh: { type: "boolean", default: false },
      "clear-cache": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
}

async function main(): Promise<void> {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd) {
    if (process.stdin.isTTY) return interactive();
    console.log(USAGE);
    return;
  }
  if (cmd === "-h" || cmd === "--help") {
    console.log(USAGE);
    return;
  }

  const { values, positionals } = parseSimple(rest, true);
  if (values.help) {
    console.log(USAGE);
    return;
  }
  configureHttp({
    offline: values.offline || undefined,
    refresh: values.refresh || undefined,
    cache: values["no-cache"] ? false : undefined,
  });
  if (values["clear-cache"]) {
    console.log(`Cache dihapus: ${clearCache()} berkas di ${cacheDirectory()}`);
    return;
  }
  const opts = { ...values, surah: values.surah ?? positionals[0] };
  const json = values.json;

  switch (cmd) {
    case "menu":
    case "interaktif":
      return interactive();
    case "geo":
      return cmdGeo(json);
    case "user":
      return cmdUser(json);
    case "readers":
    case "qari":
      return cmdReaders(json);
    case "audio":
      return cmdAudio(opts);
    case "surah":
      return cmdSurah(opts);
    case "links":
      return cmdLinks(opts);
    case "dzikir":
    case "zikir":
    case "athkar":
      return cmdDzikir(opts);
    case "kalender":
    case "calendar":
    case "hari-besar":
      return cmdCalendar(opts);
    case "names":
    case "asmaulhusna":
      return cmdNames(opts);
    case "pray":
    case "doa":
      return cmdPray(opts);
    case "deeplink":
      return cmdDeeplink(json);
    default:
      fail(`Perintah '${cmd}' tidak dikenal.\n\n${USAGE}`);
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  const detail = err instanceof Error && err.stack ? err.stack : msg;
  fail(process.env.MUSLIMCLI_DEBUG ? detail : msg);
});
