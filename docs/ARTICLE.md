# I Built a Phone Call That Checks on the People You Love

*AWS Builder Center "Amplify Your Ideas" submission. Tag: #commercial-potential.*

The people we worry about most are the people least likely to open an app.

Think about it. Your mother lives alone and her phone is a flip phone. Your son just left for college and he
reads your texts three days late. Your friend is home after surgery and too tired to type. A night guard works a
shift by himself with nobody checking on him. Every one of them has a phone. Not one of them is going to install
your app.

So I stopped trying to build another app. I built a phone call.

## What CheckIn Call does

CheckIn Call places scheduled check-in calls to anyone you care about. You choose who to call, which days, what
time, and what to ask. Their phone rings. A friendly voice says who set up the call and asks them to press 1. Then
it asks your questions, one at a time, and they just talk. It listens like a person would. If they say they're
not feeling great, it says it's sorry and asks what's bothering them. If it isn't sure what it heard, it checks.
If they say "no, no, I meant I'm NOT fine" two questions later, it corrects what it wrote down.

A minute after they hang up, you get an email: how they sound, what they said, and anything that needs you. If
they mention a fall, chest pain, trouble breathing, or hurting themselves, you get an urgent alert right away. If
they don't answer, it tries again, and then it tells you.

That is the whole product. A phone call, on a schedule, with a summary you can trust.

## Why it matters

Most of us check on people the same way: a text that says "you OK?" It is easy to send and easy to ignore. And
when the answer is "fine," you learn nothing.

A real call is different. You hear a person. You hear when they are tired, when they skip their medicine, when
the money ran out, when they are lonely. The problem is that nobody can make that call every single day for every
person they love. Life does not allow it.

CheckIn Call makes the call for you, and it remembers. Each summary compares today with the last ten calls, so a
slow change does not slip by. "More tired than usual." "Mood steady." That one line is the point. Families don't
usually miss a crisis because they didn't care. They miss it because the change was quiet.

## How I built it

The web app is Next.js 16 on **AWS Amplify Gen 3**: hosting, sign-in, and a managed Postgres database with row
level security on every table. A person you add is only ever visible to your account. The database itself enforces
the limits: five people per account, five test calls a day, only the countries we call, and nobody can fake
consent from the browser. You can sign in with an email code, Google, or a password, and the site installs on
a phone like an app.

The phone side is one Lambda function. Every minute, Amazon EventBridge wakes it. It finds who is due, and it
places the call through **Amazon Connect**. The Connect flow is deliberately tiny. At every turn it asks the
Lambda, "what now?" The Lambda answers: play the consent message, wait for a key, ask the next question, or say
goodbye. Each spoken answer goes through **Amazon Lex**, which turns it into text during the call. No audio is ever
stored. Only the words.

My first test calls felt like a robot reading a form. Then I took one myself. It asked how I was feeling, I said
"not great", and it answered "I'm glad you're feeling great." When I said "no, no, no, I'm not feeling great",
it thanked me and hung up. Speech-to-text had dropped the word "not", and the little model that wrote each reply
only ever saw one answer at a time, with no way to go back.

So the call got a brain. After every answer, **Amazon Bedrock** (Claude Haiku) reads the whole conversation so far,
your questions, and everything it has understood, and decides what to do next: acknowledge and move on, ask one
gentle follow-up ("I'm sorry. What's been bothering you?"), check back when it isn't sure ("Are you feeling great
today, or not so great?"), fix an earlier answer the person corrected, or end the call. Lex now uses its neural
speech model and passes along the other ways it could have heard an answer. When those disagree about a "not",
the code tells the model to ask instead of guessing, and never lets it record the happy version. Your questions
stay the agenda, and follow-ups are capped, so a call stays short. Safety words still skip the model entirely.
If the model is slow, the call says a plain "thank you" and moves on, so nobody waits on hold.

When the call ends, **Amazon Bedrock** (Nova 2 Lite) reads the corrected answers, the full conversation and the
last ten summaries and writes the
report: two sentences, a mood from 1 to 5, an energy level, and a concern level. A plain safety-word check runs on
top of the model. If someone says "I fell," the call is urgent no matter what the model thinks. **Amazon SES**
sends the email. Text alerts through **AWS End User Messaging** are built too, switched on country by country
once the sending number is approved, with WhatsApp for Nigeria, where most families already live on it.

## Making it a business

A hackathon demo can stop at the call. A product has to pay for the next one. CheckIn Call runs on credits:
every new account with a verified email gets 10 free, enough for about three calls. After that, families buy
packs of 25, 50 or 125 credits through Stripe. One credit pays for one answered minute. A call nobody picks up
costs nothing.

Every credit lives in a ledger in Postgres: the trial, each purchase, each call, each refund. A balance is just
the sum of its rows, so any number on the screen can be traced back to what caused it. The same database
blocks the obvious tricks: one free trial per email, no premium-rate numbers, and no deleting a person halfway
through a call to dodge the charge. An admin page shows every account, the usage, and the margin per minute,
and it turns red when the margin drops below 70%.

## The aha moment

My first design used the Chime SDK, where every step of the call is code. Halfway through the build, AWS told me
no: Chime SDK phone calls closed to new accounts at the end of October. I had to move to Amazon Connect.

I expected to lose my code and end up dragging boxes around a visual designer. Instead I kept the logic exactly
where it was. The Connect flow became a loop with a dozen blocks that never changes, and the Lambda still decides
everything. Consent, retries, which question is next: all code, all tested, all deployed with one command. The
lesson was simple. Keep the moving parts in code and make the platform do the one thing it is best at. Here,
that's ringing a phone.

## A tip if you build with Amplify Gen 3

Install the Amplify skill from the AWS Agent Toolkit before you write a line of code
(`aws agent-toolkit add-skill --skill-name aws-amplify`). My coding agent used it to get the Gen 3 commands right
the first time: the local stack, migrations, row level security, and the deploy. One more tip: keep row level
security policies simple. When I put "five people per account" inside a policy, Postgres hit a recursion error.
Moving the count limits into triggers fixed it, and the policies became one line each.

## Lessons

1. **Put your rules in the database.** If the browser can't break a rule, a bug in the browser can't either.
2. **Consent is a feature, not a checkbox.** The first call explains who set it up and asks the person to agree.
   Pressing 2 stops every call and tells the family. People should never be surprised.
3. **Voicemail is not a check-in.** "Press 1 when you're ready" keeps an answering machine from counting as a
   conversation.
4. **Be honest about what it is not.** CheckIn Call is not an emergency service. Every call ends with the
   emergency number where that person lives: 911 and 988 in the US, 999 in the UK, 112 in Nigeria. Telling a
   grandmother in Abuja to dial 911 would be worse than saying nothing.

## What it costs

| Item | Cost to run |
|---|---|
| Amplify hosting, sign-in and database | Free tier |
| Phone number | About $0.90 a month |
| Call minutes (Connect) | About 3 cents a minute |
| Lex speech to text | 0.4 cents per answer |
| Bedrock conversation (every turn) and summary | About 1 cent a minute |
| **All in, per answered minute** | **About 7 cents** |

A family that checks on one person with a 2-minute call every day uses about 60 credits a month, which is $12.
Serving it costs about $4.20. That is a 65% margin on a product that runs on a free-tier web app and a single
Lambda function. The conversation costs about a cent a minute more than a scripted call, and it is the part
people notice.

Twelve dollars a month to hear from your mother every morning. That is the case for CheckIn Call.

The people you love have a phone. Call them. And when you can't, let CheckIn Call make the call for you.

Try it: https://checkin.dankore.com
