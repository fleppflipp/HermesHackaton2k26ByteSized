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

export interface BalancePolicy extends AppPolicy {
  enabled: boolean;
  startingBalanceMinutes: number;
}

export interface GroupTask {
  _id: Types.ObjectId;
  title: string;
  description: string;
  cadence: "once" | "daily";
  rewardMinutes: number;
  minMemberApprovals: number;
  minSteps?: number;
  pendingAppPolicy?: AppPolicy;
  enabled: boolean;
}

export interface Position {
  latitude: number;
  longitude: number;
}

export type LocationRuleConfig = { userIds: Types.ObjectId[] } & (
  | { bounds: { southWest: Position; northEast: Position }; position?: never; radiusMeters?: never }
  | { position: Position; radiusMeters: number; bounds?: never }
);

export interface TogethernessRuleConfig {
  minMembers: number;
  radiusMeters: number;
}

export type GroupRule = AppPolicy & { _id: Types.ObjectId; name: string; enabled: boolean } & (
    | { type: "location"; config: LocationRuleConfig }
    | { type: "togetherness"; effect: "block"; config: TogethernessRuleConfig }
  );

export interface Group {
  soloOwnerId?: Types.ObjectId;
  name: string;
  description: string;
  avatar?: Avatar;
  members: GroupMember[];
  invite?: { tokenHash: string; expiresAt: Date };
  tasks: GroupTask[];
  rules: GroupRule[];
  balancePolicy?: BalancePolicy;
  policyUpdatedAt?: Date;
  balancePolicyUpdatedAt?: Date;
  createdAt: Date;
}

export const mediaProofTypes = ["video", "screen_recording", "screenshot"] as const;
export type MediaProofType = (typeof mediaProofTypes)[number];
export type AiConfidence = "low" | "medium" | "high";
export type TaskProof = { type: "step_count"; stepCount: number } | { type: MediaProofType; fileId: string };
export type MediaProof = Extract<TaskProof, { fileId: string }>;

export interface TaskSubmission {
  groupId: Types.ObjectId;
  taskId: Types.ObjectId;
  userId: Types.ObjectId;
  occurrenceKey: string;
  proof: TaskProof;
  taskSnapshot: Pick<GroupTask, "title" | "description" | "rewardMinutes" | "minMemberApprovals" | "minSteps">;
  aiStatus: ReviewStatus;
  aiReason?: string;
  aiConfidence?: AiConfidence;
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
  balancePolicyLogged?: boolean;
}

export type BalanceTransactionType = "initial_grant" | "task_reward" | "app_usage";

export interface ScreenTimeBalance {
  groupId: Types.ObjectId;
  userId: Types.ObjectId;
  balanceSeconds: number;
  earnedSeconds: number;
  spentSeconds: number;
  updatedAt: Date;
}

export interface ScreenTimeTransaction {
  groupId: Types.ObjectId;
  userId: Types.ObjectId;
  type: BalanceTransactionType;
  sourceId: string;
  deltaSeconds: number;
  appId?: string;
  createdAt: Date;
}

export interface ProofVerdict {
  status: Exclude<ReviewStatus, "pending">;
  reason: string;
  confidence: AiConfidence;
}

export interface VideoFrame {
  timestampSeconds: number;
  jpeg: Buffer;
}

export type ReviewMedia =
  | { type: "screenshot"; mimeType: string; data: Buffer }
  | { type: "video" | "screen_recording"; durationSeconds: number; frames: VideoFrame[]; timelapse?: Timelapse };

export interface Timelapse {
  originalDurationSeconds: number;
  speedMultiplier: number;
}

export type ProofReviewer = (
  task: TaskSubmission["taskSnapshot"],
  media: ReviewMedia,
) => Promise<ProofVerdict | undefined>;

export interface ProofFile {
  groupId: Types.ObjectId;
  userId: Types.ObjectId;
  type: MediaProofType;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  durationSeconds?: number;
  timelapse?: Timelapse;
  claimedAt?: Date;
  createdAt: Date;
}
