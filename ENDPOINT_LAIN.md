# Endpoint lain — hasil uji lengkap

Uji lanjutan 13 Desember 2026 memakai token tamu (`mus_v_...`) yang sama.
Skrip: `analisis/probe_endpoint_lain.ts`, `analisis/probe_endpoint_lain2.ts`.
Data mentah: `analisis/hasil_endpoint_lain.json`.

Total yang bisa dijangkau: **13 endpoint RMI + 10 endpoint HTTP**. Di luar itu
semua yang ditemukan di APK adalah infrastruktur iklan (bukan data aplikasi).

## Ringkasan status

| # | Endpoint | Method | Butuh token | Status | Isi |
|---|---|---|---|---|---|
| 1 | `/muslim/prayer/times` | GET | ya | 200 | jadwal 30 hari |
| 2 | `/muslim/prayer/times/v2` | GET | ya | 200 | jadwal beberapa kota |
| 3 | `/muslim/quran/readers` | GET | ya | 200 | 31 qari |
| 4 | `/muslim/quran/links` | GET | ya | 200 | ZIP Quran per bahasa |
| 5 | `/muslim/quran/audio` | GET | ya | 200 | mp3 per ayat |
| 6 | `/muslim/nameandpray/links` | GET | ya | 200 | Asmaul Husna + doa |
| 7 | `/muslim/vote/question` | GET | ya | 200 (kosong) | kuis; tamu tidak dapat soal |
| 8 | `/muslim/vote/add` | POST | ya | 10008 | butuh `id`+`item_id` valid |
| 9 | `/muslim/place/report` | POST | ya | 200 `{}` | laporan tempat (kirim saja) |
| 10 | `/location/ip2geo` | GET | tidak | 200 | negara + **koordinat dari IP** |
| 11 | `/location/query` | POST | tidak | 200 | negara saja |
| 12 | `/user/token/v2/get` | POST | tidak | 200 | token tamu |
| 13 | `/user/info/v2/get` | POST | ya | 200 | profil (terbatas untuk tamu) |
| 14 | `/user/ext/info/get` | POST | ya | 20113 | tamu tidak punya |
| 15 | `/mi/deeplink/get` | GET | tidak | 200 | deeplink Play Store |
| 16 | `/mi/deeplink/callback` | GET | tidak | 200 | pencatat klik |
| 17 | `/config/group/v3` | POST | tidak | 200 kosong | perlu request bertanda tangan |
| 18 | `/token/upload/2.0` | POST | - | - | body terenkripsi (push token) |
| 19 | `/--CommandConnector` | POST | - | - | kanal perintah SDK iklan |
| 20 | `/relayserver/2.0/cmdreport` | POST | - | - | SDK iklan |
| 21 | `/relayserver/4.0/cmds` | POST | - | - | SDK iklan |
| 22 | `/app_sdk/` + `/api/v1/app_sdk/monitor` | POST | - | 404* | SDK iklan (host TikTok) |
| 23 | `adcs-ue.myappsget.com/ping/beyla` | POST | tidak | 200 | atribusi iklan |

`*` host-nya milik SDK TikTok, bukan server Muslim Daily.

## Temuan yang berguna

### 1. `location/ip2geo` — lokasi otomatis dari IP

`GET https://sz-loc.mymuslimdaily.com/location/ip2geo?api_version=1&...`

```json
{"data":{"city":"","country":{"code":"ID","name":"Indonesia"},
 "province":{"code":"","name":""},
 "coordinate":{"lat":"-6.175","lng":"106.8286"}},"result_code":200}
```

Ini bisa dipakai untuk `--auto`: ambil koordinat lalu langsung minta jadwal
sholat, tanpa user mengetik kota.

Catatan: `city` dan `province` kosong (server tidak mengisinya untuk IP ini),
tapi `country` dan `coordinate` terisi.

### 2. `/muslim/quran/audio` — `reader_id` bukan angka

Daftar `reader_id` dari `/muslim/quran/readers` isinya **nama Arab**, bukan ID
numerik (hanya qari pertama `"1"`). Contoh yang berhasil:

```
reader_id=1                -> 7 ayat, 76.0 detik
reader_id=أبو بكر الشاطري   -> 7 ayat, 55.0 detik
reader_id=مشاري راشد العفاسي -> berhasil
```

Tiap ayat: `url`, `duration`, `format`, `verse_id`, `file_size`.

### 3. Teks Quran tidak lewat API — ada di dalam APK

`assets/id.zip` dan `assets/en.zip` masing-masing berisi **114 file XML**
(per surat). Formatnya:

```xml
<verse>
  <verseId>1</verseId>
  <chapterId>1</chapterId>
  <textIndopak>بِسۡمِ ٱللَّهِ ...</textIndopak>
  <translations>
    <translation>
      <author>King Fahad Quran Complex</author>
      <text>Dengan menyebut nama Allah Yang Maha Pemurah lagi Maha Penyayang.</text>
    </translation>
  </translations>
</verse>
```

