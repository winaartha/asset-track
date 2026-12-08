/**
 * Zod schemas for member invitations and invitation acceptance (task 3.3).
 *
 * The invite schema is a factory because the allowed role list depends on the
 * actor: `office_admin` may only invite `inventory_manager`, `company_admin`
 * cannot grant `company_admin`, and `company_owner` may grant every manageable
 * role. The office/role invariant mirrors `app/core/rbac.py`.
 */

import { z } from "zod";

import type { Role } from "../session.ts";
import {
  isOfficeScopedRole,
  manageableRoles,
} from "../user-management.ts";
import { emailSchema, passwordSchema } from "./auth.ts";

export function createInviteMemberSchema(actorRole: Role) {
  const allowed = manageableRoles(actorRole);

  return z
    .object({
      email: emailSchema,
      role: z.string().refine(
        (value): value is Role => (allowed as string[]).includes(value),
        "Role tidak tersedia untuk kewenangan Anda.",
      ),
      office_id: z.string().uuid("Kantor tidak valid.").nullable(),
    })
    .superRefine((values, context) => {
      // Skip office rules when the actor may not grant this role at all; the
      // `role` issue already explains the failure.
      if (!(allowed as string[]).includes(values.role)) return;

      if (isOfficeScopedRole(values.role) && !values.office_id) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["office_id"],
          message: "Pilih kantor untuk role ini.",
        });
      }
      if (!isOfficeScopedRole(values.role) && values.office_id) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["office_id"],
          message: "Role level perusahaan tidak memakai kantor.",
        });
      }
    });
}

export type InviteMemberFormValues = z.infer<
  ReturnType<typeof createInviteMemberSchema>
>;

export const acceptInvitationSchema = z
  .object({
    token: z.string().trim().min(1, "Token undangan wajib diisi."),
    name: z
      .string()
      .trim()
      .min(1, "Nama lengkap wajib diisi.")
      .max(120, "Nama lengkap maksimal 120 karakter."),
    password: passwordSchema,
    confirm_password: z.string().min(1, "Konfirmasi kata sandi wajib diisi."),
  })
  .refine((values) => values.password === values.confirm_password, {
    path: ["confirm_password"],
    message: "Konfirmasi kata sandi tidak sama dengan kata sandi baru.",
  });

export type AcceptInvitationFormValues = z.infer<typeof acceptInvitationSchema>;
