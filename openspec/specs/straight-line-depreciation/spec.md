# straight-line-depreciation Specification

## Purpose

Menghitung akumulasi penyusutan dan nilai buku aset tetap secara dinamis menggunakan metode garis lurus pro-rata harian lengkap dengan batas nilai residu dan penghentian penyusutan.

## Requirements

### Requirement: Perhitungan Straight-Line Pro-Rata Harian Dinamis
Sistem SHALL menghitung penyusutan tahunan, penyusutan bulanan, akumulasi penyusutan hingga tanggal evaluasi, dan nilai buku saat ini secara dinamis menggunakan metode garis lurus pro-rata harian.

#### Scenario: Perhitungan nilai buku aset pada hari berjalan
- **GIVEN** aset `is_depreciable = true` memiliki harga perolehan Rp15.000.000, nilai residu Rp1.000.000, umur ekonomis 60 bulan, dan mulai menyusut pada tanggal perolehan
- **WHEN** sistem menghitung penyusutan pada hari ke-180 sejak tanggal mulai
- **THEN** sistem mengembalikan akumulasi penyusutan proporsional terhadap jumlah hari berjalan dan nilai buku sebesar harga perolehan dikurangi akumulasi penyusutan

### Requirement: Penanganan Aset Non-Depreciable dan Batas Minimum Nilai Residu
Sistem MUST menjaga nilai buku tidak pernah lebih rendah dari nilai residu dan tidak menyusutkan aset dengan `is_depreciable = false`.

#### Scenario: Aset telah melewati akhir umur ekonomis
- **GIVEN** aset telah melewati seluruh bulan umur ekonomisnya
- **WHEN** sistem menghitung nilai buku aset tersebut
- **THEN** akumulasi penyusutan berhenti pada selisih harga perolehan dengan nilai residu dan nilai buku tepat sama dengan `residual_value`

#### Scenario: Aset ditandai tidak dapat disusutkan
- **GIVEN** aset memiliki `is_depreciable = false` dan harga perolehan Rp100.000.000
- **WHEN** sistem menampilkan detail penyusutan aset tersebut
- **THEN** akumulasi penyusutan bernilai Rp0 dan nilai buku tetap sebesar Rp100.000.000

### Requirement: Pembekuan Penyusutan saat Retired atau Lost dan Recalculation saat Edit
Sistem MUST menghentikan akumulasi penyusutan pada tanggal aset berstatus `retired` atau `lost`, serta menghitung ulang dari awal disertai pencatatan audit log bila parameter finansial diubah.

#### Scenario: Aset dinyatakan hilang atau dipensiunkan
- **GIVEN** aset aktif menyusut diubah status operasionalnya menjadi `retired` atau `lost` pada tanggal T
- **WHEN** nilai buku aset dievaluasi pada tanggal T+30
- **THEN** perhitungan penyusutan berhenti pada tanggal T dan nilai buku tidak berkurang lagi setelah tanggal T

#### Scenario: Perubahan harga perolehan atau umur ekonomis setelah berjalan
- **GIVEN** aset sudah memiliki parameter penyusutan sebelumnya
- **WHEN** pengguna berwenang mengubah `purchase_price` atau `useful_life_months`
- **THEN** sistem menghitung ulang nilai buku secara dinamis menggunakan parameter baru dan mencatat nilai lama serta nilai baru ke dalam riwayat aktivitas aset

### Requirement: Pencantuman Disclaimer Penyusutan Non-Akuntansi Resmi
Aplikasi mobile dan laporan penyusutan SHALL menampilkan keterangan eksplisit bahwa perhitungan penyusutan merupakan estimasi manajerial internal dan belum tentu memenuhi seluruh standar akuntansi atau perpajakan resmi.

#### Scenario: Pengguna membuka layar ringkasan atau detail penyusutan
- **GIVEN** pengguna terotentikasi mengakses layar penyusutan aset
- **WHEN** layar selesai dimuat
- **THEN** sistem menampilkan teks disclaimer estimasi nilai aset secara jelas
