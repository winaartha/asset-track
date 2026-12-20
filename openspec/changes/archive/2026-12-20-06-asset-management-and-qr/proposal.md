# Proposal

## Why

Inti nilai produk AssetTrack adalah pencatatan aset tetap beridentitas unik per kantor, pemisahan tegas antara kondisi fisik dan status operasional, jejak audit aktivitas yang tidak dapat diubah, unggah foto ke object storage, serta pemindaian QR Code secara cepat dari perangkat mobile.

## What Changes

- Mengimplementasikan CRUD aset tetap dengan pemisahan `home_office_id` dan `current_office_id`, kuota `max_assets`, unggah maksimal 5 foto ke S3/MinIO, pencarian/filter/pagination, dan `asset_activity_logs` (*append-only*).
- Mengimplementasikan state machine validasi Kondisi Fisik (`good`, `damaged`, `under_repair`) vs Status Operasional (`available`, `borrowed`, `under_maintenance`, `retired`, `lost`).
- Mengimplementasikan QR Code payload generator, preview & share/simpan QR satuan, serta pemindai QR kamera di aplikasi mobile.

## Capabilities

### New Capabilities
- `asset-registry`: Pengelolaan siklus hidup aset tetap, validasi kuota aset, foto aset, pencarian, dan riwayat aktivitas.
- `asset-condition-status`: Penegakan pemisahan kondisi fisik dengan status operasional serta aturan transisi yang konsisten.
- `qr-code-tracking`: Pembuatan identitas QR Code unik, ekspor gambar QR satuan, dan pemindaian QR aman dalam lingkup perusahaan.

### Modified Capabilities
<!-- Tidak ada -->

## Impact

- Menambah modul `assets` di `apps/api` beserta tabel `assets`, `asset_photos`, dan `asset_activity_logs`.
- Menambah layar Asset List, Asset Form, Asset Detail, dan QR Code Scanner di `apps/mobile`.
