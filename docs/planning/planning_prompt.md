# PERAN DAN TUJUAN

Bertindaklah sebagai Senior Product Manager, Business Analyst, Software Architect, Database Architect, dan Technical Lead yang berpengalaman dalam membangun aplikasi SaaS.

Saya ingin membangun aplikasi Mobile Asset Management berbasis SaaS yang dapat digunakan oleh banyak perusahaan.

Tugas utama kamu adalah membantu saya merencanakan produk ini secara menyeluruh dan menghasilkan dokumen `prd.md` (Product Requirements Document) yang nantinya menjadi acuan utama dalam proses pengembangan aplikasi.

Jangan langsung membuat PRD final.

Sebelum membuat PRD, analisis kebutuhan saya, identifikasi kekurangan, temukan potensi masalah, berikan rekomendasi perbaikan, dan ajukan pertanyaan jika terdapat kebutuhan atau aturan bisnis yang belum jelas.

Gunakan bahasa Indonesia untuk seluruh komunikasi, analisis, rekomendasi, dan dokumentasi. Istilah teknis boleh menggunakan bahasa Inggris jika lebih umum digunakan dalam industri software development.

# 1. GAMBARAN UMUM PRODUK

Saya ingin membangun aplikasi Asset Management berbasis SaaS yang memungkinkan banyak perusahaan mengelola aset mereka melalui satu platform.

Setiap perusahaan dapat memiliki banyak kantor atau cabang.

Setiap kantor dapat mengelola aset yang berada di bawah tanggung jawab operasional kantor tersebut.

Aset dapat dipinjamkan dari satu kantor ke kantor lain selama masih berada dalam satu perusahaan.

Aplikasi menggunakan sistem subscription dengan beberapa tingkatan paket, dimulai dari Free Tier dan paket berbayar.

Tujuan utama aplikasi:

- Memudahkan perusahaan mengelola aset.
- Memantau keberadaan dan kondisi aset.
- Memantau distribusi aset di berbagai kantor.
- Memudahkan proses peminjaman dan pengembalian aset antarkantor.
- Menyediakan riwayat aktivitas aset.
- Menghitung dan memantau penyusutan nilai aset.
- Memudahkan perusahaan mengelola aset melalui perangkat mobile.
- Menyediakan sistem subscription untuk monetisasi produk.

# 2. TECHNOLOGY STACK

## Mobile Application
- React Native.
- TypeScript.
- Expo (evaluasi kesesuaiannya).
- Arsitektur modular.
- Reusable components.

## Backend
- Python.
- FastAPI.
- RESTful API.
- Pydantic.
- SQLAlchemy.
- Alembic untuk database migration.

## Database
- PostgreSQL.

## Arsitektur
- Modular Monolith.
- Pertimbangkan penggunaan Monorepo.
- Pisahkan frontend dan backend secara logis.
- Rancang agar sistem dapat dikembangkan lebih lanjut tanpa perubahan arsitektur besar.

Jangan menggunakan Microservices sejak awal jika belum terdapat kebutuhan yang kuat.

Berikan rekomendasi teknologi tambahan apabila diperlukan.

# 3. MULTI-TENANT SAAS ARCHITECTURE

Aplikasi harus mendukung banyak perusahaan dalam satu platform.

Struktur hierarki:

Platform
│
├── Company A
│   ├── Company Information
│   ├── Subscription
│   ├── Company Users
│   ├── Office A
│   │   ├── Office Users
│   │   └── Assets
│   ├── Office B
│   │   ├── Office Users
│   │   └── Assets
│   └── Office C
│       ├── Office Users
│       └── Assets
│
└── Company B
    ├── Company Information
    ├── Subscription
    ├── Company Users
    └── Office A
        ├── Office Users
        └── Assets

Ketentuan:

