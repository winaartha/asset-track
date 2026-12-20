import { router } from "expo-router";
import { useMemo, useState, type ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { AssetActivityHistory } from "@/components/assets/asset-activity-history";
import { AssetConditionStatusCard } from "@/components/assets/asset-condition-status-card";
import { AssetDetailInfo } from "@/components/assets/asset-detail-info";
import { AssetPhotoGallery } from "@/components/assets/asset-photo-gallery";
import { AssetQrCard } from "@/components/assets/asset-qr-card";
import { DepreciationCard } from "@/components/assets/depreciation-card";
import { FormMessage } from "@/components/auth/form-message";
import {
  Button,
  ConfirmDialog,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
} from "@/components/ui";
import {
  useArchiveAsset,
  useAssetActivityLogs,
  useAssetDetail,
  useUpdateAsset,
} from "@/hooks/use-assets";
import { useTheme } from "@/hooks/use-theme";
import type { AssetDetailResponse, AssetUpdateRequest } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import {
  archiveConfirmCopy,
  archiveEligibility,
  assetDetailErrorText,
  needsTerminalStatusConfirmation,
  statusChangeConfirmCopy,
} from "@/lib/asset-detail";
import { canAccessAssetForm, type AssetStatusValue } from "@/lib/asset-form";
import { getErrorMessage } from "@/lib/error-message";
import type { Session } from "@/lib/session";
import { formatDate } from "@/lib/subscription-format";
import { useSession } from "@/store/auth";
import {
  fontFamilies,
  minTouchTarget,
  radii,
  spacing,
  typography,
} from "@/theme/tokens";

type DetailTab = "info" | "activity";

const TABS: readonly { key: DetailTab; label: string }[] = [
  { key: "info", label: "Informasi" },
  { key: "activity", label: "Riwayat Aktivitas" },
];

type StatusUpdateRequest = {
  body: AssetUpdateRequest;
  currentStatus: AssetStatusValue;
  nextStatus: AssetStatusValue;
};

/** Prefer mapped detail copy over the raw server message. */
function detailErrorText(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    const mapped = assetDetailErrorText(error);
    if (mapped) return mapped;
  }
  return getErrorMessage(error, fallback);
}

/**
 * Asset Detail screen (module 06, task 3.3), opened from the Asset List,
 * `assettrack://assets/<uuid>`, or the QR scanner flow (task 3.4).
 *
 * Shows the photo gallery, ownership vs current physical location, separate
 * condition/status badges, embedded depreciation, QR preview + save/share,
 * append-only activity history, and `ConfirmDialog` guards for archiving and
 * terminal `retired`/`lost` status changes.
 */
export function AssetDetailScreen({ assetId }: { assetId?: string }) {
  const session = useSession();

  if (!session) return null;

  if (!canAccessAssetForm(session.role)) {
    return (
      <PermissionState
        title="Detail Aset Tidak Tersedia"
        message="Hanya Company Owner, Company Admin, Office Admin, dan Inventory Manager yang dapat melihat detail aset."
      />
    );
  }

  if (!session.companyId) {
    return (
      <PermissionState
        title="Akun Belum Terhubung Perusahaan"
        message="Detail aset membutuhkan akun yang terhubung ke perusahaan."
      />
    );
  }

  if (!assetId) {
    return (
      <PermissionState
        title="Aset Tidak Ditemukan"
        message="Rute detail tidak menyertakan ID aset."
      />
    );
  }

  return <AssetDetailLoader session={session} assetId={assetId} />;
}

