import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Controller, useForm } from "react-hook-form";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import { ChoiceChips, type ChoiceOption } from "@/components/users/choice-chips";
import {
  Button,
  ConfirmDialog,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
  TextField,
} from "@/components/ui";
import { useMe } from "@/hooks/use-me";
import {
  assetDetailKey,
  assetsRootKey,
  useAssetCategories,
  useAssetDetail,
  useAssetOffices,
  useCreateAsset,
  useUpdateAsset,
} from "@/hooks/use-assets";
import { subscriptionRootKey, useSubscriptionState } from "@/hooks/use-subscription";
import { useTheme } from "@/hooks/use-theme";
import type { AssetDetailResponse, AssetPhotoResponse } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import {
  needsTerminalStatusConfirmation,
  statusChangeConfirmCopy,
} from "@/lib/asset-detail";
import {
  ASSET_PHOTO_MAX_COUNT,
  EMPTY_ASSET_FORM_VALUES,
  assetErrorField,
  assetFormValuesFromDetail,
  assetPhotoErrorText,
  assetWriteErrorBanner,
  canAccessAssetForm,
  canChooseAssetOffice,
  conditionChoiceOptions,
  isConditionStatusLockedForRole,
  isOfficeScopedAssetRole,
  normalizeStatusForCondition,
  photoFileName,
  statusChoiceOptions,
  toCreateAssetRequest,
  toUpdateAssetRequest,
  validatePickedPhoto,
  type AssetPhotoMimeType,
} from "@/lib/asset-form";
import { assetLockFromSubscription } from "@/lib/asset-format";
import {
  deleteAssetPhoto,
  uploadAssetPhoto,
} from "@/lib/asset-service";
import { getErrorMessage } from "@/lib/error-message";
import type { Session } from "@/lib/session";
import {
  createAssetFormSchema,
  createEditAssetFormSchema,
  type AssetFormValues,
} from "@/lib/validation/asset";
import { useSession } from "@/store/auth";
import { toast } from "@/store/toast";
import { radii, spacing, typography } from "@/theme/tokens";

type PickedPhoto = {
  localId: string;
  uri: string;
  fileName: string;
  mimeType: AssetPhotoMimeType;
  fileSize: number;
  file?: File | null;
};

type RecoveryState = {
  assetId: string;
  failedUploads: PickedPhoto[];
  failedDeletes: AssetPhotoResponse[];
  message: string;
};

type PhotoPickSource = "camera" | "library";

const DEPRECIATION_OPTIONS = [
  { value: "true", label: "Disusutkan" },
  { value: "false", label: "Tidak disusutkan" },
] as const;

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

/** Prefer the actionable client copy over the raw server message. */
function photoFailureMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    const mapped = assetPhotoErrorText(error);
    if (mapped) return mapped;
  }
  return getErrorMessage(error, fallback);
}

function recoveryMessage(
  uploads: number,
  deletes: number,
  detail?: string,
): string {
  const parts: string[] = [];
  if (uploads > 0) parts.push(`${uploads} foto gagal diunggah`);
  if (deletes > 0) parts.push(`${deletes} foto gagal dihapus`);
  const suffix = detail?.trim() ? ` ${detail.trim()}` : "";
  return `Data aset sudah tersimpan, tetapi ${parts.join(" dan ")}.${suffix} Tidak ada duplikasi aset; ulangi operasi foto atau buka form edit untuk mengganti foto.`;
}

async function uploadPhotos(assetId: string, photos: PickedPhoto[]) {
  const failed: PickedPhoto[] = [];
  let lastError: unknown = null;

  for (const photo of photos) {
    try {
      await uploadAssetPhoto(assetId, photo);
    } catch (error) {
      failed.push(photo);
      lastError = error;
    }
  }

  return {
    failed,
    message: lastError
      ? photoFailureMessage(lastError, "Sebagian foto gagal diunggah.")
      : "",
  };
}

async function deletePhotos(assetId: string, photos: AssetPhotoResponse[]) {
  const failed: AssetPhotoResponse[] = [];
  let lastError: unknown = null;

  for (const photo of photos) {
    try {
      await deleteAssetPhoto(assetId, photo.id);
    } catch (error) {
      failed.push(photo);
      lastError = error;
    }
  }

  return {
    failed,
    message: lastError
      ? photoFailureMessage(lastError, "Sebagian foto gagal dihapus.")
      : "",
  };
}

/**
 * Add/Edit Asset form (module 06, task 3.2).
 *
 * Both routes share one screen so validation, role scoping, photo handling,
 * and quota/Soft Lock behaviour stay identical. Create uploads photos only
 * after the asset exists; a partial photo failure keeps the created asset and
 * shows a recovery panel instead of allowing a duplicate create.
 */