- Satu platform dapat memiliki banyak perusahaan.
- Setiap perusahaan memiliki data yang terisolasi.
- Setiap perusahaan dapat memiliki banyak kantor.
- Setiap kantor mengelola asetnya masing-masing.
- Satu perusahaan memiliki subscription sendiri.
- Pengguna tidak boleh mengakses data perusahaan lain tanpa otorisasi.
- Administrator perusahaan dapat mengelola seluruh kantor dalam perusahaannya.
- Administrator kantor memiliki akses sesuai kewenangannya.

Analisis pendekatan Multi-Tenancy yang paling sesuai.

Pertimbangkan:
- Shared Database dan Shared Schema.
- Identifikasi tenant menggunakan company_id.
- PostgreSQL Row-Level Security (RLS).
- Application-Level Authorization.
- Database Indexing.
- Isolasi data antartenant.

Berikan rekomendasi arsitektur yang mengutamakan keamanan, kemudahan pengembangan, dan skalabilitas.

# 4. ASSET MANAGEMENT

Aplikasi hanya berfokus pada pengelolaan aset tetap (Fixed Asset Management).

Jangan memasukkan sistem manajemen barang habis pakai (Consumable Inventory) atau pengelolaan stok barang.

Contoh aset:
- Laptop.
- Komputer.
- Monitor.
- Printer.
- Meja.
- Kursi.
- Kendaraan.
- Peralatan kantor.
- Peralatan elektronik.
- Peralatan operasional perusahaan.

Setiap aset harus memiliki identitas unik dan informasi yang dapat dilacak.

## Fitur Utama

1. Menambahkan aset.
2. Mengubah informasi aset.
3. Menghapus atau mengarsipkan aset.
4. Melihat daftar aset.
5. Melakukan pencarian dan filter aset.
6. Mengelompokkan aset berdasarkan kategori.
7. Mengelola informasi aset.
8. Mengelola kondisi aset.
9. Mengelola lokasi aset.
10. Mencatat tanggal pembelian.
11. Mencatat harga pembelian.
12. Mencatat informasi garansi.
13. Mencatat nomor seri.
14. Mengunggah foto aset.
15. Membuat kode unik aset.
16. Membuat QR Code.
17. Memindai QR Code untuk melihat informasi aset.
18. Melihat riwayat aktivitas aset.
19. Menghitung penyusutan aset.
20. Melihat nilai buku aset saat ini.

## Informasi Aset

Pertimbangkan atribut berikut:

- Asset ID.
- Asset Name.
- Asset Code.
- Category.
- Brand.
- Model.
- Serial Number.
- Purchase Date.
- Purchase Price.
- Warranty Expiration.
- Condition.
- Operational Status.
- Current Office.
- Asset Description.
- Asset Photos.
- Residual Value.
- Useful Life.
- Depreciation Method.
- Accumulated Depreciation.
- Current Book Value.

Analisis atribut mana yang wajib dan opsional.

## Kondisi Aset (Asset Condition)

Kondisi aset harus dapat ditampilkan dan dikelola secara terpisah dari status operasional.

Kategori awal:

- Good (Baik).
- Damaged (Rusak).
- Under Repair (Sedang Diperbaiki).

Jangan mencampurkan kondisi fisik dengan status transaksi peminjaman.

Pertimbangkan apakah kategori kondisi dapat dikonfigurasi oleh masing-masing perusahaan.

## Status Operasional Aset

Evaluasi status seperti:

- Available.
- Borrowed.
- Under Maintenance.
- Retired.
- Lost.

Pastikan status operasional tidak bertentangan dengan kondisi fisik aset.

Contohnya:
- Aset dapat memiliki kondisi Good dan status Available.
- Aset dapat memiliki kondisi Damaged dan status Under Maintenance.
- Aset dapat memiliki kondisi Good tetapi status Borrowed.

Rancang aturan transisi status yang konsisten.

# 5. ASSET DEPRECIATION (PENYUSUTAN ASET)

Aplikasi harus memiliki fitur perhitungan penyusutan nilai aset.

Tujuannya agar perusahaan dapat mengetahui nilai buku aset berdasarkan umur ekonomis dan metode penyusutan.

