import type { Request, Response } from "express";
import { actorId, readAvatar, requestOrigin, sendAvatar } from "../http/social.http.js";
import {
  createGroup,
  createInvite,
  createRule,
  createTask,
  ensureSolo,
  getGroup,
  getGroupAvatar,
  joinGroup,
  listGroups,
  revokeInvite,
  setGroupAvatar,
  updateBalancePolicy,
  updateGroup,
  updateRule,
  updateTask,
} from "../services/group.service.js";
import {
  balancePolicySchema,
  createGroupSchema,
  groupRuleSchema,
  groupTaskSchema,
  joinGroupSchema,
  updateGroupSchema,
} from "../validators/group.validators.js";
import { objectId } from "../validators/social.validators.js";

export async function addGroup(req: Request, res: Response) {
  res.status(201).json(await createGroup(actorId(req), createGroupSchema.parse(req.body)));
}

export async function openSolo(req: Request, res: Response) {
  res.json(await ensureSolo(actorId(req)));
}

export async function viewGroups(req: Request, res: Response) {
  res.json(await listGroups(actorId(req)));
}

export async function viewGroup(req: Request, res: Response) {
  res.json(await getGroup(objectId.parse(req.params.groupId), actorId(req)));
}

export async function editGroup(req: Request, res: Response) {
  await updateGroup(objectId.parse(req.params.groupId), actorId(req), updateGroupSchema.parse(req.body));
  res.sendStatus(204);
}

export async function addInvite(req: Request, res: Response) {
  res.status(201).json(await createInvite(objectId.parse(req.params.groupId), actorId(req), requestOrigin(req)));
}

export async function removeInvite(req: Request, res: Response) {
  await revokeInvite(objectId.parse(req.params.groupId), actorId(req));
  res.sendStatus(204);
}

export async function redeemInvite(req: Request, res: Response) {
  const { token } = joinGroupSchema.parse(req.body);
  res.json(await joinGroup(actorId(req), token));
}

export async function uploadGroupAvatar(req: Request, res: Response) {
  await setGroupAvatar(objectId.parse(req.params.groupId), actorId(req), readAvatar(req));
  res.sendStatus(204);
}

export async function viewGroupAvatar(req: Request, res: Response) {
  sendAvatar(res, await getGroupAvatar(objectId.parse(req.params.groupId), actorId(req)));
}

export async function addTask(req: Request, res: Response) {
  res
    .status(201)
    .json(await createTask(objectId.parse(req.params.groupId), actorId(req), groupTaskSchema.parse(req.body)));
}

export async function editTask(req: Request, res: Response) {
  const task = await updateTask(
    objectId.parse(req.params.groupId),
    actorId(req),
    objectId.parse(req.params.taskId),
    groupTaskSchema.parse(req.body),
  );
  res.json(task);
}

export async function addRule(req: Request, res: Response) {
  res
    .status(201)
    .json(await createRule(objectId.parse(req.params.groupId), actorId(req), groupRuleSchema.parse(req.body)));
}

export async function editRule(req: Request, res: Response) {
  const rule = await updateRule(
    objectId.parse(req.params.groupId),
    actorId(req),
    objectId.parse(req.params.ruleId),
    groupRuleSchema.parse(req.body),
  );
  res.json(rule);
}

export async function editBalancePolicy(req: Request, res: Response) {
  const policy = await updateBalancePolicy(
    objectId.parse(req.params.groupId),
    actorId(req),
    balancePolicySchema.parse(req.body),
  );
  res.json(policy);
}
