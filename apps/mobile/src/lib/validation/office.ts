import { z } from "zod";

export const officeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama kantor wajib diisi.")
    .max(120, "Nama kantor maksimal 120 karakter."),
  code: z
    .string()
    .trim()
    .min(2, "Kode kantor minimal 2 karakter.")
    .max(32, "Kode kantor maksimal 32 karakter.")
    .regex(/^[A-Za-z0-9_-]+$/, "Gunakan huruf, angka, tanda hubung, atau garis bawah.")
    .transform((value) => value.toUpperCase()),
  address: z.string().trim().max(500, "Alamat maksimal 500 karakter."),
  city: z.string().trim().max(80, "Kota maksimal 80 karakter."),
});

export type OfficeFormValues = z.infer<typeof officeSchema>;
