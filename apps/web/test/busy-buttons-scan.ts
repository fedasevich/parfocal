import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSync } from "oxc-parser";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const webSource = join(repoRoot, "apps/web/src");
const uiSource = join(repoRoot, "packages/ui/src");

type Node = { type: string; start: number; end: number } & Record<string, unknown>;

type ActionButton = {
  file: string;
  line: number;
  handler: string;
  via: string[];
  busy: boolean;
  skipped?: string;
};

type BindingKind = "function" | "param" | "mutator" | "request" | "import" | "other";

type Binding = {
  name: string;
  start: number;
  end: number;
  kind: BindingKind;
  body?: Node;
  from?: { file: string; name: string };
  call?: Node;
};

type Handoff = {
  component: string;
  prop: string;
  line: number;
  attributes: Map<string, Node | null>;
};

type Scan = {
  source: string;
  imports: Map<string, string>;
  bindings: Map<string, Binding[]>;
  props: Set<string>;
  elements: { node: Node; form: Node | undefined }[];
};

type Found = { line: number; handler: string; busy: boolean; needs: string[] };

const skippedFolders: [string, string][] = [];

const atOnce = "the change shows at once and saves in the background";
const decisions = "a decision press that PROTO-260 makes optimistic";
const annotationEdits = "annotation edits apply at once and the save queue sends them";

const skippedHandlers: [string, RegExp, string][] = [
  ["apps/web/src/app-tour/tour-host.tsx", /./, "the ADAPT tasks are rewriting the app tour"],
  ["apps/web/src/help/help-host.tsx", /tourFinished/, "Not now hides the offer at once"],
  ["apps/web/src/results/add-result-set.tsx", /^cancel\b/, "Cancel closes the panel at once"],
  ["apps/web/src/screens/admin/sections.tsx", /start\(run\)/, "the cancel waits for its undo"],
  ["apps/web/src/screens/disagreements/queue-screen.tsx", /DecidePanel\.on/, decisions],
  ["apps/web/src/screens/review/first-read.tsx", /finishOutline/, atOnce],
  ["apps/web/src/screens/review/object-card.tsx", /./, atOnce],
  ["apps/web/src/viewer/stage-guided-card.tsx", /./, atOnce],
  [
    "apps/web/src/viewer/slide-stage.tsx",
    /AnnotateTaskPanel\.classes$/,
    "the press only uses the class list, which loads with the slide",
  ],
  ["apps/web/src/viewer/stage-opinion.tsx", /^onClose\b/, "Cancel closes the dialog"],
  ["apps/web/src/viewer/stage-shape-edit.tsx", /./, atOnce],
  ["apps/web/src/viewer/stage-outline-tools.tsx", /./, atOnce],
  ["apps/web/src/screens/settings/shortcuts-section.tsx", /./, atOnce],
  ["apps/web/src/screens/viewer/full-viewer.tsx", /pick\(undefined\)/, "it only moves the view"],
  ["apps/web/src/screens/viewer/object-table.tsx", /onCsv/, "the CSV is built in the browser"],
  ["apps/web/src/annotations/layers-panel.tsx", /./, annotationEdits],
  [
    "apps/web/src/screens/ai-runs/ai-run-drawer.tsx",
    /runAgain/,
    "Run again only opens Run a model",
  ],
  [
    "apps/web/src/screens/ai-runs/ai-runs-screen.tsx",
    /runAgain/,
    "Run again only opens Run a model",
  ],
  ["apps/web/src/viewer/slide-stage.tsx", /StageMeasurementCard\.onApply/, annotationEdits],
  ["packages/ui/src/components/cells-panel.tsx", /./, decisions],
  ["packages/ui/src/components/notifications-panel.tsx", /onOpen/, "it opens the page at once"],
  ["packages/ui/src/components/slide-submitted-dialog.tsx", /onDiffer/, "it closes the dialog"],
  ["packages/ui/src/components/team.tsx", /onConfirm/, "the question closes at once"],
];

const mutationMethods = new Set(["mutate", "mutateAsync"]);

