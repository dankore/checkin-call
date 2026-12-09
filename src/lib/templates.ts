export type TemplateId = "student" | "elder" | "recovery" | "worker" | "custom";

export type Template = {
  id: TemplateId;
  label: string;
  blurb: string;
  days: number[];
  time: string;
  questions: string[];
};

export const TEMPLATES: Template[] = [
  {
    id: "student",
    label: "College student",
    blurb: "A son or daughter away at school.",
    days: [1, 3, 5],
    time: "19:00",
    questions: [
      "How are your classes going this week?",
      "Are you eating and sleeping okay?",
      "Is anything worrying you right now?",
    ],
  },
  {
    id: "elder",
    label: "Elderly parent",
    blurb: "A mom, dad or grandparent who lives alone.",
    days: [0, 1, 2, 3, 4, 5, 6],
    time: "09:30",
    questions: [
      "How did you sleep last night?",
      "Did you take your medicine today?",
      "How are you feeling today?",
      "Is there anything you need help with?",
    ],
  },
  {
    id: "recovery",
    label: "Home after surgery",
    blurb: "Someone recovering at home.",
    days: [0, 1, 2, 3, 4, 5, 6],
    time: "10:00",
    questions: [
      "On a scale of one to ten, how is your pain today?",
      "Did you take your medication on time?",
      "Any new symptoms, like a fever, swelling, or bleeding?",
    ],
  },
  {
    id: "worker",
    label: "Lone worker",
    blurb: "A night-shift guard, driver or field tech.",
    days: [1, 2, 3, 4, 5],
    time: "23:00",
    questions: [
      "Are you safe right now?",
      "Anything unusual on your shift so far?",
    ],
  },
  {
    id: "custom",
    label: "Custom",
    blurb: "Write your own questions.",
    days: [1, 3, 5],
    time: "18:00",
    questions: ["How has your day been?"],
  },
];

export function template(id: string): Template {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[TEMPLATES.length - 1];
}

export const VOICES = [
  { id: "Joanna", label: "Joanna (warm, female)" },
  { id: "Ruth", label: "Ruth (calm, female)" },
  { id: "Matthew", label: "Matthew (friendly, male)" },
  { id: "Stephen", label: "Stephen (steady, male)" },
] as const;

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
