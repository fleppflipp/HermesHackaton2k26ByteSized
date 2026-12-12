import { SymbolView } from "expo-symbols";
import { Image, Text, View, type ImageSourcePropType } from "react-native";

import { useTheme } from "@/theme/useTheme";

import modules from "./SearchBadge.module.css";

export function SearchBadge() {
  const styles = modules[useTheme()];
  const { width, height, borderRadius } = styles.avatar;
  return (
    <View pointerEvents="box-none" style={styles.anchor}>
      <View style={styles.badge}>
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
      </View>
    </View>
  );
}