Jadi Quran (Arab + terjemahan) bisa dibaca **tanpa internet dan tanpa endpoint**.
Versi CDN (`/muslim/quran/links`) isinya ZIP yang sama per bahasa.

### 4. `user/info/v2/get` untuk tamu

```json
{"result_code":200,"data":{
  "user_id":"75qCb0","app_id":"muslim.files.phoneclean.booster",
  "user_type":"visitor","nick_name":"user44772854841",
  "beyla_id":"db1a3880-...","country":"ID"}}
```

Tidak ada email/telepon — memang hanya untuk akun asli. `user/ext/info/get`
menjawab `20113 no available user ext info` untuk tamu.

### 5. Vote butuh akun asli

`/muslim/vote/question` mengembalikan `data:{}` untuk tamu, dan `en` malah
`39002 system busy when get new vote data`. `vote/add` menolak tanpa
`id`/`item_id` yang cocok. Tidak bisa dipakai tanpa login.

### 6. `place/report` hanya mencatat

```json
POST {"maps":[{"place_id":"1","name":"Masjid Istiqlal","lat":"-6.1702","lng":"106.8314"}]}
-> {"data":{},"result_code":200}
```

Tanpa `place_id` -> `400 place_id cannot empty`. Tidak mengembalikan data.

### 7. Config dan token upload tidak bisa dipakai langsung

- `/config/group/v3` hanya menerima POST dan membalas **body kosong** kalau
  parameter tidak ditandatangani (`n50.a()` menyusun header tanda tangan).
- `/token/upload/2.0` mengirim body `{"s": <AES+RSA>}` (fungsi `xa0.d`), hanya
  untuk push token.

Tidak ada data publik di keduanya, jadi tidak perlu diimplementasikan.

## Data lain yang sudah tersedia tanpa endpoint

| Sumber | Isi |
|---|---|
| `assets/id.zip`, `assets/en.zip` | 114 surat: Arab (`textIndopak`) + terjemahan |
| `assets/allahname/names.json` | 99 Asmaul Husna + audio + gambar |
| `assets/athkar/athkar.json` | 45 kategori dzikir: `content_ar`, `content_en`, `content_id`, `audio_url`, `read_times` |
| `assets/prayer/en.json` | 11 kategori panduan sholat/doa (`category_name`, `chapters`) |
| `assets/holidays.json` | `festival_names`, `festival_year` |
| `assets/tasbih.json`, `assets/rule.json`, `assets/adhan_bk.json` | tasbih, aturan, backsound adzan |
| `zj-s.dalyfeds.com/muslim/names/names.json` | sama dengan asmaul husna, versi CDN |
| `zj-s.dalyfeds.com/muslim/res/names99/*` | gambar + audio per nama |
| `zj-s.dalyfeds.com/muslim/audio/{reader}_{surat}{ayat}.mp3` | audio per ayat |

## Catatan teknis

- RMI path = nama method dengan `_` diganti `/` (`muslim_quran_audio` →
  `/muslim/quran/audio`), semua di `https://api.mymuslimdaily.com`.
- Token dikirim sebagai **query parameter** `identity_id`, bukan header.
- `location/*` ada di host terpisah `sz-loc.mymuslimdaily.com`
  (`/location/ip2geo` GET, `/location/query` POST).
- `/location/ip2geo` di host `api.mymuslimdaily.com` menghasilkan 404 —
  jangan tertukar.
- Endpoint iklan (`app_sdk`, `relayserver`, `--CommandConnector`, `beyla`)
  tidak memberi data aplikasi; hanya telemetri SDK.
- Akses HTTP lewat `net.ts`: retry/backoff untuk 5xx/429 dan gangguan jaringan,
  cache GET di `data/cache/`, serta validasi bentuk balasan. Token tamu yang
  kedaluwarsa (`result_code 20200`) dibuat ulang otomatis lalu diulang sekali.
  Flag: `--offline`, `--refresh`, `--no-cache`, `--clear-cache`.

## Cara pakai: `muslim.ts`

Semua endpoint yang berguna di atas sudah dibungkus jadi satu CLI.

**Mode interaktif** (pilih menu, surat, bahasa, qari, dzikir dengan angka):

```bash
npx tsx muslim.ts menu
# atau langsung: npx tsx muslim.ts   (kalau dijalankan di terminal)
```

Menu: jadwal sholat, baca surat, audio, dzikir, kalender, Asmaul Husna,
panduan doa, lokasi IP, profil, deeplink.

**Mode perintah:**

