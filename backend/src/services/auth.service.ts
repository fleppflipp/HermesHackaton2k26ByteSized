import { createHash, randomBytes } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { AppError } from "../errors/AppError.js";
import { AuthNonceModel } from "../models/authNonce.model.js";
import { SessionModel } from "../models/session.model.js";
import { UserModel } from "../models/user.model.js";
import type { GoogleVerifier } from "../types/auth.js";
import { userProfile } from "./user.service.js";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(32).toString("base64url");
const invalid = () => new AppError(401, "Invalid or expired authentication", "UNAUTHORIZED");

export function googleVerifier(clientId: string): GoogleVerifier {
  const client = new OAuth2Client();
  return async (idToken) => {
    try {
      return (await client.verifyIdToken({ idToken, audience: clientId })).getPayload();
    } catch (error) {
      if (error && typeof error === "object" && ("code" in error || "response" in error)) {
        throw new AppError(503, "Authentication service unavailable", "AUTH_UNAVAILABLE");
      }
      throw invalid();
    }
  };
}

export async function createNonce() {
  const nonce = token();
  const expiresAt = new Date(Date.now() + 5 * 60_000);
  await AuthNonceModel.create({ nonceHash: hash(nonce), expiresAt });
  return { nonce, expiresAt };
}

export async function login(idToken: string, verify: GoogleVerifier) {
  const identity = await verify(idToken);
  if (!identity?.sub || !identity.nonce) throw invalid();
  const nonce = await AuthNonceModel.findOneAndDelete({
    nonceHash: hash(identity.nonce),
    expiresAt: { $gt: new Date() },
  });
  if (!nonce) throw invalid();
  const authId = `google:${identity.sub}`;
  const displayName = identity.name?.trim().slice(0, 80) || "Google user";
  let user;
  try {
    user = await UserModel.findOneAndUpdate(
      { authId },
      { $setOnInsert: { authId, displayName } },
      { upsert: true, returnDocument: "after" },
    ).lean();
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error;
    user = await UserModel.findOne({ authId }).lean();
  }
  if (!user) throw invalid();
  const sessionToken = token();
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + 7 * 24 * 60 * 60_000);
  await SessionModel.create({ tokenHash: hash(sessionToken), userId: user._id, createdAt, expiresAt });
  return { sessionToken, expiresAt, user: userProfile(user) };
}

export async function authenticate(sessionToken: string) {
  const session = await SessionModel.findOne({ tokenHash: hash(sessionToken), expiresAt: { $gt: new Date() } }).lean();
  if (!session) throw invalid();
  const user = await UserModel.findById(session.userId).lean();
  if (!user) throw invalid();
  return { identity: { userId: user._id, sessionId: session._id }, user: userProfile(user) };
}
