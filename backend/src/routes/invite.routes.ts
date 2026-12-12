import { createHash } from "node:crypto";
import { Router } from "express";

// Chat apps only make http(s) links tappable, so shared invites open this page, which hands off to the app's deep link.
const script = `
const token = location.hash.slice(1);
const open = document.getElementById("open");
const status = document.getElementById("status");
if (/^[A-Za-z0-9_-]{43}$/.test(token)) {
  open.href = "prezent://groups?invite=" + token;
  location.replace(open.href);
} else {
  status.textContent = "This invite link is incomplete. Ask for a new one.";
  open.hidden = true;
}
`;

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Join a Prezent group</title>
<style>
body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; box-sizing: border-box; font-family: system-ui, sans-serif; background: #f8f4eb; color: #1f2a24; text-align: center; }
main { max-width: 360px; }
a { display: inline-block; margin-top: 12px; padding: 14px 28px; border-radius: 999px; background: #255a49; color: #fffdf8; font-weight: 600; text-decoration: none; }
</style>
</head>
<body>
<main>
<h1>You're invited to a Prezent group</h1>
<p id="status">If Prezent does not open, tap the button. Install the app first if you don't have it.</p>
<a id="open" href="prezent://groups">Open in Prezent</a>
</main>
<script>${script}</script>
</body>
</html>`;

const contentSecurityPolicy = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  `script-src 'sha256-${createHash("sha256").update(script).digest("base64")}'`,
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

export const inviteRouter = Router();

inviteRouter.get("/", (_req, res) => {
  res
    .set({ "Content-Security-Policy": contentSecurityPolicy, "Referrer-Policy": "no-referrer" })
    .type("html")
    .send(page);
});
