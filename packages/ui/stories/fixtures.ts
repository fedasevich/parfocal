import {
  type AvatarProfile,
  type PersonInfo,
  personFromProfile,
} from "../src/lib/avatar-colours.ts";

export const profiles = {
  LM: {
    initials: "LM",
    display_name: "Lenka Malá",
    avatar_colour: 0,
    title: "Consultant · breast, nodes",
  },
  AK: {
    initials: "AK",
    display_name: "Anna Kopecká",
    avatar_colour: 1,
    title: "Consultant · breast",
  },
  SM: {
    initials: "SM",
    display_name: "Simona Marková",
    avatar_colour: 2,
    title: "Consultant · consults",
  },
  JR: {
    initials: "JR",
    display_name: "Jan Růžička",
    avatar_colour: 3,
    title: "Consultant · GI, nodes",
  },
  TB: {
    initials: "TB",
    display_name: "Tomáš Beneš",
    avatar_colour: 4,
    title: "Pathologist · nodes",
  },
  PK: {
    initials: "PK",
    display_name: "Petra Králová",
    avatar_colour: 5,
    title: "On leave until 22 Oct",
  },
  HL: {
    initials: "HL",
    display_name: "Hana Lukešová",
    avatar_colour: 6,
    title: "Histology technician",
  },
  MV: { initials: "MV", display_name: "Martin Vlček", avatar_colour: 7, title: "IHC technician" },
  DH: {
    initials: "DH",
    display_name: "Daniel Hruška",
    avatar_colour: 8,
    title: "Researcher · AI evaluation",
  },
} satisfies Record<string, AvatarProfile>;

type PersonaKey = keyof typeof profiles;

export const people = Object.fromEntries(
  Object.entries(profiles).map(([key, profile]) => [key, personFromProfile(profile)]),
) as Record<PersonaKey, Required<PersonInfo>>;

export const projectClasses = [
  { name: "Tumor", color: "#f87171" },
  { name: "Stroma", color: "#6ee7b7" },
  { name: "Immune", color: "#c084fc" },
  { name: "Other", color: "#fbbf24" },
];

export const mockAssets = {
  overview: "/mock-assets/overview.jpg",
  mid: "/mock-assets/mid-10x.jpg",
  hpf: "/mock-assets/hpf-40x.jpg",
  heat: "/mock-assets/tumor-heat.png",
};

export const issueGroups = [
  {
    flow: "Upload",
    states: [
      "A slide that is already in the project asks to skip it or replace it",
      "Check says how much space is needed and free, and the upload waits",
      "A heatmap with no slide, to pick one or leave it out",
      "A source stops answering, the slides from it wait and the rest go on",
    ],
  },
  { flow: "Project", states: ["A result file landed outside its slide and nothing was changed"] },
  {
    flow: "New review task",
    states: [
      "None of the picked slides has the result set, so Next is off",
      "The due date is in the past",
      "A picked reviewer is away, a warning only",
      "The project's default template was retired",
      "No reviewer picked yet",
    ],
  },
  {
    flow: "Reviewing a slide",
    states: [
      "The slide cannot be read at 20x and 40x, lower levels still show",
      "A slide has no result yet, so there is nothing to decide",
      "Connection lost, nothing is lost and it retries by itself",
      "The task was withdrawn, the decided slides are kept",
      "Signed off, the answers are read-only",
    ],
  },
  {
    flow: "Loading and sources",
    states: [
      "The coarse level shows first and sharper tiles fade in",
      "A quiet checker where nothing has loaded yet",
      "A slow source, the hint names it",
      "The source is offline, the slide opens from the tile cache",
    ],
  },
  { flow: "Display panel", states: ["A setting locked by the task shows its reason"] },
  {
    flow: "Submit",
    states: [
      "Objects and cells still open, each with a Go to link",
      "A required question is not answered",
      "The review could not be submitted, every decision is saved",
    ],
  },
  {
    flow: "Disagreements",
    states: [
      "The queue opens when every reviewer has submitted",
      "The adjudicator declined the objects sent to them",
      "An object was redrawn after both reviewers decided",
    ],
  },
  {
    flow: "Sign-off",
    states: [
      "Reviews and disagreements still open, each with a Go to link",
      "Single sign-on did not answer, nothing was signed",
      "Starting v2 needs a reason for the change",
    ],
  },
  {
    flow: "Evaluation report",
    states: [
      "The report keeps its retired template, new tasks use the next version",
      "The PDF could not be made, the CSV files still download",
    ],
  },
  {
    flow: "Clinical report",
    states: [
      "A required field is empty, so Sign out is off",
      "A deposit has no size yet",
      "A hand measurement needs a size above 0",
      "An amendment needs a reason",
      "Single sign-on did not answer, nothing was signed",
    ],
  },
  {
    flow: "Team",
    states: [
      "A task is past its due date",
      "A reviewer is away, the task waits for them",
      "Reassigning a task with some slides done",
    ],
  },
  {
    flow: "Settings, shortcuts",
    states: [
      "The key already does something else, swap it or take it",
      "The browser keeps that key, so pick another",
      "A key that changes the report needs ⌘ or ⌃",
    ],
  },
  { flow: "Admin, connect a model", states: ["The test answer is not Parfocal JSON"] },
  {
    flow: "Sign in",
    states: [
      "The session ended, sign-in returns to the same object",
      "Signed in, but not a member of the project",
    ],
  },
].map((group, groupIndex) => ({
  flow: group.flow,
  states: group.states.map((text, index) => ({
    id: `${groupIndex}-${index}`,
    text,
    ready: false,
  })),
}));