const handlerTypes = new Set([
  "ArrowFunctionExpression",
  "FunctionExpression",
  "Identifier",
  "MemberExpression",
  "ObjectExpression",
]);

const functionTypes = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
]);

const requestFunctions = new Set(
  [
    ...readFileSync(join(repoRoot, "packages/api-client/src/generated/api.ts"), "utf8").matchAll(
      /export const (\w+) = async \(/g,
    ),
  ].map((match) => match[1] as string),
);

function isNode(value: unknown): value is Node {
  return typeof value === "object" && value !== null && typeof (value as Node).type === "string";
}

function childrenOf(node: Node): Node[] {
  const found: Node[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === "parent") continue;
    if (Array.isArray(value)) {
      for (const item of value) if (isNode(item)) found.push(item);
    } else if (isNode(value)) {
      found.push(value);
    }
  }
  return found;
}

function walk(node: Node, visit: (node: Node, ancestors: Node[]) => void, ancestors: Node[] = []) {
  visit(node, ancestors);
  const next = [...ancestors, node];
  for (const child of childrenOf(node)) walk(child, visit, next);
}

function nameOf(node: unknown): string | undefined {
  if (!isNode(node)) return undefined;
  if (node.type === "Identifier" || node.type === "JSXIdentifier") return node.name as string;
  return undefined;
}

function functionOf(init: unknown): Node | undefined {
  if (!isNode(init)) return undefined;
  if (init.type === "ArrowFunctionExpression" || init.type === "FunctionExpression") return init;
  if (init.type === "CallExpression") {
    const callee = nameOf(init.callee);
    const first = (init.arguments as Node[])[0];
    if (
      callee !== undefined &&
      ["useCallback", "useEffectEvent", "useMemo"].includes(callee) &&
      first !== undefined
    ) {
      return functionOf(first);
    }
  }
  return undefined;
}

function patternNames(pattern: Node | undefined): string[] {
  if (!pattern) return [];
  if (pattern.type === "Identifier") return [pattern.name as string];
  if (pattern.type === "AssignmentPattern") return patternNames(pattern.left as Node);
  if (pattern.type === "RestElement") return patternNames(pattern.argument as Node);
  if (pattern.type === "ArrayPattern") {
    return (pattern.elements as (Node | null)[]).flatMap((item) =>
      item ? patternNames(item) : [],
    );
  }
  if (pattern.type === "ObjectPattern") {
    return (pattern.properties as Node[]).flatMap((property) =>
      property.type === "RestElement"
        ? patternNames(property)
        : patternNames(property.value as Node),
    );
  }
  if (pattern.type === "TSParameterProperty") return patternNames(pattern.parameter as Node);
  return [];
}

function resolveImport(from: string, specifier: string): string | undefined {
  let base: string | undefined;
  if (specifier.startsWith(".")) base = resolve(dirname(from), specifier);
  else if (specifier.startsWith("#")) base = join(webSource, specifier.slice(1));
  else if (specifier.startsWith("@parfocal/ui/")) {
    base = join(uiSource, specifier.slice("@parfocal/ui/".length));
  }
  if (base === undefined) return undefined;
  for (const candidate of [base, `${base}.tsx`, `${base}.ts`, join(base, "index.tsx")]) {
    if (/\.tsx?$/.test(candidate) && existsSync(candidate)) return candidate;
  }
  return undefined;
}

const scans = new Map<string, Scan>();

