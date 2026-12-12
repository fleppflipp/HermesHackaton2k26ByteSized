import { Text, View } from "react-native";

import { Panel, Section, useUiStyles } from "@/components/ui";
import { useTheme } from "@/theme/useTheme";

import modules from "./usage.module.css";

export function formatDuration(seconds: number): string {
  if (seconds > 0 && seconds < 1) {
    return "<1 s";
  }
  const wholeSeconds = Math.floor(seconds);
  const hours = Math.floor(wholeSeconds / 3600);
  const minutes = Math.floor((wholeSeconds % 3600) / 60);
  if (hours > 0) {
    return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
  }
  return minutes > 0 ? `${minutes} min` : wholeSeconds > 0 ? `${wholeSeconds} s` : "0 min";
}

export function UsageSummary({ title, seconds, caption }: { title: string; seconds: number; caption: string }) {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  return (
    <Panel style={styles.summary}>
      <Text accessibilityRole="header" style={[ui.title, styles.summaryTitle]}>
        {title}
      </Text>
      <Text style={styles.total}>{formatDuration(seconds)}</Text>
      <Text style={[ui.meta, styles.summaryMeta]}>{caption}</Text>
    </Panel>
  );
}

type AppDuration = { id: string; label: string; durationSeconds: number };

export function UsageList({
  apps,
  total,
  emptyLabel = "No app usage recorded today.",
}: {
  apps: AppDuration[];
  total: number;
  emptyLabel?: string;
}) {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  if (apps.length === 0) {
    return <Text style={ui.meta}>{emptyLabel}</Text>;
  }
  return apps.map(({ id, label, durationSeconds }) => {
    const percent = total > 0 ? Math.min((durationSeconds / total) * 100, 100) : 0;
    return (
      <View key={id} style={styles.usageRow}>
        <View style={styles.line}>
          <Text style={[ui.label, ui.rowCopy]}>{label}</Text>
          <Text style={[ui.meta, styles.duration]}>{formatDuration(durationSeconds)}</Text>
        </View>
        <View
          style={styles.track}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`${label}'s share of recorded usage`}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }}
        >
          <View style={[styles.fill, { width: `${percent}%` }]} />
        </View>
      </View>
    );
  });
}

export function MemberUsage({
  name,
  total,
  earnedMinutes,
  tasksCompleted,
  balanceSeconds,
  apps,
}: {
  name: string;
  total: number;
  earnedMinutes: number;
  tasksCompleted: number;
  balanceSeconds?: number;
  apps: AppDuration[];
}) {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  return (
    <View style={styles.member}>
      <Section title={name}>
        <Text style={ui.body}>{formatDuration(total)} of usage</Text>
        {balanceSeconds !== undefined && (
          <Text style={ui.meta}>
            Current balance: {balanceSeconds < 0 ? "−" : ""}
            {formatDuration(Math.abs(balanceSeconds))}
          </Text>
        )}
        <Text style={ui.meta}>
          {earnedMinutes} min earned · {tasksCompleted} {tasksCompleted === 1 ? "task" : "tasks"} completed
        </Text>
      </Section>
      <UsageList apps={apps} total={total} emptyLabel="No usage logged today." />
    </View>
  );
}
