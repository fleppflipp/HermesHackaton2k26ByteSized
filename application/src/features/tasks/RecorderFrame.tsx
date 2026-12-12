import { Camera } from "expo-camera";
import { useKeepAwake } from "expo-keep-awake";
import { useEffect, useState, type PropsWithChildren } from "react";
import { AppState, Linking, Modal, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Action, Loading, PermissionCard, ScreenScroll, useUiStyles } from "@/components/ui";
import { useTheme } from "@/theme/useTheme";

import { duration } from "./ProofPlayer";
import modules from "./recorder.module.css";

export type RecorderProps = { onCancel: () => void; onRecorded: (uri: string) => void };

export function RecorderFrame({ onCancel, children }: PropsWithChildren<{ onCancel: () => void }>) {
  useKeepAwake();
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  const [permission, setPermission] = useState<{ granted: boolean; canAskAgain: boolean }>();
  const [error, setError] = useState(false);
  const get = Camera.getCameraPermissionsAsync;
  const request = Camera.requestCameraPermissionsAsync;

  useEffect(() => {
    const check = () => void get().then(setPermission, () => setError(true));
    check();
    const listener = AppState.addEventListener("change", (status) => {
      if (status === "active") check();
    });
    return () => listener.remove();
  }, [get]);

  return (
    <Modal onRequestClose={onCancel} presentationStyle="fullScreen">
      <SafeAreaView style={styles.screen}>
        <ScreenScroll>
          <View style={ui.row}>
            <Text accessibilityRole="header" style={[ui.title, ui.rowCopy]}>
              Record video
            </Text>
            <Action label="Cancel" secondary onPress={onCancel} />
          </View>
          {permission?.granted ? (
            children
          ) : !permission && !error ? (
            <Loading label="Checking permissions…" />
          ) : (
            <PermissionCard
              title="Allow camera access"
              description="Prezent needs your camera to record proof. You can review it before submitting."
              actionLabel={permission?.canAskAgain === false ? "Open settings" : "Allow access"}
              openSettings={async () => {
                if (permission?.canAskAgain === false) await Linking.openSettings();
                else setPermission(await request());
              }}
            />
          )}
        </ScreenScroll>
      </SafeAreaView>
    </Modal>
  );
}

export function RecordButton({
  recording,
  seconds,
  onPress,
}: {
  recording: boolean;
  seconds: number;
  onPress: () => void;
}) {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  const label = recording ? "Stop recording" : "Start recording";
  return (
    <View style={styles.controls}>
      <Text style={ui.value}>{duration(seconds)}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => [styles.controls, pressed && ui.pressed]}
      >
        <View style={styles.ring}>
          <View style={recording ? styles.stop : styles.start} />
        </View>
        <Text style={ui.title}>{label}</Text>
      </Pressable>
    </View>
  );
}
