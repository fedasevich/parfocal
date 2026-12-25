import { parseSync } from "oxc-parser";

export const risks = [
  "noCheck",
  "readOnce",
  "waitThenCheck",
  "absentTooSoon",
  "heldAnswer",
  "sameFolder",
] as const;

export type Risk = (typeof risks)[number];

export type RiskCounts = Partial<Record<Risk, number>>;

export const adviceOf: Record<Risk, string> = {
  noCheck: "a test without a check cannot fail, so check what a person would see",
  readOnce:
    "a value read once right after an action can still change, so use expect(locator) or expect.poll",
  waitThenCheck: "a fixed wait before a check depends on the machine, so wait for the state itself",
  absentTooSoon:
    "nothing is on a page that has only begun to load, so first check something that is there",
  heldAnswer:
    "a list of held answers can keep one for ever when the order changes, so hold behind one promise as hold-api.ts does",
  sameFolder:
    "two titles that differ only in signs share one output folder, so give them different words",
};

type Tree = { readonly type?: string; readonly [key: string]: unknown };

type Imports = ReadonlyMap<string, { readonly from: string; readonly name: string }>;

export type SpecFile = {
  readonly program: Tree;
  readonly checking: ReadonlySet<string>;
};

const isTree = (value: unknown): value is Tree => typeof value === "object" && value !== null;

const treesIn = (node: Tree): Tree[] =>
  Object.values(node).flatMap((value) =>
    Array.isArray(value) ? value.filter(isTree) : isTree(value) ? [value] : [],
  );

const some = (node: unknown, wanted: (tree: Tree) => boolean): boolean =>
  isTree(node) && (wanted(node) || treesIn(node).some((child) => some(child, wanted)));

const visit = (node: Tree, enter: (tree: Tree) => boolean) => {
  if (!enter(node)) return;
  for (const child of treesIn(node)) visit(child, enter);
};

const listOf = (value: unknown): Tree[] => (Array.isArray(value) ? value.filter(isTree) : []);

const nameOf = (value: unknown): string =>
  isTree(value) && value.type === "Identifier" ? String(value["name"]) : "";

const methodOf = (call: Tree): string =>
  isTree(call["callee"]) && call["callee"].type === "MemberExpression"
    ? nameOf(call["callee"]["property"])
    : "";

const rootOf = (node: unknown): string => {
  if (!isTree(node)) return "";
  if (node.type === "MemberExpression") return rootOf(node["object"]);
  if (node.type === "CallExpression") return rootOf(node["callee"]);
  return nameOf(node);
};

const isCall = (node: Tree) => node.type === "CallExpression";

const isFunction = (node: unknown): node is Tree =>
  isTree(node) &&
  (node.type === "ArrowFunctionExpression" ||
    node.type === "FunctionExpression" ||
    node.type === "FunctionDeclaration");

const waitingChecks = new Set(["waitFor", "waitForURL", "waitForFunction", "waitForSelector"]);

const checksWith = (names: ReadonlySet<string>) => (node: Tree) =>
  node.type === "ThrowStatement" ||
  (isCall(node) &&
    (["expect", "assert"].includes(rootOf(node["callee"])) || waitingChecks.has(methodOf(node)))) ||
  (node.type === "Identifier" && names.has(String(node["name"])));

function importsOf(program: Tree): Imports {
  const found = new Map<string, { from: string; name: string }>();
  for (const statement of listOf(program["body"])) {
    if (statement.type !== "ImportDeclaration" || !isTree(statement["source"])) continue;
    const from = String(statement["source"]["value"]);
    if (!from.startsWith(".")) continue;
    for (const part of listOf(statement["specifiers"])) {
      found.set(nameOf(part["local"]), { from, name: nameOf(part["imported"]) });
    }
  }
  return found;
}

