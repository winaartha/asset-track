import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  EntitlementLockBanner,
  ErrorState,
  LoadingState,
  TextField,
} from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import type { AssetCategoryResponse } from "@/lib/api";
import { getErrorMessage } from "@/lib/error-message";
import type { Role } from "@/lib/session";
import {
  createAssetCategory,
  deleteAssetCategory,
  getCompanyProfile,
  listAssetCategories,
  updateAssetCategory,
  updateCompanyProfile,
} from "@/lib/company-service";
import { canManageCompany } from "@/lib/menu-access";
import {
  assetCategorySchema,
  companyProfileSchema,
  type AssetCategoryFormValues,
  type CompanyProfileFormValues,
} from "@/lib/validation/company";
import { useSession } from "@/store/auth";
import { radii, spacing, typography } from "@/theme/tokens";

const EMPTY_PROFILE: CompanyProfileFormValues = {
  name: "",
  phone: "",
  address: "",
};

const EMPTY_CATEGORY: AssetCategoryFormValues = {
  name: "",
  description: "",
};

function categoryToForm(category: AssetCategoryResponse): AssetCategoryFormValues {
  return {
    name: category.name,
    description: category.description ?? "",
  };
}

export default function CompanyScreen() {
  const session = useSession();
  if (!session) return null;

  return (
    <CompanyManagementScreen
      companyId={session.companyId}
      role={session.role}
      userId={session.user.id}
    />
  );
}

