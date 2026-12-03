# Research spike: "Sign in with ChatGPT"

**Question:** can players spend their ChatGPT Plus/Pro plan in this game instead of an API key?

**Status (December 2026): not built. Promising for players who run the game locally;
unconfirmed for the hosted static site.** The detailed OpenAI pages could not be read from the
development environment (`developers.openai.com` is blocked there), so this summary comes from
search results and secondary write-ups. Re-check it against the official docs before building.

## What is established

- OpenAI offers **Sign in with ChatGPT** so users can run AI requests in other tools on their
  ChatGPT plan, without an API key. Requests count against the user's plan, not a developer bill.
  Users can cap usage per app, and when the plan's limit is reached the requests stop; they are not
  billed elsewhere. ([OpenAI quickstart](https://developers.openai.com/siwc/quickstart),
  [The New Stack](https://thenewstack.io/sign-in-with-chatgpt/))
- There are two tracks:
  - **Websites / hosted commercial apps**: OAuth 2.0 authorization code + PKCE + OpenID Connect,
    with the code exchanged **on the app's backend** at `auth.openai.com`. A **limited trial for
    selected partners** (interest form). Not available to us, and we have no backend.
    ([website guide](https://developers.openai.com/siwc/website))
  - **Open-source and locally hosted clients** ("token sharing"): no approval, no client secret, no
    partner key; the client **registers dynamically** on the user's first sign-in. Reported scopes:
    `offline_access resource.invoke chatgpt.tokens.use.direct`, with
    `resource=https://api.openai.com/v1`; the token is then used with the Responses API.
    ([open-source sign-in](https://developers.openai.com/siwc/token-sharing-open-source/sign-in),
    [loginwith.ai guide](https://loginwith.ai/developers/chatgpt),
    [DEV write-up](https://dev.to/hassann/sign-in-with-chatgpt-for-developers-the-oauth-flow-plan-usage-and-what-it-means-for-your-api-bill-48f7))
  - Known open-source users include OpenCode and similar developer tools.
- Codex CLI's own login uses a fixed localhost callback (port 1455) registered to its own client,
  so another app can't reuse that registration.

## What is not confirmed (blocks a decision)

1. Whether a **static site on a public domain** (GitHub Pages / itch.io) counts as an
   "open-source client", or whether the open-source track only accepts **localhost** redirect URIs.
2. Whether `auth.openai.com` (registration and token endpoints) and the Responses API accept
   **browser requests (CORS)** with these tokens. Our CSP already allows `api.openai.com`;
   `auth.openai.com` would need adding.
3. Token lifetime and refresh from a browser (refresh tokens in IndexedDB have the same trust model
   as the remembered API keys today).

## Recommendation

- Don't build it yet. OpenRouter one-click Connect already gives a no-copy-paste login with free
  models, and copy-paste works with any ChatGPT plan today.
- When the docs can be read, try the open-source track from **`npm run dev` on localhost** first
  (the most likely to qualify). If it works, add a `chatgpt` provider kind: a PKCE + dynamic
  registration flow like `openrouterOAuth.ts`, and a Responses API call in the OpenAI adapter.
- If public static sites qualify too, enable it on the hosted build and add `auth.openai.com`
  to `PROVIDER_HOSTS`.