function scanOf(path: string): Scan {
  const cached = scans.get(path);
  if (cached) return cached;
  const source = readFileSync(path, "utf8");
  const lang = path.endsWith(".tsx") ? "tsx" : "ts";
  const program = parseSync(path, source, { lang }).program as unknown as Node;
  const scan: Scan = {
    source,
    imports: new Map(),
    bindings: new Map(),
    props: new Set(),
    elements: [],
  };
  const bind = (name: string, scope: Node, kind: BindingKind, extra: Partial<Binding> = {}) => {
    const binding: Binding = { name, start: scope.start, end: scope.end, kind, ...extra };
    scan.bindings.set(name, [...(scan.bindings.get(name) ?? []), binding]);
  };
  const hookCall = (init: unknown): Partial<Binding> => {
    if (!isNode(init) || init.type !== "CallExpression") return {};
    const callee = nameOf(init.callee);
    return callee?.startsWith("use") ? { call: init.callee as Node } : {};
  };
  walk(program, (node, ancestors) => {
    const scope = [...ancestors].reverse().find((item) => functionTypes.has(item.type)) ?? program;
    if (node.type === "ImportDeclaration") {
      const from = (node.source as Node).value as string;
      const target = resolveImport(path, from);
      for (const specifier of node.specifiers as Node[]) {
        const local = nameOf(specifier.local);
        if (local === undefined) continue;
        const imported = nameOf(specifier.imported);
        const request =
          from === "@parfocal/api-client" &&
          imported !== undefined &&
          requestFunctions.has(imported);
        if (target !== undefined) scan.imports.set(local, target);
        if (request) bind(local, program, "request");
        else if (target !== undefined && imported !== undefined) {
          bind(local, program, "import", { from: { file: target, name: imported } });
        } else bind(local, program, "other");
      }
    }
    if (node.type === "FunctionDeclaration") {
      const name = nameOf(node.id);
      if (name !== undefined) bind(name, scope, "function", { body: node });
    }
    if (functionTypes.has(node.type)) {
      for (const param of node.params as Node[]) {
        for (const name of patternNames(param)) bind(name, node, "param");
        if (param.type !== "ObjectPattern") continue;
        for (const property of param.properties as Node[]) {
          const key = nameOf(property.key);
          if (key !== undefined) scan.props.add(key);
        }
      }
    }
    if (node.type === "VariableDeclarator") {
      const id = node.id as Node;
      const name = nameOf(id);
      if (name !== undefined) {
        const body = functionOf(node.init);
        if (body) bind(name, scope, "function", { body });
        else bind(name, scope, "other", hookCall(node.init));
      } else if (id.type === "ObjectPattern") {
        for (const property of id.properties as Node[]) {
          const key = nameOf(property.key);
          for (const local of patternNames(property.value as Node)) {
            if (key !== undefined && mutationMethods.has(key)) bind(local, scope, "mutator");
            else bind(local, scope, "other", hookCall(node.init));
          }
        }
      } else {
        for (const local of patternNames(id)) bind(local, scope, "other");
      }
    }
    if (node.type === "JSXElement") {
      const form = [...ancestors]
        .reverse()
        .find(
          (ancestor) =>
            ancestor.type === "JSXElement" &&
            nameOf((ancestor.openingElement as Node).name) === "form",
        );
      scan.elements.push({ node, form });
    }
  });
  scans.set(path, scan);
  return scan;
}

function bindingAt(scan: Scan, name: string, offset: number): Binding | undefined {
  let best: Binding | undefined;
  for (const binding of scan.bindings.get(name) ?? []) {
    if (offset < binding.start || offset > binding.end) continue;
    if (!best || binding.end - binding.start < best.end - best.start) best = binding;
  }
  return best;
}

type Marks = { bindings: Set<Binding>; seeds: Set<string> };

function triggers(scan: Scan, node: Node, marks: Marks): boolean {
  let hit = false;
  walk(node, (current, ancestors) => {
    if (hit) return;
    const parent = ancestors.at(-1);
    if (current.type === "MemberExpression" && !current.computed) {
      const property = nameOf(current.property);
      if (property !== undefined && mutationMethods.has(property)) hit = true;
      if (property !== undefined && marks.seeds.has(property)) {
        const object = nameOf(current.object);
        if (object === "props") hit = true;
      }
      return;
    }
    if (current.type !== "Identifier") return;
    if (parent?.type === "MemberExpression" && parent.property === current && !parent.computed) {
      return;
    }
    if (parent?.type === "Property" && parent.key === current && !parent.shorthand) return;
    const name = current.name as string;
    const binding = bindingAt(scan, name, current.start);
    if (binding === undefined) {
      if (name === "fetch") hit = true;
      return;
    }
    if (marks.bindings.has(binding)) hit = true;
  });
  return hit;
}

