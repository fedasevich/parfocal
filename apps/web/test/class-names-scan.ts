import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSync } from "oxc-parser";
import { __unstable__loadDesignSystem } from "tailwindcss";

export const repo = new URL("../../../", import.meta.url);

type Tree = { readonly type?: string; readonly [key: string]: unknown };

type Manifest = {
  readonly style?: string;
  readonly exports?: Record<string, string | { readonly style?: string }>;
};

const entry = fileURLToPath(new URL("packages/ui/src/styles/globals.css", repo));

const colourUtility =
  /^(?:text|bg|border(?:-[trblxyse])?|fill|stroke|ring|outline|divide|decoration|caret|accent|placeholder|shadow|from|via|to)-[a-z][\w/-]*$/;

const styleHook = /^(?:group|peer|pf)[/-]/;

const plainAttribute = /^(?:data-|aria-|id$|key$|name$|testId$)/;

const classCalls = new Set(["cn", "cva", "clsx"]);

function stylesheetOf(id: string, base: string): string {
  if (id.startsWith(".")) return resolve(base, id);
  const parts = id.split("/");
  const name = parts.splice(0, id.startsWith("@") ? 2 : 1).join("/");
  const paths = createRequire(join(base, "index.js")).resolve.paths(name) ?? [];
  for (const path of paths) {
    try {
      const root = join(path, name);
      const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as Manifest;
      const key = parts.length === 0 ? "." : `./${parts.join("/")}`;
      const found = manifest.exports?.[key];
      return join(root, typeof found === "string" ? found : (found?.style ?? manifest.style ?? ""));
    } catch {}
  }
  throw new Error(`no stylesheet for ${id}`);
}

export async function classChecker(): Promise<(names: string[]) => boolean[]> {
  const design = await __unstable__loadDesignSystem(readFileSync(entry, "utf8"), {
    base: dirname(entry),
    loadStylesheet: (id, base) => {
      const path = stylesheetOf(id, base);
      return Promise.resolve({
        path,
        base: dirname(path),
        content: readFileSync(path, "utf8"),
      });
    },
  });
  const known = new Map<string, boolean>();
  return (names) => {
    const fresh = [...new Set(names.filter((name) => !known.has(name)))];
    design.candidatesToCss(fresh).forEach((css, index) => {
      known.set(fresh[index] ?? "", css !== null);
    });
    return names.map((name) => known.get(name) ?? false);
  };
}

const isTree = (value: unknown): value is Tree => typeof value === "object" && value !== null;

const nameOf = (value: unknown) => {
  const name = isTree(value) ? value["name"] : null;
  return typeof name === "string" ? name : "";
};

const plainProperty = (key: unknown) => {
  const quoted = isTree(key) && typeof key["value"] === "string" ? key["value"] : nameOf(key);
  return quoted === "defaultVariants" || quoted.startsWith("data-");
};

function literalsOf(source: string, path: string) {
  const found: { text: string; at: number; inClass: boolean }[] = [];
  const walk = (node: unknown, inClass: boolean) => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item, inClass);
      return;
    }
    if (!isTree(node)) return;
    const at = Number(node["start"] ?? 0);
    if (node.type === "Literal" && typeof node["value"] === "string") {
      found.push({ text: node["value"], at, inClass });
      return;
    }
    if (node.type === "TemplateElement") {
      const value = node["value"] as { cooked?: string };
      found.push({ text: value.cooked ?? "", at, inClass });
      return;
    }
    if (node.type === "Property" && plainProperty(node["key"])) return;
    if (node.type === "JSXAttribute" && plainAttribute.test(nameOf(node["name"]))) return;
    const own =
      (node.type === "JSXAttribute" && /class(Name)?$/i.test(nameOf(node["name"]))) ||
      (node.type === "CallExpression" && classCalls.has(nameOf(node["callee"])));
    const plain =
      node.type === "BinaryExpression" ||
      node.type === "MemberExpression" ||
      (node.type === "CallExpression" && !own);
    for (const [key, value] of Object.entries(node)) {
      if (key === "type" || (node.type === "ConditionalExpression" && key === "test")) continue;
      walk(value, (inClass || own) && !plain && !(node.type === "Property" && key === "key"));
    }
  };
  walk(parseSync(path, source).program, false);
  return found;
}

export function undefinedClasses(
  source: string,
  path: string,
  check: (names: string[]) => boolean[],
): { line: number; name: string }[] {
  return literalsOf(source, path).flatMap(({ text, at, inClass }) => {
    const names = text.split(/\s+/).filter((name) => name !== "");
    const defined = check(names);
    const mostlyClasses = defined.filter(Boolean).length * 2 >= names.length;
    return names
      .filter((name, index) => {
        const last = name.slice(name.lastIndexOf(":") + 1);
        if (defined[index] || !/^[a-z[(!-].*-/.test(last) || styleHook.test(last)) return false;
        return inClass || mostlyClasses || (names.length === 1 && colourUtility.test(last));
      })
      .map((name) => ({ line: source.slice(0, at).split("\n").length, name }));
  });
}
