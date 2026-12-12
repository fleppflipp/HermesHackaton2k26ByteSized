import { useState, type PropsWithChildren } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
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
  variant = "primary",
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  expanded?: boolean;
  variant?: "primary" | "secondary" | "danger";
  disabled?: boolean;
}) {
  const styles = useUiStyles();
  const variantStyle =
    variant === "secondary" ? styles.buttonSecondary : variant === "danger" ? styles.buttonDanger : undefined;
  const labelStyle = variant === "secondary" ? styles.buttonLabelSecondary : undefined;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, ...(expanded !== undefined && { expanded }) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.secondaryButton,
        variantStyle,
        (pressed || disabled) && styles.pressed,
      ]}
    >
      <Text style={[styles.buttonLabel, secondary && styles.accent, labelStyle]}>{label}</Text>
    </Pressable>
  );
}

export function ActionFeedback({ busy, error }: { busy: string; error: string }) {
  const styles = useUiStyles();
  if (busy) return <Loading label={busy} />;
  if (error) {
    return (
      <Text accessibilityRole="alert" style={[styles.body, styles.error]}>
        {error}
      </Text>
    );
  }
  return null;
}

export function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const styles = useUiStyles();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, selected && styles.chosen, pressed && styles.pressed]}
    >
      <Text style={[styles.body, selected && styles.accent]}>
        {selected ? "✓ " : ""}
        {label}
      </Text>
    </Pressable>
  );
}

export function TextField({
  label,
  value,
  onChangeText,
  numeric = false,
  maxLength,
  ...rest
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  numeric?: boolean;
} & Omit<TextInputProps, "value" | "onChangeText">) {
  const styles = useUiStyles();
  return (
    <View style={styles.section}>
      <Text style={styles.meta}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={styles.input}
        placeholderTextColor={styles.meta.color}
        value={value}
        onChangeText={(text) => onChangeText(numeric ? text.replace(/\D/g, "") : text)}
        keyboardType={numeric ? "number-pad" : (rest.keyboardType ?? "default")}
        maxLength={maxLength}
        {...rest}
      />
    </View>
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
