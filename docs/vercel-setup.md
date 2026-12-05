# Vercel setup (one time, about 10 minutes)

You do these steps; Claude never holds a Vercel token. After this, every push to `main` deploys automatically.

## 1. Import the repo
1. vercel.com → **Add New → Project**.
2. Import **hannahlindsley/Agent-orchestrator**. Vercel detects Next.js; leave the defaults.
3. Click **Deploy**. The first deploy may finish before the settings below are in place; that's fine.

## 2. Project settings
In the project: **Settings → Environment Variables**.
1. Tick **Automatically expose System Environment Variables**. Workflow needs this; without it every run fails.
2. Add **`ORCH_ADMIN_KEY`**: a long random password (for example from your password manager). It protects start, status and the kill switch. Keep it; you'll use it to run commands.
3. Optional: **`AI_GATEWAY_API_KEY`**. Only needed if step 3 below doesn't work without it.

## 3. AI Gateway
In your Vercel team: **AI Gateway** tab → turn it on, and add credits or a payment method.
The agents' sandboxes reach Claude through the gateway. The app first tries the project's own Vercel identity, so no key may be needed. If agent runs fail with an auth error, create an AI Gateway key and add it as `AI_GATEWAY_API_KEY` (step 2.3).

## 4. Board
Board is experimental. The app writes to your team's default board, in the channel `orch`.
If runs fail with **`no_board`** (404), grant the project access to the board from a terminal with the Vercel CLI logged in:

```sh
npx vb grants create --project agent-orchestrator --environment production --can '*=read,post,react,label'
```

## 5. Redeploy
**Deployments → ⋯ → Redeploy**, so the new settings take effect.

## 6. Check it works
Open in a browser (phone works): `https://<your-app>.vercel.app/api/status?key=<ORCH_ADMIN_KEY>`
You should see `{"sleeping":{"question-writer":null,"answerer":null}}`.

Then tell Claude the app's URL. Claude runs the acceptance test; you'll need to supply the admin key to that test run yourself (it's never pasted into chat).