export function readSpec(
  path: string,
  read: (path: string) => string | null,
  resolve: (from: string, path: string) => string,
  seen: Map<string, SpecFile> = new Map(),
): SpecFile {
  const known = seen.get(path);
  if (known !== undefined) return known;
  const program = parseSync(path, read(path) ?? "").program as unknown as Tree;
  const checking = new Set<string>();
  const file = { program, checking };
  seen.set(path, file);
  for (const [local, { from, name }] of importsOf(program)) {
    const target = resolve(from, path);
    if (read(target) === null || name === "test" || name === "expect") continue;
    if (readSpec(target, read, resolve, seen).checking.has(name)) checking.add(local);
  }
  const functions: { name: string; body: unknown }[] = [];
  visit(program, (node) => {
    if (node.type === "FunctionDeclaration") {
      functions.push({ name: nameOf(node["id"]), body: node["body"] });
    }
    if (node.type === "VariableDeclarator" && isFunction(node["init"])) {
      functions.push({ name: nameOf(node["id"]), body: node["init"]["body"] });
    }
    return true;
  });
  for (let size = -1; size !== checking.size; ) {
    size = checking.size;
    for (const { name, body } of functions) {
      if (some(body, checksWith(checking))) checking.add(name);
    }
  }
  return file;
}

const actions = new Set([
  "check",
  "click",
  "dblclick",
  "dispatchEvent",
  "down",
  "dragTo",
  "fill",
  "goBack",
  "goForward",
  "goto",
  "hover",
  "move",
  "press",
  "pressSequentially",
  "reload",
  "selectOption",
  "setChecked",
  "setInputFiles",
  "setViewportSize",
  "tap",
  "type",
  "uncheck",
  "up",
  "wheel",
]);

const awaitedCall = (statement: Tree | undefined): Tree | null => {
  const expression = statement?.type === "ExpressionStatement" ? statement["expression"] : null;
  if (!isTree(expression) || expression.type !== "AwaitExpression") return null;
  const call = expression["argument"];
  return isTree(call) && isCall(call) ? call : null;
};

const expectOf = (statement: Tree): Tree | null => {
  let node: unknown = statement["expression"];
  if (isTree(node) && node.type === "AwaitExpression") node = node["argument"];
  while (isTree(node)) {
    if (isCall(node) && nameOf(node["callee"]) === "expect") return node;
    node = node.type === "MemberExpression" ? node["object"] : node["callee"];
  }
  return null;
};

const readsOnce = (statement: Tree): boolean => {
  const [value] = listOf(expectOf(statement)?.["arguments"]);
  return (
    some(value, (node) => node.type === "AwaitExpression" && nameOf(node["argument"]) === "") ||
    some(value, (node) => isCall(node) && methodOf(node) === "url")
  );
};

const checksNext = (statement: Tree): boolean =>
  some(statement, (node) => isCall(node) && nameOf(node["callee"]) === "expect");

const loads = new Set(["goto", "reload"]);

const saysAbsent = (statement: Tree): boolean => {
  const check = awaitedCall(statement);
  if (check === null || rootOf(check) !== "expect") return false;
  const [given] = listOf(check["arguments"]);
  if (methodOf(check) === "toHaveCount") return given?.["value"] === 0;
  if (methodOf(check) === "toBeHidden") return true;
  return (
    methodOf(check) === "toBeVisible" &&
    some(check["callee"], (node) => nameOf(node["property"]) === "not")
  );
};

const isTest = (node: Tree): boolean => {
  if (!isCall(node)) return false;
  const callee = node["callee"];
  if (nameOf(callee) === "test") return true;
  return rootOf(callee) === "test" && ["only", "fail"].includes(methodOf(node));
};

const retried = (node: Tree): boolean =>
  isCall(node) && (methodOf(node) === "toPass" || methodOf(node) === "poll");

const folderOf = (title: string) => title.trim().replace(/[^\dA-Za-z-\u007f-\uffff]+/g, "-");

