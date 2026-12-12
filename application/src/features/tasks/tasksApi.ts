import { getDocumentAsync, type DocumentPickerAsset } from "expo-document-picker";
import { File } from "expo-file-system";
import { fetch as upload } from "expo/fetch";

import { request, result, source } from "../api";

export type Criteria = {
  title: string;
  description: string;
  rewardMinutes: number;
  minMemberApprovals: number;
  minSteps?: number;
};
export type Task = Criteria & { _id: string; enabled: boolean; cadence: "once" | "daily" };
export type Media = "screenshot" | "video" | "screen_recording";
export type Recording = Exclude<Media, "screenshot">;
export type Selection = {
  type: Media;
  asset: Pick<DocumentPickerAsset, "uri" | "name" | "file" | "size">;
  mime: string;
  captured?: boolean;
  video?: { durationSeconds: number; originalDurationSeconds: number; speedMultiplier: number };
};
export type Proof = { type: Media; fileId: string } | { type: "step_count"; stepCount: number };
type Status = "pending" | "approved" | "rejected";
export type Submission = {
  _id: string;
  taskId: string;
  userId: string;
  occurrenceKey: string;
  attempt: number;
  taskSnapshot: Criteria;
  proof: Proof;
  status: Status;
  aiStatus: Status;
  aiReason?: string;
  aiConfidence?: string;
  approvedByUserIds: string[];
};
type Details = {
  role: "owner" | "member";
  tasks: Task[];
  members: { userId: string; profile?: { displayName: string } }[];
};

export async function loadTasks(id: string | undefined, signal: AbortSignal) {
  const groupId = id ?? (await request<{ id: string }>("/groups/solo", { method: "PUT", signal })).id;
  const path = "/groups/" + groupId;
  const [details, submissions] = await Promise.all([
    request<Details>(path, { signal }),
    request<Submission[]>(path + "/submissions?view=tasks", { signal }),
  ]);
  return { ...details, path, submissions };
}

function post<T>(path: string, body: unknown) {
  return request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function createTask(path: string, task: Criteria & { cadence: Task["cadence"] }) {
  return post<Task>(path + "/tasks", task);
}

export function submit(path: string, taskId: string, proof: Proof) {
  return post<Submission>(path + "/tasks/" + taskId + "/submissions", { proof });
}

export function review(path: string, submission: Submission, action: "review" | "approvals") {
  return post<Submission>(
    path + "/submissions/" + submission._id + "/" + action,
    action === "review" ? {} : { attempt: submission.attempt },
  );
}

export function deleteDraft(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Cache eviction or a file still held by a player must not undo a successful submission.
  }
}

export async function pickMedia(type: Media): Promise<Selection | undefined> {
  const image = type === "screenshot";
  const types = image ? ["image/png", "image/jpeg", "image/webp"] : ["video/mp4", "video/quicktime"];
  const pick = await getDocumentAsync({ type: types, copyToCacheDirectory: true, base64: false });
  if (pick.canceled) return;
  const asset = pick.assets[0];
  const limit = image ? 10 : 100;
  if ((asset.size ?? 0) > limit * 1024 * 1024) throw new Error("Choose a file up to " + limit + " MB.");
  const mime = asset.mimeType;
  if (!mime || !types.includes(mime))
    throw new Error(image ? "Choose a PNG, JPEG or WebP image." : "Choose an MP4 or MOV video.");
  return { type, asset, mime };
}

export async function uploadMedia(path: string, { type, asset, mime, video }: Selection): Promise<Proof> {
  const query = new URLSearchParams({ type });
  if (video && video.speedMultiplier > 1) {
    query.set("originalDurationSeconds", video.originalDurationSeconds.toFixed(3));
    query.set("speedMultiplier", video.speedMultiplier.toFixed(4));
  }
  const { uri, headers } = source(path + "/proofs?" + query.toString());
  const response = await upload(uri, {
    method: "POST",
    headers: { ...headers, "Content-Type": mime },
    body: asset.file ?? new File(asset.uri),
  });
  const { fileId } = await result<{ fileId: string }>(response);
  return { type, fileId };
}

export async function loadScreenshot(path: string, fileId: string, signal: AbortSignal) {
  const { uri, headers } = source(path + "/proofs/" + fileId);
  const response = await fetch(uri, { headers, signal });
  if (!response.ok) throw new Error("Could not load the screenshot.");
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Could not read the screenshot."));
    reader.readAsDataURL(blob);
  });
}
