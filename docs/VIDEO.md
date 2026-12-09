# Demo video script (target 2:40, limit 3:00)

Record the browser at https://checkin-call.amplify.app and the phone screen (or speakerphone audio) side by side.

| Time | Screen | Voice-over |
|---|---|---|
| 0:00 to 0:15 | Landing page | "The people we worry about most are the people least likely to open an app. CheckIn Call checks on them with a phone call." |
| 0:15 to 0:40 | Sign up, Add a person, pick "Elderly parent", set days and time | "I add my mother, pick a ready-made check-in, and choose the days and time. Any phone works, even a flip phone." |
| 0:40 to 0:50 | Person page, press "Call now" | "For the demo I'll call right now instead of waiting for the schedule." |
| 0:50 to 1:40 | Phone rings, speakerphone: consent, press 1, three answers. Mention a fall in one answer. | (Let the call play.) |
| 1:40 to 2:05 | Person page refreshes: summary, mood chart, urgent alert; Gmail shows the alert email | "A minute later the family has a summary, a mood score, and because she mentioned a fall, an urgent alert." |
| 2:05 to 2:30 | Architecture diagram from the README | "Amplify Gen 3 hosts the app and the database with row level security. One Lambda runs the calls through Amazon Connect, Lex turns answers into text, Bedrock writes the summary, and SES sends the email." |
| 2:30 to 2:40 | Landing page footer | "About three dollars a month to hear from someone you love every day. CheckIn Call." |

Before recording: use a test account, make sure the person is active with consent pending (to show the consent
prompt), and clear old alerts.
