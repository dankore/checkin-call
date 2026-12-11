# CheckIn Call

Scheduled phone check-ins for the people you care about. You choose who to call, when, and what to ask.
They answer on any phone, with no app. You get a summary after each call, and an alert when something is off.

**Live:** https://checkin.dankore.com

Built for the AWS Builder Center hackathon *Amplify Your Ideas* (tag `#commercial-potential`). Plan:
[`docs/PLAN.md`](docs/PLAN.md). Article: [`docs/ARTICLE.md`](docs/ARTICLE.md). Video script:
[`docs/VIDEO.md`](docs/VIDEO.md). Agent Toolkit proof: [`docs/agent-toolkit-proof.txt`](docs/agent-toolkit-proof.txt).

## What you get

- **Check-ins on any phone.** Add up to 5 people, pick a ready-made check-in (elderly parent, college
  student, home after surgery, lone worker) or write your own questions, and choose the days and time.
- **A real conversation.** An AI reads the whole call at every turn. It replies to what they actually said, asks
  a gentle follow-up when something is wrong, checks back when it isn't sure what it heard ("Are you feeling great
  today, or not so great?"), and fixes an earlier answer when they correct themselves. Your questions stay the
  agenda and follow-ups are capped, so calls stay short.
- **A summary after every call.** Mood, energy, what they said, and how today compares with their usual.
- **Alerts that matter.** An urgent email when someone mentions a fall, chest pain, trouble breathing or
  self-harm, and a missed-call alert after the retries run out. Text alerts are built and waiting on carrier
  approval of the sending number.
- **Pay only for answered calls.** A free trial of 10 credits, then packs of 25, 50 or 125 credits through
  Stripe. One credit is one answered minute in the US, Canada and the UK. Unanswered calls are free.
- **Installs like a phone app.** The site is a PWA with phone tab bars and offline support.
- **Sign in your way.** Email code, Google, or password.
- **An admin workspace.** Accounts, usage, credits, prices, and per-country switches for calls and texts.

## How it works

```
Browser ──► Next.js 16 on AWS Amplify Gen 3 (hosting, sign-in, Postgres with row level security)
                                   ▲
                                   │ service_role (SigV4)
EventBridge (every minute) ──► checkin-call-worker (Lambda, Node 22)
                                   ├─► Amazon Connect: places the call; the contact flow asks the
                                   │      Lambda what to do at every turn (consent, keypad, questions)
                                   ├─► Amazon Lex V2 (neural speech model): each spoken answer to text,
                                   │      with alternate hearings (no audio stored)
                                   ├─► Amazon Bedrock (Claude Haiku): each turn of the conversation
                                   │      (reply, follow-up, check-back, corrections), worker/src/brain.ts
                                   ├─► Amazon Bedrock (Nova 2 Lite): summary, mood, concern, change from usual
                                   ├─► Amazon SES: summary emails, alerts and sign-in codes
                                   └─► AWS End User Messaging: text alerts (WhatsApp for Nigeria)
Stripe ──► checkin-call-billing (Lambda function URL) ──► credits added to the ledger
```

- The web app has no AWS credentials. Everything a user can touch is guarded by row level security, and the
  limits (5 people, 5 test calls a day, allowed countries, no faking consent) are enforced in Postgres.
- Credits live in a ledger. Every change to a balance is a row, so a purchase, a refund or a call charge can
  always be traced. Answered calls are charged per minute; a failed text is refunded.
- "Call now" inserts a queued row. The worker picks it up within a minute.
- The first call asks for consent (press 1 to agree, 2 to stop all calls). Later calls ask "press 1 when you're
  ready", so voicemail never counts as a check-in.
- Safety words (a fall, chest pain, trouble breathing, self-harm) mark a call urgent regardless of the model, and
  the call answers them with a fixed reply instead of the model.
- Every turn is stored in `calls.turns`. `calls.answers` keeps the words heard per question and, in `meaning`, what
  the person meant after any correction. Summaries and emails use the meaning.
- Try the conversation without a phone: `cd worker && AWS_REGION=us-east-1 npx tsx scripts/talk.ts` (scripted
  scenarios, or `--chat` to type answers). `BRAIN_MODEL_ID` switches the model.
- Abuse guards: free credits only for verified emails and once per email, no premium-rate numbers, and no
  dodging a charge by deleting a person or changing their number mid-call.

## Repository

| Path | What |
|---|---|
| `src/` | Next.js app: landing, sign-in, dashboard, people, settings (credits, text alerts), admin |
| `migrations/` | Tables, row level security, caps, credits ledger, text alerts |
| `amplify.jsonc` | Amplify Gen 3 app config |
| `worker/` | The Lambdas: scheduler, call steps, spoken replies, summaries, emails, texts, Stripe webhook |
| `infra/setup.sh` | Creates the Connect instance, Lex bot, contact flows, phone number, Lambda, schedule, budget |
| `infra/billing.sh` | Creates the Stripe webhook Lambda and its function URL |
| `infra/flows/` | Amazon Connect flow definitions |
| `scripts/check-*.mjs` | Row level security, abuse, credits and text checks against a local or preview backend |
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
BACKEND_URL=$URL STRIPE_SECRET_FILE=path/to/whsec infra/billing.sh   # only if you sell credits
```

The setup scripts are safe to re-run. They save the ids they create in `infra/state.env` (not committed). The
sender address for emails is set with `MAIL_FROM` and must be verified in SES.

Make yourself an admin to see usage, set prices and switch countries on and off at `/admin`:

```bash
BACKEND_URL=$URL ADMIN_EMAIL=you@example.com node scripts/make-admin.mjs
```

A country can be switched on for calls only after Amazon Connect allows outbound calls there. The US, Canada,
Mexico and the UK are allowed by default; others need a request to AWS Support. Texting in a country needs a
registered sending number (`SMS_FROM` on the worker) or, for WhatsApp, a linked Meta business account.

## Cost

Hosting and the database fit the Amplify free tier. A phone number is about $0.90 a month. An answered minute
costs about 7 cents all in (Connect, Lex, Bedrock on every turn plus the summary, and email) and sells for one
credit, 20 cents, a 65% margin. The conversation model is about 1 cent of that (about 1,800 tokens in and 120 out
per turn on Claude Haiku). The admin page shows the margin live and warns when it is below 70%. A family checking
on one person with a 2-minute call every day pays about $12 a month in credits; it costs about $4.20 to serve.

## Not an emergency service

Every call ends with the emergency number for the country the person lives in (911 and 988 in the US and
Canada, 999 and Samaritans in the UK, 112 in Nigeria). Nigeria is listed but switched off until Amazon Connect
allows calls there (a Service Quotas support request).
