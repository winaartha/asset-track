# Design

## Context

Lihat `proposal.md` dan `prd.md` Bagian 9 dan 22. Modul ini berada di urutan terakhir pembangunan karena mengkonsumsi data dari `offices` (`05`), `assets` (`06`), `depreciation` (`07`), `borrowings` (`08`), dan `subscriptions` (`04`).

## Goals / Non-Goals

**Goals:**
- Menyediakan endpoint Office Dashboard & Company Dashboard yang responsif dan akurat terhadap scope role serta paket langganan.
- Menyediakan 10 generator laporan terpadu yang mengembalikan JSON terpaginasi untuk preview mobile serta stream `text/csv` atau `application/pdf` (`ReportLab`) saat parameter `?format=csv|pdf` dipilih.

**Non-Goals:**
- Tidak mencakup manajemen notifikasi In-App/Email karena sudah dibangun lebih awal pada modul `03-notifications-center`.

## Decisions

1. **ReportLab (Pure Python) untuk Generator PDF**
   - *Rasional*: `ReportLab` tidak bergantung pada library sistem eksternal (GTK/Pango/Cairo seperti WeasyPrint) sehingga berjalan konsisten di Windows maupun Docker Linux, serta menghasilkan tabel PDF bersih lengkap dengan header perusahaan, tanggal cetak, filter aktif, dan catatan kaki disclaimer penyusutan.
2. **Satu Query Service untuk Preview, CSV, dan PDF**
   - *Rasional*: Menghindari duplikasi logika filter dan perhitungan antar format output. `ReportQueryService` menghasilkan baris terstruktur yang langsung dikonsumsi oleh presenter JSON (paginasi), CSV (`csv.writer`), dan PDF (`ReportLab Table`).

## Risks / Trade-offs

- **Ekspor PDF dengan jumlah baris sangat besar dapat memakan memori** → Mitigasi: batasi ukuran halaman/ekspor wajar (mis. hingga 2.000 baris per ekspor PDF di Versi 1.0) dan gunakan streaming response untuk CSV.
