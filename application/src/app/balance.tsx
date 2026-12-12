import { useLocalSearchParams } from "expo-router";
import { Text } from "react-native";
import { ScreenScroll } from "@/components/ui";
import { BalanceView } from "@/features/balance/BalanceView";
export default function BalanceRoute() {
  const { groupId, notificationId } = useLocalSearchParams<{ groupId?: string; notificationId?: string }>();
  if (groupId !== undefined && groupId !== "solo" && !/^[a-f0-9]{24}$/i.test(groupId))
    return (
      <ScreenScroll>
        <Text>Invalid notification link.</Text>
      </ScreenScroll>
    );
  return (
    <ScreenScroll>
      <BalanceView
        key={notificationId ?? groupId ?? "solo"}
        detail
        initialId={groupId === "solo" ? undefined : groupId}
      />
    </ScreenScroll>
  );
}
