import { useLocalSearchParams } from "expo-router";

import { BorrowingDetailScreen } from "@/components/borrowings/borrowing-detail-screen";

/**
 * Borrowing Detail & workflow actions route (module 08, task 3.3).
 */
export default function BorrowingDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return <BorrowingDetailScreen borrowingId={id} />;
}
