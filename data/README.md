# data/wilayah-id.json.gz

Indeks wilayah Indonesia untuk pencarian desa/kecamatan di `prayer.ts`.

- **Isi:** 34 provinsi, 514 kabupaten/kota, 7.215 kecamatan, 80.532 desa/kelurahan.
- **Field per desa:** kode Kemendagri, nama, indeks kecamatan, lintang, bujur, kode pos.
- **Ukuran:** ±1,1 MB (gzip). Dimuat ke memori saat pertama kali dipakai.
- **Sumber:** [open-admin-data/indonesia-administrative-divisions](https://github.com/open-admin-data/indonesia-administrative-divisions),
  disusun dari data Kepmendagri melalui [cahyadsn/wilayah](https://github.com/cahyadsn/wilayah).
- **Lisensi:** CC-BY-4.0. Jika data ini dipakai ulang, sertakan atribusi di atas.
- **Dibuat:** lihat field `dibuat` di dalam file.

Titik kecamatan dihitung sebagai rata-rata koordinat desa/kelurahannya. Desa yang
tidak punya koordinat di sumber diisi dengan titik kecamatannya.

Perbarui data dengan:

```bash
npx tsx wilayah.ts sync
# atau
npx tsx prayer.ts --sync-wilayah
```

## data/cache/

Dibuat otomatis oleh `net.ts`. Berisi respons API yang sudah diambil (jadwal
sholat, tautan Quran, Asmaul Husna, dan sejenisnya) supaya perintah berikutnya
tidak selalu memanggil server. Aman dihapus kapan saja:

```bash
npx tsx prayer.ts --clear-cache
```

Berkas di sini bukan bagian dari data wilayah dan tidak perlu disertakan saat
membagikan proyek.
