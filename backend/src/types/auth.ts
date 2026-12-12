import type { Types } from "mongoose";

export type GoogleIdentity = { sub?: string; nonce?: string; name?: string };
export type GoogleVerifier = (token: string) => Promise<GoogleIdentity | undefined>;
export type AuthIdentity = { userId: Types.ObjectId; sessionId: Types.ObjectId };
export type AuthContext = {
  identity: AuthIdentity;
  user: { id: string; displayName: string; avatarUrl: string | null };
};