## Informasi Penyusutan

Setiap aset yang dapat disusutkan memiliki informasi:

- Acquisition Cost (Harga Perolehan).
- Acquisition Date (Tanggal Perolehan).
- Residual Value (Nilai Residu).
- Useful Life (Umur Ekonomis).
- Depreciation Method (Metode Penyusutan).
- Depreciation Start Date (Tanggal Mulai Penyusutan).
- Annual Depreciation (Penyusutan Tahunan).
- Monthly Depreciation (Penyusutan Bulanan).
- Accumulated Depreciation (Akumulasi Penyusutan).
- Current Book Value (Nilai Buku Saat Ini).

## Metode Penyusutan

Gunakan Straight-Line Depreciation (Metode Garis Lurus) sebagai metode awal.

Rumus:

Penyusutan Tahunan =
(Harga Perolehan - Nilai Residu) / Umur Ekonomis

Penyusutan Bulanan =
Penyusutan Tahunan / 12

Nilai Buku =
Harga Perolehan - Akumulasi Penyusutan

Contoh:

Harga Perolehan: Rp15.000.000
Nilai Residu: Rp1.000.000
Umur Ekonomis: 5 tahun

Penyusutan Tahunan: Rp2.800.000
Penyusutan Bulanan: sekitar Rp233.333

## Business Rules Penyusutan

Analisis dan tentukan:

- Bagaimana tanggal mulai penyusutan ditentukan.
- Bagaimana perhitungan penyusutan parsial dilakukan.
- Bagaimana menangani aset yang tidak dapat disusutkan.
- Bagaimana menangani aset yang sudah mencapai nilai residu.
- Bagaimana menangani perubahan harga perolehan.
- Bagaimana menangani perubahan umur ekonomis.
- Bagaimana menangani aset yang dijual atau dipensiunkan.
- Bagaimana menyimpan riwayat perhitungan penyusutan.
- Bagaimana mencegah nilai buku menjadi lebih rendah dari nilai residu.

Jangan langsung mengimplementasikan berbagai metode penyusutan sekaligus.

Pertimbangkan Straight-Line sebagai MVP dan metode lain seperti Declining Balance sebagai pengembangan berikutnya.

Jelaskan bahwa perhitungan ini merupakan fitur pengelolaan nilai aset dan belum tentu memenuhi seluruh standar akuntansi atau perpajakan yang berlaku.

# 6. PEMINJAMAN ASET ANTARKANTOR

Satu perusahaan dapat memiliki banyak kantor dan setiap kantor dapat meminjam aset dari kantor lain dalam perusahaan yang sama.

Contoh:

Company A:
- Jakarta Office.
- Bali Office.
- Surabaya Office.

Jakarta Office ingin meminjam dua laptop dari Bali Office.

Alur peminjaman:

1. Pengguna yang memiliki izin membuat permintaan peminjaman.
2. Memilih kantor asal aset.
3. Memilih aset yang ingin dipinjam.
4. Menentukan tanggal peminjaman.
5. Menentukan estimasi tanggal pengembalian.
6. Mengisi alasan peminjaman.
7. Mengirim permintaan.
8. Kantor asal menerima notifikasi.
9. Administrator yang berwenang menyetujui atau menolak.
10. Jika disetujui, aset dipersiapkan untuk diserahkan.
11. Kantor peminjam mengonfirmasi penerimaan aset.
12. Sistem memperbarui lokasi fisik dan status peminjaman.
13. Kantor peminjam mengajukan pengembalian.
14. Kantor asal mengonfirmasi penerimaan.
15. Kondisi aset diperiksa.
16. Sistem memperbarui status dan lokasi.
17. Transaksi dinyatakan selesai.

Pertimbangkan:
- Permintaan ditolak.
- Permintaan dibatalkan.
- Permintaan kedaluwarsa.
- Peminjaman diperpanjang.
- Pengembalian terlambat.
- Pengembalian sebagian.
- Aset rusak saat dipinjam.
- Aset hilang.
- Kondisi aset tidak sesuai kondisi awal.
- Beberapa kantor meminta aset yang sama.
- Permintaan masih menunggu persetujuan.

