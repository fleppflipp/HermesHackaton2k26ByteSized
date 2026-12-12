import { Types } from "mongoose";
import { zodFunction } from "openai/helpers/zod";
import { z, ZodError } from "zod";
import { ASSISTANT_ACTION_TTL_MS, NEW_GROUP_REF } from "../config/assistant.config.js";
import { AppError } from "../errors/AppError.js";
import { AssistantActionModel } from "../models/assistantAction.model.js";
import { UserModel } from "../models/user.model.js";
import type { ActionStep, AssistantReply } from "../types/assistant.js";
import { createGroupSchema, groupTaskSchema } from "../validators/group.validators.js";
import { statsWindowSchema } from "../validators/activity.validators.js";
import { objectId } from "../validators/social.validators.js";
import {
  checkApprovalThreshold,
  createGroup,
  createInvite,
  createTask,
  ensureSolo,
  getGroup,
  listGroups,
  requireOwner,
} from "./group.service.js";
import { getGroupStats } from "./usage.service.js";

// Model-facing schemas stay plain (strict tool mode forbids min/max/pattern). Arguments are
// re-validated below with the same validators the REST endpoints use.
const groupIdField = z
  .string()
  .describe(`A groupId or exact group name, or "${NEW_GROUP_REF}" for the group created earlier in the same plan`);

const proposeActionsParameters = z.object({
  message: z.string().describe("Short reply to the user that explains the plan and asks them to confirm it"),
  steps: z.array(
    z.discriminatedUnion("type", [
      z.object({ type: z.literal("create_group"), name: z.string(), description: z.string() }),
      z.object({
        type: z.literal("create_task"),
        groupId: groupIdField,
        title: z.string(),
        description: z.string().describe("Never empty; if the user gave none, one short sentence based on the title"),
        cadence: z.enum(["once", "daily"]),
        rewardMinutes: z.number().describe("Screen-time minutes earned on completion, 0 to 1440"),
        minMemberApprovals: z.number().describe("Member approvals needed; must be lower than the member count"),
        minSteps: z.number().nullable().describe("Step-count target, or null"),
        pendingAppPolicy: z
          .object({ appIds: z.array(z.string()), effect: z.enum(["block", "log"]) })
          .nullable()
          .describe("Apps blocked or logged for each member until they complete the task, or null"),
      }),
      z.object({ type: z.literal("create_invite"), groupId: groupIdField }),
    ]),
  ),
});

const getGroupParameters = z.object({ groupId: z.string().describe("A groupId or the exact group name") });

const getGroupStatsParameters = z.object({
  groupId: z
    .string()
    .nullable()
    .describe("A groupId or exact group name, or null for every group of the user (results per group)"),
  from: z.string().nullable().describe("Window start, ISO 8601 with offset, or null for all time"),
  to: z.string().nullable().describe("Window end, ISO 8601 with offset, or null for now"),
  member: z.string().nullable().describe("Only this member: their userId or display name; null for everyone"),
  appId: z.string().nullable().describe("Only this Android package name, or null for all apps"),
});

export const assistantTools = [
  zodFunction({
    name: "list_my_groups",
    description: "List the user's groups with their role, plus the id of their private solo space.",
    parameters: z.object({}),
  }),
  zodFunction({
    name: "get_group",
    description: "Get a group's members (userId, displayName, role), tasks, visible rules and balance policy.",
    parameters: getGroupParameters,
  }),
  zodFunction({
    name: "get_group_stats",
    description:
      "Statistics for one group, or for all the user's groups (groupId null), in a time window: per-member screen time per app, tasks completed, earned minutes and balance; " +
      "wallOfShame (usage logged by location rules), pendingTaskUsage and balanceExceededUsage.",
    parameters: getGroupStatsParameters,
  }),
  zodFunction({
    name: "propose_actions",
    description:
      "Propose ALL changes for this request in one call: create a group, create tasks, create an invite link. " +
      "Nothing is executed; the user confirms the plan in the app.",
    parameters: proposeActionsParameters,
  }),
];

type ToolOutcome = { output: unknown } | { proposal: { message: string; steps: ActionStep[]; summary: string[] } };

