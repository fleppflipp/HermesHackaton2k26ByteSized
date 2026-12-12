import { model, Schema } from "mongoose";
import type { AppUsageEvent } from "../types/social.js";

const appUsageEventSchema = new Schema<AppUsageEvent>({
  groupId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  eventId: { type: String, required: true },
  appId: { type: String, required: true },
  startedAt: { type: Date, required: true },
  durationSeconds: { type: Number, required: true },
  policyEvaluated: { type: Boolean, required: true },
  locationLogRuleIds: { type: [Schema.Types.ObjectId], required: true },
  pendingTaskLogIds: { type: [Schema.Types.ObjectId], required: true },
  balancePolicyLogged: { type: Boolean, default: false },
});

appUsageEventSchema.index({ groupId: 1, userId: 1, eventId: 1 }, { unique: true });
appUsageEventSchema.index({ groupId: 1, startedAt: 1 });

export const AppUsageEventModel = model("AppUsageEvent", appUsageEventSchema, "appUsageEvents");
