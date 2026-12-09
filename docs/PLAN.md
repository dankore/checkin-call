# CheckIn Call: product and build plan

Entry for the AWS Builder Center hackathon **Amplify Your Ideas** (Dec 7, 2026 to Jan 15, 2027, 11:59 PM PST).
Working name: CheckIn Call. Category tag: `#commercial-potential` (alternative: `#social-good`).

## The idea in one story

1. A parent sends their son to college two states away.
2. In the web app, she sets up a check-in: who to call, when (Mon/Wed/Fri at 7 PM), and what to ask.
3. At 7 PM the son's phone rings. A friendly voice asks: "How are classes? Are you eating OK? Anything worrying you?"
4. He just talks. No app to install, works on any phone.
5. After the call she gets a short summary: "Good mood, midterm Friday, ran out of grocery money."
6. Over weeks the app learns what normal sounds like for him. A missed call, a worrying answer, or a big change from normal sends an alert right away.

Same platform, other templates: elderly parent (daily), home after surgery (daily for 2 weeks),
lone worker on night shift (every few hours), student abroad (weekly), recovery partner.

## Why it is hard for general AI assistants to swallow

- Runs over the real phone network to people who never open an app.
- Two sides: the person called and the people who care about them.
- Value builds over months (a baseline of what normal is for each person).
- Carries real weight: safety, health, missed-call escalation.

## Architecture

| Part | Service |
|---|---|
| Web app (family dashboard, setup) | Next.js 16 on Amplify Gen 3 hosting |
| Sign-in, database (people, schedules, calls, alerts) | Amplify Gen 3 backend (managed Postgres, auth, RLS) |
| Scheduling the calls | Amazon EventBridge Scheduler |
| Placing the call, voice, recording | Amazon Connect outbound + Polly voices (Lex or Nova Sonic for live conversation) |
| Transcript | Amazon Transcribe (or Connect Contact Lens) |
| Summary, mood, change from baseline, red flags | Amazon Bedrock (small model) |
| Alerts | Amazon SES email first; SMS after toll-free/10DLC registration |

## Must-haves before submit

- Consent: first call asks the person to agree to scheduled check-ins and recording; saved with timestamp.
- Safety net: any self-harm or emergency language gives 988 / 911 guidance on the call and alerts contacts at once.
- Usage caps per account (calls per day, minutes per call) and an AWS Budgets alert at $20.
- Judges can try it: enter their own number, get a demo call within a minute.

## Five-week plan

| Week | Dates | Work |
|---|---|---|
| 1 | Dec 9 to 15 | Scaffold (done Dec 9). AWS account and credentials. Data model + migrations. Sign-in. Dashboard to add a person and a schedule. Claim an Amazon Connect number and place one test call. |
| 2 | Dec 16 to 22 | Connect contact flow: consent, questions with Polly, record answers. EventBridge schedules. Transcribe + Bedrock summary. Call history page. |
| 3 | Dec 23 to Jan 3 | Baseline and change detection, missed-call retry and escalation, email alerts, templates, safety net, caps, error states. |
| 4 | Jan 4 to 10 | Real users (family members). Polish UI and mobile layout. README, architecture diagram, cost table. Production deploy. |
| 5 | Jan 11 to 15 | Demo video under 3 minutes, 500+ word article, Builder Center submission with tag. Submit by Jan 14. |

## Submission checklist

- [ ] Proof the Amplify skill from the AWS Agent Toolkit was installed and used (screenshot of `aws agent-toolkit add-skill --skill-name aws-amplify`, installed Dec 9, 2026, plus agent build logs)
- [ ] Deployed on Amplify (free Basic plan), live public URL through judging (late Feb)
- [ ] GitHub repo with README that lets someone else run it
- [ ] Demo video under 3 minutes
- [ ] Article: overview, why it matters, aha moment, tip/resource, lessons, monthly cost
- [ ] One category tag
- [ ] Original, never published before

## Cost to run (estimate, US calls)

About $1/month per phone number, 2 to 3 cents per call minute, 3 to 5 cents per call for transcript and summary.
One person called daily for 2 minutes: about $2 to $3 a month. Whole hackathon: about $10 to $30.