function duration(seconds: number) {
  const sign = seconds < 0 ? "-" : "";
  const total = Math.round(Math.abs(seconds) / 60);
  const hours = Math.floor(total / 60);
  return `${sign}${hours ? `${hours} h ` : ""}${total % 60} min`;
}

async function displayNames(userIds: Types.ObjectId[]) {
  const users = await UserModel.find({ _id: { $in: userIds } })
    .select("displayName")
    .lean();
  return new Map(users.map((user) => [user._id.toString(), user.displayName]));
}

async function listMyGroups(actorId: Types.ObjectId) {
  const [groups, solo] = await Promise.all([listGroups(actorId), ensureSolo(actorId)]);
  return {
    groups: groups.map(({ id, name, role, memberCount }) => ({ groupId: id, name, role, memberCount })),
    soloGroupId: solo.id,
  };
}

// Small models often pass a group's name instead of its id, so accept both.
async function resolveGroupId(actorId: Types.ObjectId, value: string) {
  const parsed = objectId.safeParse(value);
  if (parsed.success) return parsed.data;
  const { groups, soloGroupId } = await listMyGroups(actorId);
  const wanted = value.trim().toLowerCase();
  if (wanted === "solo" || wanted === "solo space") return new Types.ObjectId(soloGroupId);
  const match = groups.find((group) => group.name.toLowerCase() === wanted);
  if (match) return new Types.ObjectId(match.groupId);
  const names = groups.map((group) => `"${group.name}"`).join(", ") || "none";
  throw new AppError(
    404,
    `No group named "${value}". The user's groups: ${names}, plus the solo space.`,
    "GROUP_NOT_FOUND",
  );
}

async function describeGroup(actorId: Types.ObjectId, args: unknown) {
  const { groupId } = getGroupParameters.parse(args);
  const group = await getGroup(await resolveGroupId(actorId, groupId), actorId);
  return {
    groupId: group.id,
    name: group.name,
    yourRole: group.role,
    members: group.members.map(({ userId, role, profile }) => ({
      userId: userId.toString(),
      displayName: profile?.displayName,
      role,
    })),
    tasks: group.tasks.map((task) => ({
      taskId: task._id.toString(),
      title: task.title,
      cadence: task.cadence,
      rewardMinutes: task.rewardMinutes,
      minMemberApprovals: task.minMemberApprovals,
      pendingAppPolicy: task.pendingAppPolicy ?? null,
      enabled: task.enabled,
    })),
    rules: group.rules.map((rule) => ({
      ruleId: rule._id.toString(),
      name: rule.name,
      type: rule.type,
      appIds: rule.appIds,
      effect: rule.effect,
      enabled: rule.enabled,
    })),
    balancePolicy: group.balancePolicy,
  };
}

type StatsFilters = { member?: string; appId?: string };

async function statsForGroup(
  groupId: Types.ObjectId,
  actorId: Types.ObjectId,
  window: { from?: Date; to?: Date },
  { member, appId }: StatsFilters,
) {
  const stats = await getGroupStats(groupId, actorId, window);
  const names = await displayNames(stats.members.map((entry) => entry.userId));
  const wanted = member?.trim().toLowerCase();
  const isMember = ({ userId }: { userId: Types.ObjectId }) =>
    !wanted || userId.toString() === wanted || names.get(userId.toString())?.toLowerCase() === wanted;
  if (wanted && !stats.members.some(isMember)) {
    const members = [...names.values()].map((name) => `"${name}"`).join(", ");
    throw new AppError(404, `No member named "${member}" in this group. Members: ${members}`, "MEMBER_NOT_FOUND");
  }
  const keep = (entry: { userId: Types.ObjectId; appId: string }) =>
    isMember(entry) && (!appId || entry.appId === appId);
  const who = (userId: Types.ObjectId) => ({ userId: userId.toString(), displayName: names.get(userId.toString()) });
  return {
    members: stats.members.filter(isMember).map((entry) => {
      const apps = entry.apps.filter((app) => !appId || app.appId === appId);
      return {
        ...who(entry.userId),
        screenTime: duration(apps.reduce((total, app) => total + app.durationSeconds, 0)),
        apps: apps.map((app) => ({ appId: app.appId, time: duration(app.durationSeconds) })),
        tasksCompleted: entry.tasksCompleted,
        earnedMinutes: entry.earnedMinutes,
        balance: duration(entry.balanceSeconds),
      };
    }),
    wallOfShame: stats.wallOfShame.filter(keep).map((entry) => ({
      ...who(entry.userId),
      appId: entry.appId,
      ruleName: entry.ruleName,
      time: duration(entry.durationSeconds),
    })),
    pendingTaskUsage: stats.pendingTaskUsage.filter(keep).map((entry) => ({
      ...who(entry.userId),
      appId: entry.appId,
      taskTitle: entry.taskTitle,
      time: duration(entry.durationSeconds),
    })),
    balanceExceededUsage: stats.balanceExceededUsage.filter(keep).map((entry) => ({
      ...who(entry.userId),
      appId: entry.appId,
      time: duration(entry.durationSeconds),
    })),
  };
}

