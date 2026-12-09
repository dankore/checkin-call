# CheckIn Call

Scheduled phone check-ins for the people you care about. You set who to call, when, and what to ask.
They answer on any phone, with no app. You get a summary after each call, and an alert when something is off.

Plan, architecture and hackathon checklist: [`docs/PLAN.md`](docs/PLAN.md).

## Stack

Next.js 16 + AWS Amplify Gen 3 (hosting, managed Postgres, sign-in). Calls through Amazon Connect,
transcripts through Amazon Transcribe, summaries through Amazon Bedrock.

## Run locally

Needs Node.js 22.12+, the latest AWS CLI v2 (`aws amplifygen3`) and Docker.

```bash
npm ci
aws amplifygen3 local run --port 3301   # local backend + dev server on http://localhost:3300
```

### Dankore setup (Mac source, Omen build)

The Mac has no Docker and little disk, so the source lives on the Mac and everything runs on the Omen:

```bash
deploy/omen-dev.sh install   # rsync + npm ci on the Omen
deploy/omen-dev.sh up        # start local backend + dev server (background)
deploy/omen-dev.sh tunnel    # then open http://localhost:3300 on the Mac
deploy/omen-dev.sh check     # lint, typecheck, build
```

## Deploy

```bash
aws amplifygen3 deploy        # preview environment
```