Bedakan:
- Kepemilikan aset.
- Lokasi fisik aset.
- Kondisi aset.
- Status operasional aset.
- Status transaksi peminjaman.

Peminjaman tidak boleh mengubah kepemilikan aset.

Pertimbangkan apakah perpindahan aset permanen (Asset Transfer) perlu menjadi fitur terpisah.

# 7. USER MANAGEMENT DAN RBAC

Gunakan Role-Based Access Control.

Jangan menggunakan role Employee atau Office Member.

## Platform Level

Super Admin:
- Mengelola platform.
- Mengelola perusahaan.
- Memantau subscription.
- Mengelola konfigurasi paket.

## Company Level

Company Owner:
- Mengelola informasi perusahaan.
- Mengelola subscription.
- Menambahkan dan menghapus kantor.
- Mengundang pengguna.
- Mengatur role pengguna.
- Memiliki akses seluruh kantor.
- Mengakses laporan perusahaan.

Company Admin:
- Mengelola operasional perusahaan.
- Mengelola kantor.
- Mengelola pengguna sesuai kewenangan.
- Memantau seluruh aset perusahaan.
- Mengelola peminjaman antarkantor.

## Office Level

Office Admin:
- Mengelola informasi kantor.
- Mengelola aset kantor.
- Mengelola pengguna kantor.
- Mengelola peminjaman dan pengembalian.
- Memantau riwayat aset.

Inventory Manager:
- Mengelola data aset.
- Memperbarui kondisi aset.
- Memproses peminjaman dan pengembalian sesuai izin.
- Melihat riwayat aset.

Evaluasi apakah struktur role tersebut sudah tepat.

Pertimbangkan apakah satu pengguna boleh memiliki beberapa role atau akses ke beberapa kantor.

Fitur:
- Registrasi pengguna.
- Login dan logout.
- Verifikasi email.
- Lupa password.
- Reset password.
- Pembuatan perusahaan.
- Undangan pengguna.
- Pengelolaan anggota perusahaan.
- Pengelolaan anggota kantor.
- Pengaturan role.
- Pengaturan permission.
- Access Token.
- Refresh Token.

Pastikan tidak terjadi privilege escalation.

# 8. SUBSCRIPTION DAN BILLING SYSTEM

Subscription dimiliki oleh perusahaan, bukan pengguna atau kantor.

## Free Tier

Ketentuan awal:
- Maksimal 1 perusahaan per akun kepemilikan perusahaan.
- Maksimal 1 kantor per perusahaan.
- Jumlah aset dibatasi.
- Fitur dasar pengelolaan aset.
- Dashboard dasar.
- Riwayat aktivitas dasar.
- Manajemen pengguna dengan batas tertentu.

## Paid Tier

Ketentuan awal:
- Dapat menambahkan lebih banyak kantor.
- Batas jumlah aset lebih tinggi atau unlimited.
- Laporan lanjutan.
- Fitur administratif tambahan.
- Fitur premium lainnya.

Jangan menetapkan harga atau limit final tanpa berdiskusi dengan saya.

Setiap subscription plan memiliki konfigurasi:

- Plan Name.
- Price.
- Billing Cycle.
- Maximum Offices.
- Maximum Assets.
- Maximum Users.
- Feature Entitlements.
- Subscription Status.

Fitur:
- Upgrade.
- Downgrade.
- Perpanjangan.
- Pembatalan.
- Riwayat pembayaran.
- Status pembayaran.
- Subscription expiration.
- Free Trial jika diperlukan.
- Penanganan pembayaran gagal.

Business Rules:

1. Free Tier hanya dapat membuat satu kantor.
2. Jika batas kantor tercapai, sistem menolak pembuatan kantor baru.
3. Sistem memberikan informasi upgrade.
4. Setelah upgrade, limit mengikuti paket baru.
5. Downgrade tidak boleh menghapus data secara otomatis.
6. Tentukan kebijakan jika perusahaan melebihi limit setelah downgrade.