export function AssetFormScreen({
  mode,
  assetId,
}: {
  mode: "create" | "edit";
  assetId?: string;
}) {
  const session = useSession();

  if (!session) return null;

  if (!canAccessAssetForm(session.role)) {
    return (
      <PermissionState
        title="Form Aset Tidak Tersedia"
        message="Hanya Company Owner, Company Admin, Office Admin, dan Inventory Manager yang dapat mengelola aset."
      />
    );
  }

  if (!session.companyId) {
    return (
      <PermissionState
        title="Akun Belum Terhubung Perusahaan"
        message="Form aset membutuhkan akun yang terhubung ke perusahaan."
      />
    );
  }

  if (mode === "edit") {
    if (!assetId) {
      return (
        <PermissionState
          title="Aset Tidak Ditemukan"
          message="Rute edit tidak menyertakan ID aset."
        />
      );
    }
    return <EditAssetLoader session={session} assetId={assetId} />;
  }

  return <AssetForm session={session} mode="create" detail={null} />;
}

function EditAssetLoader({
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
        <LoadingState rows={5} label="Memuat data aset" />
      </StateScreen>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <StateScreen>
        <ErrorState
          title="Gagal Memuat Aset"
          message={getErrorMessage(
            detailQuery.error,
            "Detail aset gagal dimuat.",
          )}
          onRetry={() => void detailQuery.refetch()}
          retrying={detailQuery.isRefetching}
        />
      </StateScreen>
    );
  }

  return <AssetForm session={session} mode="edit" detail={detailQuery.data} />;
}

