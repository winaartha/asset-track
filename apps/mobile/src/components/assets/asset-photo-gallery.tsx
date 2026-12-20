import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import {
  Button,
  ConfirmDialog,
  EmptyState,
} from "@/components/ui";
import {
  useDeleteAssetPhoto,
  useUploadAssetPhoto,
} from "@/hooks/use-assets";
import { useTheme } from "@/hooks/use-theme";
import type { AssetPhotoResponse } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import {
  ASSET_PHOTO_MAX_COUNT,
  assetPhotoErrorText,
  photoFileName,
  validatePickedPhoto,
  type AssetPhotoUpload,
} from "@/lib/asset-form";
import { assetDetailErrorText } from "@/lib/asset-detail";
import { getErrorMessage } from "@/lib/error-message";
import { radii, spacing, tabularNums, typography } from "@/theme/tokens";

type Props = {
  companyId: string | null;
  assetId: string;
  photos: AssetPhotoResponse[];
  /** Archived assets keep their gallery readable but disable upload/delete. */
  locked: boolean;
};

type PhotoPickSource = "camera" | "library";

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function photoActionError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return (
      assetPhotoErrorText(error) ??
      assetDetailErrorText(error) ??
      getErrorMessage(error, fallback)
    );
  }
  return getErrorMessage(error, fallback);
}

/**
 * Asset Detail photo gallery (module 06, task 3.3).
 *
 * Uploads and deletes act immediately (unlike the edit form's staged saves),
 * validate the same 5-photo / 5 MB / JPEG-PNG-WebP contract client-side, and
 * lock all actions once the asset is soft-archived.
 */
