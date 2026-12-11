import { model, Schema } from "mongoose";
import type { Avatar, User } from "../types/social.js";

export const avatarSchema = new Schema<Avatar>(
  {
    data: { type: Buffer, required: true, select: false },
    mimeType: { type: String, required: true },
  },
  { _id: false },
);

const userSchema = new Schema<User>(
  {
    authId: { type: String, select: false },
    displayName: { type: String, required: true },
    avatar: avatarSchema,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

userSchema.index({ authId: 1 }, { unique: true, sparse: true });

export const UserModel = model("User", userSchema, "users");
