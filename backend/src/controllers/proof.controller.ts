import type { Request, Response } from "express";
import { actorId } from "../http/social.http.js";
import { getProofFile, saveProofFile } from "../services/proofFile.service.js";
import { proofUploadQuerySchema } from "../validators/proof.validators.js";
import { objectId } from "../validators/social.validators.js";

export async function uploadProof(req: Request, res: Response) {
  const query = proofUploadQuerySchema.parse(req.query);
  const timelapse =
    "speedMultiplier" in query
      ? { originalDurationSeconds: query.originalDurationSeconds, speedMultiplier: query.speedMultiplier }
      : undefined;
  const mimeType = req.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  res
    .status(201)
    .json(
      await saveProofFile(objectId.parse(req.params.groupId), actorId(req), query.type, req.body, mimeType, timelapse),
    );
}

export async function viewProof(req: Request, res: Response) {
  const file = await getProofFile(objectId.parse(req.params.groupId), actorId(req), objectId.parse(req.params.fileId));
  res.sendFile(file.path, {
    headers: {
      "Content-Type": file.mimeType,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
