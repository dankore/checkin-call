# Demo video script (target 2:45, limit 3:00)

Record the browser at https://checkin.dankore.com and the phone screen (or speakerphone audio) side by side.
Leave text alerts out: they stay off until the carriers approve the sending number.

| Time | Screen | Voice-over |
|---|---|---|
| 0:00 to 0:15 | Landing page, scroll past the montage | "The people we worry about most are the people least likely to open an app. CheckIn Call checks on them with a phone call." |
| 0:15 to 0:30 | Click "Try free", sign in with Google, land on the welcome page with 10 free credits | "Sign in with Google and you get free credits for your first few calls." |
| 0:30 to 0:50 | Add a person, pick "Elderly parent", set days, time and voice | "I add my mother, pick a ready-made check-in, and choose the days and time. Any phone works, even a flip phone." |
| 0:50 to 0:55 | Person page, press "Call now" | "For the demo I'll call right now instead of waiting for the schedule." |
| 0:55 to 1:45 | Phone rings, speakerphone: consent, press 1, then talk. Say "I'm not feeling great" (it asks what's wrong), mention a fall, and at the last question correct an earlier answer ("wait, I didn't take my medicine"). | (Let the call play. The follow-up and the correction are the point: it listens, it doesn't read a form.) |
| 1:45 to 1:50 | Open the call on the person page, expand "The conversation" | "Every turn is written down, and the answers show what she meant, after she corrected it." |
| 1:50 to 2:05 | Person page refreshes: summary, mood chart, urgent alert; the alert email in the inbox | "A minute later the family has a summary, a mood score, and because she mentioned a fall, an urgent alert." |
| 2:05 to 2:15 | Settings, Credits: balance, the call charge in the history, the packs | "You pay only for answered minutes. A two-minute call costs two credits." |
| 2:15 to 2:35 | Architecture diagram from the README | "Amplify Gen 3 hosts the app and the database with row level security. One Lambda runs the calls through Amazon Connect, Lex turns answers into text, Bedrock reads the whole conversation at every turn and writes the summary, SES sends the email, and Stripe sells the credits." |
| 2:35 to 2:45 | Phone view: the installed app on the home screen | "It installs like an app, and costs about twelve dollars a month to hear from someone you love every day. CheckIn Call." |

Before recording: use a fresh test account (the free trial shows once per email), make sure the person is active
with consent pending (to show the consent prompt), clear old alerts, and install the site on the phone from the
browser's "Add to Home Screen".
