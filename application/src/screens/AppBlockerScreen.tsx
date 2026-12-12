import { useRef, useState } from "react";
import { FlatList, Switch, Text, TextInput, View } from "react-native";

import { LoadError, Loading, Panel, PermissionCard, ScreenScroll, useUiStyles } from "@/components/ui";
import { loadBlocking } from "@/features/blocking/blocking";
import { useScreenData } from "@/hooks/useScreenData";
import { useTheme } from "@/theme/useTheme";

import { isSupported, openAccessibilitySettings, setBlockedApps, setBlockingEnabled } from "../../modules/app-blocker";
import modules from "./AppBlockerScreen.module.css";

function BlockingControls() {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  const { state, refresh, refreshing } = useScreenData(loadBlocking);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const pendingWrite = useRef(false);

  async function save(write: () => Promise<void>) {
    if (pendingWrite.current || refreshing) {
      return;
    }

    pendingWrite.current = true;
    setSaving(true);
    setSaveError(false);
    try {
      await write();
    } catch {
      setSaveError(true);
    } finally {
      refresh();
      pendingWrite.current = false;
      setSaving(false);
    }
  }

  if (state.status !== "ready") {
    return (
      <ScreenScroll>
        {state.status === "loading" ? (
          <Loading label="Saját szabályok betöltése…" />
        ) : (
          <LoadError message="A blokkolási beállítások betöltése nem sikerült." retry={refresh} />
        )}
      </ScreenScroll>
    );
  }

  const { apps, blockedPackages, enabled, serviceEnabled } = state.data;
  const term = query.trim().toLocaleLowerCase("hu-HU");
  const filteredApps = apps.filter(({ appName, packageName }) =>
    `${appName} ${packageName}`.toLocaleLowerCase("hu-HU").includes(term),
  );
  const configuredCount = apps.filter(({ packageName }) => blockedPackages.has(packageName)).length;
  const unavailable = saving || refreshing;
  const trackColor = { false: styles.switchOff.backgroundColor, true: styles.switchOn.backgroundColor };

  return (
    <FlatList
      style={ui.scroll}
      contentContainerStyle={[ui.content, styles.listContent]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      data={filteredApps}
      keyExtractor={({ packageName }) => packageName}
      ListHeaderComponent={
        <View style={styles.listHeader}>
          <Panel>
            <View style={styles.controlRow}>
              <View style={ui.rowCopy}>
                <Text accessibilityRole="header" style={ui.title}>
                  Alkalmazásblokkolás
                </Text>
                <Text style={ui.meta}>
                  {enabled && serviceEnabled ? "Aktív" : "Inaktív"} · {configuredCount} alkalmazás kijelölve
                </Text>
              </View>
              <Switch
                accessibilityLabel="Alkalmazásblokkolás"
                value={enabled}
                disabled={unavailable}
                trackColor={trackColor}
                onValueChange={(value) => {
                  void save(() => setBlockingEnabled(value));
                }}
              />
            </View>
            <Text style={ui.meta}>Bekapcsolva megakadályozza a kijelölt alkalmazások használatát.</Text>
          </Panel>
          {!serviceEnabled && (
            <PermissionCard
              title="Kisegítő lehetőségek"
              description="Az Android beállításaiban engedélyezd a Jelen blokkolási szolgáltatását."
              actionLabel="Kisegítő beállítások"
              openSettings={openAccessibilitySettings}
            />
          )}
          {saveError && (
            <Text accessibilityRole="alert" style={[ui.body, ui.error]}>
              A beállítás mentése nem sikerült. Próbáld meg újra.
            </Text>
          )}
          <View style={styles.search}>
            <Text accessibilityRole="header" style={ui.title}>
              Telepített alkalmazások
            </Text>
            <TextInput
              style={styles.input}
              accessibilityLabel="Keresés a telepített alkalmazások között"
              placeholder="Alkalmazás keresése"
              placeholderTextColor={ui.meta.color}
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
        </View>
      }
      renderItem={({ item }) => (
        <View style={ui.row}>
          <View style={ui.rowCopy}>
            <Text style={ui.label}>{item.appName}</Text>
            <Text style={ui.meta} numberOfLines={1}>
              {item.packageName}
            </Text>
          </View>
          <Switch
            accessibilityLabel={`${item.appName} blokkolása`}
            value={blockedPackages.has(item.packageName)}
            disabled={unavailable}
            trackColor={trackColor}
            onValueChange={(selected) => {
              const next = new Set(blockedPackages);
              if (selected) {
                next.add(item.packageName);
              } else {
                next.delete(item.packageName);
              }
              void save(() => setBlockedApps([...next]));
            }}
          />
        </View>
      )}
      ListEmptyComponent={
        <Text style={ui.meta}>
          {term ? "Nincs a keresésnek megfelelő alkalmazás." : "Nincs megjeleníthető telepített alkalmazás."}
        </Text>
      }
    />
  );
}

export function AppBlockerScreen() {
  const ui = useUiStyles();
  if (!isSupported()) {
    return (
      <ScreenScroll>
        <Panel>
          <Text style={ui.title}>Alkalmazásblokkolás</Text>
          <Text style={ui.meta}>A blokkolás a Jelen androidos fejlesztői buildjében érhető el.</Text>
        </Panel>
      </ScreenScroll>
    );
  }
  return <BlockingControls />;
}
