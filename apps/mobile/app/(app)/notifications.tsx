import { router } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { NotificationCard } from "@/components/notifications/notification-card";
import { Button, EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { ChoiceChips, type ChoiceOption } from "@/components/users/choice-chips";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationList,
} from "@/hooks/use-notifications";
import { useTheme } from "@/hooks/use-theme";
import { unreadCountValue, useUnreadCount } from "@/hooks/use-unread-count";
import type { NotificationResponse } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-message";
import { resolveNotificationLink } from "@/lib/notification-link";
import type { NotificationFilter } from "@/lib/notification-keys";
import { useSession } from "@/store/auth";
import { spacing, typography } from "@/theme/tokens";

const FILTER_OPTIONS: readonly ChoiceOption<NotificationFilter>[] = [
  { value: "all", label: "Semua" },
  { value: "unread", label: "Belum dibaca" },
];

/**
 * Notifications Center (module 03, task 3.1).
 *
 * Lists the current user's inbox with an unread filter, per-item and bulk
 * mark-read actions, pagination, pull-to-refresh, and deep links resolved from
 * `reference_type`/`reference_id` with a safe fallback.
 */
export default function NotificationsScreen() {
  const session = useSession();
  const { colors } = useTheme();
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [actionError, setActionError] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const list = useNotificationList(session?.user.id, session?.companyId, filter);
  const unread = unreadCountValue(useUnreadCount(session?.user.id, session?.companyId));
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();

  const notifications = useMemo(
    () => list.data?.pages.flatMap((page) => page.items) ?? [],
    [list.data],
  );

  if (!session) return null;

  const handleMarkRead = (notification: NotificationResponse) => {
    setActionError(null);
    setMarkingId(notification.id);
    markRead.mutate(notification.id, {
      onSettled: () => setMarkingId(null),
      onError: (error) => setActionError(getErrorMessage(error)),
    });
  };

  const handleOpen = (notification: NotificationResponse) => {
    if (!notification.is_read) handleMarkRead(notification);

    const target = resolveNotificationLink(
      notification.reference_type,
      notification.reference_id,
    );
    if (target) {
      router.push({ pathname: target.pathname, params: target.params });
    }
  };

  const handleMarkAll = () => {
    setActionError(null);
    markAll.mutate(undefined, {
      onError: (error) => setActionError(getErrorMessage(error)),
    });
  };

  const empty = notifications.length === 0;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.toolbar}>
        <ChoiceChips
          options={FILTER_OPTIONS}
          value={filter}
          onChange={setFilter}
          label="Filter notifikasi"
        />
        {unread > 0 ? (
          <Button
            label={markAll.isPending ? "Menandai…" : `Tandai semua (${unread})`}
            onPress={handleMarkAll}
            variant="soft"
            size="sm"
            loading={markAll.isPending}
            accessibilityHint="Menandai seluruh notifikasi sebagai sudah dibaca"
          />
        ) : null}
      </View>

      {actionError ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          style={[styles.actionError, { color: colors.danger }]}
        >
          {actionError}
        </Text>
      ) : null}

      {list.isPending ? (
        <View style={styles.state}>
          <LoadingState rows={5} label="Memuat notifikasi" />
        </View>
      ) : list.isError && empty ? (
        <View style={styles.state}>
          <ErrorState
            title="Gagal Memuat Notifikasi"
            message={getErrorMessage(list.error)}
            onRetry={() => void list.refetch()}
            retrying={list.isRefetching}
          />
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <NotificationCard
              notification={item}
              onPress={handleOpen}
              onMarkRead={handleMarkRead}
              markingRead={markingId === item.id}
            />
          )}
          ItemSeparatorComponent={Separator}
          contentContainerStyle={[styles.list, empty && styles.listEmpty]}
          ListEmptyComponent={
            <EmptyState
              icon="🔔"
              title={
                filter === "unread"
                  ? "Tidak ada notifikasi belum dibaca"
                  : "Belum ada notifikasi"
              }
              description={
                filter === "unread"
                  ? "Semua notifikasi sudah kamu baca. Notifikasi baru akan muncul di sini."
                  : "Pengingat pemeliharaan, persetujuan, dan informasi langganan akan muncul di sini."
              }
              actionLabel={filter === "unread" ? "Lihat semua notifikasi" : undefined}
              onAction={filter === "unread" ? () => setFilter("all") : undefined}
            />
          }
          ListFooterComponent={
            list.isFetchingNextPage ? (
              <ActivityIndicator
                accessibilityLabel="Memuat notifikasi lainnya"
                color={colors.primary}
                style={styles.footer}
              />
            ) : undefined
          }
          refreshControl={
            <RefreshControl
              refreshing={list.isRefetching && !list.isFetchingNextPage}
              onRefresh={() => void list.refetch()}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          onEndReached={() => {
            if (list.hasNextPage && !list.isFetchingNextPage) {
              void list.fetchNextPage();
            }
          }}
          onEndReachedThreshold={0.4}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  toolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  actionError: {
    ...typography.bodySm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  list: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  listEmpty: {
    flexGrow: 1,
    justifyContent: "center",
  },
  separator: {
    height: spacing.sm,
  },
  state: {
    flex: 1,
    padding: spacing.lg,
  },
  footer: {
    paddingVertical: spacing.lg,
  },
});
