# dashboards Specification

## Purpose

Menyajikan ringkasan metrik operasional aset, peminjaman, dan nilai buku secara real-time baik pada lingkup satu kantor maupun lintas seluruh kantor perusahaan.

## Requirements

### Requirement: Office Dashboard untuk Pemantauan Kantor Tunggal
Sistem SHALL menyediakan metrik Office Dashboard mencakup jumlah aset per status/kondisi, permintaan peminjaman/pengembalian tertunda, dan aktivitas terbaru pada kantor terkait.

#### Scenario: Office Admin membuka Office Dashboard
- **GIVEN** pengguna terotentikasi adalah `office_admin` atau `inventory_manager` pada Kantor A
- **WHEN** pengguna membuka layar Office Dashboard
- **THEN** sistem hanya menghitung dan menampilkan metrik aset serta peminjaman yang berkaitan dengan Kantor A

### Requirement: Company Dashboard Lintas Kantor dengan Nilai Penyusutan
Sistem SHALL menyediakan metrik Company Dashboard mencakup distribusi aset per kantor, status peminjaman & keterlambatan, total nilai perolehan, total akumulasi penyusutan, total nilai buku, dan status kuota langganan.

#### Scenario: Company Owner pada Paid Tier membuka Company Dashboard
- **GIVEN** perusahaan berlangganan paket `Pro` dengan 3 kantor cabang dan pengguna adalah `company_owner`
- **WHEN** pengguna membuka Company Dashboard
- **THEN** sistem menampilkan agregasi aset lintas 3 kantor beserta total akumulasi penyusutan dan nilai buku saat ini