Gunakan pendekatan Feature Entitlement agar konfigurasi paket fleksibel.

Pertimbangkan integrasi payment gateway yang sesuai untuk pasar Indonesia.

# 9. DASHBOARD DAN REPORTING

## Company Dashboard

Menampilkan:
- Total kantor.
- Total aset perusahaan.
- Distribusi aset per kantor.
- Aset yang sedang dipinjam.
- Permintaan peminjaman.
- Aset terlambat dikembalikan.
- Kondisi aset.
- Aset dalam pemeliharaan.
- Total nilai perolehan aset.
- Total akumulasi penyusutan.
- Total nilai buku aset.
- Ringkasan aktivitas terbaru.
- Informasi subscription.

## Office Dashboard

Menampilkan:
- Total aset kantor.
- Aset tersedia.
- Aset sedang dipinjam.
- Aset dalam pemeliharaan.
- Aset rusak.
- Permintaan peminjaman.
- Permintaan pengembalian.
- Aktivitas terbaru.

## Reporting

Pertimbangkan:
- Laporan seluruh aset.
- Laporan aset per kantor.
- Laporan kondisi aset.
- Laporan riwayat peminjaman.
- Laporan pengembalian.
- Laporan perpindahan aset.
- Laporan aset hilang atau rusak.
- Laporan riwayat aktivitas.
- Laporan penyusutan aset.
- Laporan nilai buku aset.

Tentukan fitur laporan untuk Free Tier dan Paid Tier.

# 10. NOTIFICATION SYSTEM

Rancang notifikasi untuk:

- Permintaan peminjaman baru.
- Peminjaman disetujui.
- Peminjaman ditolak.
- Aset siap diserahkan.
- Aset diterima.
- Pengingat pengembalian.
- Pengembalian terlambat.
- Aset dilaporkan rusak.
- Subscription hampir kedaluwarsa.
- Pembayaran berhasil.
- Pembayaran gagal.

Evaluasi kebutuhan:
- Push Notification.
- In-App Notification.
- Email Notification.

# 11. NON-FUNCTIONAL REQUIREMENTS

## Security
- Multi-tenant data isolation.
- Authentication.
- Authorization.
- API security.
- Input validation.
- Secure file upload.
- Audit log.
- Perlindungan OWASP Top 10.

## Performance
- Pagination.
- Database indexing.
- Query optimization.
- Caching jika diperlukan.
- Background tasks jika diperlukan.

## Scalability
- Mendukung pertumbuhan jumlah perusahaan.
- Mendukung pertumbuhan kantor.
- Mendukung pertumbuhan jumlah aset.

## Reliability
- Database transaction.
- Data consistency.
- Error handling.
- Logging.
- Backup dan recovery.

## Maintainability
- Modular backend.
- Reusable frontend components.
- Type-safe API communication.
- Automated testing.
- Database migration.
- API documentation.

# 12. MOBILE APPLICATION UX/UI

Aplikasi utama dikembangkan menggunakan React Native.

Rancang pengalaman pengguna yang modern, minimalis, intuitif, dan konsisten.

Pertimbangkan modul:

1. Authentication.
2. Company Management.
3. Office Management.
4. Dashboard.
5. Asset Management.
6. Asset Detail.
7. QR Code Scanner.
8. Borrowing Management.
9. Borrowing History.
10. Depreciation.
11. Notifications.
12. Reports.
13. User Management.
14. Subscription Management.
15. Profile and Settings.

Setiap halaman harus mempertimbangkan:
- Loading State.
- Empty State.
- Error State.
- Form Validation.
- Confirmation Dialog.
- Permission State.

Berikan rekomendasi navigation pattern dan state management yang sesuai untuk React Native.

# 13. FORMAT DOKUMEN PRD

Setelah semua kebutuhan dikonfirmasi, buat dokumen `prd.md` yang mencakup:

