# muslimcli — Jadwal sholat per desa, arah kiblat dan Al-Quran dari terminal

![Node.js](https://img.shields.io/badge/Node.js-diuji%20di%2026-237a3b?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-CLI-3178c6?logo=typescript&logoColor=white)
[![Telegram](https://img.shields.io/badge/Telegram-Ruvantixa-168ac4?logo=telegram&logoColor=white)](https://t.me/RuvantixaCommunity)
[![Donasi](https://img.shields.io/badge/Dukung-Ruvantixa-8957e5)](https://ruvantixa.com/donate)

**muslimcli** membantu kamu mencari jadwal sholat hingga tingkat desa, membandingkan waktu antarwilayah, dan melihat arah kiblat tanpa HP, emulator, atau login pribadi. Gunakan menu interaktif untuk membaca surah, memilih qari, atau membuka dzikir dan kalender. Untuk bot dan dashboard, jadwal juga tersedia sebagai JSON dan fungsi TypeScript.

[Instalasi](#instalasi) · [Jadwal](#jadwal-sholat-dan-arah-kiblat) · [JSON](#contoh-hasil-json) · [Al-Quran](#al-quran-dan-audio-per-ayat) · [Dzikir](#dzikir-doa-dan-kalender) · [API](#hasil-reverse-engineering) · [Perintah](#referensi-perintah) · [FAQ](#jika-terjadi-kendala) · [Pengembang](#untuk-pengembang) · [Komunitas](#komunitas-ruvantixa) · [Donasi](#donasi)

> Proyek komunitas Ruvantixa berdasarkan *reverse engineering* Muslim Daily. Proyek ini tidak berafiliasi dengan Muslim Daily atau Kementerian Agama RI. Hasil dan ketersediaan layanan dapat berubah mengikuti aplikasi sumber.

## Pilih alur sesuai kebutuhan

| Saya ingin… | Jalankan setelah instalasi | Perlu APK? |
|---|---|---|
| Memilih fitur dengan angka | `npm run menu` | Tergantung fitur |
| Melihat jadwal dan kiblat hari ini | `npx tsx prayer.ts --city Bandung --days 1` | Tidak |
| Memastikan desa yang dimaksud | `npx tsx wilayah.ts cari Sukamaju --dekat Bogor` | Tidak, pencarian lokal |
| Membandingkan jam sholat | `npx tsx prayer.ts --compare Bandung,Makassar,Jayapura` | Tidak |
| Membaca Al-Ikhlas dari server | `npx tsx muslim.ts surah 112 --cdn --lang id` | Tidak |
| Mencari URL audio per ayat | `npx tsx muslim.ts audio --surah 112 --reader 1` | Tidak |
| Membaca dzikir pagi tanpa internet | `npx tsx muslim.ts dzikir --period pagi --nomor 1` | Ya |
| Melihat hari besar berikutnya | `npx tsx muslim.ts kalender --next` | Ya |

## Instalasi

### 1. Unduh dan jalankan

Diuji dengan Node.js 26 dan npm. Untuk mencoba jadwal Bandung dari terminal:

```bash
git clone https://github.com/ruvantixaofficial/muslimcli.git
cd muslimcli
npm ci
npx tsx prayer.ts --city Bandung --days 1
```

Kode TypeScript dijalankan langsung dengan `tsx`. Tidak ada langkah build atau konfigurasi `.env`. Di PowerShell, gunakan `npm.cmd` dan `npx.cmd` jika eksekusi skrip `.ps1` diblokir.

Untuk mencoba menu, jalankan `npm run menu`. Pilih **1 → Jadwal sholat**, kemudian **2 → Desa/kecamatan**. Masukkan jumlah hari, nama wilayah, jenis wilayah dan kabupaten/kota. Pilih nomor kandidat setelah memeriksa nama kecamatannya.

### 2. Siapkan akses tamu dan konten lokal

Saat pertama kali meminta jadwal, CLI membuat token tamu secara otomatis di `visitor_token.txt`. `prayer.ts` dan `muslim.ts` memakai berkas yang sama. Tidak perlu menyalin token dari perangkat.

Perintah jadwal pertama membutuhkan internet. **APK tidak diperlukan untuk jadwal.** Untuk membaca aset bawaan (teks Quran Indonesia/Inggris, dzikir, atau kalender), letakkan salinan APK milik Anda dengan nama `muslim-daily-5-1-8-1-mcd.apk` di samping `muslim.ts`. APK tidak disertakan dan tidak perlu dipasang.

Untuk menguji instalasi tanpa menghubungi server, jalankan `npx tsx muslim.ts surah` untuk menampilkan daftar 114 surah. Jika APK sudah tersedia, coba `npx tsx muslim.ts surah 112 --offline` untuk memeriksa apakah teks ayat dapat dibaca.

## Jadwal sholat dan arah kiblat

### Pilih desa yang benar

Nama desa bisa sama dalam satu kabupaten. Gunakan `--hits` untuk melihat kandidat beserta koordinat dan kode wilayah. Saat memilih nomor, pertahankan kata kunci dan `--dekat` yang sama.

```bash
npx tsx prayer.ts --desa Sukamaju --dekat Bogor --hits
npx tsx prayer.ts --desa Sukamaju --dekat Bogor --pilih 1 --days 7
npx tsx prayer.ts --kecamatan Cibiru --dekat Bandung --days 3
npx tsx prayer.ts --desa "Panguragan Wetan" --dekat Cirebon --days 1
```

Contoh hasil perintah terakhir pada **20 Desember 2026**:

```text
Jadwal sholat - Panguragan Wetan, Panguragan, Kabupaten Cirebon, Jawa Barat
  koordinat -6.63, 108.465  |  zona Asia/Jakarta  |  metode 20 (Kemenag RI (Indonesia))  |  asr Syafi'i

Tanggal           Hijriah    Fajr   Syuruq  Dzuhur  Ashar  Maghrib  Isya
-------------------------------------------------------------------------------
Min 20 Des 2026   1448-7-12  04:28  05:26   11:47   15:13  18:02    19:04   *

Arah kiblat 294.9° (barat laut) dari utara, 8.102 km ke Ka'bah.
```

`*` menandai hari ini menurut zona lokasi. `Fajr` berarti Subuh dan `Syuruq` adalah waktu terbit matahari. Sudut kiblat diukur searah jarum jam dari utara: `294.9°` berarti sekitar `25°` ke utara dari arah barat.

### Kota, IP dan koordinat manual

```bash
npx tsx prayer.ts --search bali
npx tsx prayer.ts --city Surabaya --days 14
npx tsx prayer.ts --compare Bandung,Makassar,Jayapura
npx tsx muslim.ts geo
npx tsx prayer.ts --auto
npx tsx prayer.ts --lat -8.65 --lng 115.21 --tz Asia/Makassar --label Denpasar
```

`--compare` menampilkan **jam setempat** masing-masing kota untuk hari ini. `--auto` memperkirakan lokasi IP koneksi yang menjalankan CLI. Di VPS, hasilnya bisa menunjuk ke pusat data. Untuk lokasi tetap, pilih desa atau masukkan koordinat.

> [!IMPORTANT]
> Untuk `--lat` dan `--lng` manual, isi `--tz`. Tanpa zona eksplisit, CLI memakai `Asia/Jakarta`. Contoh zona: `Asia/Jakarta` (WIB), `Asia/Makassar` (WITA), `Asia/Jayapura` (WIT), dan `Asia/Riyadh` (Makkah).

Secara bawaan CLI meminta 7 hari, metode `20` dan `--asr 1` (Syafi'i). Pilih `--asr 2` untuk Hanafi. `--days 0` menampilkan semua baris mendatang yang terkumpul dari jendela API, bukan satu tahun penuh. Lihat [daftar metode perhitungan](PANDUAN_JADWAL.md#pilihan-metode---method).

### Contoh hasil JSON

```bash
npx tsx prayer.ts --desa "Panguragan Wetan" --dekat Cirebon --days 1 --json
```

```json
{
  "place": {
    "name": "Panguragan Wetan",
    "lat": -6.63,
    "lng": 108.465,
    "country": "ID",
    "tz": "Asia/Jakarta",
    "admin1": "Jawa Barat",
    "admin2": "Kabupaten Cirebon",
    "admin3": "Panguragan",
    "code": "3209201003"
  },
  "method": 20,
  "asr": 1,
  "time_zone": "Asia/Jakarta",
  "source": "network",
  "qibla": { "bearing": 294.9, "distance_km": 8102 },
  "times": [
    {
      "fajr": "04:28", "sunrise": "05:26", "dhuhr": "11:47",
      "asr": "15:13", "maghrib": "18:02", "isha": "19:04",
      "date_world_timestamp": 1797807600000,
      "date_islamic": "1448-7-12"
    }
  ]
}
```

`asr` di tingkat teratas adalah pilihan metode Asar, sedangkan `times[0].asr` adalah jamnya. `date_world_timestamp` memakai milidetik. Jam sholat sudah berupa waktu lokal `HH:mm`; jangan tambahkan selisih UTC lagi.

Untuk menyimpan jadwal kota, gunakan `npx tsx prayer.ts --city Bandung --days 7 --json > bandung.json`. Jika pencarian menghasilkan beberapa kandidat, CLI bisa mencetak catatan sebelum JSON. Untuk pemrosesan otomatis, gunakan [fungsi TypeScript](#untuk-pengembang) agar tidak perlu mengurai teks terminal.

## Al-Quran dan audio per ayat

### Pilih surah dan bahasa

```bash
npx tsx muslim.ts surah
npx tsx muslim.ts surah al-ikhlas --lang id
npx tsx muslim.ts surah 112 --lang en --json
npx tsx muslim.ts links
npx tsx muslim.ts surah 112 --lang id --cdn
```

Tanpa nomor atau nama, `surah` menampilkan daftar surah. Untuk membaca isinya, pilih `id` atau `en` dari APK, atau cek kode bahasa yang tersedia lewat `links` lalu gunakan `--cdn`. Mode CDN mengunduh arsip bahasa dan membaca XML surah yang dipilih. `--json` untuk satu surah mengembalikan `surah`, `name`, `lang`, dan `verses`.

### Pilih qari

```bash
npx tsx muslim.ts readers
npx tsx muslim.ts audio --surah 112 --reader 1
npx tsx muslim.ts audio --surah 1 --reader "مشاري راشد العفاسي" --json
```

Salin `reader_id` dari daftar qari. ID bisa berbentuk nama Arab, jadi nomor urut di layar belum tentu ID yang benar. `audio` menampilkan URL, durasi dan ukuran berkas per ayat. Untuk pemutar audio, baca `data.audio.verses[]` dari JSON; `duration` dalam milidetik dan `file_size` dalam byte.

## Dzikir, doa dan kalender

```bash
npx tsx muslim.ts dzikir --period pagi --nomor 1
npx tsx muslim.ts dzikir --period sore --nomor 1 --lang ar
npx tsx muslim.ts names
npx tsx muslim.ts pray --lang id
npx tsx muslim.ts kalender --year 2026
npx tsx muslim.ts kalender --next
```

- **Dzikir:** nomor dimulai dari 1 dalam periode yang dipilih. `--lang ar` menyembunyikan transliterasi. `--json` mengembalikan semua entri periode tersebut, termasuk jumlah bacaan dan URL audio.
- **Asmaul Husna dan panduan doa:** `names` menampilkan daftar nama, `pray` merangkum kategori dan bab. Gunakan `--json` untuk melihat data lengkap dari CDN.
- **Kalender:** `--year` memilih satu tahun, `--all` menampilkan seluruh rentang, dan `--next` mencari hingga enam hari besar mendatang lintas tahun. `--json` mengembalikan seluruh data tahun sebelum filter tampilan. Bahasa kalender: `id`, `en`, `ms`, `ar`.

## Hasil reverse engineering

**Objek analisis:** Muslim Daily `5.1.8.1_MCD`, package `muslim.files.phoneclean.booster`, version code `10501081`. SHA-256 APK yang dianalisis: `8704c90d133589a4295a97722fdc1a73e3d5a839a09afdcda586cc0b18b03d91`.

Analisis statis menelusuri manifest, resource Android, string dan pemanggilan metode di DEX, serta arsip dalam `assets/`. Untuk membedakan alamat jaringan dari string internal, setiap path ditelusuri sampai ke pemakainya. Pengujian HTTP terpisah memeriksa apakah layanan benar-benar mengembalikan **data yang dipakai fitur**, bukan sekadar status HTTP 200.

### Dari kode Android ke sumber data

| Temuan | Implikasi untuk CLI |
|---|---|
| Sebagian host tersimpan sebagai string tersamarkan. Selain wrapper HTTP, aplikasi memiliki klien RMI yang mengubah `_` dalam nama metode menjadi `/`. | `muslim_prayer_times` mengarah ke `/muslim/prayer/times`. Mencari URL utuh di APK saja akan melewatkan metode seperti ini. |
| String mirip URL juga muncul sebagai nama halaman statistik, kunci registry layanan lokal, dan konfigurasi SDK iklan. | Contohnya `/prayer/alarm/pop` bukan sumber jadwal. CLI tidak perlu menjalankan SDK iklan atau mengirim event aplikasi. |
| Akun tamu, data Muslim, lokasi, dan berkas media menggunakan layanan berbeda. | Profil dan token berasal dari host `user`; jadwal dan metadata Quran dari `api`; geolokasi dari `sz-loc`; tautan unduhan menunjuk ke CDN. |
| Sebagian konten sudah dikemas di dalam APK. | Membaca entri ZIP/XML atau JSON lokal cukup untuk fitur tersebut. Tidak semua layar Android punya endpoint server tersendiri. |

### Alur jadwal: dari nama tempat ke waktu setempat

1. **Pilih titik.** `prayer.ts` mencari kota di `cities.json`, desa/kecamatan di indeks lokal, atau menerima koordinat langsung. `--auto` memakai `/location/ip2geo`; dalam pengujian, koordinat tersedia meski nama kota atau provinsi kosong. OpenStreetMap menjadi cadangan untuk pencarian tempat.
2. **Tentukan zona waktu.** Untuk wilayah dalam indeks, CLI memetakan kode provinsi ke WIB, WITA, atau WIT. Titik kecamatan adalah rata-rata titik desa, bukan lokasi persis masjid. Untuk koordinat manual, isi `--tz`: tanpa itu CLI memakai `Asia/Jakarta`, termasuk bila titiknya di Bali.
3. **Ambil jadwal sebagai tamu.** CLI meminta identitas tamu melalui `POST /user/token/v2/get`, menyimpannya lokal, lalu mengirimkannya sebagai parameter `identity_id` pada `GET /muslim/prayer/times`. Parameter penentu hasil mencakup `lat`, `lng`, `time_zone`, `start_timestamp`, metode hitung, dan pilihan Asar. Nama kota adalah label; mengirim nama tanpa koordinat tidak cukup.
4. **Periksa dan urutkan hasil.** HTTP 200 masih bisa membawa kode aplikasi yang menandakan gagal. Pada jalur jadwal, kode `20200` memicu pembaruan token sekali. Respons sukses berisi `data.prayer_times`: tiap baris memuat tanggal Masehi/Hijriah dan enam waktu dari Subuh sampai Isya, termasuk syuruq. Urutan respons satu bulan Hijriah tidak selalu kronologis; CLI menggabungkan jendela tanggal, menghapus tanggal ganda, mengurutkan `date_world_timestamp`, lalu memilih hari sesuai zona setempat.
5. **Hitung kiblat lokal.** Arah dari utara dan jarak ke Ka'bah dihitung dari koordinat. Tidak ada permintaan API kiblat tambahan.

Indeks wilayah yang disertakan memuat **80.532 desa/kelurahan, 7.215 kecamatan, dan 514 kabupaten/kota** dalam snapshot 34 provinsi. Angka ini menggambarkan versi dataset, bukan jaminan semua pemekaran terbaru tercatat. Data diolah dari [open-admin-data/indonesia-administrative-divisions](https://github.com/open-admin-data/indonesia-administrative-divisions), berlisensi [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Lihat [atribusi, cara olah, dan sinkronisasi](data/README.md).

### Referensi API yang dipakai CLI

| Host | Metode dan path | Data yang dibaca |
|---|---|---|
| `user.mymuslimdaily.com` | `POST /user/token/v2/get` | Identitas tamu untuk permintaan berikutnya |
| `user.mymuslimdaily.com` | `POST /user/info/v2/get` | Profil tamu terbatas |
| `sz-loc.mymuslimdaily.com` | `GET /location/ip2geo` | `data.coordinate.lat` dan `lng`, negara, kota jika tersedia |
| `api.mymuslimdaily.com` | `GET /muslim/prayer/times` | `data.prayer_times[]` untuk koordinat yang dipilih |
| `api.mymuslimdaily.com` | `GET /muslim/quran/readers` | `data.readers[]` berisi nama dan ID qari |
| `api.mymuslimdaily.com` | `GET /muslim/quran/audio` | `data.audio.verses[]` berdasarkan `chapter_id` dan `reader_id` |
| `api.mymuslimdaily.com` | `GET /muslim/quran/links` | `data.download_urls[]` untuk arsip bahasa |
| `api.mymuslimdaily.com` | `GET /muslim/nameandpray/links` | `data.pray_urls[]` untuk panduan doa |
| `zj-s.dalyfeds.com` | `GET /muslim/names/names.json` | Daftar Asmaul Husna |
| `pb.dalyfeds.com` | `GET /mi/deeplink/get` | Tautan toko aplikasi |

**Mengapa memakai indeks wilayah sendiri?** Pada pengujian, `/muslim/prayer/times/v2` mengembalikan pilihan kota, bukan direktori desa. Endpoint jadwal biasa menerima koordinat. Karena itu, pencarian tempat dan pengambilan jadwal dipisahkan: nama desa bisa dicari secara lokal, lalu titiknya dikirim ke layanan jadwal. Open-Meteo membantu pencarian kota dan zona waktu untuk hasil yang tidak membawa zona.

### Quran, dzikir, kalender, dan fitur lain

| Fitur | Sumber dan perilaku yang ditemukan |
|---|---|
| Teks dan terjemahan Quran | `assets/id.zip` dan `assets/en.zip` memuat XML per surah. Untuk bahasa dari server, `/muslim/quran/links` memberi URL arsip per bahasa; `--cdn` membaca surah dari arsip unduhan. |
| Audio Quran | `/muslim/quran/readers` memberi daftar qari; `/muslim/quran/audio` memberi URL, durasi, format dan identitas ayat. `reader_id` tidak selalu angka: gunakan nilai daftar qari. |
| Dzikir pagi/sore | `assets/athkar/athkar.json` memuat urutan, periode, teks Arab, transliterasi, jumlah bacaan dan tautan audio. Membaca teks tidak memerlukan streaming audio. |
| Kalender hari besar | `assets/holidays.json` memuat data 2016–2028. Ini daftar bawaan, bukan kalender daring yang otomatis mencakup tahun baru. |
| Asmaul Husna dan panduan doa | Daftar nama tersedia sebagai JSON di CDN. `/muslim/nameandpray/links` menyediakan tautan panduan per bahasa; CLI mengikuti tautan untuk membaca kategori dan bab. |
| Profil, kuis, deeplink | Profil yang tersedia terbatas pada tamu. Uji kuis dapat menghasilkan respons sukses tanpa soal. Deeplink mengembalikan tautan toko aplikasi, bukan konten ibadah. |

Lihat [matriks hasil uji endpoint](ENDPOINT_LAIN.md) untuk metode, kebutuhan token, contoh respons, dan fitur yang hasilnya kosong atau terbatas. Temuan berlaku untuk versi yang diuji; kode CLI ada di [`prayer.ts`](prayer.ts), [`muslim.ts`](muslim.ts), [`wilayah.ts`](wilayah.ts), dan [`net.ts`](net.ts).

## Referensi perintah

Awali opsi jadwal dengan `npx tsx prayer.ts`. Untuk konten dan menu gunakan `npx tsx muslim.ts`, sedangkan pencarian indeks lokal menggunakan `npx tsx wilayah.ts`. Ketiganya menerima `--help`.

| Opsi `prayer.ts` | Fungsi |
|---|---|
| `--list`, `--search KATA` | Tampilkan atau cari kota bawaan |
| `--city NAMA`, `--no-geocode` | Pilih kota; tambahkan `--no-geocode` untuk membatasi pencarian ke daftar lokal |
| `--desa`, `--kelurahan`, `--kecamatan`, `--tempat` | Cari nama pada tingkat yang dipilih; `--tempat` mencakup desa dan kecamatan |
| `--dekat NAMA`, `--hits`, `--pilih N` | Persempit pencarian, tampilkan kandidat, atau pilih hasil mulai nomor 1 |
| `--lat`, `--lng`, `--label`, `--tz` | Masukkan koordinat, nama tampilan dan zona waktu IANA |
| `--auto`, `--compare A,B,C` | Estimasi lokasi dari IP atau bandingkan kota |
| `--days N`, `--method N`, `--asr N` | Jumlah hari, metode hitung dan mazhab Asar |
| `--json`, `--reset-token`, `--sync-wilayah` | Keluarkan data terstruktur, buat token baru, atau perbarui indeks |

| Perintah `muslim.ts` | Opsi dan alias |
|---|---|
| `menu` | `interaktif` |
| `surah [NAMA\|N]` | `--lang`, `--cdn`, `--json` |
| `readers`, `audio`, `links` | `qari` adalah alias `readers`; `audio` menerima `--surah` dan `--reader`; `links` menerima `--lang` |
| `dzikir` | Alias `zikir`, `athkar`; opsi `--period pagi\|sore\|semua`, `--nomor`, `--lang id\|en\|ar` |
| `kalender` | Alias `calendar`, `hari-besar`; opsi `--year`, `--next`, `--all`, `--lang` |
| `names`, `pray` | Alias `asmaulhusna` dan `doa`; gunakan `pray --lang id` untuk panduan Indonesia |
| `geo`, `user`, `deeplink` | Periksa lokasi IP, profil tamu atau tautan Play Store |

### Cari dan perbarui indeks wilayah

```bash
npx tsx wilayah.ts cari Sukamaju --desa --dekat Bogor --limit 5 --json
npx tsx wilayah.ts cari Cilandak --kecamatan
npm run sync-wilayah
```

`cari` membaca indeks lokal tanpa meminta jadwal. `sync-wilayah` mengunduh sekitar 100 MB data sumber dan membangun ulang `data/wilayah-id.json.gz` (sekitar 1,1 MB). Indeks sudah ada di repositori, jadi sinkronisasi hanya diperlukan saat ingin memperbaruinya.

## Cache dan mode offline

GET jadwal disimpan di `data/cache/` dengan masa segar 6 jam. Permintaan GET yang gagal sementara dicoba hingga tiga kali dengan jeda bertambah. Jika tersedia, cache lama dapat digunakan saat jaringan gagal. Dalam keluaran JSON jadwal, `source` menunjukkan `network`, `cache`, atau `stale`.

```bash
npx tsx prayer.ts --city Bandung --days 1 --offline   # sesudah pernah diambil
npx tsx prayer.ts --city Bandung --days 1 --refresh   # minta data baru
npx tsx prayer.ts --city Bandung --days 1 --no-cache  # tanpa membaca atau menulis cache respons
npx tsx muslim.ts readers --offline                   # setelah pernah mengambil daftar qari
npm run clear-cache                                  # hapus cache respons
```

| Data | Masa segar | Keterangan |
|---|---|---|
| Jadwal dan estimasi lokasi IP | 6 jam | Jalankan `geo --refresh` setelah berganti jaringan |
| Metadata audio per ayat | 24 jam | Berisi URL dan informasi berkas, bukan MP3 |
| Qari, tautan Quran, tautan doa dan JSON konten CDN | 7 hari | Arsip ZIP Quran untuk `--cdn` tetap perlu diunduh |
| Aset APK dan indeks wilayah | Berkas lokal | Tidak ikut dihapus oleh `clear-cache` |

`source: "network"` berarti hasil diambil dari server, `"cache"` menandai penggunaan cache segar, dan `"stale"` menandai cache lama. `--refresh` mencoba jaringan terlebih dahulu dan masih bisa kembali ke cache lama. Untuk memeriksa respons server tanpa cadangan, gunakan `--no-cache`.

Untuk menjalankan perintah terjadwal, tersedia `MUSLIMCLI_OFFLINE=1`, `MUSLIMCLI_REFRESH=1`, dan `MUSLIMCLI_NO_CACHE=1`. `MUSLIMCLI_DEBUG=1` menampilkan detail kesalahan. Pengaturan cache respons terpisah dari penyimpanan token tamu.

> [!IMPORTANT]
> Simpan `visitor_token.txt` dan `data/cache/` secara privat. Permintaan jadwal mengirim koordinat ke layanan Muslim Daily. Keluaran `--json` juga bisa memuat koordinat, label alamat, atau identitas tamu. Hapus data pribadi sebelum membagikan contoh.

## Jika terjadi kendala

| Gejala | Langkah pemeriksaan |
|---|---|
| Jam Asar berbeda beberapa menit dari azan masjid | Cocokkan tanggal, titik lokasi, zona, `--method` dan `--asr` dengan jadwal tertulis masjid. Waktu azan yang terdengar belum tentu sama dengan jadwal tertulis. Label metode `20` bukan bukti bahwa waktu diambil langsung dari jadwal resmi Kemenag setempat. |
| Jadwal selisih satu jam | Periksa `time_zone` pada JSON. Untuk koordinat Bali, misalnya, tambahkan `--tz Asia/Makassar`. |
| Desa yang dipilih keliru | Gunakan `--hits` dan `--dekat`, lalu periksa kecamatan sebelum memakai `--pilih`. Jika titik desa kurang tepat, gunakan koordinat masjid. |
| `Mode offline: cache ... belum ada` | Jalankan permintaan yang sama sekali dengan internet. Lokasi, metode, zona atau rentang tanggal lain bisa membutuhkan data tambahan. |
| Token kedaluwarsa | Jalur jadwal mencoba memperbarui token sekali. Jika masalah berlanjut, jalankan `npx tsx prayer.ts --city Bandung --reset-token --refresh`. |
| APK atau entri ZIP tidak ditemukan | Periksa nama dan versi APK di direktori proyek. Untuk teks surah tanpa APK, gunakan `--cdn` saat online. |
| Daftar audio kosong | Pastikan `--reader` sama persis dengan ID dari `readers` dan `--surah` berada dalam rentang 1–114. |
| Bentuk respons jadwal tidak sesuai | Coba `--no-cache`, lalu catat nama endpoint, status, dan kode aplikasi. Jika berulang, laporkan contoh yang sudah disamarkan. |

## Untuk pengembang

### Integrasi bot atau dashboard

Jalankan `npx tsx contoh.ts` untuk contoh yang tersedia di repositori. Untuk memilih wilayah secara eksplisit, simpan contoh berikut sebagai `jadwal.ts` di samping `prayer.ts`, lalu jalankan `npx tsx jadwal.ts`:

```ts
import { prayerTimes } from "./prayer.ts";

const jadwal = await prayerTimes({
  place: "Panguragan Wetan",
  placeLevel: "desa",
  near: "Cirebon",
  days: 1,
});

const hari = jadwal.times[0];
if (!hari) throw new Error("Belum ada jadwal untuk lokasi ini");

console.log({
  desa: jadwal.place.name,
  zona: jadwal.time_zone,
  subuh: hari.fajr,
  maghrib: hari.maghrib,
  sumber: jadwal.source,
});
```

Untuk antarmuka pemilihan lokasi, panggil `searchPlaces(nama, dekat, "desa")`, tampilkan `placeLabel()` untuk tiap hasil, lalu teruskan koordinat dan zona pilihan ke `prayerTimes()`. Fungsi `qibla(lat, lng)` dapat dipakai terpisah tanpa jaringan. Lihat [panduan jadwal](PANDUAN_JADWAL.md) untuk contoh pemanggilan lainnya.

### Struktur proyek

| Berkas | Peran |
|---|---|
| [`muslim.ts`](muslim.ts) | Menu interaktif, pembacaan ZIP/XML, Quran, dzikir, doa dan kalender |
| [`prayer.ts`](prayer.ts) | Pemilihan lokasi, token tamu, jadwal, kiblat dan fungsi TypeScript |
| [`wilayah.ts`](wilayah.ts) | Sinkronisasi, pencarian nama dan penentuan zona dari indeks wilayah |
| [`net.ts`](net.ts) | Permintaan JSON, percobaan ulang, cache dan ringkasan kesalahan |
| [`cities.json`](cities.json), [`data/`](data/) | Daftar kota, indeks wilayah terkompresi dan atribusi |
| [`contoh.ts`](contoh.ts) | Pemakaian `prayerTimes()` untuk kota dan koordinat manual |

## Berkontribusi

Jika jadwal untuk suatu daerah tampak keliru, [buka issue](https://github.com/ruvantixaofficial/muslimcli/issues) dengan perintah yang dijalankan, tanggal, nama daerah, dan zona waktu yang ditampilkan. Untuk nama desa yang sama, sertakan kecamatan atau kabupatennya agar hasil pencarian bisa diulang. Tidak perlu membagikan koordinat rumah atau isi `visitor_token.txt`.

Untuk mengusulkan perbaikan kode, jalankan `npm run typecheck`, coba perintah yang terdampak, lalu sertakan contoh hasil sebelum dan sesudah di pull request.

## Komunitas Ruvantixa

Gabung untuk bertanya tentang `muslimcli`, berbagi contoh penggunaan, atau mendiskusikan ide integrasi.

- Grup Telegram: [Ruvantixa Community](https://t.me/RuvantixaCommunity)
- Telegram pengelola: [@ruvantixa](https://t.me/ruvantixa)
- WhatsApp: [085861729278](https://wa.me/6285861729278)
- Laporan bug dan usulan fitur: [GitHub Issues](https://github.com/ruvantixaofficial/muslimcli/issues)

## Donasi

Jika `muslimcli` membantu, Anda bisa mendukung pengembangannya melalui **[ruvantixa.com/donate](https://ruvantixa.com/donate)**.
