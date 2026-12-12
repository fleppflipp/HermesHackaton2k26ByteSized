import { Router } from "express";
import { registerPushToken } from "../controllers/auth.controller.js";

export const pushRouter = Router();
pushRouter.put("/token", registerPushToken);
