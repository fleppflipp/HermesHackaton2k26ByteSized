import type { Types } from "mongoose";
import { AppError } from "../errors/AppError.js";
import { UserModel } from "../models/user.model.js";
import type { Avatar, User } from "../types/social.js";

export function userProfile(user: Pick<User, "displayName" | "avatar"> & { _id: Types.ObjectId }) {
  return {
    id: user._id.toString(),
    displayName: user.displayName,
    avatarUrl: user.avatar?.mimeType ? `/api/users/${user._id.toString()}/avatar` : null,
  };
}

export async function createUser(profile: { displayName: string }) {
  const user = await UserModel.create(profile);
  return userProfile(user);
}

export async function requireUser(userId: Types.ObjectId) {
  const user = await UserModel.findById(userId).lean();
  if (!user) throw new AppError(404, "User not found", "USER_NOT_FOUND");
  return user;
}

export async function updateUser(userId: Types.ObjectId, profile: { displayName: string }) {
  const user = await UserModel.findByIdAndUpdate(userId, { $set: profile }, { returnDocument: "after" }).lean();
  if (!user) throw new AppError(404, "User not found", "USER_NOT_FOUND");
  return userProfile(user);
}

export async function setUserAvatar(userId: Types.ObjectId, avatar: Avatar) {
  const result = await UserModel.updateOne({ _id: userId }, { $set: { avatar } });
  if (!result.matchedCount) throw new AppError(404, "User not found", "USER_NOT_FOUND");
}

export async function getUserAvatar(userId: Types.ObjectId) {
  const user = await UserModel.findById(userId).select("+avatar.data");
  if (!user?.avatar?.data) throw new AppError(404, "Avatar not found", "AVATAR_NOT_FOUND");
  return user.avatar;
}
