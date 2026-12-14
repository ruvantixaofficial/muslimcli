# muslimcli

CLI TypeScript berbahasa Indonesia untuk membaca jadwal sholat per lokasi, Al-Quran, dzikir, dan kalender Muslim Daily dari terminal. Tidak perlu HP, emulator, atau login pribadi. Ini klien independen yang dibuat dari hasil analisis aplikasi Android Muslim Daily, bukan API resmi yang dijamin stabil.

## Mulai di sini

Diuji dengan Node.js 26 dan npm. Untuk mencoba jadwal Bandung dari terminal:

```bash
git clone https://github.com/ruvantixaofficial/muslimcli.git
cd muslimcli
npm ci
npx tsx prayer.ts --city Bandung --days 1
```

Hasilnya memuat koordinat dan zona waktu Bandung, jadwal satu hari dari Subuh sampai Isya, serta arah kiblat. Untuk memilih lokasi atau fitur lain lewat menu bernomor, jalankan `npx tsx muslim.ts menu`.

Perintah jadwal pertama membutuhkan internet. **APK tidak diperlukan untuk jadwal.** Untuk membaca aset bawaan (teks Quran Indonesia/Inggris, dzikir, atau kalender), letakkan salinan APK milik Anda dengan nama `muslim-daily-5-1-8-1-mcd.apk` di samping `muslim.ts`. APK tidak disertakan dan tidak perlu dipasang.

```bash
# Nama desa bisa sama: lihat kandidat, kemudian pilih dari pencarian yang sama.
npx tsx prayer.ts --desa Sukamaju --dekat Bogor --hits
npx tsx prayer.ts --desa Sukamaju --dekat Bogor --pilih 1 --days 7
npx tsx prayer.ts --lat -8.65 --lng 115.21 --tz Asia/Makassar --json

# Data jaringan: lihat qari, lalu minta daftar audio surah per ayat.
npx tsx muslim.ts readers
npx tsx muslim.ts audio --surah 112 --reader 1

# Aset APK lokal
npx tsx muslim.ts surah 112 --lang id
npx tsx muslim.ts dzikir --period pagi --nomor 1
npx tsx muslim.ts kalender --year 2026 --next
```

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

## Cache dan diagnosis

GET jadwal disimpan di `data/cache/` dengan masa segar 6 jam. Permintaan GET yang gagal sementara dicoba hingga tiga kali dengan jeda bertambah. Jika tersedia, cache lama dapat digunakan saat jaringan gagal. Dalam keluaran JSON jadwal, `source` menunjukkan `network`, `cache`, atau `stale`.

```bash
npx tsx prayer.ts --city Bandung --days 1 --offline   # sesudah pernah diambil
npx tsx prayer.ts --city Bandung --days 1 --refresh   # minta data baru
npm run typecheck
```

Token tamu, cache respons, dan APK tetap lokal. [Panduan jadwal](PANDUAN_JADWAL.md) mencakup pilihan metode, perbandingan kota, dan penggunaan `prayerTimes()` dari TypeScript.

## Berkontribusi

Jika jadwal untuk suatu daerah tampak keliru, [buka issue](https://github.com/ruvantixaofficial/muslimcli/issues) dengan perintah yang dijalankan, tanggal, nama daerah, dan zona waktu yang ditampilkan. Untuk nama desa yang sama, sertakan kecamatan atau kabupatennya agar hasil pencarian bisa diulang. Tidak perlu membagikan koordinat rumah atau isi `visitor_token.txt`.

Untuk mengusulkan perbaikan kode, jalankan `npm run typecheck`, coba perintah yang terdampak, lalu sertakan contoh hasil sebelum dan sesudah di pull request.

## Donasi

Jika `muslimcli` membantu, Anda bisa mendukung pengembangannya melalui **[ruvantixa.com/donate](https://ruvantixa.com/donate)**.