function AssetForm({
  session,
  mode,
  detail,
}: {
  session: Session;
  mode: "create" | "edit";
  detail: AssetDetailResponse | null;
}) {
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const companyId = session.companyId;
  const role = session.role;
  const editing = mode === "edit";
  const officeScoped = isOfficeScopedAssetRole(role);
  const canChooseOffice = canChooseAssetOffice(role);

  const officesQuery = useAssetOffices(
    companyId,
    canChooseOffice || role === "office_admin",
  );
  const meQuery = useMe(
    role === "office_admin" || role === "inventory_manager"
      ? session.user.id
      : undefined,
  );
  const categoriesQuery = useAssetCategories(companyId);
  const subscriptionQuery = useSubscriptionState(companyId, Boolean(companyId));
  const createMutation = useCreateAsset();
  const updateMutation = useUpdateAsset(companyId, detail?.id ?? null);

  const [pickedPhotos, setPickedPhotos] = useState<PickedPhoto[]>([]);
  const [removedPhotoIds, setRemovedPhotoIds] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [quotaBanner, setQuotaBanner] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const [recovery, setRecovery] = useState<RecoveryState | null>(null);
  const [pendingTerminalSubmit, setPendingTerminalSubmit] =
    useState<AssetFormValues | null>(null);
  const [busy, setBusy] = useState(false);
  const photoIdRef = useRef(0);
  // `busy` state lags behind a rapid double tap; the ref closes that window so
  // a create can never be submitted twice.
  const submittingRef = useRef(false);

  const pinnedOfficeId = useMemo(() => {
    if (role === "office_admin") {
      return session.officeId ?? officesQuery.data?.[0]?.id ?? "";
    }
    if (role === "inventory_manager") {
      return session.officeId ?? "";
    }
    return "";
  }, [role, session.officeId, officesQuery.data]);

  const pinnedOfficeName = useMemo(() => {
    if (role === "office_admin") {
      const fromList = officesQuery.data?.find(
        (office) => office.id === pinnedOfficeId,
      )?.name;
      return fromList ?? meQuery.data?.office?.name ?? "";
    }
    if (role === "inventory_manager") {
      return meQuery.data?.office?.name ?? "";
    }
    return "";
  }, [role, pinnedOfficeId, officesQuery.data, meQuery.data]);

  const initialValues = useMemo<AssetFormValues>(() => {
    if (detail) return assetFormValuesFromDetail(detail);
    return { ...EMPTY_ASSET_FORM_VALUES, home_office_id: pinnedOfficeId };
  }, [detail, pinnedOfficeId]);

  const schema = useMemo(() => {
    if (editing && detail) {
      return createEditAssetFormSchema({
        actorRole: role,
        currentCondition: detail.condition,
        currentOperationalStatus: detail.operational_status,
      });
    }
    return createAssetFormSchema(role);
  }, [editing, detail, role]);

  const form = useForm<AssetFormValues>({
    resolver: zodResolver(schema),
    defaultValues: initialValues,
    mode: "onTouched",
  });
  const {
    control,
    formState: { errors, isSubmitting: formSubmitting },
    handleSubmit,
    setError,
    setValue,
    watch,
  } = form;

  const condition = watch("condition");
  const operationalStatus = watch("operational_status");
  const isDepreciable = watch("is_depreciable");

  useEffect(() => {
    if (!editing && pinnedOfficeId) {
      setValue("home_office_id", pinnedOfficeId, { shouldValidate: false });
    }
  }, [editing, pinnedOfficeId, setValue]);

  const lock = useMemo(
    () => assetLockFromSubscription(subscriptionQuery.data),
    [subscriptionQuery.data],
  );
  const createLocked = !editing && lock.locked;

  const conditionOptions = useMemo(() => conditionChoiceOptions(), []);
  const statusOptions = useMemo(
    () =>
      statusChoiceOptions({
        role,
        condition,
        currentStatus: detail?.operational_status,
        editing,
      }),
    [role, condition, detail?.operational_status, editing],
  );
  const statusLocked = isConditionStatusLockedForRole({
    role,
    currentStatus: detail?.operational_status,
    editing,
  });

  const activeOffices = useMemo(
    () => (officesQuery.data ?? []).filter((office) => office.is_active),
    [officesQuery.data],
  );
  const officeOptions = useMemo(
    () =>
      activeOffices.map((office) => ({
        value: office.id,
        label: office.name,
      })),
    [activeOffices],
  );

  const activeCategories = useMemo(
    () => (categoriesQuery.data ?? []).filter((category) => category.is_active),
    [categoriesQuery.data],
  );
  const categoryOptions = useMemo<ChoiceOption<string>[]>(() => {
    const options: ChoiceOption<string>[] = activeCategories.map((category) => ({
      value: category.id,
      label: category.name,
    }));
    if (detail && !options.some((option) => option.value === detail.category_id)) {
      options.unshift({
        value: detail.category_id,
        label: `${detail.category_name} (nonaktif)`,
        description: "Kategori ini nonaktif. Pilih kategori aktif untuk menggantinya.",
        disabled: true,
      });
    }
    return options;
  }, [activeCategories, detail]);

  const existingPhotos = useMemo(
    () =>
      (detail?.photos ?? []).filter(
        (photo) => !removedPhotoIds.includes(photo.id),
      ),
    [detail?.photos, removedPhotoIds],
  );
  const totalPhotoCount = existingPhotos.length + pickedPhotos.length;
  const photoLimitReached = totalPhotoCount >= ASSET_PHOTO_MAX_COUNT;
  const categoriesUnavailable =
    categoriesQuery.isPending ||
    categoriesQuery.isError ||
    categoryOptions.length === 0;

  const officePending =
    officeScoped &&
    !pinnedOfficeId &&
    role === "office_admin" &&
    officesQuery.isPending;
  const officeFailed =
    officeScoped &&
    !pinnedOfficeId &&
    role === "office_admin" &&
    officesQuery.isError;
  const officeMissing =
    officeScoped && !pinnedOfficeId && !officePending && !officeFailed;

  const invalidateAssetCaches = (assetId: string) => {
    void queryClient.invalidateQueries({ queryKey: assetsRootKey });
    void queryClient.invalidateQueries({
      queryKey: assetDetailKey(companyId, assetId),
    });
    void queryClient.invalidateQueries({ queryKey: subscriptionRootKey });
  };

  const finish = (
    assetId: string,
    successMessage = editing
      ? "Aset berhasil diperbarui."
      : "Aset berhasil dibuat.",
  ) => {
    toast.success(successMessage);
    invalidateAssetCaches(assetId);
    router.replace("/(app)/(tabs)/assets");
  };

  const handleAssetError = (error: unknown) => {
    const fallback = editing
      ? "Aset gagal diperbarui."
      : "Aset gagal disimpan.";
    const errorMessage = getErrorMessage(error, fallback);

    if (error instanceof ApiError) {
      const banner = assetWriteErrorBanner(error);
      if (banner) {
        setQuotaBanner(banner);
        toast.error(errorMessage);
        return;
      }

      if (error.code === "ASSET_DEPRECIATION_FIELDS_REQUIRED") {
        const fields = (error.details as { fields?: unknown } | undefined)?.fields;
        if (Array.isArray(fields)) {
          for (const field of fields) {
            if (
              typeof field === "string" &&
              field in EMPTY_ASSET_FORM_VALUES
            ) {
              setError(field as keyof AssetFormValues, {
                type: "server",
                message: error.message,
              });
            }
          }
          toast.error(errorMessage);
          return;
        }
      }

      const field = assetErrorField(error.code);
      if (field) {
        if (field !== "home_office_id" || canChooseOffice) {
          setError(field, { type: "server", message: error.message });
        }
        toast.error(errorMessage);
        return;
      }
    }
    toast.error(errorMessage);
  };

  const addPickedAssets = (assets: ImagePicker.ImagePickerAsset[]) => {
    let error: string | null = null;
    const accepted: PickedPhoto[] = [];
    let count = totalPhotoCount;

    for (const asset of assets) {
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
        error = error ?? result.message;
        continue;
      }

      accepted.push({
        localId: `picked-${Date.now()}-${photoIdRef.current++}`,
        uri: asset.uri,
        fileName: photoFileName(
          result.mimeType,
          asset.fileName ?? asset.file?.name,
          asset.uri,
        ),
        mimeType: result.mimeType,
        fileSize: result.fileSize,
        file: asset.file ?? null,
      });
      count += 1;
    }

    if (accepted.length > 0) {
      setPickedPhotos((current) => [...current, ...accepted]);
    }
    setPhotoError(error);
  };

  const pickPhotos = async (source: PhotoPickSource) => {
    setPhotoError(null);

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
        if (!result.canceled) addPickedAssets(result.assets);
        return;
      }

      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setPhotoError(
          "Izin galeri diperlukan untuk memilih foto aset. Aktifkan izin penyimpanan/foto di pengaturan perangkat.",
        );
        return;
      }

      const remaining = Math.max(
        ASSET_PHOTO_MAX_COUNT - totalPhotoCount,
        1,
      );
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        quality: 0.8,
      });
      if (!result.canceled) addPickedAssets(result.assets);
    } catch (error) {
      setPhotoError(getErrorMessage(error, "Foto gagal dipilih."));
    }
  };

  const removePickedPhoto = (localId: string) => {
    setPickedPhotos((current) =>
      current.filter((photo) => photo.localId !== localId),
    );
    setPhotoError(null);
  };

  const removeExistingPhoto = (photoId: string) => {
    setRemovedPhotoIds((current) =>
      current.includes(photoId) ? current : [...current, photoId],
    );
    setPhotoError(null);
  };

  const removeRecoveryUpload = (localId: string) => {
    setRecovery((current) =>
      current
        ? {
            ...current,
            failedUploads: current.failedUploads.filter(
              (photo) => photo.localId !== localId,
            ),
          }
        : current,
    );
  };

  const removeRecoveryDelete = (photoId: string) => {
    setRecovery((current) =>
      current
        ? {
            ...current,
            failedDeletes: current.failedDeletes.filter(
              (photo) => photo.id !== photoId,
            ),
          }
        : current,
    );
  };

  const retryRecovery = async () => {
    if (!recovery || submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);

    try {
      const deleteResult = await deletePhotos(
        recovery.assetId,
        recovery.failedDeletes,
      );
      const uploadResult = await uploadPhotos(
        recovery.assetId,
        recovery.failedUploads,
      );

      if (
        deleteResult.failed.length === 0 &&
        uploadResult.failed.length === 0
      ) {
        setRecovery(null);
        finish(recovery.assetId, "Perubahan foto aset berhasil disimpan.");
        return;
      }

      setRecovery({
        ...recovery,
        failedDeletes: deleteResult.failed,
        failedUploads: uploadResult.failed,
        message: recoveryMessage(
          uploadResult.failed.length,
          deleteResult.failed.length,
          [deleteResult.message, uploadResult.message].filter(Boolean).join(" "),
        ),
      });
      toast.error("Sebagian foto masih gagal diproses.");
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  const persistAsset = async (values: AssetFormValues) => {
    if (submittingRef.current || recovery || createLocked) return;
    submittingRef.current = true;
    setQuotaBanner(null);
    setPhotoError(null);
    setBusy(true);

    try {
      if (!editing) {
        const asset = await createMutation.mutateAsync(
          toCreateAssetRequest(values),
        );
        const uploadResult = await uploadPhotos(asset.id, pickedPhotos);

        if (uploadResult.failed.length === 0) {
          finish(asset.id);
          return;
        }

        const partialMessage = recoveryMessage(
          uploadResult.failed.length,
          0,
          uploadResult.message,
        );
        setRecovery({
          assetId: asset.id,
          failedUploads: uploadResult.failed,
          failedDeletes: [],
          message: partialMessage,
        });
        toast.error("Data aset sudah tersimpan, tetapi sebagian foto gagal diproses.");
        setPickedPhotos([]);
        return;
      }

      if (!detail) return;

      const asset = await updateMutation.mutateAsync(
        toUpdateAssetRequest(values, {
          // The API resolves any submitted category against active rows only.
          // Keeping a deactivated category is allowed by omitting the field.
          includeCategory: activeCategories.some(
            (category) => category.id === values.category_id,
          ),
        }),
      );
      const photosToDelete = (detail.photos ?? []).filter((photo) =>
        removedPhotoIds.includes(photo.id),
      );
      const deleteResult = await deletePhotos(asset.id, photosToDelete);
      const uploadResult = await uploadPhotos(asset.id, pickedPhotos);

      if (
        deleteResult.failed.length === 0 &&
        uploadResult.failed.length === 0
      ) {
        finish(asset.id);
        return;
      }

      const partialMessage = recoveryMessage(
        uploadResult.failed.length,
        deleteResult.failed.length,
        [deleteResult.message, uploadResult.message].filter(Boolean).join(" "),
      );
      setRecovery({
        assetId: asset.id,
        failedUploads: uploadResult.failed,
        failedDeletes: deleteResult.failed,
        message: partialMessage,
      });
      toast.error("Data aset sudah tersimpan, tetapi sebagian foto gagal diproses.");
      setPickedPhotos([]);
    } catch (error) {
      handleAssetError(error);
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  const submitForm = handleSubmit((values) => {
    if (submittingRef.current || recovery || createLocked) return;
    setQuotaBanner(null);
    setPhotoError(null);

    // Critical status changes (`retired`/`lost`, entering or leaving a terminal
    // state) go through ConfirmDialog before the PATCH/POST runs.
    if (
      needsTerminalStatusConfirmation(
        detail?.operational_status,
        values.operational_status,
      )
    ) {
      setPendingTerminalSubmit(values);
      return;
    }

    void persistAsset(values);
  });

  const confirmTerminalSubmit = async () => {
    const values = pendingTerminalSubmit;
    if (!values || busy) return;
    await persistAsset(values);
    setPendingTerminalSubmit(null);
  };

  const terminalConfirmCopy = pendingTerminalSubmit
    ? statusChangeConfirmCopy(
        detail?.operational_status ?? null,
        pendingTerminalSubmit.operational_status,
        detail?.asset_name,
      )
    : null;

  if (officePending) {
    return (
      <StateScreen>
        <LoadingState rows={4} label="Memuat kantor Anda" />
      </StateScreen>
    );
  }

  if (officeFailed) {
    return (
      <StateScreen>
        <ErrorState
          title="Gagal Memuat Kantor"
          message={getErrorMessage(
            officesQuery.error,
            "Kantor Anda gagal dimuat.",
          )}
          onRetry={() => void officesQuery.refetch()}
          retrying={officesQuery.isRefetching}
        />
      </StateScreen>
    );
  }

  if (officeMissing) {
    return (
      <PermissionState
        title="Kantor Belum Terhubung"
        message="Akun ini belum terhubung ke kantor aktif. Minta Company Admin menetapkan kantor sebelum menambah atau mengubah aset."
      />
    );
  }

  if (recovery) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.section,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[typography.h2, { color: colors.textPrimary }]}>
              Aset Sudah Tersimpan
            </Text>
            <FormMessage message={recovery.message} tone="info" />

            {recovery.failedUploads.length > 0 ? (
              <View style={styles.photoList}>
                <Text style={[typography.h3, { color: colors.textPrimary }]}>
                  Foto Gagal Diunggah
                </Text>
                {recovery.failedUploads.map((photo) => (
                  <View
                    key={photo.localId}
                    style={[
                      styles.photoRow,
                      {
                        backgroundColor: colors.surfaceAlt,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Image source={{ uri: photo.uri }} style={styles.thumbnail} />
                    <View style={styles.photoInfo}>
                      <Text
                        numberOfLines={1}
                        style={[typography.bodySm, { color: colors.textPrimary }]}
                      >
                        {photo.fileName}
                      </Text>
                      <Text
                        style={[typography.caption, { color: colors.textMuted }]}
                      >
                        {photo.mimeType} · {formatBytes(photo.fileSize)}
                      </Text>
                    </View>
                    <Button
                      label="Hapus"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onPress={() => removeRecoveryUpload(photo.localId)}
                    />
                  </View>
                ))}
              </View>
            ) : null}

            {recovery.failedDeletes.length > 0 ? (
              <View style={styles.photoList}>
                <Text style={[typography.h3, { color: colors.textPrimary }]}>
                  Foto Gagal Dihapus
                </Text>
                {recovery.failedDeletes.map((photo) => (
                  <View
                    key={photo.id}
                    style={[
                      styles.photoRow,
                      {
                        backgroundColor: colors.surfaceAlt,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.photoInfo}>
                      <Text
                        style={[typography.bodySm, { color: colors.textPrimary }]}
                      >
                        Foto aset
                      </Text>
                      <Text
                        style={[typography.caption, { color: colors.textMuted }]}
                      >
                        {photo.content_type} · {formatBytes(photo.file_size_bytes)}
                      </Text>
                    </View>
                    <Button
                      label="Abaikan"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onPress={() => removeRecoveryDelete(photo.id)}
                    />
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.actions}>
              <Button
                label="Coba Lagi"
                onPress={() => void retryRecovery()}
                loading={busy}
                disabled={
                  busy ||
                  (recovery.failedUploads.length === 0 &&
                    recovery.failedDeletes.length === 0)
                }
              />
              {!editing ? (
                <Button
                  label="Buka Form Edit"
                  variant="outline"
                  onPress={() =>
                    router.replace(`/(app)/assets/${recovery.assetId}/edit`)
                  }
                />
              ) : null}
              <Button
                label="Ke Daftar Aset"
                variant="ghost"
                onPress={() => router.replace("/(app)/(tabs)/assets")}
              />
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heading}>
          <Text style={[typography.h1, { color: colors.textPrimary }]}>
            {editing ? "Edit Aset" : "Tambah Aset"}
          </Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            {editing
              ? "Perbarui identitas, kondisi, status, penyusutan, dan foto aset."
              : "Catat aset tetap baru beserta kondisi, status operasional, dan fotonya."}
          </Text>
        </View>

        {quotaBanner ? (
          <EntitlementLockBanner
            title={quotaBanner.title}
            message={quotaBanner.message}
            actionLabel="Lihat Langganan"
            onAction={() => router.push("/(app)/subscription")}
          />
        ) : null}

        {createLocked ? (
          <EntitlementLockBanner
            title={lock.title}
            message={lock.message}
            actionLabel="Lihat Langganan"
            onAction={() => router.push("/(app)/subscription")}
          />
        ) : null}

        <View
          style={[
            styles.section,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Identitas Aset
          </Text>

          {canChooseOffice ? (
            officesQuery.isPending ? (
              <LoadingState rows={2} label="Memuat daftar kantor" />
            ) : officesQuery.isError ? (
              <ErrorState
                title="Gagal Memuat Kantor"
                message={getErrorMessage(
                  officesQuery.error,
                  "Daftar kantor gagal dimuat.",
                )}
                onRetry={() => void officesQuery.refetch()}
                retrying={officesQuery.isRefetching}
              />
            ) : activeOffices.length === 0 ? (
              <EntitlementLockBanner
                tone="permission"
                title="Belum Ada Kantor Aktif"
                message="Minta Company Owner atau Company Admin mengaktifkan kantor sebelum menambah aset."
              />
            ) : (
              <Controller
                control={control}
                name="home_office_id"
                render={({ field }) => (
                  <ChoiceChips
                    label="Kantor Pemilik *"
                    options={officeOptions}
                    value={field.value || null}
                    onChange={field.onChange}
                    error={errors.home_office_id?.message}
                    disabled={busy}
                  />
                )}
              />
            )
          ) : (
            <TextField
              label="Kantor Pemilik"
              value={
                editing
                  ? detail?.home_office_name ?? ""
                  : pinnedOfficeName || "Kantor Anda"
              }
              editable={false}
              hint={
                role === "inventory_manager"
                  ? "Aset otomatis tercatat pada kantor Anda."
                  : "Kantor pemilik mengikuti akun Anda."
              }
            />
          )}

          {categoriesQuery.isPending ? (
            <LoadingState rows={2} label="Memuat kategori aset" />
          ) : categoriesQuery.isError ? (
            <ErrorState
              title="Gagal Memuat Kategori"
              message={getErrorMessage(
                categoriesQuery.error,
                "Daftar kategori aset gagal dimuat.",
              )}
              onRetry={() => void categoriesQuery.refetch()}
              retrying={categoriesQuery.isRefetching}
            />
          ) : categoryOptions.length === 0 ? (
            <EntitlementLockBanner
              tone="permission"
              title="Belum Ada Kategori Aktif"
              message="Minta Company Owner atau Company Admin menambahkan kategori aset terlebih dahulu."
            />
          ) : (
            <Controller
              control={control}
              name="category_id"
              render={({ field }) => (
                <ChoiceChips
                  label="Kategori Aset *"
                  options={categoryOptions}
                  value={field.value || null}
                  onChange={field.onChange}
                  error={errors.category_id?.message}
                  disabled={busy}
                />
              )}
            />
          )}

          <Controller
            control={control}
            name="asset_code"
            render={({ field }) => (
              <TextField
                label={editing ? "Kode Aset" : "Kode Aset (opsional)"}
                required={editing}
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={errors.asset_code?.message}
                placeholder={
                  editing ? "AST-JKT-0001" : "Kosongkan untuk dibuat otomatis"
                }
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!busy}
              />
            )}
          />

          <Controller
            control={control}
            name="asset_name"
            render={({ field }) => (
              <TextField
                label="Nama Aset"
                required
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={errors.asset_name?.message}
                placeholder="Laptop Operasional"
                autoCapitalize="words"
                editable={!busy}
              />
            )}
          />

          <Controller
            control={control}
            name="brand"
            render={({ field }) => (
              <TextField
                label="Merek"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={errors.brand?.message}
                placeholder="Lenovo"
                autoCapitalize="words"
                editable={!busy}
              />
            )}
          />

          <Controller
            control={control}
            name="model"
            render={({ field }) => (
              <TextField
                label="Model"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={errors.model?.message}
                placeholder="ThinkPad T14"
                autoCapitalize="words"
                editable={!busy}
              />
            )}
          />

          <Controller
            control={control}
            name="serial_number"
            render={({ field }) => (
              <TextField
                label="Nomor Seri"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={errors.serial_number?.message}
                placeholder="SN-123456"
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!busy}
              />
            )}
          />

          <Controller
            control={control}
            name="description"
            render={({ field }) => (
              <TextField
                label="Deskripsi"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={errors.description?.message}
                placeholder="Catatan tambahan tentang aset"
                multiline
                numberOfLines={3}
                inputStyle={styles.multiline}
                editable={!busy}
              />
            )}
          />
        </View>

        <View
          style={[
            styles.section,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Kondisi & Status
          </Text>

          <Controller
            control={control}
            name="condition"
            render={({ field }) => (
              <ChoiceChips
                label="Kondisi Fisik *"
                options={conditionOptions}
                value={field.value}
                onChange={(value) => {
                  field.onChange(value);
                  const nextStatus = normalizeStatusForCondition(
                    value,
                    operationalStatus,
                  );
                  if (nextStatus !== operationalStatus) {
                    setValue("operational_status", nextStatus, {
                      shouldValidate: true,
                      shouldDirty: true,
                    });
                  }
                }}
                error={errors.condition?.message}
                disabled={busy || statusLocked}
              />
            )}
          />

          <Controller
            control={control}
            name="operational_status"
            render={({ field }) => (
              <ChoiceChips
                label="Status Operasional *"
                options={statusOptions}
                value={field.value}
                onChange={field.onChange}
                error={errors.operational_status?.message}
                disabled={busy || statusLocked}
              />
            )}
          />

          {statusLocked ? (
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              Aset berstatus terminal hanya dapat diubah kondisi atau statusnya
              oleh Office Admin, Company Admin, atau Company Owner. Atribut lain
              tetap dapat diperbarui.
            </Text>
          ) : null}
        </View>

        <View
          style={[
            styles.section,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[typography.h3, { color: colors.textPrimary }]}>
            Penyusutan
          </Text>

          <Controller
            control={control}
            name="is_depreciable"
            render={({ field }) => (
              <ChoiceChips
                label="Perlakuan Penyusutan *"
                options={DEPRECIATION_OPTIONS}
                value={field.value ? "true" : "false"}
                onChange={(value) => {
                  const next = value === "true";
                  field.onChange(next);
                  if (!next) {
                    setValue("purchase_date", "");
                    setValue("purchase_price", "");
                    setValue("residual_value", "0");
                    setValue("useful_life_months", "");
                    setValue("depreciation_start_date", "");
                  }
                }}
                disabled={busy}
              />
            )}
          />

          {isDepreciable ? (
            <>
              <Controller
                control={control}
                name="purchase_date"
                render={({ field }) => (
                  <TextField
                    label="Tanggal Perolehan"
                    required
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    error={errors.purchase_date?.message}
                    placeholder="YYYY-MM-DD"
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!busy}
                  />
                )}
              />

              <Controller
                control={control}
                name="purchase_price"
                render={({ field }) => (
                  <TextField
                    label="Harga Perolehan"
                    required
                    value={field.value}
                    onChangeText={(text) => field.onChange(text.replace(/\D/g, ""))}
                    onBlur={field.onBlur}
                    error={errors.purchase_price?.message}
                    placeholder="15000000"
                    keyboardType="number-pad"
                    inputMode="numeric"
                    hint="Angka rupiah tanpa titik atau koma."
                    editable={!busy}
                  />
                )}
              />

              <Controller
                control={control}
                name="residual_value"
                render={({ field }) => (
                  <TextField
                    label="Nilai Residu"
                    value={field.value}
                    onChangeText={(text) => field.onChange(text.replace(/\D/g, ""))}
                    onBlur={field.onBlur}
                    error={errors.residual_value?.message}
                    placeholder="0"
                    keyboardType="number-pad"
                    inputMode="numeric"
                    hint="Tidak boleh melebihi harga perolehan."
                    editable={!busy}
                  />
                )}
              />

              <Controller
                control={control}
                name="useful_life_months"
                render={({ field }) => (
                  <TextField
                    label="Umur Ekonomis (bulan)"
                    required
                    value={field.value}
                    onChangeText={(text) => field.onChange(text.replace(/\D/g, ""))}
                    onBlur={field.onBlur}
                    error={errors.useful_life_months?.message}
                    placeholder="48"
                    keyboardType="number-pad"
                    inputMode="numeric"
                    editable={!busy}
                  />
                )}
              />

              <Controller
                control={control}
                name="depreciation_start_date"
                render={({ field }) => (
                  <TextField
                    label="Tanggal Mulai Penyusutan"
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    error={errors.depreciation_start_date?.message}
                    placeholder="YYYY-MM-DD"
                    autoCapitalize="none"
                    autoCorrect={false}
                    hint="Opsional."
                    editable={!busy}
                  />
                )}
              />
            </>
          ) : (
            <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
              Aset tidak disusutkan. Nilai buku mengikuti harga perolehan bila
              diisi; data penyusutan lain tidak dikirim.
            </Text>
          )}

          <Controller
            control={control}
            name="warranty_expiration"
            render={({ field }) => (
              <TextField
                label="Kedaluwarsa Garansi"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={errors.warranty_expiration?.message}
                placeholder="YYYY-MM-DD"
                autoCapitalize="none"
                autoCorrect={false}
                hint="Opsional."
                editable={!busy}
              />
            )}
          />
        </View>

        <View
          style={[
            styles.section,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.sectionHeader}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              Foto Aset
            </Text>
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              {totalPhotoCount}/{ASSET_PHOTO_MAX_COUNT} foto
            </Text>
          </View>

          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            Maksimal 5 foto, masing-masing maksimal 5 MB (JPEG, PNG, atau WebP).
          </Text>

          {photoError ? <FormMessage message={photoError} /> : null}

          {existingPhotos.length > 0 ? (
            <View style={styles.photoList}>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Foto tersimpan
              </Text>
              {existingPhotos.map((photo) => (
                <View
                  key={photo.id}
                  style={[
                    styles.photoRow,
                    {
                      backgroundColor: colors.surfaceAlt,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Image source={{ uri: photo.url }} style={styles.thumbnail} />
                  <View style={styles.photoInfo}>
                    <Text
                      style={[typography.bodySm, { color: colors.textPrimary }]}
                    >
                      Foto aset
                    </Text>
                    <Text
                      style={[typography.caption, { color: colors.textMuted }]}
                    >
                      {photo.content_type} · {formatBytes(photo.file_size_bytes)}
                    </Text>
                  </View>
                  <Button
                    label="Hapus"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onPress={() => removeExistingPhoto(photo.id)}
                  />
                </View>
              ))}
            </View>
          ) : null}

          {pickedPhotos.length > 0 ? (
            <View style={styles.photoList}>
              <Text style={[typography.caption, { color: colors.textMuted }]}>
                Siap diunggah
              </Text>
              {pickedPhotos.map((photo) => (
                <View
                  key={photo.localId}
                  style={[
                    styles.photoRow,
                    {
                      backgroundColor: colors.surfaceAlt,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Image source={{ uri: photo.uri }} style={styles.thumbnail} />
                  <View style={styles.photoInfo}>
                    <Text
                      numberOfLines={1}
                      style={[typography.bodySm, { color: colors.textPrimary }]}
                    >
                      {photo.fileName}
                    </Text>
                    <Text
                      style={[typography.caption, { color: colors.textMuted }]}
                    >
                      {photo.mimeType} · {formatBytes(photo.fileSize)}
                    </Text>
                  </View>
                  <Button
                    label="Hapus"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onPress={() => removePickedPhoto(photo.localId)}
                  />
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.photoActions}>
            <Button
              label="Ambil Foto"
              variant="outline"
              size="sm"
              disabled={busy || photoLimitReached}
              onPress={() => void pickPhotos("camera")}
            />
            <Button
              label="Pilih dari Galeri"
              variant="outline"
              size="sm"
              disabled={busy || photoLimitReached}
              onPress={() => void pickPhotos("library")}
            />
          </View>

          {photoLimitReached ? (
            <Text style={[typography.bodySm, { color: colors.textMuted }]}>
              Batas 5 foto tercapai. Hapus salah satu foto untuk menambah yang
              baru.
            </Text>
          ) : null}

          {editing ? (
            <Text style={[typography.bodySm, { color: colors.textMuted }]}>
              Foto yang ditandai Hapus akan dihapus saat Anda menyimpan
              perubahan.
            </Text>
          ) : null}
        </View>

        <Button
          label={editing ? "Simpan Perubahan" : "Tambah Aset"}
          onPress={() => void submitForm()}
          loading={busy || formSubmitting}
          disabled={
            busy || formSubmitting || createLocked || categoriesUnavailable
          }
          fullWidth
        />
      </ScrollView>

      {terminalConfirmCopy ? (
        <ConfirmDialog
          visible={pendingTerminalSubmit !== null}
          title={terminalConfirmCopy.title}
          message={terminalConfirmCopy.message}
          confirmLabel={terminalConfirmCopy.confirmLabel}
          destructive={terminalConfirmCopy.destructive}
          loading={busy}
          onConfirm={() => void confirmTerminalSubmit()}
          onCancel={() => {
            if (!busy) setPendingTerminalSubmit(null);
          }}
        />
      ) : null}
    </KeyboardAvoidingView>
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
  section: {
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
  multiline: {
    minHeight: 88,
    textAlignVertical: "top",
  },
  photoList: {
    gap: spacing.sm,
  },
  photoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  thumbnail: {
    width: 52,
    height: 52,
    borderRadius: radii.sm,
    backgroundColor: "#E2E8F0",
  },
  photoInfo: {
    flex: 1,
    gap: 2,
  },
  photoActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
});
