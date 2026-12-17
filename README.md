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

## Notes
- The dashboard stores calendar, tasks and notes in the browser. Syncing them to the backend `/data` endpoints is the next step.
- Call recording laws vary by country. Get consent where required.
- Review the Terms and Privacy text with a lawyer before launch.
