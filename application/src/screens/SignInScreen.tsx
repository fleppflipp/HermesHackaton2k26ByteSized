import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { useUiStyles } from "@/components/ui";

type Props = { busy: boolean; error: string | null; onSignIn: () => void };

export function SignInScreen({ busy, error, onSignIn }: Props) {
  const styles = useUiStyles();
  return (
    <View style={styles.content}>
      <Text style={styles.title}>Prezent</Text>
      <Text style={styles.body}>Sign in to continue.</Text>
      {error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      <Pressable accessibilityRole="button" disabled={busy} onPress={onSignIn} style={styles.button}>
        {busy ? (
          <ActivityIndicator color={styles.buttonLabel.color} />
        ) : (
          <Text style={styles.buttonLabel}>Sign in with Google</Text>
        )}
      </Pressable>
    </View>
  );
}
