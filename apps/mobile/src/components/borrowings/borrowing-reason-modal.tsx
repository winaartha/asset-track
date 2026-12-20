import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { StyleSheet } from "react-native";

import { FormMessage } from "@/components/auth/form-message";
import { TextField } from "@/components/ui";
import {
  BORROWING_REASON_MAX_LENGTH,
  borrowingReasonSchema,
  type BorrowingReasonValues,
} from "@/lib/validation/borrowing";

import { BorrowingFormModal } from "./borrowing-form-modal";

type Props = {
  visible: boolean;
  title: string;
  description: string;
  submitLabel: string;
  loading: boolean;
  error: string | null;
  onSubmit: (reason: string) => void;
  onCancel: () => void;
};

/**
 * Reject / Cancel dialog (task 3.3): both are critical, irreversible steps,
 * so the user confirms them here together with the mandatory reason that the
 * API stores and notifies to the other office.
 */
export function BorrowingReasonModal({
  visible,
  title,
  description,
  submitLabel,
  loading,
  error,
  onSubmit,
  onCancel,
}: Props) {
  const {
    control,
    formState: { errors },
    handleSubmit,
    reset,
  } = useForm<BorrowingReasonValues>({
    resolver: zodResolver(borrowingReasonSchema),
    defaultValues: { reason: "" },
    mode: "onTouched",
  });

  useEffect(() => {
    if (visible) reset({ reason: "" });
  }, [visible, reset]);

  return (
    <BorrowingFormModal
      visible={visible}
      title={title}
      description={description}
      submitLabel={submitLabel}
      destructive
      loading={loading}
      onSubmit={() => void handleSubmit((values) => onSubmit(values.reason))()}
      onCancel={onCancel}
    >
      <Controller
        control={control}
        name="reason"
        render={({ field }) => (
          <TextField
            label="Alasan"
            required
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={errors.reason?.message}
            placeholder="Tuliskan alasan yang akan diterima kantor lain"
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
