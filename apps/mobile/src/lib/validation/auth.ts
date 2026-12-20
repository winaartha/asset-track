/**
 * Zod schemas for the `(auth)` forms (task 3.1).
 *
 * Rules mirror the backend (`apps/api/app/modules/auth/schemas.py`) so the
 * inline messages match what the API would reject: email format, password
 * length + letter/digit composition, name/company/office lengths, and the
 * office-code character set.
 */

import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .min(1, "Email wajib diisi.")
  .email("Format email tidak valid.");

export const passwordSchema = z
  .string()
  .min(8, "Kata sandi minimal 8 karakter.")
  .max(128, "Kata sandi maksimal 128 karakter.")
  .refine((value) => /[A-Za-z]/.test(value), "Kata sandi harus mengandung huruf.")
  .refine((value) => /\d/.test(value), "Kata sandi harus mengandung angka.");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Kata sandi wajib diisi."),
});

export const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Nama lengkap wajib diisi.")
      .max(120, "Nama lengkap maksimal 120 karakter."),
    email: emailSchema,
    password: passwordSchema,
    confirm_password: z.string().min(1, "Konfirmasi kata sandi wajib diisi."),
    company_name: z
      .string()
      .trim()
      .min(1, "Nama perusahaan wajib diisi.")
      .max(160, "Nama perusahaan maksimal 160 karakter."),
    office_name: z
      .string()
      .trim()
      .min(1, "Nama kantor wajib diisi.")
      .max(120, "Nama kantor maksimal 120 karakter."),
    office_code: z
      .string()
      .trim()
      .min(2, "Kode kantor minimal 2 karakter.")
      .max(32, "Kode kantor maksimal 32 karakter.")
      .regex(/^[A-Za-z0-9_-]+$/, "Gunakan huruf, angka, garis bawah, atau tanda hubung."),
  })
  .refine((values) => values.password === values.confirm_password, {
    path: ["confirm_password"],
    message: "Konfirmasi kata sandi tidak sama dengan kata sandi.",
  });

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(1, "Token reset wajib diisi."),
    password: passwordSchema,
    confirm_password: z.string().min(1, "Konfirmasi kata sandi wajib diisi."),
  })
  .refine((values) => values.password === values.confirm_password, {
    path: ["confirm_password"],
    message: "Konfirmasi kata sandi tidak sama dengan kata sandi baru.",
  });

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(1, "Token verifikasi wajib diisi."),
});

export const changePasswordSchema = z
  .object({
    current_password: z.string().min(1, "Kata sandi saat ini wajib diisi."),
    password: passwordSchema,
    confirm_password: z.string().min(1, "Konfirmasi kata sandi wajib diisi."),
  })
  .refine((values) => values.password === values.confirm_password, {
    path: ["confirm_password"],
    message: "Konfirmasi kata sandi tidak sama dengan kata sandi baru.",
  })
  .refine((values) => values.password !== values.current_password, {
    path: ["password"],
    message: "Kata sandi baru harus berbeda dari kata sandi saat ini.",
  });

export type LoginFormValues = z.infer<typeof loginSchema>;
export type RegisterFormValues = z.infer<typeof registerSchema>;
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;
export type VerifyEmailFormValues = z.infer<typeof verifyEmailSchema>;
export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>;
