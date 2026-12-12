import { SymbolView } from "expo-symbols";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { Panel, useUiStyles } from "@/components/ui";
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

type LogEntry = { id: string; label: string; detail: string; seconds: number };

export function MemberDetails({
  total,
  earnedMinutes,
  tasksCompleted,
  balanceSeconds,
  apps,
  logs,
}: {
  total: number;
  earnedMinutes: number;
  tasksCompleted: number;
  balanceSeconds?: number;
  apps: AppDuration[];
  logs: LogEntry[];
}) {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  return (
    <View style={styles.memberStats}>
      <Text style={ui.body}>{formatDuration(total)} of usage today</Text>
      {balanceSeconds !== undefined && (
        <Text style={ui.meta}>
          Current balance: {balanceSeconds < 0 ? "−" : ""}
          {formatDuration(Math.abs(balanceSeconds))}
        </Text>
      )}
      <Text style={ui.meta}>
        {earnedMinutes} min earned · {tasksCompleted} {tasksCompleted === 1 ? "task" : "tasks"} completed
      </Text>
      <UsageList apps={apps} total={total} emptyLabel="No usage logged today." />
      {logs.map(({ id, label, detail, seconds }) => (
        <View key={id} style={ui.row}>
          <View style={ui.rowCopy}>
            <Text style={ui.label}>{label}</Text>
            <Text style={ui.meta}>{detail}</Text>
          </View>
          <Text style={ui.meta}>{formatDuration(seconds)}</Text>
        </View>
      ))}
    </View>
  );
}

export function Leaderboard({
  members,
  caption,
}: {
  members: { id: string; name: string; seconds: number; details: ReactNode }[];
  caption: string;
}) {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const ranked = [...members].sort((a, b) => b.seconds - a.seconds);
  const top = Math.max(ranked[0]?.seconds ?? 0, 0);
  const iconSize = Number(styles.rankIcon.width);
  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <Panel style={styles.board}>
      <View style={styles.boardHeader}>
        <Text accessibilityRole="header" style={ui.title}>
          Leaderboard
        </Text>
        <Text style={ui.meta}>{caption}</Text>
      </View>
      {ranked.map(({ id, name, seconds, details }, index) => {
        const leader = index === 0;
        const trailing = ranked.length > 1 && index === ranked.length - 1;
        const open = expanded.has(id);
        const time = `${seconds < 0 ? "−" : ""}${formatDuration(Math.abs(seconds))}`;
        const share = top > 0 ? Math.max(seconds / top, 0) * 100 : 0;
        return (
          <View key={id} style={[styles.entry, leader && styles.leader, trailing && styles.trailing]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Rank ${index + 1}${leader ? ", leader" : trailing ? ", last place" : ""}, ${name}, ${time}`}
              accessibilityHint={open ? "Hides this member's stats" : "Shows this member's stats"}
              accessibilityState={{ expanded: open }}
              onPress={() => toggle(id)}
              style={({ pressed }) => [styles.entryHeader, pressed && ui.pressed]}
            >
              <View style={styles.rank}>
                {leader ? (
                  <SymbolView
                    name={{ ios: "crown.fill", android: "crown", web: "crown" }}
                    tintColor={styles.crown.color}
                    size={iconSize}
                  />
                ) : trailing ? (
                  <SymbolView
                    name={{ ios: "hand.thumbsdown.fill", android: "thumb_down", web: "thumb_down" }}
                    tintColor={styles.dislike.color}
                    size={iconSize}
                  />
                ) : (
                  <Text style={styles.rankLabel}>{index + 1}</Text>
                )}
              </View>
              <View style={styles.entryCopy}>
                <View style={styles.entryLine}>
                  <Text style={[ui.label, leader && styles.leaderName]}>{name}</Text>
                  <Text style={[styles.entryTime, seconds < 0 && styles.debt]}>{time}</Text>
                </View>
                <View style={styles.track}>
                  <View style={[leader ? styles.leaderFill : styles.fill, { width: `${share}%` }]} />
                </View>
              </View>
              <SymbolView
                accessible={false}
                name={
                  open
                    ? { ios: "chevron.up", android: "expand_less", web: "expand_less" }
                    : { ios: "chevron.down", android: "expand_more", web: "expand_more" }
                }
                tintColor={styles.chevron.color}
                size={iconSize}
              />
            </Pressable>
            {open && (
              <View style={[styles.details, leader && styles.leaderDivider, trailing && styles.trailingDivider]}>
                {details}
              </View>
            )}
          </View>
        );
      })}
    </Panel>
  );
}
