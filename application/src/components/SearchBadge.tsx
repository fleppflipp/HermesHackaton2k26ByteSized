import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Image, Pressable, Text, View, type ImageSourcePropType } from "react-native";

import { useUiStyles } from "@/components/ui";
import { useTheme } from "@/theme/useTheme";

import modules from "./SearchBadge.module.css";

export function SearchBadge() {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  const { width, height, borderRadius } = styles.avatar;
  return (
    <View pointerEvents="box-none" style={styles.anchor}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Search: ask Pipi"
        onPress={() => router.navigate("/assistant")}
        style={({ pressed }) => [styles.badge, pressed && ui.pressed]}
      >
        <SymbolView
          accessible={false}
          name={{ ios: "magnifyingglass", android: "search", web: "search" }}
          tintColor={styles.icon.color}
          size={Number(styles.icon.width)}
        />
        <Text style={styles.label}>Search</Text>
        <Image
          accessible={false}
          source={require("../../assets/pipi-search.webp") as ImageSourcePropType}
          style={{ width, height, borderRadius }}
        />
      </Pressable>
    </View>
  );
}
