import { router } from "expo-router";
import { useMemo, useState, type ReactNode } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { AssetBadge } from "@/components/assets/asset-badge";
import { FormMessage } from "@/components/auth/form-message";
import { BorrowingExtensionModal } from "@/components/borrowings/borrowing-extension-modal";
import { BorrowingReasonModal } from "@/components/borrowings/borrowing-reason-modal";
import {
  BorrowingPermissionState,
  BorrowingStateScreen,
} from "@/components/borrowings/borrowing-state-screen";
import { ReturnInspectionModal } from "@/components/borrowings/return-inspection-modal";
import {
  Button,
  ConfirmDialog,
  ErrorState,
  LoadingState,
} from "@/components/ui";
import {
  useBorrowingDetail,
  useBorrowingWorkflow,
} from "@/hooks/use-borrowings";
import { useTheme } from "@/hooks/use-theme";
import type { BorrowingDetailResponse, BorrowingItemResponse } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import type { ConfirmCopy } from "@/lib/asset-detail";
import {
  approveConfirmCopy,
  availableBorrowingActions,
  borrowingErrorText,
  borrowingItemStatusBadge,
  borrowingPeriodLabel,
  borrowingReceiveTarget,
  borrowingRouteLabel,
  borrowingStatusBadgeFor,
  borrowingTimeline,
  canUseBorrowings,
  confirmReceiveCopy,
  decideExtensionConfirmCopy,
  hasAnyBorrowingAction,
  inspectableItems,
  markReadyConfirmCopy,
  pendingExtension,
  primaryBorrowingAction,
  returnableItems,
  type InspectionPayload,
} from "@/lib/borrowing-format";
import { getErrorMessage } from "@/lib/error-message";
import type { Session } from "@/lib/session";
import { formatDate } from "@/lib/subscription-format";
import type { BorrowingExtensionValues } from "@/lib/validation/borrowing";
import { useSession } from "@/store/auth";
import {
  fontFamilies,
  minTouchTarget,
  radii,
  spacing,
  tabularNums,
  typography,
} from "@/theme/tokens";

/**
 * Prefer mapped borrowing copy over the raw server message.
 */
function actionErrorText(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    const mapped = borrowingErrorText(error);
    if (mapped) return mapped;
  }

  return getErrorMessage(error, fallback);
}

/**
 * Simple confirm-only actions; the others collect input in their own modal.
 */
type ConfirmAction =
  | "approve"
  | "markReady"
  | "receive"
  | "approveExtension"
  | "rejectExtension";
type ReasonAction = "reject" | "cancel";

const REASON_COPY: Record<
  ReasonAction,
  { title: string; description: string; submitLabel: string }
> = {
  reject: {
    title: "Tolak Permintaan?",
    description:
      "Permintaan akan ditolak dan kantor peminjam menerima alasan Anda. Tindakan ini tidak dapat dibatalkan.",
    submitLabel: "Ya, Tolak",
  },
  cancel: {
    title: "Batalkan Peminjaman?",
    description:
      "Permintaan dibatalkan sebelum serah terima dan kunci aset dilepas. Tindakan ini tidak dapat dibatalkan.",
    submitLabel: "Ya, Batalkan",
  },
};

/**
 * Borrowing Detail & workflow actions (module 08, task 3.3).
 *
 * Header, line items with per-item status, extension history, and timeline,
 * plus the actions this actor may take at the current status: Approve/Reject,
 * Mark Ready, Confirm Receive (optionally via QR scan), Request Extension,
 * extension decision, Partial Return selector, and the Return Condition
 * Inspection modal. Critical steps go through `ConfirmDialog` (or a reason
 * modal for Reject/Cancel); the API remains the final authority.
 */
export function BorrowingDetailScreen({
  borrowingId,
}: {
  borrowingId?: string;
}) {
  const session = useSession();
  if (!session) return null;

  if (!canUseBorrowings(session.role) || !session.companyId) {
    return (
      <BorrowingPermissionState
        title="Detail Peminjaman Tidak Tersedia"
        message="Akun Anda tidak memiliki akses ke peminjaman antarkantor perusahaan ini."
      />
    );
  }

  if (!borrowingId) {
    return (
      <BorrowingPermissionState
        title="Peminjaman Tidak Ditemukan"
        message="Rute detail tidak menyertakan ID peminjaman."
      />
    );
  }

  return <BorrowingDetailLoader session={session} borrowingId={borrowingId} />;
}

