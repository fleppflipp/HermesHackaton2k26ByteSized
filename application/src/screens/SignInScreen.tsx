import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

type Props = { busy: boolean; error: string | null; onSignIn: () => void };

export function SignInScreen({ busy, error, onSignIn }: Props) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Digital Wellbeing</Text>
      <Text style={styles.description}>Sign in to continue.</Text>
      {error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      <Pressable accessibilityRole="button" disabled={busy} onPress={onSignIn} style={styles.button}>
        {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>Sign in with Google</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 24, gap: 16 },
  title: { fontSize: 28, fontWeight: "700", color: "#0F172A" },
  description: { fontSize: 16, color: "#64748B" },
  error: { color: "#B91C1C" },
  button: { backgroundColor: "#0F172A", padding: 14, alignItems: "center", borderRadius: 8 },
  buttonText: { color: "#FFFFFF", fontWeight: "600" },
});