const textOf = (node: unknown): string | null =>
  isTree(node) && node.type === "Literal" && typeof node["value"] === "string"
    ? node["value"]
    : null;

function titlesOf(title: unknown, loops: ReadonlyMap<string, readonly string[]>): string[] {
  const plain = textOf(title);
  if (plain !== null) return [plain];
  if (!isTree(title) || title.type !== "TemplateLiteral") return [];
  const parts = listOf(title["quasis"]).map(
    (part) => (part["value"] as { cooked?: string }).cooked ?? "",
  );
  let titles = [parts[0] ?? ""];
  for (const [index, expression] of listOf(title["expressions"]).entries()) {
    const values = loops.get(nameOf(expression));
    if (values === undefined) return [];
    titles = titles.flatMap((start) =>
      values.map((value) => `${start}${value}${parts[index + 1] ?? ""}`),
    );
  }
  return titles;
}

const loopOf = (node: Tree): [string, readonly string[]] | null => {
  if (node.type !== "ForOfStatement" || !isTree(node["left"])) return null;
  let list = node["right"];
  if (isTree(list) && list.type === "TSAsExpression") list = list["expression"];
  if (!isTree(list) || list.type !== "ArrayExpression") return null;
  const values = listOf(list["elements"]).map(textOf);
  const name = nameOf(listOf(node["left"]["declarations"])[0]?.["id"]);
  return name === "" || values.includes(null) ? null : [name, values as string[]];
};

export function risksOf({ program, checking }: SpecFile): RiskCounts {
  const counts: RiskCounts = {};
  const add = (risk: Risk) => {
    counts[risk] = (counts[risk] ?? 0) + 1;
  };
  const checks = checksWith(checking);
  const folders = new Map<string, number>();
  const walk = (
    node: Tree,
    inRetry: boolean,
    loops: ReadonlyMap<string, readonly string[]>,
    group: string,
  ) => {
    const loop = loopOf(node);
    const inside = loop === null ? loops : new Map([...loops, loop]);
    const retry = inRetry || retried(node);
    let within = group;
    if (isCall(node) && methodOf(node) === "describe") {
      within = `${group} ${textOf(listOf(node["arguments"])[0]) ?? "?"}`;
    }
    if (isTest(node)) {
      const given = listOf(node["arguments"]);
      const body = given.at(-1);
      if (given.length > 1 && isFunction(body)) {
        if (!some(body["body"], checks)) add("noCheck");
        for (const title of titlesOf(given[0], inside)) {
          const folder = folderOf(`${within} ${title}`);
          folders.set(folder, (folders.get(folder) ?? 0) + 1);
        }
      }
    }
    if (node.type === "NewExpression" && nameOf(node["callee"]) === "Promise") {
      const [executor] = listOf(node["arguments"]);
      const release = isFunction(executor) ? nameOf(listOf(executor["params"])[0]) : "";
      const kept = (part: Tree) =>
        isCall(part) &&
        methodOf(part) === "push" &&
        listOf(part["arguments"]).some((value) =>
          some(value, (inner) => nameOf(inner) === release),
        );
      if (release !== "" && some(executor, kept)) add("heldAnswer");
    }
    if (node.type === "BlockStatement" && !retry) {
      const statements = listOf(node["body"]);
      for (const [index, statement] of statements.entries()) {
        const before = awaitedCall(statements[index - 1]);
        if (before === null) continue;
        if (methodOf(before) === "waitForTimeout" && checksNext(statement)) add("waitThenCheck");
        if (rootOf(before) === "page" && loads.has(methodOf(before)) && saysAbsent(statement))
          add("absentTooSoon");
        if (actions.has(methodOf(before)) && readsOnce(statement)) add("readOnce");
      }
    }
    for (const child of treesIn(node)) walk(child, retry, inside, within);
  };
  walk(program, false, new Map(), "");
  for (const times of folders.values()) if (times > 1) add("sameFolder");
  return counts;
}
