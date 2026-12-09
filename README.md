# CheckIn Call

Scheduled phone check-ins for the people you care about. You choose who to call, when, and what to ask.
They answer on any phone, with no app. You get a summary after each call, and an alert when something is off.

**Live:** https://checkin.dankore.com (also https://checkin-call.amplify.app)

Built for the AWS Builder Center hackathon *Amplify Your Ideas*. Plan and checklist: [`docs/PLAN.md`](docs/PLAN.md).
Article draft: [`docs/ARTICLE.md`](docs/ARTICLE.md). Agent Toolkit proof: [`docs/agent-toolkit-proof.txt`](docs/agent-toolkit-proof.txt).

## How it works

```
Browser ──► Next.js 16 on AWS Amplify Gen 3 (hosting, sign-in, Postgres with row level security)
                                   ▲
                                   │ service_role (SigV4)
EventBridge (every minute) ──► checkin-call-worker (Lambda, Node 22)
                                   ├─► Amazon Connect: places the call; the contact flow asks the
                                   │      Lambda what to do at every turn (consent, keypad, questions)
                                   ├─► Amazon Lex V2: each spoken answer to text (no audio stored)
                                   ├─► Amazon Bedrock (Nova 2 Lite): summary, mood, concern, change from usual
                                   └─► Amazon SES: summary email and alerts
```

- The web app has no AWS credentials. Everything a user can touch is guarded by row level security, and the
  limits (5 people, 5 test calls a day, US, Canada and UK numbers, no faking consent) are enforced in Postgres.
- "Call now" inserts a queued row. The worker picks it up within a minute.
- The first call asks for consent (press 1 to agree, 2 to stop all calls). Later calls ask "press 1 when you're
  ready", so voicemail never counts as a check-in.
- Safety words (a fall, chest pain, trouble breathing, self-harm) mark a call urgent regardless of the model.

## Repository

| Path | What |
|---|---|
| `src/` | Next.js app: landing, sign-in, dashboard, person form and page, admin |
| `migrations/` | Tables, row level security, caps as triggers |
| `amplify.jsonc` | Amplify Gen 3 app config |
| `worker/` | The Lambda: scheduler, call steps, Lex answers, Bedrock summary, emails |
| `infra/setup.sh` | Creates the Connect instance, Lex bot, contact flows, phone number, Lambda, schedule, budget |
| `infra/flows/` | Amazon Connect flow definitions |
| `scripts/check-rls.mjs` | Row level security checks against local or preview |
| `scripts/call-me.mjs` | Places a real test call on a preview deployment |
| `scripts/make-admin.mjs` | Makes an account an admin, creating it if needed |

## Run it yourself

Needs Node.js 22.12+, the latest AWS CLI v2 (`aws amplifygen3`), Docker for the local backend, `jq` and `zip`.

```bash
npm ci
aws amplifygen3 local run --port 3301      # local backend + app on http://localhost:3300
```

Deploy the app, then the phone worker:

```bash
aws amplifygen3 deploy --env production
URL=$(aws amplifygen3 backend info --env production | awk '/URL:/{print $2}')
(cd worker && npm ci && npm test && npm run build)
BACKEND_URL=$URL APP_URL=https://<your-app>.amplify.app ALERT_EMAIL=you@example.com infra/setup.sh
```

`infra/setup.sh` is safe to re-run. It saves the ids it creates in `infra/state.env` (not committed). The sender
address for emails is set with `MAIL_FROM` and must be verified in SES.

Make yourself an admin to see usage and switch countries on and off at `/admin`:

```bash
BACKEND_URL=$URL ADMIN_EMAIL=you@example.com node scripts/make-admin.mjs
```

A country can be switched on only after Amazon Connect allows outbound calls there. The US, Canada, Mexico and
the UK are allowed by default; others need a request to AWS Support.

## Cost

About $3 a month for one person with a 2-minute call every day: a $0.90 phone number, about 3 cents a call
minute on Amazon Connect, 0.4 cents per answer for Lex, and well under a cent per Bedrock summary. Hosting and
the database fit the Amplify free tier.

## Not an emergency service

Every call ends with the emergency number for the country the person lives in (911 and 988 in the US and
Canada, 999 and Samaritans in the UK, 112 in Nigeria). Countries live in `src/lib/countries.ts`; Nigeria is
listed but switched off until Amazon Connect allows calls there (a Service Quotas support request).
