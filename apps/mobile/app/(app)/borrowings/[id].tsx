import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";

import {
  ExtensionModal,
  HandoverModal,
  PartialReturnModal,
  ReasonModal,
  ReturnInspectionModal,
} from "@/components/borrowings/borrowing-action-modals";
import {
  BorrowingActionsCard,
  BorrowingExtensionHistory,
  BorrowingHeaderCard,
  BorrowingItemsSection,
  BorrowingTimelineSection,
} from "@/components/borrowings/borrowing-detail-sections";
import { BorrowingQrReceiveModal } from "@/components/borrowings/borrowing-qr-receive-modal";
import {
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
  BorrowingReturnInspectionItem,
} from "@/lib/api";
import {
  borrowingAvailableActions,
  borrowingTimeline,
  hasDamagedOrLostInspection,
} from "@/lib/borrowing-detail";
import { getErrorMessage } from "@/lib/error-message";
import type { Session } from "@/lib/session";
import { useSession } from "@/store/auth";
import { spacing } from "@/theme/tokens";

type ConfirmState =
  | { kind: "approve" }
  | { kind: "reject"; reason: string }
  | { kind: "cancel"; reason: string }
  | { kind: "review_extension"; extensionId: string; approve: boolean }
  | { kind: "confirm_return_damaged_lost"; items: BorrowingReturnInspectionItem[] };

/** Borrowing Detail. Actions are gated by role, office side, and status; critical ones use ConfirmDialog. */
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

  const executeConfirm = () => {
    if (!confirmState) return;

    switch (confirmState.kind) {
      case "approve":
        approveMutation.mutate(undefined, {
          onSuccess: () => setConfirmState(null),
          onError: () => {
            setConfirmState(null);
          },
        });
        break;
      case "reject":
        rejectMutation.mutate(
          { reason: confirmState.reason },
          {
            onSuccess: () => setConfirmState(null),
            onError: () => {
              setConfirmState(null);
            },
          },
        );
        break;
      case "cancel":
        cancelMutation.mutate(
          { reason: confirmState.reason },
          {
            onSuccess: () => setConfirmState(null),
            onError: () => {
              setConfirmState(null);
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
            onError: () => {
              setConfirmState(null);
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
            onError: () => {
              setConfirmState(null);
            },
          },
        );
        break;
    }
  };

  const confirmDialogProps = getConfirmDialogCopy(confirmState, detail);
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
              void detailQuery.refetch();
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <BorrowingHeaderCard detail={detail} />

        {hasAnyAction ? (
          <BorrowingActionsCard
            actions={actions}
            disabled={anyMutating}
            onApprove={() => setConfirmState({ kind: "approve" })}
            onMarkReady={() => setHandoverModalOpen(true)}
            onConfirmReceive={() => setReceiveModalOpen(true)}
            onInspectReturn={() => setInspectionModalOpen(true)}
            onRequestReturn={() => setPartialReturnModalOpen(true)}
            onRequestExtension={() => setExtensionModalOpen(true)}
            onReviewExtension={(approve) =>
              setConfirmState({
                kind: "review_extension",
                extensionId: actions.pendingExtension!.id,
                approve,
              })
            }
            onReject={() => setReasonModalMode("reject")}
            onCancel={() => setReasonModalMode("cancel")}
          />
        ) : null}

        <BorrowingItemsSection items={detail.items} />
        <BorrowingExtensionHistory extensions={detail.extensions} />
        <BorrowingTimelineSection timeline={timeline} />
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
          markReadyMutation.mutate(
            { handover_notes: notes },
            {
              onSuccess: () => setHandoverModalOpen(false),
              onError: () => {
                setHandoverModalOpen(false);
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
          confirmReceiveMutation.mutate(payload, {
            onSuccess: () => setReceiveModalOpen(false),
            onError: () => {
              setReceiveModalOpen(false);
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
          requestExtensionMutation.mutate(payload, {
            onSuccess: () => setExtensionModalOpen(false),
            onError: () => {
              setExtensionModalOpen(false);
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
          requestReturnMutation.mutate(payload, {
            onSuccess: () => setPartialReturnModalOpen(false),
            onError: () => {
              setPartialReturnModalOpen(false);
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
              onError: () => {
                setInspectionModalOpen(false);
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
        message: `Permintaan ${detail.request_code} (${detail.item_count} aset) akan disetujui. Aset dikunci, dan permintaan lain untuk aset yang sama otomatis ditolak.`,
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
        message: `Anda mencatat ${parts.join(" dan ")}. Kondisi aset diperbarui, dan penyusutan aset Lost berhenti per hari ini.`,
        confirmLabel: "Ya, Konfirmasi Inspeksi",
        destructive: true,
      };
    }
  }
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
});
