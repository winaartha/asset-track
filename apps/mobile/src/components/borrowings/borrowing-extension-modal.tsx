import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { StyleSheet } from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import { TextField } from "@/components/ui";
import { todayIsoDate } from "@/lib/borrowing-format";
import { formatDate } from "@/lib/subscription-format";
import {
  BORROWING_REASON_MAX_LENGTH,
  createBorrowingExtensionSchema,
  type BorrowingExtensionValues,
} from "@/lib/validation/borrowing";

import { BorrowingFormModal } from "./borrowing-form-modal";

type Props = {
  visible: boolean;
  currentExpectedReturnDate: string;
  loading: boolean;
  error: string | null;
  onSubmit: (values: BorrowingExtensionValues) => void;
  onCancel: () => void;
};

/**
 * Request Extension (task 3.3): new later return date plus a reason.
 */
export function BorrowingExtensionModal({
  visible,
  currentExpectedReturnDate,
  loading,
  error,
  onSubmit,
  onCancel,
}: Props) {
  const schema = useMemo(
    () =>
      createBorrowingExtensionSchema(currentExpectedReturnDate, todayIsoDate()),
    [currentExpectedReturnDate],
  );

  const {
    control,
    formState: { errors },
    handleSubmit,
    reset,
  } = useForm<BorrowingExtensionValues>({
    resolver: zodResolver(schema),
    defaultValues: { new_expected_return_date: "", reason: "" },
    mode: "onTouched",
  });

  useEffect(() => {
    if (visible) reset({ new_expected_return_date: "", reason: "" });
  }, [visible, reset]);

  return (
    <BorrowingFormModal
      visible={visible}
      title="Ajukan Perpanjangan"
      description={`Tanggal kembali saat ini ${formatDate(currentExpectedReturnDate)}. Perpanjangan berlaku setelah disetujui kantor asal.`}
      submitLabel="Kirim Permintaan"
      loading={loading}
      onSubmit={() => void handleSubmit(onSubmit)()}
      onCancel={onCancel}
    >
      <Controller
        control={control}
        name="new_expected_return_date"
        render={({ field }) => (
          <TextField
            label="Tanggal kembali baru"
            required
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.new_expected_return_date?.message}
            placeholder="YYYY-MM-DD"
            hint="Harus setelah tanggal kembali saat ini."
            keyboardType="numbers-and-punctuation"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={10}
            editable={!loading}
          />
        )}
      />
      <Controller
        control={control}
        name="reason"
        render={({ field }) => (
          <TextField
            label="Alasan perpanjangan"
            required
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.reason?.message}
            placeholder="Contoh: proyek audit diperpanjang satu minggu"
            multiline
            numberOfLines={3}
            maxLength={BORROWING_REASON_MAX_LENGTH}
            inputStyle={styles.multiline}
            editable={!loading}
          />
        )}
      />
      {error ? <FormMessage message={error} /> : null}
    </BorrowingFormModal>
  );
}

const styles = StyleSheet.create({
  multiline: {
    minHeight: 88,
    textAlignVertical: "top",
  },
});
