import { useLocalSearchParams } from "expo-router";

import { AssetFormScreen } from "@/components/assets/asset-form-screen";

export default function EditAssetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return <AssetFormScreen mode="edit" assetId={id} />;
}
