import type { ShortcutSource } from "@parfocal/ui/components/shortcut-editor";
import type { ActionDef, Scope } from "../../keys/actions.ts";

export type KeyContext = "all" | "review" | "compare" | "count";

export type KeyAction = {
  id: string;
  name: string;
  keys: string[];
  source: ShortcutSource;
  group: string;
  context: KeyContext;
  scope: Scope;
  presets?: NonNullable<ActionDef["presets"]>;
  holdMs?: number;
  inInputs?: boolean;
  range?: boolean;
  direction?: boolean;
  hold?: boolean;
  sustain?: boolean;
  sequence?: boolean;
  safe?: boolean;
  fixed?: boolean;
  note?: string;
};

type Row = [string, string, string[], ShortcutSource, Partial<KeyAction>?];

const keymap: [string, KeyContext, Scope, Row[]][] = [
  [
    "Move around",
    "all",
    "viewer",
    [
      ["zoomin", "Zoom in", ["+"], "clin"],
      ["zoomout", "Zoom out", ["-"], "clin"],
      ["fit", "Fit the slide", ["0"], "new"],
      ["zoomsel", "Zoom to the selection", ["⇧F"], "new"],
      ["mag", "Objective 1.25× to 40×", ["⌥1 … ⌥6"], "clin", { range: true }],
      [
        "pan",
        "Pan, faster with Shift",
        ["Arrows"],
        "clin",
        {
          direction: true,
          sustain: true,
          note: "in Annotate with a selection the same keys nudge it, ten pixels with Shift",
        },
      ],
      ["peek", "Whole slide", ["Z"], "new", { hold: true }],
      ["viewback", "Back to the previous view", ["⌥←"], "new"],
      ["viewforward", "Forward to the next view", ["⌥→"], "new"],
      ["prevslide", "Previous slide", ["Q"], "clin"],
      [
        "nextslide",
        "Next slide",
        ["E"],
        "clin",
        { note: "full viewer only. Guided review opens the next slide after Submit" },
      ],
      ["area", "Go to AI area n", ["G then 1 … 9"], "new", { sequence: true }],
      ["prevarea", "Previous area, by size", ["["], "new"],
      ["nextarea", "Next area, by size", ["]"], "new"],
      ["brightup", "Slide brighter", ["⌥↑"], "new", { inInputs: true }],
      ["brightdown", "Slide dimmer", ["⌥↓"], "new", { inInputs: true }],
      ["brightreset", "Slide brightness back to 100%", ["⌥0"], "new"],
      ["contrastup", "More slide contrast", ["⌥⇧↑"], "new", { inInputs: true }],
      ["contrastdown", "Less slide contrast", ["⌥⇧↓"], "new", { inInputs: true }],
      ["contrastreset", "Slide contrast back to 100%", ["⌥⇧0"], "new"],
    ],
  ],
  [
    "Deciding",
    "review",
    "review",
    [
      ["dagree", "Agree", ["K"], "new", { note: "in the style Agree with the AI" }],
      ["ddisagree", "Disagree", ["X"], "new", { note: "in the style Agree with the AI" }],
      ["dyes", "Yes", ["Y"], "new", { note: "in the style Yes or no" }],
      ["dno", "No", ["N"], "new", { note: "in the style Yes or no" }],
      [
        "dcert",
        "How sure, from Certainly not to Certainly",
        ["1 … 5"],
        "new",
        { range: true, note: "in the style 5-point certainty" },
      ],
      [
        "dclass",
        "The class: Tumor, Stroma, Immune, Other",
        ["1 … 4"],
        "qp",
        {
          range: true,
          note: "in the style Pick the class blind, and on cells in Agree with the AI",
        },
      ],
      ["dunsure", "Not sure", ["U"], "new", { note: "every style but 5-point certainty" }],
      [
        "drest",
        "Agree with the rest",
        ["⇧K"],
        "new",
        { note: "the open cells in the cells panel" },
      ],
      ["dnote", "Add a note", ["⇧N"], "new", { note: "once the object has a decision" }],
      ["dnext", "Skip for now, next object", ["J"], "new"],
      ["dprev", "Previous object", ["⇧J"], "new"],
      [
        "dnear",
        "Step between cells",
        ["Arrows"],
        "new",
        {
          direction: true,
          note: "in the cells panel, one cell sideways and one row up or down. Shift pans",
        },
      ],
      [
        "dpan",
        "Pan while a cell is selected",
        ["⇧Arrows"],
        "new",
        { direction: true, note: "on the slide, next to the type bar" },
      ],
      [
        "dtypebar",
        "Show or hide the type bar",
        ["⇧B"],
        "new",
        { note: "on a cell on the slide. The type keys keep working while it is hidden" },
      ],
      ["dadd", "Add something the AI missed", [], "new"],
      ["dsubmit", "Submit the slide", ["↵"], "new", { note: "on the Slide done card" }],
    ],
  ],
  [
    "The review rail",
    "review",
    "review",
    [
      [
        "annotate",
        "Annotate this slide",
        ["P"],
        "new",
        { note: "in a review. In Annotate the same key draws a polygon" },
      ],
      ["aitools", "AI tools", ["⇧A"], "new", { note: "A alone shows or hides overlays" }],
    ],
  ],
  [
    "Tools",
    "all",
    "annotate",
    [
      ["tselect", "Select", ["V"], "fig", { presets: { qupath: ["M"] } }],
      ["thand", "Hand", ["H"], "fig"],
      ["tsmart", "Smart select (AI)", ["S"], "new", { presets: { qupath: ["W"] } }],
      ["tauto", "Auto region (AI)", ["U"], "new"],
      ["tpoly", "Polygon", ["P"], "qp"],
      ["tfree", "Freehand", ["⇧P"], "fig"],
      ["trect", "Rectangle", ["R"], "qp"],
      ["tellipse", "Ellipse", ["O"], "fig", { presets: { qupath: ["E"] } }],
      ["tmarker", "Count marker", ["M"], "new", { presets: { qupath: ["."] } }],
      ["truler", "Ruler", ["L"], "qp", { presets: { figma: ["⇧R"] } }],
      ["tarrow", "Arrow", ["⇧L"], "fig"],
      ["ttext", "Text", ["T"], "fig"],
      ["tcomment", "Comment", ["C"], "fig"],
      ["tbrush", "Brush", ["B"], "qp"],
      [
        "spacepan",
        "Pan while held, in any tool",
        ["Space"],
        "fig",
        { hold: true, note: "also in the middle of a draft or drag" },
      ],
      [
        "edit",
        "Edit the points of the selected shape",
        ["↵"],
        "fig",
        { note: "double-click does the same, Esc leaves. Alt+click removes a point" },
      ],
      [
        "delete",
        "Delete the selection, or its selected points",
        ["⌫"],
        "fig",
        { note: "Delete does the same. In a polygon draft it removes the last point" },
      ],
      ["selectall", "Select all shapes, or all points in edit mode", ["⌘A"], "fig"],
      ["group", "Group the selected shapes", ["⌘G"], "fig"],
      ["ungroup", "Ungroup the selected shapes", ["⇧⌘G"], "fig"],
      [
        "aclass",
        "Class n for new shapes, or re-class the selection",
        ["1 … 9"],
        "qp",
        {
          range: true,
          note: "in Annotate, in the project's class order. In review the digits answer the decision",
        },
      ],
    ],
  ],
  [
    "Checking AI objects",
    "all",
    "annotate",
    [
      [
        "aconfirm",
        "Confirm the selected AI object",
        ["D"],
        "new",
        { note: "on annotate tasks. Editing or deleting an AI object also checks it" },
      ],
      [
        "gguide",
        "Start or leave the guided check",
        ["⇧G"],
        "new",
        { note: "steps through the unchecked AI objects, least sure first" },
      ],
      ["gnext", "Skip to the next AI object in the guided check", ["⇧E"], "new"],
      ["gdelete", "Delete the current AI object in the guided check", ["⇧X"], "new"],
      ["gclass", "Give the current AI object the next class", ["⇧Y"], "new"],
    ],
  ],
  [
    "Counting stained cells",
    "count",
    "count",
    [
      ["kselect", "Select cells by click, or by a box with Shift held", ["V"], "fig"],
      ["kpan", "Hand", ["H"], "fig"],
      ["kloop", "Select cells with a loop", ["L"], "new"],
      ["kpositive", "Set to positive", ["P"], "new"],
      ["knegative", "Set to negative", ["N"], "new"],
      ["kundefined", "Set to undefined", ["U"], "new"],
      ["kleftout", "Leave out of the count", ["X"], "new"],
      ["kclear", "Let the cutoff decide again", ["⌫"], "new", { note: "removes an added cell" }],
      ["kclick", "Add a missed cell with one click (AI)", ["S"], "new"],
      ["kadd", "Draw a missed cell", ["D"], "new"],
      ["kmerge", "Merge cells", ["M"], "new"],
      ["kreshape", "Reshape a cell", ["R"], "new"],
      ["knext", "Next undefined cell", ["J"], "new"],
      ["kprev", "Previous undefined cell", ["⇧J"], "new"],
      ["klower", "Lower the cutoff", [","], "new", { note: "one step of 0.01" }],
      ["khigher", "Raise the cutoff", ["."], "new", { note: "one step of 0.01" }],
      ["khide", "Hide all outlines while held", ["O"], "new", { sustain: true }],
      ["kstep", "Finish the merge or the outline, or submit", ["↵"], "new"],
    ],
  ],
  [
    "Compare",
    "compare",
    "compare",
    [
      [
        "linkviews",
        "Link or unlink the panes",
        ["⇧L"],
        "new",
        { note: "in compare only. In Annotate the same key draws an arrow" },
      ],
    ],
  ],
  [
    "Panels and the slide",
    "all",
    "viewer",
    [
      ["panel", "Show or hide the panel", ["I"], "new"],
      ["preset", "Display preset 1 to 4", ["⇧1 … ⇧4"], "new", { range: true }],
      [
        "classn",
        "Show or hide class n on the slide",
        ["⇧W then 1 … 9"],
        "new",
        { sequence: true, note: "in the order of the class switches in the Display tab" },
      ],
      ["overlays", "Show or hide overlays", ["A"], "qp"],
      ["fill", "Fill outlines", ["F"], "qp"],
      ["tumormap", "Tumor map", ["⇧H"], "new"],
      ["hidehint", "Close the tool hint", ["⇧I"], "new"],
      ["search", "Find any action", ["⌘K"], "fig", { scope: "global", inInputs: true }],
      ["sheet", "Shortcut sheet", ["?"], "fig", { scope: "global" }],
      ["settings", "Settings", ["⌘,"], "fig", { scope: "global", inInputs: true }],
      [
        "developer",
        "Developer drawer",
        ["⇧⌘D"],
        "new",
        { scope: "global", note: "for researchers with developer mode" },
      ],
      ["hideui", "Hide all UI", ["⌘\\"], "fig", { inInputs: true }],
      ["undo", "Undo", ["⌘Z"], "fig", { fixed: true, scope: "global" }],
      ["redo", "Redo", ["⇧⌘Z"], "fig", { fixed: true, scope: "global" }],
      ["esc", "Close or go back", ["Esc"], "fig", { fixed: true, scope: "global", inInputs: true }],
    ],
  ],
];

