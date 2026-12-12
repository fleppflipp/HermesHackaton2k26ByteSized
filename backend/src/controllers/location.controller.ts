import type { Request, Response } from "express";
import { actorId } from "../http/social.http.js";
import { createLocationSharing } from "../services/location.service.js";
import { shareLocationSchema } from "../validators/activity.validators.js";
import { objectId } from "../validators/social.validators.js";

export function createLocationController() {
  const locations = createLocationSharing();

  return {
    viewLocations: async (req: Request, res: Response) => {
      res.json(await locations.list(objectId.parse(req.params.groupId), actorId(req)));
    },
    shareLocation: async (req: Request, res: Response) => {
      const { position } = shareLocationSchema.parse(req.body);
      await locations.share(objectId.parse(req.params.groupId), actorId(req), position);
      res.status(204).end();
    },
    stopSharingLocation: async (req: Request, res: Response) => {
      await locations.stop(objectId.parse(req.params.groupId), actorId(req));
      res.status(204).end();
    },
  };
}
