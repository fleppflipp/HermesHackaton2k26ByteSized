import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useVideoPlayer, VideoView, type VideoSource } from "expo-video";
import { useCallback, useEffect, useState } from "react";
import { Image, Text, View, type ImageSourcePropType } from "react-native";

import { Action, Loading, LoadError, Panel, ScreenScroll, Section, useUiStyles } from "@/components/ui";
import { getGroups, request, source, userId } from "@/features/api";
import { Choice, NewTask, ProofForm, useTaskAction } from "@/features/tasks/TaskForms";
import { loadTasks, loadScreenshot, review, type Submission } from "@/features/tasks/tasksApi";
import { useScreenData } from "@/hooks/useScreenData";

const pipiOk = require("../../assets/pipi-ok.png") as ImageSourcePropType;
const pipiSad = require("../../assets/pipi-sad.png") as ImageSourcePropType;

function mascotFor(item?: Submission): ImageSourcePropType | undefined {
  if (!item) return undefined;
  if (item.aiStatus === "approved" || item.status === "approved") return pipiOk;
  if (item.aiStatus === "rejected" || item.status === "rejected") return pipiSad;
  return undefined;
}

function Movie({ media, ready, fail }: { media: VideoSource; ready: () => void; fail: (failed: boolean) => void }) {
  const player = useVideoPlayer(media);
  useEffect(() => {
    const listener = player.addListener("statusChange", ({ status }) => {
      if (status === "error") fail(true);
    });
    return () => listener.remove();
  }, [player, fail]);
  const ui = useUiStyles();
  return <VideoView style={ui.proof} player={player} nativeControls onFirstFrameRender={ready} contentFit="contain" />;
}

function Verdict({
  item,
  path,
  refresh,
  owner,
}: {
  item: Submission;
  path: string;
  refresh: () => void;
  owner: boolean;
}) {
  const ui = useUiStyles();
  const { busy, feedback, run } = useTaskAction(refresh);
  const [show, setShow] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [image, setImage] = useState<string>();
  const [failed, setFailed] = useState(false);
  const { proof, aiStatus, status, taskSnapshot, approvedByUserIds } = item;
  const mine = item.userId === userId;
  const waiting = aiStatus === "approved" && status === "pending";
  const voted = approvedByUserIds.includes(userId ?? "");
  const media = proof.type === "step_count" ? undefined : source(path + "/proofs/" + proof.fileId);
  useEffect(() => {
    if (!show || proof.type !== "screenshot") return;
    const controller = new AbortController();
    void loadScreenshot(path, proof.fileId, controller.signal).then(
      (uri) => {
        if (!controller.signal.aborted) setImage(uri);
      },
      () => {
        if (!controller.signal.aborted) setFailed(true);
      },
    );
    return () => controller.abort();
  }, [show, path, proof]);
  const label =
    status === "approved"
      ? "Completed"
      : status === "rejected"
        ? "Proof needs another try"
        : waiting
          ? "Waiting for members"
          : "Waiting for AI review";
  return (
    <>
      <Text accessibilityLiveRegion="polite" style={[ui.label, status === "rejected" ? ui.error : ui.accent]}>
        {label}
      </Text>
      {waiting && (
        <Text style={ui.meta}>
          {approvedByUserIds.length} of {taskSnapshot.minMemberApprovals} approvals{voted ? " · You approved" : ""}
        </Text>
      )}
      {proof.type === "step_count" && (
        <Text style={ui.meta}>
          {proof.stepCount} steps · Target {taskSnapshot.minSteps}
        </Text>
      )}
      {status === "rejected" && item.aiReason && <Text style={ui.body}>{item.aiReason}</Text>}
      {media && (
        <>
          <Action
            secondary
            expanded={detailsOpen}
            label={detailsOpen ? "Hide review details" : "See review details"}
            onPress={() => {
              setDetailsOpen(!detailsOpen);
              setShow(false);
              setImage(undefined);
              setLoaded(false);
              setFailed(false);
            }}
          />
          {detailsOpen && (
            <>
              <Text style={ui.meta}>
                AI review · {aiStatus}
                {item.aiConfidence ? " · " + item.aiConfidence + " confidence" : ""}
              </Text>
              {item.aiReason && <Text style={ui.body}>{item.aiReason}</Text>}
              <Action
                secondary
                expanded={show}
                label={show ? "Hide proof" : "View proof"}
                onPress={() => {
                  setShow(!show);
                  setImage(undefined);
                  setLoaded(false);
                  setFailed(false);
                }}
              />
            </>
          )}
        </>
      )}
      {show && failed && <Text style={[ui.body, ui.error]}>Could not display this proof. Close it and retry.</Text>}
      {show && !failed && !loaded && <Loading label="Loading proof..." />}
      {show &&
        media &&
        (proof.type === "screenshot" ? (
          image && (
            <Image
              onLoad={() => setLoaded(true)}
              onError={() => setFailed(true)}
              source={{ uri: image }}
              style={{ width: ui.proof.width, height: ui.proof.height }}
              accessibilityLabel="Submitted screenshot"
              resizeMode="contain"
            />
          )
        ) : (
          <Movie fail={setFailed} media={media} ready={() => setLoaded(true)} />
        ))}
      {feedback}
      {!busy && aiStatus === "pending" && (mine || owner) && (
        <Action
          label="Retry AI review"
          onPress={() => void run("Reviewing proof…", () => review(path, item, "review"))}
        />
      )}
      {!busy && waiting && !mine && !voted && (!media || (show && loaded && !failed)) && (
        <Action label="Approve proof" onPress={() => void run("Approving…", () => review(path, item, "approvals"))} />
      )}
    </>
  );
}