export function AssetPhotoGallery({
  companyId,
  assetId,
  photos,
  locked,
}: Props) {
  const { colors } = useTheme();
  const uploadMutation = useUploadAssetPhoto(companyId, assetId);
  const deleteMutation = useDeleteAssetPhoto(companyId, assetId);

  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AssetPhotoResponse | null>(
    null,
  );
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const orderedPhotos = [...photos].sort(
    (left, right) =>
      left.sort_order - right.sort_order ||
      left.created_at.localeCompare(right.created_at),
  );
  const busy = uploading || deletingId !== null;
  const limitReached = photos.length >= ASSET_PHOTO_MAX_COUNT;

  const uploadPicked = async (
    picked: ImagePicker.ImagePickerAsset[],
  ): Promise<void> => {
    const accepted: AssetPhotoUpload[] = [];
    let validationError: string | null = null;
    let count = photos.length;

    for (const asset of picked) {
      const result = validatePickedPhoto(
        {
          fileSize: asset.fileSize ?? asset.file?.size ?? null,
          mimeType: asset.mimeType ?? asset.file?.type ?? null,
          fileName: asset.fileName ?? asset.file?.name ?? null,
          uri: asset.uri,
        },
        count,
      );

      if (!result.ok) {
        validationError = validationError ?? result.message;
        continue;
      }

      accepted.push({
        uri: asset.uri,
        fileName: photoFileName(
          result.mimeType,
          asset.fileName ?? asset.file?.name,
          asset.uri,
        ),
        mimeType: result.mimeType,
        file: asset.file ?? null,
      });
      count += 1;
    }

    if (accepted.length === 0) {
      if (validationError) setPhotoError(validationError);
      return;
    }

    setUploading(true);
    setPhotoError(null);
    setSuccessMessage(null);

    let uploaded = 0;
    let lastError: unknown = null;

    try {
      for (const photo of accepted) {
        try {
          await uploadMutation.mutateAsync(photo);
          uploaded += 1;
        } catch (error) {
          lastError = error;
        }
      }

      if (lastError) {
        setPhotoError(photoActionError(lastError, "Sebagian foto gagal diunggah."));
      } else if (validationError) {
        setPhotoError(validationError);
      }
      if (uploaded > 0) {
        setSuccessMessage(`${uploaded} foto berhasil diunggah.`);
      }
    } finally {
      setUploading(false);
    }
  };

  const pickPhotos = async (source: PhotoPickSource): Promise<void> => {
    if (locked || busy) return;
    setPhotoError(null);
    setSuccessMessage(null);

    if (limitReached) {
      setPhotoError(
        "Batas 5 foto per aset tercapai. Hapus salah satu foto sebelum menambah yang baru.",
      );
      return;
    }

    try {
      if (source === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setPhotoError(
            "Izin kamera diperlukan untuk memotret aset. Aktifkan izin kamera di pengaturan perangkat.",
          );
          return;
        }
        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ["images"],
          quality: 0.8,
        });
        if (!result.canceled) await uploadPicked(result.assets);
        return;
      }

      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setPhotoError(
          "Izin galeri diperlukan untuk memilih foto aset. Aktifkan izin penyimpanan/foto di pengaturan perangkat.",
        );
        return;
      }

      const remaining = Math.max(ASSET_PHOTO_MAX_COUNT - photos.length, 1);
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        quality: 0.8,
      });
      if (!result.canceled) await uploadPicked(result.assets);
    } catch (error) {
      setPhotoError(getErrorMessage(error, "Foto gagal dipilih."));
    }
  };

  const confirmDeletePhoto = async (): Promise<void> => {
    if (!confirmDelete || deletingId) return;
    const photoId = confirmDelete.id;
    setDeletingId(photoId);
    setPhotoError(null);
    setSuccessMessage(null);

    try {
      await deleteMutation.mutateAsync(photoId);
      setConfirmDelete(null);
      setSuccessMessage("Foto berhasil dihapus.");
    } catch (error) {
      setConfirmDelete(null);
      setPhotoError(photoActionError(error, "Foto gagal dihapus."));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.header}>
        <Text style={[typography.h3, { color: colors.textPrimary }]}>
          Galeri Foto
        </Text>
        <Text
          style={[
            typography.caption,
            tabularNums,
            { color: colors.textMuted },
          ]}
        >
          {photos.length}/{ASSET_PHOTO_MAX_COUNT} foto
        </Text>
      </View>

      <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
        Maksimal 5 foto, masing-masing maksimal 5 MB (JPEG, PNG, atau WebP).
      </Text>

      {locked ? (
        <FormMessage
          tone="info"
          message="Aset sudah diarsipkan sehingga foto tidak dapat ditambah atau dihapus."
        />
      ) : null}

      {photoError ? <FormMessage message={photoError} /> : null}
      {successMessage ? (
        <FormMessage tone="success" message={successMessage} />
      ) : null}

      {orderedPhotos.length === 0 ? (
        <EmptyState
          icon="📷"
          title="Belum Ada Foto"
          description={
            locked
              ? "Aset ini tidak memiliki foto."
              : "Ambil foto langsung atau pilih dari galeri untuk melengkapi detail aset."
          }
        />
      ) : (
        <View style={styles.grid}>
          {orderedPhotos.map((photo, index) => (
            <View
              key={photo.id}
              style={[
                styles.tile,
                {
                  backgroundColor: colors.surfaceAlt,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.imageWrap}>
                <Image
                  source={{ uri: photo.url }}
                  style={styles.image}
                  resizeMode="cover"
                  accessibilityIgnoresInvertColors
                  accessibilityLabel={`Foto aset ${index + 1}`}
                />
                {index === 0 ? (
                  <View
                    style={[
                      styles.primaryTag,
                      { backgroundColor: colors.primary },
                    ]}
                  >
                    <Text
                      style={[typography.caption, { color: colors.onPrimary }]}
                    >
                      Utama
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.tileFooter}>
                <Text
                  style={[
                    typography.caption,
                    tabularNums,
                    { color: colors.textMuted },
                  ]}
                >
                  {formatBytes(photo.file_size_bytes)}
                </Text>
                {!locked ? (
                  <Button
                    label="Hapus"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    loading={deletingId === photo.id}
                    onPress={() => setConfirmDelete(photo)}
                  />
                ) : null}
              </View>
            </View>
          ))}
        </View>
      )}

      {!locked ? (
        <>
          <View style={styles.actions}>
            <Button
              label="Ambil Foto"
              variant="outline"
              size="sm"
              disabled={busy || limitReached}
              onPress={() => void pickPhotos("camera")}
            />
            <Button
              label="Pilih dari Galeri"
              variant="outline"
              size="sm"
              disabled={busy || limitReached}
              onPress={() => void pickPhotos("library")}
            />
          </View>

          {uploading ? (
            <Text
              accessibilityLiveRegion="polite"
              style={[typography.caption, { color: colors.textMuted }]}
            >
              Mengunggah foto…
            </Text>
          ) : limitReached ? (
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              Batas 5 foto tercapai. Hapus salah satu foto untuk menambah yang
              baru.
            </Text>
          ) : null}
        </>
      ) : null}

      <ConfirmDialog
        visible={confirmDelete !== null}
        title="Hapus Foto Aset?"
        message="Foto ini akan dihapus permanen dari galeri aset dan tidak dapat dikembalikan."
        confirmLabel="Ya, Hapus"
        destructive
        loading={deletingId !== null}
        onConfirm={() => void confirmDeletePhoto()}
        onCancel={() => {
          if (!deletingId) setConfirmDelete(null);
        }}
      />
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
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  tile: {
    width: "48%",
    flexGrow: 1,
    borderRadius: radii.sm,
    borderWidth: 1,
    overflow: "hidden",
  },
  imageWrap: {
    position: "relative",
    aspectRatio: 4 / 3,
    backgroundColor: "#E2E8F0",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  primaryTag: {
    position: "absolute",
    top: spacing.xs,
    left: spacing.xs,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 1,
  },
  tileFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
});
