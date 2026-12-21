import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import {
  ActiveFilterPills,
  Button,
  ConfirmDialog,
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  FilterOverlayModal,
  FilterTriggerButton,
  LoadingState,
  SearchField,
  type ActiveFilterPill,
  type FilterOverlaySection,
} from "@/components/ui";
import { ChangeRoleModal } from "@/components/users/change-role-modal";
import { MemberCard } from "@/components/users/member-card";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useTheme } from "@/hooks/use-theme";
import { ApiError } from "@/lib/api-error";
import type { OfficeSummary, UserSummary } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-message";
import type { Role } from "@/lib/session";
import {
  canManageMember,
  canManageUsers,
  describeQuota,
  readQuotaDetails,
  ROLE_ORDER,
  roleLabel,
  type QuotaDetails,
} from "@/lib/user-management";
import {
  listMembers,
  listOffices,
  updateMemberRole,
  updateMemberStatus,
} from "@/lib/user-service";
import { useSession } from "@/store/auth";
import { toast } from "@/store/toast";
import { spacing, typography } from "@/theme/tokens";

const PAGE_SIZE = 20;

type FilterRole = "all" | Role;
type FilterStatus = "all" | "active" | "inactive";

type Filters = {
  search: string;
  role: FilterRole;
  status: FilterStatus;
};

type PendingAction =
  | { kind: "role"; member: UserSummary; role: Role; officeId: string | null }
  | { kind: "status"; member: UserSummary };

function statusQuery(status: FilterStatus): boolean | undefined {
  if (status === "all") return undefined;
  return status === "active";
}

/** Member management. Every role change and (de)activation is confirmed in `ConfirmDialog`. */
export default function UsersScreen() {
  const session = useSession();

  if (!session) return null;

  return <MembersScreen actorRole={session.role} actorId={session.user.id} />;
}

