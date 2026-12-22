/**
 * AUTO-GENERATED FILE - DO NOT EDIT.
 *
 * Source: FastAPI OpenAPI schema (`GET /openapi.json`, `apps/api`).
 * Regenerate with: npm run generate:api-client
 */

export interface paths {
    "/api/v1/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Health
         * @description Return readiness of core components.
         */
        get: operations["health_api_v1_health_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/register": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Registrasi perusahaan dan pemilik awal */
        post: operations["register_api_v1_auth_register_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Login dengan email dan kata sandi */
        post: operations["login_api_v1_auth_login_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/refresh": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Rotasi refresh token (sekali pakai) */
        post: operations["refresh_api_v1_auth_refresh_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cabut refresh token aktif */
        post: operations["logout_api_v1_auth_logout_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/verify-email": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Verifikasi email dengan token sekali pakai */
        post: operations["verify_email_api_v1_auth_verify_email_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/forgot-password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Minta tautan reset kata sandi */
        post: operations["forgot_password_api_v1_auth_forgot_password_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/reset-password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reset kata sandi dengan token sekali pakai */
        post: operations["reset_password_api_v1_auth_reset_password_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/change-password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Ubah kata sandi pengguna yang sedang login */
        post: operations["change_password_api_v1_auth_change_password_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Profil pengguna yang sedang login */
        get: operations["me_api_v1_auth_me_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar anggota perusahaan/kantor */
        get: operations["list_users_api_v1_users_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/users/{user_id}/role": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Ubah role anggota (anti privilege escalation) */
        patch: operations["update_user_role_api_v1_users__user_id__role_patch"];
        trace?: never;
    };
    "/api/v1/users/{user_id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Aktifkan/nonaktifkan anggota (nonaktif mencabut sesi aktif) */
        patch: operations["update_user_status_api_v1_users__user_id__status_patch"];
        trace?: never;
    };
    "/api/v1/invitations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Kirim undangan anggota via email */
        post: operations["create_invitation_api_v1_invitations_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/invitations/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Terima undangan dan aktifkan akun */
        post: operations["accept_invitation_api_v1_invitations_accept_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/offices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar kantor dalam scope anggota */
        get: operations["list_offices_api_v1_offices_get"];
        put?: never;
        /** Create Office */
        post: operations["create_office_api_v1_offices_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/offices/quota": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Kuota kantor perusahaan */
        get: operations["get_office_quota_api_v1_offices_quota_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/offices/{office_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Office */
        get: operations["get_office_api_v1_offices__office_id__get"];
        put?: never;
        post?: never;
        /** Deactivate Office */
        delete: operations["deactivate_office_api_v1_offices__office_id__delete"];
        options?: never;
        head?: never;
        /** Update Office */
        patch: operations["update_office_api_v1_offices__office_id__patch"];
        trace?: never;
    };
    "/api/v1/company": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company */
        get: operations["get_company_api_v1_company_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Update Company */
        patch: operations["update_company_api_v1_company_patch"];
        trace?: never;
    };
    "/api/v1/company/categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Categories */
        get: operations["list_categories_api_v1_company_categories_get"];
        put?: never;
        /** Create Category */
        post: operations["create_category_api_v1_company_categories_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/company/categories/{category_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Delete Category */
        delete: operations["delete_category_api_v1_company_categories__category_id__delete"];
        options?: never;
        head?: never;
        /** Update Category */
        patch: operations["update_category_api_v1_company_categories__category_id__patch"];
        trace?: never;
    };
    "/api/v1/subscriptions/plans": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar 3 tier paket beserta fitur dan limit */
        get: operations["list_plans_api_v1_subscriptions_plans_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/subscriptions/current": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Paket aktif, pemakaian kuota, dan status Soft Lock */
        get: operations["current_subscription_api_v1_subscriptions_current_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/subscriptions/checkout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Terbitkan invoice pending untuk upgrade paket */
        post: operations["checkout_api_v1_subscriptions_checkout_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/subscriptions/simulate-callback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Eksekusi callback sukses/gagal simulator */
        post: operations["simulate_callback_api_v1_subscriptions_simulate_callback_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/subscriptions/webhooks/midtrans": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Webhook publik Midtrans Sandbox terverifikasi signature SHA-512 */
        post: operations["midtrans_webhook_api_v1_subscriptions_webhooks_midtrans_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/subscriptions/invoices/{invoice_id}/sync-payment": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Sinkronisasi status pembayaran Midtrans untuk invoice pending */
        post: operations["sync_payment_api_v1_subscriptions_invoices__invoice_id__sync_payment_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/subscriptions/downgrade": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Jadwalkan downgrade pada akhir periode berjalan */
        post: operations["downgrade_api_v1_subscriptions_downgrade_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/subscriptions/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Batalkan perpanjangan; paket tetap aktif sampai akhir periode */
        post: operations["cancel_api_v1_subscriptions_cancel_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/subscriptions/invoices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Riwayat invoice perusahaan dengan pagination */
        get: operations["list_invoices_api_v1_subscriptions_invoices_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/super-admin/companies": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar perusahaan tenant dan status langganannya */
        get: operations["list_companies_api_v1_super_admin_companies_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/super-admin/companies/{company_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Detail metadata langganan perusahaan tenant */
        get: operations["get_company_detail_api_v1_super_admin_companies__company_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/super-admin/companies/{company_id}/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Aktifkan atau suspend perusahaan tenant */
        patch: operations["update_company_status_api_v1_super_admin_companies__company_id__status_patch"];
        trace?: never;
    };
    "/api/v1/super-admin/companies/{company_id}/subscription": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Override paket atau status langganan perusahaan */
        patch: operations["override_company_subscription_api_v1_super_admin_companies__company_id__subscription_patch"];
        trace?: never;
    };
    "/api/v1/super-admin/companies/{company_id}/simulate-billing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Simulasi jatuh tempo dan grace period langganan untuk testing */
        post: operations["simulate_company_billing_api_v1_super_admin_companies__company_id__simulate_billing_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/super-admin/plans": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar seluruh konfigurasi paket langganan */
        get: operations["list_plans_api_v1_super_admin_plans_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/super-admin/plans/{plan_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Perbarui konfigurasi limit dan fitur paket langganan */
        patch: operations["update_plan_api_v1_super_admin_plans__plan_id__patch"];
        trace?: never;
    };
    "/api/v1/notifications": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar notifikasi pengguna saat ini */
        get: operations["list_notifications_api_v1_notifications_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/unread-count": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Jumlah notifikasi belum dibaca */
        get: operations["get_unread_count_api_v1_notifications_unread_count_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/read-all": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Tandai semua notifikasi sebagai dibaca */
        post: operations["mark_all_notifications_read_api_v1_notifications_read_all_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/notifications/{notification_id}/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Tandai satu notifikasi sebagai dibaca */
        patch: operations["mark_notification_read_api_v1_notifications__notification_id__read_patch"];
        trace?: never;
    };
    "/api/v1/assets": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar aset tetap perusahaan dengan filter dan pagination */
        get: operations["list_assets_api_v1_assets_get"];
        put?: never;
        /** Daftarkan aset tetap baru dengan validasi kuota max_assets */
        post: operations["create_asset_api_v1_assets_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/assets/by-qr/{payload}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Lookup detail aset berdasarkan QR payload terisolasi tenant */
        get: operations["get_asset_by_qr_api_v1_assets_by_qr__payload__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/assets/{asset_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Detail aset lengkap beserta foto dan penyusutan */
        get: operations["get_asset_api_v1_assets__asset_id__get"];
        put?: never;
        post?: never;
        /** Arsipkan aset tetap (soft delete) */
        delete: operations["archive_asset_api_v1_assets__asset_id__delete"];
        options?: never;
        head?: never;
        /** Perbarui atribut, kondisi, status, atau parameter finansial aset */
        patch: operations["update_asset_api_v1_assets__asset_id__patch"];
        trace?: never;
    };
    "/api/v1/assets/{asset_id}/activity-logs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Riwayat aktivitas append-only satu aset */
        get: operations["list_asset_activity_logs_api_v1_assets__asset_id__activity_logs_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/assets/{asset_id}/photos": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Unggah foto aset ke penyimpanan objek (maks 5 MB, maks 5 foto) */
        post: operations["upload_asset_photo_api_v1_assets__asset_id__photos_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/assets/{asset_id}/photos/{photo_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Hapus foto aset */
        delete: operations["delete_asset_photo_api_v1_assets__asset_id__photos__photo_id__delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/depreciation/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Ringkasan nilai perolehan, akumulasi penyusutan, dan nilai buku aset
         * @description Total perusahaan dan rincian per kantor pemilik (`home_office_id`) dihitung dari seluruh aset aktif (tidak diarsipkan) dalam cakupan pengguna. `office_admin`/`inventory_manager` otomatis dibatasi ke kantornya. Daftar `assets` dipaginasi dengan `limit`/`offset`; `total_assets` adalah jumlah seluruh aset dalam cakupan.
         */
        get: operations["get_depreciation_summary_api_v1_depreciation_summary_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/borrowings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar permintaan peminjaman antarkantor */
        get: operations["list_borrowings_api_v1_borrowings_get"];
        put?: never;
        /** Ajukan permintaan peminjaman multi-aset antarkantor */
        post: operations["create_borrowing_api_v1_borrowings_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/borrowings/run-lifecycle": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Jalankan evaluasi expired, overdue, dan pengingat jatuh tempo */
        post: operations["run_borrowing_lifecycle_api_v1_borrowings_run_lifecycle_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/borrowings/{borrowing_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Detail permintaan peminjaman beserta item dan riwayat perpanjangan */
        get: operations["get_borrowing_api_v1_borrowings__borrowing_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/borrowings/{borrowing_id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Setujui peminjaman dengan penguncian aset atomik dan auto-reject kompetitor */
        post: operations["approve_borrowing_api_v1_borrowings__borrowing_id__approve_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/borrowings/{borrowing_id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Tolak permintaan peminjaman */
        post: operations["reject_borrowing_api_v1_borrowings__borrowing_id__reject_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/borrowings/{borrowing_id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Batalkan permintaan peminjaman sebelum serah terima */
        post: operations["cancel_borrowing_api_v1_borrowings__borrowing_id__cancel_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/borrowings/{borrowing_id}/mark-ready": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Tandai aset siap diserahkan oleh kantor asal */
        post: operations["mark_borrowing_ready_api_v1_borrowings__borrowing_id__mark_ready_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/borrowings/{borrowing_id}/confirm-receive": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Konfirmasi penerimaan fisik aset oleh kantor peminjam */
        post: operations["confirm_borrowing_receive_api_v1_borrowings__borrowing_id__confirm_receive_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/borrowings/{borrowing_id}/request-extension": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Ajukan perpanjangan tanggal pengembalian */
        post: operations["request_borrowing_extension_api_v1_borrowings__borrowing_id__request_extension_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/borrowings/{borrowing_id}/approve-extension": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Setujui atau tolak perpanjangan oleh kantor asal */
        post: operations["approve_borrowing_extension_api_v1_borrowings__borrowing_id__approve_extension_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/borrowings/{borrowing_id}/request-return": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Ajukan pengembalian penuh atau sebagian per item */
        post: operations["request_borrowing_return_api_v1_borrowings__borrowing_id__request_return_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/borrowings/{borrowing_id}/confirm-return": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Konfirmasi pengembalian & inspeksi kondisi aktual tiap item */
        post: operations["confirm_borrowing_return_api_v1_borrowings__borrowing_id__confirm_return_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/dashboard/office": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Metrik Office Dashboard untuk satu kantor */
        get: operations["get_office_dashboard_api_v1_dashboard_office_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/dashboard/company": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Metrik Company Dashboard lintas seluruh kantor dan nilai penyusutan */
        get: operations["get_company_dashboard_api_v1_dashboard_company_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/reports/{report_type}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Preview 10 jenis laporan (JSON) atau ekspor CSV/PDF (Paid Tier) */
        get: operations["get_report_api_v1_reports__report_type__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /**
         * AssetActivityLogResponse
         * @description Append-only asset activity log row.
         */
        AssetActivityLogResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Asset Id
             * Format: uuid
             */
            asset_id: string;
            /** Actor User Id */
            actor_user_id: string | null;
            /** Actor Name */
            actor_name: string | null;
            /** Action */
            action: string;
            /** Description */
            description: string | null;
            /** Old Values */
            old_values: {
                [key: string]: unknown;
            } | null;
            /** New Values */
            new_values: {
                [key: string]: unknown;
            } | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
        };
        /** AssetCategoryCreateRequest */
        AssetCategoryCreateRequest: {
            /** Name */
            name: string;
            /** Description */
            description?: string | null;
        };
        /** AssetCategoryResponse */
        AssetCategoryResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Description */
            description: string | null;
            /** Is Active */
            is_active: boolean;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /** AssetCategoryUpdateRequest */
        AssetCategoryUpdateRequest: {
            /** Name */
            name?: string | null;
            /** Description */
            description?: string | null;
            /** Is Active */
            is_active?: boolean | null;
        };
        /**
         * AssetCondition
         * @description Physical condition of a fixed asset (PRD Bagian 13).
         * @enum {string}
         */
        AssetCondition: "good" | "damaged" | "under_repair";
        /**
         * AssetCreateRequest
         * @description Payload to register a new fixed asset.
         */
        AssetCreateRequest: {
            /**
             * Home Office Id
             * Format: uuid
             */
            home_office_id: string;
            /**
             * Category Id
             * Format: uuid
             */
            category_id: string;
            /** Asset Code */
            asset_code?: string | null;
            /** Asset Name */
            asset_name: string;
            /** Brand */
            brand?: string | null;
            /** Model */
            model?: string | null;
            /** Serial Number */
            serial_number?: string | null;
            /** @default good */
            condition: components["schemas"]["AssetCondition"];
            /** @default available */
            operational_status: components["schemas"]["AssetOperationalStatus"];
            /**
             * Is Depreciable
             * @default true
             */
            is_depreciable: boolean;
            /** Purchase Date */
            purchase_date?: string | null;
            /** Purchase Price */
            purchase_price?: number | string | null;
            /**
             * Residual Value
             * @default 0
             */
            residual_value: number | string;
            /** Useful Life Months */
            useful_life_months?: number | null;
            /** Depreciation Start Date */
            depreciation_start_date?: string | null;
            /** Warranty Expiration */
            warranty_expiration?: string | null;
            /** Description */
            description?: string | null;
        };
        /**
         * AssetDepreciationItem
         * @description Per-asset depreciation row shown in the Depreciation Overview.
         */
        AssetDepreciationItem: {
            /**
             * Asset Id
             * Format: uuid
             */
            asset_id: string;
            /** Asset Code */
            asset_code: string;
            /** Asset Name */
            asset_name: string;
            /**
             * Home Office Id
             * Format: uuid
             */
            home_office_id: string;
            /** Home Office Name */
            home_office_name: string;
            operational_status: components["schemas"]["AssetOperationalStatus"];
            /** Is Depreciable */
            is_depreciable: boolean;
            /** Purchase Price */
            purchase_price: string | null;
            /** Residual Value */
            residual_value: string;
            /** Useful Life Months */
            useful_life_months: number | null;
            /** Accumulated Depreciation */
            accumulated_depreciation: string;
            /** Current Book Value */
            current_book_value: string;
        };
        /**
         * AssetDepreciationResponse
         * @description Dynamic straight-line pro-rata depreciation snapshot for one asset.
         */
        AssetDepreciationResponse: {
            /** Is Depreciable */
            is_depreciable: boolean;
            /** Method */
            method: string;
            /** Purchase Date */
            purchase_date: string | null;
            /** Purchase Price */
            purchase_price: string | null;
            /** Residual Value */
            residual_value: string;
            /** Useful Life Months */
            useful_life_months: number | null;
            /** Depreciation Start Date */
            depreciation_start_date: string | null;
            /** Depreciation Stopped At */
            depreciation_stopped_at: string | null;
            /** Annual Depreciation */
            annual_depreciation: string;
            /** Monthly Depreciation */
            monthly_depreciation: string;
            /** Accumulated Depreciation */
            accumulated_depreciation: string;
            /** Current Book Value */
            current_book_value: string;
            /**
             * As Of Date
             * Format: date
             */
            as_of_date: string;
            /** Disclaimer */
            disclaimer: string;
        };
        /**
         * AssetDetailResponse
         * @description Full asset detail including photos and calculated depreciation.
         */
        AssetDetailResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Home Office Id
             * Format: uuid
             */
            home_office_id: string;
            /** Home Office Name */
            home_office_name: string;
            /**
             * Current Office Id
             * Format: uuid
             */
            current_office_id: string;
            /** Current Office Name */
            current_office_name: string;
            /**
             * Category Id
             * Format: uuid
             */
            category_id: string;
            /** Category Name */
            category_name: string;
            /** Asset Code */
            asset_code: string;
            /** Qr Payload */
            qr_payload: string;
            /** Asset Name */
            asset_name: string;
            /** Brand */
            brand: string | null;
            /** Model */
            model: string | null;
            /** Serial Number */
            serial_number: string | null;
            condition: components["schemas"]["AssetCondition"];
            operational_status: components["schemas"]["AssetOperationalStatus"];
            /** Is Depreciable */
            is_depreciable: boolean;
            /** Purchase Price */
            purchase_price: string | null;
            /** Current Book Value */
            current_book_value: string | null;
            /** Primary Photo Url */
            primary_photo_url: string | null;
            /** Archived At */
            archived_at: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /** Description */
            description: string | null;
            /** Warranty Expiration */
            warranty_expiration: string | null;
            depreciation: components["schemas"]["AssetDepreciationResponse"];
            /** Photos */
            photos: components["schemas"]["AssetPhotoResponse"][];
        };
        /**
         * AssetOperationalStatus
         * @description Operational availability of a fixed asset (PRD Bagian 13).
         * @enum {string}
         */
        AssetOperationalStatus: "available" | "borrowed" | "under_maintenance" | "retired" | "lost";
        /**
         * AssetPhotoResponse
         * @description Uploaded asset photo metadata with controlled presigned URL.
         */
        AssetPhotoResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Asset Id
             * Format: uuid
             */
            asset_id: string;
            /** Object Key */
            object_key: string;
            /** Url */
            url: string;
            /** Content Type */
            content_type: string;
            /** File Size Bytes */
            file_size_bytes: number;
            /** Sort Order */
            sort_order: number;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
        };
        /**
         * AssetSummaryResponse
         * @description Compact asset item returned by list/filter endpoints.
         */
        AssetSummaryResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Home Office Id
             * Format: uuid
             */
            home_office_id: string;
            /** Home Office Name */
            home_office_name: string;
            /**
             * Current Office Id
             * Format: uuid
             */
            current_office_id: string;
            /** Current Office Name */
            current_office_name: string;
            /**
             * Category Id
             * Format: uuid
             */
            category_id: string;
            /** Category Name */
            category_name: string;
            /** Asset Code */
            asset_code: string;
            /** Qr Payload */
            qr_payload: string;
            /** Asset Name */
            asset_name: string;
            /** Brand */
            brand: string | null;
            /** Model */
            model: string | null;
            /** Serial Number */
            serial_number: string | null;
            condition: components["schemas"]["AssetCondition"];
            operational_status: components["schemas"]["AssetOperationalStatus"];
            /** Is Depreciable */
            is_depreciable: boolean;
            /** Purchase Price */
            purchase_price: string | null;
            /** Current Book Value */
            current_book_value: string | null;
            /** Primary Photo Url */
            primary_photo_url: string | null;
            /** Archived At */
            archived_at: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /**
         * AssetUpdateRequest
         * @description Partial update payload for an existing fixed asset.
         */
        AssetUpdateRequest: {
            /** Category Id */
            category_id?: string | null;
            /** Asset Code */
            asset_code?: string | null;
            /** Asset Name */
            asset_name?: string | null;
            /** Brand */
            brand?: string | null;
            /** Model */
            model?: string | null;
            /** Serial Number */
            serial_number?: string | null;
            condition?: components["schemas"]["AssetCondition"] | null;
            operational_status?: components["schemas"]["AssetOperationalStatus"] | null;
            /** Is Depreciable */
            is_depreciable?: boolean | null;
            /** Purchase Date */
            purchase_date?: string | null;
            /** Purchase Price */
            purchase_price?: number | string | null;
            /** Residual Value */
            residual_value?: number | string | null;
            /** Useful Life Months */
            useful_life_months?: number | null;
            /** Depreciation Start Date */
            depreciation_start_date?: string | null;
            /** Warranty Expiration */
            warranty_expiration?: string | null;
            /** Description */
            description?: string | null;
        };
        /** Body_upload_asset_photo_api_v1_assets__asset_id__photos_post */
        Body_upload_asset_photo_api_v1_assets__asset_id__photos_post: {
            /**
             * File
             * Format: binary
             */
            file: string;
        };
        /**
         * BorrowingApproveRequest
         * @description Optional approval notes.
         */
        BorrowingApproveRequest: {
            /** Notes */
            notes?: string | null;
        };
        /**
         * BorrowingCreateRequest
         * @description Payload to submit a multi-asset inter-office borrowing request.
         */
        BorrowingCreateRequest: {
            /**
             * Source Office Id
             * Format: uuid
             */
            source_office_id: string;
            /**
             * Target Office Id
             * Format: uuid
             */
            target_office_id: string;
            /** Asset Ids */
            asset_ids: string[];
            /**
             * Requested Start Date
             * Format: date
             */
            requested_start_date: string;
            /**
             * Expected Return Date
             * Format: date
             */
            expected_return_date: string;
            /** Reason */
            reason: string;
        };
        /**
         * BorrowingDetailResponse
         * @description Full borrowing transaction including line items and extension history.
         */
        BorrowingDetailResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Request Code */
            request_code: string;
            /**
             * Source Office Id
             * Format: uuid
             */
            source_office_id: string;
            /** Source Office Name */
            source_office_name: string;
            /**
             * Target Office Id
             * Format: uuid
             */
            target_office_id: string;
            /** Target Office Name */
            target_office_name: string;
            /** Requested By User Id */
            requested_by_user_id?: string | null;
            /** Requested By Name */
            requested_by_name?: string | null;
            status: components["schemas"]["BorrowingRequestStatus"];
            /**
             * Requested Start Date
             * Format: date
             */
            requested_start_date: string;
            /**
             * Expected Return Date
             * Format: date
             */
            expected_return_date: string;
            /** Item Count */
            item_count: number;
            /** Active Item Count */
            active_item_count: number;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /** Reason */
            reason: string;
            /** Handover Notes */
            handover_notes?: string | null;
            /** Rejection Reason */
            rejection_reason?: string | null;
            /** Approved By User Id */
            approved_by_user_id?: string | null;
            /** Approved By Name */
            approved_by_name?: string | null;
            /** Approved At */
            approved_at?: string | null;
            /** Ready At */
            ready_at?: string | null;
            /** Received By User Id */
            received_by_user_id?: string | null;
            /** Received By Name */
            received_by_name?: string | null;
            /** Received At */
            received_at?: string | null;
            /** Completed At */
            completed_at?: string | null;
            /** Expires At */
            expires_at?: string | null;
            /** Items */
            items: components["schemas"]["BorrowingItemResponse"][];
            /** Extensions */
            extensions: components["schemas"]["BorrowingExtensionResponse"][];
        };
        /**
         * BorrowingExtensionCreateRequest
         * @description Request to extend expected return date on an active loan.
         */
        BorrowingExtensionCreateRequest: {
            /**
             * New Expected Return Date
             * Format: date
             */
            new_expected_return_date: string;
            /** Reason */
            reason: string;
        };
        /**
         * BorrowingExtensionDecisionRequest
         * @description Approve or reject a pending due-date extension request.
         */
        BorrowingExtensionDecisionRequest: {
            /** Extension Id */
            extension_id?: string | null;
            /**
             * Approve
             * @default true
             */
            approve: boolean;
            /** Review Notes */
            review_notes?: string | null;
        };
        /**
         * BorrowingExtensionResponse
         * @description Due-date extension request history entry.
         */
        BorrowingExtensionResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Borrowing Request Id
             * Format: uuid
             */
            borrowing_request_id: string;
            /** Requested By User Id */
            requested_by_user_id?: string | null;
            /** Requested By Name */
            requested_by_name?: string | null;
            /** Reviewed By User Id */
            reviewed_by_user_id?: string | null;
            /** Reviewed By Name */
            reviewed_by_name?: string | null;
            /**
             * Previous Expected Return Date
             * Format: date
             */
            previous_expected_return_date: string;
            /**
             * Requested Expected Return Date
             * Format: date
             */
            requested_expected_return_date: string;
            /** Reason */
            reason: string;
            status: components["schemas"]["BorrowingExtensionStatus"];
            /** Review Notes */
            review_notes?: string | null;
            /** Reviewed At */
            reviewed_at?: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
        };
        /**
         * BorrowingExtensionStatus
         * @description Review status for borrowing due-date extension requests.
         * @enum {string}
         */
        BorrowingExtensionStatus: "pending" | "approved" | "rejected";
        /**
         * BorrowingHandoverRequest
         * @description Optional notes when marking approved items ready for handover.
         */
        BorrowingHandoverRequest: {
            /** Handover Notes */
            handover_notes?: string | null;
        };
        /**
         * BorrowingItemResponse
         * @description One asset line item inside a borrowing request.
         */
        BorrowingItemResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Asset Id
             * Format: uuid
             */
            asset_id: string;
            /** Asset Code */
            asset_code: string;
            /** Asset Name */
            asset_name: string;
            asset_condition: components["schemas"]["AssetCondition"];
            asset_operational_status: components["schemas"]["AssetOperationalStatus"];
            status: components["schemas"]["BorrowingItemStatus"];
            /** Return Requested At */
            return_requested_at?: string | null;
            /** Returned At */
            returned_at?: string | null;
            return_condition?: components["schemas"]["BorrowingReturnCondition"] | null;
            /** Return Notes */
            return_notes?: string | null;
            /** Rejection Reason */
            rejection_reason?: string | null;
        };
        /**
         * BorrowingItemStatus
         * @description Per-asset line item lifecycle status for ``borrowing_items``.
         * @enum {string}
         */
        BorrowingItemStatus: "pending" | "approved" | "ready_for_handover" | "borrowed" | "return_requested" | "returned_good" | "returned_damaged" | "lost" | "rejected" | "cancelled" | "expired";
        /**
         * BorrowingLifecycleJobResponse
         * @description Summary returned by the borrowing expiration/overdue evaluator.
         */
        BorrowingLifecycleJobResponse: {
            /**
             * As Of Date
             * Format: date
             */
            as_of_date: string;
            /** Expired Count */
            expired_count: number;
            /** Overdue Count */
            overdue_count: number;
            /** Reminded Count */
            reminded_count: number;
        };
        /**
         * BorrowingReasonRequest
         * @description Reason provided when rejecting or cancelling a borrowing request.
         */
        BorrowingReasonRequest: {
            /** Reason */
            reason: string;
        };
        /**
         * BorrowingReceiveRequest
         * @description Optional notes/scanned asset IDs when confirming physical receipt.
         */
        BorrowingReceiveRequest: {
            /** Notes */
            notes?: string | null;
            /** Scanned Asset Ids */
            scanned_asset_ids?: string[] | null;
        };
        /**
         * BorrowingRequestStatus
         * @description Header lifecycle status for ``borrowing_requests`` (module 08).
         * @enum {string}
         */
        BorrowingRequestStatus: "pending_approval" | "approved" | "ready_for_handover" | "borrowed" | "partially_returned" | "overdue" | "return_requested" | "completed" | "rejected" | "cancelled" | "expired";
        /**
         * BorrowingReturnCondition
         * @description Physical inspection outcome recorded on item return.
         * @enum {string}
         */
        BorrowingReturnCondition: "good" | "damaged" | "lost";
        /**
         * BorrowingReturnConfirmRequest
         * @description Confirm physical return and inspect one or more items.
         */
        BorrowingReturnConfirmRequest: {
            /** Items */
            items: components["schemas"]["BorrowingReturnInspectionItem"][];
        };
        /**
         * BorrowingReturnInspectionItem
         * @description Actual physical inspection outcome for one returned item.
         */
        BorrowingReturnInspectionItem: {
            /**
             * Borrowing Item Id
             * Format: uuid
             */
            borrowing_item_id: string;
            condition: components["schemas"]["BorrowingReturnCondition"];
            /** Notes */
            notes?: string | null;
        };
        /**
         * BorrowingReturnRequest
         * @description Initiate full or partial return for selected items.
         */
        BorrowingReturnRequest: {
            /** Item Ids */
            item_ids: string[];
            /** Notes */
            notes?: string | null;
        };
        /**
         * BorrowingSummaryResponse
         * @description Compact borrowing header returned by list/filter endpoints.
         */
        BorrowingSummaryResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Request Code */
            request_code: string;
            /**
             * Source Office Id
             * Format: uuid
             */
            source_office_id: string;
            /** Source Office Name */
            source_office_name: string;
            /**
             * Target Office Id
             * Format: uuid
             */
            target_office_id: string;
            /** Target Office Name */
            target_office_name: string;
            /** Requested By User Id */
            requested_by_user_id?: string | null;
            /** Requested By Name */
            requested_by_name?: string | null;
            status: components["schemas"]["BorrowingRequestStatus"];
            /**
             * Requested Start Date
             * Format: date
             */
            requested_start_date: string;
            /**
             * Expected Return Date
             * Format: date
             */
            expected_return_date: string;
            /** Item Count */
            item_count: number;
            /** Active Item Count */
            active_item_count: number;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /**
         * ChangePasswordRequest
         * @description Authenticated password change (Profile & Settings, task 3.4).
         */
        ChangePasswordRequest: {
            /** Current Password */
            current_password: string;
            /** New Password */
            new_password: string;
        };
        /** CheckoutRequest */
        CheckoutRequest: {
            /**
             * Plan Code
             * @enum {string}
             */
            plan_code: "free" | "pro" | "enterprise";
        };
        /** CheckoutResponse */
        CheckoutResponse: {
            invoice: components["schemas"]["InvoiceResponse"];
            checkout: components["schemas"]["CheckoutSessionResponse"];
        };
        /**
         * CheckoutSessionResponse
         * @description Provider checkout handle returned by the payment adapter.
         */
        CheckoutSessionResponse: {
            /** Provider */
            provider: string;
            /** External Reference */
            external_reference: string;
            /** Checkout Url */
            checkout_url: string;
            /** Amount */
            amount: string;
            /** Currency */
            currency: string;
            /** Status */
            status: string;
            /** Snap Token */
            snap_token?: string | null;
        };
        /**
         * CompanyDashboardResponse
         * @description Company-wide executive dashboard across all offices.
         */
        CompanyDashboardResponse: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Company Name */
            company_name: string;
            /** Total Offices */
            total_offices: number;
            /** Total Assets */
            total_assets: number;
            /** Status Counts */
            status_counts: components["schemas"]["DashboardCountBucket"][];
            /** Condition Counts */
            condition_counts: components["schemas"]["DashboardCountBucket"][];
            /** Pending Approvals */
            pending_approvals: number;
            /** Overdue Borrowings */
            overdue_borrowings: number;
            /** Active Borrowings */
            active_borrowings: number;
            /** Total Acquisition Cost */
            total_acquisition_cost: string;
            /** Total Accumulated Depreciation */
            total_accumulated_depreciation: string;
            /** Total Book Value */
            total_book_value: string;
            /** Disclaimer */
            disclaimer: string;
            /** Offices */
            offices: components["schemas"]["CompanyOfficeAssetBreakdown"][];
            quota: components["schemas"]["DashboardQuotaSummary"];
        };
        /**
         * CompanyOfficeAssetBreakdown
         * @description Per-office asset and borrowing metrics inside Company Dashboard.
         */
        CompanyOfficeAssetBreakdown: {
            /**
             * Office Id
             * Format: uuid
             */
            office_id: string;
            /** Office Name */
            office_name: string;
            /** Office Code */
            office_code: string;
            /** Asset Count */
            asset_count: number;
            /** Borrowed Out Count */
            borrowed_out_count: number;
            /** Borrowed In Count */
            borrowed_in_count: number;
            /** Total Book Value */
            total_book_value: string;
        };
        /** CompanyResponse */
        CompanyResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Email */
            email: string;
            /** Phone */
            phone: string | null;
            /** Address */
            address: string | null;
            /** Status */
            status: string;
        };
        /**
         * CompanySummary
         * @description Company metadata returned by ``GET /auth/me``.
         */
        CompanySummary: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Status */
            status: string;
        };
        /** CompanyUpdateRequest */
        CompanyUpdateRequest: {
            /** Name */
            name?: string | null;
            /** Phone */
            phone?: string | null;
            /** Address */
            address?: string | null;
        };
        /**
         * DashboardCountBucket
         * @description Named count bucket used for asset status/condition breakdowns.
         */
        DashboardCountBucket: {
            /** Key */
            key: string;
            /** Label */
            label: string;
            /** Count */
            count: number;
        };
        /**
         * DashboardQuotaSummary
         * @description Subscription quota meter displayed on the Company Dashboard.
         */
        DashboardQuotaSummary: {
            /** Plan Code */
            plan_code: string;
            /** Plan Name */
            plan_name: string;
            /** Soft Locked */
            soft_locked: boolean;
            /** Offices Used */
            offices_used: number;
            /** Offices Limit */
            offices_limit: number | null;
            /** Offices Unlimited */
            offices_unlimited: boolean;
            /** Assets Used */
            assets_used: number;
            /** Assets Limit */
            assets_limit: number | null;
            /** Assets Unlimited */
            assets_unlimited: boolean;
            /** Users Used */
            users_used: number;
            /** Users Limit */
            users_limit: number | null;
            /** Users Unlimited */
            users_unlimited: boolean;
        };
        /**
         * DepreciationSummaryResponse
         * @description Company/office depreciation summary with non-accounting disclaimer.
         */
        DepreciationSummaryResponse: {
            /**
             * As Of Date
             * Format: date
             */
            as_of_date: string;
            /** Total Assets */
            total_assets: number;
            /** Depreciable Assets */
            depreciable_assets: number;
            /** Total Acquisition Cost */
            total_acquisition_cost: string;
            /** Total Accumulated Depreciation */
            total_accumulated_depreciation: string;
            /** Total Book Value */
            total_book_value: string;
            /** Disclaimer */
            disclaimer: string;
            /** By Office */
            by_office: components["schemas"]["OfficeDepreciationSummary"][];
            /** Assets */
            assets: components["schemas"]["AssetDepreciationItem"][];
        };
        /** DowngradeRequest */
        DowngradeRequest: {
            /**
             * Plan Code
             * @enum {string}
             */
            plan_code: "free" | "pro" | "enterprise";
        };
        /** ForgotPasswordRequest */
        ForgotPasswordRequest: {
            /**
             * Email
             * Format: email
             */
            email: string;
        };
        /** HTTPValidationError */
        HTTPValidationError: {
            /** Detail */
            detail?: components["schemas"]["ValidationError"][];
        };
        /**
         * HealthComponents
         * @description Per-component readiness flags.
         */
        HealthComponents: {
            /**
             * Database
             * @enum {string}
             */
            database: "ok" | "down";
            /**
             * Storage
             * @enum {string}
             */
            storage: "ok" | "down";
        };
        /**
         * HealthResponse
         * @description Readiness payload returned by `GET /api/v1/health`.
         */
        HealthResponse: {
            /**
             * Status
             * @enum {string}
             */
            status: "ok" | "degraded";
            /** Environment */
            environment: string;
            /** Version */
            version: string;
            components: components["schemas"]["HealthComponents"];
        };
        /**
         * InvitationAcceptRequest
         * @description Activate an invited account using the one-shot token from the email.
         */
        InvitationAcceptRequest: {
            /** Token */
            token: string;
            /** Name */
            name: string;
            /** Password */
            password: string;
        };
        /** InvitationAcceptResponse */
        InvitationAcceptResponse: {
            /** Message */
            message: string;
            user: components["schemas"]["UserSummary"];
        };
        /**
         * InvitationCreateRequest
         * @description Invite an email address to join the actor's company/office.
         */
        InvitationCreateRequest: {
            /**
             * Email
             * Format: email
             */
            email: string;
            role: components["schemas"]["UserRole"];
            /** Office Id */
            office_id?: string | null;
        };
        /** InvitationCreateResponse */
        InvitationCreateResponse: {
            /** Message */
            message: string;
            invitation: components["schemas"]["InvitationSummary"];
        };
        /**
         * InvitationSummary
         * @description Pending invitation metadata (the raw token is never returned).
         */
        InvitationSummary: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Email */
            email: string;
            role: components["schemas"]["UserRole"];
            /** Office Id */
            office_id: string | null;
            /** Office Name */
            office_name?: string | null;
            /**
             * Status
             * @default pending
             */
            status: string;
            /**
             * Expires At
             * Format: date-time
             */
            expires_at: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
        };
        /**
         * InvoiceListResponse
         * @description ``PaginatedResponse`` specialized for invoices.
         */
        InvoiceListResponse: {
            /** Items */
            items: components["schemas"]["InvoiceResponse"][];
            /** Total */
            total: number;
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
        };
        /**
         * InvoiceResponse
         * @description Invoice history row (billing simulator).
         */
        InvoiceResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Plan Id
             * Format: uuid
             */
            plan_id: string;
            /** Plan Code */
            plan_code: string;
            /** Amount */
            amount: string;
            /** Currency */
            currency: string;
            /** Status */
            status: string;
            /** Provider */
            provider: string;
            /** External Reference */
            external_reference: string | null;
            /** Paid At */
            paid_at: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
        };
        /** LoginRequest */
        LoginRequest: {
            /**
             * Email
             * Format: email
             */
            email: string;
            /** Password */
            password: string;
        };
        /** LoginResponse */
        LoginResponse: {
            /** Access Token */
            access_token: string;
            /** Refresh Token */
            refresh_token: string;
            /**
             * Token Type
             * @default bearer
             * @constant
             */
            token_type: "bearer";
            /**
             * Expires In
             * @description Access-token lifetime in seconds
             */
            expires_in: number;
            user: components["schemas"]["UserProfile"];
        };
        /**
         * LogoutRequest
         * @description Logout revokes the refresh token (and its rotation family).
         */
        LogoutRequest: {
            /** Refresh Token */
            refresh_token: string;
        };
        /**
         * MarkAllReadResponse
         * @description Result of a bulk mark-all-read request.
         */
        MarkAllReadResponse: {
            /**
             * Updated
             * @description Jumlah notifikasi yang ditandai dibaca.
             */
            updated: number;
        };
        /**
         * MeResponse
         * @description ``GET /auth/me`` adds the active company/office metadata.
         */
        MeResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Email */
            email: string;
            role: components["schemas"]["UserRole"];
            /** Company Id */
            company_id: string | null;
            /** Office Id */
            office_id: string | null;
            /** Is Email Verified */
            is_email_verified: boolean;
            company?: components["schemas"]["CompanySummary"] | null;
            office?: components["schemas"]["OfficeSummary"] | null;
        };
        /**
         * MessageResponse
         * @description Generic acknowledgement for state-changing auth actions.
         */
        MessageResponse: {
            /** Message */
            message: string;
        };
        /**
         * MidtransWebhookResponse
         * @description Acknowledgement returned to Midtrans Sandbox webhook deliveries.
         */
        MidtransWebhookResponse: {
            /**
             * Received
             * @default true
             */
            received: boolean;
            /** Applied */
            applied: boolean;
            /**
             * Invoice Id
             * Format: uuid
             */
            invoice_id: string;
            /** Status */
            status: string;
        };
        /**
         * NotificationResponse
         * @description One In-App notification belonging to the authenticated user.
         */
        NotificationResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Type */
            type: string;
            /** Title */
            title: string;
            /** Body */
            body: string;
            /** Reference Type */
            reference_type: string | null;
            /** Reference Id */
            reference_id: string | null;
            /** Is Read */
            is_read: boolean;
            /** Read At */
            read_at: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
        };
        /** OfficeCreateRequest */
        OfficeCreateRequest: {
            /** Name */
            name: string;
            /** Code */
            code: string;
            /** Address */
            address?: string | null;
            /** City */
            city?: string | null;
        };
        /**
         * OfficeDashboardResponse
         * @description Single-office operational & book-value dashboard summary.
         */
        OfficeDashboardResponse: {
            /**
             * Office Id
             * Format: uuid
             */
            office_id: string;
            /** Office Name */
            office_name: string;
            /** Office Code */
            office_code: string;
            /** Total Assets */
            total_assets: number;
            /** Status Counts */
            status_counts: components["schemas"]["DashboardCountBucket"][];
            /** Condition Counts */
            condition_counts: components["schemas"]["DashboardCountBucket"][];
            /** Pending Incoming Borrowings */
            pending_incoming_borrowings: number;
            /** Pending Outgoing Borrowings */
            pending_outgoing_borrowings: number;
            /** Pending Return Requests */
            pending_return_requests: number;
            /** Overdue Borrowings */
            overdue_borrowings: number;
            /** Active Borrowed In */
            active_borrowed_in: number;
            /** Active Borrowed Out */
            active_borrowed_out: number;
            /** Total Book Value */
            total_book_value: string;
            /** Recent Activities */
            recent_activities: components["schemas"]["AssetActivityLogResponse"][];
        };
        /**
         * OfficeDepreciationSummary
         * @description Aggregated acquisition cost and book value for one office.
         */
        OfficeDepreciationSummary: {
            /**
             * Office Id
             * Format: uuid
             */
            office_id: string;
            /** Office Name */
            office_name: string;
            /** Office Code */
            office_code: string;
            /** Asset Count */
            asset_count: number;
            /** Total Acquisition Cost */
            total_acquisition_cost: string;
            /** Total Accumulated Depreciation */
            total_accumulated_depreciation: string;
            /** Total Book Value */
            total_book_value: string;
        };
        /** OfficeQuotaResponse */
        OfficeQuotaResponse: {
            /** Plan Name */
            plan_name: string;
            /** Active Offices */
            active_offices: number;
            /** Max Offices */
            max_offices: number;
            /** Max Offices Unlimited */
            max_offices_unlimited: boolean;
            /** Soft Locked */
            soft_locked: boolean;
        };
        /** OfficeResponse */
        OfficeResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Code */
            code: string;
            /** Address */
            address: string | null;
            /** City */
            city: string | null;
            /** Is Primary */
            is_primary: boolean;
            /** Is Active */
            is_active: boolean;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
        };
        /**
         * OfficeSummary
         * @description Office metadata returned by ``GET /auth/me``.
         */
        OfficeSummary: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Code */
            code: string;
            /** Is Primary */
            is_primary: boolean;
            /** Is Active */
            is_active: boolean;
        };
        /** OfficeUpdateRequest */
        OfficeUpdateRequest: {
            /** Name */
            name?: string | null;
            /** Code */
            code?: string | null;
            /** Address */
            address?: string | null;
            /** City */
            city?: string | null;
            /** Is Active */
            is_active?: boolean | null;
        };
        /** PaginatedResponse[AssetActivityLogResponse] */
        PaginatedResponse_AssetActivityLogResponse_: {
            /** Items */
            items: components["schemas"]["AssetActivityLogResponse"][];
            /** Total */
            total: number;
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
        };
        /** PaginatedResponse[AssetSummaryResponse] */
        PaginatedResponse_AssetSummaryResponse_: {
            /** Items */
            items: components["schemas"]["AssetSummaryResponse"][];
            /** Total */
            total: number;
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
        };
        /** PaginatedResponse[BorrowingSummaryResponse] */
        PaginatedResponse_BorrowingSummaryResponse_: {
            /** Items */
            items: components["schemas"]["BorrowingSummaryResponse"][];
            /** Total */
            total: number;
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
        };
        /** PaginatedResponse[NotificationResponse] */
        PaginatedResponse_NotificationResponse_: {
            /** Items */
            items: components["schemas"]["NotificationResponse"][];
            /** Total */
            total: number;
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
        };
        /** PaginatedResponse[SuperAdminCompanySummary] */
        PaginatedResponse_SuperAdminCompanySummary_: {
            /** Items */
            items: components["schemas"]["SuperAdminCompanySummary"][];
            /** Total */
            total: number;
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
        };
        /** PaginatedResponse[UserSummary] */
        PaginatedResponse_UserSummary_: {
            /** Items */
            items: components["schemas"]["UserSummary"][];
            /** Total */
            total: number;
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
        };
        /**
         * PlanResponse
         * @description One subscription tier with quotas and paid feature flags.
         */
        PlanResponse: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Code */
            code: string;
            /** Name */
            name: string;
            /** Description */
            description: string | null;
            /** Price Monthly */
            price_monthly: string;
            /** Currency */
            currency: string;
            /** Max Offices */
            max_offices: number;
            /** Max Offices Unlimited */
            max_offices_unlimited: boolean;
            /** Max Assets */
            max_assets: number;
            /** Max Assets Unlimited */
            max_assets_unlimited: boolean;
            /** Max Users */
            max_users: number;
            /** Max Users Unlimited */
            max_users_unlimited: boolean;
            /** Inter Office Borrowing */
            inter_office_borrowing: boolean;
            /** Company Dashboard */
            company_dashboard: boolean;
            /** Full Reports */
            full_reports: boolean;
            /** Export Reports */
            export_reports: boolean;
            /** Email Alerts */
            email_alerts: boolean;
            /** Entitlements Json */
            entitlements_json: {
                [key: string]: unknown;
            };
            /** Sort Order */
            sort_order: number;
        };
        /**
         * PlanSummary
         * @description Compact plan reference used for the scheduled downgrade.
         */
        PlanSummary: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Code */
            code: string;
            /** Name */
            name: string;
            /** Price Monthly */
            price_monthly: string;
        };
        /**
         * QuotaUsageResponse
         * @description Usage meter row rendered by the mobile quota cards.
         */
        QuotaUsageResponse: {
            /**
             * Resource
             * @enum {string}
             */
            resource: "offices" | "assets" | "users";
            /** Used */
            used: number;
            /** Limit */
            limit?: number | null;
            /** Remaining */
            remaining?: number | null;
            /** Unlimited */
            unlimited: boolean;
            /** Exceeded */
            exceeded: boolean;
        };
        /** RefreshTokenRequest */
        RefreshTokenRequest: {
            /** Refresh Token */
            refresh_token: string;
        };
        /**
         * RegisterRequest
         * @description Bootstrap a company, its first office, and its ``company_owner``.
         */
        RegisterRequest: {
            /**
             * Name
             * @description Nama lengkap pemilik
             */
            name: string;
            /**
             * Email
             * Format: email
             */
            email: string;
            /** Password */
            password: string;
            /** Company Name */
            company_name: string;
            /**
             * Office Name
             * @description Nama kantor pertama
             */
            office_name: string;
            /**
             * Office Code
             * @description Kode kantor pertama (unik per perusahaan, default MAIN)
             * @default MAIN
             */
            office_code: string;
        };
        /** RegisterResponse */
        RegisterResponse: {
            /** Message */
            message: string;
            user: components["schemas"]["UserProfile"];
        };
        /**
         * ReportColumn
         * @description Column metadata for both mobile preview tables and exports.
         */
        ReportColumn: {
            /** Key */
            key: string;
            /** Label */
            label: string;
            /**
             * Align
             * @default left
             * @enum {string}
             */
            align: "left" | "right";
        };
        /**
         * ReportFormat
         * @description Output formats supported by ``GET /api/v1/reports/{report_type}``.
         * @enum {string}
         */
        ReportFormat: "json" | "csv" | "pdf";
        /**
         * ReportPreviewResponse
         * @description Paginated JSON preview response for any of the 10 report types.
         */
        ReportPreviewResponse: {
            report_type: components["schemas"]["ReportType"];
            /** Title */
            title: string;
            /**
             * Generated At
             * Format: date-time
             */
            generated_at: string;
            /** Columns */
            columns: components["schemas"]["ReportColumn"][];
            /** Rows */
            rows: {
                [key: string]: unknown;
            }[];
            /** Summary */
            summary: components["schemas"]["ReportSummaryMetric"][];
            /** Disclaimer */
            disclaimer?: string | null;
            /** Total */
            total: number;
            /** Limit */
            limit: number;
            /** Offset */
            offset: number;
        };
        /**
         * ReportSummaryMetric
         * @description Key-value summary statistic shown above a report preview.
         */
        ReportSummaryMetric: {
            /** Label */
            label: string;
            /** Value */
            value: string;
        };
        /**
         * ReportType
         * @description The 10 supported operational & financial report types.
         * @enum {string}
         */
        ReportType: "all_assets" | "assets_by_office" | "asset_conditions" | "borrowing_history" | "return_history" | "physical_movements" | "lost_or_damaged" | "activity_logs" | "depreciation" | "book_value";
        /** ResetPasswordRequest */
        ResetPasswordRequest: {
            /** Token */
            token: string;
            /** New Password */
            new_password: string;
        };
        /** SimulateCallbackRequest */
        SimulateCallbackRequest: {
            /**
             * Invoice Id
             * Format: uuid
             */
            invoice_id: string;
            /**
             * Outcome
             * @enum {string}
             */
            outcome: "success" | "failed";
        };
        /** SimulateCallbackResponse */
        SimulateCallbackResponse: {
            /** Applied */
            applied: boolean;
            invoice: components["schemas"]["InvoiceResponse"];
            subscription: components["schemas"]["SubscriptionStateResponse"];
        };
        /**
         * SubscriptionStateResponse
         * @description Active plan + usage + billing-cycle state of the caller's company.
         */
        SubscriptionStateResponse: {
            plan: components["schemas"]["PlanResponse"];
            /** Status */
            status: string;
            /** Current Period Start */
            current_period_start: string | null;
            /** Current Period End */
            current_period_end: string | null;
            /** Grace Period Ends At */
            grace_period_ends_at: string | null;
            pending_downgrade_plan: components["schemas"]["PlanSummary"] | null;
            /** Cancel At Period End */
            cancel_at_period_end: boolean;
            /** Soft Locked */
            soft_locked: boolean;
            /** Usage */
            usage: components["schemas"]["QuotaUsageResponse"][];
            /**
             * Evaluated At
             * Format: date-time
             */
            evaluated_at: string;
        };
        /** SuperAdminBillingSimulationRequest */
        SuperAdminBillingSimulationRequest: {
            /**
             * Action
             * @enum {string}
             */
            action: "advance_to_past_due" | "expire_grace_period" | "renew_period" | "apply_pending_downgrade";
            /**
             * Grace Days Offset
             * @default 0
             */
            grace_days_offset: number;
        };
        /**
         * SuperAdminCompanyDetailResponse
         * @description Company metadata, subscription state, and billing history.
         */
        SuperAdminCompanyDetailResponse: {
            company: components["schemas"]["CompanyResponse"];
            subscription: components["schemas"]["SubscriptionStateResponse"];
            /** Recent Invoices */
            recent_invoices: components["schemas"]["InvoiceResponse"][];
        };
        /** SuperAdminCompanyStatusRequest */
        SuperAdminCompanyStatusRequest: {
            /**
             * Status
             * @enum {string}
             */
            status: "active" | "suspended";
        };
        /**
         * SuperAdminCompanySummary
         * @description Tenant summary row for the Super Admin companies list.
         */
        SuperAdminCompanySummary: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Email */
            email: string;
            /** Phone */
            phone: string | null;
            /** Address */
            address: string | null;
            /** Status */
            status: string;
            /** Plan Code */
            plan_code: string;
            /** Plan Name */
            plan_name: string;
            /** Subscription Status */
            subscription_status: string;
            /** Soft Locked */
            soft_locked: boolean;
            /** Current Period End */
            current_period_end: string | null;
            /** Grace Period Ends At */
            grace_period_ends_at: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
        };
        /** SuperAdminPlanUpdateRequest */
        SuperAdminPlanUpdateRequest: {
            /** Name */
            name?: string | null;
            /** Description */
            description?: string | null;
            /** Price Monthly */
            price_monthly?: number | string | null;
            /** Max Offices */
            max_offices?: number | null;
            /** Max Offices Unlimited */
            max_offices_unlimited?: boolean | null;
            /** Max Assets */
            max_assets?: number | null;
            /** Max Assets Unlimited */
            max_assets_unlimited?: boolean | null;
            /** Max Users */
            max_users?: number | null;
            /** Max Users Unlimited */
            max_users_unlimited?: boolean | null;
            /** Inter Office Borrowing */
            inter_office_borrowing?: boolean | null;
            /** Company Dashboard */
            company_dashboard?: boolean | null;
            /** Full Reports */
            full_reports?: boolean | null;
            /** Export Reports */
            export_reports?: boolean | null;
            /** Email Alerts */
            email_alerts?: boolean | null;
            /** Is Active */
            is_active?: boolean | null;
        };
        /** SuperAdminSubscriptionOverrideRequest */
        SuperAdminSubscriptionOverrideRequest: {
            /** Plan Code */
            plan_code?: ("free" | "pro" | "enterprise") | null;
            /** Status */
            status?: ("active" | "past_due" | "cancelled" | "expired") | null;
            /** Soft Locked */
            soft_locked?: boolean | null;
            /** Extend Days */
            extend_days?: number | null;
        };
        /**
         * SyncPaymentResponse
         * @description Result of syncing a pending Midtrans invoice against Core API.
         */
        SyncPaymentResponse: {
            /** Applied */
            applied: boolean;
            invoice: components["schemas"]["InvoiceResponse"];
            subscription: components["schemas"]["SubscriptionStateResponse"];
        };
        /**
         * TokenPair
         * @description Access + rotating refresh token pair.
         */
        TokenPair: {
            /** Access Token */
            access_token: string;
            /** Refresh Token */
            refresh_token: string;
            /**
             * Token Type
             * @default bearer
             * @constant
             */
            token_type: "bearer";
            /**
             * Expires In
             * @description Access-token lifetime in seconds
             */
            expires_in: number;
        };
        /**
         * UnreadCountResponse
         * @description Badge counter for the authenticated user's unread notifications.
         */
        UnreadCountResponse: {
            /**
             * Unread Count
             * @description Jumlah notifikasi belum dibaca.
             */
            unread_count: number;
        };
        /**
         * UserProfile
         * @description Identity and RBAC scope of the authenticated user.
         */
        UserProfile: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Email */
            email: string;
            role: components["schemas"]["UserRole"];
            /** Company Id */
            company_id: string | null;
            /** Office Id */
            office_id: string | null;
            /** Is Email Verified */
            is_email_verified: boolean;
        };
        /**
         * UserRole
         * @description RBAC roles. There is intentionally no ``employee``/``office_member``.
         *
         *     ``super_admin`` is platform-only (``company_id`` and ``office_id`` are
         *     ``NULL``); ``company_owner``/``company_admin`` are company-level
         *     (``office_id`` ``NULL``); ``office_admin``/``inventory_manager`` are bound
         *     to exactly one office.
         *
         *     Members are upper-case because SQLAlchemy stores a native enum's *member
         *     names*; API input/output uses the lower-case database value instead.
         * @enum {string}
         */
        UserRole: "super_admin" | "company_owner" | "company_admin" | "office_admin" | "inventory_manager";
        /**
         * UserRoleUpdateRequest
         * @description Change a member's role (and office scope when required).
         */
        UserRoleUpdateRequest: {
            role: components["schemas"]["UserRole"];
            /**
             * Office Id
             * @description Wajib untuk office_admin/inventory_manager. Diabaikan/ditolak untuk role level perusahaan.
             */
            office_id?: string | null;
        };
        /**
         * UserStatusUpdateRequest
         * @description Activate or deactivate a member.
         */
        UserStatusUpdateRequest: {
            /** Is Active */
            is_active: boolean;
        };
        /**
         * UserSummary
         * @description A company member as returned by list/update endpoints.
         */
        UserSummary: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Email */
            email: string;
            role: components["schemas"]["UserRole"];
            /** Company Id */
            company_id: string | null;
            /** Office Id */
            office_id: string | null;
            /** Office Name */
            office_name?: string | null;
            /** Is Active */
            is_active: boolean;
            /** Is Email Verified */
            is_email_verified: boolean;
            /** Last Login At */
            last_login_at: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
        };
        /** ValidationError */
        ValidationError: {
            /** Location */
            loc: (string | number)[];
            /** Message */
            msg: string;
            /** Error Type */
            type: string;
            /** Input */
            input?: unknown;
            /** Context */
            ctx?: Record<string, never>;
        };
        /** VerifyEmailRequest */
        VerifyEmailRequest: {
            /** Token */
            token: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    health_api_v1_health_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthResponse"];
                };
            };
            /** @description Service Unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthResponse"];
                };
            };
        };
    };
    register_api_v1_auth_register_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RegisterRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RegisterResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    login_api_v1_auth_login_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LoginRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoginResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    refresh_api_v1_auth_refresh_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RefreshTokenRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TokenPair"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    logout_api_v1_auth_logout_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LogoutRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    verify_email_api_v1_auth_verify_email_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VerifyEmailRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MessageResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    forgot_password_api_v1_auth_forgot_password_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ForgotPasswordRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MessageResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    reset_password_api_v1_auth_reset_password_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResetPasswordRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MessageResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    change_password_api_v1_auth_change_password_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChangePasswordRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoginResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    me_api_v1_auth_me_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MeResponse"];
                };
            };
        };
    };
    list_users_api_v1_users_get: {
        parameters: {
            query?: {
                /** @description Filter by role. */
                role?: components["schemas"]["UserRole"] | null;
                /** @description Filter by office (company-wide actors only). */
                office_id?: string | null;
                /** @description Filter by active status. */
                is_active?: boolean | null;
                /** @description Search name or email. */
                search?: string | null;
                /** @description Page size (1-100). */
                limit?: number;
                /** @description Number of items to skip. */
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaginatedResponse_UserSummary_"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_user_role_api_v1_users__user_id__role_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Target user id */
                user_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UserRoleUpdateRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_user_status_api_v1_users__user_id__status_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Target user id */
                user_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UserStatusUpdateRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    create_invitation_api_v1_invitations_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InvitationCreateRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvitationCreateResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    accept_invitation_api_v1_invitations_accept_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InvitationAcceptRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvitationAcceptResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_offices_api_v1_offices_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OfficeSummary"][];
                };
            };
        };
    };
    create_office_api_v1_offices_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OfficeCreateRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OfficeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_office_quota_api_v1_offices_quota_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OfficeQuotaResponse"];
                };
            };
        };
    };
    get_office_api_v1_offices__office_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Office id */
                office_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OfficeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    deactivate_office_api_v1_offices__office_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Office id */
                office_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OfficeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_office_api_v1_offices__office_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Office id */
                office_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OfficeUpdateRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OfficeResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_api_v1_company_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyResponse"];
                };
            };
        };
    };
    update_company_api_v1_company_patch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CompanyUpdateRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_categories_api_v1_company_categories_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssetCategoryResponse"][];
                };
            };
        };
    };
    create_category_api_v1_company_categories_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AssetCategoryCreateRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssetCategoryResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    delete_category_api_v1_company_categories__category_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Category id */
                category_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssetCategoryResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_category_api_v1_company_categories__category_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Category id */
                category_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AssetCategoryUpdateRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssetCategoryResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_plans_api_v1_subscriptions_plans_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanResponse"][];
                };
            };
        };
    };
    current_subscription_api_v1_subscriptions_current_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SubscriptionStateResponse"];
                };
            };
        };
    };
    checkout_api_v1_subscriptions_checkout_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CheckoutRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CheckoutResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    simulate_callback_api_v1_subscriptions_simulate_callback_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SimulateCallbackRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SimulateCallbackResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    midtrans_webhook_api_v1_subscriptions_webhooks_midtrans_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    [key: string]: unknown;
                };
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MidtransWebhookResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    sync_payment_api_v1_subscriptions_invoices__invoice_id__sync_payment_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                invoice_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SyncPaymentResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    downgrade_api_v1_subscriptions_downgrade_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DowngradeRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SubscriptionStateResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    cancel_api_v1_subscriptions_cancel_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SubscriptionStateResponse"];
                };
            };
        };
    };
    list_invoices_api_v1_subscriptions_invoices_get: {
        parameters: {
            query?: {
                /** @description Page size (1-100). */
                limit?: number;
                /** @description Number of items to skip. */
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvoiceListResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_companies_api_v1_super_admin_companies_get: {
        parameters: {
            query?: {
                search?: string | null;
                status?: ("active" | "suspended") | null;
                plan_code?: string | null;
                /** @description Page size (1-100). */
                limit?: number;
                /** @description Number of items to skip. */
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaginatedResponse_SuperAdminCompanySummary_"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_detail_api_v1_super_admin_companies__company_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Company id */
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SuperAdminCompanyDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_company_status_api_v1_super_admin_companies__company_id__status_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Company id */
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SuperAdminCompanyStatusRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SuperAdminCompanySummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    override_company_subscription_api_v1_super_admin_companies__company_id__subscription_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Company id */
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SuperAdminSubscriptionOverrideRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SuperAdminCompanyDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    simulate_company_billing_api_v1_super_admin_companies__company_id__simulate_billing_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Company id */
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SuperAdminBillingSimulationRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SuperAdminCompanyDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_plans_api_v1_super_admin_plans_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanResponse"][];
                };
            };
        };
    };
    update_plan_api_v1_super_admin_plans__plan_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Subscription plan id */
                plan_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SuperAdminPlanUpdateRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlanResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_notifications_api_v1_notifications_get: {
        parameters: {
            query?: {
                /** @description Filter by read status (omit for all). */
                is_read?: boolean | null;
                /** @description Page size (1-100). */
                limit?: number;
                /** @description Number of items to skip. */
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaginatedResponse_NotificationResponse_"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_unread_count_api_v1_notifications_unread_count_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UnreadCountResponse"];
                };
            };
        };
    };
    mark_all_notifications_read_api_v1_notifications_read_all_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MarkAllReadResponse"];
                };
            };
        };
    };
    mark_notification_read_api_v1_notifications__notification_id__read_patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Notification id */
                notification_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["NotificationResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_assets_api_v1_assets_get: {
        parameters: {
            query?: {
                search?: string | null;
                home_office_id?: string | null;
                current_office_id?: string | null;
                category_id?: string | null;
                condition?: components["schemas"]["AssetCondition"] | null;
                operational_status?: components["schemas"]["AssetOperationalStatus"] | null;
                include_archived?: boolean;
                /** @description Page size (1-100). */
                limit?: number;
                /** @description Number of items to skip. */
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaginatedResponse_AssetSummaryResponse_"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    create_asset_api_v1_assets_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AssetCreateRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssetDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_asset_by_qr_api_v1_assets_by_qr__payload__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description QR payload aset `assettrack://assets/<uuid>` (mentah atau URL-encoded). Payload tidak dikenal, aset terarsip, atau milik perusahaan lain → 404. */
                payload: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssetDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_asset_api_v1_assets__asset_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Asset id */
                asset_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssetDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    archive_asset_api_v1_assets__asset_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Asset id */
                asset_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssetDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_asset_api_v1_assets__asset_id__patch: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Asset id */
                asset_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AssetUpdateRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssetDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_asset_activity_logs_api_v1_assets__asset_id__activity_logs_get: {
        parameters: {
            query?: {
                /** @description Page size (1-100). */
                limit?: number;
                /** @description Number of items to skip. */
                offset?: number;
            };
            header?: never;
            path: {
                /** @description Asset id */
                asset_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaginatedResponse_AssetActivityLogResponse_"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    upload_asset_photo_api_v1_assets__asset_id__photos_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Asset id */
                asset_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": components["schemas"]["Body_upload_asset_photo_api_v1_assets__asset_id__photos_post"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssetPhotoResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    delete_asset_photo_api_v1_assets__asset_id__photos__photo_id__delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Asset id */
                asset_id: string;
                /** @description Photo id */
                photo_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MessageResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_depreciation_summary_api_v1_depreciation_summary_get: {
        parameters: {
            query?: {
                /** @description Batasi ke satu kantor pemilik aset (home office). */
                office_id?: string | null;
                /** @description Tanggal evaluasi (YYYY-MM-DD). Default: hari ini (UTC). */
                as_of_date?: string | null;
                /** @description Page size (1-100). */
                limit?: number;
                /** @description Number of items to skip. */
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DepreciationSummaryResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_borrowings_api_v1_borrowings_get: {
        parameters: {
            query?: {
                direction?: "incoming" | "outgoing" | "all";
                status?: components["schemas"]["BorrowingRequestStatus"] | null;
                office_id?: string | null;
                q?: string | null;
                /** @description Page size (1-100). */
                limit?: number;
                /** @description Number of items to skip. */
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaginatedResponse_BorrowingSummaryResponse_"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    create_borrowing_api_v1_borrowings_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BorrowingCreateRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BorrowingDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    run_borrowing_lifecycle_api_v1_borrowings_run_lifecycle_post: {
        parameters: {
            query?: {
                as_of_date?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BorrowingLifecycleJobResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_borrowing_api_v1_borrowings__borrowing_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                borrowing_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BorrowingDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    approve_borrowing_api_v1_borrowings__borrowing_id__approve_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                borrowing_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["BorrowingApproveRequest"] | null;
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BorrowingDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    reject_borrowing_api_v1_borrowings__borrowing_id__reject_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                borrowing_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BorrowingReasonRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BorrowingDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    cancel_borrowing_api_v1_borrowings__borrowing_id__cancel_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                borrowing_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BorrowingReasonRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BorrowingDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    mark_borrowing_ready_api_v1_borrowings__borrowing_id__mark_ready_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                borrowing_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["BorrowingHandoverRequest"] | null;
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BorrowingDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    confirm_borrowing_receive_api_v1_borrowings__borrowing_id__confirm_receive_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                borrowing_id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["BorrowingReceiveRequest"] | null;
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BorrowingDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    request_borrowing_extension_api_v1_borrowings__borrowing_id__request_extension_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                borrowing_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BorrowingExtensionCreateRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BorrowingDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    approve_borrowing_extension_api_v1_borrowings__borrowing_id__approve_extension_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                borrowing_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BorrowingExtensionDecisionRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BorrowingDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    request_borrowing_return_api_v1_borrowings__borrowing_id__request_return_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                borrowing_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BorrowingReturnRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BorrowingDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    confirm_borrowing_return_api_v1_borrowings__borrowing_id__confirm_return_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                borrowing_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BorrowingReturnConfirmRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BorrowingDetailResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_office_dashboard_api_v1_dashboard_office_get: {
        parameters: {
            query?: {
                /** @description Wajib atau opsional untuk level perusahaan; diabaikan/divalidasi untuk level kantor. */
                office_id?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OfficeDashboardResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_dashboard_api_v1_dashboard_company_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyDashboardResponse"];
                };
            };
        };
    };
    get_report_api_v1_reports__report_type__get: {
        parameters: {
            query?: {
                format?: components["schemas"]["ReportFormat"];
                office_id?: string | null;
                category_id?: string | null;
                condition?: components["schemas"]["AssetCondition"] | null;
                operational_status?: components["schemas"]["AssetOperationalStatus"] | null;
                borrowing_status?: components["schemas"]["BorrowingRequestStatus"] | null;
                return_condition?: components["schemas"]["BorrowingReturnCondition"] | null;
                date_from?: string | null;
                date_to?: string | null;
                as_of_date?: string | null;
                /** @description Page size (1-100). */
                limit?: number;
                /** @description Number of items to skip. */
                offset?: number;
            };
            header?: never;
            path: {
                report_type: components["schemas"]["ReportType"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description JSON preview atau stream file CSV (`text/csv`) / PDF (`application/pdf`) */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportPreviewResponse"];
                    "text/csv": string;
                    "application/pdf": string;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
}

