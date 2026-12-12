import { useLocalSearchParams } from "expo-router";

import { GroupsScreen } from "@/screens/GroupsScreen";

export default function GroupsRoute() {
  // Set by the invite deep link prezent://groups?invite=<token>.
  const { invite } = useLocalSearchParams<{ invite?: string }>();
  return <GroupsScreen key={invite ?? "groups"} invite={invite} />;
}
