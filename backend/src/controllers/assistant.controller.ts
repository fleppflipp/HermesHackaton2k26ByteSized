import type { Request, Response } from "express";
import { AppError } from "../errors/AppError.js";
import { actorId, requestOrigin } from "../http/social.http.js";
import { confirmAction } from "../services/assistantTools.service.js";
import type { Assistant } from "../types/assistant.js";
import { assistantMessageSchema } from "../validators/assistant.validators.js";
import { objectId } from "../validators/social.validators.js";

export function createAssistantController(assistant?: Assistant) {
  return {
    sendMessage: async (req: Request, res: Response) => {
      if (!assistant) throw new AppError(503, "The assistant is not configured", "ASSISTANT_DISABLED");
      res.json(await assistant(actorId(req), assistantMessageSchema.parse(req.body)));
    },
    confirm: async (req: Request, res: Response) => {
      res.json(await confirmAction(actorId(req), objectId.parse(req.params.actionId), requestOrigin(req)));
    },
  };
}