function componentRange(scan: Scan, component: string | undefined): Binding | undefined {
  if (component === undefined) return undefined;
  return (scan.bindings.get(component) ?? []).find((binding) => binding.body !== undefined);
}

const exportMarks = new Map<string, boolean>();

function exportFires(file: string, name: string): boolean {
  const key = `${file}#${name}`;
  const known = exportMarks.get(key);
  if (known !== undefined) return known;
  exportMarks.set(key, false);
  const scan = scanOf(file);
  const binding = (scan.bindings.get(name) ?? []).find((item) => item.kind !== "param");
  const fires = binding !== undefined && marksOf(scan, new Set()).bindings.has(binding);
  exportMarks.set(key, fires);
  return fires;
}

function marksOf(scan: Scan, seeds: Set<string>, component?: string): Marks {
  const marks: Marks = { bindings: new Set(), seeds };
  const owner = componentRange(scan, component)?.body;
  for (const bindings of scan.bindings.values()) {
    for (const binding of bindings) {
      if (binding.kind === "mutator" || binding.kind === "request") marks.bindings.add(binding);
      if (binding.from && exportFires(binding.from.file, binding.from.name)) {
        marks.bindings.add(binding);
      }
      if (
        binding.kind === "param" &&
        seeds.has(binding.name) &&
        (owner === undefined || (binding.start === owner.start && binding.end === owner.end))
      ) {
        marks.bindings.add(binding);
      }
    }
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const bindings of scan.bindings.values()) {
      for (const binding of bindings) {
        if (marks.bindings.has(binding)) continue;
        const source = binding.body ?? binding.call;
        if (source && triggers(scan, source, marks)) {
          marks.bindings.add(binding);
          grew = true;
        }
      }
    }
  }
  return marks;
}

function attributesOf(element: Node): Map<string, Node | null> {
  const found = new Map<string, Node | null>();
  for (const attribute of (element.openingElement as Node).attributes as Node[]) {
    if (attribute.type !== "JSXAttribute") continue;
    const name = nameOf(attribute.name);
    if (name === undefined) continue;
    const value = attribute.value as Node | null;
    found.set(
      name,
      value?.type === "JSXExpressionContainer" ? (value.expression as Node) : (value ?? null),
    );
  }
  return found;
}

function lineOf(source: string, offset: number) {
  return source.slice(0, offset).split("\n").length;
}

function snippet(source: string, node: Node | null | undefined) {
  if (!node) return "";
  return source.slice(node.start, node.end).replaceAll(/\s+/g, " ").slice(0, 80);
}

function busyNames(busy: Node | null | undefined, scan: Scan): string[] {
  if (!busy) return [];
  const names: string[] = [];
  walk(busy, (node) => {
    if (node.type !== "Identifier") return;
    const binding = bindingAt(scan, node.name as string, node.start);
    if (binding?.kind === "param" && scan.props.has(binding.name)) names.push(binding.name);
  });
  return names;
}

function actionButtons(
  scan: Scan,
  seeds: Set<string>,
  component?: string,
): { buttons: Found[]; handoffs: Handoff[] } {
  const marks = marksOf(scan, seeds, component);
  const own = seeds.size > 0 ? marksOf(scan, new Set()) : undefined;
  const fires = (node: Node | null | undefined) =>
    !!node && triggers(scan, node, marks) && (own === undefined || !triggers(scan, node, own));
  const buttons: Found[] = [];
  const handoffs: Handoff[] = [];
  for (const { node, form } of scan.elements) {
    const tag = nameOf((node.openingElement as Node).name);
    if (tag === undefined) continue;
    const attributes = attributesOf(node);
    const line = lineOf(scan.source, node.start);
    if (tag === "Button") {
      const onClick = attributes.get("onClick");
      const submitsForm =
        form !== undefined &&
        (attributes.get("type") as Node | undefined)?.value === "submit" &&
        fires(attributesOf(form).get("onSubmit"));
      if (fires(onClick) || submitsForm) {
        buttons.push({
          line,
          handler: submitsForm ? "form onSubmit" : snippet(scan.source, onClick),
          busy: attributes.has("busy"),
          needs: busyNames(attributes.get("busy"), scan),
        });
      }
      continue;
    }
    if (!/^[A-Z]/.test(tag)) continue;
    for (const [prop, value] of attributes) {
      if (!value || !handlerTypes.has(value.type) || !fires(value)) continue;
      handoffs.push({ component: tag, prop, line, attributes });
    }
  }
  return { buttons, handoffs };
}

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return path.endsWith(".tsx") ? [path] : [];
  });
}

