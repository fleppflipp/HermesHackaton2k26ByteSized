import { Image, Text, View, type ImageSourcePropType } from "react-native";

import { Loading, LoadError, Panel, useUiStyles } from "@/components/ui";
import { useScreenData } from "@/hooks/useScreenData";
import { useTheme } from "@/theme/useTheme";

import { FULL_TREE_DAYS, getStreak } from "./streakApi";
import modules from "./StreakView.module.css";

const trees = [
  require("../../../assets/streak/tree-1.webp"),
  require("../../../assets/streak/tree-2.webp"),
  require("../../../assets/streak/tree-3.webp"),
  require("../../../assets/streak/tree-4.webp"),
  require("../../../assets/streak/tree-5.webp"),
] as ImageSourcePropType[];
const stageNames = ["Sprout", "Seedling", "Sapling", "Young tree", "Full-grown tree"];

export function StreakView() {
  const { state, refresh } = useScreenData(getStreak);
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  if (state.status === "loading") return <Loading label="Loading streak…" />;
  if (state.status === "error") return <LoadError message="Could not load your streak." retry={refresh} />;
  const { streakDays, completedToday } = state.data;
  const grown = streakDays >= FULL_TREE_DAYS;
  const stage = Math.min(trees.length - 1, Math.floor((streakDays * (trees.length - 1)) / FULL_TREE_DAYS));
  const progress = Math.min(1, streakDays / FULL_TREE_DAYS);
  const days = `${streakDays} day${streakDays === 1 ? "" : "s"}`;
  return (
    <Panel style={styles.card}>
      <View style={styles.copy}>
        <Text accessibilityRole="header" style={ui.title}>
          Streak
        </Text>
        <Text style={ui.value}>{days}</Text>
        <Text style={ui.meta}>
          {completedToday
            ? "Done for today. Come back tomorrow."
            : streakDays > 0
              ? "Complete a task today to keep it growing."
              : "Complete a task to plant your tree."}
        </Text>
        <View
          style={styles.track}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Tree growth"
          accessibilityValue={{ min: 0, max: FULL_TREE_DAYS, now: Math.min(streakDays, FULL_TREE_DAYS) }}
        >
          <View style={[styles.fill, { width: `${progress * 100}%` }]} />
        </View>
        <Text style={ui.meta}>
          {stageNames[stage]} · {grown ? "fully grown" : `${FULL_TREE_DAYS - streakDays} days to a full tree`}
        </Text>
      </View>
      <Image
        accessibilityLabel={stageNames[stage]}
        source={trees[stage]}
        style={{ width: styles.tree.width, height: styles.tree.height }}
        resizeMode="contain"
      />
    </Panel>
  );
}
