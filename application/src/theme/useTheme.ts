import { useColorScheme } from "react-native";

type Theme = "light" | "dark";

export function useTheme(): Theme {
  return useColorScheme() === "dark" ? "dark" : "light";
}
