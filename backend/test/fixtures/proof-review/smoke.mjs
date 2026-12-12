// Real AI review smoke test: sends every case in cases.json through the running backend (and so to Azure).
// Usage, from backend/ with the server running and AZURE_OPENAI_* set in .env:
//   node test/fixtures/proof-review/smoke.mjs [http://localhost:8080]
import { readFile } from "node:fs/promises";

const dir = new URL("./", import.meta.url);
const base = `${process.argv[2] ?? "http://localhost:8080"}/api`;
const cases = JSON.parse(await readFile(new URL("cases.json", dir), "utf8"));

async function call(path, { userId, json, body, contentType } = {}) {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      ...(userId && { "X-User-Id": userId }),
      "Content-Type": json ? "application/json" : contentType,
    },
    body: json ? JSON.stringify(json) : body,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(`${path} ${response.status} ${JSON.stringify(result)}`);
  return result;
}

const user = await call("/users", { json: { displayName: "Smoke tester" } });

let passed = 0;
for (const testCase of cases) {
  // A fresh group per case, because re-uploading the same file in one group is refused (PROOF_REUSED).
  const group = await call("/groups", { userId: user.id, json: { name: `AI smoke ${testCase.file}` } });
  const groupPath = `/groups/${group.id}`;
  const task = await call(`${groupPath}/tasks`, { userId: user.id, json: { ...testCase.task, rewardMinutes: 15 } });
  const file = await readFile(new URL(testCase.file, dir));
  const proofType = testCase.proofType ?? "screenshot";
  const { fileId } = await call(`${groupPath}/proofs?type=${proofType}`, {
    userId: user.id,
    body: file,
    contentType: testCase.mimeType,
  });
  const started = Date.now();
  const submission = await call(`${groupPath}/tasks/${task._id}/submissions`, {
    userId: user.id,
    json: { proof: { type: proofType, fileId } },
  });
  const ok = submission.aiStatus === testCase.expected;
  if (ok) passed += 1;
  console.log(
    `${ok ? "PASS" : "FAIL"} ${testCase.file} -> ${submission.aiStatus} (${submission.aiConfidence ?? "-"}, expected ${testCase.expected}, ${((Date.now() - started) / 1000).toFixed(1)} s)`,
  );
  const verdict = { status: submission.aiStatus, reason: submission.aiReason, confidence: submission.aiConfidence };
  console.log(`     model verdict: ${JSON.stringify(verdict)}`);
}
console.log(`${passed}/${cases.length} matched the expected verdict`);
process.exitCode = passed === cases.length ? 0 : 1;
