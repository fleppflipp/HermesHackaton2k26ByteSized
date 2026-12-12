import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { LocationMap, type MapBounds, type MapZone } from "@/components/LocationMap";
import { Action, ActionFeedback, LoadError, Loading, Panel, TextField, useUiStyles } from "@/components/ui";
import { request, sendJson } from "@/features/api";
import { useAsyncAction } from "@/hooks/useAsyncAction";
import type { Position } from "@/hooks/useLocation";
import { useScreenData } from "@/hooks/useScreenData";
import { syncOnce } from "@/sync/ruleSync";
import { useTheme } from "@/theme/useTheme";
import { getInstalledApps } from "../../../modules/app-blocker";
import type { GroupDetails } from "./groupsApi";
import modules from "./LocationRules.module.css";

type LocationRule = {
  _id: string;
  type: "location";
  name: string;
  effect: "block" | "log";
  enabled: boolean;
  appIds: string[];
  config: Omit<MapZone, "name"> & { userIds: string[] };
};
type Details = GroupDetails & { rules: (LocationRule | { type: "togetherness" })[] };
type Marker = { label: string; position: Position; self: boolean };

export function LocationRules({
  groupId,
  markers,
  position,
}: {
  groupId: string;
  markers: Marker[];
  position: Position | null;
}) {
  const ui = useUiStyles();
  const path = `/groups/${encodeURIComponent(groupId)}`;
  const load = useCallback((signal: AbortSignal) => request<Details>(path, { signal }), [path]);
  const { state, refresh } = useScreenData(load);
  const [editing, setEditing] = useState<LocationRule | "new" | null>(null);
  const { busy, error, run } = useAsyncAction(refresh);
  if (state.status === "loading") return <Loading label="Loading location rules…" />;
  const details = state.data;
  if (!details) return <LoadError message="Could not load location rules." retry={refresh} />;
  const rules = details.rules.filter((rule): rule is LocationRule => rule.type === "location");
  const zones = rules.filter((rule) => rule.enabled).map((rule) => ({ ...rule.config, name: rule.name }));
  const owner = details.role === "owner";
  return (
    <>
      {state.status === "error" && <LoadError message="Could not refresh location rules." retry={refresh} />}
      {editing ? (
        <ZoneEditor
          key={editing === "new" ? "new" : editing._id}
          path={path}
          rule={editing === "new" ? undefined : editing}
          details={details}
          markers={markers}
          zones={zones}
          position={position}
          close={() => setEditing(null)}
          saved={refresh}
        />
      ) : (
        <LocationMap markers={markers} zones={zones} />
      )}
      {rules.length === 0 && <Text style={ui.meta}>No location rules yet.</Text>}
      {rules.map((rule) => (
        <Panel key={rule._id}>
          <Text style={ui.label}>
            {rule.name} · {rule.enabled ? "Enabled" : "Disabled"}
          </Text>
          <Text style={ui.meta}>
            {rule.effect === "block" ? "Blocks" : "Logs"}: {rule.appIds.join(", ")}
          </Text>
          <Text style={ui.meta}>
            Members:{" "}
            {rule.config.userIds
              .map((id) => details.members.find((m) => m.userId === id)?.profile?.displayName ?? "Member")
              .join(", ")}
          </Text>
          {owner && !editing && (
            <>
              <Action
                secondary
                label="Edit zone"
                disabled={Boolean(busy)}
                onPress={() => {
                  setEditing(rule);
                }}
              />
              <Action
                secondary
                label={rule.enabled ? "Disable rule" : "Enable rule"}
                disabled={Boolean(busy)}
                onPress={() =>
                  void run("Saving…", async () => {
                    await sendJson(`${path}/rules/${rule._id}`, "PUT", {
                      name: rule.name,
                      type: rule.type,
                      effect: rule.effect,
                      appIds: rule.appIds,
                      config: rule.config,
                      enabled: !rule.enabled,
                    });
                    await syncOnce(position ?? undefined);
                  })
                }
              />
            </>
          )}
        </Panel>
      ))}
      <ActionFeedback busy={busy} error={error} />
      {owner && !editing && (
        <Action
          label="Add blocked zone"
          onPress={() => {
            setEditing("new");
          }}
        />
      )}
      {!owner && <Text style={ui.meta}>The group owner manages location rules.</Text>}
      <Text style={ui.meta}>
        Blocking needs Android Accessibility and location access. Background location keeps rules updated when you leave
        Prezent.
      </Text>
    </>
  );
}

