import { useLocalSearchParams } from "expo-router";

import { BorrowingReceiveScreen } from "@/components/borrowings/borrowing-receive-screen";

/**
 * Confirm Receive via QR scan route (module 08, task 3.3).
 */
export default function BorrowingReceiveRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return <BorrowingReceiveScreen borrowingId={id} />;
}
