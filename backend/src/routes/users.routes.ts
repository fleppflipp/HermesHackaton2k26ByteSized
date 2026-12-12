import { Router } from "express";
import { editUser, uploadUserAvatar, viewStreak, viewUser, viewUserAvatar } from "../controllers/user.controller.js";
import { avatarBody } from "../middlewares/avatar.middleware.js";

export const usersRouter = Router();

usersRouter.get("/me/streak", viewStreak);
usersRouter.put("/me", editUser);
usersRouter.put("/me/avatar", avatarBody, uploadUserAvatar);
usersRouter.get("/:userId/avatar", viewUserAvatar);
usersRouter.get("/:userId", viewUser);