function AssetDetailLoader({
  session,
  assetId,
}: {
  session: Session;
  assetId: string;
}) {
  const detailQuery = useAssetDetail(session.companyId, assetId);

  if (detailQuery.isPending) {
    return (
      <StateScreen>
        <LoadingState rows={6} label="Memuat detail aset" />
      </StateScreen>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    const error = detailQuery.error;
    const message =
      error instanceof ApiError
        ? (assetDetailErrorText(error) ??
          getErrorMessage(error, "Detail aset gagal dimuat."))
        : getErrorMessage(error, "Detail aset gagal dimuat.");

    return (
      <StateScreen>
        <ErrorState
          title="Gagal Memuat Detail Aset"
          message={message}
          onRetry={() => void detailQuery.refetch()}
          retrying={detailQuery.isRefetching}
        />
        <Button
          label="Kembali ke Daftar Aset"
          variant="outline"
          onPress={() => router.replace("/(app)/(tabs)/assets")}
        />
      </StateScreen>
    );
  }

  return (
    <AssetDetailContent
      session={session}
      assetId={assetId}
      detail={detailQuery.data}
    />
  );
}

function AssetDetailContent({
  session,
  assetId,
  detail,
}: {
  session: Session;
  assetId: string;
  detail: AssetDetailResponse;
}) {
  const { colors } = useTheme();
  const companyId = session.companyId;
  const role = session.role;
  const archived = Boolean(detail.archived_at);

  const updateMutation = useUpdateAsset(companyId, assetId);
  const archiveMutation = useArchiveAsset(companyId, assetId);

  const [activeTab, setActiveTab] = useState<DetailTab>("info");

  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);
  const [pendingStatusUpdate, setPendingStatusUpdate] =
    useState<StatusUpdateRequest | null>(null);

  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [archiveSuccess, setArchiveSuccess] = useState<string | null>(null);

  const activityQuery = useAssetActivityLogs(
    companyId,
    assetId,
    activeTab === "activity",
  );

  const activityLogs = useMemo(
    () => activityQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [activityQuery.data],
  );
  const activityTotal = activityQuery.data?.pages[0]?.total ?? 0;

  const eligibility = archiveEligibility(detail);
  const archiveBlockReason = eligibility.allowed ? null : eligibility.message;
  const mutationBusy = statusSubmitting || updateMutation.isPending;
  const actionsBusy = archiving || mutationBusy;

  const applyStatusUpdate = async (request: StatusUpdateRequest) => {
    if (statusSubmitting) return;
    setStatusSubmitting(true);
    setStatusError(null);
    setStatusSuccess(null);

    try {
      await updateMutation.mutateAsync(request.body);
      setStatusSuccess("Kondisi dan status aset berhasil diperbarui.");
    } catch (error) {
      setStatusError(
        detailErrorText(error, "Kondisi dan status aset gagal diperbarui."),
      );
    } finally {
      setStatusSubmitting(false);
    }
  };

  const requestStatusUpdate = (request: StatusUpdateRequest) => {
    if (mutationBusy || archiving) return;
    setStatusError(null);
    setStatusSuccess(null);

    if (
      needsTerminalStatusConfirmation(
        request.currentStatus,
        request.nextStatus,
      )
    ) {
      setPendingStatusUpdate(request);
      return;
    }

    void applyStatusUpdate(request);
  };

  const confirmStatusUpdate = async () => {
    const pending = pendingStatusUpdate;
    if (!pending || statusSubmitting) return;
    await applyStatusUpdate(pending);
    setPendingStatusUpdate(null);
  };

  const confirmArchive = async () => {
    if (archiving) return;
    setArchiving(true);
    setArchiveError(null);
    setArchiveSuccess(null);

    try {
      await archiveMutation.mutateAsync();
      setArchiveOpen(false);
      setArchiveSuccess("Aset berhasil diarsipkan.");
    } catch (error) {
      setArchiveOpen(false);
      setArchiveError(detailErrorText(error, "Aset gagal diarsipkan."));
    } finally {
      setArchiving(false);
    }
  };

  const terminalCopy =
    pendingStatusUpdate !== null
      ? statusChangeConfirmCopy(
          pendingStatusUpdate.currentStatus,
          pendingStatusUpdate.nextStatus,
          detail.asset_name,
        )
      : null;
  const archiveCopy = archiveConfirmCopy(detail);

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heading}>
          <Text style={[typography.h1, { color: colors.textPrimary }]}>
            Detail Aset
          </Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            Informasi aset, kepemilikan vs lokasi fisik, foto, QR Code,
            penyusutan, dan riwayat aktivitas.
          </Text>
        </View>

        {archived ? (
          <FormMessage
            tone="info"
            message={`Aset ini sudah diarsipkan pada ${formatDate(detail.archived_at)}. Data, foto, dan riwayat aktivitas tetap dapat dibaca, tetapi aset tidak dapat diubah.`}
          />
        ) : null}

        <View
          accessibilityRole="tablist"
          style={[
            styles.tabBar,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          {TABS.map((tab) => {
            const selected = activeTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={tab.label}
                onPress={() => setActiveTab(tab.key)}
                style={({ pressed }) => [
                  styles.tab,
                  {
                    backgroundColor: selected ? colors.surface : "transparent",
                    borderColor: selected ? colors.primary : "transparent",
                    opacity: pressed ? 0.82 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.bodySm,
                    styles.tabLabel,
                    { color: selected ? colors.primary : colors.textSecondary },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {activeTab === "info" ? (
          <>
            <AssetDetailInfo detail={detail} />

            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                Aksi Aset
              </Text>

              {!archived ? (
                <View style={styles.actions}>
                  <Button
                    label="Edit Aset"
                    onPress={() =>
                      router.push(`/(app)/assets/${detail.id}/edit`)
                    }
                    disabled={actionsBusy}
                  />
                  <Button
                    label="Arsipkan Aset"
                    variant="danger"
                    onPress={() => {
                      if (!eligibility.allowed || actionsBusy) return;
                      setArchiveError(null);
                      setArchiveSuccess(null);
                      setArchiveOpen(true);
                    }}
                    disabled={!eligibility.allowed || actionsBusy}
                    loading={archiving}
                  />
                </View>
              ) : null}

              {archiveBlockReason && !archived ? (
                <FormMessage tone="info" message={archiveBlockReason} />
              ) : null}
              {archiveError ? (
                <FormMessage message={archiveError} />
              ) : null}
              {archiveSuccess ? (
                <FormMessage tone="success" message={archiveSuccess} />
              ) : null}

              <Text style={[typography.caption, { color: colors.textMuted }]}>
                {archived
                  ? "Aset yang sudah diarsipkan tetap dapat dibaca beserta riwayatnya."
                  : "Mengarsipkan aset melakukan soft delete dan tercatat di riwayat aktivitas."}
              </Text>
            </View>

            {!archived ? (
              <AssetConditionStatusCard
                detail={detail}
                role={role}
                busy={mutationBusy || archiving}
                feedbackError={statusError}
                feedbackSuccess={statusSuccess}
                onRequestUpdate={requestStatusUpdate}
              />
            ) : null}

            <View style={styles.sectionHeading}>
              <Text
                style={[typography.h2, { color: colors.textPrimary }]}
              >
                Penyusutan
              </Text>
            </View>
            <DepreciationCard depreciation={detail.depreciation} operationalStatus={detail.operational_status} />

            <AssetPhotoGallery
              companyId={companyId}
              assetId={detail.id}
              photos={detail.photos ?? []}
              locked={archived}
            />

            <AssetQrCard
              payload={detail.qr_payload}
              assetId={detail.id}
              assetCode={detail.asset_code}
              assetName={detail.asset_name}
            />
          </>
        ) : (
          <AssetActivityHistory
            logs={activityLogs}
            total={activityTotal}
            isPending={activityQuery.isPending}
            isError={activityQuery.isError}
            error={activityQuery.error}
            isFetching={activityQuery.isFetching}
            isFetchingNextPage={activityQuery.isFetchingNextPage}
            isFetchNextPageError={activityQuery.isFetchNextPageError}
            hasNextPage={Boolean(activityQuery.hasNextPage)}
            onLoadMore={() => {
              if (
                activityQuery.hasNextPage &&
                !activityQuery.isFetchingNextPage &&
                !activityQuery.isFetching
              ) {
                void activityQuery.fetchNextPage();
              } else if (
                activityQuery.isFetchNextPageError &&
                !activityQuery.isFetchingNextPage
              ) {
                void activityQuery.fetchNextPage();
              }
            }}
            onRetry={() => void activityQuery.refetch()}
          />
        )}
      </ScrollView>

      <ConfirmDialog
        visible={archiveOpen}
        title={archiveCopy.title}
        message={archiveCopy.message}
        confirmLabel={archiveCopy.confirmLabel}
        destructive={archiveCopy.destructive}
        loading={archiving}
        onConfirm={() => void confirmArchive()}
        onCancel={() => {
          if (!archiving) setArchiveOpen(false);
        }}
      />

      {terminalCopy ? (
        <ConfirmDialog
          visible={pendingStatusUpdate !== null}
          title={terminalCopy.title}
          message={terminalCopy.message}
          confirmLabel={terminalCopy.confirmLabel}
          destructive={terminalCopy.destructive}
          loading={statusSubmitting}
          onConfirm={() => void confirmStatusUpdate()}
          onCancel={() => {
            if (!statusSubmitting) setPendingStatusUpdate(null);
          }}
        />
      ) : null}
    </View>
  );
}

function StateScreen({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.screen,
        styles.stateContent,
        { backgroundColor: colors.background },
      ]}
    >
      {children}
    </View>
  );
}

function PermissionState({
  title,
  message,
}: {
  title: string;
  message: string;
}) {
  return (
    <StateScreen>
      <EntitlementLockBanner
        tone="permission"
        title={title}
        message={message}
        actionLabel="Kembali"
        onAction={() => router.back()}
      />
    </StateScreen>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  stateContent: {
    padding: spacing.lg,
    gap: spacing.md,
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
  tabBar: {
    flexDirection: "row",
    gap: spacing.xs,
    padding: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  tab: {
    flex: 1,
    minHeight: minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
  },
  tabLabel: {
    fontFamily: fontFamilies.bodySemi,
    textAlign: "center",
  },
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  sectionHeading: {
    paddingTop: spacing.xs,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
});
