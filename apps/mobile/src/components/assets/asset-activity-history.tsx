import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import { Button, EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import type { AssetActivityLogResponse } from "@/lib/api";
import {
  activityLogView,
  type ActivityTone,
} from "@/lib/asset-detail";
import { getErrorMessage } from "@/lib/error-message";
import { radii, spacing, tabularNums, typography } from "@/theme/tokens";

type Props = {
  logs: AssetActivityLogResponse[];
  total: number;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  isFetching: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  hasNextPage: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
};

/**
 * Append-only Asset Activity History section (module 06, task 3.3).
 *
 * Uses the paginated `GET /assets/{id}/activity-logs` endpoint (newest first)
 * and exposes a load-more control so pages append without mutating cached rows.
 */
export function AssetActivityHistory({
  logs,
  total,
  isPending,
  isError,
  error,
  isFetching,
  isFetchingNextPage,
  isFetchNextPageError,
  hasNextPage,
  onLoadMore,
  onRetry,
}: Props) {
  const { colors } = useTheme();

  const toneColor = (tone: ActivityTone): string => {
    switch (tone) {
      case "success":
        return colors.success;
      case "info":
        return colors.info;
      case "warning":
        return colors.warning;
      case "danger":
        return colors.danger;
      default:
        return colors.neutral;
    }
  };

  const errorWithData =
    isError && logs.length > 0 && !isFetchNextPageError;

  let body: ReactNode;

  if (isPending) {
    body = <LoadingState rows={3} label="Memuat riwayat aktivitas" />;
  } else if (isError && logs.length === 0) {
    body = (
      <ErrorState
        title="Gagal Memuat Riwayat Aktivitas"
        message={getErrorMessage(
          error,
          "Riwayat aktivitas aset gagal dimuat.",
        )}
        onRetry={onRetry}
        retrying={isFetching}
      />
    );
  } else if (logs.length === 0) {
    body = (
      <EmptyState
        icon="🕘"
        title="Belum Ada Riwayat Aktivitas"
        description="Setiap perubahan data, kondisi, status, arsip, dan foto aset akan tercatat di sini."
      />
    );
  } else {
    body = (
      <>
        <View>
          {logs.map((log, index) => {
            const view = activityLogView(log);
            return (
              <View
                key={log.id}
                style={[
                  styles.row,
                  index > 0 && {
                    borderTopWidth: 1,
                    borderTopColor: colors.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: toneColor(view.tone) },
                  ]}
                />
                <View style={styles.rowBody}>
                  <View style={styles.rowHead}>
                    <Text
                      style={[
                        typography.bodySm,
                        styles.rowLabel,
                        { color: colors.textPrimary },
                      ]}
                    >
                      {view.label}
                    </Text>
                    <Text
                      style={[
                        typography.caption,
                        tabularNums,
                        { color: colors.textMuted },
                      ]}
                    >
                      {view.timestamp}
                    </Text>
                  </View>
                  <Text
                    style={[
                      typography.bodySm,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {view.description}
                  </Text>
                  <Text
                    style={[typography.caption, { color: colors.textMuted }]}
                  >
                    Oleh {view.actor}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>

        {isFetchNextPageError ? (
          <View style={styles.footer}>
            <FormMessage
              message={getErrorMessage(
                error,
                "Halaman riwayat berikutnya gagal dimuat.",
              )}
            />
            <Button
              label="Coba Muat Halaman Lagi"
              variant="outline"
              size="sm"
              loading={isFetchingNextPage}
              onPress={onLoadMore}
            />
          </View>
        ) : errorWithData ? (
          <View style={styles.footer}>
            <FormMessage
              message={getErrorMessage(
                error,
                "Riwayat aktivitas gagal diperbarui.",
              )}
            />
            <Button
              label="Coba Lagi"
              variant="outline"
              size="sm"
              loading={isFetching}
              onPress={onRetry}
            />
          </View>
        ) : isFetchingNextPage ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.footerText, typography.caption, { color: colors.textMuted }]}
          >
            Memuat aktivitas lainnya…
          </Text>
        ) : hasNextPage ? (
          <View style={styles.footer}>
            <Button
              label="Muat Lebih Banyak"
              variant="outline"
              size="sm"
              loading={isFetchingNextPage}
              onPress={onLoadMore}
            />
          </View>
        ) : (
          <Text
            style={[
              styles.footerText,
              typography.caption,
              tabularNums,
              { color: colors.textMuted },
            ]}
          >
            Semua riwayat aktivitas sudah ditampilkan.
          </Text>
        )}
      </>
    );
  }

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.header}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>
          Riwayat Aktivitas
        </Text>
        <Text
          style={[
            typography.caption,
            tabularNums,
            { color: colors.textMuted },
          ]}
        >
          {total} aktivitas
        </Text>
      </View>
      <Text style={[typography.caption, { color: colors.textMuted }]}>
        Catatan append-only yang diurutkan dari aktivitas terbaru.
      </Text>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: radii.full,
    marginTop: 5,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  rowLabel: {
    flex: 1,
  },
  footer: {
    alignItems: "center",
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
  footerText: {
    textAlign: "center",
    paddingTop: spacing.sm,
  },
});