function skipReason(file: string, handler: string, via: string[]): string | undefined {
  const folder = skippedFolders.find(
    ([prefix]) => file.startsWith(prefix) || via.some((where) => where.startsWith(prefix)),
  );
  if (folder) return folder[1];
  const match = skippedHandlers.find(
    ([path, pattern]) =>
      (file === path || via.some((where) => where.startsWith(path))) &&
      pattern.test(`${handler} ${via.join(" ")}`),
  );
  return match?.[2];
}

type Reached = { file: string; button: Found; busy: boolean; needs: string[]; chain: string[] };

function reach(file: string, seeds: Set<string>, chain: string[], component?: string): Reached[] {
  if (chain.length > 4) return [];
  const scan = scanOf(file);
  const { buttons, handoffs } = actionButtons(scan, seeds, component);
  const reached: Reached[] = buttons.map((button) => ({
    file,
    button,
    busy: button.busy,
    needs: button.needs,
    chain,
  }));
  for (const handoff of handoffs) {
    const target = scan.imports.get(handoff.component) ?? file;
    const where = `${relative(repoRoot, file)}:${handoff.line} ${handoff.component}.${handoff.prop}`;
    const inners = reach(target, new Set([handoff.prop]), [...chain, where], handoff.component);
    for (const inner of inners) {
      const passed = inner.needs.every((name) => handoff.attributes.has(name));
      reached.push({
        ...inner,
        busy: inner.busy && passed,
        needs: passed
          ? inner.needs.flatMap((name) => busyNames(handoff.attributes.get(name), scan))
          : [],
      });
    }
  }
  return reached;
}

function findActionButtons(): ActionButton[] {
  const found = new Map<string, ActionButton>();
  for (const source of sourceFiles(webSource)) {
    for (const { file, button, busy, chain } of reach(source, new Set(), [])) {
      const path = relative(repoRoot, file);
      const via = chain.slice(0, 1);
      const key = `${path}:${button.line}:${via.join("")}`;
      const known = found.get(key);
      if (known) {
        known.busy &&= busy;
        continue;
      }
      const skipped = skipReason(path, button.handler, via);
      found.set(key, {
        file: path,
        line: button.line,
        handler: button.handler,
        via,
        busy,
        ...(skipped === undefined ? {} : { skipped }),
      });
    }
  }
  return [...found.values()].sort(
    (a, b) =>
      a.file.localeCompare(b.file) ||
      a.line - b.line ||
      a.via.join("").localeCompare(b.via.join("")),
  );
}

function describe(button: ActionButton): string {
  const via = button.via.length > 0 ? ` (from ${button.via.join("")})` : "";
  return `${button.file}:${button.line} ${button.handler}${via}`;
}

function formatList(buttons: ActionButton[]): string {
  const line = (button: ActionButton) => {
    const state = button.skipped ? "skipped" : button.busy ? "busy   " : "MISSING";
    const why = button.skipped ? ` [${button.skipped}]` : "";
    return `  ${state} ${describe(button)}${why}`;
  };
  const missing = buttons.filter((button) => !button.busy && !button.skipped);
  return [
    `${buttons.length} buttons start a request, ${missing.length} without busy`,
    ...buttons.map(line),
  ].join("\n");
}

export { type ActionButton, describe, findActionButtons, formatList };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(formatList(findActionButtons()));
}
