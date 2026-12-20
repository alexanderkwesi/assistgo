# AssistGo

A virtual assistant workspace: calls, calendar, tasks, notes, documents, browser, recorder, meet chat and AI, with Demo, Free, Business and Full Access plans.

## Folders
- `frontend/` static website (no build step). Open `index.html` through a web server.
  - `css/styles.css` all styling, including the corn and plantain textures
  - `js/config.js` set `API` here
  - `js/core.js` state, alerts, voice-to-text
  - `js/views.js` pages of the dashboard
  - `js/actions.js` calls, calendar, documents, recorder, meet, AI
  - `js/auth.js` landing page, sign in, sign up, terms
  - `js/plans-admin.js` plans, access limits, admin console
  - `js/team.js` boss and assistant workspace: messages, instructions, activity, outbox approval, team meetings
  - `assets/` logo files
- `backend/` FastAPI server for accounts, roles, plans and Flutterwave payments
- `assistgo-single-file.html` the whole app in one file, opens offline

## Try it without a backend
```
cd frontend
python -m http.server 5500
```
Open http://localhost:5500. With `API` empty, accounts live in the browser (preview only). Demo admin invite code: `ASSISTGO-ADMIN`.

## Run with the backend
```
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env     # fill it in, then load it: set -a; source .env; set +a
uvicorn assistgo_api:app --port 8000
```
Then set `const API='http://localhost:8000'` in `frontend/js/config.js`.

## Flutterwave
1. Add `FLW_SECRET_KEY` and a `FLW_SECRET_HASH` of your choice to `.env`.
2. In the Flutterwave dashboard set the webhook URL to `<AG_API_URL>/billing/webhook` with the same secret hash.
3. Each verified payment gives 31 days of Business or Full Access. Prices: 12.99 GBP and 24.99 GBP, or Naira at `AG_GBP_NGN`.
4. Optional: create monthly payment plans in Flutterwave and add their IDs (see `.env.example`) for auto-renewal.

## Roles and plans
- Roles: member, manager (view members), admin (manage members, roles and plans).
- Create the first admin from the Admin sign-up page using `AG_ADMIN_CODE`.

## Deploying
Host `frontend/` on any static host (for example Vercel). Host `backend/` on a Python host with HTTPS, set `AG_ORIGINS` to the frontend address, and use a persistent disk or move to Postgres for production.

## npm scripts
No npm packages are needed; `package.json` just wraps the commands (Node 18+ and Python 3.10+).
`npm run install:api` installs the Python requirements, `npm run api` starts the backend on port 8000, `npm run web` serves the frontend on port 5500, `npm run check` syntax-checks the code, and `npm run build:single` rebuilds `assistgo-single-file.html`.

## Boss and assistant Team workspace
Needs the backend, because the boss and the assistant sign in on different devices. Demo mode and the offline file show an explanation instead.
- Sign up as **A boss with assistants** or **A virtual assistant** (or switch under Team while you have no links).
- The boss opens Team, creates an invite code (single use, 7 days) and sends it. The assistant enters it under Team. The boss's Business or Full Access plan covers the assistants' Team features.
- **Messages**: boss and assistant chat; assistants can flag a message as a report.
- **Instructions**: the boss assigns work with due time and priority. It lands in the assistant's Tasks with an alert; Start, Blocked and Done (with a note) update the boss, and ticking it in Tasks does the same.
- **Activity**: the boss sees the assistant's in-app actions (tasks, notes, events, calls with transcript, documents signed off, outbox items, meetings joined). The assistant sees exactly the same log. There is no screen or keystroke capture; to watch a screen, start a meeting and ask the assistant to share it.
- **Outbox**: the assistant's drafts and sent communications are visible to the boss. Turn on "Approve before they send" for an assistant and sends wait for approval; the assistant then presses Send now. Documents > Send uses the outbox too.
- **Meetings**: schedule or start now with the boss and teammates. They appear on everyone's calendar with the usual alert. Video, audio, chat and screen share run in the browser (WebRTC, one connection per participant, so keep meetings small). The server only relays signals and saves the meeting chat; nothing is recorded.
- Run a single uvicorn worker (rooms live in memory). If people on strict networks cannot connect, add a TURN server to `ICE` in `js/config.js`.
- `AG_RATE` raises the per-IP request limit for offices where many people share one address.
- Monitoring must be disclosed to assistants. The Terms and Privacy text now say what is visible; have a lawyer review it for your country.

## Notes
- The dashboard stores calendar, tasks and notes in the browser. Syncing them to the backend `/data` endpoints is the next step.
- Call recording laws vary by country. Get consent where required.
- Review the Terms and Privacy text with a lawyer before launch.
