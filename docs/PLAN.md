# CheckIn Call: product plan

Entry for the AWS Builder Center hackathon **Amplify Your Ideas** (Dec 7, 2026 to Jan 15, 2027, 11:59 PM PST).
Category tag: `#commercial-potential` (alternative: `#social-good`).

## The problem

People worry about someone who is far away or alone: a son at college, a mother living alone, a friend home
after surgery, a guard on night shift. Texting "you OK?" is easy to ignore, and many of the people we worry
about most (older parents) do not use apps at all. Families find out something is wrong days late.

## The product in one story

1. Fatima's son Ahmed just started college two states away.
2. On the website she adds Ahmed, picks the "College student" check-in, and sets Mon/Wed/Fri at 7 PM.
3. At 7 PM Ahmed's phone rings from a local number. A friendly voice: "Hi Ahmed, it's your check-in call from
   Fatima. Press 1 when you're ready."
4. It asks three short questions. He just talks. No app, any phone, even a flip phone.
5. One minute after he hangs up, Fatima gets an email: "Ahmed: good mood, midterm Friday, low on grocery money."
6. Over weeks the app learns what normal sounds like for Ahmed. A missed call (after retries), a worrying answer,
   or a sharp change from his usual mood sends an alert right away.

## Who it is for (templates)

| Template | Typical schedule | Example questions |
|---|---|---|
| College student | Mon/Wed/Fri evening | How are classes? Eating and sleeping OK? Anything worrying you? |
| Elderly parent | Daily morning | How did you sleep? Did you take your medicine? Anything you need? |
| Home after surgery | Daily for 2 weeks | Pain from 1 to 10? Took your medication? Any fever or swelling? |
| Lone worker | Every shift | Are you safe right now? Anything unusual on your shift? |
| Custom | Any days and time | Up to 5 questions you write |

## Why big AI assistants cannot easily swallow it

- It runs over the real phone network to people who never open an app.
- It has two sides: the person called, and the people who care about them.
- Its value builds over months: a baseline of what normal is for each person.
- It carries real weight: consent, safety words, missed-call escalation.

## Architecture

```
Browser ──► Next.js 16 on AWS Amplify Gen 3 (hosting + sign-in + Postgres with row level security)
                                   ▲
                                   │ service_role (SigV4, amplifygen3:Connect)
                                   │
EventBridge (every minute) ──► checkin-call-worker (Lambda, Node 22)
                                   │  dispatch due check-ins and "Call now" requests
                                   ├─► Amazon Connect: StartOutboundVoiceContact from a 402 number
                                   │      contact flow "checkin-call-checkin" asks the same Lambda what to do
                                   │      at every turn (consent, press 1, next question, goodbye)
                                   │      Polly neural voice, keypad input, and for each answer:
                                   ├─► Amazon Lex V2: speech to text, the words go straight to the worker
                                   ├─► Amazon Bedrock (Nova 2 Lite): summary, mood 1-5, concern level,
                                   │      change from this person's baseline (last 10 calls)
                                   └─► Amazon SES: summary email after each call, urgent alerts
```

Why this shape:

- **The web app holds every rule a user can touch** (row level security on every table), so a person's data is
  only ever visible to the account that added them.
- **The worker is the only thing with AWS powers** (phone, Lex, Bedrock, SES). The web app needs no AWS
  credentials at all. "Call now" is just a row the worker picks up within a minute.
- **Amazon Connect with one tiny flow, and the logic in code.** The flow is a loop: ask the worker, then play
  a prompt, read a key press, or hand one answer to Lex. Every decision (consent, retries, which question is
  next) lives in the Lambda, so the call script changes with a code deploy, not a flow edit. (The first design
  used Chime SDK PSTN Audio, but AWS closed it to new accounts on Oct 29, 2026 and points to Connect.)
- **No audio is stored.** Lex turns each answer into text during the call. Only the words are kept.

## Data model

| Table | What it holds | Who can touch it |
|---|---|---|
| `people` | Name, phone, who is calling, questions, days and time, time zone, voice, alert emails, consent, next call | Owner: all. Max 5 per account |
| `calls` | One row per attempt: status, answers (question, transcript), summary, mood, concern, change note | Owner: read, insert "Call now" (max 5 per day). Worker: everything |
| `alerts` | Missed check-ins, worrying answers, declined consent | Owner: read, mark read. Worker: insert |

## Safety and consent

- **Consent first.** The first call explains who set it up, that answers are written down and summarized, and asks
  the person to press 1 to agree or 2 to decline. Declining stops all calls and tells the owner. No call goes
  ahead until consent is recorded.
- **A human gate every call.** "Press 1 when you're ready" keeps voicemail from being treated as a conversation.
  No key press counts as a missed call.
- **Safety words.** Any answer mentioning self-harm, a fall, chest pain, trouble breathing or an emergency is
  marked urgent no matter what the model says, and an urgent email goes out at once. Every call ends with
  "If you ever need help right away, call" plus the local emergency number (911 and 988 in the US, 999 in the UK, 112 in Nigeria).
- **Missed calls** retry (default 2 more times, 10 minutes apart), then alert.
- **Cost caps.** US, Canada and UK numbers (Nigeria once Connect allows it), 5 people per account, 10 calls per account per day, 5 questions,
  30 seconds per answer. AWS Budgets alarm at $20.
- **Retention.** No audio is kept. Answers are stored as text and stay until the person is deleted.

## Build plan

| Week | Dates | Work |
|---|---|---|
| 1 | Dec 9 to 15 | Scaffold, schema, sign-in, dashboard, add person, worker, phone number, first real call |
| 2 | Dec 16 to 22 | Lex answers + Bedrock summary, baseline and change detection, alerts, emails, retries |
| 3 | Dec 23 to Jan 3 | Polish UI, mobile layout, error states, safety net, caps, landing page |
| 4 | Jan 4 to 10 | Real users (family). Fixes. README, architecture diagram, cost table. Production deploy |
| 5 | Jan 11 to 15 | Demo video under 3 minutes, 500+ word article, Builder Center submission. Submit by Jan 14 |

## Submission checklist

- [x] Proof the Amplify skill from the AWS Agent Toolkit was installed and used (`docs/agent-toolkit-proof.txt`, plus a screenshot)
- [x] Deployed on Amplify (free Basic plan), live public URL through judging (late Feb): https://checkin.dankore.com (custom domain on Amplify; https://checkin-call.amplify.app also works)
- [ ] Public GitHub repo with a README that lets someone else run it
- [ ] Demo video under 3 minutes
- [ ] Article (500+ words): overview, why it matters, aha moment, tip/resource, lessons, monthly cost
- [ ] One category tag
- [ ] Original, never published before

## Cost to run (US calls, estimates)

| Item | Cost |
|---|---|
| Phone number (Connect DID) | About $0.90 a month |
| Call minutes (Connect outbound voice + US telephony) | About 3 cents a minute |
| Lex speech to text | 0.4 cents per answer |
| Bedrock Nova 2 Lite summary | Well under 1 cent a call |
| Lambda, SES, EventBridge | Pennies |
| **One person, a 2-minute call daily** | **About $3 a month** |
