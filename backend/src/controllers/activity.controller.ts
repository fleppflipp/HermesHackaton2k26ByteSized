import type { Request, Response } from "express";
import { actorId } from "../http/social.http.js";
import { getMemberBalance, listBalanceTransactions } from "../services/balance.service.js";
import { createRuleEvaluator } from "../services/rule.service.js";
import {
  approveSubmission,
  createSubmissionService,
  getSubmission,
  listSubmissions,
} from "../services/submission.service.js";
import { getGroupStats, recordAppUsage } from "../services/usage.service.js";
import type { ProofReviewer } from "../types/social.js";
import {
  appUsageSchema,
  approveSubmissionSchema,
  evaluateRulesSchema,
  listBalanceTransactionsSchema,
  listSubmissionsSchema,
  statsWindowSchema,
  submitTaskSchema,
} from "../validators/activity.validators.js";
import { objectId } from "../validators/social.validators.js";

export function createActivityController(reviewer?: ProofReviewer) {
  const submissions = createSubmissionService(reviewer);
  const evaluate = createRuleEvaluator();

  return {
    submitTask: async (req: Request, res: Response) => {
      const { proof } = submitTaskSchema.parse(req.body);
      const submission = await submissions.submitTask(
        objectId.parse(req.params.groupId),
        objectId.parse(req.params.taskId),
        actorId(req),
        proof,
      );
      res.json(submission);
    },
    retryReview: async (req: Request, res: Response) => {
      const submission = await submissions.retryAiReview(
        objectId.parse(req.params.groupId),
        objectId.parse(req.params.submissionId),
        actorId(req),
      );
      res.json(submission);
    },
    evaluateRules: async (req: Request, res: Response) => {
      const { position } = evaluateRulesSchema.parse(req.body ?? {});
      res.json(await evaluate(objectId.parse(req.params.groupId), actorId(req), position));
    },
  };
}

export async function viewSubmissions(req: Request, res: Response) {
  const submissions = await listSubmissions(
    objectId.parse(req.params.groupId),
    actorId(req),
    listSubmissionsSchema.parse(req.query),
  );
  res.json(submissions);
}

export async function viewSubmission(req: Request, res: Response) {
  res.json(
    await getSubmission(objectId.parse(req.params.groupId), objectId.parse(req.params.submissionId), actorId(req)),
  );
}

export async function approveProof(req: Request, res: Response) {
  const { attempt } = approveSubmissionSchema.parse(req.body);
  const submission = await approveSubmission(
    objectId.parse(req.params.groupId),
    objectId.parse(req.params.submissionId),
    actorId(req),
    attempt,
  );
  res.json(submission);
}

export async function logUsage(req: Request, res: Response) {
  const event = await recordAppUsage(objectId.parse(req.params.groupId), actorId(req), appUsageSchema.parse(req.body));
  res.json(event);
}

export async function viewStats(req: Request, res: Response) {
  const stats = await getGroupStats(
    objectId.parse(req.params.groupId),
    actorId(req),
    statsWindowSchema.parse(req.query),
  );
  res.json(stats);
}

export async function viewBalance(req: Request, res: Response) {
  const balance = await getMemberBalance(objectId.parse(req.params.groupId), actorId(req));
  res.json(balance);
}

export async function viewBalanceTransactions(req: Request, res: Response) {
  const { limit } = listBalanceTransactionsSchema.parse(req.query);
  const transactions = await listBalanceTransactions(objectId.parse(req.params.groupId), actorId(req), limit);
  res.json(transactions);
}
