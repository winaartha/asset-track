import { z } from "zod";

export const companyProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama perusahaan wajib diisi.")
    .max(160, "Nama perusahaan maksimal 160 karakter."),
  phone: z.string().trim().max(32, "Nomor telepon maksimal 32 karakter."),
  address: z.string().trim(),
});

export const assetCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama kategori wajib diisi.")
    .max(120, "Nama kategori maksimal 120 karakter."),
  description: z.string().trim().max(1000, "Deskripsi maksimal 1000 karakter."),
});

export type CompanyProfileFormValues = z.infer<typeof companyProfileSchema>;
export type AssetCategoryFormValues = z.infer<typeof assetCategorySchema>;
