import { SymbolView } from "expo-symbols";
import { useRef, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type ImageSourcePropType,
} from "react-native";

import { Action, ActionFeedback, Panel, useUiStyles } from "@/components/ui";
import { askAssistant, confirmAction, type ChatMessage, type PendingAction } from "@/features/assistant/assistantApi";
import { useTheme } from "@/theme/useTheme";

import modules from "./AssistantChat.module.css";

// Matches the backend limit (ASSISTANT_MAX_MESSAGE_CHARS).
const MAX_MESSAGE_CHARS = 2000;

const errorText = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Try again.");

export function AssistantChat() {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  const { width, height, borderRadius } = styles.introImage;
  const scroll = useRef<ScrollView>(null);
  const screen = useRef<View>(null);
  const [screenTop, setScreenTop] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [action, setAction] = useState<PendingAction | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function run(label: string, task: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await task();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy("");
    }
  }

  function send() {
    const content = draft.trim();
    if (!content || busy) return;
    const next = [...messages, { role: "user" as const, content }];
    setMessages(next);
    setDraft("");
    setAction(null);
    void run("Pipi is thinking…", async () => {
      const { reply, action: proposed } = await askAssistant(next);
      setMessages([...next, { role: "assistant", content: reply }]);
      setAction(proposed);
    });
  }

  function confirm(pending: PendingAction) {
    void run("Doing it…", async () => {
      const outcome = await confirmAction(pending.id);
      setAction(null);
      setMessages((current) => [...current, { role: "assistant", content: outcome }]);
    });
  }

  return (
    <View
      ref={screen}
      onLayout={() => screen.current?.measureInWindow((_x, y) => setScreenTop(y))}
      style={styles.screen}
    >
      <KeyboardAvoidingView
        behavior="padding"
        // The avoiding view measures itself relative to its parent, so offset it by its distance from the window top.
        keyboardVerticalOffset={screenTop}
        style={styles.screen}
      >
        <ScrollView
          ref={scroll}
          contentContainerStyle={styles.messages}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scroll.current?.scrollToEnd()}
        >
          {messages.length === 0 && (
            <View style={styles.intro}>
              <Image
                accessible={false}
                source={require("../../../assets/pipi-search.webp") as ImageSourcePropType}
                style={{ width, height, borderRadius }}
              />
              <Text accessibilityRole="header" style={ui.title}>
                Ask Pipi
              </Text>
              <Text style={[ui.body, ui.meta]}>
                Ask about your groups and stats, or have Pipi set up groups, tasks and invites for you.
              </Text>
            </View>
          )}
          {messages.map((message, index) => {
            const mine = message.role === "user";
            return (
              <View key={index} style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                <Text selectable style={mine ? styles.mineText : styles.theirsText}>
                  {message.content}
                </Text>
              </View>
            );
          })}
          {action && !busy && (
            <Panel>
              <Text style={ui.label}>Pipi wants to:</Text>
              {action.summary.map((line) => (
                <Text key={line} style={ui.body}>
                  • {line}
                </Text>
              ))}
              <View style={styles.actions}>
                <Action label="Confirm" onPress={() => confirm(action)} />
                <Action label="Not now" variant="secondary" onPress={() => setAction(null)} />
              </View>
            </Panel>
          )}
          <ActionFeedback busy={busy} error={error} />
        </ScrollView>
        <View style={styles.composer}>
          <TextInput
            accessibilityLabel="Message Pipi"
            placeholder="Message Pipi"
            placeholderTextColor={ui.meta.color}
            multiline
            maxLength={MAX_MESSAGE_CHARS}
            value={draft}
            onChangeText={setDraft}
            style={[ui.input, styles.field]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send"
            accessibilityState={{ disabled: !draft.trim() || Boolean(busy) }}
            disabled={!draft.trim() || Boolean(busy)}
            onPress={send}
            style={({ pressed }) => [styles.send, (pressed || !draft.trim() || Boolean(busy)) && ui.pressed]}
          >
            <SymbolView
              accessible={false}
              name={{ ios: "arrow.up", android: "send", web: "send" }}
              tintColor={styles.sendIcon.color}
              size={Number(styles.sendIcon.width)}
            />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