async function groupStats(actorId: Types.ObjectId, args: unknown) {
  const { groupId, from, to, member, appId } = getGroupStatsParameters.parse(args);
  const window = statsWindowSchema.parse({ ...(from && { from }), ...(to && { to }) });
  const filters = { member: member ?? undefined, appId: appId ?? undefined };
  const windowOutput = { from: window.from ?? null, to: window.to ?? null };
  if (groupId) {
    return {
      window: windowOutput,
      ...(await statsForGroup(await resolveGroupId(actorId, groupId), actorId, window, filters)),
    };
  }
  const { groups, soloGroupId } = await listMyGroups(actorId);
  const targets = [...groups, { groupId: soloGroupId, name: "Solo space" }];
  const perGroup = await Promise.all(
    targets.map(async ({ groupId: id, name }) => {
      try {
        return { groupId: id, name, ...(await statsForGroup(new Types.ObjectId(id), actorId, window, filters)) };
      } catch (error) {
        if (error instanceof AppError && error.code === "MEMBER_NOT_FOUND") return undefined;
        throw error;
      }
    }),
  );
  const matched = perGroup.filter((group) => group !== undefined);
  if (!matched.length) {
    throw new AppError(404, `No member named "${filters.member}" in any of the user's groups`, "MEMBER_NOT_FOUND");
  }
  return { window: windowOutput, groups: matched };
}

function toolError(error: unknown) {
  if (error instanceof AppError) return { code: error.code, message: error.message };
  if (error instanceof ZodError) {
    return {
      code: "INVALID_ARGUMENTS",
      issues: error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message })),
    };
  }
  throw error;
}

async function proposeActions(actorId: Types.ObjectId, args: unknown): Promise<ToolOutcome> {
  const { message, steps } = proposeActionsParameters.parse(args);
  const errors = [];
  const validated: ActionStep[] = [];
  const summary: string[] = [];
  let newGroupName: string | undefined;

  for (const [index, step] of steps.entries()) {
    const number = index + 1;
    try {
      if (step.type === "create_group") {
        if (newGroupName !== undefined) {
          throw new AppError(400, "A plan can create only one group", "ONE_GROUP_PER_PLAN");
        }
        const profile = createGroupSchema.parse({ name: step.name, description: step.description });
        newGroupName = profile.name;
        validated.push({ type: "create_group", ...profile });
        summary.push(`Create group “${profile.name}”`);
        continue;
      }

      let groupId = NEW_GROUP_REF;
      let groupName: string;
      let memberCount: number;
      if (step.groupId === NEW_GROUP_REF) {
        if (newGroupName === undefined) {
          throw new AppError(400, `Add a create_group step before using "${NEW_GROUP_REF}"`, "NEW_GROUP_MISSING");
        }
        groupName = `“${newGroupName}”`;
        memberCount = 1;
      } else {
        const resolvedId = await resolveGroupId(actorId, step.groupId);
        const group = await requireOwner(resolvedId, actorId);
        groupId = resolvedId.toString();
        if (step.type === "create_invite" && group.soloOwnerId) {
          throw new AppError(403, "Solo tasks are private", "SOLO_INVITE_FORBIDDEN");
        }
        groupName = group.soloOwnerId ? "your solo space" : `“${group.name}”`;
        memberCount = group.members.length;
      }
      if (step.type === "create_invite") {
        validated.push({ type: "create_invite", groupId });
        summary.push(`Create an invite link for ${groupName}`);
        continue;
      }

      const task = groupTaskSchema.parse({
        title: step.title,
        description: step.description,
        cadence: step.cadence,
        rewardMinutes: step.rewardMinutes,
        minMemberApprovals: step.minMemberApprovals,
        ...(step.minSteps !== null && { minSteps: step.minSteps }),
        ...(step.pendingAppPolicy && { pendingAppPolicy: step.pendingAppPolicy }),
      });
      checkApprovalThreshold(memberCount, task.minMemberApprovals);
      validated.push({ type: "create_task", groupId, task });
      const policy = task.pendingAppPolicy
        ? `; ${task.pendingAppPolicy.effect === "block" ? "blocks" : "logs"} ${task.pendingAppPolicy.appIds.join(", ")} until done`
        : "";
      summary.push(`Add ${task.cadence} task “${task.title}” (+${task.rewardMinutes} min${policy}) to ${groupName}`);
    } catch (error) {
      errors.push({ step: number, ...toolError(error) });
    }
  }

  if (!steps.length) errors.push({ step: 0, code: "NO_STEPS", message: "The plan has no steps" });
  if (errors.length) {
    return {
      output: {
        ok: false,
        errors,
        note: "Nothing was saved. Fix the steps and call propose_actions again, or explain the problem to the user.",
      },
    };
  }
  return { proposal: { message, steps: validated, summary } };
}

