import type { Types } from "mongoose";

export type MemberRole = "owner" | "member";
export type RuleEffect = "block" | "log";
export type ReviewStatus = "pending" | "approved" | "rejected";

export interface Avatar {
  data: Buffer;
  mimeType: string;
}

export interface User {
  authId?: string;
  displayName: string;
  avatar?: Avatar;
  createdAt: Date;
}

export interface GroupMember {
  userId: Types.ObjectId;
  role: MemberRole;
  joinedAt: Date;
}

export interface AppPolicy {
  appIds: string[];
  effect: RuleEffect;
}

export interface GroupTask {
  _id: Types.ObjectId;
  title: string;
  description: string;
  cadence: "once" | "daily";
  rewardMinutes: number;
  minMemberApprovals: number;
  pendingAppPolicy?: AppPolicy;
  enabled: boolean;
}

export interface Position {
  latitude: number;
  longitude: number;
}

export interface LocationRuleConfig {
  position: Position;
  radiusMeters: number;
  userIds: Types.ObjectId[];
}

export interface TogethernessRuleConfig {
  minMembers: number;
  radiusMeters: number;
}

export type GroupRule = AppPolicy & { _id: Types.ObjectId; name: string; enabled: boolean } & (
    | { type: "location"; config: LocationRuleConfig }
    | { type: "togetherness"; effect: "block"; config: TogethernessRuleConfig }
  );

export interface Group {
  name: string;
  description: string;
  avatar?: Avatar;
  members: GroupMember[];
  invite?: { tokenHash: string; expiresAt: Date };
  tasks: GroupTask[];
  rules: GroupRule[];
  policyUpdatedAt?: Date;
  createdAt: Date;
}

export type TaskProof =
  { type: "step_count"; stepCount: number } | { type: "video" | "screen_recording" | "screenshot"; fileId: string };

export interface TaskSubmission {
  groupId: Types.ObjectId;
  taskId: Types.ObjectId;
  userId: Types.ObjectId;
  occurrenceKey: string;
  proof: TaskProof;
  taskSnapshot: Pick<GroupTask, "title" | "description" | "rewardMinutes" | "minMemberApprovals">;
  aiStatus: ReviewStatus;
  approvedByUserIds: Types.ObjectId[];
  status: ReviewStatus;
  attempt: number;
  submittedAt: Date;
  completedAt?: Date;
}

export interface AppUsageEvent {
  groupId: Types.ObjectId;
  userId: Types.ObjectId;
  eventId: string;
  appId: string;
  startedAt: Date;
  durationSeconds: number;
  policyEvaluated: boolean;
  locationLogRuleIds: Types.ObjectId[];
  pendingTaskLogIds: Types.ObjectId[];
}

export type ProofReviewer = (
  task: TaskSubmission["taskSnapshot"],
  proof: TaskProof,
) => Promise<Exclude<ReviewStatus, "pending"> | undefined>;
