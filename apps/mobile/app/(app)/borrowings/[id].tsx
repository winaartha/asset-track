import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { AssetBadge } from "@/components/assets/asset-badge";
import { FormMessage } from "@/components/auth/form-message";
import {
  ExtensionModal,
  HandoverModal,
  PartialReturnModal,
  ReasonModal,
  ReturnInspectionModal,
} from "@/components/borrowings/borrowing-action-modals";
import { BorrowingQrReceiveModal } from "@/components/borrowings/borrowing-qr-receive-modal";
import {
  Button,
  ConfirmDialog,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
} from "@/components/ui";
import {
  useApproveBorrowing,
  useApproveBorrowingExtension,
  useBorrowingDetail,
  useCancelBorrowing,
  useConfirmBorrowingReceive,
  useConfirmBorrowingReturn,
  useMarkBorrowingReady,
  useRejectBorrowing,
  useRequestBorrowingExtension,
  useRequestBorrowingReturn,
} from "@/hooks/use-borrowings";
import { useTheme } from "@/hooks/use-theme";
import type {
  BorrowingDetailResponse,
  BorrowingItemResponse,
  BorrowingReturnInspectionItem,
} from "@/lib/api";
import { conditionBadge, operationalStatusBadge } from "@/lib/asset-format";
import {
  borrowingActionErrorText,
  borrowingAvailableActions,
  borrowingItemStatusToken,
  borrowingTimeline,
  hasDamagedOrLostInspection,
  returnConditionMeta,
  type TimelineTone,
} from "@/lib/borrowing-detail";
import {
  borrowingDateRangeLabel,
  borrowingItemCountLabel,
  borrowingRouteLabel,
  borrowingStatusToken,
} from "@/lib/borrowing-format";
import { getErrorMessage } from "@/lib/error-message";
import type { Session } from "@/lib/session";
import { formatDate } from "@/lib/subscription-format";
import { useSession } from "@/store/auth";
import {
  fontFamilies,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

type ConfirmState =
  | { kind: "approve" }
  | { kind: "reject"; reason: string }
  | { kind: "cancel"; reason: string }
  | { kind: "review_extension"; extensionId: string; approve: boolean }
  | { kind: "confirm_return_damaged_lost"; items: BorrowingReturnInspectionItem[] };

/**
 * Borrowing Detail & Workflow Actions screen (module 08, task 3.3).
 *
 * Displays header metadata, per-item status list, extension history,
 * chronological timeline, and role/status-gated workflow actions with
 * ConfirmDialog for critical mutations and module-06 QR scanning for receive.
 */
export default function BorrowingDetailScreen() {
  const session = useSession();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const borrowingId = Array.isArray(params.id)
    ? (params.id[0] ?? null)
    : (params.id ?? null);

  if (!session) return null;

  return <BorrowingDetailView session={session} borrowingId={borrowingId} />;
}

function BorrowingDetailView({
  session,
  borrowingId,
}: {
  session: Session;
  borrowingId: string | null;
}) {
  const { colors } = useTheme();
  const companyId = session.companyId;

  const detailQuery = useBorrowingDetail(companyId, borrowingId);

  const approveMutation = useApproveBorrowing(companyId, borrowingId);
  const rejectMutation = useRejectBorrowing(companyId, borrowingId);
  const cancelMutation = useCancelBorrowing(companyId, borrowingId);
  const markReadyMutation = useMarkBorrowingReady(companyId, borrowingId);
  const confirmReceiveMutation = useConfirmBorrowingReceive(companyId, borrowingId);
  const requestExtensionMutation = useRequestBorrowingExtension(companyId, borrowingId);
  const approveExtensionMutation = useApproveBorrowingExtension(companyId, borrowingId);
  const requestReturnMutation = useRequestBorrowingReturn(companyId, borrowingId);
  const confirmReturnMutation = useConfirmBorrowingReturn(companyId, borrowingId);

  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [reasonModalMode, setReasonModalMode] = useState<"reject" | "cancel" | null>(null);
  const [handoverModalOpen, setHandoverModalOpen] = useState(false);
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [extensionModalOpen, setExtensionModalOpen] = useState(false);
  const [partialReturnModalOpen, setPartialReturnModalOpen] = useState(false);
  const [inspectionModalOpen, setInspectionModalOpen] = useState(false);

  const detail = detailQuery.data ?? null;

  const actions = useMemo(
    () =>
      detail
        ? borrowingAvailableActions(detail, {
            role: session.role,
            officeId: session.officeId,
            userId: session.user.id,
          })
        : null,
    [detail, session.role, session.officeId, session.user.id],
  );

  const timeline = useMemo(
    () => (detail ? borrowingTimeline(detail) : []),
    [detail],
  );

  if (!companyId || !borrowingId) {
    return (
      <View style={[styles.fallback, { backgroundColor: colors.background }]}>
        <EntitlementLockBanner
          tone="permission"
          title="Detail Peminjaman Tidak Tersedia"
          message="Permintaan peminjaman tidak ditemukan atau akun tidak terhubung ke perusahaan."
          actionLabel="Kembali"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  if (detailQuery.isPending) {
    return (
      <View style={[styles.fallback, { backgroundColor: colors.background }]}>
        <LoadingState rows={5} label="Memuat detail peminjaman" />
      </View>
    );
  }

  if (detailQuery.isError || !detail || !actions) {
    return (
      <View style={[styles.fallback, { backgroundColor: colors.background }]}>
        <ErrorState
          title="Gagal Memuat Detail Peminjaman"
          message={getErrorMessage(
            detailQuery.error,
            "Detail peminjaman gagal dimuat.",
          )}
          onRetry={() => void detailQuery.refetch()}
          retrying={detailQuery.isRefetching}
        />
      </View>
    );
  }

  const anyMutating =
    approveMutation.isPending ||
    rejectMutation.isPending ||
    cancelMutation.isPending ||
    markReadyMutation.isPending ||
    confirmReceiveMutation.isPending ||
    requestExtensionMutation.isPending ||
    approveExtensionMutation.isPending ||
    requestReturnMutation.isPending ||
    confirmReturnMutation.isPending;

  const handleMutationError = (error: unknown) => {
    setActionError(borrowingActionErrorText(error));
  };

  const executeConfirm = () => {
    if (!confirmState) return;
    setActionError(null);

    switch (confirmState.kind) {
      case "approve":
        approveMutation.mutate(undefined, {
          onSuccess: () => setConfirmState(null),
          onError: (err) => {
            setConfirmState(null);
            handleMutationError(err);
          },
        });
        break;
      case "reject":
        rejectMutation.mutate(
          { reason: confirmState.reason },
          {
            onSuccess: () => setConfirmState(null),
            onError: (err) => {
              setConfirmState(null);
              handleMutationError(err);
            },
          },
        );
        break;
      case "cancel":
        cancelMutation.mutate(
          { reason: confirmState.reason },
          {
            onSuccess: () => setConfirmState(null),
            onError: (err) => {
              setConfirmState(null);
              handleMutationError(err);
            },
          },
        );
        break;
      case "review_extension":
        approveExtensionMutation.mutate(
          {
            extension_id: confirmState.extensionId,
            approve: confirmState.approve,
          },
          {
            onSuccess: () => setConfirmState(null),
            onError: (err) => {
              setConfirmState(null);
              handleMutationError(err);
            },
          },
        );
        break;
      case "confirm_return_damaged_lost":
        confirmReturnMutation.mutate(
          { items: confirmState.items },
          {
            onSuccess: () => {
              setConfirmState(null);
              setInspectionModalOpen(false);
            },
            onError: (err) => {
              setConfirmState(null);
              handleMutationError(err);
            },
          },
        );
        break;
    }
  };

  const confirmDialogProps = getConfirmDialogCopy(confirmState, detail);
  const headerBadge = borrowingStatusToken(detail.status);
  const hasAnyAction =
    actions.canApprove ||
    actions.canReject ||
    actions.canCancel ||
    actions.canMarkReady ||
    actions.canConfirmReceive ||
    actions.canRequestExtension ||
    actions.canReviewExtension ||
    actions.canRequestReturn ||
    actions.canConfirmReturn;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={detailQuery.isRefetching}
            onRefresh={() => {
              setActionError(null);
              void detailQuery.refetch();
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.headerTop}>
            <Text
              style={[
                typography.mono,
                tabularNums,
                { color: colors.textSecondary },
              ]}
            >
              {detail.request_code}
            </Text>
            <AssetBadge
              label={headerBadge.label}
              color={headerBadge.color}
              bg={headerBadge.bg}
              border={headerBadge.border}
            />
          </View>

          <Text style={[typography.h2, { color: colors.textPrimary }]}>
            {borrowingRouteLabel(
              detail.source_office_name,
              detail.target_office_name,
            )}
          </Text>

          <View style={styles.metaGrid}>
            <MetaRow
              label="Rentang Tanggal"
              value={borrowingDateRangeLabel(
                detail.requested_start_date,
                detail.expected_return_date,
              )}
              tabular
            />
            <MetaRow
              label="Jumlah Aset"
              value={borrowingItemCountLabel(
                detail.item_count,
                detail.active_item_count,
              )}
              tabular
            />
            {detail.requested_by_name ? (
              <MetaRow label="Pemohon" value={detail.requested_by_name} />
            ) : null}
            <MetaRow label="Alasan" value={detail.reason} />
            {detail.handover_notes ? (
              <MetaRow
                label="Catatan Serah Terima"
                value={detail.handover_notes}
              />
            ) : null}
            {detail.rejection_reason ? (
              <MetaRow
                label="Catatan Penolakan / Batal"
                value={detail.rejection_reason}
              />
            ) : null}
          </View>
        </View>

        {actionError ? <FormMessage message={actionError} /> : null}

        {hasAnyAction ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Aksi Workflow
            </Text>

            <View style={styles.actionStack}>
              {actions.canApprove ? (
                <Button
                  label="Setujui Peminjaman"
                  disabled={anyMutating}
                  onPress={() => {
                    setActionError(null);
                    setConfirmState({ kind: "approve" });
                  }}
                  fullWidth
                />
              ) : null}

              {actions.canMarkReady ? (
                <Button
                  label="Tandai Siap Diserahkan"
                  disabled={anyMutating}
                  onPress={() => {
                    setActionError(null);
                    setHandoverModalOpen(true);
                  }}
                  fullWidth
                />
              ) : null}

              {actions.canConfirmReceive ? (
                <Button
                  label="Konfirmasi Penerimaan (QR)"
                  disabled={anyMutating}
                  onPress={() => {
                    setActionError(null);
                    setReceiveModalOpen(true);
                  }}
                  fullWidth
                />
              ) : null}

              {actions.canConfirmReturn ? (
                <Button
                  label={`Inspeksi Pengembalian (${actions.inspectableItems.length})`}
                  disabled={anyMutating}
                  onPress={() => {
                    setActionError(null);
                    setInspectionModalOpen(true);
                  }}
                  fullWidth
                />
              ) : null}

              {actions.canRequestReturn ? (
                <Button
                  label="Ajukan Pengembalian Aset"
                  variant={actions.canConfirmReturn ? "outline" : "primary"}
                  disabled={anyMutating}
                  onPress={() => {
                    setActionError(null);
                    setPartialReturnModalOpen(true);
                  }}
                  fullWidth
                />
              ) : null}

              {actions.canRequestExtension ? (
                <Button
                  label="Ajukan Perpanjangan"
                  variant="outline"
                  disabled={anyMutating}
                  onPress={() => {
                    setActionError(null);
                    setExtensionModalOpen(true);
                  }}
                  fullWidth
                />
              ) : null}

              {actions.canReviewExtension && actions.pendingExtension ? (
                <View style={styles.inlineActions}>
                  <View style={styles.flexButton}>
                    <Button
                      label="Setujui Perpanjangan"
                      variant="outline"
                      size="sm"
                      disabled={anyMutating}
                      onPress={() => {
                        setActionError(null);
                        setConfirmState({
                          kind: "review_extension",
                          extensionId: actions.pendingExtension!.id,
                          approve: true,
                        });
                      }}
                      fullWidth
                    />
                  </View>
                  <View style={styles.flexButton}>
                    <Button
                      label="Tolak Perpanjangan"
                      variant="danger"
                      size="sm"
                      disabled={anyMutating}
                      onPress={() => {
                        setActionError(null);
                        setConfirmState({
                          kind: "review_extension",
                          extensionId: actions.pendingExtension!.id,
                          approve: false,
                        });
                      }}
                      fullWidth
                    />
                  </View>
                </View>
              ) : null}

              {actions.canReject ? (
                <Button
                  label="Tolak Permintaan"
                  variant="danger"
                  disabled={anyMutating}
                  onPress={() => {
                    setActionError(null);
                    setReasonModalMode("reject");
                  }}
                  fullWidth
                />
              ) : null}

              {actions.canCancel ? (
                <Button
                  label="Batalkan Permintaan"
                  variant="danger"
                  disabled={anyMutating}
                  onPress={() => {
                    setActionError(null);
                    setReasonModalMode("cancel");
                  }}
                  fullWidth
                />
              ) : null}
            </View>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={[typography.h2, { color: colors.textPrimary }]}>
            Daftar Aset ({detail.items.length})
          </Text>
          <View style={styles.listStack}>
            {detail.items.map((item) => (
              <BorrowingItemRow key={item.id} item={item} />
            ))}
          </View>
        </View>

        {detail.extensions.length > 0 ? (
          <View style={styles.section}>
            <Text style={[typography.h2, { color: colors.textPrimary }]}>
              Riwayat Perpanjangan ({detail.extensions.length})
            </Text>
            <View style={styles.listStack}>
              {detail.extensions.map((ext) => (
                <View
                  key={ext.id}
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View style={styles.headerTop}>
                    <Text
                      style={[
                        typography.bodySm,
                        tabularNums,
                        { color: colors.textPrimary, fontFamily: fontFamilies.bodySemi },
                      ]}
                    >
                      {formatDate(ext.previous_expected_return_date)} →{" "}
                      {formatDate(ext.requested_expected_return_date)}
                    </Text>
                    <AssetBadge
                      label={
                        ext.status === "approved"
                          ? "Disetujui"
                          : ext.status === "rejected"
                            ? "Ditolak"
                            : "Menunggu"
                      }
                      color={
                        ext.status === "approved"
                          ? colors.success
                          : ext.status === "rejected"
                            ? colors.danger
                            : colors.warning
                      }
                      bg={
                        ext.status === "approved"
                          ? colors.successBg
                          : ext.status === "rejected"
                            ? colors.dangerBg
                            : colors.warningBg
                      }
                    />
                  </View>
                  <Text
                    style={[typography.bodySm, { color: colors.textSecondary }]}
                  >
                    {ext.reason}
                  </Text>
                  {ext.review_notes ? (
                    <Text
                      style={[typography.caption, { color: colors.textMuted }]}
                    >
                      Catatan tinjauan: {ext.review_notes}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={[typography.h2, { color: colors.textPrimary }]}>
            Timeline Peminjaman
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {timeline.map((entry, index) => (
              <TimelineRow
                key={entry.id}
                title={entry.title}
                subtitle={entry.subtitle}
                timestamp={entry.timestamp}
                tone={entry.tone}
                isLast={index === timeline.length - 1}
              />
            ))}
          </View>
        </View>
      </ScrollView>

      <ReasonModal
        visible={reasonModalMode !== null}
        title={
          reasonModalMode === "reject"
            ? "Tolak Permintaan Peminjaman"
            : "Batalkan Permintaan Peminjaman"
        }
        description={
          reasonModalMode === "reject"
            ? "Berikan alasan penolakan yang akan dikirim ke kantor peminjam."
            : "Berikan alasan pembatalan sebelum aset diserahterimakan."
        }
        submitLabel="Lanjutkan"
        loading={false}
        onSubmit={(reason) => {
          const mode = reasonModalMode;
          setReasonModalMode(null);
          if (mode === "reject") {
            setConfirmState({ kind: "reject", reason });
          } else if (mode === "cancel") {
            setConfirmState({ kind: "cancel", reason });
          }
        }}
        onClose={() => setReasonModalMode(null)}
      />

      <HandoverModal
        visible={handoverModalOpen}
        loading={markReadyMutation.isPending}
        onSubmit={(notes) => {
          setActionError(null);
          markReadyMutation.mutate(
            { handover_notes: notes },
            {
              onSuccess: () => setHandoverModalOpen(false),
              onError: (err) => {
                setHandoverModalOpen(false);
                handleMutationError(err);
              },
            },
          );
        }}
        onClose={() => setHandoverModalOpen(false)}
      />

      <BorrowingQrReceiveModal
        visible={receiveModalOpen}
        items={detail.items}
        loading={confirmReceiveMutation.isPending}
        onConfirm={(payload) => {
          setActionError(null);
          confirmReceiveMutation.mutate(payload, {
            onSuccess: () => setReceiveModalOpen(false),
            onError: (err) => {
              setReceiveModalOpen(false);
              handleMutationError(err);
            },
          });
        }}
        onClose={() => setReceiveModalOpen(false)}
      />

      <ExtensionModal
        visible={extensionModalOpen}
        currentExpectedReturnDate={detail.expected_return_date}
        loading={requestExtensionMutation.isPending}
        onSubmit={(payload) => {
          setActionError(null);
          requestExtensionMutation.mutate(payload, {
            onSuccess: () => setExtensionModalOpen(false),
            onError: (err) => {
              setExtensionModalOpen(false);
              handleMutationError(err);
            },
          });
        }}
        onClose={() => setExtensionModalOpen(false)}
      />

      <PartialReturnModal
        visible={partialReturnModalOpen}
        items={actions.returnableItems}
        loading={requestReturnMutation.isPending}
        onSubmit={(payload) => {
          setActionError(null);
          requestReturnMutation.mutate(payload, {
            onSuccess: () => setPartialReturnModalOpen(false),
            onError: (err) => {
              setPartialReturnModalOpen(false);
              handleMutationError(err);
            },
          });
        }}
        onClose={() => setPartialReturnModalOpen(false)}
      />

      <ReturnInspectionModal
        visible={inspectionModalOpen}
        items={actions.inspectableItems}
        loading={confirmReturnMutation.isPending}
        onSubmit={(inspections) => {
          setActionError(null);
          if (hasDamagedOrLostInspection(inspections)) {
            setConfirmState({
              kind: "confirm_return_damaged_lost",
              items: inspections,
            });
            return;
          }
          confirmReturnMutation.mutate(
            { items: inspections },
            {
              onSuccess: () => setInspectionModalOpen(false),
              onError: (err) => {
                setInspectionModalOpen(false);
                handleMutationError(err);
              },
            },
          );
        }}
        onClose={() => setInspectionModalOpen(false)}
      />

      <ConfirmDialog
        visible={confirmState !== null}
        title={confirmDialogProps.title}
        message={confirmDialogProps.message}
        confirmLabel={confirmDialogProps.confirmLabel}
        destructive={confirmDialogProps.destructive}
        loading={anyMutating}
        onConfirm={executeConfirm}
        onCancel={() => setConfirmState(null)}
      />
    </View>
  );
}

function getConfirmDialogCopy(
  state: ConfirmState | null,
  detail: BorrowingDetailResponse,
): {
  title: string;
  message: string;
  confirmLabel: string;
  destructive: boolean;
} {
  if (!state) {
    return {
      title: "",
      message: "",
      confirmLabel: "Ya, Lanjutkan",
      destructive: false,
    };
  }
  switch (state.kind) {
    case "approve":
      return {
        title: "Setujui Permintaan Peminjaman?",
        message: `Permintaan ${detail.request_code} (${detail.item_count} aset) akan disetujui. Aset akan dikunci dan permintaan lain yang memperebutkan aset yang sama akan otomatis ditolak.`,
        confirmLabel: "Ya, Setujui",
        destructive: false,
      };
    case "reject":
      return {
        title: "Tolak Permintaan?",
        message: `Permintaan ${detail.request_code} akan ditolak dengan alasan: "${state.reason}".`,
        confirmLabel: "Ya, Tolak",
        destructive: true,
      };
    case "cancel":
      return {
        title: "Batalkan Permintaan?",
        message: `Permintaan ${detail.request_code} akan dibatalkan dan alokasi aset dilepaskan. Alasan: "${state.reason}".`,
        confirmLabel: "Ya, Batalkan",
        destructive: true,
      };
    case "review_extension":
      return state.approve
        ? {
            title: "Setujui Perpanjangan?",
            message:
              "Tanggal rencana kembali peminjaman akan diperbarui sesuai permintaan perpanjangan.",
            confirmLabel: "Ya, Setujui",
            destructive: false,
          }
        : {
            title: "Tolak Perpanjangan?",
            message:
              "Tanggal rencana kembali akan tetap menggunakan jadwal sebelumnya.",
            confirmLabel: "Ya, Tolak",
            destructive: true,
          };
    case "confirm_return_damaged_lost": {
      const damagedCount = state.items.filter(
        (i) => i.condition === "damaged",
      ).length;
      const lostCount = state.items.filter((i) => i.condition === "lost").length;
      const parts: string[] = [];
      if (damagedCount > 0) parts.push(`${damagedCount} aset rusak (Damaged)`);
      if (lostCount > 0) parts.push(`${lostCount} aset hilang (Lost)`);
      return {
        title: "Konfirmasi Aset Rusak / Hilang?",
        message: `Anda mencatat ${parts.join(" dan ")}. Status fisik aset akan diperbarui dan aset berstatus Lost akan menghentikan penyusutan per hari ini.`,
        confirmLabel: "Ya, Konfirmasi Inspeksi",
        destructive: true,
      };
    }
  }
}

function MetaRow({
  label,
  value,
  tabular = false,
}: {
  label: string;
  value: string;
  tabular?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.metaRow}>
      <Text style={[typography.caption, { color: colors.textMuted }]}>
        {label}
      </Text>
      <Text
        style={[
          typography.bodySm,
          tabular && tabularNums,
          { color: colors.textPrimary },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function BorrowingItemRow({ item }: { item: BorrowingItemResponse }) {
  const { colors } = useTheme();
  const itemBadge = borrowingItemStatusToken(item.status);
  const condBadge = conditionBadge(item.asset_condition);
  const statusBadge = operationalStatusBadge(item.asset_operational_status);

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.headerTop}>
        <View style={styles.itemTitleWrap}>
          <Text style={[styles.itemName, { color: colors.textPrimary }]}>
            {item.asset_name}
          </Text>
          <Text style={[typography.mono, { color: colors.textMuted }]}>
            {item.asset_code}
          </Text>
        </View>
        <AssetBadge
          label={itemBadge.label}
          color={itemBadge.color}
          bg={itemBadge.bg}
          border={itemBadge.border}
        />
      </View>

      <View style={styles.badgeRow}>
        <AssetBadge
          label={condBadge.label}
          color={condBadge.color}
          bg={condBadge.bg}
          border={condBadge.border}
          dot
        />
        <AssetBadge
          label={statusBadge.label}
          color={statusBadge.color}
          bg={statusBadge.bg}
          border={statusBadge.border}
        />
      </View>

      {item.return_condition ? (
        <Text style={[typography.caption, { color: colors.textSecondary }]}>
          Hasil inspeksi: {returnConditionMeta(item.return_condition).label}
          {item.return_notes ? ` — ${item.return_notes}` : ""}
        </Text>
      ) : null}

      {item.rejection_reason ? (
        <Text style={[typography.caption, { color: colors.danger }]}>
          Catatan: {item.rejection_reason}
        </Text>
      ) : null}
    </View>
  );
}

function TimelineRow({
  title,
  subtitle,
  timestamp,
  tone,
  isLast,
}: {
  title: string;
  subtitle: string;
  timestamp: string;
  tone: TimelineTone;
  isLast: boolean;
}) {
  const { colors } = useTheme();
  const dotColor =
    tone === "success"
      ? colors.success
      : tone === "warning"
        ? colors.warning
        : tone === "danger"
          ? colors.danger
          : tone === "info"
            ? colors.info
            : colors.neutral;

  return (
    <View style={styles.timelineRow}>
      <View style={styles.timelineRail}>
        <View style={[styles.timelineDot, { backgroundColor: dotColor }]} />
        {!isLast ? (
          <View
            style={[styles.timelineLine, { backgroundColor: colors.border }]}
          />
        ) : null}
      </View>
      <View style={[styles.timelineBody, !isLast && styles.timelineBodySpaced]}>
        <Text style={[styles.itemName, { color: colors.textPrimary }]}>
          {title}
        </Text>
        <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
          {subtitle}
        </Text>
        <Text
          style={[typography.caption, tabularNums, { color: colors.textMuted }]}
        >
          {timestamp}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  fallback: {
    flex: 1,
    padding: spacing.lg,
  },
  content: {
    gap: spacing.lg,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  card: {
    gap: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  metaGrid: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  metaRow: {
    gap: 2,
  },
  actionStack: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  inlineActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  flexButton: {
    flex: 1,
  },
  section: {
    gap: spacing.sm,
  },
  listStack: {
    gap: spacing.sm,
  },
  itemTitleWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  itemName: {
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: fontFamilies.bodyBold,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs + 2,
  },
  timelineRow: {
    flexDirection: "row",
    gap: spacing.md,
  },
  timelineRail: {
    width: 14,
    alignItems: "center",
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: radii.full,
    marginTop: 5,
  },
  timelineLine: {
    width: 2,
    flex: 1,
    marginTop: 4,
  },
  timelineBody: {
    flex: 1,
    gap: 2,
  },
  timelineBodySpaced: {
    paddingBottom: spacing.md,
  },
});