function ZoneEditor({
  path,
  rule,
  details,
  markers,
  zones,
  position,
  close,
  saved,
}: {
  path: string;
  rule?: LocationRule;
  details: Details;
  markers: Marker[];
  zones: MapZone[];
  position: Position | null;
  close: () => void;
  saved: () => void;
}) {
  const ui = useUiStyles();
  const [name, setName] = useState(rule?.name ?? "");
  const [bounds, setBounds] = useState<MapBounds | null>(rule?.config.bounds ?? null);
  const [ids, setIds] = useState(rule?.appIds ?? []);
  const [targets, setTargets] = useState(rule?.config.userIds ?? details.members.map((m) => m.userId));
  const { state: appsState, refresh: loadApps } = useScreenData(getInstalledApps);
  const apps = appsState.status === "loading" ? [] : (appsState.data ?? []);
  const appsLoading = appsState.status === "loading";
  const appsError = appsState.status === "error";
  const [picker, setPicker] = useState<"members" | "apps" | null>(null);
  const { busy, error, run } = useAsyncAction();
  async function save() {
    if (!name.trim()) throw new Error("Enter a zone name.");
    if (
      !bounds ||
      bounds.southWest.latitude >= bounds.northEast.latitude ||
      bounds.southWest.longitude >= bounds.northEast.longitude
    )
      throw new Error("Tap two opposite corners to select a rectangle.");
    if (!ids.length || ids.length > 20) throw new Error("Select between 1 and 20 apps.");
    if (!targets.length) throw new Error("Select at least one group member.");
    await sendJson(`${path}/rules${rule ? `/${rule._id}` : ""}`, rule ? "PUT" : "POST", {
      name: name.trim(),
      type: "location",
      effect: rule?.effect ?? "block",
      enabled: rule?.enabled ?? true,
      appIds: ids,
      config: { bounds, userIds: targets },
    });
    saved();
    close();
    await syncOnce(position ?? undefined);
  }
  return (
    <Panel>
      <TextField label="Zone name" value={name} onChangeText={setName} maxLength={100} editable={!busy} />
      <Text style={ui.meta}>Move and zoom the map, then tap two opposite corners. Tap again to redraw.</Text>
      <LocationMap markers={markers} zones={zones} editing={!busy} draft={bounds} onBoundsChange={setBounds} />
      <Text style={ui.meta}>{bounds ? "Rectangle selected" : "Select both corners on the map"}</Text>
      <View pointerEvents={busy ? "none" : "auto"}>
        <SearchDropdown
          label="Affected members"
          placeholder="Choose members"
          searchLabel="Search members"
          options={details.members.map((member) => ({
            id: member.userId,
            label: member.profile?.displayName ?? "Member",
          }))}
          selected={targets}
          onChange={setTargets}
          open={picker === "members"}
          onToggle={() => setPicker(picker === "members" ? null : "members")}
        />
        <SearchDropdown
          label="Blocked apps"
          placeholder="Choose apps"
          searchLabel="Search apps"
          options={[
            ...apps.map((app) => ({ id: app.packageName, label: app.appName })),
            ...ids.filter((id) => !apps.some((app) => app.packageName === id)).map((id) => ({ id, label: id })),
          ]}
          selected={ids}
          onChange={setIds}
          max={20}
          open={picker === "apps"}
          onToggle={() => setPicker(picker === "apps" ? null : "apps")}
        />
        {appsLoading && <Loading label="Loading installed apps…" />}
        {appsError && <LoadError message="Could not load installed apps." retry={loadApps} />}
        {!appsLoading && !appsError && apps.length === 0 && (
          <Text style={ui.meta}>Installed apps are available in the Android development build.</Text>
        )}
      </View>
      <ActionFeedback busy={busy} error={error} />
      <Action label="Save zone" disabled={Boolean(busy)} onPress={() => void run("Saving…", save)} />
      <Action secondary label="Cancel" disabled={Boolean(busy)} onPress={close} />
    </Panel>
  );
}

function SearchDropdown({
  label,
  placeholder,
  searchLabel,
  options,
  selected,
  onChange,
  open,
  onToggle,
  max,
}: {
  label: string;
  placeholder: string;
  searchLabel: string;
  options: { id: string; label: string }[];
  selected: string[];
  onChange: (ids: string[]) => void;
  open: boolean;
  onToggle: () => void;
  max?: number;
}) {
  const ui = useUiStyles();
  const styles = modules[useTheme()];
  const [search, setSearch] = useState("");
  const names = selected.map((id) => options.find((option) => option.id === id)?.label ?? id);
  const visible = options.filter((option) =>
    `${option.label} ${option.id}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <View style={styles.field}>
      <Text style={ui.meta}>
        {label}
        {selected.length ? ` · ${selected.length}${max ? `/${max}` : ""} selected` : ""}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={styles.trigger}
      >
        <Text numberOfLines={1} style={[ui.body, styles.summary]}>
          {names.length ? names.join(", ") : placeholder}
        </Text>
        <Text style={ui.accent}>{open ? "Close ▴" : "▾"}</Text>
      </Pressable>
      {open && (
        <View style={styles.dropdown}>
          <TextField
            label={searchLabel}
            value={search}
            onChangeText={setSearch}
            autoCorrect={false}
            autoCapitalize="none"
          />
          <ScrollView style={styles.options} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {visible.length === 0 && <Text style={[ui.meta, styles.empty]}>No matching results.</Text>}
            {visible.map((option) => {
              const checked = selected.includes(option.id);
              const disabled = !checked && max !== undefined && selected.length >= max;
              return (
                <Pressable
                  key={option.id}
                  accessibilityRole="checkbox"
                  accessibilityLabel={option.label}
                  accessibilityState={{ checked, disabled }}
                  disabled={disabled}
                  onPress={() =>
                    onChange(checked ? selected.filter((id) => id !== option.id) : [...selected, option.id])
                  }
                  style={[styles.option, checked && styles.selected, disabled && styles.disabled]}
                >
                  <Text style={[ui.body, styles.summary]}>{option.label}</Text>
                  <Text style={ui.accent}>{checked ? "✓" : "○"}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}
    </View>
  );
}
