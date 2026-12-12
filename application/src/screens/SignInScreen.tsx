import { ActivityIndicator, Image, Pressable, Text, View, type ImageSourcePropType } from "react-native";

import navigation from "@/components/navigation.module.css";
import { Panel, Section, useUiStyles } from "@/components/ui";
import { useTheme } from "@/theme/useTheme";

import modules from "./SignInScreen.module.css";

type Props = { busy: boolean; error: string | null; onSignIn: () => void };

const steps = [
  { title: "Complete tasks", detail: "Finish a task and add proof, like a screenshot or your step count." },
  { title: "Earn screen time", detail: "Approved tasks add minutes to your balance." },
  { title: "Stay present together", detail: "Set rules with your group and see how everyone is doing." },
];

export function SignInScreen({ busy, error, onSignIn }: Props) {
  const ui = useUiStyles();
  const theme = useTheme();
  const header = navigation[theme];
  const styles = modules[theme];
  const { width, height, borderRadius } = header.mark;
  return (
    <>
      <View style={header.header}>
        <Image
          accessible={false}
          source={require("../../assets/prezent-logo-mark.png") as ImageSourcePropType}
          style={{ width, height, borderRadius }}
        />
        <Text accessibilityRole="header" style={header.title}>
          Prezent
        </Text>
      </View>
      <View style={ui.content}>
        <Panel style={styles.hero}>
          <View style={styles.heroHeading}>
            <View style={styles.heroCopy}>
              <Text accessibilityRole="header" style={ui.title}>
                Welcome to Prezent
              </Text>
              <Text style={ui.meta}>Spend less time on your phone, and more with the people around you.</Text>
            </View>
            <Image
              accessible={false}
              importantForAccessibility="no"
              source={require("../../assets/pipi.webp") as ImageSourcePropType}
              style={{ width: styles.mascot.width, height: styles.mascot.height, flexShrink: styles.mascot.flexShrink }}
              resizeMode="contain"
            />
          </View>
        </Panel>
        <Section title="How it works">
          <View style={styles.steps}>
            {steps.map(({ title, detail }, index) => (
              <View key={title} style={styles.step}>
                <View style={styles.stepNumber}>
                  <Text style={styles.stepNumberLabel}>{index + 1}</Text>
                </View>
                <View style={ui.rowCopy}>
                  <Text style={ui.label}>{title}</Text>
                  <Text style={ui.meta}>{detail}</Text>
                </View>
              </View>
            ))}
          </View>
        </Section>
        <View style={styles.spacer} />
        {error && (
          <Text accessibilityRole="alert" style={ui.error}>
            {error}
          </Text>
        )}
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={onSignIn}
          style={({ pressed }) => [ui.button, styles.signIn, pressed && ui.pressed]}
        >
          {busy ? (
            <ActivityIndicator color={ui.buttonLabel.color} />
          ) : (
            <Text style={ui.buttonLabel}>Sign in with Google</Text>
          )}
        </Pressable>
      </View>
    </>
  );
}
