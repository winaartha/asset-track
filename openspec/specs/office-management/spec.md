# office-management Specification

## Purpose

Mengelola kantor atau cabang dalam satu perusahaan beserta penegakan batasan jumlah kantor maksimal sesuai paket langganan perusahaan.

## Requirements

### Requirement: Pembuatan Kantor Cabang dengan Validasi Kuota Paket
Sistem MUST memeriksa batas `max_offices` dari paket langganan perusahaan sebelum membuat kantor baru dan menolak pembuatan jika kuota tercapai atau perusahaan berstatus Soft Lock.

#### Scenario: Perusahaan Free Tier mencoba membuat kantor kedua
- **GIVEN** perusahaan menggunakan paket Free (`max_offices = 1`) dan telah memiliki 1 kantor
- **WHEN** `company_owner` mengirim permintaan membuat kantor baru
- **THEN** sistem menolak permintaan dengan HTTP `403` dan kode error kuota kantor tercapai beserta informasi upgrade

#### Scenario: Perusahaan Pro Tier membuat kantor tambahan dalam batas kuota
- **GIVEN** perusahaan menggunakan paket Pro (`max_offices = 5`) dan baru memiliki 1 kantor
- **WHEN** `company_owner` mengirim data kantor baru yang valid
- **THEN** sistem menyimpan kantor baru tersebut dan menautkannya ke `company_id` perusahaan

### Requirement: Pembatasan Akses Edit Kantor oleh Office Admin
Sistem SHALL membatasi `office_admin` hanya dapat melihat detail dan mengedit informasi kantor tempat ia ditugaskan, bukan menambah kantor baru atau mengedit kantor cabang lain.

#### Scenario: Office Admin mencoba mengedit informasi kantor cabang lain
- **GIVEN** pengguna adalah `office_admin` yang terikat pada Kantor A
- **WHEN** pengguna mengirim permintaan pembaruan data Kantor B dalam perusahaan yang sama
- **THEN** sistem menolak permintaan dengan HTTP `403 Forbidden`
