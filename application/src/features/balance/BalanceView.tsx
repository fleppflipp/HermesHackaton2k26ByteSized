import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { Action, Loading, LoadError, Panel, Section, useUiStyles } from "@/components/ui";
import { getGroups } from "@/features/api";
import { Choice, useTaskAction } from "@/features/tasks/TaskForms";
import { useScreenData } from "@/hooks/useScreenData";
import {
  getInstalledApps,
  isAccessibilityServiceEnabled,
  openAccessibilitySettings,
  openUsageAccessSettings,
  type InstalledApp,
} from "../../../modules/app-blocker";
import { loadBalance, savePolicy, signed, type Policy } from "./balanceApi";
import { syncBalances } from "./sync";

export function BalanceView({ detail = false, initialId }: { detail?: boolean; initialId?: string }) {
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
  const ui = useUiStyles();
  if (state.status === "loading") return <Loading label="Loading balance…" />;
  if (state.status === "error") return <LoadError message="Could not load balance." retry={refresh} />;
  if (state.data.selectedId !== id) return <Loading label="Loading balance…" />;
  const { groups, balance, details, transactions, path, synced, accessibility } = state.data;
  const policy = details.balancePolicy;
  return (
    <>
      <Section title="Screen time balance">
        <View style={ui.choices}>
          <Choice label="Solo" selected={!id} onPress={() => setId(undefined)} />
          {groups.map((g) => (
            <Choice key={g.id} label={g.name} selected={id === g.id} onPress={() => setId(g.id)} />
          ))}
        </View>
        <Panel>
          <Text style={ui.title}>{balance ? signed(balance.balanceSeconds) : "Not configured"}</Text>
          <Text style={ui.meta}>
            {!policy
              ? "Set up a balance to start tracking regulated apps."
              : !policy.enabled
                ? "Balance tracking is off."
                : balance && balance.balanceSeconds < 0
                  ? "Debt carries over until you earn more time."
                  : balance?.balanceSeconds === 0
                    ? "No time remaining."
                    : "Available time carries over across days."}
          </Text>
          {policy && (
            <Text style={ui.meta}>
              {policy.enabled ? `At zero: ${policy.effect} selected apps` : "Disabled"} · {policy.appIds.length} apps
            </Text>
          )}
          {policy?.enabled && synced === null && (
            <Text style={ui.error}>Usage sync failed. Pull to refresh and retry.</Text>
          )}
          {policy?.enabled && synced === false && (
            <>
              <Text style={ui.error}>Usage tracking needs Android Usage Access and a current development build.</Text>
              <Action label="Open Usage Access settings" onPress={() => void openUsageAccessSettings()} />
            </>
          )}
          {policy?.enabled && policy.effect === "block" && !accessibility && (
            <Action label="Enable Accessibility blocking" onPress={() => void openAccessibilitySettings()} />
          )}
          {!detail && (
            <View style={ui.choices}>
              <Action
                label="View activity"
                onPress={() => router.navigate({ pathname: "/balance", params: id ? { groupId: id } : {} })}
              />
              <Action
                label="Earn time"
                onPress={() => router.navigate({ pathname: "/tasks", params: { groupId: id ?? "solo" } })}
              />
            </View>
          )}
        </Panel>
      </Section>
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
  const { run, busy, feedback } = useTaskAction(refresh);
  useEffect(() => {
    if (open) void getInstalledApps().then(setApps);
  }, [open]);
  if (!open) return <Action label="Edit balance policy" onPress={() => setOpen(true)} />;
  async function save() {
    if (!ids.length || ids.length > 20) throw new Error("Select between 1 and 20 apps.");
    if (!minutes || Number(minutes) > 10080) throw new Error("Enter a starting balance up to 10,080 minutes.");
    await savePolicy(path, { enabled, effect, appIds: ids, startingBalanceMinutes: Number(minutes) });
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
        <Text style={ui.meta}>Starting balance in minutes (applies when a member&apos;s balance is first created)</Text>
        <TextInput
          accessibilityLabel="Starting balance in minutes"
          style={ui.input}
          value={minutes}
          onChangeText={(v) => setMinutes(v.replace(/\D/g, ""))}
          keyboardType="number-pad"
        />
        <Text style={ui.meta}>
          Select regulated apps. Android Usage Access is needed to record usage, and Accessibility is needed for
          blocking.
        </Text>
        {apps.length === 0 && (
          <Text style={ui.meta}>Installed apps are available in the Android development build.</Text>
        )}
        {apps.map((app) => (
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
        {feedback}
        {!busy && <Action label="Save policy" onPress={() => void run("Saving…", save)} />}
      </Panel>
    </Section>
  );
}
