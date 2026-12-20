import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import type { OfficeSummary, UserSummary } from "@/lib/api";
import type { Role } from "@/lib/session";
import {
  isOfficeScopedRole,
  manageableRoles,
  roleLabel,
} from "@/lib/user-management";
import {
  fontFamilies,
  fontSizes,
  radii,
  spacing,
  typography,
} from "@/theme/tokens";

import { ChoiceChips } from "./choice-chips";
import { RoleBadge } from "./role-badge";

type Props = {
  visible: boolean;
  member: UserSummary | null;
  actorRole: Role;
  offices: readonly OfficeSummary[];
  busy?: boolean;
  onCancel: () => void;
  /** Parent closes this modal and opens `ConfirmDialog` before writing. */
  onSubmit: (role: Role, officeId: string | null) => void;
};

/** Role + office picker; the actual mutation is confirmed in `ConfirmDialog`. */
export function ChangeRoleModal({
  visible,
  member,
  actorRole,
  offices,
  busy = false,
  onCancel,
  onSubmit,
}: Props) {
  const { colors } = useTheme();
  const [role, setRole] = useState<Role | null>(null);
  const [officeId, setOfficeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeOffices = offices.filter((office) => office.is_active);

  useEffect(() => {
    if (!visible || !member) return;

    const options = manageableRoles(actorRole);
    const initialRole = options.includes(member.role) ? member.role : options[0] ?? null;
    const firstActiveOffice = offices.find((office) => office.is_active)?.id ?? null;
    setRole(initialRole);
    setOfficeId(
      initialRole && isOfficeScopedRole(initialRole)
        ? member.office_id ?? firstActiveOffice
        : null,
    );
    setError(null);
  }, [visible, member, actorRole, offices]);

  if (!member) return null;

  const selectRole = (next: Role) => {
    setRole(next);
    setOfficeId(
      isOfficeScopedRole(next) ? officeId ?? activeOffices[0]?.id ?? null : null,
    );
    setError(null);
  };

  const submit = () => {
    if (!role) {
      setError("Pilih role baru terlebih dahulu.");
      return;
    }
    if (isOfficeScopedRole(role) && !officeId) {
      setError("Pilih kantor untuk role ini.");
      return;
    }
    onSubmit(role, isOfficeScopedRole(role) ? officeId : null);
  };

  const roleOptions = manageableRoles(actorRole).map((value) => ({
    value,
    label: roleLabel(value),
  }));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!busy) onCancel();
      }}
    >
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!busy) onCancel();
          }}
          accessibilityRole="button"
          accessibilityLabel="Tutup dialog ubah role"
        />

        <View
          testID="change-role-modal"
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.heading}>
              <Text style={[typography.h2, { color: colors.textPrimary }]}>Ubah Role</Text>
              <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                {member.name} saat ini{" "}
                <Text
                  style={{
                    color: colors.textPrimary,
                    fontWeight: "600",
                    fontFamily: fontFamilies.bodySemi,
                  }}
                >
                  {roleLabel(member.role)}
                </Text>
                .
              </Text>
              <RoleBadge role={member.role} />
            </View>

            <ChoiceChips
              label="Role baru"
              options={roleOptions}
              value={role}
              onChange={selectRole}
              disabled={busy}
            />

            {role && isOfficeScopedRole(role) ? (
              activeOffices.length > 0 ? (
                <ChoiceChips
                  label="Kantor"
                  options={activeOffices.map((office) => ({
                    value: office.id,
                    label: office.name,
                    description: office.code,
                  }))}
                  value={officeId}
                  onChange={setOfficeId}
                  disabled={busy}
                />
              ) : (
                <Text style={[typography.bodySm, { color: colors.warning }]}>
                  Belum ada kantor aktif. Tambahkan kantor terlebih dahulu.
                </Text>
              )
            ) : null}

            {error ? (
              <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
                {error}
              </Text>
            ) : null}
          </ScrollView>

          <View style={[styles.actions, { borderTopColor: colors.border }]}>
            <Button label="Batal" variant="outline" size="sm" onPress={onCancel} disabled={busy} />
            <Button label="Tinjau Perubahan" size="sm" onPress={submit} disabled={busy} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  card: {
    width: "100%",
    maxWidth: 480,
    maxHeight: "85%",
    borderRadius: radii.lg,
    borderWidth: 1,
    overflow: "hidden",
  },
  content: {
    gap: spacing.lg,
    padding: spacing.lg,
  },
  heading: {
    gap: spacing.xs,
  },
  error: {
    fontSize: fontSizes.bodySm,
    fontWeight: "500",
    fontFamily: fontFamilies.bodyMedium,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: spacing.sm,
    padding: spacing.lg,
    borderTopWidth: 1,
  },
});
