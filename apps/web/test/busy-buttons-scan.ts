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

type Handoff = { component: string; prop: string; line: number; props: Set<string> };

type Scan = {
  path: string;
  source: string;
  imports: Map<string, string>;
  functions: Map<string, Node[]>;
  props: Set<string>;
  directMutators: Set<string>;
  requests: Set<string>;
  elements: { node: Node; form: Node | undefined }[];
};

const skippedFolders: [string, string][] = [
  ["apps/web/src/screens/clinical-report/", "the clinical report screens are being removed"],
];

const skippedHandlers: [string, RegExp, string][] = [];

const mutationMethods = new Set(["mutate", "mutateAsync"]);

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

function triggers(node: Node, names: Set<string>): boolean {
  let hit = false;
  walk(node, (current, ancestors) => {
    if (hit) return;
    const parent = ancestors.at(-1);
    if (current.type === "MemberExpression" && !current.computed) {
      const property = nameOf(current.property);
      if (property !== undefined && (mutationMethods.has(property) || names.has(property))) {
        hit = true;
      }
      return;
    }
    if (current.type !== "Identifier" || !names.has(current.name as string)) return;
    if (parent?.type === "MemberExpression" && parent.property === current && !parent.computed) {
      return;
    }
    if (parent?.type === "Property" && parent.key === current && !parent.shorthand) return;
    hit = true;
  });
  return hit;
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

function resolveImport(from: string, specifier: string): string | undefined {
  let base: string | undefined;
  if (specifier.startsWith(".")) base = resolve(dirname(from), specifier);
  else if (specifier.startsWith("#")) base = join(webSource, specifier.slice(1));
  else if (specifier.startsWith("@parfocal/ui/")) {
    base = join(uiSource, specifier.slice("@parfocal/ui/".length));
  }
  if (base === undefined) return undefined;
  for (const candidate of [base, `${base}.tsx`, `${base}.ts`, join(base, "index.tsx")]) {
    if (candidate.endsWith(".tsx") && existsSync(candidate)) return candidate;
  }
  return undefined;
}

const scans = new Map<string, Scan>();

function scanOf(path: string): Scan {
  const cached = scans.get(path);
  if (cached) return cached;
  const source = readFileSync(path, "utf8");
  const program = parseSync(path, source, { lang: "tsx" }).program as unknown as Node;
  const scan: Scan = {
    path,
    source,
    imports: new Map(),
    functions: new Map(),
    props: new Set(),
    directMutators: new Set(),
    requests: new Set(["fetch"]),
    elements: [],
  };
  const addFunction = (name: string, body: Node) => {
    scan.functions.set(name, [...(scan.functions.get(name) ?? []), body]);
  };
  walk(program, (node, ancestors) => {
    if (node.type === "ImportDeclaration") {
      const from = (node.source as Node).value as string;
      if (from === "@parfocal/api-client") {
        for (const specifier of node.specifiers as Node[]) {
          const local = nameOf(specifier.local);
          const imported = nameOf(specifier.imported);
          if (local !== undefined && imported !== undefined && requestFunctions.has(imported)) {
            scan.requests.add(local);
          }
        }
      }
      const target = resolveImport(path, from);
      if (target === undefined) return;
      for (const specifier of node.specifiers as Node[]) {
        const local = nameOf(specifier.local);
        if (local !== undefined) scan.imports.set(local, target);
      }
    }
    if (node.type === "FunctionDeclaration") {
      const name = nameOf(node.id);
      if (name !== undefined) addFunction(name, node);
    }
    if (
      node.type === "FunctionDeclaration" ||
      node.type === "ArrowFunctionExpression" ||
      node.type === "FunctionExpression"
    ) {
      for (const param of node.params as Node[]) {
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
      const body = functionOf(node.init);
      if (name !== undefined && body !== undefined) addFunction(name, body);
      if (id.type === "ObjectPattern") {
        for (const property of id.properties as Node[]) {
          const key = nameOf(property.key);
          const local = nameOf(property.value);
          if (key !== undefined && local !== undefined && mutationMethods.has(key)) {
            scan.directMutators.add(local);
          }
        }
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

function triggerNames(scan: Scan, seeds: Set<string>): Set<string> {
  const names = new Set([...seeds, ...scan.directMutators, ...scan.requests]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [name, bodies] of scan.functions) {
      if (names.has(name)) continue;
      if (bodies.some((body) => triggers(body, names))) {
        names.add(name);
        grew = true;
      }
    }
  }
  return names;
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
    const name = nameOf(node);
    if (name !== undefined && node.type === "Identifier" && scan.props.has(name)) names.push(name);
  });
  return names;
}

type Found = { line: number; handler: string; busy: boolean; needs: string[] };

function actionButtons(
  scan: Scan,
  seeds: Set<string>,
): { buttons: Found[]; handoffs: Handoff[] } {
  const names = triggerNames(scan, seeds);
  const own = seeds.size > 0 ? triggerNames(scan, new Set()) : undefined;
  const fires = (node: Node | null | undefined) =>
    !!node && triggers(node, names) && (own === undefined || !triggers(node, own));
  const buttons: Found[] = [];
  const handoffs: Handoff[] = [];
  for (const { node, form } of scan.elements) {
    const opening = node.openingElement as Node;
    const tag = nameOf(opening.name);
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
        const busy = attributes.get("busy");
        buttons.push({
          line,
          handler: submitsForm ? "form onSubmit" : snippet(scan.source, onClick),
          busy: attributes.has("busy"),
          needs: busyNames(busy, scan),
        });
      }
      continue;
    }
    if (!/^[A-Z]/.test(tag)) continue;
    for (const [prop, value] of attributes) {
      if (!/^on[A-Z]/.test(prop) || !fires(value)) continue;
      handoffs.push({ component: tag, prop, line, props: new Set(attributes.keys()) });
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

function skipReason(file: string, handler: string): string | undefined {
  const folder = skippedFolders.find(([prefix]) => file.startsWith(prefix));
  if (folder) return folder[1];
  const match = skippedHandlers.find(
    ([path, pattern]) => file === path && pattern.test(handler),
  );
  return match?.[2];
}

function findActionButtons(): ActionButton[] {
  const found = new Map<string, ActionButton>();
  const record = (file: string, button: Found, via: string[], busy: boolean) => {
    const path = relative(repoRoot, file);
    const key = `${path}:${button.line}`;
    const known = found.get(key);
    if (known) {
      known.busy &&= busy;
      const where = via[0];
      if (where !== undefined && !known.via.includes(where)) known.via.push(where);
      return;
    }
    const skipped = skipReason(path, button.handler);
    found.set(key, {
      file: path,
      line: button.line,
      handler: button.handler,
      via: via.slice(0, 1),
      busy,
      ...(skipped === undefined ? {} : { skipped }),
    });
  };
  const visit = (
    file: string,
    seeds: Set<string>,
    via: string[],
    caller: Set<string> | undefined,
  ) => {
    if (via.length > 4) return;
    const scan = scanOf(file);
    const { buttons, handoffs } = actionButtons(scan, seeds);
    for (const button of buttons) {
      const passed = caller === undefined || button.needs.every((name) => caller.has(name));
      record(file, button, via, button.busy && passed);
    }
    for (const handoff of handoffs) {
      const target = scan.imports.get(handoff.component) ?? file;
      const where = `${relative(repoRoot, file)}:${handoff.line} ${handoff.component}.${handoff.prop}`;
      visit(target, new Set([handoff.prop]), [...via, where], handoff.props);
    }
  };
  for (const file of sourceFiles(webSource)) visit(file, new Set(), [], undefined);
  return [...found.values()].sort(
    (a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.via.length - b.via.length,
  );
}

function formatList(buttons: ActionButton[]): string {
  const line = (button: ActionButton) => {
    const via = button.via.length > 0 ? ` (from ${button.via.join(", ")})` : "";
    const why = button.skipped ? ` [skipped: ${button.skipped}]` : "";
    return `  ${button.busy ? "busy " : "MISSING"} ${button.file}:${button.line} ${button.handler}${via}${why}`;
  };
  const missing = buttons.filter((button) => !button.busy && !button.skipped);
  return [
    `${buttons.length} buttons start a request, ${missing.length} without busy`,
    ...buttons.map(line),
  ].join("\n");
}

export { type ActionButton, findActionButtons, formatList };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(formatList(findActionButtons()));
}
