# Panduan jadwal sholat per daerah (TypeScript / tsx)

Skrip utama: `prayer.ts` + `cities.json` (159 kota). Tanpa HP, tanpa login.
Token tamu dibuat otomatis dan disimpan di `visitor_token.txt` (dipakai bersama
oleh `prayer.ts` dan `muslim.ts`).

Butuh Node 18+. Jalankan dengan `npx tsx prayer.ts ...` (tanpa install apa pun)
atau `npm install` sekali lalu `npm run prayer -- ...`.

Versi Python sudah dihapus; skrip analisis APK (parser DEX/ARSC, dekoder rc4, probe
endpoint) tetap disimpan di `analisis/` sebagai bukti laporan.

## Kenapa tiap daerah beda

Waktu sholat dihitung dari **lintang/bujur** (dan tanggal), bukan dari nama kota.
Jadi Jakarta, Surabaya, Medan, Makassar, dan Jayapura memang selalu berbeda.
`city_code`/`city_name` hanya label yang dikembalikan server; yang dipakai
adalah `lat`/`lng`.

## Sampai level desa / kecamatan

API Muslim Daily **tidak punya daftar kota/desa** — sudah dicek: tidak ada
database wilayah di dalam APK, dan endpoint `prayer/times/v2` hanya memberi satu
kota bawaan per negara. Karena waktu sholat murni dari koordinat, desa/kecamatan
bisa dipakai selama kita tahu koordinatnya.

Karena itu `prayer.ts` memakai **indeks wilayah Indonesia lokal**: 80.532
desa/kelurahan, 7.215 kecamatan, 514 kabupaten/kota, 34 provinsi, lengkap dengan
koordinat dan kode Kemendagri. Data (±1,1 MB) sudah disertakan di
`data/wilayah-id.json.gz`, jadi pencarian desa/kecamatan **instan dan tidak butuh
internet**:

```bash
# desa / kelurahan
npx tsx prayer.ts --desa Sukamaju --dekat Bogor
npx tsx prayer.ts --kelurahan Seminyak --dekat Badung

# kecamatan
npx tsx prayer.ts --kecamatan Cibiru --dekat Bandung

# kalau nama tempat muncul di beberapa daerah
npx tsx prayer.ts --desa Sukamaju --hits
npx tsx prayer.ts --desa Sukamaju --pilih 2

# konteks bisa juga ditulis langsung (tanpa tanda kutip pun boleh)
npx tsx prayer.ts --desa Sukamaju Cigudeg --hits
```

Hasilnya menyebut wilayah lengkap, koordinat, kode wilayah, dan zona waktu:

```
1. -6.589, 106.656  Sukamaju, Cibungbulang, Kabupaten Bogor, Jawa Barat  [3201040006]
```

Catatan:

- `--desa`, `--kecamatan`, `--kelurahan`, `--tempat` setara; `--desa` membatasi
  ke level desa, `--kecamatan` ke level kecamatan.
- `--dekat KOTA` memperkecil ambiguitas nama desa yang berulang.
- `--hits` menampilkan 10 kandidat; `--pilih N` mengambil salah satunya.
- Titik kecamatan = rata-rata koordinat desa/kelurahannya, jadi selisih waktunya
  hanya beberapa menit dari titik mana pun di kecamatan itu.
- Kalau nama tidak ada di indeks (atau untuk luar Indonesia), pencarian otomatis
  jatuh ke OpenStreetMap. Zona waktu luar Indonesia diambil dari koordinat;
  kalau gagal, tambahkan `--tz` seperti biasa.
- Data bisa diperbarui kapan saja: `npx tsx prayer.ts --sync-wilayah`
  (atau `npx tsx wilayah.ts sync`). Sumbernya
  open-admin-data/indonesia-administrative-divisions (CC-BY-4.0).

Zona waktu Indonesia ditentukan dari kode provinsi (WIB/WITA/WIT), bukan ditebak
dari koordinat, sehingga desa di Bali/Papua langsung benar.


## Perintah

```bash
# satu kota, 7 hari ke depan
npx tsx prayer.ts --city Bandung

# atur jumlah hari
npx tsx prayer.ts --city Surabaya --days 14
npx tsx prayer.ts --city Makassar --days 0     # semua yang tersedia (~25 hari)

# bandingkan beberapa kota (waktu hari ini)
npx tsx prayer.ts --compare Jakarta,Bandung,Surabaya,Medan,Makassar,Jayapura

# cari kota
npx tsx prayer.ts --search jawa
npx tsx prayer.ts --search bali

# daftar semua kota
npx tsx prayer.ts --list

# koordinat sendiri
npx tsx prayer.ts --lat -6.2088 --lng 106.8456 --label "Rumah"

# deteksi otomatis dari IP (tanpa isi kota/koordinat)
npx tsx prayer.ts --auto

# luar Indonesia: zona waktu diambil dari tabel, atau isi sendiri
npx tsx prayer.ts --city Makkah
npx tsx prayer.ts --lat 21.4225 --lng 39.8262 --tz Asia/Riyadh --label "Makkah"

# simpan JSON
npx tsx prayer.ts --city Bandung --days 30 --json > bandung.json
```

Kalau sudah `npm install`:

