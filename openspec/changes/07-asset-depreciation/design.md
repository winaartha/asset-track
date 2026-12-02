# Design

## Context

Lihat `proposal.md` dan `prd.md` Bagian 5 dan 14. Penyusutan dihitung dinamis (*on-the-fly*) tanpa background cron closing bulanan agar perubahan parameter langsung tercermin dan implementasi Versi 1.0 tetap ringkas.

## Goals / Non-Goals

**Goals:**
- Menyediakan `DepreciationCalculatorService` deterministik berbasis `Decimal` (`ROUND_HALF_UP`) yang dapat dipanggil untuk 1 aset maupun agregasi daftar aset (Dashboard & Reports).
- Mengintegrasikan pengisian `depreciation_stopped_at` secara otomatis pada transisi ke `retired`/`lost` (termasuk dari alur insiden peminjaman).

**Non-Goals:**
- Tidak mengimplementasikan metode *Declining Balance* atau *Units of Production* (ditunda ke Fase 2).
- Tidak membuat tabel ledger penyusutan bulanan terpisah pada Versi 1.0.

## Decisions

1. **Kalender Aktual untuk `total_useful_days`**
   - *Rasional*: Menggunakan `dateutil.relativedelta` (`end_of_life = start_date + relativedelta(months=useful_life_months)`) sehingga jumlah hari total memperhitungkan tahun kabisat secara akurat.
2. **Retroactive Recalculation + Audit Trail**
   - *Rasional*: Karena perhitungan bersifat dinamis, mengubah `purchase_price`, `residual_value`, `useful_life_months`, atau `depreciation_start_date` secara natural menghasilkan angka baru mulai dari awal; perubahan parameter wajib masuk ke `asset_activity_logs` dengan event `FINANCIAL_UPDATED`.
3. **Presisi `Decimal` di Python & `NUMERIC(15,2)` di PostgreSQL**
   - *Rasional*: Menghindari error pembulatan biner `float` pada kalkulasi keuangan Rupiah.

## Risks / Trade-offs

- **Agregasi nilai buku ratusan/ribuan aset untuk Dashboard/Reports** → Mitigasi: hitung nilai buku per baris dalam satu query `SELECT` aset aktif (tanpa N+1 query); untuk ribuan aset di FastAPI/Python operasi `Decimal` in-memory tetap berlangsung dalam hitungan milidetik.
