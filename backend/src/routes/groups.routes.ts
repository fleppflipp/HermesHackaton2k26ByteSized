import { Router } from "express";
import {
  approveProof,
  createActivityController,
  logUsage,
  viewBalance,
  viewBalanceTransactions,
  viewStats,
  viewSubmissions,
  viewSubmission,
} from "../controllers/activity.controller.js";
import {
  addGroup,
  addInvite,
  addRule,
  addTask,
  editBalancePolicy,
  editGroup,
  editRule,
  editTask,
  openSolo,
  redeemInvite,
  removeInvite,
  uploadGroupAvatar,
  viewGroup,
  viewGroupAvatar,
  viewGroups,
} from "../controllers/group.controller.js";
import { createLocationController } from "../controllers/location.controller.js";
import { uploadProof, viewProof } from "../controllers/proof.controller.js";
import { avatarBody } from "../middlewares/avatar.middleware.js";
import { proofBody } from "../middlewares/proofUpload.middleware.js";
import type { ProofReviewer } from "../types/social.js";

export function createGroupsRouter(reviewer?: ProofReviewer) {
  const router = Router();
  const activity = createActivityController(reviewer);
  const locations = createLocationController();

  router.get("/", viewGroups);
  router.post("/", addGroup);
  router.post("/join", redeemInvite);
  router.put("/solo", openSolo);
  router.get("/:groupId", viewGroup);
  router.put("/:groupId", editGroup);
  router.post("/:groupId/invite", addInvite);
  router.delete("/:groupId/invite", removeInvite);
  router.get("/:groupId/avatar", viewGroupAvatar);
  router.put("/:groupId/avatar", avatarBody, uploadGroupAvatar);
  router.post("/:groupId/proofs", proofBody, uploadProof);
  router.get("/:groupId/proofs/:fileId", viewProof);
  router.post("/:groupId/tasks", addTask);
  router.put("/:groupId/tasks/:taskId", editTask);
  router.post("/:groupId/tasks/:taskId/submissions", activity.submitTask);
  router.get("/:groupId/submissions", viewSubmissions);
  router.get("/:groupId/submissions/:submissionId", viewSubmission);
  router.post("/:groupId/submissions/:submissionId/review", activity.retryReview);
  router.post("/:groupId/submissions/:submissionId/approvals", approveProof);
  router.post("/:groupId/rules", addRule);
  router.put("/:groupId/rules/:ruleId", editRule);
  router.post("/:groupId/rules/evaluate", activity.evaluateRules);
  router.post("/:groupId/usage", logUsage);
  router.get("/:groupId/stats", viewStats);
  router.get("/:groupId/locations", locations.viewLocations);
  router.put("/:groupId/locations/me", locations.shareLocation);
  router.delete("/:groupId/locations/me", locations.stopSharingLocation);
  router.put("/:groupId/balance-policy", editBalancePolicy);
  router.get("/:groupId/balance", viewBalance);
  router.get("/:groupId/balance/transactions", viewBalanceTransactions);

  return router;
}
