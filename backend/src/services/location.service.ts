import type { Types } from "mongoose";
import { PRESENCE_LIFETIME_MS } from "../config/social.config.js";
import { UserModel } from "../models/user.model.js";
import type { Position } from "../types/social.js";
import { requireMembership } from "./group.service.js";

interface SharedLocation {
  position: Position;
  updatedAt: Date;
  timeout: NodeJS.Timeout;
}

/** Keeps the positions members share with a group in memory until they stop or go quiet. */
export function createLocationSharing() {
  const groupLocations = new Map<string, Map<string, SharedLocation>>();

  function forget(groupId: string, userId: string) {
    const members = groupLocations.get(groupId);
    clearTimeout(members?.get(userId)?.timeout);
    members?.delete(userId);
    if (members && !members.size) groupLocations.delete(groupId);
  }

  return {
    async share(groupId: Types.ObjectId, userId: Types.ObjectId, position: Position) {
      await requireMembership(groupId, userId);
      const group = groupId.toString();
      const user = userId.toString();
      forget(group, user);
      const members = groupLocations.get(group) ?? new Map<string, SharedLocation>();
      groupLocations.set(group, members);
      const timeout = setTimeout(() => forget(group, user), PRESENCE_LIFETIME_MS).unref();
      members.set(user, { position, updatedAt: new Date(), timeout });
    },

    async stop(groupId: Types.ObjectId, userId: Types.ObjectId) {
      await requireMembership(groupId, userId);
      forget(groupId.toString(), userId.toString());
    },

    async list(groupId: Types.ObjectId, userId: Types.ObjectId) {
      const { group } = await requireMembership(groupId, userId);
      const shared = groupLocations.get(groupId.toString());
      const locations = group.members.flatMap(({ userId: memberId }) => {
        const location = shared?.get(memberId.toString());
        return location ? [{ memberId, ...location }] : [];
      });
      const users = await UserModel.find({ _id: { $in: locations.map(({ memberId }) => memberId) } })
        .select("displayName")
        .lean();
      const names = new Map(users.map((user) => [user._id.toString(), user.displayName]));
      return locations.map(({ memberId, position, updatedAt }) => ({
        userId: memberId.toString(),
        displayName: names.get(memberId.toString()) ?? "Member",
        position,
        updatedAt,
      }));
    },
  };
}
