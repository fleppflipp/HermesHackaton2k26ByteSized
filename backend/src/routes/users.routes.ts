import { Router } from "express";
import { editUser, registerUser, uploadUserAvatar, viewUser, viewUserAvatar } from "../controllers/user.controller.js";
import { avatarBody } from "../middlewares/avatar.middleware.js";

export const usersRouter = Router();

usersRouter.post("/", registerUser);
usersRouter.put("/me", editUser);
usersRouter.put("/me/avatar", avatarBody, uploadUserAvatar);
usersRouter.get("/:userId/avatar", viewUserAvatar);
usersRouter.get("/:userId", viewUser);
