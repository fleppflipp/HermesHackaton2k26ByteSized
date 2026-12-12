import { useLocalSearchParams } from "expo-router";
import { ScreenScroll } from "@/components/ui";
import { BalanceView } from "@/features/balance/BalanceView";
export default function BalanceRoute() {
  const { groupId } = useLocalSearchParams<{ groupId?: string }>();
  return (
    <ScreenScroll>
      <BalanceView key={groupId ?? "solo"} detail initialId={groupId} />
    </ScreenScroll>
  );
}
