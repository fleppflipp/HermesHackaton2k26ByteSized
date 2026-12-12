import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Image, Text, TextInput, View, type ImageSourcePropType } from "react-native";
import {
  Action,
  ActionFeedback,
  Choice,
  Loading,
  LoadError,
  Panel,
  PermissionCard,
  Section,
  useUiStyles,
} from "@/components/ui";
import { getGroups } from "@/features/api";
import { useAsyncAction } from "@/hooks/useAsyncAction";
import { useScreenData } from "@/hooks/useScreenData";
import { useTheme } from "@/theme/useTheme";
import {
  getInstalledApps,
  isAccessibilityServiceEnabled,
  openAccessibilitySettings,
  openUsageAccessSettings,
  type InstalledApp,
} from "../../../modules/app-blocker";
import { loadBalance, savePolicy, signed, type Policy } from "./balanceApi";
import modules from "./BalanceView.module.css";
import { syncBalances } from "./sync";

export function BalanceView({
  detail = false,
  initialId,
  reloadKey = 0,
}: {
  detail?: boolean;
  initialId?: string;
  reloadKey?: number;
}) {
  const [id, setId] = useState(initialId);
  const load = useCallback(
    async (signal: AbortSignal) => {
      const synced = await syncBalances().catch(() => null);
      const [groups, data] = await Promise.all([getGroups(signal), loadBalance(id, signal)]);
      const accessibility = await isAccessibilityServiceEnabled();
      return { groups, ...data, synced, accessibility, selectedId: id };
    },
    [id],
  );
  const { state, refresh } = useScreenData(load);
  useEffect(() => {
    if (reloadKey) refresh();
  }, [reloadKey, refresh]);
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  if (state.status === "loading") return <Loading label="Loading balance…" />;
  if (state.status === "error") return <LoadError message="Could not load balance." retry={refresh} />;
  if (state.data.selectedId !== id) return <Loading label="Loading balance…" />;
  const { groups, balance, details, transactions, path, synced, accessibility } = state.data;
  const policy = details.balancePolicy;
  const canSetUp = !policy && details.role === "owner";
  const openActivity = () => router.navigate({ pathname: "/balance", params: id ? { groupId: id } : {} });
  const earnTime = () => router.navigate({ pathname: "/tasks", params: { groupId: id ?? "solo" } });
  return (
    <>
      <View style={ui.section}>
        {groups.length > 0 && (
          <View style={ui.choices}>
            <Choice label="Solo" selected={!id} onPress={() => setId(undefined)} />
            {groups.map((g) => (
              <Choice key={g.id} label={g.name} selected={id === g.id} onPress={() => setId(g.id)} />
            ))}
          </View>
        )}
        <Panel style={!detail && styles.hero}>
          <View style={styles.heroHeading}>
            <View style={styles.heroCopy}>
              <Text accessibilityRole="header" style={ui.title}>
                Screen time balance
              </Text>
              <Text style={balance ? ui.value : ui.label}>
                {balance ? signed(balance.balanceSeconds) : "No balance set"}
              </Text>
              {(!policy || !policy.enabled || (balance?.balanceSeconds ?? 0) <= 0) && (
                <Text style={ui.meta}>
                  {!policy
                    ? canSetUp
                      ? "Choose which apps use your time."
                      : "Your group hasn’t set up a balance."
                    : !policy.enabled
                      ? "Balance tracking is off."
                      : balance && balance.balanceSeconds < 0
                        ? "Earn time to cover the difference."
                        : "No time left to spend."}
                </Text>
              )}
            </View>
            {!detail && (
              <Image
                accessible={false}
                importantForAccessibility="no"
                source={require("../../../assets/pipi.webp") as ImageSourcePropType}
                style={{
                  width: styles.mascot.width,
                  height: styles.mascot.height,
                  flexShrink: styles.mascot.flexShrink,
                }}
                resizeMode="contain"
              />
            )}
          </View>
          {detail && policy && (
            <Text style={ui.meta}>
              {policy.enabled ? `At zero: ${policy.effect} selected apps` : "Disabled"} · {policy.appIds.length} apps
            </Text>
          )}
          {policy?.enabled && synced === null && (
            <Text style={ui.error}>Usage sync failed. Pull to refresh and retry.</Text>
          )}
          {!detail && (
            <View style={ui.choices}>
              <Action
                label={canSetUp ? "Set up screen time" : "Earn time"}
                onPress={canSetUp ? openActivity : earnTime}
              />
              <Action
                secondary
                label={canSetUp ? "Earn time" : "View activity"}
                onPress={canSetUp ? earnTime : openActivity}
              />
            </View>
          )}
        </Panel>
      </View>
      {policy?.enabled && synced === false && (
        <PermissionCard
          title="Usage access needed"
          description="Allow Prezent to measure app use on this device."
          actionLabel="Open usage settings"
          openSettings={openUsageAccessSettings}
        />
      )}
      {policy?.enabled && policy.effect === "block" && !accessibility && (
        <PermissionCard
          title="App blocking is off"
          description="Turn on Prezent in Android Accessibility settings."
          actionLabel="Open accessibility settings"
          openSettings={openAccessibilitySettings}
        />
      )}
      {detail && (
        <>
          {policy && (
            <Section title="Affected apps">
              {policy.appIds.map((app) => (
                <Text style={ui.body} key={app}>
                  {app}
                </Text>
              ))}
            </Section>
          )}
          {details.role === "owner" && (
            <PolicyEditor key={path + JSON.stringify(policy)} path={path} policy={policy} refresh={refresh} />
          )}
          <Section title="Recent activity">
            {transactions.length === 0 && <Text style={ui.meta}>No transactions yet.</Text>}
            {transactions.map((t) => (
              <View key={t._id} style={ui.row}>
                <View style={ui.rowCopy}>
                  <Text style={ui.label}>
                    {t.type.replace(/_/g, " ")}
                    {t.appId ? ` · ${t.appId}` : ""}
                  </Text>
                  <Text style={ui.meta}>{new Date(t.createdAt).toLocaleString()}</Text>
                </View>
                <Text style={ui.label}>{signed(t.deltaSeconds)}</Text>
              </View>
            ))}
          </Section>
        </>
      )}
    </>
  );
}
function PolicyEditor({ path, policy, refresh }: { path: string; policy: Policy | null; refresh: () => void }) {
  const ui = useUiStyles();
  const [open, setOpen] = useState(!policy);
  const [enabled, setEnabled] = useState(policy?.enabled ?? true);
  const [effect, setEffect] = useState<Policy["effect"]>(policy?.effect ?? "block");
  const [ids, setIds] = useState<string[]>(policy?.appIds ?? []);
  const [minutes, setMinutes] = useState(String(policy?.startingBalanceMinutes ?? 0));
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [choosingApps, setChoosingApps] = useState(false);
  const { run, busy, error } = useAsyncAction(refresh);
  useEffect(() => {
    if (open) void getInstalledApps().then(setApps);
  }, [open]);
  if (!open) return <Action label="Edit balance settings" onPress={() => setOpen(true)} />;
  async function save() {
    if (!ids.length || ids.length > 20) throw new Error("Select between 1 and 20 apps.");
    if (!minutes || Number(minutes) > 10080) throw new Error("Enter a starting balance up to 10,080 minutes.");
    await savePolicy(path, { enabled, effect, appIds: ids, startingBalanceMinutes: Number(minutes) });
    setChoosingApps(false);
    setOpen(false);
  }
  return (
    <Section title="Balance settings">
      <Panel>
        <View style={ui.choices}>
          <Choice label="Enabled" selected={enabled} onPress={() => setEnabled(true)} />
          <Choice label="Disabled" selected={!enabled} onPress={() => setEnabled(false)} />
        </View>
        <Text style={ui.meta}>When the balance reaches zero</Text>
        <View style={ui.choices}>
          <Choice label="Block" selected={effect === "block"} onPress={() => setEffect("block")} />
          <Choice label="Log" selected={effect === "log"} onPress={() => setEffect("log")} />
        </View>
        <Text style={ui.meta}>Starting minutes for new members</Text>
        <TextInput
          accessibilityLabel="Starting balance in minutes"
          style={ui.input}
          value={minutes}
          onChangeText={(v) => setMinutes(v.replace(/\D/g, ""))}
          keyboardType="number-pad"
        />
        <Text style={ui.meta}>
          {ids.length} {ids.length === 1 ? "app" : "apps"} selected
        </Text>
        <Action
          secondary
          expanded={choosingApps}
          label={choosingApps ? "Hide app list" : "Choose apps"}
          onPress={() => setChoosingApps(!choosingApps)}
        />
        {choosingApps && apps.length === 0 && (
          <Text style={ui.meta}>Find your installed apps in the Prezent Android build.</Text>
        )}
        {choosingApps &&
          apps.map((app) => (
            <Choice
              key={app.packageName}
              label={app.appName}
              selected={ids.includes(app.packageName)}
              onPress={() =>
                setIds(
                  ids.includes(app.packageName) ? ids.filter((i) => i !== app.packageName) : [...ids, app.packageName],
                )
              }
            />
          ))}
        <ActionFeedback busy={busy} error={error} />
        {!busy && <Action label="Save settings" onPress={() => void run("Saving…", save)} />}
      </Panel>
    </Section>
  );
}
