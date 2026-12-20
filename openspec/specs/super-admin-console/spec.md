# super-admin-console Specification

## Purpose

Menyediakan kemampuan khusus bagi Super Admin di dalam aplikasi mobile yang sama untuk memantau perusahaan penyewa, status langganan, dan menyesuaikan konfigurasi paket untuk operasional dan pengujian.

## Requirements

### Requirement: Pemantauan Tenant dan Konfigurasi Paket oleh Super Admin
Sistem SHALL menampilkan layar dan endpoint manajemen platform hanya kepada `super_admin` untuk melihat daftar perusahaan, memantau subscription, serta mengubah konfigurasi limit paket atau status langganan untuk pengujian.

#### Scenario: Super Admin menyesuaikan status atau paket perusahaan untuk pengujian
- **GIVEN** pengguna terotentikasi memiliki role `super_admin`
- **WHEN** pengguna membuka daftar perusahaan dan mengubah paket atau limit suatu perusahaan
- **THEN** sistem memperbarui data paket/langganan perusahaan tersebut dan mencatat perubahan pada log audit platform

#### Scenario: Pengguna tenant biasa mencoba mengakses endpoint Super Admin
- **GIVEN** pengguna terotentikasi memiliki role `company_owner` atau role perusahaan/kantor lainnya
- **WHEN** pengguna memanggil endpoint `/api/v1/super-admin/*`
- **THEN** sistem menolak permintaan dengan HTTP `403 Forbidden`
