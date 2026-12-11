import { z } from "zod";
import type { ProofReviewer } from "../types/social.js";

const responseSchema = z.object({ status: z.enum(["approved", "rejected"]) });

export function createProofReviewer(url?: string, token?: string): ProofReviewer | undefined {
  if (!url) return;
  return async (task, proof) => {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: JSON.stringify({ task, proof }),
        signal: AbortSignal.timeout(5_000),
        redirect: "error",
      });
      if (!response.ok) return;
      const parsed = responseSchema.safeParse(await response.json());
      if (parsed.success) return parsed.data.status;
    } catch {
      // The persisted proof stays pending so the client can retry review.
    }
  };
}
