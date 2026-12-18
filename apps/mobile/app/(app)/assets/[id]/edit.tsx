import { useLocalSearchParams } from "expo-router";

import { AssetFormScreen } from "@/components/assets/asset-form-screen";

/** Edit Asset route (module 06, task 3.2). */
export default function EditAssetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return <AssetFormScreen mode="edit" assetId={id} />;
}