function BorrowingDetailLoader({
  session,
  borrowingId,
}: {
  session: Session;
  borrowingId: string;
}) {
  const detailQuery = useBorrowingDetail(session.companyId, borrowingId);

  if (detailQuery.isPending) {
    return (
      <BorrowingStateScreen>
        <LoadingState rows={6} label="Memuat detail peminjaman" />
      </BorrowingStateScreen>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <BorrowingStateScreen>
        <ErrorState
          title="Gagal Memuat Peminjaman"
          message={actionErrorText(
            detailQuery.error,
            "Detail peminjaman gagal dimuat.",
          )}
          onRetry={() => void detailQuery.refetch()}
          retrying={detailQuery.isRefetching}
        />
        <Button
          label="Kembali ke Daftar Peminjaman"
          variant="outline"
          onPress={() => router.replace("/(app)/(tabs)/borrowings")}
        />
      </BorrowingStateScreen>
    );
  }

  return (
    <BorrowingDetailContent
      session={session}
      detail={detailQuery.data}
      refreshing={detailQuery.isRefetching}
      onRefresh={() => void detailQuery.refetch()}
    />
  );
}

function BorrowingDetailContent({
  session,
  detail,
  refreshing,
  onRefresh,
}: {
  session: Session;
  detail: BorrowingDetailResponse;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { colors } = useTheme();
  const workflow = useBorrowingWorkflow(session.companyId, detail.id);

  const actions = useMemo(
    () =>
      availableBorrowingActions(
        { role: session.role, officeId: session.officeId },
        detail,
      ),
    [session.role, session.officeId, detail],
  );

  const primary = primaryBorrowingAction(actions);
  const variantFor = (key: NonNullable<typeof primary>) =>
    primary === key ? ("primary" as const) : ("outline" as const);

  const extension = pendingExtension(detail);
  const returnable = useMemo(
    () => returnableItems(detail.items),
    [detail.items],
  );

  const inspectable = useMemo(
    () => inspectableItems(detail.items),
    [detail.items],
  );

  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null,
  );

  const [reasonAction, setReasonAction] = useState<ReasonAction | null>(null);
  const [extensionOpen, setExtensionOpen] = useState(false);
  const [inspectionOpen, setInspectionOpen] = useState(false);
  const [returnSelection, setReturnSelection] = useState<string[] | null>(null);
  const [returnConfirmOpen, setReturnConfirmOpen] = useState(false);

  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  /** Runs one workflow call with shared busy/error/success handling. */
  const run = async (
    task: () => Promise<unknown>,
    successMessage: string,
    fallbackError: string,
    target: "screen" | "modal" = "screen",
  ): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setActionError(null);
    setModalError(null);
    setSuccess(null);

    try {
      await task();
      setSuccess(successMessage);
      return true;
    } catch (error) {
      const message = actionErrorText(error, fallbackError);
      if (target === "modal") setModalError(message);
      else setActionError(message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const confirmCopy: ConfirmCopy | null = (() => {
    switch (confirmAction) {
      case "approve":
        return approveConfirmCopy(detail);
      case "markReady":
        return markReadyConfirmCopy(detail);
      case "receive":
        return confirmReceiveCopy(detail, null);
      case "approveExtension":
      case "rejectExtension":
        return extension
          ? decideExtensionConfirmCopy(
              confirmAction === "approveExtension",
              extension.requested_expected_return_date,
            )
          : null;
      default:
        return null;
    }
  })();

  const runConfirmAction = async () => {
    const action = confirmAction;
    if (!action) return;
    await (() => {
      switch (action) {
        case "approve":
          return run(
            () => workflow.approve.mutateAsync(),
            "Permintaan disetujui. Aset terkunci untuk kantor peminjam.",
            "Persetujuan gagal diproses.",
          );
        case "markReady":
          return run(
            () => workflow.markReady.mutateAsync(),
            "Aset ditandai siap diserahkan.",
            "Status siap diserahkan gagal disimpan.",
          );
        case "receive":
          return run(
            () => workflow.confirmReceive.mutateAsync({}),
            "Penerimaan dikonfirmasi. Lokasi aset berpindah ke kantor peminjam.",
            "Konfirmasi penerimaan gagal diproses.",
          );
        case "approveExtension":
        case "rejectExtension":
          return run(
            () =>
              workflow.decideExtension.mutateAsync({
                extension_id: extension?.id ?? null,
                approve: action === "approveExtension",
              }),
            action === "approveExtension"
              ? "Perpanjangan disetujui. Tanggal kembali diperbarui."
              : "Perpanjangan ditolak.",
            "Keputusan perpanjangan gagal disimpan.",
          );
      }
    })();

    // Success and failure are both reported on the screen, so always close.
    setConfirmAction(null);
  };

  const submitReason = async (reason: string) => {
    const action = reasonAction;
    if (!action) return;

    const ok = await run(
      () =>
        action === "reject"
          ? workflow.reject.mutateAsync(reason)
          : workflow.cancel.mutateAsync(reason),
      action === "reject" ? "Permintaan ditolak." : "Peminjaman dibatalkan.",
      action === "reject"
        ? "Penolakan gagal diproses."
        : "Pembatalan gagal diproses.",
      "modal",
    );

    if (ok) setReasonAction(null);
  };

  const submitExtension = async (values: BorrowingExtensionValues) => {
    const ok = await run(
      () =>
        workflow.requestExtension.mutateAsync({
          new_expected_return_date: values.new_expected_return_date,
          reason: values.reason.trim(),
        }),
      "Permintaan perpanjangan dikirim ke kantor asal.",
      "Permintaan perpanjangan gagal dikirim.",
      "modal",
    );

    if (ok) setExtensionOpen(false);
  };

  const submitReturn = async () => {
    const itemIds = returnSelection ?? [];
    const ok = await run(
      () => workflow.requestReturn.mutateAsync({ item_ids: itemIds }),
      itemIds.length === returnable.length
        ? "Pengembalian semua aset diajukan."
        : `Pengembalian sebagian (${itemIds.length} aset) diajukan.`,
      "Pengajuan pengembalian gagal dikirim.",
    );

    setReturnConfirmOpen(false);
    if (ok) setReturnSelection(null);
  };

  const submitInspection = async (body: InspectionPayload) => {
    const ok = await run(
      () => workflow.confirmReturn.mutateAsync(body),
      "Pemeriksaan pengembalian disimpan.",
      "Pemeriksaan pengembalian gagal disimpan.",
      "modal",
    );

    if (ok) setInspectionOpen(false);
  };

  const toggleReturnItem = (itemId: string) => {
    setReturnSelection((current) => {
      if (!current) return current;
      return current.includes(itemId)
        ? current.filter((id) => id !== itemId)
        : [...current, itemId];
    });
  };

  const status = borrowingStatusBadgeFor(detail.status);
  const timeline = borrowingTimeline(detail);
  const selecting = returnSelection !== null;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <View style={styles.heading}>
          <View style={styles.headingRow}>
            <Text style={[typography.mono, { color: colors.textMuted }]}>
              {detail.request_code}
            </Text>
            <AssetBadge
              label={status.label}
              color={status.color}
              bg={status.bg}
              border={status.border}
            />
          </View>
          <Text style={[typography.h1, { color: colors.textPrimary }]}>
            {borrowingRouteLabel(detail)}
          </Text>
          <Text
            style={[
              typography.bodySm,
              tabularNums,
              { color: colors.textSecondary },
            ]}
          >
            {borrowingPeriodLabel(detail)}
          </Text>
        </View>

        <Card>
          <InfoRow
            label="Kantor asal (pemilik)"
            value={detail.source_office_name}
          />
          <InfoRow label="Kantor peminjam" value={detail.target_office_name} />
          <InfoRow
            label="Diajukan oleh"
            value={detail.requested_by_name?.trim() || "—"}
          />
          <InfoRow
            label="Estimasi kembali"
            value={formatDate(detail.expected_return_date)}
            tabular
          />
          {detail.expires_at && detail.status === "pending_approval" ? (
            <InfoRow
              label="Kedaluwarsa jika belum disetujui"
              value={formatDate(detail.expires_at)}
              tabular
            />
          ) : null}
          <InfoBlock label="Alasan" value={detail.reason} />
          {detail.rejection_reason ? (
            <InfoBlock
              label="Alasan penolakan/pembatalan"
              value={detail.rejection_reason}
            />
          ) : null}
          {detail.handover_notes ? (
            <InfoBlock
              label="Catatan serah terima"
              value={detail.handover_notes}
            />
          ) : null}
        </Card>

        {success ? <FormMessage tone="success" message={success} /> : null}
        {actionError ? <FormMessage message={actionError} /> : null}

        {hasAnyBorrowingAction(actions) ? (
          <Card>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Tindakan
            </Text>
            <View style={styles.actions}>
              {actions.approve ? (
                <Button
                  label="Setujui"
                  variant={variantFor("approve")}
                  onPress={() => setConfirmAction("approve")}
                  disabled={busy}
                />
              ) : null}
              {actions.reject ? (
                <Button
                  label="Tolak"
                  variant="danger"
                  onPress={() => setReasonAction("reject")}
                  disabled={busy}
                />
              ) : null}
              {actions.markReady ? (
                <Button
                  label="Tandai Siap Diserahkan"
                  variant={variantFor("markReady")}
                  onPress={() => setConfirmAction("markReady")}
                  disabled={busy}
                />
              ) : null}
              {actions.confirmReceive ? (
                <>
                  <Button
                    label="Scan QR & Terima"
                    variant={variantFor("confirmReceive")}
                    onPress={() =>
                      router.push(borrowingReceiveTarget(detail.id))
                    }
                    disabled={busy}
                    accessibilityHint="Membuka pemindai untuk mencocokkan setiap aset sebelum konfirmasi"
                  />
                  <Button
                    label="Terima Tanpa Scan"
                    variant="outline"
                    onPress={() => setConfirmAction("receive")}
                    disabled={busy}
                  />
                </>
              ) : null}
              {actions.confirmReturn ? (
                <Button
                  label={`Periksa Pengembalian (${inspectable.length})`}
                  variant={variantFor("confirmReturn")}
                  onPress={() => {
                    setModalError(null);
                    setInspectionOpen(true);
                  }}
                  disabled={busy}
                />
              ) : null}
              {actions.decideExtension && extension ? (
                <>
                  <Button
                    label="Setujui Perpanjangan"
                    variant={variantFor("decideExtension")}
                    onPress={() => setConfirmAction("approveExtension")}
                    disabled={busy}
                  />
                  <Button
                    label="Tolak Perpanjangan"
                    variant="danger"
                    onPress={() => setConfirmAction("rejectExtension")}
                    disabled={busy}
                  />
                </>
              ) : null}
              {actions.requestReturn && !selecting ? (
                <Button
                  label="Ajukan Pengembalian"
                  variant={variantFor("requestReturn")}
                  onPress={() =>
                    setReturnSelection(returnable.map((item) => item.id))
                  }
                  disabled={busy}
                />
              ) : null}
              {actions.requestExtension ? (
                <Button
                  label="Ajukan Perpanjangan"
                  variant={variantFor("requestExtension")}
                  onPress={() => {
                    setModalError(null);
                    setExtensionOpen(true);
                  }}
                  disabled={busy}
                />
              ) : null}
              {actions.cancel ? (
                <Button
                  label="Batalkan"
                  variant="danger"
                  onPress={() => setReasonAction("cancel")}
                  disabled={busy}
                />
              ) : null}
            </View>
            {extension && !actions.decideExtension ? (
              <FormMessage
                tone="info"
                message={`Perpanjangan sampai ${formatDate(extension.requested_expected_return_date)} menunggu persetujuan kantor asal.`}
              />
            ) : null}
          </Card>
        ) : null}

        <Card>
          <View style={styles.sectionHeader}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Aset Dipinjam
            </Text>
            <Text
              style={[
                typography.caption,
                tabularNums,
                { color: colors.textMuted },
              ]}
            >
              {detail.item_count} aset
            </Text>
          </View>
          {selecting ? (
            <FormMessage
              tone="info"
              message="Pilih aset yang dikembalikan sekarang. Aset yang tidak dipilih tetap dipinjam (pengembalian sebagian)."
            />
          ) : null}
          <View style={styles.items}>
            {detail.items.map((item) => (
              <ItemRow
                key={item.id}
                item={item}
                selectable={selecting && item.status === "borrowed"}
                selected={returnSelection?.includes(item.id) ?? false}
                onToggle={() => toggleReturnItem(item.id)}
              />
            ))}
          </View>
          {selecting ? (
            <View style={styles.actions}>
              <Button
                label={`Kirim Pengembalian (${returnSelection.length})`}
                onPress={() => setReturnConfirmOpen(true)}
                disabled={busy || returnSelection.length === 0}
              />
              <Button
                label="Batal"
                variant="outline"
                onPress={() => setReturnSelection(null)}
                disabled={busy}
              />
            </View>
          ) : null}
        </Card>

        {detail.extensions.length > 0 ? (
          <Card>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Riwayat Perpanjangan
            </Text>
            {detail.extensions.map((entry) => (
              <View
                key={entry.id}
                style={[styles.extension, { borderColor: colors.border }]}
              >
                <Text
                  style={[
                    typography.bodySm,
                    tabularNums,
                    { color: colors.textPrimary },
                  ]}
                >
                  {formatDate(entry.previous_expected_return_date)} →{" "}
                  {formatDate(entry.requested_expected_return_date)}
                </Text>
                <Text
                  style={[typography.caption, { color: colors.textSecondary }]}
                >
                  {EXTENSION_STATUS_LABEL[entry.status] ?? entry.status} ·{" "}
                  {entry.reason}
                </Text>
                {entry.review_notes ? (
                  <Text
                    style={[typography.caption, { color: colors.textMuted }]}
                  >
                    {entry.review_notes}
                  </Text>
                ) : null}
              </View>
            ))}
          </Card>
        ) : null}

        {timeline.length > 0 ? (
          <Card>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Linimasa
            </Text>
            {timeline.map((entry) => (
              <View key={entry.label} style={styles.timelineRow}>
                <View
                  style={[
                    styles.timelineDot,
                    { backgroundColor: colors.primary },
                  ]}
                />
                <View style={styles.timelineBody}>
                  <Text
                    style={[
                      typography.bodySm,
                      styles.strong,
                      { color: colors.textPrimary },
                    ]}
                  >
                    {entry.label}
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      tabularNums,
                      { color: colors.textMuted },
                    ]}
                  >
                    {entry.actor
                      ? `${entry.timestamp} · ${entry.actor}`
                      : entry.timestamp}
                  </Text>
                </View>
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>

      {confirmCopy ? (
        <ConfirmDialog
          visible={confirmAction !== null}
          title={confirmCopy.title}
          message={confirmCopy.message}
          confirmLabel={confirmCopy.confirmLabel}
          destructive={confirmCopy.destructive}
          loading={busy}
          onConfirm={() => void runConfirmAction()}
          onCancel={() => setConfirmAction(null)}
        />
      ) : null}

      <ConfirmDialog
        visible={returnConfirmOpen}
        title="Ajukan Pengembalian?"
        message={
          (returnSelection?.length ?? 0) === returnable.length
            ? `Semua ${returnable.length} aset akan dikembalikan ke ${detail.source_office_name} untuk diperiksa.`
            : `${returnSelection?.length ?? 0} dari ${returnable.length} aset akan dikembalikan ke ${detail.source_office_name}. Sisanya tetap dipinjam.`
        }
        confirmLabel="Ya, Ajukan"
        destructive={false}
        loading={busy}
        onConfirm={() => void submitReturn()}
        onCancel={() => setReturnConfirmOpen(false)}
      />

      {reasonAction ? (
        <BorrowingReasonModal
          visible
          title={REASON_COPY[reasonAction].title}
          description={REASON_COPY[reasonAction].description}
          submitLabel={REASON_COPY[reasonAction].submitLabel}
          loading={busy}
          error={modalError}
          onSubmit={(reason) => void submitReason(reason)}
          onCancel={() => setReasonAction(null)}
        />
      ) : null}

      <BorrowingExtensionModal
        visible={extensionOpen}
        currentExpectedReturnDate={detail.expected_return_date}
        loading={busy}
        error={modalError}
        onSubmit={(values) => void submitExtension(values)}
        onCancel={() => setExtensionOpen(false)}
      />

      <ReturnInspectionModal
        visible={inspectionOpen}
        items={inspectable}
        loading={busy}
        error={modalError}
        onSubmit={(body) => void submitInspection(body)}
        onCancel={() => setInspectionOpen(false)}
      />
    </View>
  );
}

const EXTENSION_STATUS_LABEL: Record<string, string> = {
  pending: "Menunggu persetujuan",
  approved: "Disetujui",
  rejected: "Ditolak",
};

function Card({ children }: { children: ReactNode }) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      {children}
    </View>
  );
}

function InfoRow({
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
    <View style={styles.infoRow}>
      <Text
        style={[
          typography.caption,
          styles.infoLabel,
          { color: colors.textMuted },
        ]}
      >
        {label}
      </Text>
      <Text
        style={[
          typography.bodySm,
          styles.infoValue,
          tabular ? tabularNums : null,
          { color: colors.textPrimary },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function InfoBlock({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();

  return (
    <View style={styles.infoBlock}>
      <Text style={[typography.caption, { color: colors.textMuted }]}>
        {label}
      </Text>
      <Text style={[typography.bodySm, { color: colors.textPrimary }]}>
        {value}
      </Text>
    </View>
  );
}

function ItemRow({
  item,
  selectable,
  selected,
  onToggle,
}: {
  item: BorrowingItemResponse;
  selectable: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  const { colors } = useTheme();
  const badge = borrowingItemStatusBadge(item.status);
  const note =
    item.return_notes?.trim() || item.rejection_reason?.trim() || null;

  const body = (
    <>
      {selectable ? (
        <View
          style={[
            styles.checkbox,
            {
              backgroundColor: selected ? colors.primary : "transparent",
              borderColor: selected ? colors.primary : colors.borderStrong,
            },
          ]}
        >
          {selected ? (
            <Text style={[styles.checkmark, { color: colors.onPrimary }]}>
              ✓
            </Text>
          ) : null}
        </View>
      ) : null}
      <View style={styles.itemBody}>
        <Text
          numberOfLines={2}
          style={[
            typography.bodySm,
            styles.strong,
            { color: colors.textPrimary },
          ]}
        >
          {item.asset_name}
        </Text>
        <Text
          numberOfLines={1}
          style={[typography.mono, { color: colors.textMuted }]}
        >
          {item.asset_code}
        </Text>
        {note ? (
          <Text style={[typography.caption, { color: colors.textSecondary }]}>
            {note}
          </Text>
        ) : null}
      </View>
      <AssetBadge
        label={badge.label}
        color={badge.color}
        bg={badge.bg}
        border={badge.border}
      />
    </>
  );

  if (!selectable) {
    return (
      <View style={[styles.item, { borderColor: colors.border }]}>{body}</View>
    );
  }

  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`Kembalikan ${item.asset_name}, kode ${item.asset_code}`}
      style={({ pressed }) => [
        styles.item,
        styles.selectable,
        {
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: selected ? colors.primarySoft : "transparent",
          opacity: pressed ? 0.86 : 1,
        },
      ]}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  heading: {
    gap: spacing.xs,
  },
  headingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  infoLabel: {
    flex: 1,
  },
  infoValue: {
    flex: 1,
    textAlign: "right",
    fontFamily: fontFamilies.bodySemi,
  },
  infoBlock: {
    gap: 2,
  },
  items: {
    gap: spacing.sm,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  selectable: {
    minHeight: minTouchTarget,
  },
  itemBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  strong: {
    fontFamily: fontFamilies.bodySemi,
  },
  checkbox: {
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.xs,
    borderWidth: 2,
  },
  checkmark: {
    fontSize: 13,
    lineHeight: 16,
    fontFamily: fontFamilies.bodyBold,
  },
  extension: {
    gap: 2,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  timelineRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  timelineDot: {
    width: 8,
    height: 8,
    marginTop: 6,
    borderRadius: radii.full,
  },
  timelineBody: {
    flex: 1,
    gap: 2,
  },
});
