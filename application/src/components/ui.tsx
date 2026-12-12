import { useState, type PropsWithChildren } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { useTheme } from "@/theme/useTheme";

import modules from "./ui.module.css";

export function useUiStyles() {
  return modules[useTheme()];
}

export function ScreenScroll({
  children,
  refreshing = false,
  onRefresh,
}: PropsWithChildren<{ refreshing?: boolean; onRefresh?: () => void }>) {
  const styles = useUiStyles();
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={styles.accent.color}
            colors={styles.accent.color ? [styles.accent.color] : undefined}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

export function Section({ title, children }: PropsWithChildren<{ title: string }>) {
  const styles = useUiStyles();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {children}
    </View>
  );
}

export function Panel({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const styles = useUiStyles();
  return <View style={[styles.panel, style]}>{children}</View>;
}

export function Action({
  label,
  onPress,
  secondary = false,
  expanded,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  expanded?: boolean;
}) {
  const styles = useUiStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      style={({ pressed }) => [styles.button, secondary && styles.secondaryButton, pressed && styles.pressed]}
    >
      <Text style={[styles.buttonLabel, secondary && styles.accent]}>{label}</Text>
    </Pressable>
  );
}

export function Loading({ label }: { label: string }) {
  const styles = useUiStyles();
  return (
    <View style={styles.loading} accessibilityLiveRegion="polite">
      <ActivityIndicator color={styles.accent.color} />
      <Text style={styles.meta}>{label}</Text>
    </View>
  );
}

export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  const styles = useUiStyles();
  return (
    <Panel>
      <Text accessibilityRole="alert" style={[styles.body, styles.error]}>
        {message}
      </Text>
      <Action label="Retry" onPress={retry} />
    </Panel>
  );
}

export function PermissionCard({
  title,
  description,
  actionLabel,
  openSettings,
}: {
  title: string;
  description: string;
  actionLabel: string;
  openSettings: () => Promise<void>;
}) {
  const styles = useUiStyles();
  const [failed, setFailed] = useState(false);

  return (
    <Panel>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Text style={styles.meta}>{description}</Text>
      {failed && (
        <Text accessibilityRole="alert" style={[styles.meta, styles.error]}>
          Could not open system settings.
        </Text>
      )}
      <Action
        label={actionLabel}
        onPress={() => {
          setFailed(false);
          void openSettings().catch(() => setFailed(true));
        }}
      />
    </Panel>
  );
}
