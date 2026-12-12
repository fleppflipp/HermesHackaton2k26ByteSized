import { z } from "zod";
import { MAX_GROUP_MEMBERS } from "../config/social.config.js";
import { appIdSchema, objectId, positionSchema } from "./social.validators.js";

const groupName = z.string().trim().min(1).max(80);
const groupDescription = z.string().trim().max(500);
const appIds = z
  .array(appIdSchema)
  .min(1)
  .max(20)
  .transform((ids) => [...new Set(ids)]);
const ruleEffect = z.enum(["block", "log"]);
const radiusMeters = z.number().positive().max(10_000);

export const createGroupSchema = z.strictObject({
  name: groupName,
  description: groupDescription.default(""),
});

export const updateGroupSchema = z.strictObject({ name: groupName, description: groupDescription });

export const joinGroupSchema = z.strictObject({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

export const groupTaskSchema = z.strictObject({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(500),
  cadence: z.enum(["once", "daily"]).default("once"),
  rewardMinutes: z.int().min(0).max(1440),
  minMemberApprovals: z
    .int()
    .min(0)
    .max(MAX_GROUP_MEMBERS - 1)
    .default(0),
  minSteps: z.int().min(1).max(100_000).optional(),
  pendingAppPolicy: z.strictObject({ appIds, effect: ruleEffect }).optional(),
  enabled: z.boolean().default(true),
});

const ruleFields = {
  name: z.string().trim().min(1).max(100),
  appIds,
  enabled: z.boolean().default(true),
};

export const groupRuleSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...ruleFields,
    type: z.literal("location"),
    effect: ruleEffect,
    config: z.union([
      z.strictObject({
        bounds: z
          .strictObject({ southWest: positionSchema, northEast: positionSchema })
          .refine(
            ({ southWest, northEast }) =>
              southWest.latitude < northEast.latitude && southWest.longitude < northEast.longitude,
            "Choose a rectangle with positive width and height that does not cross the date line",
          ),
        userIds: z.array(objectId).min(1).max(MAX_GROUP_MEMBERS),
      }),
      z.strictObject({
        position: positionSchema,
        radiusMeters,
        userIds: z.array(objectId).min(1).max(MAX_GROUP_MEMBERS),
      }),
    ]),
  }),
  z.strictObject({
    ...ruleFields,
    type: z.literal("togetherness"),
    effect: z.literal("block"),
    config: z.strictObject({
      radiusMeters,
      minMembers: z.int().min(2).max(MAX_GROUP_MEMBERS),
    }),
  }),
]);

export const balancePolicySchema = z.strictObject({
  enabled: z.boolean(),
  appIds,
  effect: ruleEffect,
  startingBalanceMinutes: z.int().min(0).max(10_080).default(0),
});
