const RULES: [string, RegExp][] = [
  ["Self-harm words", /\b(kill(ing)? myself|end (it|my life)|suicid\w*|hurt(ing)? myself|don'?t want to (live|be here)|no reason to live)\b/i],
  ["Fell", /\b(i|i've|i have|i just) (fell|fallen)\b(?! asleep| behind| in love)|\bfell (down|over)\b|\bcan'?t get up\b/i],
  ["Chest pain", /\bchest (pain|hurts|is tight|tightness)\b/i],
  ["Trouble breathing", /\b(can'?t|cannot|hard to|trouble) breath(e|ing)\b|\bshort of breath\b/i],
  ["Emergency", /\b(emergency|call (an )?ambulance|call 911|nine one one)\b/i],
  ["Feels unsafe", /\b(i'?m not safe|not feeling safe|someone (is )?(hurting|hit|threaten)\w* me)\b/i],
];

/** Flags any answer text that must be treated as urgent, whatever the model says. */
export function safetyFlags(text: string): string[] {
  return RULES.filter(([, re]) => re.test(text)).map(([label]) => label);
}