function CompanyManagementScreen({
  companyId,
  role,
  userId,
}: {
  companyId: string | null;
  role: Role;
  userId: string;
}) {
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const canManage = canManageCompany(role);
  const hasCompanyScope = Boolean(companyId);
  const companyKey = ["company", companyId] as const;
  const categoriesKey = ["company", companyId, "categories"] as const;

  const companyQuery = useQuery({
    queryKey: companyKey,
    queryFn: getCompanyProfile,
    enabled: canManage && hasCompanyScope,
  });
  const categoriesQuery = useQuery({
    queryKey: categoriesKey,
    queryFn: listAssetCategories,
    enabled: canManage && hasCompanyScope,
  });

  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [categoryFormOpen, setCategoryFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<AssetCategoryResponse | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AssetCategoryResponse | null>(null);

  const profileForm = useForm<CompanyProfileFormValues>({
    resolver: zodResolver(companyProfileSchema),
    defaultValues: EMPTY_PROFILE,
    mode: "onTouched",
  });
  const categoryForm = useForm<AssetCategoryFormValues>({
    resolver: zodResolver(assetCategorySchema),
    defaultValues: EMPTY_CATEGORY,
    mode: "onTouched",
  });
  const { errors: profileErrors, isDirty: profileIsDirty } = profileForm.formState;

  useEffect(() => {
    if (!companyQuery.data || profileIsDirty) return;
    profileForm.reset({
      name: companyQuery.data.name,
      phone: companyQuery.data.phone ?? "",
      address: companyQuery.data.address ?? "",
    });
  }, [companyQuery.data, profileIsDirty, profileForm.reset]);

  const profileMutation = useMutation({
    mutationFn: updateCompanyProfile,
    onSuccess: async (company) => {
      queryClient.setQueryData(companyKey, company);
      profileForm.reset({
        name: company.name,
        phone: company.phone ?? "",
        address: company.address ?? "",
      });
      setProfileError(null);
      setProfileSaved(true);
      await queryClient.invalidateQueries({ queryKey: ["auth", "me", userId] });
    },
    onError: (error: unknown) => {
      setProfileSaved(false);
      setProfileError(getErrorMessage(error, "Profil perusahaan gagal disimpan."));
    },
  });

  const categoryMutation = useMutation({
    mutationFn: ({
      categoryId,
      values,
    }: {
      categoryId: string | null;
      values: AssetCategoryFormValues;
    }) => {
      const body = {
        name: values.name,
        description: values.description || null,
      };
      return categoryId
        ? updateAssetCategory(categoryId, body)
        : createAssetCategory(body);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: categoriesKey });
      categoryForm.reset(EMPTY_CATEGORY);
      setCategoryFormOpen(false);
      setEditingCategory(null);
      setCategoryError(null);
    },
    onError: (error: unknown) => {
      setCategoryError(getErrorMessage(error, "Kategori gagal disimpan."));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteAssetCategory,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: categoriesKey });
      setPendingDelete(null);
      setCategoryError(null);
    },
    onError: (error: unknown) => {
      setPendingDelete(null);
      setCategoryError(getErrorMessage(error, "Kategori gagal dinonaktifkan."));
    },
  });

  const saveProfile = profileForm.handleSubmit((values) => {
    setProfileError(null);
    setProfileSaved(false);
    return profileMutation.mutateAsync({
      name: values.name,
      phone: values.phone || null,
      address: values.address || null,
    });
  });

  const beginCreateCategory = () => {
    categoryForm.reset(EMPTY_CATEGORY);
    setEditingCategory(null);
    setCategoryError(null);
    setCategoryFormOpen(true);
  };

  const beginEditCategory = (category: AssetCategoryResponse) => {
    categoryForm.reset(categoryToForm(category));
    setEditingCategory(category);
    setCategoryError(null);
    setCategoryFormOpen(true);
  };

  const saveCategory = categoryForm.handleSubmit((values) => {
    setCategoryError(null);
    return categoryMutation.mutateAsync({
      categoryId: editingCategory?.id ?? null,
      values,
    });
  });

  if (!canManage || !hasCompanyScope) {
    return (
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
      >
        <EntitlementLockBanner
          tone="permission"
          title="Manajemen Perusahaan Terkunci"
          message={
            canManage
              ? "Akun ini tidak terhubung ke perusahaan."
              : "Hanya Company Owner dan Company Admin yang dapat mengelola profil serta kategori aset."
          }
          actionLabel="Kembali"
          onAction={() => router.back()}
        />
      </ScrollView>
    );
  }

  const loading = companyQuery.isLoading || categoriesQuery.isLoading;
  if (loading) {
    return (
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
      >
        <LoadingState rows={2} label="Memuat profil perusahaan dan kategori aset" />
      </ScrollView>
    );
  }

  const loadError =
    (companyQuery.isError && !companyQuery.data && companyQuery.error) ||
    (categoriesQuery.isError && !categoriesQuery.data && categoriesQuery.error);
  if (loadError || !companyQuery.data || !categoriesQuery.data) {
    return (
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
      >
        <ErrorState
          title="Data perusahaan gagal dimuat"
          message={getErrorMessage(loadError, "Profil perusahaan belum dapat ditampilkan.")}
          onRetry={() => {
            void Promise.all([companyQuery.refetch(), categoriesQuery.refetch()]);
          }}
          retrying={companyQuery.isFetching || categoriesQuery.isFetching}
        />
      </ScrollView>
    );
  }

  const company = companyQuery.data;
  const categories = categoriesQuery.data;

  return (
    <>
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heading}>
          <Text style={[typography.h1, { color: colors.textPrimary }]}>Profil Perusahaan</Text>
          <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
            Perbarui identitas dan informasi kontak perusahaan.
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.cardHeading}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>Identitas Perusahaan</Text>
            <Text style={[typography.caption, { color: colors.textMuted }]}>
              Email terdaftar: {company.email}
            </Text>
          </View>

          <Controller
            control={profileForm.control}
            name="name"
            render={({ field }) => (
              <TextField
                label="Nama Perusahaan"
                required
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={profileErrors.name?.message}
                placeholder="Masukkan nama perusahaan"
                maxLength={160}
                returnKeyType="next"
              />
            )}
          />

          <Controller
            control={profileForm.control}
            name="phone"
            render={({ field }) => (
              <TextField
                label="Telepon Kontak"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={profileErrors.phone?.message}
                placeholder="Contoh: 021-555-0101"
                keyboardType="phone-pad"
                maxLength={32}
              />
            )}
          />

          <Controller
            control={profileForm.control}
            name="address"
            render={({ field }) => (
              <TextField
                label="Alamat"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={profileErrors.address?.message}
                placeholder="Alamat perusahaan"
                multiline
                inputStyle={styles.multiline}
              />
            )}
          />

          {profileError ? <FormMessage message={profileError} /> : null}
          {profileSaved ? (
            <FormMessage tone="success" message="Profil perusahaan berhasil disimpan." />
          ) : null}

          <Button
            label="Simpan Profil"
            onPress={() => void saveProfile()}
            loading={profileMutation.isPending}
            disabled={profileMutation.isPending}
            fullWidth
          />
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.sectionHeading}>
            <View style={styles.cardHeading}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>Kategori Aset</Text>
              <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                Kategori tersedia untuk aset di seluruh kantor perusahaan.
              </Text>
            </View>
            {!categoryFormOpen ? (
              <Button
                label="Tambah Kategori"
                variant="outline"
                size="sm"
                onPress={beginCreateCategory}
              />
            ) : null}
          </View>

          {categoryError ? <FormMessage message={categoryError} /> : null}

          {categories.length === 0 ? (
            <EmptyState
              icon="🏷️"
              title="Belum ada kategori aset"
              description="Tambahkan kategori agar aset perusahaan mudah dikelompokkan."
            />
          ) : (
            <View style={styles.categoryList}>
              {categories.map((category) => (
                <View
                  key={category.id}
                  style={[
                    styles.categoryCard,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.categoryCopy}>
                    <View style={styles.categoryTitleRow}>
                      <Text style={[typography.body, styles.categoryName, { color: colors.textPrimary }]}>
                        {category.name}
                      </Text>
                      {!category.is_active ? (
                        <Text style={[typography.caption, { color: colors.textMuted }]}>
                          Nonaktif
                        </Text>
                      ) : null}
                    </View>
                    {category.description ? (
                      <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
                        {category.description}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.categoryActions}>
                    <Button
                      label="Edit"
                      variant="outline"
                      size="sm"
                      onPress={() => beginEditCategory(category)}
                      disabled={categoryMutation.isPending || deleteMutation.isPending}
                    />
                    {category.is_active ? (
                      <Button
                        label="Hapus"
                        variant="danger"
                        size="sm"
                        onPress={() => setPendingDelete(category)}
                        disabled={categoryMutation.isPending || deleteMutation.isPending}
                      />
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          )}

          {categoryFormOpen ? (
            <View style={[styles.categoryForm, { borderColor: colors.border }]}>
              <Text style={[typography.h3, { color: colors.textPrimary }]}>
                {editingCategory ? "Edit Kategori" : "Tambah Kategori"}
              </Text>
              <Controller
                control={categoryForm.control}
                name="name"
                render={({ field }) => (
                  <TextField
                    label="Nama Kategori"
                    required
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    error={categoryForm.formState.errors.name?.message}
                    placeholder="Contoh: Peralatan Produksi"
                    maxLength={120}
                  />
                )}
              />
              <Controller
                control={categoryForm.control}
                name="description"
                render={({ field }) => (
                  <TextField
                    label="Deskripsi"
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    error={categoryForm.formState.errors.description?.message}
                    placeholder="Keterangan singkat (opsional)"
                    multiline
                    maxLength={1000}
                    inputStyle={styles.multiline}
                  />
                )}
              />
              <View style={styles.formActions}>
                <Button
                  label="Batal"
                  variant="outline"
                  size="sm"
                  onPress={() => {
                    setCategoryFormOpen(false);
                    setEditingCategory(null);
                    setCategoryError(null);
                  }}
                  disabled={categoryMutation.isPending}
                />
                <Button
                  label={editingCategory ? "Simpan Perubahan" : "Simpan Kategori"}
                  variant="soft"
                  size="sm"
                  onPress={() => void saveCategory()}
                  loading={categoryMutation.isPending}
                  disabled={categoryMutation.isPending}
                />
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <ConfirmDialog
        visible={pendingDelete !== null}
        title="Nonaktifkan kategori?"
        message={
          pendingDelete
            ? `Kategori “${pendingDelete.name}” tidak akan tersedia untuk aset baru. Kategori yang masih digunakan aset aktif tidak dapat dihapus.`
            : ""
        }
        confirmLabel="Ya, Nonaktifkan"
        destructive
        loading={deleteMutation.isPending}
        onCancel={() => {
          if (!deleteMutation.isPending) setPendingDelete(null);
        }}
        onConfirm={() => {
          if (pendingDelete) deleteMutation.mutate(pendingDelete.id);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  heading: {
    gap: spacing.xs,
  },
  card: {
    gap: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  cardHeading: {
    gap: spacing.xs,
  },
  sectionHeading: {
    gap: spacing.md,
    alignItems: "flex-start",
  },
  multiline: {
    minHeight: 88,
    textAlignVertical: "top",
  },
  categoryList: {
    gap: spacing.sm,
  },
  categoryCard: {
    gap: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  categoryCopy: {
    gap: spacing.xs,
  },
  categoryTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  categoryName: {
    flex: 1,
    fontWeight: "600",
  },
  categoryActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  categoryForm: {
    gap: spacing.md,
    borderTopWidth: 1,
    paddingTop: spacing.lg,
  },
  formActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
});