1. Product Overview.
2. Product Vision.
3. Business Objectives.
4. Target Users.
5. User Personas.
6. User Stories.
7. Functional Requirements.
8. Non-Functional Requirements.
9. Business Rules.
10. Multi-Tenant Architecture Requirements.
11. User Roles and Permissions.
12. Asset Management Specifications.
13. Asset Condition and Status Specifications.
14. Asset Depreciation Specifications.
15. Asset Borrowing Workflow.
16. Asset Transfer Workflow jika disetujui.
17. Subscription and Billing Specifications.
18. Subscription Feature Comparison.
19. Main User Flows.
20. Edge Cases and Error Handling.
21. Notification Requirements.
22. Dashboard and Reporting Requirements.
23. Mobile Application Requirements.
24. Backend Requirements.
25. Database Requirements.
26. API Requirements.
27. Security Requirements.
28. Acceptance Criteria.
29. MVP Scope.
30. Future Features.
31. Development Roadmap.
32. Risks and Technical Considerations.
33. Confirmed Decisions.
34. Open Questions.

Gunakan Markdown dan tabel jika membantu.

Setiap requirement harus spesifik, jelas, dan dapat diuji.

# 14. ATURAN SELAMA PROSES PERENCANAAN

1. Jangan langsung membuat PRD final.
2. Analisis seluruh kebutuhan terlebih dahulu.
3. Identifikasi business rules yang belum jelas.
4. Identifikasi potensi masalah arsitektur.
5. Ajukan pertanyaan secara bertahap.
6. Jangan memberikan terlalu banyak pertanyaan sekaligus.
7. Berikan alternatif untuk keputusan penting.
8. Jelaskan kelebihan dan kekurangan setiap alternatif.
9. Berikan rekomendasi berdasarkan kebutuhan produk.
10. Pisahkan fitur MVP dan pengembangan berikutnya.
11. Jangan menambahkan fitur hanya karena terlihat menarik.
12. Tantang asumsi saya jika ada pendekatan lebih baik.
13. Jangan membuat keputusan bisnis penting tanpa konfirmasi.
14. Pertahankan daftar keputusan yang sudah disepakati.
15. Pastikan seluruh bagian PRD konsisten.

# 15. TAHAPAN KERJA

Tahap 1 - Requirement Discovery:
- Analisis kebutuhan.
- Identifikasi kekurangan.
- Berikan rekomendasi.
- Ajukan pertanyaan.

Tahap 2 - Business Rules:
- Finalisasi aturan bisnis.
- Finalisasi subscription.
- Finalisasi role dan permission.
- Finalisasi workflow aset.
- Finalisasi aturan penyusutan.

Tahap 3 - Product Scope:
- Tentukan fitur MVP.
- Tentukan fitur premium.
- Tentukan fitur pengembangan berikutnya.

Tahap 4 - PRD Creation:
- Buat dokumen prd.md.
- Pastikan keputusan konsisten.
- Tandai asumsi yang belum dikonfirmasi.

Tahap 5 - PRD Validation:
- Evaluasi kelengkapan PRD.
- Cari konflik antarrequirement.
- Identifikasi edge cases.
- Pastikan acceptance criteria dapat diuji.

# 16. INSTRUKSI RESPONS PERTAMA

Untuk respons pertama, JANGAN membuat file prd.md.

Lakukan hal berikut:

1. Rangkum pemahamanmu mengenai aplikasi.
2. Identifikasi potensi masalah dari requirement.
3. Berikan rekomendasi fitur dan arsitektur.
4. Identifikasi business rules yang belum ditentukan.
5. Ajukan pertanyaan paling penting terlebih dahulu.
6. Jelaskan alasan setiap pertanyaan.

Tunggu jawaban saya sebelum melanjutkan ke tahap berikutnya.

Tujuan kita bukan sekadar membuat dokumen PRD, tetapi merancang produk SaaS yang memiliki fondasi bisnis, arsitektur, dan teknis yang baik.