export const keyGroups = keymap.map(([group, context]) => ({ group, context }));

export const keyActions: KeyAction[] = keymap.flatMap(([group, context, scope, rows]) =>
  rows.map(([id, name, keys, source, extra]) => ({
    id,
    name,
    keys,
    source,
    group,
    context,
    scope,
    ...extra,
  })),
);

const byId = new Map(keyActions.map((action) => [action.id, action]));

export function keyAction(id: string): KeyAction {
  const action = byId.get(id);
  if (action === undefined) throw new Error(`no shortcut ${id}`);
  return action;
}

export const reservedKeys: Record<string, string> = {
  "⌘W": "closes the browser tab",
  "⌘T": "opens a new tab",
  "⌘Q": "quits the browser",
  "⌘N": "opens a new window",
  "⌘R": "reloads the page",
  "⌘L": "jumps to the address bar",
  "⇧⌘T": "reopens a closed tab",
  "⌘P": "prints",
  "⌘H": "hides the window",
  "⌘M": "minimises the window",
  F5: "reloads the page",
  F11: "goes full screen",
};

export const directionSets: [string, string][] = [
  ["Arrows", "Arrow keys"],
  ["WASD", "W A S D"],
  ["IJKL", "I J K L"],
];

export const shortcutPresetNames = {
  default: "Viewer default",
  qupath: "QuPath-like",
  figma: "Figma-like",
} as const;

export type PresetKey = keyof typeof shortcutPresetNames;
