declare module "*.module.css" {
  import type { TextStyle, ViewStyle } from "react-native";
  const styles: Record<"light" | "dark", Record<string, ViewStyle & TextStyle>>;
  export default styles;
}
