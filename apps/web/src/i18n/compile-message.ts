import type { CompiledMessage } from "@lingui/message-utils/compileMessage";

type Tokens = Exclude<CompiledMessage, string>;
type Choices = Record<string, CompiledMessage>;

const argumentStart = /^\{\s*[^\p{Pat_Syn}\p{Pat_WS}]/u;
const choiceTypes = new Set(["plural", "select", "selectordinal"]);

class Reader {
  at = 0;
  readonly text: string;

  constructor(text: string) {
    this.text = text;
  }

  fail(): never {
    throw new Error(`The message cannot be read at ${this.at}: ${this.text}`);
  }

  take(char: string): void {
    if (this.text[this.at] !== char) this.fail();
    this.at += 1;
  }

  word(): string {
    const [found] = /^\s*([^\s,{}]*)\s*/.exec(this.text.slice(this.at)) ?? [""];
    this.at += found.length;
    return found.trim();
  }

  quoted(): string {
    const rest = this.text.slice(this.at);
    const [found] = /^'[{}#](?:[^']|'')*'(?!')/.exec(rest) ?? [""];
    if (found === "") {
      this.at += rest.startsWith("''") ? 2 : 1;
      return "'";
    }
    this.at += found.length;
    return found.slice(1, -1).replaceAll("''", "'");
  }

  choices(inPlural: boolean): Choices {
    const choices: Choices = {};
    while (this.text[this.at] !== "}") {
      const key = this.word();
      if (key === "" || key.startsWith("offset:")) this.fail();
      this.take("{");
      choices[key.replace(/^=/, "")] = this.message(true, inPlural);
      this.take("}");
      this.at += /^\s*/.exec(this.text.slice(this.at))?.[0].length ?? 0;
    }
    return choices;
  }

  argument(inPlural: boolean): Tokens[number] {
    this.take("{");
    const name = this.word();
    if (this.text[this.at] === "}") {
      this.at += 1;
      return [name];
    }
    this.take(",");
    const type = this.word();
    if (!choiceTypes.has(type)) this.fail();
    this.take(",");
    const choices = this.choices(inPlural || type !== "select");
    this.take("}");
    return [name, type, choices] as Tokens[number];
  }

  message(inChoice = false, inPlural = false): CompiledMessage {
    const tokens: Tokens = [];
    let text = "";
    const flush = () => {
      if (text !== "") tokens.push(text);
      text = "";
    };
    while (this.at < this.text.length) {
      const char = this.text[this.at] ?? "";
      if (char === "}" && inChoice) break;
      if (char === "'") text += this.quoted();
      else if (argumentStart.test(this.text.slice(this.at))) {
        flush();
        tokens.push(this.argument(inPlural));
      } else if (char === "#" && inPlural) {
        flush();
        tokens.push("#");
        this.at += 1;
      } else {
        text += char;
        this.at += 1;
      }
    }
    flush();
    return tokens;
  }
}

const compiled = new Map<string, CompiledMessage>();

function readOrKeep(message: string): CompiledMessage {
  try {
    return new Reader(message).message();
  } catch (error) {
    console.error(error);
    return [message];
  }
}

export function compileMessage(message: string): CompiledMessage {
  const known = compiled.get(message);
  if (known !== undefined) return known;
  const made = readOrKeep(message);
  compiled.set(message, made);
  return made;
}