function MembersScreen({ actorRole, actorId }: { actorRole: Role; actorId: string }) {
  const { colors } = useTheme();
  const canManage = canManageUsers(actorRole);

  const [members, setMembers] = useState<UserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [offices, setOffices] = useState<OfficeSummary[]>([]);
  const [officesError, setOfficesError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchText, setSearchText] = useState("");
  const debouncedSearch = useDebouncedValue(searchText, 350);
  const [filters, setFilters] = useState<Filters>({
    search: "",
    role: "all",
    status: "all",
  });
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftRole, setDraftRole] = useState<FilterRole>("all");
  const [draftStatus, setDraftStatus] = useState<FilterStatus>("all");

  useEffect(() => {
    const trimmed = debouncedSearch.trim();
    setFilters((current) =>
      current.search === trimmed ? current : { ...current, search: trimmed },
    );
  }, [debouncedSearch]);

  const [pending, setPending] = useState<PendingAction | null>(null);
  const [roleTarget, setRoleTarget] = useState<UserSummary | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [quota, setQuota] = useState<QuotaDetails | null>(null);

  const load = useCallback(
    async (reset: boolean) => {
      if (!canManage) {
        setLoading(false);
        return;
      }

      if (reset) setLoading(true);
      else setLoadingMore(true);

      try {
        const page = await listMembers({
          limit: PAGE_SIZE,
          offset: reset ? 0 : members.length,
          search: filters.search || undefined,
          role: filters.role === "all" ? undefined : filters.role,
          is_active: statusQuery(filters.status),
        });

        setMembers((current) => (reset ? page.items : [...current, ...page.items]));
        setTotal(page.total);
        setError(null);
      } catch (cause) {
        setError(getErrorMessage(cause, "Daftar anggota gagal dimuat."));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [canManage, filters, members.length],
  );

  useEffect(() => {
    void load(true);
  }, [filters, canManage]);

  useEffect(() => {
    if (!canManage) return;

    let active = true;

    listOffices()
      .then((result) => {
        if (active) {
          setOffices(result);
          setOfficesError(null);
        }
      })
      .catch((cause) => {
        if (active) setOfficesError(getErrorMessage(cause, "Daftar kantor gagal dimuat."));
      });

    return () => {
      active = false;
    };
  }, [canManage]);

  const roleFilterOptions = useMemo(
    () => [
      { value: "all" as const, label: "Semua role" },
      ...ROLE_ORDER.filter((role) => role !== "super_admin").map((role) => ({
        value: role,
        label: roleLabel(role),
      })),
    ],
    [],
  );

  const statusFilterOptions = [
    { value: "all" as const, label: "Semua status" },
    { value: "active" as const, label: "Aktif" },
    { value: "inactive" as const, label: "Nonaktif" },
  ];

  const openFilterModal = () => {
    setDraftRole(filters.role);
    setDraftStatus(filters.status);
    setFilterOpen(true);
  };

  const applyFilterModal = () => {
    setFilters((current) => ({ ...current, role: draftRole, status: draftStatus }));
    setFilterOpen(false);
  };

  const resetFilterModal = () => {
    setDraftRole("all");
    setDraftStatus("all");
    setFilters((current) => ({ ...current, role: "all", status: "all" }));
    setFilterOpen(false);
  };

  const activeCategoryFilterCount =
    (filters.role !== "all" ? 1 : 0) + (filters.status !== "all" ? 1 : 0);

  const filterSections: FilterOverlaySection[] = [
    {
      key: "role",
      title: "Role",
      options: roleFilterOptions,
      value: draftRole,
      onChange: (value) => setDraftRole(value as FilterRole),
    },
    {
      key: "status",
      title: "Status Akun",
      options: statusFilterOptions,
      value: draftStatus,
      onChange: (value) => setDraftStatus(value as FilterStatus),
    },
  ];

  const activePills: ActiveFilterPill[] = [];
  if (filters.role !== "all") {
    activePills.push({
      key: "role",
      label: `Role: ${roleLabel(filters.role)}`,
      onRemove: () => setFilters((current) => ({ ...current, role: "all" })),
    });
  }
  if (filters.status !== "all") {
    activePills.push({
      key: "status",
      label: `Status: ${filters.status === "active" ? "Aktif" : "Nonaktif"}`,
      onRemove: () => setFilters((current) => ({ ...current, status: "all" })),
    });
  }

  const describePendingAction = (action: PendingAction): string => {
    if (action.kind === "status") {
      return action.member.is_active
        ? `Nonaktifkan ${action.member.name}? Ia langsung keluar dan tidak bisa masuk sampai diaktifkan lagi.`
        : `Aktifkan lagi ${action.member.name}? Ini memakai satu kursi kuota pengguna.`;
    }

    const office = action.officeId
      ? offices.find((item) => item.id === action.officeId)?.name ?? "kantor terpilih"
      : null;
    const scope = office ? ` di ${office}` : "";
    return `Ubah role ${action.member.name} dari ${roleLabel(action.member.role)} menjadi ${roleLabel(action.role)}${scope}?`;
  };

  const confirmPending = async () => {
    if (!pending) return;

    setActionBusy(true);
    const action = pending;

    try {
      const updated =
        action.kind === "role"
          ? await updateMemberRole(action.member.id, {
              role: action.role,
              office_id: action.officeId,
            })
          : await updateMemberStatus(action.member.id, {
              is_active: !action.member.is_active,
            });

      setMembers((current) =>
        current.map((member) => (member.id === updated.id ? updated : member)),
      );
      setQuota(null);
      if (action.kind === "role") {
        toast.success(`Role ${action.member.name} berhasil diperbarui.`);
      } else {
        toast.success(
          action.member.is_active
            ? `${action.member.name} berhasil dinonaktifkan.`
            : `${action.member.name} berhasil diaktifkan.`,
        );
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "USER_QUOTA_EXCEEDED") {
        setQuota(readQuotaDetails(cause.details));
      }
      toast.error(getErrorMessage(cause, "Perubahan anggota gagal disimpan."));
    } finally {
      setActionBusy(false);
      setPending(null);
    }
  };

  const openRoleModal = (member: UserSummary) => {
    setRoleTarget(member);
  };

  const submitRoleChange = (role: Role, officeId: string | null) => {
    if (!roleTarget) return;
    const member = roleTarget;
    setRoleTarget(null);

    if (member.role === role && member.office_id === officeId) {
      toast.info("Role dan kantor anggota tidak berubah.");
      return;
    }

    setPending({ kind: "role", member, role, officeId });
  };

  const isSelf = (member: UserSummary) => member.id === actorId;
  const canActOn = (member: UserSummary) =>
    canManage && !isSelf(member) && canManageMember(actorRole, member.role);

  if (!canManage) {
    return (
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <EntitlementLockBanner
          tone="permission"
          title="Manajemen Anggota Terkunci"
          message="Hanya Company Owner, Company Admin, dan Office Admin yang dapat mengelola anggota."
          actionLabel="Kembali"
          onAction={() => router.back()}
        />
      </ScrollView>
    );
  }

  const pendingMessage = pending ? describePendingAction(pending) : "";
  const pendingDestructive =
    pending?.kind === "status" ? pending.member.is_active : false;

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {quota ? (
          <EntitlementLockBanner
            tone="entitlement"
            title="Kuota Pengguna Penuh"
            message={`${describeQuota(quota)} Upgrade paket untuk menambah anggota.`}
            actionLabel="Tutup"
            onAction={() => setQuota(null)}
          />
        ) : null}

        <View style={styles.heading}>
          <View style={styles.headingCopy}>
            <Text style={[typography.h1, { color: colors.textPrimary }]}>Anggota</Text>
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              {total} anggota terdaftar
              {officesError ? ` • ${officesError}` : ""}
            </Text>
          </View>
          {canManage ? (
            <Button
              label="Undang Anggota"
              size="sm"
              onPress={() => router.push("/(app)/invite-member")}
            />
          ) : null}
        </View>

        <View style={styles.searchRow}>
          <View style={styles.searchField}>
            <SearchField
              label="Cari anggota"
              value={searchText}
              onChangeText={setSearchText}
              placeholder="Nama atau email"
            />
          </View>
          <View style={styles.filterButtonSlot}>
            <FilterTriggerButton
              activeCount={activeCategoryFilterCount}
              onPress={openFilterModal}
            />
          </View>
        </View>

        <ActiveFilterPills
          pills={activePills}
          onResetAll={resetFilterModal}
        />

        {loading ? (
          <LoadingState rows={4} label="Memuat daftar anggota" />
        ) : error && members.length === 0 ? (
          <ErrorState message={error} onRetry={() => void load(true)} retrying={loading} />
        ) : members.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title="Belum ada anggota"
            description={
              filters.search || filters.role !== "all" || filters.status !== "all"
                ? "Tidak ada anggota yang cocok dengan pencarian atau filter ini."
                : "Undang rekan tim untuk ikut mengelola aset sesuai role-nya."
            }
            actionLabel={canManage ? "Undang Anggota" : undefined}
            onAction={canManage ? () => router.push("/(app)/invite-member") : undefined}
          />
        ) : (
          <View style={styles.list}>
            {error ? (
              <FormMessage message={error} />
            ) : null}

            {members.map((member) => (
              <MemberCard
                key={member.id}
                member={member}
                isSelf={isSelf(member)}
                canChangeRole={canActOn(member)}
                canToggleStatus={canActOn(member)}
                busy={actionBusy}
                onChangeRole={openRoleModal}
                onToggleStatus={(target) => {
                  setPending({ kind: "status", member: target });
                }}
              />
            ))}

            {members.length < total ? (
              <Button
                label={`Muat lagi (${total - members.length})`}
                variant="outline"
                size="sm"
                loading={loadingMore}
                onPress={() => void load(false)}
              />
            ) : null}
          </View>
        )}
      </ScrollView>

      <FilterOverlayModal
        visible={filterOpen}
        title="Filter Anggota"
        sections={filterSections}
        onApply={applyFilterModal}
        onReset={resetFilterModal}
        onClose={() => setFilterOpen(false)}
      />

      <ChangeRoleModal
        visible={roleTarget !== null}
        member={roleTarget}
        actorRole={actorRole}
        offices={offices}
        busy={actionBusy}
        onCancel={() => setRoleTarget(null)}
        onSubmit={submitRoleChange}
      />

      <ConfirmDialog
        visible={pending !== null}
        title={pending?.kind === "role" ? "Ubah Role Anggota" : "Ubah Status Anggota"}
        message={pendingMessage}
        confirmLabel={pending?.kind === "role" ? "Ya, Ubah Role" : "Ya, Lanjutkan"}
        destructive={pendingDestructive}
        loading={actionBusy}
        onCancel={() => {
          if (!actionBusy) setPending(null);
        }}
        onConfirm={() => void confirmPending()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    gap: spacing.lg,
    padding: spacing.lg,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  headingCopy: {
    flex: 1,
    gap: 2,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
  },
  searchField: {
    flex: 1,
  },
  filterButtonSlot: {
    paddingBottom: 0,
  },
  list: {
    gap: spacing.md,
  },
});
