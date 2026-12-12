# Decision: group invites as a link that opens the app

Date: 2026-12-12. Status: implemented on `feature/invite-deep-link`. It still needs a phone test.

## What the shared link looks like

Friends receive the link in a chat app, such as WhatsApp, Messenger or SMS, and tap it there.

| Option | Pros | Cons |
|---|---|---|
| Custom scheme only: `prezent://groups?invite=<token>` | Smallest change. Opens the app directly. Needs no web page. | Chat apps only make `http(s)` links tappable, so the friend sees plain text. Pasting it into a browser runs a search. |
| **Web link `<backend>/invite#<token>`, which opens `prezent://groups?invite=<token>`** | Tappable everywhere. The page hands off to the app, and its button is the fallback. The token stays in the `#` fragment, so it never reaches the server, proxies or logs. Needs no config, because the host is the origin of the request that created the invite. | One more public route and a small HTML page. Opens the browser for a moment before the app. In local development the link host is the dev address, such as `10.0.2.2`, so it works only on similarly configured devices. |
| Verified Android App Links (`https://` opens the app directly) | Best experience, with no browser step. | Needs a stable public HTTPS domain that serves `assetlinks.json` and the signing certificate fingerprint. We have no deployment. |

**Choice:** the web link that hands off to the custom scheme. It beats the custom-scheme-only option because people can tap it in the apps where invites are shared. It beats App Links because App Links can't work without a public domain.

**Would change:** once the backend has a public HTTPS domain, add Android App Links (`intentFilters` with `autoVerify` in `app.json` plus `/.well-known/assetlinks.json`). The app would then open with no browser step, and the link format would stay the same.

## Other details

- **The join form still accepts a pasted link or a bare token.** `readInviteToken` extracts the token, so manual paste keeps working.
- **Opening the link doesn't join the group by itself.** It opens the join form already filled in, and the user confirms. A link opened by accident can't add anyone to a group.
