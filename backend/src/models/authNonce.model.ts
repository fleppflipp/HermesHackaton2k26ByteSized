import { model, Schema } from "mongoose";

const schema = new Schema({
  nonceHash: { type: String, required: true },
  expiresAt: { type: Date, required: true },
});
schema.index({ nonceHash: 1 }, { unique: true });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const AuthNonceModel = model("AuthNonce", schema);
