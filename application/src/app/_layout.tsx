import { useFonts } from "expo-font";
import { router, Tabs } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { Image, Text, View, type ImageSourcePropType } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import modules from "@/components/navigation.module.css";
import { Action } from "@/components/ui";
import { useTheme } from "@/theme/useTheme";

const destinations = [
  {
    route: "index",
    label: "Today",
    title: "Prezent",
    brand: true,
    icon: { ios: "house", android: "home", web: "home" },
  },
  {
    route: "tasks",
    label: "Tasks",
    title: "Tasks",
    icon: { ios: "checkmark.circle", android: "check_circle", web: "check_circle" },
  },
  {
    route: "statistics",
    label: "Statistics",
    title: "Statistics",
    icon: { ios: "chart.bar", android: "bar_chart", web: "bar_chart" },
  },
  {
    route: "personal-rules",
    label: "Personal rules",
    title: "Personal rules",
    icon: { ios: "hand.raised", android: "block", web: "block" },
  },
] satisfies { route: string; label: string; title: string; brand?: boolean; icon: SymbolViewProps["name"] }[];

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Rubik: require("../../assets/Rubik.ttf") as number,
    Inter: require("../../assets/Inter.ttf") as number,
  });
  const theme = useTheme();
  const styles = modules[theme];
  const { width, height, borderRadius } = styles.mark;

  if (!fontsLoaded && !fontError) {
    return null;
  }

  const header = (title: string, { brand = false, goBack = false } = {}) => (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.headerBackground}>
      <View style={styles.header}>
        {brand && (
          <Image
            accessible={false}
            source={require("../../assets/prezent-logo-mark.png") as ImageSourcePropType}
            style={{ width, height, borderRadius }}
          />
        )}
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {goBack && <Action secondary label="Back to Today" onPress={() => router.navigate("/")} />}
      </View>
    </SafeAreaView>
  );

  return (
    <>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />
      <Tabs
        backBehavior="initialRoute"
        initialRouteName="index"
        screenOptions={{
          sceneStyle: styles.scene,
          tabBarStyle: styles.tabBar,
          tabBarItemStyle: styles.tab,
          tabBarLabelStyle: styles.tabLabel,
          tabBarLabelPosition: "below-icon",
          tabBarActiveTintColor: styles.activeText.color?.toString(),
          tabBarInactiveTintColor: styles.inactiveText.color?.toString(),
          tabBarHideOnKeyboard: true,
        }}
      >
        <Tabs.Screen
          name="balance"
          options={{ href: null, title: "Balance", header: () => header("Balance", { goBack: true }) }}
        />
        {destinations.map(({ route, label, title, icon, brand }) => (
          <Tabs.Screen
            key={route}
            name={route}
            options={{
              title: label,
              tabBarAccessibilityLabel: label,
              header: () => header(title, { brand }),
              tabBarIcon: ({ focused, color }) => (
                <View style={[styles.tabIcon, focused && styles.tabIconActive]}>
                  <SymbolView
                    accessible={false}
                    name={icon}
                    tintColor={focused ? styles.tabIconActiveColor.color : color}
                    size={Number(styles.icon.width)}
                  />
                </View>
              ),
            }}
          />
        ))}
      </Tabs>
    </>
  );
}
