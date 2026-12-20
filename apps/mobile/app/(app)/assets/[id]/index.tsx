import { useLocalSearchParams } from "expo-router";

import { AssetDetailScreen } from "@/components/assets/asset-detail-screen";

/** Asset Detail route (module 06, task 3.3), also reached via `assettrack://assets/<uuid>`. */
export default function AssetDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return <AssetDetailScreen assetId={id} />;
}