function TaskList({ id, select, submissionId }: { id?: string; select: (id?: string) => void; submissionId?: string }) {
  const ui = useUiStyles();
  const load = useCallback(
    async (signal: AbortSignal) => {
      const [groups, board] = await Promise.all([getGroups(signal), loadTasks(id, signal)]);
      const selected = submissionId
        ? await request<Submission>(board.path + "/submissions/" + submissionId, { signal }).then(
            (item) => ({ item }),
            () => ({ error: true }),
          )
        : undefined;
      return { groups, ...board, selected };
    },
    [id, submissionId],
  );
  const { state, refresh, refreshing } = useScreenData(load);
  const pending = state.status === "ready" && state.data.submissions.some((s) => s.status === "pending");
  useFocusEffect(
    useCallback(() => {
      if (!pending) return;
      const timer = setInterval(refresh, 30000);
      return () => clearInterval(timer);
    }, [pending, refresh]),
  );
  if (state.status === "loading")
    return (
      <ScreenScroll>
        <Loading label="Loading tasks…" />
      </ScreenScroll>
    );
  if (state.status === "error")
    return (
      <ScreenScroll>
        <LoadError message="Could not load tasks." retry={refresh} />
        {id && <Action label="Back to solo" onPress={() => select()} />}
      </ScreenScroll>
    );
  const { groups, path, tasks, submissions, members, role } = state.data;
  const owner = role === "owner";
  const today = new Date().toISOString().slice(0, 10);
  const current = submissions.filter(
    (s) => s.userId === userId && (s.occurrenceKey === "once" || s.occurrenceKey === today),
  );
  const active = tasks.filter((t) => t.enabled);
  const inbox = submissions.filter(
    (s) =>
      s.status === "pending" &&
      s._id !== (state.data.selected && "item" in state.data.selected ? state.data.selected.item._id : undefined) &&
      (s.userId === userId
        ? !current.includes(s) || !active.some((t) => t._id === s.taskId)
        : s.aiStatus === "pending"
          ? owner
          : !s.approvedByUserIds.includes(userId ?? "")),
  );
  const done = current.filter((s) => s.status === "approved");
  return (
    <ScreenScroll refreshing={refreshing} onRefresh={refresh}>
      {groups.length > 0 && (
        <View style={ui.choices}>
          <Choice label="Solo" selected={!id} onPress={() => select()} />
          {groups.map((g) => (
            <Choice key={g.id} label={g.name} selected={id === g.id} onPress={() => select(g.id)} />
          ))}
        </View>
      )}
      {state.data.selected && (
        <Section title="Selected submission">
          {"error" in state.data.selected ? (
            <LoadError message="Could not open this submission. It may no longer be available." retry={refresh} />
          ) : (
            state.data.selected.item &&
            (() => {
              const item = state.data.selected.item;
              const task = active.find((t) => t._id === item.taskId);
              const canRetry =
                item.userId === userId &&
                item.status === "rejected" &&
                task &&
                (task.cadence === "once" ? item.occurrenceKey === "once" : item.occurrenceKey === today);
              return (
                <Panel>
                  <Text style={ui.title}>{item.taskSnapshot.title}</Text>
                  {item.status === "approved" && (
                    <Text style={ui.accent}>+{item.taskSnapshot.rewardMinutes} min earned</Text>
                  )}
                  <Text style={ui.body}>{item.taskSnapshot.description}</Text>
                  <Verdict
                    key={item._id + "-" + item.attempt}
                    item={item}
                    path={path}
                    refresh={refresh}
                    owner={owner}
                  />
                  {canRetry && (
                    <ProofForm key={item.attempt} task={task} path={path} solo={!id} refresh={refresh} rejected />
                  )}
                </Panel>
              );
            })()
          )}
        </Section>
      )}
      <Panel>
        <Text accessibilityRole="header" style={ui.title}>
          {done.reduce((sum, s) => sum + s.taskSnapshot.rewardMinutes, 0)} min earned
        </Text>
        <Text style={ui.meta}>One-time tasks and today’s daily tasks (UTC)</Text>
        {owner && <NewTask path={path} refresh={refresh} others={members.length - 1} />}
      </Panel>
      {inbox.length > 0 && (
        <Section title={"Pending reviews · " + inbox.length}>
          <View style={ui.cards}>
            {inbox.map((s) => (
              <Panel key={s._id + "-" + s.attempt}>
                <Text style={ui.meta}>
                  {s.userId === userId
                    ? "You"
                    : (members.find((m) => m.userId === s.userId)?.profile?.displayName ?? "Member")}{" "}
                  · {s.occurrenceKey === "once" ? "One-time" : s.occurrenceKey}
                </Text>
                <Text style={ui.title}>{s.taskSnapshot.title}</Text>
                <Text style={ui.body}>{s.taskSnapshot.description}</Text>
                <Verdict item={s} path={path} refresh={refresh} owner={owner} />
              </Panel>
            ))}
          </View>
        </Section>
      )}
      <Section title="My tasks">
        <View style={ui.cards}>
          {active.length === 0 && (
            <Text style={ui.meta}>
              {owner ? "Add a task to start earning screen time." : "The group owner hasn’t added any tasks yet."}
            </Text>
          )}
          {active.map((task) => {
            const item = current.find((s) => s.taskId === task._id);
            const criteria = item && item.status !== "rejected" ? item.taskSnapshot : task;
            const mascot = mascotFor(item);
            return (
              <Panel key={task._id}>
                <View style={ui.inlineSummary}>
                  <Text style={[ui.title, ui.rowCopy]}>{criteria.title}</Text>
                  <Text style={[ui.label, ui.accent]}>+{criteria.rewardMinutes} min</Text>
                </View>
                <View style={mascot ? ui.taskRow : undefined}>
                  <View style={mascot ? ui.taskBody : ui.cards}>
                    <Text style={ui.body}>{criteria.description}</Text>
                    <Text style={ui.meta}>
                      {task.cadence === "daily" ? "Daily" : "One-time"}
                      {criteria.minSteps ? " · " + criteria.minSteps + " steps" : ""}
                      {criteria.minMemberApprovals
                        ? " · " +
                          criteria.minMemberApprovals +
                          " member approval" +
                          (criteria.minMemberApprovals === 1 ? "" : "s")
                        : ""}
                    </Text>
                    {item && (
                      <Verdict
                        key={item._id + "-" + item.attempt}
                        item={item}
                        path={path}
                        refresh={refresh}
                        owner={owner}
                      />
                    )}
                    {(!item || item.status === "rejected") && (
                      <ProofForm
                        key={item?.attempt ?? 0}
                        task={task}
                        path={path}
                        solo={!id}
                        refresh={refresh}
                        rejected={Boolean(item)}
                      />
                    )}
                  </View>
                  {mascot && (
                    <Image
                      accessible={false}
                      importantForAccessibility="no"
                      source={mascot}
                      style={{
                        width: ui.mascot.width,
                        height: ui.mascot.height,
                        flexShrink: ui.mascot.flexShrink,
                      }}
                      resizeMode="contain"
                    />
                  )}
                </View>
              </Panel>
            );
          })}
        </View>
      </Section>
    </ScreenScroll>
  );
}

export function TasksScreen() {
  const { groupId, submissionId, notificationId } = useLocalSearchParams<{
    groupId?: string;
    submissionId?: string;
    notificationId?: string;
  }>();
  const validGroup = groupId === undefined || groupId === "solo" || /^[a-f0-9]{24}$/i.test(groupId);
  const validSubmission = submissionId === undefined || /^[a-f0-9]{24}$/i.test(submissionId);
  if (!validGroup || !validSubmission)
    return (
      <ScreenScroll>
        <Text>Invalid notification link.</Text>
      </ScreenScroll>
    );
  return (
    <ScopedTasks
      key={notificationId ?? groupId ?? "solo"}
      initialId={groupId === "solo" ? undefined : groupId}
      submissionId={submissionId}
    />
  );
}

function ScopedTasks({ initialId, submissionId }: { initialId?: string; submissionId?: string }) {
  const [id, select] = useState(initialId);
  return (
    <TaskList key={id ?? "solo"} id={id} select={select} submissionId={id === initialId ? submissionId : undefined} />
  );
}
