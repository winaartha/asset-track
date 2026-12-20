import { useLocalSearchParams } from "expo-router";

import { AssetDetailScreen } from "@/components/assets/asset-detail-screen";

/** Also reached via the `assettrack://assets/<uuid>` deep link. */
export default function AssetDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return <AssetDetailScreen assetId={id} />;
}
