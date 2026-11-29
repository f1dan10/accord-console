# Pyrsis Accord Console

A browser-based multiplayer negotiation game for classroom wargaming, built for
the MIT Wargaming Lab. Delegations table draft agreements, endorse or object to
each other's texts, and file press statements that Claude scores. A facilitator
runs the clock, fires news injects, and can hand any seat to an AI player.

Each game is loaded from a **cartridge**: a scenario file that defines the
delegations, the issues and options, how each delegation ranks them, the
injects, and the press settings.

- **Live site:** https://dh8heb3j78swh.cloudfront.net/
- **Stack:** React + Vite frontend on S3/CloudFront; AWS Lambda, DynamoDB,
  Cognito and Bedrock (Claude) behind an HTTP API, deployed with AWS SAM.

---

## Contents

- [Signing in](#signing-in)
- [Running a game](#running-a-game)
- [Local development](#local-development)
- [Tests](#tests)
- [Project structure](#project-structure)
- [Cartridges and game types](#cartridges-and-game-types)
- [Deploying](#deploying)
- [Troubleshooting](#troubleshooting)

---

## Signing in

Everyone signs in with their own account (email + password, confirmed by a
6-digit emailed code). The sign-in page has a **How to sign in** panel with
these same steps.

**Professors**

1. Another professor invites you from their dashboard (**Invite or manage
   professors**). The app does not send an email itself: they copy the invite
   link it shows and send it to you.
2. Open the link. It fills in your email. Create your account with **that
   exact address** and a password of 8+ characters with a number.
3. Enter the 6-digit code from your email (check spam).
4. You land on the professor dashboard.

Professors listed in the `ProfessorEmails` deployment parameter don't need an
invite and can't be removed in the app.

**Students** create an account, then enter the **join word** their professor
gives them and wait to be assigned a delegation.

**Roles** (`professor` / `student`) are stamped on the sign-in token by a
Cognito Lambda (`backend/auth/preToken.mjs`) from a server-side list, so they
can't be set from the browser. Someone who made an account *before* being
invited gets the professor role after signing out and back in.

A separate **designer key**, entered once per browser under Settings on the
professor dashboard, shows raw scoring detail in the facilitator console.

## Running a game

1. **New game** on the dashboard: pick a scenario from the shared library (or
   the built-in template), name the game, set the clock, and choose which seats
   start as AI. You can also continue from a saved session export.
2. Share the **join word**. Students join; assign each one a delegation or an
   observer seat from the players panel.
3. Open the **facilitator console** and start the clock. Keep this tab open:
   **AI seats only act while the facilitator console is open.**
4. During play: fire injects (or let the cartridge's schedule fire them), open
   press windows, set moods, post announcements, and message delegations.
5. **Pause for next class** holds everything for a later session; **End game**
   closes it. **Reveal scores** shows results for the debrief.

Other views: the **projector** view (`?game=<id>&view=projector`) for the room
display, and **observer** seats that see a delegation's screen read-only.

## Local development

**Requires** Node.js `^20.19.0` or `>=22.12.0` (Vite 8).

```bash
npm install
cp .env.example .env.local     # Windows PowerShell: Copy-Item .env.example .env.local
npm run dev                    # http://localhost:5173
```

`.env.local` is gitignored. `.env.example` already holds the values for the
lab's deployed stack, so a plain copy works. Vite bakes `VITE_*` variables into
the build, so **restart `npm run dev` after editing `.env.local`.**

| Variable | Where it comes from |
| --- | --- |
| `VITE_API_URL` | `ApiUrl` output of `sam deploy` (no trailing slash) |
| `VITE_COGNITO_USER_POOL_ID` | `UserPoolId` output |
| `VITE_COGNITO_CLIENT_ID` | `UserPoolClientId` output |

Local dev talks to the **real deployed backend**, so games you create locally
are real games in the shared tables.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve `dist/` locally |
| `npm test` | Frontend unit tests |
| `npm run lint` | Oxlint |
| `npm run deploy:web` | Build and publish the frontend (see [Deploying](#deploying)) |

## Tests

```bash
npm test                                 # engine, cartridge and chat tests
cd backend/games && npm run check        # games API tests (in-memory store, no AWS)
cd backend/builder && npm install && npm run check   # scenario builder tests (no AWS)
```

- `src/engine.test.mjs`: scoring, red lines, and AI-seat decisions on a small
  made-up cartridge.
- `src/cartridge.test.mjs`: parsing and checking cartridges. The Istanbul tests
  **skip** unless `scenarios/istanbul_mit_abridged_v1.json` is present. That
  folder is gitignored because it holds delegations' private rankings; ask a
  team member for the file.
- `src/chat.test.mjs`: chat helpers.
- `src/builder.test.mjs`: the AI builder's chat state and turning a draft into
  a cartridge.
- `backend/games/test.mjs`: permissions, game lifecycle, join codes, the
  scenario library, and game-type checks.
- `backend/builder/test.mjs`: the builder's permissions, limits and jobs, with
  a stand-in for the model.
- `backend/games/smoke.mjs`: a manual end-to-end run against the deployed API
  (usage in the comment at the top of the file).

## Project structure

```
src/
  App.jsx             UI: sign-in, dashboards, facilitator, player, projector views
  engine.js           scoring and AI-seat decisions (pure, no React)
  cartridge.js        cartridge parser, normalizer, checks, game types, editing helpers
  ScenarioEditor.jsx  forms editor for cartridges
  ScenarioChat.jsx    AI chat that builds a cartridge from questions
  builder.js          the chat's state and job polling
  chat.js             delegation and GM chat helpers
  auth.js             Cognito sign-in and sign-up
  api.js              calls to the backend with the signed-in user's token
  storage.js          per-game shared state
backend/
  template.yaml       SAM stack: API, Cognito, DynamoDB tables, Lambdas, S3 + CloudFront
  games/              games, members, join codes, professors and scenario library API
  ai/                 Claude via Bedrock (statement scoring, AI communiqués); sign-in required
  builder/            AI scenario builder: job API and the worker that calls Claude; professors only
  auth/preToken.mjs   stamps professor or student on the token
scripts/deploy-web.sh frontend publish
```

## Cartridges and game types

Professors manage cartridges under **Scenarios** on the dashboard: upload a
`.js` or `.json` file, build one with **Build with AI**, or edit one in the
forms editor. Every upload is checked (`checkCartridge` in `cartridge.js`):
**hard** findings block saving; **advisory** ones are design notes.

**Build with AI** asks one question at a time, offering a recommended answer,
an alternative, or your own, then drafts the scenario (a few minutes; keep the
page open). The draft opens in the editor and is saved only when you save it.
The AI can't search the web, so check its facts and rankings before class. It
builds `accord` games, and each professor has a daily limit.

The library is shared by all professors; only the uploader can replace or
delete a scenario. A game keeps **its own copy** of the scenario, so editing
the library never changes a game already created.

Every cartridge has a **game type** (`mode`):

| Type | Meaning | Scoring |
| --- | --- | --- |
| `accord` | Cooperative: all delegations work toward one deal | Implemented |
| `standoff` | Zero-sum: one side wins, one loses | Not yet |
| `estimate` | One team manages an external crisis | Not yet |

Standoff and estimate cartridges can be authored and played, but the app says
plainly that they can't be scored yet. To add a rubric, implement it and set
`implemented: true` for that type in `GAME_MODES` (`cartridge.js`). The server
keeps its own copy of the type list in `backend/games/app.mjs`; keep the two in
step.

## Deploying

Needs the AWS CLI and SAM CLI, signed in to the lab account (region
`us-east-2`).

**Backend** (API, tables, Cognito, Lambdas):

```bash
cd backend
sam build
sam deploy            # first time on a machine: sam deploy --guided
```

Parameters: `ProfessorEmails` (comma-separated permanent professors),
`AllowedOrigin` (the `SiteUrl` output), `DevOrigin` (default
`http://localhost:5173`), `ModelId` (Bedrock model for scoring and AI seats),
`ScenarioModelId` and `ScenarioFallbackModelId` (Bedrock inference profiles for
Build with AI; the fallback retries a request the first model declines).
`samconfig.toml` is gitignored, so each machine keeps its own.

Build with AI needs both the backend and the frontend deployed.

**Frontend:**

```bash
npm run deploy:web    # builds, syncs dist/ to the S3 bucket, invalidates CloudFront
```

Merging to `main` does **not** deploy anything; run the commands above.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Sign-in isn't configured for this build (VITE_COGNITO_* missing)" | No `.env.local`. Copy `.env.example` and restart `npm run dev`. |
| Console warns `VITE_API_URL is not set` | Same: `.env.local` is missing or empty. |
| Signed in but no professor tools | Invited under a different email, or the account predates the invite. Sign out and back in. |
| Build with AI says the model isn't available | Open the model once in the Bedrock playground (`us-east-2`) with an admin account. |
| Build with AI can't reach the server or says "Not found" | The backend you're pointed at predates the builder. Deploy it. |
| AI seats do nothing | The facilitator console must be open and the clock running. |
| Istanbul tests show as skipped | The private scenario file isn't in `scenarios/`. Expected. |
| Git warns "LF will be replaced by CRLF" on Windows | Harmless line-ending notice. |
