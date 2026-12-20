import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";

import { FormMessage } from "@/components/auth/form-message";
import { Button } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import {
  ASSET_QR_MIME_TYPE,
  assetQrFileName,
  generateAssetQrSvg,
} from "@/lib/asset-detail";
import { getErrorMessage } from "@/lib/error-message";
import { radii, spacing, typography } from "@/theme/tokens";

type Props = {
  payload: string;
  assetId: string;
  assetCode?: string | null;
  assetName?: string | null;
};

async function writeSvgFile(
  directory: typeof Paths.document | typeof Paths.cache,
  fileName: string,
  svg: string,
): Promise<File> {
  const file = new File(directory, fileName);
  if (file.exists) file.delete();
  file.create({ overwrite: true });
  await file.write(svg);
  return file;
}

function downloadOnWeb(svg: string, fileName: string): void {
  if (typeof document === "undefined") {
    throw new Error("Browser tidak mendukung unduhan file.");
  }
  const blob = new Blob([svg], { type: `${ASSET_QR_MIME_TYPE};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * QR Code preview for `qr_payload` (module 06, task 3.3).
 *
 * The SVG is rendered through `react-native-svg` so no DOM canvas is needed.
 * "Simpan" writes the SVG to app storage on native (or downloads it on web),
 * and "Bagikan" opens the native share sheet with the SVG file. `expo-media-library`
 * is not installed, so saving does not claim to place the file in the gallery.
 */
export function AssetQrCard({
  payload,
  assetId,
  assetCode,
  assetName,
}: Props) {
  const { colors } = useTheme();
  const [svg, setSvg] = useState<string | null>(null);
  const [generating, setGenerating] = useState(true);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const fileName = assetQrFileName({ id: assetId, asset_code: assetCode });
  const busy = generating || saving || sharing || !svg;

  useEffect(() => {
    let cancelled = false;
    setGenerating(true);
    setGenerationError(null);
    setError(null);
    setSuccessMessage(null);

    generateAssetQrSvg(payload)
      .then((result) => {
        if (cancelled) return;
        setSvg(result);
        setGenerating(false);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setSvg(null);
        setGenerationError(getErrorMessage(cause, "QR Code gagal dibuat."));
        setGenerating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [payload]);

  const saveImage = async (): Promise<void> => {
    if (!svg || busy) return;
    setSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      if (Platform.OS === "web") {
        downloadOnWeb(svg, fileName);
        setSuccessMessage(`Gambar QR diunduh sebagai ${fileName}.`);
        return;
      }

      const file = await writeSvgFile(Paths.document, fileName, svg);
      setSuccessMessage(
        `Gambar QR disimpan di penyimpanan aplikasi sebagai ${fileName} (bukan galeri foto): ${file.uri}`,
      );
    } catch (cause) {
      setError(getErrorMessage(cause, "Gambar QR gagal disimpan."));
    } finally {
      setSaving(false);
    }
  };

  const shareImage = async (): Promise<void> => {
    if (!svg || busy) return;
    setSharing(true);
    setError(null);
    setSuccessMessage(null);

    try {
      if (Platform.OS === "web") {
        downloadOnWeb(svg, fileName);
        setSuccessMessage(
          `Lembar berbagi tidak tersedia di web; gambar QR diunduh sebagai ${fileName}.`,
        );
        return;
      }

      const available = await Sharing.isAvailableAsync();
      if (!available) {
        setError(
          "Berbagi tidak tersedia di perangkat ini. Gunakan tombol Simpan Gambar.",
        );
        return;
      }

      const file = await writeSvgFile(Paths.cache, fileName, svg);
      await Sharing.shareAsync(file.uri, {
        mimeType: ASSET_QR_MIME_TYPE,
        UTI: "public.svg-image",
        dialogTitle: `Bagikan QR ${assetName?.trim() || "aset"}`,
      });
    } catch (cause) {
      setError(getErrorMessage(cause, "Gambar QR gagal dibagikan."));
    } finally {
      setSharing(false);
    }
  };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Text style={[typography.h3, { color: colors.textPrimary }]}>
        QR Code Aset
      </Text>
      <Text style={[typography.bodySm, { color: colors.textSecondary }]}>
        Pindai kode ini untuk membuka detail aset di AssetTrack.
      </Text>

      <View style={styles.previewWrap}>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={`QR Code aset ${assetName?.trim() || assetId} dengan payload ${payload}`}
          style={[styles.preview, { borderColor: colors.border }]}
        >
          {svg ? (
            <SvgXml xml={svg} width={220} height={220} />
          ) : (
            <Text style={[typography.bodySm, { color: "#475569" }]}>
              {generating ? "Membuat QR Code…" : "QR Code tidak tersedia"}
            </Text>
          )}
        </View>
      </View>

      <Text
        selectable
        style={[
          typography.mono,
          styles.payload,
          { color: colors.textSecondary },
        ]}
      >
        {payload}
      </Text>

      {generationError ? <FormMessage message={generationError} /> : null}
      {error ? <FormMessage message={error} /> : null}
      {successMessage ? (
        <FormMessage tone="success" message={successMessage} />
      ) : null}

      <View style={styles.actions}>
        <Button
          label="Simpan Gambar"
          variant="primary"
          size="sm"
          disabled={busy}
          loading={saving}
          onPress={() => void saveImage()}
        />
        <Button
          label="Bagikan Gambar"
          variant="outline"
          size="sm"
          disabled={busy}
          loading={sharing}
          onPress={() => void shareImage()}
        />
      </View>

      <Text style={[typography.caption, { color: colors.textMuted }]}>
        Format SVG. Di perangkat, Simpan menulis ke penyimpanan aplikasi
        (bukan galeri foto) dan Bagikan membuka lembar berbagi.
      </Text>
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
  previewWrap: {
    alignItems: "center",
  },
  preview: {
    width: 244,
    height: 244,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
    borderWidth: 1,
    backgroundColor: "#FFFFFF",
    padding: spacing.sm,
  },
  payload: {
    textAlign: "center",
    fontSize: 11.5,
    lineHeight: 16,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
});
