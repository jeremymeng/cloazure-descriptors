// A small EDN reader and printer for manifest.edn and toolchain/emitter.edn.
// Supports nil, booleans, numbers, strings, keywords, symbols, vectors, lists,
// maps, comments and #_ discards. Keyword map keys read as plain strings;
// keyword values read as Keyword instances.

export class Keyword {
  constructor(name) {
    this.name = name;
  }
  toString() {
    return `:${this.name}`;
  }
}

const WS = /[\s,]/;
const DELIM = /[\s,()[\]{}";]/;
const ESCAPES = { n: "\n", t: "\t", r: "\r", '"': '"', "\\": "\\" };

export function readEdn(text, source = "<edn>") {
  let i = 0;
  const fail = (msg) => {
    const line = text.slice(0, i).split("\n").length;
    throw new Error(`${source}:${line}: ${msg}`);
  };
  const skip = () => {
    for (;;) {
      while (i < text.length && WS.test(text[i])) i++;
      if (text[i] === ";") {
        while (i < text.length && text[i] !== "\n") i++;
      } else if (text.startsWith("#_", i)) {
        i += 2;
        read();
      } else return;
    }
  };
  const token = () => {
    const start = i;
    while (i < text.length && !DELIM.test(text[i])) i++;
    return text.slice(start, i);
  };
  const seq = (close) => {
    const items = [];
    for (;;) {
      skip();
      if (i >= text.length) fail(`missing ${close}`);
      if (text[i] === close) {
        i++;
        return items;
      }
      items.push(read());
    }
  };
  const read = () => {
    skip();
    if (i >= text.length) fail("unexpected end of input");
    const c = text[i];
    if (c === "{") {
      i++;
      const items = seq("}");
      if (items.length % 2) fail("map with an odd number of forms");
      const map = {};
      for (let k = 0; k < items.length; k += 2) {
        const key = items[k] instanceof Keyword ? items[k].name : items[k];
        if (typeof key !== "string") fail("map keys must be keywords or strings");
        if (Object.hasOwn(map, key)) fail(`duplicate map key ${key}`);
        map[key] = items[k + 1];
      }
      return map;
    }
    if (c === "[") {
      i++;
      return seq("]");
    }
    if (c === "(") {
      i++;
      return seq(")");
    }
    if (c === '"') {
      i++;
      let s = "";
      for (;;) {
        if (i >= text.length) fail("unterminated string");
        const ch = text[i++];
        if (ch === '"') return s;
        if (ch !== "\\") {
          s += ch;
          continue;
        }
        const e = text[i++];
        if (e in ESCAPES) s += ESCAPES[e];
        else if (e === "u") {
          s += String.fromCharCode(parseInt(text.slice(i, i + 4), 16));
          i += 4;
        } else fail(`unsupported escape \\${e}`);
      }
    }
    if (c === ":") {
      i++;
      const name = token();
      if (!name) fail("empty keyword");
      return new Keyword(name);
    }
    if ("}])".includes(c)) fail(`unexpected ${c}`);
    const t = token();
    if (!t) fail(`unexpected ${c}`);
    if (t === "nil") return null;
    if (t === "true") return true;
    if (t === "false") return false;
    if (/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(t)) return Number(t);
    return { symbol: t };
  };
  const value = read();
  skip();
  if (i < text.length) fail("trailing content");
  return value;
}

/** Prints a value as EDN, one map entry per line; nested maps and vectors of maps are indented. */
export function printEdn(value, indent = 0) {
  const pad = " ".repeat(indent);
  if (value === null || value === undefined) return "nil";
  if (value instanceof Keyword) return value.toString();
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    if (value.every((v) => typeof v !== "object" || v === null || v instanceof Keyword)) {
      return `[${value.map((v) => printEdn(v)).join(" ")}]`;
    }
    return `[${value.map((v, n) => (n ? `\n${pad} ` : "") + printEdn(v, indent + 1)).join("")}]`;
  }
  const entries = Object.entries(value).filter(([, v]) => v !== undefined);
  return `{${entries
    .map(([k, v], n) => `${n ? `\n${pad} ` : ""}:${k} ${printEdn(v, indent + k.length + 3)}`)
    .join("")}}`;
}