```bash
npm run prayer -- --city Bandung
npm run compare
npm run list
```

## Pilihan metode (`--method`)

Default **20 = Kemenag RI**. Penomoran mengikuti Aladhan dan sudah dicocokkan
dengan server ini:

| Kode | Metode |
|---|---|
| 2 | ISNA (Amerika Utara) |
| 3 | Muslim World League |
| 4 | Umm al-Qura (Makkah) |
| 5 | Egyptian General Authority |
| 13 | Diyanet (Turki) |
| 17 | JAKIM (Malaysia) |
| 20 | **Kemenag RI** |
| 21 | Maroko |

`--asr 1` = Syafi'i (default), `--asr 2` = Hanafi.

## Zona waktu: penting untuk luar Indonesia

Server hanya punya peta zona waktu bawaan untuk Indonesia, Malaysia, Uni Emirat
Arab, Inggris, Prancis, dan Belgia. Di luar itu hasil akan bergeser sebesar
selisih zona kalau `time_zone` tidak sesuai.

- Untuk kota dari `cities.json`, zona waktu diambil otomatis (`place.tz`).
- Untuk `--lat/--lng` manual, tambahkan `--tz` (mis. `Asia/Riyadh`, `Europe/Paris`).
- Seluruh Indonesia aman tanpa `--tz`: server sudah benar untuk WIB/WITA/WIT.

## Format data

```
Tanggal           Hijriah    Fajr   Syuruq  Dzuhur  Ashar  Maghrib  Isya
Min 13 Des 2026   1448-7-5   04:28  05:22   11:47   15:13  18:06    19:05   *
```

`*` = hari ini menurut zona kota tersebut. Tanggal Masehi dihitung dari
`date_world_timestamp` (midnight UTC tanggal setempat).

## Cache, offline, dan jaringan

Respons GET disimpan di `data/cache/` supaya perintah berikutnya tidak selalu
memanggil API:

| Data | Masa simpan |
|---|---|
| Jadwal sholat | 6 jam |
| Daftar audio/tautan Quran, panduan doa | 7 hari |
| Asmaul Husna, dzikir, kalender | 1–7 hari |
| Lokasi dari IP | 6 jam |

Kalau koneksi putus, permintaan diulang otomatis (3 kali untuk GET) dengan jeda
bertambah dan menghormati header `Retry-After`. Bila tetap gagal tetapi ada
cache lama, data lama dipakai dan diberi catatan. Balasan yang bentuknya tidak
sesuai (mis. `data.prayer_times` bukan array) ditolak dengan pesan yang
menyebut endpoint, status HTTP, dan ringkasan balasan.

```bash
npx tsx prayer.ts --city Bandung --offline    # hanya pakai cache
npx tsx prayer.ts --city Bandung --refresh    # paksa ambil baru
npx tsx prayer.ts --city Bandung --no-cache   # jangan baca/tulis cache
npx tsx prayer.ts --clear-cache               # hapus cache
```

Pilihan yang sama berlaku di `muslim.ts`. Variabel lingkungan:
`MUSLIMCLI_OFFLINE=1`, `MUSLIMCLI_REFRESH=1`, `MUSLIMCLI_NO_CACHE=1`.
Token tamu yang kedaluwarsa (`result_code 20200`) otomatis dibuatkan ulang,
lalu permintaan diulang sekali.

## Dipakai dari kode lain

`prayer.ts` mengekspor `prayerTimes()`:

```ts
import { prayerTimes } from "./prayer.ts";

const { place, time_zone, times } = await prayerTimes({ city: "Bandung", days: 7 });
console.log(place.name, time_zone);
for (const t of times) console.log(t.date_islamic, t.fajr, t.maghrib);

// koordinat sendiri
await prayerTimes({ lat: -6.2088, lng: 106.8456, label: "Rumah", days: 1 });

// desa / kecamatan (indeks lokal 80 ribu desa, cadangan OpenStreetMap)
await prayerTimes({ place: "Sukamaju", near: "Bogor", days: 1 });
await prayerTimes({ place: "Cibiru", placeLevel: "kecamatan", near: "Bandung", days: 1 });

// lokasi dari IP
await prayerTimes({ auto: true, days: 1 });

// arah kiblat ikut di hasil
const r = await prayerTimes({ city: "Bandung", days: 1 });
console.log(r.qibla.bearing, r.qibla.distance_km);
```

Fungsi bantu yang juga diekspor: `searchPlaces(nama, dekat?, level?)`,
`placeLabel(place)`, `qibla(lat, lng)`, `timezoneFor(lat, lng)`.

Jalankan juga dengan tsx:

```bash
npx tsx contoh.ts
```

## Batasan

- Jadwal yang tersedia = satu bulan Hijriah yang memuat hari ini (~25 hari ke depan).
  `--days` lebih besar dari itu otomatis mengambil jendela berikutnya.
- Tanggal Hijriah dari server kadang beda satu hari antar zona (mis. Jayapura vs
  Bandung) karena perhitungan maghrib setempat.
- Butuh internet. Respons disimpan di `data/cache/` (jadwal 6 jam); pakai
  `--offline` untuk membaca cache saja, `--refresh` untuk memaksa data baru.
  Token tamu yang kedaluwarsa dibuat ulang otomatis.