const readTools: Record<string, (actorId: Types.ObjectId, args: unknown) => Promise<unknown>> = {
  list_my_groups: listMyGroups,
  get_group: describeGroup,
  get_group_stats: groupStats,
};

export async function runTool(name: string, rawArguments: string, actorId: Types.ObjectId): Promise<ToolOutcome> {
  let args: unknown;
  try {
    args = JSON.parse(rawArguments);
  } catch {
    return { output: { ok: false, code: "INVALID_JSON", message: "Arguments must be a JSON object" } };
  }
  try {
    if (name === "propose_actions") return await proposeActions(actorId, args);
    const tool = readTools[name];
    if (!tool) return { output: { ok: false, code: "UNKNOWN_TOOL", message: `There is no tool named ${name}` } };
    return { output: await tool(actorId, args) };
  } catch (error) {
    return { output: { ok: false, ...toolError(error) } };
  }
}

export async function saveAction(
  actorId: Types.ObjectId,
  proposal: { steps: ActionStep[]; summary: string[] },
): Promise<NonNullable<AssistantReply["action"]>> {
  const action = await AssistantActionModel.create({
    userId: actorId,
    summary: proposal.summary,
    steps: proposal.steps,
    status: "pending",
    expiresAt: new Date(Date.now() + ASSISTANT_ACTION_TTL_MS),
  });
  return { id: action.id, summary: action.summary, expiresAt: action.expiresAt };
}

export async function confirmAction(actorId: Types.ObjectId, actionId: Types.ObjectId, linkOrigin: string) {
  const action = await AssistantActionModel.findOneAndUpdate(
    { _id: actionId, userId: actorId, status: "pending", expiresAt: { $gt: new Date() } },
    { $set: { status: "confirmed" } },
    { returnDocument: "after" },
  ).lean();
  if (!action) throw new AppError(404, "Assistant action not found or expired", "ACTION_NOT_FOUND");

  const results = [];
  let newGroupId: Types.ObjectId | undefined;
  for (const [index, step] of action.steps.entries()) {
    const number = index + 1;
    try {
      if (step.type === "create_group") {
        const group = await createGroup(actorId, { name: step.name, description: step.description });
        newGroupId = new Types.ObjectId(group.id);
        results.push({ step: number, ok: true, type: step.type, group });
        continue;
      }
      const groupId = step.groupId === NEW_GROUP_REF ? newGroupId : new Types.ObjectId(step.groupId);
      if (!groupId) throw new AppError(409, "The new group was not created", "NEW_GROUP_MISSING");
      if (step.type === "create_invite") {
        const invite = await createInvite(groupId, actorId, linkOrigin);
        results.push({ step: number, ok: true, type: step.type, groupId, invite });
        continue;
      }
      const task = await createTask(groupId, actorId, step.task);
      results.push({ step: number, ok: true, type: step.type, groupId, task });
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      results.push({ step: number, ok: false, type: step.type, error: error.message, code: error.code });
      break;
    }
  }
  return { results };
}