export const reportBlocks = [
  {
    id: "headline",
    name: "Headline numbers",
    shows: "The metrics you pick, as tiles",
    setting: "Which metrics",
  },
  {
    id: "regions",
    name: "Region metrics per slide",
    shows: "Sensitivity, precision and Dice on each slide",
    setting: "Sort order",
  },
  {
    id: "confusion",
    name: "Confusion matrix",
    shows: "AI class against the reviewed class",
    setting: "Counts or shares",
  },
  {
    id: "reasons",
    name: "Reasons",
    shows: "Why reviewers disagreed, by kind of object",
    setting: "Top N",
  },
  {
    id: "opinion",
    name: "Opinion answers",
    shows: "The answers to the opinion form",
    setting: "Which questions",
  },
  {
    id: "worst",
    name: "Worst objects",
    shows: "The objects the AI got most wrong, with crops",
    setting: "How many",
  },
];

export const flowNodes = [
  { id: "lr", x: 0, y: 10, title: "Researcher", kind: "root" as const, w: 104, h: 50 },
  { id: "lv", x: 0, y: 140, title: "Reviewer", kind: "root" as const, w: 104, h: 50 },
  { id: "la", x: 0, y: 270, title: "Adjudicator", kind: "root" as const, w: 104, h: 50 },
  {
    id: "up",
    x: 130,
    y: 8,
    title: "Upload",
    sub: "three steps",
    kind: "screen" as const,
    w: 140,
    h: 54,
  },
  {
    id: "rm",
    x: 300,
    y: 8,
    title: "Run a model",
    sub: "slides without results",
    kind: "step" as const,
    w: 150,
    h: 54,
  },
  {
    id: "tk",
    x: 480,
    y: 8,
    title: "New review task",
    sub: "five steps",
    kind: "screen" as const,
    w: 150,
    h: 54,
  },
  {
    id: "tm",
    x: 660,
    y: 8,
    title: "Team",
    sub: "nudge, reassign",
    kind: "step" as const,
    w: 130,
    h: 54,
  },
  {
    id: "dq",
    x: 1000,
    y: 8,
    title: "Disagreements",
    sub: "the queue",
    kind: "screen" as const,
    w: 140,
    h: 54,
  },
  {
    id: "so",
    x: 1260,
    y: 8,
    title: "Sign-off",
    sub: "soft lock",
    kind: "screen" as const,
    w: 120,
    h: 54,
  },
  {
    id: "ev",
    x: 1410,
    y: 8,
    title: "Evaluation report",
    sub: "pages and PDF",
    kind: "end" as const,
    w: 160,
    h: 54,
  },
  {
    id: "mw",
    x: 130,
    y: 138,
    title: "My work",
    sub: "to review",
    kind: "step" as const,
    w: 140,
    h: 54,
  },
  {
    id: "gr",
    x: 300,
    y: 138,
    title: "Guided review ⇄ Full viewer",
    kind: "screen" as const,
    w: 180,
    h: 54,
  },
  {
    id: "dc",
    x: 510,
    y: 138,
    title: "Decide objects",
    sub: "regions, then cells",
    kind: "step" as const,
    w: 150,
    h: 54,
  },
  {
    id: "sd",
    x: 690,
    y: 138,
    title: "Slide done",
    sub: "opinion, Submit",
    kind: "screen" as const,
    w: 140,
    h: 54,
  },
  {
    id: "nx",
    x: 860,
    y: 138,
    title: "Submit, next slide",
    sub: "reopen until sign-off",
    kind: "step" as const,
    w: 170,
    h: 54,
  },
  {
    id: "aj",
    x: 1040,
    y: 268,
    title: "Decide queued objects",
    sub: "reviewers anonymous",
    kind: "screen" as const,
    w: 180,
    h: 54,
  },
];

export const flowEdges = [
  { from: "up", to: "rm" },
  { from: "rm", to: "tk" },
  { from: "tk", to: "tm" },
  { from: "tm", to: "dq" },
  { from: "dq", to: "so" },
  { from: "so", to: "ev" },
  { from: "tk", to: "mw", label: "task sent", out: "b" as const, in: "t" as const },
  { from: "mw", to: "gr" },
  { from: "gr", to: "dc" },
  { from: "dc", to: "sd" },
  { from: "sd", to: "nx" },
  { from: "nx", to: "dq", label: "all submitted", out: "t" as const, in: "l" as const },
  { from: "dq", to: "aj", label: "sent", out: "b" as const, in: "t" as const },
  { from: "aj", to: "so", label: "decided", out: "r" as const, in: "b" as const },
];