```bash
npx tsx muslim.ts geo                 # lokasi dari IP (sama dengan prayer.ts --auto)
npx tsx muslim.ts user                # profil tamu
npx tsx muslim.ts readers             # 31 qari
npx tsx muslim.ts audio --surah 112 --reader 1
npx tsx muslim.ts surah               # daftar 114 surat
npx tsx muslim.ts surah 112           # teks + terjemahan, dibaca dari APK (offline)
npx tsx muslim.ts surah al-ikhlas     # bisa pakai nama
npx tsx muslim.ts surah 36 --lang en
npx tsx muslim.ts surah 18 --cdn --lang ms   # unduh dari server
npx tsx muslim.ts links --lang id     # URL unduhan Quran
npx tsx muslim.ts dzikir              # 45 dzikir pagi & sore (dari APK)
npx tsx muslim.ts dzikir --period pagi --nomor 1
npx tsx muslim.ts dzikir --lang en    # transliterasi Inggris
npx tsx muslim.ts kalender            # hari besar tahun ini
npx tsx muslim.ts kalender --year 2027
npx tsx muslim.ts kalender --next     # hari besar berikutnya
npx tsx muslim.ts kalender --all      # 2016-2028
npx tsx muslim.ts names               # 99 Asmaul Husna
npx tsx muslim.ts pray --lang id      # 11 kategori panduan sholat & doa
npx tsx muslim.ts deeplink            # tautan Play Store
```

Tambahkan `--json` untuk data mentah. Kalau sudah `npm install`:
`npm run menu`, `npm run quran -- 112`, `npm run dzikir`, `npm run kalender`.

Yang sudah terpasang:

- `prayer.ts --auto` — jadwal sholat langsung dari lokasi IP.
- `muslim.ts` — Quran (teks dari APK + audio per ayat), dzikir pagi/sore,
  kalender hari besar 2016-2028, Asmaul Husna, panduan doa, profil tamu,
  deeplink.
- Mode interaktif tanpa argumen (atau `menu`) dengan pilihan bernomor.
- Pembaca ZIP bawaan (`node:zlib`) sehingga Quran, dzikir, dan kalender
  dibaca langsung dari APK — tanpa dependensi dan tanpa internet.

## Desa / kecamatan & arah kiblat

**API tidak menyediakan daftar wilayah.** Tidak ada database kota/desa di APK,
dan `prayer/times/v2` hanya mengembalikan satu kota bawaan per negara. Waktu
sholat dihitung server murni dari `lat`/`lng`; `city_code`/`city_name` hanya
label. Jadi presisi sampai desa ditentukan oleh koordinat, bukan nama.

Karena itu dipakai indeks wilayah Indonesia lokal (`wilayah.ts`):
**80.532 desa/kelurahan, 7.215 kecamatan, 514 kabupaten/kota**, lengkap dengan
koordinat dan kode Kemendagri. Data disimpan terkompresi (~1,1 MB) di
`data/wilayah-id.json.gz`, jadi pencarian instan dan offline. Sumber:
open-admin-data/indonesia-administrative-divisions (CC-BY-4.0).

```bash
npx tsx prayer.ts --desa Sukamaju --dekat Bogor
npx tsx prayer.ts --kecamatan Cibiru --dekat Bandung
npx tsx prayer.ts --desa Tanjung Priok --dekat Jakarta --hits
npx tsx prayer.ts --desa Sukamaju --pilih 2
npx tsx prayer.ts --sync-wilayah            # perbarui data
```

`--desa`, `--kecamatan`, `--kelurahan`, `--tempat` setara (level bisa dibatasi).
`--dekat` memberi konteks kabupaten/kota/provinsi. Zona waktu (WIB/WITA/WIT)
ditentukan dari kode provinsi, bukan ditebak dari koordinat.

Kalau nama tidak ada di indeks atau untuk luar Indonesia, pencarian jatuh ke
OpenStreetMap (Nominatim). Titik kecamatan = rata-rata koordinat desanya.

Arah kiblat dihitung lokal (tanpa API): bearing dari utara + jarak ke Ka'bah,
ditampilkan di tabel dan di `--json` (`qibla.bearing`, `qibla.distance_km`).

## Data lain yang layak diambil

| Data | Sumber | Catatan |
|---|---|---|
| Kalender Hijriah harian | `date_islamic` di respons jadwal | sudah ada di tiap baris; bisa jadi konverter Masehi↔Hijriah |
| Pencarian teks Quran | 114 XML di `assets/id.zip` | bisa dicari offline tanpa API |
| Doa harian (hisnul muslim) | `assets/` + `/muslim/nameandpray/links` | kategori sudah tampil di `muslim.ts pray` |
| Audio dzikir & Asmaul Husna | `zj-s.dalyfeds.com` | URL sudah ada di `athkar.json` / `names.json` |
| Jadwal banyak titik sekaligus | loop `prayer/times` | berguna untuk masjid/mushola; belum ada mode batch |
| Pengingat adzan | jadwal + alarm lokal | tanpa API tambahan; cukup hitung selisih waktu |

## Masih terbuka

1. **Vote / kuis** — butuh akun asli, tidak bisa untuk tamu.
2. **`place/report`** — hanya mencatat, tidak mengembalikan data.
3. **`/config/group/v3`** — perlu request bertanda tangan; balasan kosong.
4. **Tanggal Hijriah per hari besar** — `holidays.json` hanya menyimpan
   tanggal Masehi; konversi Hijriah bisa diambil dari jadwal sholat.

