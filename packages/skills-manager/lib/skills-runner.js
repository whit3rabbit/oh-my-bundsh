// @bun
var __create = Object.create;
var __getProtoOf = Object.getPrototypeOf;
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
function __accessProp(key) {
  return this[key];
}
var __toESMCache_node;
var __toESMCache_esm;
var __toESM = (mod, isNodeMode, target) => {
  var canCache = mod != null && typeof mod === "object";
  if (canCache) {
    var cache = isNodeMode ? __toESMCache_node ??= new WeakMap : __toESMCache_esm ??= new WeakMap;
    var cached = cache.get(mod);
    if (cached)
      return cached;
  }
  target = mod != null ? __create(__getProtoOf(mod)) : {};
  const to = isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", { value: mod, enumerable: true }) : target;
  if (mod && typeof mod === "object" || typeof mod === "function") {
    for (let key of __getOwnPropNames(mod))
      if (!__hasOwnProp.call(to, key))
        __defProp(to, key, {
          get: __accessProp.bind(mod, key),
          enumerable: true
        });
  }
  if (canCache)
    cache.set(mod, to);
  return to;
};
var __commonJS = (cb, mod) => () => (mod || cb((mod = { exports: {} }).exports, mod), mod.exports);
var __esm = (fn, res, err) => () => {
  if (fn)
    try {
      res = fn(fn = 0);
    } catch (e) {
      err = [e];
    }
  if (err)
    throw err[0];
  return res;
};
var __require = import.meta.require;

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/rolldown-runtime.mjs
var __create2, __defProp2, __getOwnPropDesc, __getOwnPropNames2, __getProtoOf2, __hasOwnProp2, __commonJSMin = (cb, mod) => () => (mod || (cb((mod = { exports: {} }).exports, mod, mod.exports), cb = null), mod.exports), __exportAll = (all, flags) => {
  let target = Object.setPrototypeOf({}, null);
  for (var name in all)
    __defProp2(target, name, {
      get: all[name],
      enumerable: true
    });
  if (!(flags & 1))
    __defProp2(target, Symbol.toStringTag, { value: "Module" });
  return flags & 2 ? target : Object.preventExtensions(target);
}, __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames2(from))
      if (!__hasOwnProp2.call(to, key) && key !== except) {
        desc = __getOwnPropDesc(from, key);
        __defProp2(to, key, {
          get: desc && desc.get && !desc.configurable ? desc.get : () => from[key],
          enumerable: !desc || desc.enumerable
        });
      }
  }
  return to;
}, __toESM2 = (mod, isNodeMode, target) => (target = mod != null ? __create2(__getProtoOf2(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule || !__hasOwnProp2.call(mod, "default") ? __defProp2(target, "default", {
  value: mod,
  enumerable: true
}) : target, mod));
var init_rolldown_runtime = __esm(() => {
  __create2 = Object.create;
  __defProp2 = Object.defineProperty;
  __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  __getOwnPropNames2 = Object.getOwnPropertyNames;
  __getProtoOf2 = Object.getPrototypeOf;
  __hasOwnProp2 = Object.prototype.hasOwnProperty;
});

// node_modules/.bun/nostics@1.4.0/node_modules/nostics/dist/index.mjs
function toValueWithArgs(valFn, ...args) {
  return typeof valFn === "function" ? valFn(...args) : valFn;
}
function deriveDocs(docsBase, code) {
  return typeof docsBase === "string" ? `${docsBase}/${code.toLowerCase()}` : docsBase?.(code);
}
// @__NO_SIDE_EFFECTS__
function defineDiagnostics(options) {
  const reporters = options.reporters ?? [];
  const id = Symbol();
  const result = Object.defineProperty({}, "is", { value: createRegistryIs(id) });
  const { docsBase } = options;
  for (const code of Object.keys(options.codes)) {
    const def = options.codes[code];
    const docs = def.docs === false ? undefined : def.docs || deriveDocs(docsBase, code);
    const handle = (params = {}, reporterOptions = {}) => {
      const diagnostic = new Diagnostic({
        code,
        why: toValueWithArgs(def.why, params),
        fix: toValueWithArgs(def.fix, params),
        docs,
        cause: params.cause,
        sources: params.sources,
        data: toValueWithArgs(def.data, params)
      }, handle);
      diagnostic[id] = 1;
      for (const reporter of reporters)
        reporter(diagnostic, reporterOptions);
      return diagnostic;
    };
    handle.is = (err) => result.is(err) && err.code === code;
    result[code] = handle;
  }
  return result;
}
var captureStackTrace, Diagnostic, createRegistryIs = (id) => (error) => error instanceof Diagnostic && id in error;
var init_dist = __esm(() => {
  captureStackTrace = Error.captureStackTrace;
  Diagnostic = class Diagnostic extends Error {
    get why() {
      return this.message;
    }
    constructor(init, captureFrom = Diagnostic) {
      super(init.why, { cause: init.cause });
      this.code = this.name = init.code;
      this.docs = init.docs;
      this.fix = init.fix;
      this.sources = init.sources;
      this.data = init.data;
      captureStackTrace?.(this, captureFrom);
    }
    toJSON() {
      return {
        name: this.name,
        why: this.why,
        fix: this.fix,
        docs: this.docs,
        sources: this.sources,
        cause: this.cause,
        data: this.data,
        stack: this.stack
      };
    }
  };
});

// node_modules/.bun/nostics@1.4.0/node_modules/nostics/dist/formatters/ansi.mjs
// @__NO_SIDE_EFFECTS__
function ansiFormatter(colors) {
  return (d) => {
    const header = `${colors.bold(colors.red(`[${d.name}]`))} ${d.message}`;
    const details = [];
    if (d.fix)
      details.push(`${colors.dim("fix:")} ${d.fix}`);
    if (d.sources?.length)
      details.push(`${colors.dim("sources:")} ${d.sources.join(", ")}`);
    if (d.docs)
      details.push(`${colors.dim("see:")} ${colors.cyan(d.docs)}`);
    if (details.length === 0)
      return header;
    return [header, ...details.map((detail, i) => {
      return `${colors.dim(i < details.length - 1 ? "\u251C\u25B6" : "\u2570\u25B6")} ${detail}`;
    })].join(`
`);
  };
}
var init_ansi = () => {};

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/libs/picocolors.mjs
var require_picocolors;
var init_picocolors = __esm(() => {
  init_rolldown_runtime();
  require_picocolors = /* @__PURE__ */ __commonJSMin((exports, module) => {
    let p = process || {};
    let argv = p.argv || [];
    let env = p.env || {};
    let isColorSupported = !(!!env.NO_COLOR || argv.includes("--no-color")) && (!!env.FORCE_COLOR || argv.includes("--color") || p.platform === "win32" || (p.stdout || {}).isTTY && env.TERM !== "dumb" || !!env.CI);
    let formatter = (open, close, replace = open) => (input) => {
      let string = "" + input, index = string.indexOf(close, open.length);
      return ~index ? open + replaceClose(string, close, replace, index) + close : open + string + close;
    };
    let replaceClose = (string, close, replace, index) => {
      let result = "", cursor = 0;
      do {
        result += string.substring(cursor, index) + replace;
        cursor = index + close.length;
        index = string.indexOf(close, cursor);
      } while (~index);
      return result + string.substring(cursor);
    };
    let createColors = (enabled = isColorSupported) => {
      let f = enabled ? formatter : () => String;
      return {
        isColorSupported: enabled,
        reset: f("\x1B[0m", "\x1B[0m"),
        bold: f("\x1B[1m", "\x1B[22m", "\x1B[22m\x1B[1m"),
        dim: f("\x1B[2m", "\x1B[22m", "\x1B[22m\x1B[2m"),
        italic: f("\x1B[3m", "\x1B[23m"),
        underline: f("\x1B[4m", "\x1B[24m"),
        inverse: f("\x1B[7m", "\x1B[27m"),
        hidden: f("\x1B[8m", "\x1B[28m"),
        strikethrough: f("\x1B[9m", "\x1B[29m"),
        black: f("\x1B[30m", "\x1B[39m"),
        red: f("\x1B[31m", "\x1B[39m"),
        green: f("\x1B[32m", "\x1B[39m"),
        yellow: f("\x1B[33m", "\x1B[39m"),
        blue: f("\x1B[34m", "\x1B[39m"),
        magenta: f("\x1B[35m", "\x1B[39m"),
        cyan: f("\x1B[36m", "\x1B[39m"),
        white: f("\x1B[37m", "\x1B[39m"),
        gray: f("\x1B[90m", "\x1B[39m"),
        bgBlack: f("\x1B[40m", "\x1B[49m"),
        bgRed: f("\x1B[41m", "\x1B[49m"),
        bgGreen: f("\x1B[42m", "\x1B[49m"),
        bgYellow: f("\x1B[43m", "\x1B[49m"),
        bgBlue: f("\x1B[44m", "\x1B[49m"),
        bgMagenta: f("\x1B[45m", "\x1B[49m"),
        bgCyan: f("\x1B[46m", "\x1B[49m"),
        bgWhite: f("\x1B[47m", "\x1B[49m"),
        blackBright: f("\x1B[90m", "\x1B[39m"),
        redBright: f("\x1B[91m", "\x1B[39m"),
        greenBright: f("\x1B[92m", "\x1B[39m"),
        yellowBright: f("\x1B[93m", "\x1B[39m"),
        blueBright: f("\x1B[94m", "\x1B[39m"),
        magentaBright: f("\x1B[95m", "\x1B[39m"),
        cyanBright: f("\x1B[96m", "\x1B[39m"),
        whiteBright: f("\x1B[97m", "\x1B[39m"),
        bgBlackBright: f("\x1B[100m", "\x1B[49m"),
        bgRedBright: f("\x1B[101m", "\x1B[49m"),
        bgGreenBright: f("\x1B[102m", "\x1B[49m"),
        bgYellowBright: f("\x1B[103m", "\x1B[49m"),
        bgBlueBright: f("\x1B[104m", "\x1B[49m"),
        bgMagentaBright: f("\x1B[105m", "\x1B[49m"),
        bgCyanBright: f("\x1B[106m", "\x1B[49m"),
        bgWhiteBright: f("\x1B[107m", "\x1B[49m")
      };
    };
    module.exports = createColors();
    module.exports.createColors = createColors;
  });
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/color.mjs
var import_picocolors2, env, argv, isTTY, colorEnabled, pc, sgr = (code) => colorEnabled ? `\x1B[${code}m` : "", RESET, BOLD, DIM, TEXT, CYAN, YELLOW, GRAYS;
var init_color = __esm(() => {
  init_picocolors();
  import_picocolors2 = require_picocolors();
  env = process.env;
  argv = process.argv;
  isTTY = process.stdout.isTTY === true;
  colorEnabled = !(env.NO_COLOR || argv.includes("--no-color")) && !!(env.FORCE_COLOR || argv.includes("--color") || env.CI || isTTY && env.TERM !== "dumb");
  pc = (0, import_picocolors2.createColors)(colorEnabled);
  RESET = sgr("0");
  BOLD = sgr("1");
  DIM = sgr("38;5;102");
  TEXT = sgr("38;5;145");
  CYAN = sgr("36");
  YELLOW = sgr("33");
  GRAYS = [
    250,
    248,
    245,
    243,
    240,
    238
  ].map((code) => sgr(`38;5;${code}`));
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/diagnostics.mjs
import { AsyncLocalStorage } from "async_hooks";
function getGraphemeSegmenter() {
  return graphemeSegmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
}
function stripTerminalEscapes(str) {
  const len = str.length;
  let out = "";
  let chunkStart = 0;
  let nextBel = -2;
  let nextSt = -2;
  for (let i = 0;i < len; ) {
    const code = str.charCodeAt(i);
    if (code === 27) {
      if (i > chunkStart)
        out += str.slice(chunkStart, i);
      if (i + 1 >= len) {
        i += 1;
        chunkStart = i;
        continue;
      }
      const next = str.charCodeAt(i + 1);
      if (next === 93) {
        const start = i + 2;
        if (nextBel !== -1 && nextBel < start)
          nextBel = str.indexOf("\x07", start);
        if (nextSt !== -1 && nextSt < start)
          nextSt = str.indexOf("\x1B\\", start);
        if (nextBel !== -1 && (nextSt === -1 || nextBel < nextSt))
          i = nextBel + 1;
        else if (nextSt !== -1)
          i = nextSt + 2;
        else
          i = start;
        chunkStart = i;
        continue;
      }
      if (next === 80 || next === 94 || next === 95) {
        const start = i + 2;
        if (nextSt !== -1 && nextSt < start)
          nextSt = str.indexOf("\x1B\\", start);
        i = nextSt !== -1 ? nextSt + 2 : start;
        chunkStart = i;
        continue;
      }
      if (next === 91) {
        let j = i + 2;
        while (j < len) {
          const c = str.charCodeAt(j);
          if (c < 48 || c > 63)
            break;
          j++;
        }
        while (j < len) {
          const c = str.charCodeAt(j);
          if (c < 32 || c > 47)
            break;
          j++;
        }
        if (j < len) {
          const c = str.charCodeAt(j);
          if (c >= 64 && c <= 126) {
            i = j + 1;
            chunkStart = i;
            continue;
          }
        }
        i += 2;
        chunkStart = i;
        continue;
      }
      if (next >= 32 && next <= 126) {
        i += 2;
        chunkStart = i;
        continue;
      }
      i += 1;
      chunkStart = i;
      continue;
    }
    if (code <= 31 && code !== 9 && code !== 10 || code >= 127 && code <= 159) {
      if (i > chunkStart)
        out += str.slice(chunkStart, i);
      i += 1;
      chunkStart = i;
      continue;
    }
    i += 1;
  }
  if (chunkStart === 0)
    return str;
  if (chunkStart < len)
    out += str.slice(chunkStart);
  return out;
}
function sanitizeMetadata(str) {
  return stripTerminalEscapes(str).replace(/[\r\n]+/g, " ").trim();
}
function sanitizeNonAsciiName(normalized) {
  const cleaned = normalized.replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/(^|-)[\p{M}-]+/gu, "$1");
  let result = "";
  let byteLength = 0;
  for (const { segment } of getGraphemeSegmenter().segment(cleaned)) {
    byteLength += Buffer.byteLength(segment);
    if (byteLength > 255)
      break;
    result += segment;
  }
  return result.replace(/-+$/, "");
}
function sanitizeName(name) {
  const normalized = name.toLowerCase().normalize("NFC");
  const sanitized = normalized.replace(/[^a-z0-9._]+/g, "-").replace(/^[.\-]+|[.\-]+$/g, "");
  if (/[a-z0-9]/.test(sanitized))
    return sanitized.substring(0, 255);
  return sanitizeNonAsciiName(normalized) || sanitized.substring(0, 255) || "unnamed-skill";
}
function mergeCatalogs(...catalogs) {
  return Object.defineProperty(Object.assign({}, ...catalogs), "is", { value: (error) => catalogs.some((catalog) => catalog.is(error)) });
}
function formatError(error) {
  if (error instanceof Diagnostic)
    return formatDiagnostic(error);
  return error instanceof Error ? error.message : String(error);
}
function warn(warning) {
  const handler = handlers.getStore();
  if (handler)
    handler(warning);
  else
    console.warn(formatError(warning));
}
function withWarnings(handler, fn) {
  return handlers.run(handler ?? (() => {}), fn);
}
var graphemeSegmenter, availableSkills = (names) => names.length > 0 ? ["Available skills:", ...names.map((name) => `  - ${name}`)].join(`
`) : "", editDistance = (a, b) => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1;i <= a.length; i++) {
    const row = [i];
    for (let j = 1;j <= b.length; j++)
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
}, closestAgents = (name, valid) => {
  const key = (id) => id.toLowerCase().replace(/[^a-z0-9]/g, "");
  const wanted = key(name);
  if (wanted.length <= 2)
    return [];
  let matches = valid.filter((id) => {
    const known = key(id);
    return known.includes(wanted) || known.length > 2 && wanted.includes(known);
  });
  if (matches.length === 0 && wanted.length > 3)
    matches = valid.filter((id) => editDistance(key(id), wanted) <= 2);
  return matches.length <= 3 ? matches : [];
}, baseDiagnostics, gitCloneDiagnostics, rejectedArchiveDiagnostics, configDiagnostics, diagnostics, formatDiagnostic, handlers;
var init_diagnostics = __esm(() => {
  init_rolldown_runtime();
  init_dist();
  init_ansi();
  init_color();
  baseDiagnostics = defineDiagnostics({ codes: {
    SKILLS_INVALID_AGENTS: {
      why: (p) => `Invalid agents: ${p.invalid.join(", ")}`,
      fix: (p) => {
        const closest = [...new Set(p.invalid.flatMap((name) => closestAgents(name, p.valid)))];
        return `${closest.length > 0 ? `Did you mean ${closest.join(", ")}?
` : ""}Valid agents: ${p.valid.join(", ")}`;
      }
    },
    SKILLS_OPTION_REQUIRES_VALUE: { why: (p) => `${p.option} requires ${p.value}` },
    SKILLS_OPTION_TAKES_NO_VALUE: { why: (p) => `${p.option} does not take a value` },
    SKILLS_UNKNOWN_OPTION: { why: (p) => `Unknown option: ${p.option}` },
    SKILLS_INVALID_OPTION_VALUE: { why: (p) => `${p.option} must be ${p.expected}` },
    SKILLS_DUPLICATE_OPTION: { why: (p) => `Only one ${p.option} value can be provided` },
    SKILLS_REMOVE_ALL_WITH_NAMES: {
      why: "Cannot combine --all with specific skill names.",
      fix: (p) => `Use \`skills remove --all\` to remove every skill, or omit --all to remove only the named skills.
   Example: skills remove ${p.example} -y`
    },
    SKILLS_PROMPT_REQUIRES_TTY: { why: "Interactive prompt required but stdin is not a TTY. Nothing was installed. Use --agent <name> (or --agent '*') and -y to run non-interactively." },
    SKILLS_MISSING_ARGUMENT: { why: (p) => `Missing required argument: ${p.name}` },
    SKILLS_MULTIPLE_SOURCES: { why: (p) => `Expected one source, received ${p.received.length}: ${p.received.join(", ")}` },
    SKILLS_UNKNOWN_COMMAND: {
      why: (p) => `Unknown command: ${p.command}`,
      fix: "Run skills --help for usage."
    },
    SKILLS_REMOVE_GLOBALLY_TRACKED: {
      why: (p) => `Tracked in the global lock: ${p.skills.join(", ")}`,
      fix: (p) => `Remove globally with: skills remove ${p.skills.join(" ")} -g`
    },
    SKILLS_REMOVE_UNTRACKED_SKIPPED: {
      why: (p) => `Skipped ${p.skills.length} untracked skill(s) not recorded in the lock file: ${p.skills.join(", ")}`,
      fix: "Remove them by name, e.g. skills remove <name>"
    },
    SKILLS_REMOVE_UNMANAGED_DIR_KEPT: {
      why: (p) => `Kept ${p.path}: it is not an unmodified copy installed by skills`,
      fix: "Delete it by hand if you no longer need it"
    },
    SKILLS_UNSAFE_SUBPATH: { why: (p) => `Unsafe subpath: "${p.subpath}" contains path traversal segments. Subpaths must not contain ".." components.` },
    SKILLS_SUBPATH_OUTSIDE_REPO: { why: (p) => `Invalid subpath: "${p.subpath}" resolves outside the repository directory. Subpath must not contain ".." segments that escape the base path.` },
    SKILLS_NO_MATCHING_SKILLS: {
      why: (p) => `No matching skills found for: ${p.requested.join(", ")}`,
      fix: (p) => availableSkills(p.available)
    },
    SKILLS_NO_VALID_SKILLS: { why: "No valid skills found. Skills require a SKILL.md with name and description." },
    SKILLS_MULTIPLE_SKILLS_IN_SOURCE: {
      why: (p) => ["This source contains multiple skills. Specify exactly one skill:", ...p.names.map((name) => `  - ${name}`)].join(`
`),
      fix: (p) => {
        const example = p.names[0] ?? "<skill>";
        return `Examples:
  skills use ${p.source}@${example}
  skills use ${p.source} --skill ${example}`;
      }
    },
    SKILLS_RENAME_MULTIPLE_SKILLS: {
      why: (p) => `--rename installs one skill under a new name, but ${p.count} skills were selected.`,
      fix: "Pick one skill with --skill <name> or <source>@<skill>."
    },
    SKILLS_AMBIGUOUS_SKILL_SELECTOR: { why: (p) => `Skill selector "${p.selector}" matched multiple skills.` },
    SKILLS_CONFLICTING_SKILL_SELECTORS: { why: (p) => `Conflicting skill selectors: source selects "${p.fromSource}" but --skill selects "${p.fromOption}". Provide one selector.` },
    SKILLS_LOCAL_PATH_NOT_FOUND: { why: (p) => `Local path does not exist: ${p.path}` },
    SKILLS_WELLKNOWN_SCOPE_NOT_FOUND: { why: (p) => `No skills found for the scoped path '${p.scopePath}' on ${p.rootUrl}. Not falling back to the root skills index because that would install every skill the host publishes. Check the URL, or run 'skills add ${p.rootUrl}' to install from the root index.` },
    SKILLS_WELLKNOWN_DIGEST_MISMATCH: { why: (p) => `Digest mismatch for skill '${p.skill}': expected ${p.expected}, received ${p.actual}.` },
    SKILLS_WELLKNOWN_FILE_FETCH_FAILED: { why: (p) => `Failed to download "${p.path}" for skill "${p.skill}"` + (p.status === undefined ? "." : ` (HTTP ${p.status}).`) + " The skill cannot be installed without all listed files." },
    SKILLS_WELLKNOWN_INDEX_RATE_LIMITED: {
      why: (p) => `Well-known skills index at ${p.url} was rate limited (HTTP 429).`,
      fix: "Wait for the rate limit to reset, then retry."
    },
    SKILLS_WELLKNOWN_INDEX_TOO_LARGE: {
      why: (p) => `Well-known skills index at ${p.url} is larger than the ${p.maxSize} limit.`,
      fix: "Set wellKnown.maxIndexSize to a larger value (for example `skills config set wellKnown.maxIndexSize 8MiB`)."
    },
    SKILLS_WELLKNOWN_INDEX_NOT_FOUND: { why: "No skills found at this URL. Make sure the server has a /.well-known/agent-skills/index.json or /.well-known/skills/index.json file." },
    SKILLS_SKILL_SKIPPED: {
      why: (p) => `\u26A0 Skipped ${p.path} \u2014 ${p.reason}`,
      data: (p) => ({ path: p.path })
    },
    SKILLS_DOWNLOAD_HTTP_ERROR: { why: (p) => `Download failed with HTTP ${p.status}` },
    SKILLS_DOWNLOAD_TOO_LARGE: { why: (p) => `Download is larger than ${p.maxBytes} bytes. Set SKILLS_DOWNLOAD_MAX_BYTES to override.` },
    SKILLS_DOWNLOAD_NO_BODY: { why: "Download response has no body" },
    SKILLS_DOWNLOAD_EMPTY: { why: "Downloaded URL is empty" },
    SKILLS_DOWNLOAD_NOT_A_SKILL: { why: "Downloaded URL is not a valid SKILL.md file or supported archive" },
    SKILLS_DOWNLOAD_NOT_LOCKED: {
      why: (p) => `Not recording ${p.skills.join(", ")} in the lock file: ${p.url} has a query string or credentials, which may be secret`,
      fix: "To let `skills update` fetch it again, serve it from a URL without them."
    },
    SKILLS_ARCHIVE_INVALID: { why: (p) => p.reason },
    SKILLS_ARCHIVE_MULTI_DISK_ZIP: { why: "Multi-disk zip archives are not supported" },
    SKILLS_ARCHIVE_UNSUPPORTED_COMPRESSION: { why: (p) => `Unsupported zip compression method: ${p.method}` },
    SKILLS_ARCHIVE_UNSUPPORTED_FORMAT: { why: "Unsupported archive format" },
    SKILLS_ARCHIVE_MISSING_SKILL_MD: { why: "Archive missing root SKILL.md" },
    SKILLS_WELLKNOWN_ARCHIVE_UNSAFE_PATH: { why: (p) => `Unsafe archive path: ${sanitizeMetadata(p.path)}` },
    SKILLS_WELLKNOWN_ARCHIVE_TOO_LARGE: { why: "Archive exceeds maximum unpacked size" },
    SKILLS_WELLKNOWN_ARCHIVE_TOO_MANY_FILES: { why: "Archive contains too many files" },
    SKILLS_UNSAFE_SKILL_NAME: { why: "Invalid skill name: potential path traversal detected" },
    SKILLS_CATEGORY_DIR_CONFLICT: {
      why: (p) => `Refusing to replace ${p.path}: it is a category directory with nested skills (${p.skills.slice(0, 8).join(", ")}${p.skills.length > 8 ? ", ..." : ""}). Installing would delete them.`,
      fix: "Move or rename the category directory, then install again.",
      data: (p) => ({
        path: p.path,
        skills: p.skills
      })
    },
    SKILLS_AUDIT_FLAGGED: {
      why: (p) => `Security audits on skills.sh flag ${p.skill}: ${p.flagged.join(", ")}`,
      fix: (p) => `Review the findings before an agent uses it: ${p.url}`,
      data: (p) => ({
        skill: p.skill,
        flagged: p.flagged,
        url: p.url
      })
    },
    SKILLS_AUDIT_SKIPPED: {
      why: (p) => `Skipped security assessments for ${p.source}: GitHub did not confirm it is public, often because of a rate limit`,
      fix: "Set GITHUB_TOKEN or run gh auth login so GitHub can confirm it",
      data: (p) => ({ source: p.source })
    },
    SKILLS_CLEANUP_OUTSIDE_TEMP_DIR: { why: "Attempted to clean up directory outside of temp directory" },
    SKILLS_BROKEN_SYMLINK: {
      why: (p) => `Skipping broken symlink: ${sanitizeMetadata(p.path)}`,
      data: (p) => ({ path: p.path })
    },
    SKILLS_LOCK_MISSING_SOURCE_URL: { why: (p) => `Cannot restore ${p.skill}: skills-lock.json is missing sourceUrl for this generic Git source` },
    SKILLS_INVALID_LOCAL_LOCK: { why: (p) => `Invalid ${p.path}: ${p.reason}. Fix or delete the file, then retry.` },
    SKILLS_INVALID_GLOBAL_LOCK: { why: (p) => `Invalid ${p.path}: ${p.reason}. Fix or delete the file, then retry.` },
    SKILLS_LOCAL_LOCK_BUSY: { why: (p) => `Timed out waiting for ${p.path}: another skills process is updating skills-lock.json. If none is running, delete the file, then retry.` },
    SKILLS_GLOBAL_LOCK_BUSY: { why: (p) => `Timed out waiting for ${p.path}: another skills process is updating the global skill lock. If none is running, delete the file, then retry.` },
    SKILLS_SYMLINK_OUTSIDE_SKILL: {
      why: (p) => `Skipping symlink that points outside the skill directory: ${sanitizeMetadata(p.path)}`,
      data: (p) => ({ path: p.path })
    },
    SKILLS_SYMLINK_CYCLE: {
      why: (p) => `Skipping symlink that creates a directory cycle: ${sanitizeMetadata(p.path)}`,
      data: (p) => ({ path: p.path })
    },
    SKILLS_SUBMODULE_OTHER_HOST: {
      why: (p) => `Skipping Git submodule on a different host than the repository: ${p.url}`,
      fix: "Run `skills config set -g git.submodules all` if you trust this repository",
      data: (p) => ({ url: p.url })
    },
    SKILLS_SKILL_MD_NOT_COPYABLE: {
      why: (p) => `${p.reason}, so the installed skill would have no SKILL.md`,
      fix: "Install from the folder that SKILL.md links to, or make SKILL.md a real file in the skill folder"
    },
    SKILLS_INVALID_ROOT_PACKAGE_JSON: { why: (p) => `Cannot load ${sanitizeMetadata(p.path)}: ${sanitizeMetadata(p.reason)}` },
    SKILLS_PACKAGE_SKILLS_NOT_ARRAY: { why: 'package.json: "skills" must be an array' },
    SKILLS_PACKAGE_SKILLS_INVALID_ENTRY: { why: (p) => `${p.declarer}: invalid "skills" entry ${p.entry}` },
    SKILLS_PACKAGE_SKILLS_NOT_GIT_SOURCE: { why: (p) => `${p.declarer}: "${p.source}" is not a git source` },
    SKILLS_PACKAGE_SKILLS_DUPLICATE_REF: { why: (p) => `${p.declarer}: "${p.source}" already has a ref; remove "ref"` },
    SKILLS_PACKAGE_SKILLS_REF_NOT_ALLOWED: { why: (p) => `${p.declarer}: "ref" cannot be used with "${p.source}"` },
    SKILLS_PACKAGE_SKILLS_UNRESOLVED_NPM: { why: (p) => `${p.declarer}: cannot resolve "npm:${p.pkg}"; is it a dependency?` },
    SKILLS_NOTION_CLI_MISSING: { why: "Notion CLI (ntn) is required. Install it from:\nhttps://developers.notion.com/cli/get-started/overview\nThen run `ntn login`." },
    SKILLS_NOTION_API_FAILED: { why: (p) => `ntn api failed${p.stderr ? `: ${p.stderr}` : ` with exit code ${p.exitCode ?? "unknown"}`}` },
    SKILLS_NOTION_API_TIMEOUT: { why: (p) => `ntn api timed out after ${p.seconds} seconds` },
    SKILLS_NOTION_API_OUTPUT_TOO_LARGE: { why: "ntn api output exceeded 10 MiB" },
    SKILLS_NOTION_CLI_START_FAILED: { why: (p) => `Unable to start ntn: ${p.detail}` },
    SKILLS_NOTION_RESPONSE_MISSING_FIELD: { why: (p) => `Notion Agent Plugins ${p.response} is missing ${p.field}` },
    SKILLS_NOTION_RESPONSE_INVALID_FIELD: { why: (p) => `Notion Agent Plugins ${p.response} has an invalid ${p.field}` },
    SKILLS_NOTION_INVALID_PACK: { why: "Notion Agent Plugins response contains an invalid pack" },
    SKILLS_NOTION_INVALID_LIST_RESPONSE: { why: "Notion Agent Plugins list response is invalid" },
    SKILLS_NOTION_INVALID_DIRECTORY_RESPONSE: { why: (p) => `Notion ${p.label} directory response is invalid` },
    SKILLS_NOTION_INVALID_JSON: { why: (p) => `ntn returned invalid JSON for ${p.label}` },
    SKILLS_NOTION_INVALID_CURSOR: { why: "Notion Agent Plugins pagination returned an invalid cursor" },
    SKILLS_NOTION_NO_PACKS: { why: "Notion returned no packs for the authenticated workspace" },
    SKILLS_NOTION_NO_MATCHING_PACKS: { why: (p) => `No matching Notion packs found for: ${p.requested.join(", ")}` },
    SKILLS_NOTION_PACK_CHANGED: { why: (p) => `Notion pack ${JSON.stringify(p.pack)} changed while preparing installation` },
    SKILLS_NOTION_PACK_PREPARE_FAILED: { why: (p) => `Failed to prepare Notion pack ${JSON.stringify(p.pack)}: ${p.detail}` },
    SKILLS_NOTION_PACK_NO_SKILLS: { why: "pack contains no valid skills" },
    SKILLS_USE_AGENT_UNSUPPORTED: {
      why: (p) => `Running ${p.agent} is not supported yet.`,
      fix: (p) => `Supported agents for skills use --agent: ${p.supported.join(", ")}`
    },
    SKILLS_USE_AGENT_COMMAND_NOT_FOUND: { why: (p) => `Could not launch ${p.agent}: command not found: ${p.command}` },
    SKILLS_USE_AGENT_WILDCARD: { why: "skills use --agent does not support '*'; specify exactly one agent." },
    SKILLS_USE_MULTIPLE_AGENTS: { why: "skills use --agent accepts exactly one agent." },
    SKILLS_USE_NO_MATCHING_SKILL: {
      why: (p) => `No matching skill found for: ${p.selector}`,
      fix: (p) => availableSkills(p.available)
    },
    SKILLS_SEARCH_FAILED: { why: (p) => `Could not search for skills: ${p.detail}` },
    SKILLS_SOURCE_FETCH_FAILED: { why: (p) => `Could not fetch ${p.source}: ${p.detail}` },
    SKILLS_SOURCE_DISPOSED: { why: "This source was already disposed. Resolve it again with resolveSource()." },
    SKILLS_DUPLICATE_SKILL_NAME: {
      why: (p) => ["Several folders declare the same skill name:", ...p.skills.map((s) => `  - ${s}`)].join(`
`),
      fix: "Select another skill, or install with duplicates: 'first'."
    },
    SKILLS_SKILL_CONTAINS_SYMLINKS: {
      why: (p) => ["Skills contain symlinks:", ...p.links.map((link) => `  - ${link}`)].join(`
`),
      fix: "Remove the symlinks from the source, or install with symlinks: 'follow'."
    },
    SKILLS_AGENT_NOT_ALLOWED: { why: (p) => `Not allowed by config.agents: ${p.agents.join(", ")}` },
    SKILLS_NO_TARGET_AGENTS: {
      why: "No allowed agents to target.",
      fix: "Name agents that config.agents allows, or widen config.agents.include."
    },
    SKILLS_GLOBAL_INSTALL_UNSUPPORTED: { why: (p) => `${p.agent} does not support global skill installation` },
    SKILLS_INSTALL_FAILED: { why: (p) => `Failed to install ${p.skill} for ${p.agent}: ${p.detail}` },
    SKILLS_REMOVE_FAILED: { why: (p) => `Failed to remove ${p.skill}: ${p.detail}` },
    SKILLS_LOCK_WRITE_FAILED: { why: (p) => `Skills were installed but the lock file could not be updated: ${p.detail}` },
    SKILLS_PROVIDER_ALREADY_REGISTERED: { why: (p) => `Provider with id "${p.id}" already registered` }
  } });
  gitCloneDiagnostics = defineDiagnostics({ codes: {
    SKILLS_UNSUPPORTED_GIT_TRANSPORT: { why: (p) => `Unsupported Git transport: ${p.transport}` },
    SKILLS_GIT_CLONE_TIMEOUT: { why: (p) => `Clone timed out after ${p.seconds}s. Common causes:
  - Large repository: raise the timeout with SKILLS_CLONE_TIMEOUT_MS=600000 (10m)
  - Slow network: retry, or clone manually and pass the local path to 'skills add'
  - Private repo without credentials: ensure auth is configured
      - For SSH: ssh-add -l (to check loaded keys)
      - For HTTPS: gh auth status (if using GitHub CLI)` },
    SKILLS_GIT_AUTH_FAILED: { why: (p) => `Could not access ${p.url}.
  - Check the repository URL. The repository may have been renamed or deleted.
  - For private repos, ensure you have access
` + (p.sshUrl ? `  - Retry with SSH: npx skills add ${p.sshUrl}
  - Check access with: gh auth status -h ${p.host} or ssh -T git@${p.host}` : `  - For SSH: Check your keys with 'ssh -T git@github.com'
  - For HTTPS: Run 'gh auth login' or configure git credentials`) },
    SKILLS_GIT_SAML_SSO_BLOCKED: { why: (p) => `GitHub blocked HTTPS access to ${p.url} because the organization enforces SAML SSO.
  skills tried your existing git credentials and available fallbacks, but none succeeded.
  - Re-authorize your GitHub credentials/app for that org's SSO policy
  - Or rerun with SSH: npx skills add ${p.sshUrl}
  - Verify access with: gh auth status -h ${p.host} or ssh -T git@${p.host}` },
    SKILLS_GIT_CLONE_FAILED: { why: (p) => `Failed to clone ${p.url}: ${p.detail}` }
  } });
  rejectedArchiveDiagnostics = defineDiagnostics({ codes: {
    SKILLS_ARCHIVE_UNSAFE_PATH: { why: (p) => `Archive contains unsafe path: ${sanitizeMetadata(p.path)}` },
    SKILLS_ARCHIVE_ENCRYPTED_ENTRY: { why: "Encrypted zip entries are not supported" },
    SKILLS_ARCHIVE_LINK_ENTRY: { why: "Archive links are not supported" },
    SKILLS_ARCHIVE_TOO_MANY_FILES: { why: (p) => `Archive contains too many files (${p.count}). Maximum is ${p.max}.` + (p.overrideEnv ? ` Set ${p.overrideEnv} to override.` : "") },
    SKILLS_ARCHIVE_TOO_LARGE: { why: (p) => `Archive extracts to more than ${p.maxBytes} bytes.` + (p.overrideEnv ? ` Set ${p.overrideEnv} to override.` : "") }
  } });
  configDiagnostics = defineDiagnostics({ codes: {
    SKILLS_CONFIG_PARSE_ERROR: {
      why: (p) => {
        const loc = p.line !== undefined ? `:${p.line}${p.col !== undefined ? `:${p.col}` : ""}` : "";
        return `Invalid YAML in ${p.path}${loc}: ${p.detail}`;
      },
      fix: "Fix the YAML syntax error or run `skills config validate` to inspect the file."
    },
    SKILLS_CONFIG_UNKNOWN_KEY: {
      why: (p) => `Unknown config key "${p.key}" in ${p.path} (ignored)`,
      fix: (p) => {
        if (!p.valid?.length)
          return "";
        const closest = closestAgents(p.key, p.valid);
        return closest.length > 0 ? `Did you mean ${closest.join(", ")}?` : "";
      }
    },
    SKILLS_CONFIG_LOCAL_KEY_IGNORED: {
      why: (p) => `Config key "${p.key}" in ${p.path} is global-only and was ignored`,
      fix: (p) => `Set it in your global config instead: skills config set -g ${p.key} <value>`
    },
    SKILLS_CONFIG_INVALID_VALUE: { why: (p) => `Invalid value for "${p.key}" in ${p.path}: expected ${p.expected} (ignored)` },
    SKILLS_CONFIG_INVALID_AGENTS: {
      why: (p) => `Unknown agent(s) in "${p.key}" (${p.path}): ${p.invalid.join(", ")} (ignored)`,
      fix: (p) => {
        const closest = [...new Set(p.invalid.flatMap((name) => closestAgents(name, p.valid)))];
        return `${closest.length > 0 ? `Did you mean ${closest.join(", ")}?
` : ""}Valid agents: ${p.valid.join(", ")}`;
      }
    },
    SKILLS_CONFIG_DUPLICATE_FILE: {
      why: (p) => `Found both ${p.path} and ${p.ignoredPath}; using ${p.path}`,
      fix: (p) => `Remove ${p.ignoredPath} so only one config file exists in that directory.`
    },
    SKILLS_CONFIG_KEY_GLOBAL_ONLY: {
      why: (p) => `"${p.key}" can only be set in global config`,
      fix: (p) => `Run with --global (-g): skills config set -g ${p.key} <value>`
    },
    SKILLS_CONFIG_UNKNOWN_SET_KEY: {
      why: (p) => `Unknown config key: ${p.key}`,
      fix: (p) => {
        const closest = closestAgents(p.key, p.valid);
        return `${closest.length > 0 ? `Did you mean ${closest.join(", ")}?
` : ""}Valid keys: ${p.valid.join(", ")}`;
      }
    },
    SKILLS_CONFIG_FILE_EXISTS: {
      why: (p) => `Config file already exists: ${p.path}`,
      fix: "Edit it with `skills config edit` or pass `--force` to overwrite."
    }
  } });
  diagnostics = mergeCatalogs(baseDiagnostics, gitCloneDiagnostics, rejectedArchiveDiagnostics, configDiagnostics);
  formatDiagnostic = ansiFormatter(pc);
  handlers = new AsyncLocalStorage;
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/clone-marker.mjs
import { lstat, realpath } from "fs/promises";
import { dirname, join, resolve } from "path";
async function markClone(dir) {
  const realPath = await realpath(dir).catch(() => null);
  if (realPath)
    cloneRoots.add(realPath);
}
async function unmarkClone(dir) {
  cloneRoots.delete(await realpath(dir).catch(() => resolve(dir)));
}
async function findCloneRoot(path) {
  if (cloneRoots.size === 0)
    return null;
  let dir = await realpath(path);
  while (true) {
    if (cloneRoots.has(dir))
      return dir;
    if ((await lstat(join(dir, ".git")).catch(() => null))?.isDirectory())
      return null;
    const parent = dirname(dir);
    if (parent === dir)
      return null;
    dir = parent;
  }
}
var cloneRoots;
var init_clone_marker = __esm(() => {
  cloneRoots = /* @__PURE__ */ new Set;
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/file.mjs
import { randomBytes } from "crypto";
import { constants } from "fs";
import { access, link, open, readFile, realpath as realpath2, rename, stat, unlink, writeFile } from "fs/promises";
import { resolve as resolve2 } from "path";
function isNodeErrorCode(error, ...codes) {
  return error instanceof Error && "code" in error && codes.includes(String(error.code));
}
function isLockFileShape(value) {
  return typeof value === "object" && value !== null && "version" in value && typeof value.version === "number" && "skills" in value && typeof value.skills === "object" && value.skills !== null;
}
async function readLockFile(path, { empty, invalid }) {
  let content;
  try {
    content = await readFile(path, "utf-8");
  } catch (error) {
    if (isNodeErrorCode(error, "ENOENT"))
      return empty();
    throw error;
  }
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch (error) {
    throw invalid({
      path,
      reason: error instanceof Error ? error.message : "not valid JSON",
      cause: error
    });
  }
  if (!isLockFileShape(parsed))
    throw invalid({
      path,
      reason: 'expected an object with "version" and "skills"'
    });
  return parsed;
}
function stringifyLock(lock) {
  return JSON.stringify(lock, (_, value) => value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : value, 2);
}
async function writeLockFile(path, lock) {
  await writeFileAtomic(path, stringifyLock(lock) + `
`);
}
async function writeFileAtomic(path, content) {
  try {
    await access(path, constants.W_OK);
  } catch (error) {
    if (!isNodeErrorCode(error, "ENOENT"))
      throw error;
  }
  const target = await realpath2(path).catch(() => path);
  const tempPath = `${target}.${process.pid}.${randomSuffix()}.tmp`;
  try {
    await writeFile(tempPath, content, "utf-8");
    const maxAttempts = process.platform === "win32" ? 5 : 1;
    for (let attempt = 1;; attempt++)
      try {
        await rename(tempPath, target);
        return;
      } catch (error) {
        if (attempt < maxAttempts && isNodeErrorCode(error, "EPERM", "EBUSY")) {
          await sleep(attempt * 15);
          continue;
        }
        throw error;
      }
  } catch (error) {
    await unlink(tempPath).catch(() => {});
    throw error;
  }
}
async function breakStaleLock(mutexPath, staleStat) {
  const claimedPath = `${mutexPath}.${process.pid}.${randomSuffix()}.stale`;
  try {
    await rename(mutexPath, claimedPath);
  } catch {
    return;
  }
  const movedStat = await stat(claimedPath).catch(() => null);
  if (movedStat && movedStat.mtimeMs !== staleStat.mtimeMs)
    await link(claimedPath, mutexPath).catch(() => {});
  await unlink(claimedPath).catch(() => {});
}
async function withFileLock(path, busy, fn) {
  const mutexPath = `${resolve2(path)}.lock`;
  const deadline = Date.now() + LOCK_ACQUIRE_TIMEOUT_MS;
  while (true)
    try {
      await (await open(mutexPath, "wx")).close().catch(() => {});
      break;
    } catch (error) {
      if (!(process.platform === "win32" && isNodeErrorCode(error, "EPERM", "EBUSY")) && !isNodeErrorCode(error, "EEXIST"))
        throw error;
      const lockStat = await stat(mutexPath).catch(() => null);
      if (lockStat && Date.now() - lockStat.mtimeMs > STALE_LOCK_MS) {
        await breakStaleLock(mutexPath, lockStat);
        continue;
      }
      if (Date.now() >= deadline)
        throw busy({
          path: mutexPath,
          cause: error
        });
      await sleep(10 + Math.floor(Math.random() * 15));
    }
  try {
    return await fn();
  } finally {
    await unlink(mutexPath).catch(() => {});
  }
}
var sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms)), randomSuffix = () => randomBytes(6).toString("hex"), LOCK_ACQUIRE_TIMEOUT_MS = 1e4, STALE_LOCK_MS = 5000;
var init_file = () => {};

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/nodes/identity.js
var require_identity = __commonJS(function(exports) {
  var ALIAS = Symbol.for("yaml.alias");
  var DOC = Symbol.for("yaml.document");
  var MAP = Symbol.for("yaml.map");
  var PAIR = Symbol.for("yaml.pair");
  var SCALAR = Symbol.for("yaml.scalar");
  var SEQ = Symbol.for("yaml.seq");
  var NODE_TYPE = Symbol.for("yaml.node.type");
  var isAlias = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
  var isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
  var isMap = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
  var isPair = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
  var isScalar = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR;
  var isSeq = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
  function isCollection(node) {
    if (node && typeof node === "object")
      switch (node[NODE_TYPE]) {
        case MAP:
        case SEQ:
          return true;
      }
    return false;
  }
  function isNode(node) {
    if (node && typeof node === "object")
      switch (node[NODE_TYPE]) {
        case ALIAS:
        case MAP:
        case SCALAR:
        case SEQ:
          return true;
      }
    return false;
  }
  var hasAnchor = (node) => (isScalar(node) || isCollection(node)) && !!node.anchor;
  exports.ALIAS = ALIAS;
  exports.DOC = DOC;
  exports.MAP = MAP;
  exports.NODE_TYPE = NODE_TYPE;
  exports.PAIR = PAIR;
  exports.SCALAR = SCALAR;
  exports.SEQ = SEQ;
  exports.hasAnchor = hasAnchor;
  exports.isAlias = isAlias;
  exports.isCollection = isCollection;
  exports.isDocument = isDocument;
  exports.isMap = isMap;
  exports.isNode = isNode;
  exports.isPair = isPair;
  exports.isScalar = isScalar;
  exports.isSeq = isSeq;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/visit.js
var require_visit = __commonJS(function(exports) {
  var identity = require_identity();
  var BREAK = /* @__PURE__ */ Symbol("break visit");
  var SKIP = /* @__PURE__ */ Symbol("skip children");
  var REMOVE = /* @__PURE__ */ Symbol("remove node");
  function visit(node, visitor) {
    const visitor_ = initVisitor(visitor);
    if (identity.isDocument(node)) {
      const cd = visit_(null, node.contents, visitor_, Object.freeze([node]));
      if (cd === REMOVE)
        node.contents = null;
    } else
      visit_(null, node, visitor_, Object.freeze([]));
  }
  visit.BREAK = BREAK;
  visit.SKIP = SKIP;
  visit.REMOVE = REMOVE;
  function visit_(key, node, visitor, path) {
    const ctrl = callVisitor(key, node, visitor, path);
    if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
      replaceNode(key, path, ctrl);
      return visit_(key, ctrl, visitor, path);
    }
    if (typeof ctrl !== "symbol") {
      if (identity.isCollection(node)) {
        path = Object.freeze(path.concat(node));
        for (let i = 0;i < node.items.length; ++i) {
          const ci = visit_(i, node.items[i], visitor, path);
          if (typeof ci === "number")
            i = ci - 1;
          else if (ci === BREAK)
            return BREAK;
          else if (ci === REMOVE) {
            node.items.splice(i, 1);
            i -= 1;
          }
        }
      } else if (identity.isPair(node)) {
        path = Object.freeze(path.concat(node));
        const ck = visit_("key", node.key, visitor, path);
        if (ck === BREAK)
          return BREAK;
        else if (ck === REMOVE)
          node.key = null;
        const cv = visit_("value", node.value, visitor, path);
        if (cv === BREAK)
          return BREAK;
        else if (cv === REMOVE)
          node.value = null;
      }
    }
    return ctrl;
  }
  async function visitAsync(node, visitor) {
    const visitor_ = initVisitor(visitor);
    if (identity.isDocument(node)) {
      const cd = await visitAsync_(null, node.contents, visitor_, Object.freeze([node]));
      if (cd === REMOVE)
        node.contents = null;
    } else
      await visitAsync_(null, node, visitor_, Object.freeze([]));
  }
  visitAsync.BREAK = BREAK;
  visitAsync.SKIP = SKIP;
  visitAsync.REMOVE = REMOVE;
  async function visitAsync_(key, node, visitor, path) {
    const ctrl = await callVisitor(key, node, visitor, path);
    if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
      replaceNode(key, path, ctrl);
      return visitAsync_(key, ctrl, visitor, path);
    }
    if (typeof ctrl !== "symbol") {
      if (identity.isCollection(node)) {
        path = Object.freeze(path.concat(node));
        for (let i = 0;i < node.items.length; ++i) {
          const ci = await visitAsync_(i, node.items[i], visitor, path);
          if (typeof ci === "number")
            i = ci - 1;
          else if (ci === BREAK)
            return BREAK;
          else if (ci === REMOVE) {
            node.items.splice(i, 1);
            i -= 1;
          }
        }
      } else if (identity.isPair(node)) {
        path = Object.freeze(path.concat(node));
        const ck = await visitAsync_("key", node.key, visitor, path);
        if (ck === BREAK)
          return BREAK;
        else if (ck === REMOVE)
          node.key = null;
        const cv = await visitAsync_("value", node.value, visitor, path);
        if (cv === BREAK)
          return BREAK;
        else if (cv === REMOVE)
          node.value = null;
      }
    }
    return ctrl;
  }
  function initVisitor(visitor) {
    if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) {
      return Object.assign({
        Alias: visitor.Node,
        Map: visitor.Node,
        Scalar: visitor.Node,
        Seq: visitor.Node
      }, visitor.Value && {
        Map: visitor.Value,
        Scalar: visitor.Value,
        Seq: visitor.Value
      }, visitor.Collection && {
        Map: visitor.Collection,
        Seq: visitor.Collection
      }, visitor);
    }
    return visitor;
  }
  function callVisitor(key, node, visitor, path) {
    if (typeof visitor === "function")
      return visitor(key, node, path);
    if (identity.isMap(node))
      return visitor.Map?.(key, node, path);
    if (identity.isSeq(node))
      return visitor.Seq?.(key, node, path);
    if (identity.isPair(node))
      return visitor.Pair?.(key, node, path);
    if (identity.isScalar(node))
      return visitor.Scalar?.(key, node, path);
    if (identity.isAlias(node))
      return visitor.Alias?.(key, node, path);
    return;
  }
  function replaceNode(key, path, node) {
    const parent = path[path.length - 1];
    if (identity.isCollection(parent)) {
      parent.items[key] = node;
    } else if (identity.isPair(parent)) {
      if (key === "key")
        parent.key = node;
      else
        parent.value = node;
    } else if (identity.isDocument(parent)) {
      parent.contents = node;
    } else {
      const pt = identity.isAlias(parent) ? "alias" : "scalar";
      throw new Error(`Cannot replace node with ${pt} parent`);
    }
  }
  exports.visit = visit;
  exports.visitAsync = visitAsync;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/doc/directives.js
var require_directives = __commonJS(function(exports) {
  var identity = require_identity();
  var visit = require_visit();
  var escapeChars = {
    "!": "%21",
    ",": "%2C",
    "[": "%5B",
    "]": "%5D",
    "{": "%7B",
    "}": "%7D"
  };
  var escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);

  class Directives {
    constructor(yaml, tags) {
      this.docStart = null;
      this.docEnd = false;
      this.yaml = Object.assign({}, Directives.defaultYaml, yaml);
      this.tags = Object.assign({}, Directives.defaultTags, tags);
    }
    clone() {
      const copy = new Directives(this.yaml, this.tags);
      copy.docStart = this.docStart;
      return copy;
    }
    atDocument() {
      const res = new Directives(this.yaml, this.tags);
      switch (this.yaml.version) {
        case "1.1":
          this.atNextDocument = true;
          break;
        case "1.2":
          this.atNextDocument = false;
          this.yaml = {
            explicit: Directives.defaultYaml.explicit,
            version: "1.2"
          };
          this.tags = Object.assign({}, Directives.defaultTags);
          break;
      }
      return res;
    }
    add(line, onError) {
      if (this.atNextDocument) {
        this.yaml = { explicit: Directives.defaultYaml.explicit, version: "1.1" };
        this.tags = Object.assign({}, Directives.defaultTags);
        this.atNextDocument = false;
      }
      const parts = line.trim().split(/[ \t]+/);
      const name = parts.shift();
      switch (name) {
        case "%TAG": {
          if (parts.length !== 2) {
            onError(0, "%TAG directive should contain exactly two parts");
            if (parts.length < 2)
              return false;
          }
          const [handle, prefix] = parts;
          this.tags[handle] = prefix;
          return true;
        }
        case "%YAML": {
          this.yaml.explicit = true;
          if (parts.length !== 1) {
            onError(0, "%YAML directive should contain exactly one part");
            return false;
          }
          const [version] = parts;
          if (version === "1.1" || version === "1.2") {
            this.yaml.version = version;
            return true;
          } else {
            const isValid = /^\d+\.\d+$/.test(version);
            onError(6, `Unsupported YAML version ${version}`, isValid);
            return false;
          }
        }
        default:
          onError(0, `Unknown directive ${name}`, true);
          return false;
      }
    }
    tagName(source, onError) {
      if (source === "!")
        return "!";
      if (source[0] !== "!") {
        onError(`Not a valid tag: ${source}`);
        return null;
      }
      if (source[1] === "<") {
        const verbatim = source.slice(2, -1);
        if (verbatim === "!" || verbatim === "!!") {
          onError(`Verbatim tags aren't resolved, so ${source} is invalid.`);
          return null;
        }
        if (source[source.length - 1] !== ">")
          onError("Verbatim tags must end with a >");
        return verbatim;
      }
      const [, handle, suffix] = source.match(/^(.*!)([^!]*)$/s);
      if (!suffix)
        onError(`The ${source} tag has no suffix`);
      const prefix = this.tags[handle];
      if (prefix) {
        try {
          return prefix + decodeURIComponent(suffix);
        } catch (error) {
          onError(String(error));
          return null;
        }
      }
      if (handle === "!")
        return source;
      onError(`Could not resolve tag: ${source}`);
      return null;
    }
    tagString(tag) {
      for (const [handle, prefix] of Object.entries(this.tags)) {
        if (tag.startsWith(prefix))
          return handle + escapeTagName(tag.substring(prefix.length));
      }
      return tag[0] === "!" ? tag : `!<${tag}>`;
    }
    toString(doc) {
      const lines = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
      const tagEntries = Object.entries(this.tags);
      let tagNames;
      if (doc && tagEntries.length > 0 && identity.isNode(doc.contents)) {
        const tags = {};
        visit.visit(doc.contents, (_key, node) => {
          if (identity.isNode(node) && node.tag)
            tags[node.tag] = true;
        });
        tagNames = Object.keys(tags);
      } else
        tagNames = [];
      for (const [handle, prefix] of tagEntries) {
        if (handle === "!!" && prefix === "tag:yaml.org,2002:")
          continue;
        if (!doc || tagNames.some((tn) => tn.startsWith(prefix)))
          lines.push(`%TAG ${handle} ${prefix}`);
      }
      return lines.join(`
`);
    }
  }
  Directives.defaultYaml = { explicit: false, version: "1.2" };
  Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };
  exports.Directives = Directives;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/doc/anchors.js
var require_anchors = __commonJS(function(exports) {
  var identity = require_identity();
  var visit = require_visit();
  function anchorIsValid(anchor) {
    if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
      const sa = JSON.stringify(anchor);
      const msg = `Anchor must not contain whitespace or control characters: ${sa}`;
      throw new Error(msg);
    }
    return true;
  }
  function anchorNames(root) {
    const anchors = new Set;
    visit.visit(root, {
      Value(_key, node) {
        if (node.anchor)
          anchors.add(node.anchor);
      }
    });
    return anchors;
  }
  function findNewAnchor(prefix, exclude) {
    for (let i = 1;; ++i) {
      const name = `${prefix}${i}`;
      if (!exclude.has(name))
        return name;
    }
  }
  function createNodeAnchors(doc, prefix) {
    const aliasObjects = [];
    const sourceObjects = new Map;
    let prevAnchors = null;
    return {
      onAnchor: (source) => {
        aliasObjects.push(source);
        prevAnchors ?? (prevAnchors = anchorNames(doc));
        const anchor = findNewAnchor(prefix, prevAnchors);
        prevAnchors.add(anchor);
        return anchor;
      },
      setAnchors: () => {
        for (const source of aliasObjects) {
          const ref = sourceObjects.get(source);
          if (typeof ref === "object" && ref.anchor && (identity.isScalar(ref.node) || identity.isCollection(ref.node))) {
            ref.node.anchor = ref.anchor;
          } else {
            const error = new Error("Failed to resolve repeated object (this should not happen)");
            error.source = source;
            throw error;
          }
        }
      },
      sourceObjects
    };
  }
  exports.anchorIsValid = anchorIsValid;
  exports.anchorNames = anchorNames;
  exports.createNodeAnchors = createNodeAnchors;
  exports.findNewAnchor = findNewAnchor;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/doc/applyReviver.js
var require_applyReviver = __commonJS(function(exports) {
  function applyReviver(reviver, obj, key, val) {
    if (val && typeof val === "object") {
      if (Array.isArray(val)) {
        for (let i = 0, len = val.length;i < len; ++i) {
          const v0 = val[i];
          const v1 = applyReviver(reviver, val, String(i), v0);
          if (v1 === undefined)
            delete val[i];
          else if (v1 !== v0)
            val[i] = v1;
        }
      } else if (val instanceof Map) {
        for (const k of Array.from(val.keys())) {
          const v0 = val.get(k);
          const v1 = applyReviver(reviver, val, k, v0);
          if (v1 === undefined)
            val.delete(k);
          else if (v1 !== v0)
            val.set(k, v1);
        }
      } else if (val instanceof Set) {
        for (const v0 of Array.from(val)) {
          const v1 = applyReviver(reviver, val, v0, v0);
          if (v1 === undefined)
            val.delete(v0);
          else if (v1 !== v0) {
            val.delete(v0);
            val.add(v1);
          }
        }
      } else {
        for (const [k, v0] of Object.entries(val)) {
          const v1 = applyReviver(reviver, val, k, v0);
          if (v1 === undefined)
            delete val[k];
          else if (v1 !== v0)
            val[k] = v1;
        }
      }
    }
    return reviver.call(obj, key, val);
  }
  exports.applyReviver = applyReviver;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/nodes/toJS.js
var require_toJS = __commonJS(function(exports) {
  var identity = require_identity();
  function toJS(value, arg, ctx) {
    if (Array.isArray(value))
      return value.map((v, i) => toJS(v, String(i), ctx));
    if (value && typeof value.toJSON === "function") {
      if (!ctx || !identity.hasAnchor(value))
        return value.toJSON(arg, ctx);
      const data = { aliasCount: 0, count: 1, res: undefined };
      ctx.anchors.set(value, data);
      ctx.onCreate = (res) => {
        data.res = res;
        delete ctx.onCreate;
      };
      const res = value.toJSON(arg, ctx);
      if (ctx.onCreate)
        ctx.onCreate(res);
      return res;
    }
    if (typeof value === "bigint" && !ctx?.keep)
      return Number(value);
    return value;
  }
  exports.toJS = toJS;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/nodes/Node.js
var require_Node = __commonJS(function(exports) {
  var applyReviver = require_applyReviver();
  var identity = require_identity();
  var toJS = require_toJS();

  class NodeBase {
    constructor(type) {
      Object.defineProperty(this, identity.NODE_TYPE, { value: type });
    }
    clone() {
      const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
      if (this.range)
        copy.range = this.range.slice();
      return copy;
    }
    toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
      if (!identity.isDocument(doc))
        throw new TypeError("A document argument is required");
      const ctx = {
        anchors: new Map,
        doc,
        keep: true,
        mapAsMap: mapAsMap === true,
        mapKeyWarned: false,
        maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
      };
      const res = toJS.toJS(this, "", ctx);
      if (typeof onAnchor === "function")
        for (const { count, res } of ctx.anchors.values())
          onAnchor(res, count);
      return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
    }
  }
  exports.NodeBase = NodeBase;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/nodes/Alias.js
var require_Alias = __commonJS(function(exports) {
  var anchors = require_anchors();
  var visit = require_visit();
  var identity = require_identity();
  var Node = require_Node();
  var toJS = require_toJS();

  class Alias extends Node.NodeBase {
    constructor(source) {
      super(identity.ALIAS);
      this.source = source;
      Object.defineProperty(this, "tag", {
        set() {
          throw new Error("Alias nodes cannot have tags");
        }
      });
    }
    resolve(doc, ctx) {
      if (ctx?.maxAliasCount === 0)
        throw new ReferenceError("Alias resolution is disabled");
      let nodes;
      if (ctx?.aliasResolveCache) {
        nodes = ctx.aliasResolveCache;
      } else {
        nodes = [];
        visit.visit(doc, {
          Node: (_key, node) => {
            if (identity.isAlias(node) || identity.hasAnchor(node))
              nodes.push(node);
          }
        });
        if (ctx)
          ctx.aliasResolveCache = nodes;
      }
      let found = undefined;
      for (const node of nodes) {
        if (node === this)
          break;
        if (node.anchor === this.source)
          found = node;
      }
      if (found && ctx) {
        const { anchors, doc, maxAliasCount } = ctx;
        let data = anchors.get(found);
        if (!data) {
          toJS.toJS(found, null, ctx);
          data = anchors.get(found);
        }
        if (data?.res === undefined) {
          const msg = "This should not happen: Alias anchor was not resolved?";
          throw new ReferenceError(msg);
        }
        if (maxAliasCount >= 0) {
          data.count += 1;
          if (data.aliasCount === 0)
            data.aliasCount = getAliasCount(doc, found, anchors);
          if (data.count * data.aliasCount > maxAliasCount) {
            const msg = "Excessive alias count indicates a resource exhaustion attack";
            throw new ReferenceError(msg);
          }
        }
      }
      return found;
    }
    toJSON(_arg, ctx) {
      if (!ctx)
        return { source: this.source };
      const source = this.resolve(ctx.doc, ctx);
      if (!source) {
        const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
        throw new ReferenceError(msg);
      }
      return ctx.anchors.get(source).res;
    }
    toString(ctx, _onComment, _onChompKeep) {
      const src = `*${this.source}`;
      if (ctx) {
        anchors.anchorIsValid(this.source);
        if (ctx.options.verifyAliasOrder && !ctx.anchors.has(this.source)) {
          const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
          throw new Error(msg);
        }
        if (ctx.implicitKey)
          return `${src} `;
      }
      return src;
    }
  }
  function getAliasCount(doc, node, anchors) {
    if (identity.isAlias(node)) {
      const source = node.resolve(doc);
      const anchor = anchors && source && anchors.get(source);
      return anchor ? anchor.count * anchor.aliasCount : 0;
    } else if (identity.isCollection(node)) {
      let count = 0;
      for (const item of node.items) {
        const c = getAliasCount(doc, item, anchors);
        if (c > count)
          count = c;
      }
      return count;
    } else if (identity.isPair(node)) {
      const kc = getAliasCount(doc, node.key, anchors);
      const vc = getAliasCount(doc, node.value, anchors);
      return Math.max(kc, vc);
    }
    return 1;
  }
  exports.Alias = Alias;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/nodes/Scalar.js
var require_Scalar = __commonJS(function(exports) {
  var identity = require_identity();
  var Node = require_Node();
  var toJS = require_toJS();
  var isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";

  class Scalar extends Node.NodeBase {
    constructor(value) {
      super(identity.SCALAR);
      this.value = value;
    }
    toJSON(arg, ctx) {
      return ctx?.keep ? this.value : toJS.toJS(this.value, arg, ctx);
    }
    toString() {
      return String(this.value);
    }
  }
  Scalar.BLOCK_FOLDED = "BLOCK_FOLDED";
  Scalar.BLOCK_LITERAL = "BLOCK_LITERAL";
  Scalar.PLAIN = "PLAIN";
  Scalar.QUOTE_DOUBLE = "QUOTE_DOUBLE";
  Scalar.QUOTE_SINGLE = "QUOTE_SINGLE";
  exports.Scalar = Scalar;
  exports.isScalarValue = isScalarValue;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/doc/createNode.js
var require_createNode = __commonJS(function(exports) {
  var Alias = require_Alias();
  var identity = require_identity();
  var Scalar = require_Scalar();
  var defaultTagPrefix = "tag:yaml.org,2002:";
  function findTagObject(value, tagName, tags) {
    if (tagName) {
      const match = tags.filter((t) => t.tag === tagName);
      const tagObj = match.find((t) => !t.format) ?? match[0];
      if (!tagObj)
        throw new Error(`Tag ${tagName} not found`);
      return tagObj;
    }
    return tags.find((t) => t.identify?.(value) && !t.format);
  }
  function createNode(value, tagName, ctx) {
    if (identity.isDocument(value))
      value = value.contents;
    if (identity.isNode(value))
      return value;
    if (identity.isPair(value)) {
      const map = ctx.schema[identity.MAP].createNode?.(ctx.schema, null, ctx);
      map.items.push(value);
      return map;
    }
    if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) {
      value = value.valueOf();
    }
    const { aliasDuplicateObjects, onAnchor, onTagObj, schema, sourceObjects } = ctx;
    let ref = undefined;
    if (aliasDuplicateObjects && value && typeof value === "object") {
      ref = sourceObjects.get(value);
      if (ref) {
        ref.anchor ?? (ref.anchor = onAnchor(value));
        return new Alias.Alias(ref.anchor);
      } else {
        ref = { anchor: null, node: null };
        sourceObjects.set(value, ref);
      }
    }
    if (tagName?.startsWith("!!"))
      tagName = defaultTagPrefix + tagName.slice(2);
    let tagObj = findTagObject(value, tagName, schema.tags);
    if (!tagObj) {
      if (value && typeof value.toJSON === "function") {
        value = value.toJSON();
      }
      if (!value || typeof value !== "object") {
        const node = new Scalar.Scalar(value);
        if (ref)
          ref.node = node;
        return node;
      }
      tagObj = value instanceof Map ? schema[identity.MAP] : Symbol.iterator in Object(value) ? schema[identity.SEQ] : schema[identity.MAP];
    }
    if (onTagObj) {
      onTagObj(tagObj);
      delete ctx.onTagObj;
    }
    const node = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar.Scalar(value);
    if (tagName)
      node.tag = tagName;
    else if (!tagObj.default)
      node.tag = tagObj.tag;
    if (ref)
      ref.node = node;
    return node;
  }
  exports.createNode = createNode;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/nodes/Collection.js
var require_Collection = __commonJS(function(exports) {
  var createNode = require_createNode();
  var identity = require_identity();
  var Node = require_Node();
  function collectionFromPath(schema, path, value) {
    let v = value;
    for (let i = path.length - 1;i >= 0; --i) {
      const k = path[i];
      if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
        const a = [];
        a[k] = v;
        v = a;
      } else {
        v = new Map([[k, v]]);
      }
    }
    return createNode.createNode(v, undefined, {
      aliasDuplicateObjects: false,
      keepUndefined: false,
      onAnchor: () => {
        throw new Error("This should not happen, please report a bug.");
      },
      schema,
      sourceObjects: new Map
    });
  }
  var isEmptyPath = (path) => path == null || typeof path === "object" && !!path[Symbol.iterator]().next().done;

  class Collection extends Node.NodeBase {
    constructor(type, schema) {
      super(type);
      Object.defineProperty(this, "schema", {
        value: schema,
        configurable: true,
        enumerable: false,
        writable: true
      });
    }
    clone(schema) {
      const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
      if (schema)
        copy.schema = schema;
      copy.items = copy.items.map((it) => identity.isNode(it) || identity.isPair(it) ? it.clone(schema) : it);
      if (this.range)
        copy.range = this.range.slice();
      return copy;
    }
    addIn(path, value) {
      if (isEmptyPath(path))
        this.add(value);
      else {
        const [key, ...rest] = path;
        const node = this.get(key, true);
        if (identity.isCollection(node))
          node.addIn(rest, value);
        else if (node === undefined && this.schema)
          this.set(key, collectionFromPath(this.schema, rest, value));
        else
          throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
      }
    }
    deleteIn(path) {
      const [key, ...rest] = path;
      if (rest.length === 0)
        return this.delete(key);
      const node = this.get(key, true);
      if (identity.isCollection(node))
        return node.deleteIn(rest);
      else
        throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
    }
    getIn(path, keepScalar) {
      const [key, ...rest] = path;
      const node = this.get(key, true);
      if (rest.length === 0)
        return !keepScalar && identity.isScalar(node) ? node.value : node;
      else
        return identity.isCollection(node) ? node.getIn(rest, keepScalar) : undefined;
    }
    hasAllNullValues(allowScalar) {
      return this.items.every((node) => {
        if (!identity.isPair(node))
          return false;
        const n = node.value;
        return n == null || allowScalar && identity.isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
      });
    }
    hasIn(path) {
      const [key, ...rest] = path;
      if (rest.length === 0)
        return this.has(key);
      const node = this.get(key, true);
      return identity.isCollection(node) ? node.hasIn(rest) : false;
    }
    setIn(path, value) {
      const [key, ...rest] = path;
      if (rest.length === 0) {
        this.set(key, value);
      } else {
        const node = this.get(key, true);
        if (identity.isCollection(node))
          node.setIn(rest, value);
        else if (node === undefined && this.schema)
          this.set(key, collectionFromPath(this.schema, rest, value));
        else
          throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
      }
    }
  }
  exports.Collection = Collection;
  exports.collectionFromPath = collectionFromPath;
  exports.isEmptyPath = isEmptyPath;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyComment.js
var require_stringifyComment = __commonJS(function(exports) {
  var stringifyComment = (str) => str.replace(/^(?!$)(?: $)?/gm, "#");
  function indentComment(comment, indent) {
    if (/^\n+$/.test(comment))
      return comment.substring(1);
    return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
  }
  var lineComment = (str, indent, comment) => str.endsWith(`
`) ? indentComment(comment, indent) : comment.includes(`
`) ? `
` + indentComment(comment, indent) : (str.endsWith(" ") ? "" : " ") + comment;
  exports.indentComment = indentComment;
  exports.lineComment = lineComment;
  exports.stringifyComment = stringifyComment;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/stringify/foldFlowLines.js
var require_foldFlowLines = __commonJS(function(exports) {
  var FOLD_FLOW = "flow";
  var FOLD_BLOCK = "block";
  var FOLD_QUOTED = "quoted";
  function foldFlowLines(text, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
    if (!lineWidth || lineWidth < 0)
      return text;
    if (lineWidth < minContentWidth)
      minContentWidth = 0;
    const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
    if (text.length <= endStep)
      return text;
    const folds = [];
    const escapedFolds = {};
    let end = lineWidth - indent.length;
    if (typeof indentAtStart === "number") {
      if (indentAtStart > lineWidth - Math.max(2, minContentWidth))
        folds.push(0);
      else
        end = lineWidth - indentAtStart;
    }
    let split = undefined;
    let prev = undefined;
    let overflow = false;
    let i = -1;
    let escStart = -1;
    let escEnd = -1;
    if (mode === FOLD_BLOCK) {
      i = consumeMoreIndentedLines(text, i, indent.length);
      if (i !== -1)
        end = i + endStep;
    }
    for (let ch;ch = text[i += 1]; ) {
      if (mode === FOLD_QUOTED && ch === "\\") {
        escStart = i;
        switch (text[i + 1]) {
          case "x":
            i += 3;
            break;
          case "u":
            i += 5;
            break;
          case "U":
            i += 9;
            break;
          default:
            i += 1;
        }
        escEnd = i;
      }
      if (ch === `
`) {
        if (mode === FOLD_BLOCK)
          i = consumeMoreIndentedLines(text, i, indent.length);
        end = i + indent.length + endStep;
        split = undefined;
      } else {
        if (ch === " " && prev && prev !== " " && prev !== `
` && prev !== "\t") {
          const next = text[i + 1];
          if (next && next !== " " && next !== `
` && next !== "\t")
            split = i;
        }
        if (i >= end) {
          if (split) {
            folds.push(split);
            end = split + endStep;
            split = undefined;
          } else if (mode === FOLD_QUOTED) {
            while (prev === " " || prev === "\t") {
              prev = ch;
              ch = text[i += 1];
              overflow = true;
            }
            const j = i > escEnd + 1 ? i - 2 : escStart - 1;
            if (escapedFolds[j])
              return text;
            folds.push(j);
            escapedFolds[j] = true;
            end = j + endStep;
            split = undefined;
          } else {
            overflow = true;
          }
        }
      }
      prev = ch;
    }
    if (overflow && onOverflow)
      onOverflow();
    if (folds.length === 0)
      return text;
    if (onFold)
      onFold();
    let res = text.slice(0, folds[0]);
    for (let i = 0;i < folds.length; ++i) {
      const fold = folds[i];
      const end = folds[i + 1] || text.length;
      if (fold === 0)
        res = `
${indent}${text.slice(0, end)}`;
      else {
        if (mode === FOLD_QUOTED && escapedFolds[fold])
          res += `${text[fold]}\\`;
        res += `
${indent}${text.slice(fold + 1, end)}`;
      }
    }
    return res;
  }
  function consumeMoreIndentedLines(text, i, indent) {
    let end = i;
    let start = i + 1;
    let ch = text[start];
    while (ch === " " || ch === "\t") {
      if (i < start + indent) {
        ch = text[++i];
      } else {
        do {
          ch = text[++i];
        } while (ch && ch !== `
`);
        end = i;
        start = i + 1;
        ch = text[start];
      }
    }
    return end;
  }
  exports.FOLD_BLOCK = FOLD_BLOCK;
  exports.FOLD_FLOW = FOLD_FLOW;
  exports.FOLD_QUOTED = FOLD_QUOTED;
  exports.foldFlowLines = foldFlowLines;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyString.js
var require_stringifyString = __commonJS(function(exports) {
  var Scalar = require_Scalar();
  var foldFlowLines = require_foldFlowLines();
  var getFoldOptions = (ctx, isBlock) => ({
    indentAtStart: isBlock ? ctx.indent.length : ctx.indentAtStart,
    lineWidth: ctx.options.lineWidth,
    minContentWidth: ctx.options.minContentWidth
  });
  var containsDocumentMarker = (str) => /^(%|---|\.\.\.)/m.test(str);
  function lineLengthOverLimit(str, lineWidth, indentLength) {
    if (!lineWidth || lineWidth < 0)
      return false;
    const limit = lineWidth - indentLength;
    const strLen = str.length;
    if (strLen <= limit)
      return false;
    for (let i = 0, start = 0;i < strLen; ++i) {
      if (str[i] === `
`) {
        if (i - start > limit)
          return true;
        start = i + 1;
        if (strLen - start <= limit)
          return false;
      }
    }
    return true;
  }
  function doubleQuotedString(value, ctx) {
    const json = JSON.stringify(value);
    if (ctx.options.doubleQuotedAsJSON)
      return json;
    const { implicitKey } = ctx;
    const minMultiLineLength = ctx.options.doubleQuotedMinMultiLineLength;
    const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
    let str = "";
    let start = 0;
    for (let i = 0, ch = json[i];ch; ch = json[++i]) {
      if (ch === " " && json[i + 1] === "\\" && json[i + 2] === "n") {
        str += json.slice(start, i) + "\\ ";
        i += 1;
        start = i;
        ch = "\\";
      }
      if (ch === "\\")
        switch (json[i + 1]) {
          case "u":
            {
              str += json.slice(start, i);
              const code = json.substr(i + 2, 4);
              switch (code) {
                case "0000":
                  str += "\\0";
                  break;
                case "0007":
                  str += "\\a";
                  break;
                case "000b":
                  str += "\\v";
                  break;
                case "001b":
                  str += "\\e";
                  break;
                case "0085":
                  str += "\\N";
                  break;
                case "00a0":
                  str += "\\_";
                  break;
                case "2028":
                  str += "\\L";
                  break;
                case "2029":
                  str += "\\P";
                  break;
                default:
                  if (code.substr(0, 2) === "00")
                    str += "\\x" + code.substr(2);
                  else
                    str += json.substr(i, 6);
              }
              i += 5;
              start = i + 1;
            }
            break;
          case "n":
            if (implicitKey || json[i + 2] === '"' || json.length < minMultiLineLength) {
              i += 1;
            } else {
              str += json.slice(start, i) + `

`;
              while (json[i + 2] === "\\" && json[i + 3] === "n" && json[i + 4] !== '"') {
                str += `
`;
                i += 2;
              }
              str += indent;
              if (json[i + 2] === " ")
                str += "\\";
              i += 1;
              start = i + 1;
            }
            break;
          default:
            i += 1;
        }
    }
    str = start ? str + json.slice(start) : json;
    return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_QUOTED, getFoldOptions(ctx, false));
  }
  function singleQuotedString(value, ctx) {
    if (ctx.options.singleQuote === false || ctx.implicitKey && value.includes(`
`) || /[ \t]\n|\n[ \t]/.test(value))
      return doubleQuotedString(value, ctx);
    const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
    const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&
${indent}`) + "'";
    return ctx.implicitKey ? res : foldFlowLines.foldFlowLines(res, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
  }
  function quotedString(value, ctx) {
    const { singleQuote } = ctx.options;
    let qs;
    if (singleQuote === false)
      qs = doubleQuotedString;
    else {
      const hasDouble = value.includes('"');
      const hasSingle = value.includes("'");
      if (hasDouble && !hasSingle)
        qs = singleQuotedString;
      else if (hasSingle && !hasDouble)
        qs = doubleQuotedString;
      else
        qs = singleQuote ? singleQuotedString : doubleQuotedString;
    }
    return qs(value, ctx);
  }
  var blockEndNewlines;
  try {
    blockEndNewlines = new RegExp(`(^|(?<!
))
+(?!
|$)`, "g");
  } catch {
    blockEndNewlines = /\n+(?!\n|$)/g;
  }
  function blockString({ comment, type, value }, ctx, onComment, onChompKeep) {
    const { blockQuote, commentString, lineWidth } = ctx.options;
    if (!blockQuote || /\n[\t ]+$/.test(value)) {
      return quotedString(value, ctx);
    }
    const indent = ctx.indent || (ctx.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
    const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar.Scalar.BLOCK_FOLDED ? false : type === Scalar.Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
    if (!value)
      return literal ? `|
` : `>
`;
    let chomp;
    let endStart;
    for (endStart = value.length;endStart > 0; --endStart) {
      const ch = value[endStart - 1];
      if (ch !== `
` && ch !== "\t" && ch !== " ")
        break;
    }
    let end = value.substring(endStart);
    const endNlPos = end.indexOf(`
`);
    if (endNlPos === -1) {
      chomp = "-";
    } else if (value === end || endNlPos !== end.length - 1) {
      chomp = "+";
      if (onChompKeep)
        onChompKeep();
    } else {
      chomp = "";
    }
    if (end) {
      value = value.slice(0, -end.length);
      if (end[end.length - 1] === `
`)
        end = end.slice(0, -1);
      end = end.replace(blockEndNewlines, `$&${indent}`);
    }
    let startWithSpace = false;
    let startEnd;
    let startNlPos = -1;
    for (startEnd = 0;startEnd < value.length; ++startEnd) {
      const ch = value[startEnd];
      if (ch === " ")
        startWithSpace = true;
      else if (ch === `
`)
        startNlPos = startEnd;
      else
        break;
    }
    let start = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
    if (start) {
      value = value.substring(start.length);
      start = start.replace(/\n+/g, `$&${indent}`);
    }
    const indentSize = indent ? "2" : "1";
    let header = (startWithSpace ? indentSize : "") + chomp;
    if (comment) {
      header += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
      if (onComment)
        onComment();
    }
    if (!literal) {
      const foldedValue = value.replace(/\n+/g, `
$&`).replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
      let literalFallback = false;
      const foldOptions = getFoldOptions(ctx, true);
      if (blockQuote !== "folded" && type !== Scalar.Scalar.BLOCK_FOLDED) {
        foldOptions.onOverflow = () => {
          literalFallback = true;
        };
      }
      const body = foldFlowLines.foldFlowLines(`${start}${foldedValue}${end}`, indent, foldFlowLines.FOLD_BLOCK, foldOptions);
      if (!literalFallback)
        return `>${header}
${indent}${body}`;
    }
    value = value.replace(/\n+/g, `$&${indent}`);
    return `|${header}
${indent}${start}${value}${end}`;
  }
  function plainString(item, ctx, onComment, onChompKeep) {
    const { type, value } = item;
    const { actualString, implicitKey, indent, indentStep, inFlow } = ctx;
    if (implicitKey && value.includes(`
`) || inFlow && /[[\]{},]/.test(value)) {
      return quotedString(value, ctx);
    }
    if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) {
      return implicitKey || inFlow || !value.includes(`
`) ? quotedString(value, ctx) : blockString(item, ctx, onComment, onChompKeep);
    }
    if (!implicitKey && !inFlow && type !== Scalar.Scalar.PLAIN && value.includes(`
`)) {
      return blockString(item, ctx, onComment, onChompKeep);
    }
    if (containsDocumentMarker(value)) {
      if (indent === "") {
        ctx.forceBlockIndent = true;
        return blockString(item, ctx, onComment, onChompKeep);
      } else if (implicitKey && indent === indentStep) {
        return quotedString(value, ctx);
      }
    }
    const str = value.replace(/\n+/g, `$&
${indent}`);
    if (actualString) {
      const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str);
      const { compat, tags } = ctx.doc.schema;
      if (tags.some(test) || compat?.some(test))
        return quotedString(value, ctx);
    }
    return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
  }
  function stringifyString(item, ctx, onComment, onChompKeep) {
    const { implicitKey, inFlow } = ctx;
    const ss = typeof item.value === "string" ? item : Object.assign({}, item, { value: String(item.value) });
    let { type } = item;
    if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
      if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
        type = Scalar.Scalar.QUOTE_DOUBLE;
    }
    const _stringify = (_type) => {
      switch (_type) {
        case Scalar.Scalar.BLOCK_FOLDED:
        case Scalar.Scalar.BLOCK_LITERAL:
          return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
        case Scalar.Scalar.QUOTE_DOUBLE:
          return doubleQuotedString(ss.value, ctx);
        case Scalar.Scalar.QUOTE_SINGLE:
          return singleQuotedString(ss.value, ctx);
        case Scalar.Scalar.PLAIN:
          return plainString(ss, ctx, onComment, onChompKeep);
        default:
          return null;
      }
    };
    let res = _stringify(type);
    if (res === null) {
      const { defaultKeyType, defaultStringType } = ctx.options;
      const t = implicitKey && defaultKeyType || defaultStringType;
      res = _stringify(t);
      if (res === null)
        throw new Error(`Unsupported default string type ${t}`);
    }
    return res;
  }
  exports.stringifyString = stringifyString;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/stringify/stringify.js
var require_stringify = __commonJS(function(exports) {
  var anchors = require_anchors();
  var identity = require_identity();
  var stringifyComment = require_stringifyComment();
  var stringifyString = require_stringifyString();
  function createStringifyContext(doc, options) {
    const opt = Object.assign({
      blockQuote: true,
      commentString: stringifyComment.stringifyComment,
      defaultKeyType: null,
      defaultStringType: "PLAIN",
      directives: null,
      doubleQuotedAsJSON: false,
      doubleQuotedMinMultiLineLength: 40,
      falseStr: "false",
      flowCollectionPadding: true,
      indentSeq: true,
      lineWidth: 80,
      minContentWidth: 20,
      nullStr: "null",
      simpleKeys: false,
      singleQuote: null,
      trailingComma: false,
      trueStr: "true",
      verifyAliasOrder: true
    }, doc.schema.toStringOptions, options);
    let inFlow;
    switch (opt.collectionStyle) {
      case "block":
        inFlow = false;
        break;
      case "flow":
        inFlow = true;
        break;
      default:
        inFlow = null;
    }
    return {
      anchors: new Set,
      doc,
      flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
      indent: "",
      indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
      inFlow,
      options: opt
    };
  }
  function getTagObject(tags, item) {
    if (item.tag) {
      const match = tags.filter((t) => t.tag === item.tag);
      if (match.length > 0)
        return match.find((t) => t.format === item.format) ?? match[0];
    }
    let tagObj = undefined;
    let obj;
    if (identity.isScalar(item)) {
      obj = item.value;
      let match = tags.filter((t) => t.identify?.(obj));
      if (match.length > 1) {
        const testMatch = match.filter((t) => t.test);
        if (testMatch.length > 0)
          match = testMatch;
      }
      tagObj = match.find((t) => t.format === item.format) ?? match.find((t) => !t.format);
    } else {
      obj = item;
      tagObj = tags.find((t) => t.nodeClass && obj instanceof t.nodeClass);
    }
    if (!tagObj) {
      const name = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
      throw new Error(`Tag not resolved for ${name} value`);
    }
    return tagObj;
  }
  function stringifyProps(node, tagObj, { anchors: anchors$1, doc }) {
    if (!doc.directives)
      return "";
    const props = [];
    const anchor = (identity.isScalar(node) || identity.isCollection(node)) && node.anchor;
    if (anchor && anchors.anchorIsValid(anchor)) {
      anchors$1.add(anchor);
      props.push(`&${anchor}`);
    }
    const tag = node.tag ?? (tagObj.default ? null : tagObj.tag);
    if (tag)
      props.push(doc.directives.tagString(tag));
    return props.join(" ");
  }
  function stringify(item, ctx, onComment, onChompKeep) {
    if (identity.isPair(item))
      return item.toString(ctx, onComment, onChompKeep);
    if (identity.isAlias(item)) {
      if (ctx.doc.directives)
        return item.toString(ctx);
      if (ctx.resolvedAliases?.has(item)) {
        throw new TypeError(`Cannot stringify circular structure without alias nodes`);
      } else {
        if (ctx.resolvedAliases)
          ctx.resolvedAliases.add(item);
        else
          ctx.resolvedAliases = new Set([item]);
        item = item.resolve(ctx.doc);
      }
    }
    let tagObj = undefined;
    const node = identity.isNode(item) ? item : ctx.doc.createNode(item, { onTagObj: (o) => tagObj = o });
    tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node));
    const props = stringifyProps(node, tagObj, ctx);
    if (props.length > 0)
      ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
    const str = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx, onComment, onChompKeep) : identity.isScalar(node) ? stringifyString.stringifyString(node, ctx, onComment, onChompKeep) : node.toString(ctx, onComment, onChompKeep);
    if (!props)
      return str;
    return identity.isScalar(node) || str[0] === "{" || str[0] === "[" ? `${props} ${str}` : `${props}
${ctx.indent}${str}`;
  }
  exports.createStringifyContext = createStringifyContext;
  exports.stringify = stringify;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyPair.js
var require_stringifyPair = __commonJS(function(exports) {
  var identity = require_identity();
  var Scalar = require_Scalar();
  var stringify = require_stringify();
  var stringifyComment = require_stringifyComment();
  function stringifyPair({ key, value }, ctx, onComment, onChompKeep) {
    const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
    let keyComment = identity.isNode(key) && key.comment || null;
    if (simpleKeys) {
      if (keyComment) {
        throw new Error("With simple keys, key nodes cannot have comments");
      }
      if (identity.isCollection(key) || !identity.isNode(key) && typeof key === "object") {
        const msg = "With simple keys, collection cannot be used as a key value";
        throw new Error(msg);
      }
    }
    let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx.inFlow || identity.isCollection(key) || (identity.isScalar(key) ? key.type === Scalar.Scalar.BLOCK_FOLDED || key.type === Scalar.Scalar.BLOCK_LITERAL : typeof key === "object"));
    ctx = Object.assign({}, ctx, {
      allNullValues: false,
      implicitKey: !explicitKey && (simpleKeys || !allNullValues),
      indent: indent + indentStep
    });
    let keyCommentDone = false;
    let chompKeep = false;
    let str = stringify.stringify(key, ctx, () => keyCommentDone = true, () => chompKeep = true);
    if (!explicitKey && !ctx.inFlow && str.length > 1024) {
      if (simpleKeys)
        throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
      explicitKey = true;
    }
    if (ctx.inFlow) {
      if (allNullValues || value == null) {
        if (keyCommentDone && onComment)
          onComment();
        return str === "" ? "?" : explicitKey ? `? ${str}` : str;
      }
    } else if (allNullValues && !simpleKeys || value == null && explicitKey) {
      str = `? ${str}`;
      if (keyComment && !keyCommentDone) {
        str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
      } else if (chompKeep && onChompKeep)
        onChompKeep();
      return str;
    }
    if (keyCommentDone)
      keyComment = null;
    if (explicitKey) {
      if (keyComment)
        str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
      str = `? ${str}
${indent}:`;
    } else {
      str = `${str}:`;
      if (keyComment)
        str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
    }
    let vsb, vcb, valueComment;
    if (identity.isNode(value)) {
      vsb = !!value.spaceBefore;
      vcb = value.commentBefore;
      valueComment = value.comment;
    } else {
      vsb = false;
      vcb = null;
      valueComment = null;
      if (value && typeof value === "object")
        value = doc.createNode(value);
    }
    ctx.implicitKey = false;
    if (!explicitKey && !keyComment && identity.isScalar(value))
      ctx.indentAtStart = str.length + 1;
    chompKeep = false;
    if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && identity.isSeq(value) && !value.flow && !value.tag && !value.anchor) {
      ctx.indent = ctx.indent.substring(2);
    }
    let valueCommentDone = false;
    const valueStr = stringify.stringify(value, ctx, () => valueCommentDone = true, () => chompKeep = true);
    let ws = " ";
    if (keyComment || vsb || vcb) {
      ws = vsb ? `
` : "";
      if (vcb) {
        const cs = commentString(vcb);
        ws += `
${stringifyComment.indentComment(cs, ctx.indent)}`;
      }
      if (valueStr === "" && !ctx.inFlow) {
        if (ws === `
` && valueComment)
          ws = `

`;
      } else {
        ws += `
${ctx.indent}`;
      }
    } else if (!explicitKey && identity.isCollection(value)) {
      const vs0 = valueStr[0];
      const nl0 = valueStr.indexOf(`
`);
      const hasNewline = nl0 !== -1;
      const flow = ctx.inFlow ?? value.flow ?? value.items.length === 0;
      if (hasNewline || !flow) {
        let hasPropsLine = false;
        if (hasNewline && (vs0 === "&" || vs0 === "!")) {
          let sp0 = valueStr.indexOf(" ");
          if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") {
            sp0 = valueStr.indexOf(" ", sp0 + 1);
          }
          if (sp0 === -1 || nl0 < sp0)
            hasPropsLine = true;
        }
        if (!hasPropsLine)
          ws = `
${ctx.indent}`;
      }
    } else if (valueStr === "" || valueStr[0] === `
`) {
      ws = "";
    }
    str += ws + valueStr;
    if (ctx.inFlow) {
      if (valueCommentDone && onComment)
        onComment();
    } else if (valueComment && !valueCommentDone) {
      str += stringifyComment.lineComment(str, ctx.indent, commentString(valueComment));
    } else if (chompKeep && onChompKeep) {
      onChompKeep();
    }
    return str;
  }
  exports.stringifyPair = stringifyPair;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/log.js
var require_log = __commonJS(function(exports) {
  var node_process = __require("process");
  function debug(logLevel, ...messages) {
    if (logLevel === "debug")
      console.log(...messages);
  }
  function warn(logLevel, warning) {
    if (logLevel === "debug" || logLevel === "warn") {
      if (typeof node_process.emitWarning === "function")
        node_process.emitWarning(warning);
      else
        console.warn(warning);
    }
  }
  exports.debug = debug;
  exports.warn = warn;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/merge.js
var require_merge = __commonJS(function(exports) {
  var identity = require_identity();
  var Scalar = require_Scalar();
  var MERGE_KEY = "<<";
  var merge = {
    identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
    default: "key",
    tag: "tag:yaml.org,2002:merge",
    test: /^<<$/,
    resolve: () => Object.assign(new Scalar.Scalar(Symbol(MERGE_KEY)), {
      addToJSMap: addMergeToJSMap
    }),
    stringify: () => MERGE_KEY
  };
  var isMergeKey = (ctx, key) => (merge.identify(key) || identity.isScalar(key) && (!key.type || key.type === Scalar.Scalar.PLAIN) && merge.identify(key.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge.tag && tag.default);
  function addMergeToJSMap(ctx, map, value) {
    const source = resolveAliasValue(ctx, value);
    if (identity.isSeq(source))
      for (const it of source.items)
        mergeValue(ctx, map, it);
    else if (Array.isArray(source))
      for (const it of source)
        mergeValue(ctx, map, it);
    else
      mergeValue(ctx, map, source);
  }
  function mergeValue(ctx, map, value) {
    const source = resolveAliasValue(ctx, value);
    if (!identity.isMap(source))
      throw new Error("Merge sources must be maps or map aliases");
    const srcMap = source.toJSON(null, ctx, Map);
    for (const [key, value] of srcMap) {
      if (map instanceof Map) {
        if (!map.has(key))
          map.set(key, value);
      } else if (map instanceof Set) {
        map.add(key);
      } else if (!Object.prototype.hasOwnProperty.call(map, key)) {
        Object.defineProperty(map, key, {
          value,
          writable: true,
          enumerable: true,
          configurable: true
        });
      }
    }
    return map;
  }
  function resolveAliasValue(ctx, value) {
    return ctx && identity.isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
  }
  exports.addMergeToJSMap = addMergeToJSMap;
  exports.isMergeKey = isMergeKey;
  exports.merge = merge;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/nodes/addPairToJSMap.js
var require_addPairToJSMap = __commonJS(function(exports) {
  var log = require_log();
  var merge = require_merge();
  var stringify = require_stringify();
  var identity = require_identity();
  var toJS = require_toJS();
  function addPairToJSMap(ctx, map, { key, value }) {
    if (identity.isNode(key) && key.addToJSMap)
      key.addToJSMap(ctx, map, value);
    else if (merge.isMergeKey(ctx, key))
      merge.addMergeToJSMap(ctx, map, value);
    else {
      const jsKey = toJS.toJS(key, "", ctx);
      if (map instanceof Map) {
        map.set(jsKey, toJS.toJS(value, jsKey, ctx));
      } else if (map instanceof Set) {
        map.add(jsKey);
      } else {
        const stringKey = stringifyKey(key, jsKey, ctx);
        const jsValue = toJS.toJS(value, stringKey, ctx);
        if (stringKey in map)
          Object.defineProperty(map, stringKey, {
            value: jsValue,
            writable: true,
            enumerable: true,
            configurable: true
          });
        else
          map[stringKey] = jsValue;
      }
    }
    return map;
  }
  function stringifyKey(key, jsKey, ctx) {
    if (jsKey === null)
      return "";
    if (typeof jsKey !== "object")
      return String(jsKey);
    if (identity.isNode(key) && ctx?.doc) {
      const strCtx = stringify.createStringifyContext(ctx.doc, {});
      strCtx.anchors = new Set;
      for (const node of ctx.anchors.keys())
        strCtx.anchors.add(node.anchor);
      strCtx.inFlow = true;
      strCtx.inStringifyKey = true;
      const strKey = key.toString(strCtx);
      if (!ctx.mapKeyWarned) {
        let jsonStr = JSON.stringify(strKey);
        if (jsonStr.length > 40)
          jsonStr = jsonStr.substring(0, 36) + '..."';
        log.warn(ctx.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
        ctx.mapKeyWarned = true;
      }
      return strKey;
    }
    return JSON.stringify(jsKey);
  }
  exports.addPairToJSMap = addPairToJSMap;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/nodes/Pair.js
var require_Pair = __commonJS(function(exports) {
  var createNode = require_createNode();
  var stringifyPair = require_stringifyPair();
  var addPairToJSMap = require_addPairToJSMap();
  var identity = require_identity();
  function createPair(key, value, ctx) {
    const k = createNode.createNode(key, undefined, ctx);
    const v = createNode.createNode(value, undefined, ctx);
    return new Pair(k, v);
  }

  class Pair {
    constructor(key, value = null) {
      Object.defineProperty(this, identity.NODE_TYPE, { value: identity.PAIR });
      this.key = key;
      this.value = value;
    }
    clone(schema) {
      let { key, value } = this;
      if (identity.isNode(key))
        key = key.clone(schema);
      if (identity.isNode(value))
        value = value.clone(schema);
      return new Pair(key, value);
    }
    toJSON(_, ctx) {
      const pair = ctx?.mapAsMap ? new Map : {};
      return addPairToJSMap.addPairToJSMap(ctx, pair, this);
    }
    toString(ctx, onComment, onChompKeep) {
      return ctx?.doc ? stringifyPair.stringifyPair(this, ctx, onComment, onChompKeep) : JSON.stringify(this);
    }
  }
  exports.Pair = Pair;
  exports.createPair = createPair;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyCollection.js
var require_stringifyCollection = __commonJS(function(exports) {
  var identity = require_identity();
  var stringify = require_stringify();
  var stringifyComment = require_stringifyComment();
  function stringifyCollection(collection, ctx, options) {
    const flow = ctx.inFlow ?? collection.flow;
    const stringify = flow ? stringifyFlowCollection : stringifyBlockCollection;
    return stringify(collection, ctx, options);
  }
  function stringifyBlockCollection({ comment, items }, ctx, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
    const { indent, options: { commentString } } = ctx;
    const itemCtx = Object.assign({}, ctx, { indent: itemIndent, type: null });
    let chompKeep = false;
    const lines = [];
    for (let i = 0;i < items.length; ++i) {
      const item = items[i];
      let comment = null;
      if (identity.isNode(item)) {
        if (!chompKeep && item.spaceBefore)
          lines.push("");
        addCommentBefore(ctx, lines, item.commentBefore, chompKeep);
        if (item.comment)
          comment = item.comment;
      } else if (identity.isPair(item)) {
        const ik = identity.isNode(item.key) ? item.key : null;
        if (ik) {
          if (!chompKeep && ik.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, ik.commentBefore, chompKeep);
        }
      }
      chompKeep = false;
      let str = stringify.stringify(item, itemCtx, () => comment = null, () => chompKeep = true);
      if (comment)
        str += stringifyComment.lineComment(str, itemIndent, commentString(comment));
      if (chompKeep && comment)
        chompKeep = false;
      lines.push(blockItemPrefix + str);
    }
    let str;
    if (lines.length === 0) {
      str = flowChars.start + flowChars.end;
    } else {
      str = lines[0];
      for (let i = 1;i < lines.length; ++i) {
        const line = lines[i];
        str += line ? `
${indent}${line}` : `
`;
      }
    }
    if (comment) {
      str += `
` + stringifyComment.indentComment(commentString(comment), indent);
      if (onComment)
        onComment();
    } else if (chompKeep && onChompKeep)
      onChompKeep();
    return str;
  }
  function stringifyFlowCollection({ items }, ctx, { flowChars, itemIndent }) {
    const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx;
    itemIndent += indentStep;
    const itemCtx = Object.assign({}, ctx, {
      indent: itemIndent,
      inFlow: true,
      type: null
    });
    let reqNewline = false;
    let linesAtValue = 0;
    const lines = [];
    for (let i = 0;i < items.length; ++i) {
      const item = items[i];
      let comment = null;
      if (identity.isNode(item)) {
        if (item.spaceBefore)
          lines.push("");
        addCommentBefore(ctx, lines, item.commentBefore, false);
        if (item.comment)
          comment = item.comment;
      } else if (identity.isPair(item)) {
        const ik = identity.isNode(item.key) ? item.key : null;
        if (ik) {
          if (ik.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, ik.commentBefore, false);
          if (ik.comment)
            reqNewline = true;
        }
        const iv = identity.isNode(item.value) ? item.value : null;
        if (iv) {
          if (iv.comment)
            comment = iv.comment;
          if (iv.commentBefore)
            reqNewline = true;
        } else if (item.value == null && ik?.comment) {
          comment = ik.comment;
        }
      }
      if (comment)
        reqNewline = true;
      let str = stringify.stringify(item, itemCtx, () => comment = null);
      reqNewline || (reqNewline = lines.length > linesAtValue || str.includes(`
`));
      if (i < items.length - 1) {
        str += ",";
      } else if (ctx.options.trailingComma) {
        if (ctx.options.lineWidth > 0) {
          reqNewline || (reqNewline = lines.reduce((sum, line) => sum + line.length + 2, 2) + (str.length + 2) > ctx.options.lineWidth);
        }
        if (reqNewline) {
          str += ",";
        }
      }
      if (comment)
        str += stringifyComment.lineComment(str, itemIndent, commentString(comment));
      lines.push(str);
      linesAtValue = lines.length;
    }
    const { start, end } = flowChars;
    if (lines.length === 0) {
      return start + end;
    } else {
      if (!reqNewline) {
        const len = lines.reduce((sum, line) => sum + line.length + 2, 2);
        reqNewline = ctx.options.lineWidth > 0 && len > ctx.options.lineWidth;
      }
      if (reqNewline) {
        let str = start;
        for (const line of lines)
          str += line ? `
${indentStep}${indent}${line}` : `
`;
        return `${str}
${indent}${end}`;
      } else {
        return `${start}${fcPadding}${lines.join(" ")}${fcPadding}${end}`;
      }
    }
  }
  function addCommentBefore({ indent, options: { commentString } }, lines, comment, chompKeep) {
    if (comment && chompKeep)
      comment = comment.replace(/^\n+/, "");
    if (comment) {
      const ic = stringifyComment.indentComment(commentString(comment), indent);
      lines.push(ic.trimStart());
    }
  }
  exports.stringifyCollection = stringifyCollection;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/nodes/YAMLMap.js
var require_YAMLMap = __commonJS(function(exports) {
  var stringifyCollection = require_stringifyCollection();
  var addPairToJSMap = require_addPairToJSMap();
  var Collection = require_Collection();
  var identity = require_identity();
  var Pair = require_Pair();
  var Scalar = require_Scalar();
  function findPair(items, key) {
    const k = identity.isScalar(key) ? key.value : key;
    for (const it of items) {
      if (identity.isPair(it)) {
        if (it.key === key || it.key === k)
          return it;
        if (identity.isScalar(it.key) && it.key.value === k)
          return it;
      }
    }
    return;
  }

  class YAMLMap extends Collection.Collection {
    static get tagName() {
      return "tag:yaml.org,2002:map";
    }
    constructor(schema) {
      super(identity.MAP, schema);
      this.items = [];
    }
    static from(schema, obj, ctx) {
      const { keepUndefined, replacer } = ctx;
      const map = new this(schema);
      const add = (key, value) => {
        if (typeof replacer === "function")
          value = replacer.call(obj, key, value);
        else if (Array.isArray(replacer) && !replacer.includes(key))
          return;
        if (value !== undefined || keepUndefined)
          map.items.push(Pair.createPair(key, value, ctx));
      };
      if (obj instanceof Map) {
        for (const [key, value] of obj)
          add(key, value);
      } else if (obj && typeof obj === "object") {
        for (const key of Object.keys(obj))
          add(key, obj[key]);
      }
      if (typeof schema.sortMapEntries === "function") {
        map.items.sort(schema.sortMapEntries);
      }
      return map;
    }
    add(pair, overwrite) {
      let _pair;
      if (identity.isPair(pair))
        _pair = pair;
      else if (!pair || typeof pair !== "object" || !("key" in pair)) {
        _pair = new Pair.Pair(pair, pair?.value);
      } else
        _pair = new Pair.Pair(pair.key, pair.value);
      const prev = findPair(this.items, _pair.key);
      const sortEntries = this.schema?.sortMapEntries;
      if (prev) {
        if (!overwrite)
          throw new Error(`Key ${_pair.key} already set`);
        if (identity.isScalar(prev.value) && Scalar.isScalarValue(_pair.value))
          prev.value.value = _pair.value;
        else
          prev.value = _pair.value;
      } else if (sortEntries) {
        const i = this.items.findIndex((item) => sortEntries(_pair, item) < 0);
        if (i === -1)
          this.items.push(_pair);
        else
          this.items.splice(i, 0, _pair);
      } else {
        this.items.push(_pair);
      }
    }
    delete(key) {
      const it = findPair(this.items, key);
      if (!it)
        return false;
      const del = this.items.splice(this.items.indexOf(it), 1);
      return del.length > 0;
    }
    get(key, keepScalar) {
      const it = findPair(this.items, key);
      const node = it?.value;
      return (!keepScalar && identity.isScalar(node) ? node.value : node) ?? undefined;
    }
    has(key) {
      return !!findPair(this.items, key);
    }
    set(key, value) {
      this.add(new Pair.Pair(key, value), true);
    }
    toJSON(_, ctx, Type) {
      const map = Type ? new Type : ctx?.mapAsMap ? new Map : {};
      if (ctx?.onCreate)
        ctx.onCreate(map);
      for (const item of this.items)
        addPairToJSMap.addPairToJSMap(ctx, map, item);
      return map;
    }
    toString(ctx, onComment, onChompKeep) {
      if (!ctx)
        return JSON.stringify(this);
      for (const item of this.items) {
        if (!identity.isPair(item))
          throw new Error(`Map items must all be pairs; found ${JSON.stringify(item)} instead`);
      }
      if (!ctx.allNullValues && this.hasAllNullValues(false))
        ctx = Object.assign({}, ctx, { allNullValues: true });
      return stringifyCollection.stringifyCollection(this, ctx, {
        blockItemPrefix: "",
        flowChars: { start: "{", end: "}" },
        itemIndent: ctx.indent || "",
        onChompKeep,
        onComment
      });
    }
  }
  exports.YAMLMap = YAMLMap;
  exports.findPair = findPair;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/common/map.js
var require_map = __commonJS(function(exports) {
  var identity = require_identity();
  var YAMLMap = require_YAMLMap();
  var map = {
    collection: "map",
    default: true,
    nodeClass: YAMLMap.YAMLMap,
    tag: "tag:yaml.org,2002:map",
    resolve(map, onError) {
      if (!identity.isMap(map))
        onError("Expected a mapping for this tag");
      return map;
    },
    createNode: (schema, obj, ctx) => YAMLMap.YAMLMap.from(schema, obj, ctx)
  };
  exports.map = map;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/nodes/YAMLSeq.js
var require_YAMLSeq = __commonJS(function(exports) {
  var createNode = require_createNode();
  var stringifyCollection = require_stringifyCollection();
  var Collection = require_Collection();
  var identity = require_identity();
  var Scalar = require_Scalar();
  var toJS = require_toJS();

  class YAMLSeq extends Collection.Collection {
    static get tagName() {
      return "tag:yaml.org,2002:seq";
    }
    constructor(schema) {
      super(identity.SEQ, schema);
      this.items = [];
    }
    add(value) {
      this.items.push(value);
    }
    delete(key) {
      const idx = asItemIndex(key);
      if (typeof idx !== "number")
        return false;
      const del = this.items.splice(idx, 1);
      return del.length > 0;
    }
    get(key, keepScalar) {
      const idx = asItemIndex(key);
      if (typeof idx !== "number")
        return;
      const it = this.items[idx];
      return !keepScalar && identity.isScalar(it) ? it.value : it;
    }
    has(key) {
      const idx = asItemIndex(key);
      return typeof idx === "number" && idx < this.items.length;
    }
    set(key, value) {
      const idx = asItemIndex(key);
      if (typeof idx !== "number")
        throw new Error(`Expected a valid index, not ${key}.`);
      const prev = this.items[idx];
      if (identity.isScalar(prev) && Scalar.isScalarValue(value))
        prev.value = value;
      else
        this.items[idx] = value;
    }
    toJSON(_, ctx) {
      const seq = [];
      if (ctx?.onCreate)
        ctx.onCreate(seq);
      let i = 0;
      for (const item of this.items)
        seq.push(toJS.toJS(item, String(i++), ctx));
      return seq;
    }
    toString(ctx, onComment, onChompKeep) {
      if (!ctx)
        return JSON.stringify(this);
      return stringifyCollection.stringifyCollection(this, ctx, {
        blockItemPrefix: "- ",
        flowChars: { start: "[", end: "]" },
        itemIndent: (ctx.indent || "") + "  ",
        onChompKeep,
        onComment
      });
    }
    static from(schema, obj, ctx) {
      const { replacer } = ctx;
      const seq = new this(schema);
      if (obj && Symbol.iterator in Object(obj)) {
        let i = 0;
        for (let it of obj) {
          if (typeof replacer === "function") {
            const key = obj instanceof Set ? it : String(i++);
            it = replacer.call(obj, key, it);
          }
          seq.items.push(createNode.createNode(it, undefined, ctx));
        }
      }
      return seq;
    }
  }
  function asItemIndex(key) {
    let idx = identity.isScalar(key) ? key.value : key;
    if (idx && typeof idx === "string")
      idx = Number(idx);
    return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
  }
  exports.YAMLSeq = YAMLSeq;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/common/seq.js
var require_seq = __commonJS(function(exports) {
  var identity = require_identity();
  var YAMLSeq = require_YAMLSeq();
  var seq = {
    collection: "seq",
    default: true,
    nodeClass: YAMLSeq.YAMLSeq,
    tag: "tag:yaml.org,2002:seq",
    resolve(seq, onError) {
      if (!identity.isSeq(seq))
        onError("Expected a sequence for this tag");
      return seq;
    },
    createNode: (schema, obj, ctx) => YAMLSeq.YAMLSeq.from(schema, obj, ctx)
  };
  exports.seq = seq;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/common/string.js
var require_string = __commonJS(function(exports) {
  var stringifyString = require_stringifyString();
  var string = {
    identify: (value) => typeof value === "string",
    default: true,
    tag: "tag:yaml.org,2002:str",
    resolve: (str) => str,
    stringify(item, ctx, onComment, onChompKeep) {
      ctx = Object.assign({ actualString: true }, ctx);
      return stringifyString.stringifyString(item, ctx, onComment, onChompKeep);
    }
  };
  exports.string = string;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/common/null.js
var require_null = __commonJS(function(exports) {
  var Scalar = require_Scalar();
  var nullTag = {
    identify: (value) => value == null,
    createNode: () => new Scalar.Scalar(null),
    default: true,
    tag: "tag:yaml.org,2002:null",
    test: /^(?:~|[Nn]ull|NULL)?$/,
    resolve: () => new Scalar.Scalar(null),
    stringify: ({ source }, ctx) => typeof source === "string" && nullTag.test.test(source) ? source : ctx.options.nullStr
  };
  exports.nullTag = nullTag;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/core/bool.js
var require_bool = __commonJS(function(exports) {
  var Scalar = require_Scalar();
  var boolTag = {
    identify: (value) => typeof value === "boolean",
    default: true,
    tag: "tag:yaml.org,2002:bool",
    test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
    resolve: (str) => new Scalar.Scalar(str[0] === "t" || str[0] === "T"),
    stringify({ source, value }, ctx) {
      if (source && boolTag.test.test(source)) {
        const sv = source[0] === "t" || source[0] === "T";
        if (value === sv)
          return source;
      }
      return value ? ctx.options.trueStr : ctx.options.falseStr;
    }
  };
  exports.boolTag = boolTag;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyNumber.js
var require_stringifyNumber = __commonJS(function(exports) {
  function stringifyNumber({ format, minFractionDigits, tag, value }) {
    if (typeof value === "bigint")
      return String(value);
    const num = typeof value === "number" ? value : Number(value);
    if (!isFinite(num))
      return isNaN(num) ? ".nan" : num < 0 ? "-.inf" : ".inf";
    let n = Object.is(value, -0) ? "-0" : JSON.stringify(value);
    if (!format && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n) && !n.includes("e")) {
      let i = n.indexOf(".");
      if (i < 0) {
        i = n.length;
        n += ".";
      }
      let d = minFractionDigits - (n.length - i - 1);
      while (d-- > 0)
        n += "0";
    }
    return n;
  }
  exports.stringifyNumber = stringifyNumber;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/core/float.js
var require_float = __commonJS(function(exports) {
  var Scalar = require_Scalar();
  var stringifyNumber = require_stringifyNumber();
  var floatNaN = {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
    resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
    stringify: stringifyNumber.stringifyNumber
  };
  var floatExp = {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    format: "EXP",
    test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
    resolve: (str) => parseFloat(str),
    stringify(node) {
      const num = Number(node.value);
      return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
    }
  };
  var float = {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
    resolve(str) {
      const node = new Scalar.Scalar(parseFloat(str));
      const dot = str.indexOf(".");
      if (dot !== -1 && str[str.length - 1] === "0")
        node.minFractionDigits = str.length - dot - 1;
      return node;
    },
    stringify: stringifyNumber.stringifyNumber
  };
  exports.float = float;
  exports.floatExp = floatExp;
  exports.floatNaN = floatNaN;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/core/int.js
var require_int = __commonJS(function(exports) {
  var stringifyNumber = require_stringifyNumber();
  var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
  var intResolve = (str, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str.substring(offset), radix);
  function intStringify(node, radix, prefix) {
    const { value } = node;
    if (intIdentify(value) && value >= 0)
      return prefix + value.toString(radix);
    return stringifyNumber.stringifyNumber(node);
  }
  var intOct = {
    identify: (value) => intIdentify(value) && value >= 0,
    default: true,
    tag: "tag:yaml.org,2002:int",
    format: "OCT",
    test: /^0o[0-7]+$/,
    resolve: (str, _onError, opt) => intResolve(str, 2, 8, opt),
    stringify: (node) => intStringify(node, 8, "0o")
  };
  var int = {
    identify: intIdentify,
    default: true,
    tag: "tag:yaml.org,2002:int",
    test: /^[-+]?[0-9]+$/,
    resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
    stringify: stringifyNumber.stringifyNumber
  };
  var intHex = {
    identify: (value) => intIdentify(value) && value >= 0,
    default: true,
    tag: "tag:yaml.org,2002:int",
    format: "HEX",
    test: /^0x[0-9a-fA-F]+$/,
    resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
    stringify: (node) => intStringify(node, 16, "0x")
  };
  exports.int = int;
  exports.intHex = intHex;
  exports.intOct = intOct;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/core/schema.js
var require_schema = __commonJS(function(exports) {
  var map = require_map();
  var _null = require_null();
  var seq = require_seq();
  var string = require_string();
  var bool = require_bool();
  var float = require_float();
  var int = require_int();
  var schema = [
    map.map,
    seq.seq,
    string.string,
    _null.nullTag,
    bool.boolTag,
    int.intOct,
    int.int,
    int.intHex,
    float.floatNaN,
    float.floatExp,
    float.float
  ];
  exports.schema = schema;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/json/schema.js
var require_schema2 = __commonJS(function(exports) {
  var Scalar = require_Scalar();
  var map = require_map();
  var seq = require_seq();
  function intIdentify(value) {
    return typeof value === "bigint" || Number.isInteger(value);
  }
  var stringifyJSON = ({ value }) => JSON.stringify(value);
  var jsonScalars = [
    {
      identify: (value) => typeof value === "string",
      default: true,
      tag: "tag:yaml.org,2002:str",
      resolve: (str) => str,
      stringify: stringifyJSON
    },
    {
      identify: (value) => value == null,
      createNode: () => new Scalar.Scalar(null),
      default: true,
      tag: "tag:yaml.org,2002:null",
      test: /^null$/,
      resolve: () => null,
      stringify: stringifyJSON
    },
    {
      identify: (value) => typeof value === "boolean",
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^true$|^false$/,
      resolve: (str) => str === "true",
      stringify: stringifyJSON
    },
    {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^-?(?:0|[1-9][0-9]*)$/,
      resolve: (str, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str, 10),
      stringify: ({ value }) => intIdentify(value) ? value.toString() : JSON.stringify(value)
    },
    {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
      resolve: (str) => parseFloat(str),
      stringify: stringifyJSON
    }
  ];
  var jsonError = {
    default: true,
    tag: "",
    test: /^/,
    resolve(str, onError) {
      onError(`Unresolved plain scalar ${JSON.stringify(str)}`);
      return str;
    }
  };
  var schema = [map.map, seq.seq].concat(jsonScalars, jsonError);
  exports.schema = schema;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/binary.js
var require_binary = __commonJS(function(exports) {
  var node_buffer = __require("buffer");
  var Scalar = require_Scalar();
  var stringifyString = require_stringifyString();
  var binary = {
    identify: (value) => value instanceof Uint8Array,
    default: false,
    tag: "tag:yaml.org,2002:binary",
    resolve(src, onError) {
      if (typeof node_buffer.Buffer === "function") {
        return node_buffer.Buffer.from(src, "base64");
      } else if (typeof atob === "function") {
        const str = atob(src.replace(/[\n\r]/g, ""));
        const buffer = new Uint8Array(str.length);
        for (let i = 0;i < str.length; ++i)
          buffer[i] = str.charCodeAt(i);
        return buffer;
      } else {
        onError("This environment does not support reading binary tags; either Buffer or atob is required");
        return src;
      }
    },
    stringify({ comment, type, value }, ctx, onComment, onChompKeep) {
      if (!value)
        return "";
      const buf = value;
      let str;
      if (typeof node_buffer.Buffer === "function") {
        str = buf instanceof node_buffer.Buffer ? buf.toString("base64") : node_buffer.Buffer.from(buf.buffer).toString("base64");
      } else if (typeof btoa === "function") {
        let s = "";
        for (let i = 0;i < buf.length; ++i)
          s += String.fromCharCode(buf[i]);
        str = btoa(s);
      } else {
        throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
      }
      type ?? (type = Scalar.Scalar.BLOCK_LITERAL);
      if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
        const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
        const n = Math.ceil(str.length / lineWidth);
        const lines = new Array(n);
        for (let i = 0, o = 0;i < n; ++i, o += lineWidth) {
          lines[i] = str.substr(o, lineWidth);
        }
        str = lines.join(type === Scalar.Scalar.BLOCK_LITERAL ? `
` : " ");
      }
      return stringifyString.stringifyString({ comment, type, value: str }, ctx, onComment, onChompKeep);
    }
  };
  exports.binary = binary;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/pairs.js
var require_pairs = __commonJS(function(exports) {
  var identity = require_identity();
  var Pair = require_Pair();
  var Scalar = require_Scalar();
  var YAMLSeq = require_YAMLSeq();
  function resolvePairs(seq, onError) {
    if (identity.isSeq(seq)) {
      for (let i = 0;i < seq.items.length; ++i) {
        let item = seq.items[i];
        if (identity.isPair(item))
          continue;
        else if (identity.isMap(item)) {
          if (item.items.length > 1)
            onError("Each pair must have its own sequence indicator");
          const pair = item.items[0] || new Pair.Pair(new Scalar.Scalar(null));
          if (item.commentBefore)
            pair.key.commentBefore = pair.key.commentBefore ? `${item.commentBefore}
${pair.key.commentBefore}` : item.commentBefore;
          if (item.comment) {
            const cn = pair.value ?? pair.key;
            cn.comment = cn.comment ? `${item.comment}
${cn.comment}` : item.comment;
          }
          item = pair;
        }
        seq.items[i] = identity.isPair(item) ? item : new Pair.Pair(item);
      }
    } else
      onError("Expected a sequence for this tag");
    return seq;
  }
  function createPairs(schema, iterable, ctx) {
    const { replacer } = ctx;
    const pairs = new YAMLSeq.YAMLSeq(schema);
    pairs.tag = "tag:yaml.org,2002:pairs";
    let i = 0;
    if (iterable && Symbol.iterator in Object(iterable))
      for (let it of iterable) {
        if (typeof replacer === "function")
          it = replacer.call(iterable, String(i++), it);
        let key, value;
        if (Array.isArray(it)) {
          if (it.length === 2) {
            key = it[0];
            value = it[1];
          } else
            throw new TypeError(`Expected [key, value] tuple: ${it}`);
        } else if (it && it instanceof Object) {
          const keys = Object.keys(it);
          if (keys.length === 1) {
            key = keys[0];
            value = it[key];
          } else {
            throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
          }
        } else {
          key = it;
        }
        pairs.items.push(Pair.createPair(key, value, ctx));
      }
    return pairs;
  }
  var pairs = {
    collection: "seq",
    default: false,
    tag: "tag:yaml.org,2002:pairs",
    resolve: resolvePairs,
    createNode: createPairs
  };
  exports.createPairs = createPairs;
  exports.pairs = pairs;
  exports.resolvePairs = resolvePairs;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/omap.js
var require_omap = __commonJS(function(exports) {
  var identity = require_identity();
  var toJS = require_toJS();
  var YAMLMap = require_YAMLMap();
  var YAMLSeq = require_YAMLSeq();
  var pairs = require_pairs();

  class YAMLOMap extends YAMLSeq.YAMLSeq {
    constructor() {
      super();
      this.add = YAMLMap.YAMLMap.prototype.add.bind(this);
      this.delete = YAMLMap.YAMLMap.prototype.delete.bind(this);
      this.get = YAMLMap.YAMLMap.prototype.get.bind(this);
      this.has = YAMLMap.YAMLMap.prototype.has.bind(this);
      this.set = YAMLMap.YAMLMap.prototype.set.bind(this);
      this.tag = YAMLOMap.tag;
    }
    toJSON(_, ctx) {
      if (!ctx)
        return super.toJSON(_);
      const map = new Map;
      if (ctx?.onCreate)
        ctx.onCreate(map);
      for (const pair of this.items) {
        let key, value;
        if (identity.isPair(pair)) {
          key = toJS.toJS(pair.key, "", ctx);
          value = toJS.toJS(pair.value, key, ctx);
        } else {
          key = toJS.toJS(pair, "", ctx);
        }
        if (map.has(key))
          throw new Error("Ordered maps must not include duplicate keys");
        map.set(key, value);
      }
      return map;
    }
    static from(schema, iterable, ctx) {
      const pairs$1 = pairs.createPairs(schema, iterable, ctx);
      const omap = new this;
      omap.items = pairs$1.items;
      return omap;
    }
  }
  YAMLOMap.tag = "tag:yaml.org,2002:omap";
  var omap = {
    collection: "seq",
    identify: (value) => value instanceof Map,
    nodeClass: YAMLOMap,
    default: false,
    tag: "tag:yaml.org,2002:omap",
    resolve(seq, onError) {
      const pairs$1 = pairs.resolvePairs(seq, onError);
      const seenKeys = [];
      for (const { key } of pairs$1.items) {
        if (identity.isScalar(key)) {
          if (seenKeys.includes(key.value)) {
            onError(`Ordered maps must not include duplicate keys: ${key.value}`);
          } else {
            seenKeys.push(key.value);
          }
        }
      }
      return Object.assign(new YAMLOMap, pairs$1);
    },
    createNode: (schema, iterable, ctx) => YAMLOMap.from(schema, iterable, ctx)
  };
  exports.YAMLOMap = YAMLOMap;
  exports.omap = omap;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/bool.js
var require_bool2 = __commonJS(function(exports) {
  var Scalar = require_Scalar();
  function boolStringify({ value, source }, ctx) {
    const boolObj = value ? trueTag : falseTag;
    if (source && boolObj.test.test(source))
      return source;
    return value ? ctx.options.trueStr : ctx.options.falseStr;
  }
  var trueTag = {
    identify: (value) => value === true,
    default: true,
    tag: "tag:yaml.org,2002:bool",
    test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
    resolve: () => new Scalar.Scalar(true),
    stringify: boolStringify
  };
  var falseTag = {
    identify: (value) => value === false,
    default: true,
    tag: "tag:yaml.org,2002:bool",
    test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
    resolve: () => new Scalar.Scalar(false),
    stringify: boolStringify
  };
  exports.falseTag = falseTag;
  exports.trueTag = trueTag;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/float.js
var require_float2 = __commonJS(function(exports) {
  var Scalar = require_Scalar();
  var stringifyNumber = require_stringifyNumber();
  var floatNaN = {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
    resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
    stringify: stringifyNumber.stringifyNumber
  };
  var floatExp = {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    format: "EXP",
    test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
    resolve: (str) => parseFloat(str.replace(/_/g, "")),
    stringify(node) {
      const num = Number(node.value);
      return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
    }
  };
  var float = {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
    resolve(str) {
      const node = new Scalar.Scalar(parseFloat(str.replace(/_/g, "")));
      const dot = str.indexOf(".");
      if (dot !== -1) {
        const f = str.substring(dot + 1).replace(/_/g, "");
        if (f[f.length - 1] === "0")
          node.minFractionDigits = f.length;
      }
      return node;
    },
    stringify: stringifyNumber.stringifyNumber
  };
  exports.float = float;
  exports.floatExp = floatExp;
  exports.floatNaN = floatNaN;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/int.js
var require_int2 = __commonJS(function(exports) {
  var stringifyNumber = require_stringifyNumber();
  var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
  function intResolve(str, offset, radix, { intAsBigInt }) {
    const sign = str[0];
    if (sign === "-" || sign === "+")
      offset += 1;
    str = str.substring(offset).replace(/_/g, "");
    if (intAsBigInt) {
      switch (radix) {
        case 2:
          str = `0b${str}`;
          break;
        case 8:
          str = `0o${str}`;
          break;
        case 16:
          str = `0x${str}`;
          break;
      }
      const n = BigInt(str);
      return sign === "-" ? BigInt(-1) * n : n;
    }
    const n = parseInt(str, radix);
    return sign === "-" ? -1 * n : n;
  }
  function intStringify(node, radix, prefix) {
    const { value } = node;
    if (intIdentify(value)) {
      const str = value.toString(radix);
      return value < 0 ? "-" + prefix + str.substr(1) : prefix + str;
    }
    return stringifyNumber.stringifyNumber(node);
  }
  var intBin = {
    identify: intIdentify,
    default: true,
    tag: "tag:yaml.org,2002:int",
    format: "BIN",
    test: /^[-+]?0b[0-1_]+$/,
    resolve: (str, _onError, opt) => intResolve(str, 2, 2, opt),
    stringify: (node) => intStringify(node, 2, "0b")
  };
  var intOct = {
    identify: intIdentify,
    default: true,
    tag: "tag:yaml.org,2002:int",
    format: "OCT",
    test: /^[-+]?0[0-7_]+$/,
    resolve: (str, _onError, opt) => intResolve(str, 1, 8, opt),
    stringify: (node) => intStringify(node, 8, "0")
  };
  var int = {
    identify: intIdentify,
    default: true,
    tag: "tag:yaml.org,2002:int",
    test: /^[-+]?[0-9][0-9_]*$/,
    resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
    stringify: stringifyNumber.stringifyNumber
  };
  var intHex = {
    identify: intIdentify,
    default: true,
    tag: "tag:yaml.org,2002:int",
    format: "HEX",
    test: /^[-+]?0x[0-9a-fA-F_]+$/,
    resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
    stringify: (node) => intStringify(node, 16, "0x")
  };
  exports.int = int;
  exports.intBin = intBin;
  exports.intHex = intHex;
  exports.intOct = intOct;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/set.js
var require_set = __commonJS(function(exports) {
  var identity = require_identity();
  var Pair = require_Pair();
  var YAMLMap = require_YAMLMap();

  class YAMLSet extends YAMLMap.YAMLMap {
    constructor(schema) {
      super(schema);
      this.tag = YAMLSet.tag;
    }
    add(key) {
      let pair;
      if (identity.isPair(key))
        pair = key;
      else if (key && typeof key === "object" && "key" in key && "value" in key && key.value === null)
        pair = new Pair.Pair(key.key, null);
      else
        pair = new Pair.Pair(key, null);
      const prev = YAMLMap.findPair(this.items, pair.key);
      if (!prev)
        this.items.push(pair);
    }
    get(key, keepPair) {
      const pair = YAMLMap.findPair(this.items, key);
      return !keepPair && identity.isPair(pair) ? identity.isScalar(pair.key) ? pair.key.value : pair.key : pair;
    }
    set(key, value) {
      if (typeof value !== "boolean")
        throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
      const prev = YAMLMap.findPair(this.items, key);
      if (prev && !value) {
        this.items.splice(this.items.indexOf(prev), 1);
      } else if (!prev && value) {
        this.items.push(new Pair.Pair(key));
      }
    }
    toJSON(_, ctx) {
      return super.toJSON(_, ctx, Set);
    }
    toString(ctx, onComment, onChompKeep) {
      if (!ctx)
        return JSON.stringify(this);
      if (this.hasAllNullValues(true))
        return super.toString(Object.assign({}, ctx, { allNullValues: true }), onComment, onChompKeep);
      else
        throw new Error("Set items must all have null values");
    }
    static from(schema, iterable, ctx) {
      const { replacer } = ctx;
      const set = new this(schema);
      if (iterable && Symbol.iterator in Object(iterable))
        for (let value of iterable) {
          if (typeof replacer === "function")
            value = replacer.call(iterable, value, value);
          set.items.push(Pair.createPair(value, null, ctx));
        }
      return set;
    }
  }
  YAMLSet.tag = "tag:yaml.org,2002:set";
  var set = {
    collection: "map",
    identify: (value) => value instanceof Set,
    nodeClass: YAMLSet,
    default: false,
    tag: "tag:yaml.org,2002:set",
    createNode: (schema, iterable, ctx) => YAMLSet.from(schema, iterable, ctx),
    resolve(map, onError) {
      if (identity.isMap(map)) {
        if (map.hasAllNullValues(true))
          return Object.assign(new YAMLSet, map);
        else
          onError("Set items must all have null values");
      } else
        onError("Expected a mapping for this tag");
      return map;
    }
  };
  exports.YAMLSet = YAMLSet;
  exports.set = set;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/timestamp.js
var require_timestamp = __commonJS(function(exports) {
  var stringifyNumber = require_stringifyNumber();
  function parseSexagesimal(str, asBigInt) {
    const sign = str[0];
    const parts = sign === "-" || sign === "+" ? str.substring(1) : str;
    const num = (n) => asBigInt ? BigInt(n) : Number(n);
    const res = parts.replace(/_/g, "").split(":").reduce((res, p) => res * num(60) + num(p), num(0));
    return sign === "-" ? num(-1) * res : res;
  }
  function stringifySexagesimal(node) {
    let { value } = node;
    let num = (n) => n;
    if (typeof value === "bigint")
      num = (n) => BigInt(n);
    else if (isNaN(value) || !isFinite(value))
      return stringifyNumber.stringifyNumber(node);
    let sign = "";
    if (value < 0) {
      sign = "-";
      value *= num(-1);
    }
    const _60 = num(60);
    const parts = [value % _60];
    if (value < 60) {
      parts.unshift(0);
    } else {
      value = (value - parts[0]) / _60;
      parts.unshift(value % _60);
      if (value >= 60) {
        value = (value - parts[0]) / _60;
        parts.unshift(value);
      }
    }
    return sign + parts.map((n) => String(n).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
  }
  var intTime = {
    identify: (value) => typeof value === "bigint" || Number.isInteger(value),
    default: true,
    tag: "tag:yaml.org,2002:int",
    format: "TIME",
    test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
    resolve: (str, _onError, { intAsBigInt }) => parseSexagesimal(str, intAsBigInt),
    stringify: stringifySexagesimal
  };
  var floatTime = {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    format: "TIME",
    test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
    resolve: (str) => parseSexagesimal(str, false),
    stringify: stringifySexagesimal
  };
  var timestamp = {
    identify: (value) => value instanceof Date,
    default: true,
    tag: "tag:yaml.org,2002:timestamp",
    test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})" + "(?:" + "(?:t|T|[ \\t]+)" + "([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)" + "(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?" + ")?$"),
    resolve(str) {
      const match = str.match(timestamp.test);
      if (!match)
        throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
      const [, year, month, day, hour, minute, second] = match.map(Number);
      const millisec = match[7] ? Number((match[7] + "00").substr(1, 3)) : 0;
      let date = Date.UTC(year, month - 1, day, hour || 0, minute || 0, second || 0, millisec);
      const tz = match[8];
      if (tz && tz !== "Z") {
        let d = parseSexagesimal(tz, false);
        if (Math.abs(d) < 30)
          d *= 60;
        date -= 60000 * d;
      }
      return new Date(date);
    },
    stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
  };
  exports.floatTime = floatTime;
  exports.intTime = intTime;
  exports.timestamp = timestamp;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/yaml-1.1/schema.js
var require_schema3 = __commonJS(function(exports) {
  var map = require_map();
  var _null = require_null();
  var seq = require_seq();
  var string = require_string();
  var binary = require_binary();
  var bool = require_bool2();
  var float = require_float2();
  var int = require_int2();
  var merge = require_merge();
  var omap = require_omap();
  var pairs = require_pairs();
  var set = require_set();
  var timestamp = require_timestamp();
  var schema = [
    map.map,
    seq.seq,
    string.string,
    _null.nullTag,
    bool.trueTag,
    bool.falseTag,
    int.intBin,
    int.intOct,
    int.int,
    int.intHex,
    float.floatNaN,
    float.floatExp,
    float.float,
    binary.binary,
    merge.merge,
    omap.omap,
    pairs.pairs,
    set.set,
    timestamp.intTime,
    timestamp.floatTime,
    timestamp.timestamp
  ];
  exports.schema = schema;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/tags.js
var require_tags = __commonJS(function(exports) {
  var map = require_map();
  var _null = require_null();
  var seq = require_seq();
  var string = require_string();
  var bool = require_bool();
  var float = require_float();
  var int = require_int();
  var schema = require_schema();
  var schema$1 = require_schema2();
  var binary = require_binary();
  var merge = require_merge();
  var omap = require_omap();
  var pairs = require_pairs();
  var schema$2 = require_schema3();
  var set = require_set();
  var timestamp = require_timestamp();
  var schemas = new Map([
    ["core", schema.schema],
    ["failsafe", [map.map, seq.seq, string.string]],
    ["json", schema$1.schema],
    ["yaml11", schema$2.schema],
    ["yaml-1.1", schema$2.schema]
  ]);
  var tagsByName = {
    binary: binary.binary,
    bool: bool.boolTag,
    float: float.float,
    floatExp: float.floatExp,
    floatNaN: float.floatNaN,
    floatTime: timestamp.floatTime,
    int: int.int,
    intHex: int.intHex,
    intOct: int.intOct,
    intTime: timestamp.intTime,
    map: map.map,
    merge: merge.merge,
    null: _null.nullTag,
    omap: omap.omap,
    pairs: pairs.pairs,
    seq: seq.seq,
    set: set.set,
    timestamp: timestamp.timestamp
  };
  var coreKnownTags = {
    "tag:yaml.org,2002:binary": binary.binary,
    "tag:yaml.org,2002:merge": merge.merge,
    "tag:yaml.org,2002:omap": omap.omap,
    "tag:yaml.org,2002:pairs": pairs.pairs,
    "tag:yaml.org,2002:set": set.set,
    "tag:yaml.org,2002:timestamp": timestamp.timestamp
  };
  function getTags(customTags, schemaName, addMergeTag) {
    const schemaTags = schemas.get(schemaName);
    if (schemaTags && !customTags) {
      return addMergeTag && !schemaTags.includes(merge.merge) ? schemaTags.concat(merge.merge) : schemaTags.slice();
    }
    let tags = schemaTags;
    if (!tags) {
      if (Array.isArray(customTags))
        tags = [];
      else {
        const keys = Array.from(schemas.keys()).filter((key) => key !== "yaml11").map((key) => JSON.stringify(key)).join(", ");
        throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
      }
    }
    if (Array.isArray(customTags)) {
      for (const tag of customTags)
        tags = tags.concat(tag);
    } else if (typeof customTags === "function") {
      tags = customTags(tags.slice());
    }
    if (addMergeTag)
      tags = tags.concat(merge.merge);
    return tags.reduce((tags, tag) => {
      const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
      if (!tagObj) {
        const tagName = JSON.stringify(tag);
        const keys = Object.keys(tagsByName).map((key) => JSON.stringify(key)).join(", ");
        throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
      }
      if (!tags.includes(tagObj))
        tags.push(tagObj);
      return tags;
    }, []);
  }
  exports.coreKnownTags = coreKnownTags;
  exports.getTags = getTags;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/schema/Schema.js
var require_Schema = __commonJS(function(exports) {
  var identity = require_identity();
  var map = require_map();
  var seq = require_seq();
  var string = require_string();
  var tags = require_tags();
  var sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;

  class Schema {
    constructor({ compat, customTags, merge, resolveKnownTags, schema, sortMapEntries, toStringDefaults }) {
      this.compat = Array.isArray(compat) ? tags.getTags(compat, "compat") : compat ? tags.getTags(null, compat) : null;
      this.name = typeof schema === "string" && schema || "core";
      this.knownTags = resolveKnownTags ? tags.coreKnownTags : {};
      this.tags = tags.getTags(customTags, this.name, merge);
      this.toStringOptions = toStringDefaults ?? null;
      Object.defineProperty(this, identity.MAP, { value: map.map });
      Object.defineProperty(this, identity.SCALAR, { value: string.string });
      Object.defineProperty(this, identity.SEQ, { value: seq.seq });
      this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
    }
    clone() {
      const copy = Object.create(Schema.prototype, Object.getOwnPropertyDescriptors(this));
      copy.tags = this.tags.slice();
      return copy;
    }
  }
  exports.Schema = Schema;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/stringify/stringifyDocument.js
var require_stringifyDocument = __commonJS(function(exports) {
  var identity = require_identity();
  var stringify = require_stringify();
  var stringifyComment = require_stringifyComment();
  function stringifyDocument(doc, options) {
    const lines = [];
    let hasDirectives = options.directives === true;
    if (options.directives !== false && doc.directives) {
      const dir = doc.directives.toString(doc);
      if (dir) {
        lines.push(dir);
        hasDirectives = true;
      } else if (doc.directives.docStart)
        hasDirectives = true;
    }
    if (hasDirectives)
      lines.push("---");
    const ctx = stringify.createStringifyContext(doc, options);
    const { commentString } = ctx.options;
    if (doc.commentBefore) {
      if (lines.length !== 1)
        lines.unshift("");
      const cs = commentString(doc.commentBefore);
      lines.unshift(stringifyComment.indentComment(cs, ""));
    }
    let chompKeep = false;
    let contentComment = null;
    if (doc.contents) {
      if (identity.isNode(doc.contents)) {
        if (doc.contents.spaceBefore && hasDirectives)
          lines.push("");
        if (doc.contents.commentBefore) {
          const cs = commentString(doc.contents.commentBefore);
          lines.push(stringifyComment.indentComment(cs, ""));
        }
        ctx.forceBlockIndent = !!doc.comment;
        contentComment = doc.contents.comment;
      }
      const onChompKeep = contentComment ? undefined : () => chompKeep = true;
      let body = stringify.stringify(doc.contents, ctx, () => contentComment = null, onChompKeep);
      if (contentComment)
        body += stringifyComment.lineComment(body, "", commentString(contentComment));
      if ((body[0] === "|" || body[0] === ">") && lines[lines.length - 1] === "---") {
        lines[lines.length - 1] = `--- ${body}`;
      } else
        lines.push(body);
    } else {
      lines.push(stringify.stringify(doc.contents, ctx));
    }
    if (doc.directives?.docEnd) {
      if (doc.comment) {
        const cs = commentString(doc.comment);
        if (cs.includes(`
`)) {
          lines.push("...");
          lines.push(stringifyComment.indentComment(cs, ""));
        } else {
          lines.push(`... ${cs}`);
        }
      } else {
        lines.push("...");
      }
    } else {
      let dc = doc.comment;
      if (dc && chompKeep)
        dc = dc.replace(/^\n+/, "");
      if (dc) {
        if ((!chompKeep || contentComment) && lines[lines.length - 1] !== "")
          lines.push("");
        lines.push(stringifyComment.indentComment(commentString(dc), ""));
      }
    }
    return lines.join(`
`) + `
`;
  }
  exports.stringifyDocument = stringifyDocument;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/doc/Document.js
var require_Document = __commonJS(function(exports) {
  var Alias = require_Alias();
  var Collection = require_Collection();
  var identity = require_identity();
  var Pair = require_Pair();
  var toJS = require_toJS();
  var Schema = require_Schema();
  var stringifyDocument = require_stringifyDocument();
  var anchors = require_anchors();
  var applyReviver = require_applyReviver();
  var createNode = require_createNode();
  var directives = require_directives();

  class Document {
    constructor(value, replacer, options) {
      this.commentBefore = null;
      this.comment = null;
      this.errors = [];
      this.warnings = [];
      Object.defineProperty(this, identity.NODE_TYPE, { value: identity.DOC });
      let _replacer = null;
      if (typeof replacer === "function" || Array.isArray(replacer)) {
        _replacer = replacer;
      } else if (options === undefined && replacer) {
        options = replacer;
        replacer = undefined;
      }
      const opt = Object.assign({
        intAsBigInt: false,
        keepSourceTokens: false,
        logLevel: "warn",
        prettyErrors: true,
        strict: true,
        stringKeys: false,
        uniqueKeys: true,
        version: "1.2"
      }, options);
      this.options = opt;
      let { version } = opt;
      if (options?._directives) {
        this.directives = options._directives.atDocument();
        if (this.directives.yaml.explicit)
          version = this.directives.yaml.version;
      } else
        this.directives = new directives.Directives({ version });
      this.setSchema(version, options);
      this.contents = value === undefined ? null : this.createNode(value, _replacer, options);
    }
    clone() {
      const copy = Object.create(Document.prototype, {
        [identity.NODE_TYPE]: { value: identity.DOC }
      });
      copy.commentBefore = this.commentBefore;
      copy.comment = this.comment;
      copy.errors = this.errors.slice();
      copy.warnings = this.warnings.slice();
      copy.options = Object.assign({}, this.options);
      if (this.directives)
        copy.directives = this.directives.clone();
      copy.schema = this.schema.clone();
      copy.contents = identity.isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
      if (this.range)
        copy.range = this.range.slice();
      return copy;
    }
    add(value) {
      if (assertCollection(this.contents))
        this.contents.add(value);
    }
    addIn(path, value) {
      if (assertCollection(this.contents))
        this.contents.addIn(path, value);
    }
    createAlias(node, name) {
      if (!node.anchor) {
        const prev = anchors.anchorNames(this);
        node.anchor = !name || prev.has(name) ? anchors.findNewAnchor(name || "a", prev) : name;
      }
      return new Alias.Alias(node.anchor);
    }
    createNode(value, replacer, options) {
      let _replacer = undefined;
      if (typeof replacer === "function") {
        value = replacer.call({ "": value }, "", value);
        _replacer = replacer;
      } else if (Array.isArray(replacer)) {
        const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
        const asStr = replacer.filter(keyToStr).map(String);
        if (asStr.length > 0)
          replacer = replacer.concat(asStr);
        _replacer = replacer;
      } else if (options === undefined && replacer) {
        options = replacer;
        replacer = undefined;
      }
      const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options ?? {};
      const { onAnchor, setAnchors, sourceObjects } = anchors.createNodeAnchors(this, anchorPrefix || "a");
      const ctx = {
        aliasDuplicateObjects: aliasDuplicateObjects ?? true,
        keepUndefined: keepUndefined ?? false,
        onAnchor,
        onTagObj,
        replacer: _replacer,
        schema: this.schema,
        sourceObjects
      };
      const node = createNode.createNode(value, tag, ctx);
      if (flow && identity.isCollection(node))
        node.flow = true;
      setAnchors();
      return node;
    }
    createPair(key, value, options = {}) {
      const k = this.createNode(key, null, options);
      const v = this.createNode(value, null, options);
      return new Pair.Pair(k, v);
    }
    delete(key) {
      return assertCollection(this.contents) ? this.contents.delete(key) : false;
    }
    deleteIn(path) {
      if (Collection.isEmptyPath(path)) {
        if (this.contents == null)
          return false;
        this.contents = null;
        return true;
      }
      return assertCollection(this.contents) ? this.contents.deleteIn(path) : false;
    }
    get(key, keepScalar) {
      return identity.isCollection(this.contents) ? this.contents.get(key, keepScalar) : undefined;
    }
    getIn(path, keepScalar) {
      if (Collection.isEmptyPath(path))
        return !keepScalar && identity.isScalar(this.contents) ? this.contents.value : this.contents;
      return identity.isCollection(this.contents) ? this.contents.getIn(path, keepScalar) : undefined;
    }
    has(key) {
      return identity.isCollection(this.contents) ? this.contents.has(key) : false;
    }
    hasIn(path) {
      if (Collection.isEmptyPath(path))
        return this.contents !== undefined;
      return identity.isCollection(this.contents) ? this.contents.hasIn(path) : false;
    }
    set(key, value) {
      if (this.contents == null) {
        this.contents = Collection.collectionFromPath(this.schema, [key], value);
      } else if (assertCollection(this.contents)) {
        this.contents.set(key, value);
      }
    }
    setIn(path, value) {
      if (Collection.isEmptyPath(path)) {
        this.contents = value;
      } else if (this.contents == null) {
        this.contents = Collection.collectionFromPath(this.schema, Array.from(path), value);
      } else if (assertCollection(this.contents)) {
        this.contents.setIn(path, value);
      }
    }
    setSchema(version, options = {}) {
      if (typeof version === "number")
        version = String(version);
      let opt;
      switch (version) {
        case "1.1":
          if (this.directives)
            this.directives.yaml.version = "1.1";
          else
            this.directives = new directives.Directives({ version: "1.1" });
          opt = { resolveKnownTags: false, schema: "yaml-1.1" };
          break;
        case "1.2":
        case "next":
          if (this.directives)
            this.directives.yaml.version = version;
          else
            this.directives = new directives.Directives({ version });
          opt = { resolveKnownTags: true, schema: "core" };
          break;
        case null:
          if (this.directives)
            delete this.directives;
          opt = null;
          break;
        default: {
          const sv = JSON.stringify(version);
          throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
        }
      }
      if (options.schema instanceof Object)
        this.schema = options.schema;
      else if (opt)
        this.schema = new Schema.Schema(Object.assign(opt, options));
      else
        throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
    }
    toJS({ json, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
      const ctx = {
        anchors: new Map,
        doc: this,
        keep: !json,
        mapAsMap: mapAsMap === true,
        mapKeyWarned: false,
        maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
      };
      const res = toJS.toJS(this.contents, jsonArg ?? "", ctx);
      if (typeof onAnchor === "function")
        for (const { count, res } of ctx.anchors.values())
          onAnchor(res, count);
      return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
    }
    toJSON(jsonArg, onAnchor) {
      return this.toJS({ json: true, jsonArg, mapAsMap: false, onAnchor });
    }
    toString(options = {}) {
      if (this.errors.length > 0)
        throw new Error("Document with errors cannot be stringified");
      if ("indent" in options && (!Number.isInteger(options.indent) || Number(options.indent) <= 0)) {
        const s = JSON.stringify(options.indent);
        throw new Error(`"indent" option must be a positive integer, not ${s}`);
      }
      return stringifyDocument.stringifyDocument(this, options);
    }
  }
  function assertCollection(contents) {
    if (identity.isCollection(contents))
      return true;
    throw new Error("Expected a YAML collection as document contents");
  }
  exports.Document = Document;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/errors.js
var require_errors = __commonJS(function(exports) {
  class YAMLError extends Error {
    constructor(name, pos, code, message) {
      super();
      this.name = name;
      this.code = code;
      this.message = message;
      this.pos = pos;
    }
  }

  class YAMLParseError extends YAMLError {
    constructor(pos, code, message) {
      super("YAMLParseError", pos, code, message);
    }
  }

  class YAMLWarning extends YAMLError {
    constructor(pos, code, message) {
      super("YAMLWarning", pos, code, message);
    }
  }
  var prettifyError = (src, lc) => (error) => {
    if (error.pos[0] === -1)
      return;
    error.linePos = error.pos.map((pos) => lc.linePos(pos));
    const { line, col } = error.linePos[0];
    error.message += ` at line ${line}, column ${col}`;
    let ci = col - 1;
    let lineStr = src.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
    if (ci >= 60 && lineStr.length > 80) {
      const trimStart = Math.min(ci - 39, lineStr.length - 79);
      lineStr = "\u2026" + lineStr.substring(trimStart);
      ci -= trimStart - 1;
    }
    if (lineStr.length > 80)
      lineStr = lineStr.substring(0, 79) + "\u2026";
    if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
      let prev = src.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
      if (prev.length > 80)
        prev = prev.substring(0, 79) + `\u2026
`;
      lineStr = prev + lineStr;
    }
    if (/[^ ]/.test(lineStr)) {
      let count = 1;
      const end = error.linePos[1];
      if (end?.line === line && end.col > col) {
        count = Math.max(1, Math.min(end.col - col, 80 - ci));
      }
      const pointer = " ".repeat(ci) + "^".repeat(count);
      error.message += `:

${lineStr}
${pointer}
`;
    }
  };
  exports.YAMLError = YAMLError;
  exports.YAMLParseError = YAMLParseError;
  exports.YAMLWarning = YAMLWarning;
  exports.prettifyError = prettifyError;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-props.js
var require_resolve_props = __commonJS(function(exports) {
  function resolveProps(tokens, { flow, indicator, next, offset, onError, parentIndent, startOnNewline }) {
    let spaceBefore = false;
    let atNewline = startOnNewline;
    let hasSpace = startOnNewline;
    let comment = "";
    let commentSep = "";
    let hasNewline = false;
    let reqSpace = false;
    let tab = null;
    let anchor = null;
    let tag = null;
    let newlineAfterProp = null;
    let comma = null;
    let found = null;
    let start = null;
    for (const token of tokens) {
      if (reqSpace) {
        if (token.type !== "space" && token.type !== "newline" && token.type !== "comma")
          onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
        reqSpace = false;
      }
      if (tab) {
        if (atNewline && token.type !== "comment" && token.type !== "newline") {
          onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
        }
        tab = null;
      }
      switch (token.type) {
        case "space":
          if (!flow && (indicator !== "doc-start" || next?.type !== "flow-collection") && token.source.includes("\t")) {
            tab = token;
          }
          hasSpace = true;
          break;
        case "comment": {
          if (!hasSpace)
            onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
          const cb = token.source.substring(1) || " ";
          if (!comment)
            comment = cb;
          else
            comment += commentSep + cb;
          commentSep = "";
          atNewline = false;
          break;
        }
        case "newline":
          if (atNewline) {
            if (comment)
              comment += token.source;
            else if (!found || indicator !== "seq-item-ind")
              spaceBefore = true;
          } else
            commentSep += token.source;
          atNewline = true;
          hasNewline = true;
          if (anchor || tag)
            newlineAfterProp = token;
          hasSpace = true;
          break;
        case "anchor":
          if (anchor)
            onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
          if (token.source.endsWith(":"))
            onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
          anchor = token;
          start ?? (start = token.offset);
          atNewline = false;
          hasSpace = false;
          reqSpace = true;
          break;
        case "tag": {
          if (tag)
            onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
          tag = token;
          start ?? (start = token.offset);
          atNewline = false;
          hasSpace = false;
          reqSpace = true;
          break;
        }
        case indicator:
          if (anchor || tag)
            onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
          if (found)
            onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
          found = token;
          atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
          hasSpace = false;
          break;
        case "comma":
          if (flow) {
            if (comma)
              onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
            comma = token;
            atNewline = false;
            hasSpace = false;
            break;
          }
        default:
          onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
          atNewline = false;
          hasSpace = false;
      }
    }
    const last = tokens[tokens.length - 1];
    const end = last ? last.offset + last.source.length : offset;
    if (reqSpace && next && next.type !== "space" && next.type !== "newline" && next.type !== "comma" && (next.type !== "scalar" || next.source !== "")) {
      onError(next.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
    }
    if (tab && (atNewline && tab.indent <= parentIndent || next?.type === "block-map" || next?.type === "block-seq"))
      onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
    return {
      comma,
      found,
      spaceBefore,
      comment,
      hasNewline,
      anchor,
      tag,
      newlineAfterProp,
      end,
      start: start ?? end
    };
  }
  exports.resolveProps = resolveProps;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/util-contains-newline.js
var require_util_contains_newline = __commonJS(function(exports) {
  function containsNewline(key) {
    if (!key)
      return null;
    switch (key.type) {
      case "alias":
      case "scalar":
      case "double-quoted-scalar":
      case "single-quoted-scalar":
        if (key.source.includes(`
`))
          return true;
        if (key.end) {
          for (const st of key.end)
            if (st.type === "newline")
              return true;
        }
        return false;
      case "flow-collection":
        for (const it of key.items) {
          for (const st of it.start)
            if (st.type === "newline")
              return true;
          if (it.sep) {
            for (const st of it.sep)
              if (st.type === "newline")
                return true;
          }
          if (containsNewline(it.key) || containsNewline(it.value))
            return true;
        }
        return false;
      default:
        return true;
    }
  }
  exports.containsNewline = containsNewline;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/util-flow-indent-check.js
var require_util_flow_indent_check = __commonJS(function(exports) {
  var utilContainsNewline = require_util_contains_newline();
  function flowIndentCheck(indent, fc, onError) {
    if (fc?.type === "flow-collection") {
      const end = fc.end[0];
      if (end.indent === indent && (end.source === "]" || end.source === "}") && utilContainsNewline.containsNewline(fc)) {
        const msg = "Flow end indicator should be more indented than parent";
        onError(end, "BAD_INDENT", msg, true);
      }
    }
  }
  exports.flowIndentCheck = flowIndentCheck;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/util-map-includes.js
var require_util_map_includes = __commonJS(function(exports) {
  var identity = require_identity();
  function mapIncludes(ctx, items, search) {
    const { uniqueKeys } = ctx.options;
    if (uniqueKeys === false)
      return false;
    const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || identity.isScalar(a) && identity.isScalar(b) && a.value === b.value;
    return items.some((pair) => isEqual(pair.key, search));
  }
  exports.mapIncludes = mapIncludes;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-map.js
var require_resolve_block_map = __commonJS(function(exports) {
  var Pair = require_Pair();
  var YAMLMap = require_YAMLMap();
  var resolveProps = require_resolve_props();
  var utilContainsNewline = require_util_contains_newline();
  var utilFlowIndentCheck = require_util_flow_indent_check();
  var utilMapIncludes = require_util_map_includes();
  var startColMsg = "All mapping items must start at the same column";
  function resolveBlockMap({ composeNode, composeEmptyNode }, ctx, bm, onError, tag) {
    const NodeClass = tag?.nodeClass ?? YAMLMap.YAMLMap;
    const map = new NodeClass(ctx.schema);
    if (ctx.atRoot)
      ctx.atRoot = false;
    let offset = bm.offset;
    let commentEnd = null;
    for (const collItem of bm.items) {
      const { start, key, sep, value } = collItem;
      const keyProps = resolveProps.resolveProps(start, {
        indicator: "explicit-key-ind",
        next: key ?? sep?.[0],
        offset,
        onError,
        parentIndent: bm.indent,
        startOnNewline: true
      });
      const implicitKey = !keyProps.found;
      if (implicitKey) {
        if (key) {
          if (key.type === "block-seq")
            onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
          else if ("indent" in key && key.indent !== bm.indent)
            onError(offset, "BAD_INDENT", startColMsg);
        }
        if (!keyProps.anchor && !keyProps.tag && !sep) {
          commentEnd = keyProps.end;
          if (keyProps.comment) {
            if (map.comment)
              map.comment += `
` + keyProps.comment;
            else
              map.comment = keyProps.comment;
          }
          continue;
        }
        if (keyProps.newlineAfterProp || utilContainsNewline.containsNewline(key)) {
          onError(key ?? start[start.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
        }
      } else if (keyProps.found?.indent !== bm.indent) {
        onError(offset, "BAD_INDENT", startColMsg);
      }
      ctx.atKey = true;
      const keyStart = keyProps.end;
      const keyNode = key ? composeNode(ctx, key, keyProps, onError) : composeEmptyNode(ctx, keyStart, start, null, keyProps, onError);
      if (ctx.schema.compat)
        utilFlowIndentCheck.flowIndentCheck(bm.indent, key, onError);
      ctx.atKey = false;
      if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
        onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
      const valueProps = resolveProps.resolveProps(sep ?? [], {
        indicator: "map-value-ind",
        next: value,
        offset: keyNode.range[2],
        onError,
        parentIndent: bm.indent,
        startOnNewline: !key || key.type === "block-scalar"
      });
      offset = valueProps.end;
      if (valueProps.found) {
        if (implicitKey) {
          if (value?.type === "block-map" && !valueProps.hasNewline)
            onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
          if (ctx.options.strict && keyProps.start < valueProps.found.offset - 1024)
            onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
        }
        const valueNode = value ? composeNode(ctx, value, valueProps, onError) : composeEmptyNode(ctx, offset, sep, null, valueProps, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bm.indent, value, onError);
        offset = valueNode.range[2];
        const pair = new Pair.Pair(keyNode, valueNode);
        if (ctx.options.keepSourceTokens)
          pair.srcToken = collItem;
        map.items.push(pair);
      } else {
        if (implicitKey)
          onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
        if (valueProps.comment) {
          if (keyNode.comment)
            keyNode.comment += `
` + valueProps.comment;
          else
            keyNode.comment = valueProps.comment;
        }
        const pair = new Pair.Pair(keyNode);
        if (ctx.options.keepSourceTokens)
          pair.srcToken = collItem;
        map.items.push(pair);
      }
    }
    if (commentEnd && commentEnd < offset)
      onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
    map.range = [bm.offset, offset, commentEnd ?? offset];
    return map;
  }
  exports.resolveBlockMap = resolveBlockMap;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-seq.js
var require_resolve_block_seq = __commonJS(function(exports) {
  var YAMLSeq = require_YAMLSeq();
  var resolveProps = require_resolve_props();
  var utilFlowIndentCheck = require_util_flow_indent_check();
  function resolveBlockSeq({ composeNode, composeEmptyNode }, ctx, bs, onError, tag) {
    const NodeClass = tag?.nodeClass ?? YAMLSeq.YAMLSeq;
    const seq = new NodeClass(ctx.schema);
    if (ctx.atRoot)
      ctx.atRoot = false;
    if (ctx.atKey)
      ctx.atKey = false;
    let offset = bs.offset;
    let commentEnd = null;
    for (const { start, value } of bs.items) {
      const props = resolveProps.resolveProps(start, {
        indicator: "seq-item-ind",
        next: value,
        offset,
        onError,
        parentIndent: bs.indent,
        startOnNewline: true
      });
      if (!props.found) {
        if (props.anchor || props.tag || value) {
          if (value?.type === "block-seq")
            onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
          else
            onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
        } else {
          commentEnd = props.end;
          if (props.comment)
            seq.comment = props.comment;
          continue;
        }
      }
      const node = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start, null, props, onError);
      if (ctx.schema.compat)
        utilFlowIndentCheck.flowIndentCheck(bs.indent, value, onError);
      offset = node.range[2];
      seq.items.push(node);
    }
    seq.range = [bs.offset, offset, commentEnd ?? offset];
    return seq;
  }
  exports.resolveBlockSeq = resolveBlockSeq;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-end.js
var require_resolve_end = __commonJS(function(exports) {
  function resolveEnd(end, offset, reqSpace, onError) {
    let comment = "";
    if (end) {
      let hasSpace = false;
      let sep = "";
      for (const token of end) {
        const { source, type } = token;
        switch (type) {
          case "space":
            hasSpace = true;
            break;
          case "comment": {
            if (reqSpace && !hasSpace)
              onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
            const cb = source.substring(1) || " ";
            if (!comment)
              comment = cb;
            else
              comment += sep + cb;
            sep = "";
            break;
          }
          case "newline":
            if (comment)
              sep += source;
            hasSpace = true;
            break;
          default:
            onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
        }
        offset += source.length;
      }
    }
    return { comment, offset };
  }
  exports.resolveEnd = resolveEnd;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-flow-collection.js
var require_resolve_flow_collection = __commonJS(function(exports) {
  var identity = require_identity();
  var Pair = require_Pair();
  var YAMLMap = require_YAMLMap();
  var YAMLSeq = require_YAMLSeq();
  var resolveEnd = require_resolve_end();
  var resolveProps = require_resolve_props();
  var utilContainsNewline = require_util_contains_newline();
  var utilMapIncludes = require_util_map_includes();
  var blockMsg = "Block collections are not allowed within flow collections";
  var isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
  function resolveFlowCollection({ composeNode, composeEmptyNode }, ctx, fc, onError, tag) {
    const isMap = fc.start.source === "{";
    const fcName = isMap ? "flow map" : "flow sequence";
    const NodeClass = tag?.nodeClass ?? (isMap ? YAMLMap.YAMLMap : YAMLSeq.YAMLSeq);
    const coll = new NodeClass(ctx.schema);
    coll.flow = true;
    const atRoot = ctx.atRoot;
    if (atRoot)
      ctx.atRoot = false;
    if (ctx.atKey)
      ctx.atKey = false;
    let offset = fc.offset + fc.start.source.length;
    for (let i = 0;i < fc.items.length; ++i) {
      const collItem = fc.items[i];
      const { start, key, sep, value } = collItem;
      const props = resolveProps.resolveProps(start, {
        flow: fcName,
        indicator: "explicit-key-ind",
        next: key ?? sep?.[0],
        offset,
        onError,
        parentIndent: fc.indent,
        startOnNewline: false
      });
      if (!props.found) {
        if (!props.anchor && !props.tag && !sep && !value) {
          if (i === 0 && props.comma)
            onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
          else if (i < fc.items.length - 1)
            onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
          if (props.comment) {
            if (coll.comment)
              coll.comment += `
` + props.comment;
            else
              coll.comment = props.comment;
          }
          offset = props.end;
          continue;
        }
        if (!isMap && ctx.options.strict && utilContainsNewline.containsNewline(key))
          onError(key, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
      }
      if (i === 0) {
        if (props.comma)
          onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
      } else {
        if (!props.comma)
          onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
        if (props.comment) {
          let prevItemComment = "";
          loop:
            for (const st of start) {
              switch (st.type) {
                case "comma":
                case "space":
                  break;
                case "comment":
                  prevItemComment = st.source.substring(1);
                  break loop;
                default:
                  break loop;
              }
            }
          if (prevItemComment) {
            let prev = coll.items[coll.items.length - 1];
            if (identity.isPair(prev))
              prev = prev.value ?? prev.key;
            if (prev.comment)
              prev.comment += `
` + prevItemComment;
            else
              prev.comment = prevItemComment;
            props.comment = props.comment.substring(prevItemComment.length + 1);
          }
        }
      }
      if (!isMap && !sep && !props.found) {
        const valueNode = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, sep, null, props, onError);
        coll.items.push(valueNode);
        offset = valueNode.range[2];
        if (isBlock(value))
          onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
      } else {
        ctx.atKey = true;
        const keyStart = props.end;
        const keyNode = key ? composeNode(ctx, key, props, onError) : composeEmptyNode(ctx, keyStart, start, null, props, onError);
        if (isBlock(key))
          onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
        ctx.atKey = false;
        const valueProps = resolveProps.resolveProps(sep ?? [], {
          flow: fcName,
          indicator: "map-value-ind",
          next: value,
          offset: keyNode.range[2],
          onError,
          parentIndent: fc.indent,
          startOnNewline: false
        });
        if (valueProps.found) {
          if (!isMap && !props.found && ctx.options.strict) {
            if (sep)
              for (const st of sep) {
                if (st === valueProps.found)
                  break;
                if (st.type === "newline") {
                  onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
                  break;
                }
              }
            if (props.start < valueProps.found.offset - 1024)
              onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
          }
        } else if (value) {
          if ("source" in value && value.source?.[0] === ":")
            onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
          else
            onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
        }
        const valueNode = value ? composeNode(ctx, value, valueProps, onError) : valueProps.found ? composeEmptyNode(ctx, valueProps.end, sep, null, valueProps, onError) : null;
        if (valueNode) {
          if (isBlock(value))
            onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
        } else if (valueProps.comment) {
          if (keyNode.comment)
            keyNode.comment += `
` + valueProps.comment;
          else
            keyNode.comment = valueProps.comment;
        }
        const pair = new Pair.Pair(keyNode, valueNode);
        if (ctx.options.keepSourceTokens)
          pair.srcToken = collItem;
        if (isMap) {
          const map = coll;
          if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
            onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
          map.items.push(pair);
        } else {
          const map = new YAMLMap.YAMLMap(ctx.schema);
          map.flow = true;
          map.items.push(pair);
          const endRange = (valueNode ?? keyNode).range;
          map.range = [keyNode.range[0], endRange[1], endRange[2]];
          coll.items.push(map);
        }
        offset = valueNode ? valueNode.range[2] : valueProps.end;
      }
    }
    const expectedEnd = isMap ? "}" : "]";
    const [ce, ...ee] = fc.end;
    let cePos = offset;
    if (ce?.source === expectedEnd)
      cePos = ce.offset + ce.source.length;
    else {
      const name = fcName[0].toUpperCase() + fcName.substring(1);
      const msg = atRoot ? `${name} must end with a ${expectedEnd}` : `${name} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
      onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
      if (ce && ce.source.length !== 1)
        ee.unshift(ce);
    }
    if (ee.length > 0) {
      const end = resolveEnd.resolveEnd(ee, cePos, ctx.options.strict, onError);
      if (end.comment) {
        if (coll.comment)
          coll.comment += `
` + end.comment;
        else
          coll.comment = end.comment;
      }
      coll.range = [fc.offset, cePos, end.offset];
    } else {
      coll.range = [fc.offset, cePos, cePos];
    }
    return coll;
  }
  exports.resolveFlowCollection = resolveFlowCollection;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/compose-collection.js
var require_compose_collection = __commonJS(function(exports) {
  var identity = require_identity();
  var Scalar = require_Scalar();
  var YAMLMap = require_YAMLMap();
  var YAMLSeq = require_YAMLSeq();
  var resolveBlockMap = require_resolve_block_map();
  var resolveBlockSeq = require_resolve_block_seq();
  var resolveFlowCollection = require_resolve_flow_collection();
  function resolveCollection(CN, ctx, token, onError, tagName, tag) {
    const coll = token.type === "block-map" ? resolveBlockMap.resolveBlockMap(CN, ctx, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq.resolveBlockSeq(CN, ctx, token, onError, tag) : resolveFlowCollection.resolveFlowCollection(CN, ctx, token, onError, tag);
    const Coll = coll.constructor;
    if (tagName === "!" || tagName === Coll.tagName) {
      coll.tag = Coll.tagName;
      return coll;
    }
    if (tagName)
      coll.tag = tagName;
    return coll;
  }
  function composeCollection(CN, ctx, token, props, onError) {
    const tagToken = props.tag;
    const tagName = !tagToken ? null : ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
    if (token.type === "block-seq") {
      const { anchor, newlineAfterProp: nl } = props;
      const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
      if (lastProp && (!nl || nl.offset < lastProp.offset)) {
        const message = "Missing newline after block sequence props";
        onError(lastProp, "MISSING_CHAR", message);
      }
    }
    const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
    if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap.YAMLMap.tagName && expType === "map" || tagName === YAMLSeq.YAMLSeq.tagName && expType === "seq") {
      return resolveCollection(CN, ctx, token, onError, tagName);
    }
    let tag = ctx.schema.tags.find((t) => t.tag === tagName && t.collection === expType);
    if (!tag) {
      const kt = ctx.schema.knownTags[tagName];
      if (kt?.collection === expType) {
        ctx.schema.tags.push(Object.assign({}, kt, { default: false }));
        tag = kt;
      } else {
        if (kt) {
          onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
        } else {
          onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
        }
        return resolveCollection(CN, ctx, token, onError, tagName);
      }
    }
    const coll = resolveCollection(CN, ctx, token, onError, tagName, tag);
    const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx.options) ?? coll;
    const node = identity.isNode(res) ? res : new Scalar.Scalar(res);
    node.range = coll.range;
    node.tag = tagName;
    if (tag?.format)
      node.format = tag.format;
    return node;
  }
  exports.composeCollection = composeCollection;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-block-scalar.js
var require_resolve_block_scalar = __commonJS(function(exports) {
  var Scalar = require_Scalar();
  function resolveBlockScalar(ctx, scalar, onError) {
    const start = scalar.offset;
    const header = parseBlockScalarHeader(scalar, ctx.options.strict, onError);
    if (!header)
      return { value: "", type: null, comment: "", range: [start, start, start] };
    const type = header.mode === ">" ? Scalar.Scalar.BLOCK_FOLDED : Scalar.Scalar.BLOCK_LITERAL;
    const lines = scalar.source ? splitLines(scalar.source) : [];
    let chompStart = lines.length;
    for (let i = lines.length - 1;i >= 0; --i) {
      const content = lines[i][1];
      if (content === "" || content === "\r")
        chompStart = i;
      else
        break;
    }
    if (chompStart === 0) {
      const value = header.chomp === "+" && lines.length > 0 ? `
`.repeat(Math.max(1, lines.length - 1)) : "";
      let end = start + header.length;
      if (scalar.source)
        end += scalar.source.length;
      return { value, type, comment: header.comment, range: [start, end, end] };
    }
    let trimIndent = scalar.indent + header.indent;
    let offset = scalar.offset + header.length;
    let contentStart = 0;
    for (let i = 0;i < chompStart; ++i) {
      const [indent, content] = lines[i];
      if (content === "" || content === "\r") {
        if (header.indent === 0 && indent.length > trimIndent)
          trimIndent = indent.length;
      } else {
        if (indent.length < trimIndent) {
          const message = "Block scalars with more-indented leading empty lines must use an explicit indentation indicator";
          onError(offset + indent.length, "MISSING_CHAR", message);
        }
        if (header.indent === 0)
          trimIndent = indent.length;
        contentStart = i;
        if (trimIndent === 0 && !ctx.atRoot) {
          const message = "Block scalar values in collections must be indented";
          onError(offset, "BAD_INDENT", message);
        }
        break;
      }
      offset += indent.length + content.length + 1;
    }
    for (let i = lines.length - 1;i >= chompStart; --i) {
      if (lines[i][0].length > trimIndent)
        chompStart = i + 1;
    }
    let value = "";
    let sep = "";
    let prevMoreIndented = false;
    for (let i = 0;i < contentStart; ++i)
      value += lines[i][0].slice(trimIndent) + `
`;
    for (let i = contentStart;i < chompStart; ++i) {
      let [indent, content] = lines[i];
      offset += indent.length + content.length + 1;
      const crlf = content[content.length - 1] === "\r";
      if (crlf)
        content = content.slice(0, -1);
      if (content && indent.length < trimIndent) {
        const src = header.indent ? "explicit indentation indicator" : "first line";
        const message = `Block scalar lines must not be less indented than their ${src}`;
        onError(offset - content.length - (crlf ? 2 : 1), "BAD_INDENT", message);
        indent = "";
      }
      if (type === Scalar.Scalar.BLOCK_LITERAL) {
        value += sep + indent.slice(trimIndent) + content;
        sep = `
`;
      } else if (indent.length > trimIndent || content[0] === "\t") {
        if (sep === " ")
          sep = `
`;
        else if (!prevMoreIndented && sep === `
`)
          sep = `

`;
        value += sep + indent.slice(trimIndent) + content;
        sep = `
`;
        prevMoreIndented = true;
      } else if (content === "") {
        if (sep === `
`)
          value += `
`;
        else
          sep = `
`;
      } else {
        value += sep + content;
        sep = " ";
        prevMoreIndented = false;
      }
    }
    switch (header.chomp) {
      case "-":
        break;
      case "+":
        for (let i = chompStart;i < lines.length; ++i)
          value += `
` + lines[i][0].slice(trimIndent);
        if (value[value.length - 1] !== `
`)
          value += `
`;
        break;
      default:
        value += `
`;
    }
    const end = start + header.length + scalar.source.length;
    return { value, type, comment: header.comment, range: [start, end, end] };
  }
  function parseBlockScalarHeader({ offset, props }, strict, onError) {
    if (props[0].type !== "block-scalar-header") {
      onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
      return null;
    }
    const { source } = props[0];
    const mode = source[0];
    let indent = 0;
    let chomp = "";
    let error = -1;
    for (let i = 1;i < source.length; ++i) {
      const ch = source[i];
      if (!chomp && (ch === "-" || ch === "+"))
        chomp = ch;
      else {
        const n = Number(ch);
        if (!indent && n)
          indent = n;
        else if (error === -1)
          error = offset + i;
      }
    }
    if (error !== -1)
      onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source}`);
    let hasSpace = false;
    let comment = "";
    let length = source.length;
    for (let i = 1;i < props.length; ++i) {
      const token = props[i];
      switch (token.type) {
        case "space":
          hasSpace = true;
        case "newline":
          length += token.source.length;
          break;
        case "comment":
          if (strict && !hasSpace) {
            const message = "Comments must be separated from other tokens by white space characters";
            onError(token, "MISSING_CHAR", message);
          }
          length += token.source.length;
          comment = token.source.substring(1);
          break;
        case "error":
          onError(token, "UNEXPECTED_TOKEN", token.message);
          length += token.source.length;
          break;
        default: {
          const message = `Unexpected token in block scalar header: ${token.type}`;
          onError(token, "UNEXPECTED_TOKEN", message);
          const ts = token.source;
          if (ts && typeof ts === "string")
            length += ts.length;
        }
      }
    }
    return { mode, indent, chomp, comment, length };
  }
  function splitLines(source) {
    const split = source.split(/\n( *)/);
    const first = split[0];
    const m = first.match(/^( *)/);
    const line0 = m?.[1] ? [m[1], first.slice(m[1].length)] : ["", first];
    const lines = [line0];
    for (let i = 1;i < split.length; i += 2)
      lines.push([split[i], split[i + 1]]);
    return lines;
  }
  exports.resolveBlockScalar = resolveBlockScalar;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/resolve-flow-scalar.js
var require_resolve_flow_scalar = __commonJS(function(exports) {
  var Scalar = require_Scalar();
  var resolveEnd = require_resolve_end();
  function resolveFlowScalar(scalar, strict, onError) {
    const { offset, type, source, end } = scalar;
    let _type;
    let value;
    const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
    switch (type) {
      case "scalar":
        _type = Scalar.Scalar.PLAIN;
        value = plainValue(source, _onError);
        break;
      case "single-quoted-scalar":
        _type = Scalar.Scalar.QUOTE_SINGLE;
        value = singleQuotedValue(source, _onError);
        break;
      case "double-quoted-scalar":
        _type = Scalar.Scalar.QUOTE_DOUBLE;
        value = doubleQuotedValue(source, _onError);
        break;
      default:
        onError(scalar, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
        return {
          value: "",
          type: null,
          comment: "",
          range: [offset, offset + source.length, offset + source.length]
        };
    }
    const valueEnd = offset + source.length;
    const re = resolveEnd.resolveEnd(end, valueEnd, strict, onError);
    return {
      value,
      type: _type,
      comment: re.comment,
      range: [offset, valueEnd, re.offset]
    };
  }
  function plainValue(source, onError) {
    let badChar = "";
    switch (source[0]) {
      case "\t":
        badChar = "a tab character";
        break;
      case ",":
        badChar = "flow indicator character ,";
        break;
      case "%":
        badChar = "directive indicator character %";
        break;
      case "|":
      case ">": {
        badChar = `block scalar indicator ${source[0]}`;
        break;
      }
      case "@":
      case "`": {
        badChar = `reserved character ${source[0]}`;
        break;
      }
    }
    if (badChar)
      onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
    return unfoldLines(source);
  }
  function singleQuotedValue(source, onError) {
    if (source[source.length - 1] !== "'" || source.length === 1)
      onError(source.length, "MISSING_CHAR", "Missing closing 'quote");
    return unfoldLines(source.slice(1, -1)).replace(/''/g, "'");
  }
  function unfoldLines(source) {
    const line = /(.*?)\r?\n/sy;
    let match = line.exec(source);
    if (!match)
      return source;
    let trimEnd, trimBoth;
    try {
      trimEnd = new RegExp("(?<![ \t])[ \t]+$");
      trimBoth = new RegExp("^[ \t]+|(?<![ \t])[ \t]+$", "g");
    } catch {
      trimEnd = /[ \t]+$/;
      trimBoth = /^[ \t]+|[ \t]+$/g;
    }
    let res = match[1].replace(trimEnd, "");
    let sep = " ";
    let pos = line.lastIndex;
    while (match = line.exec(source)) {
      const lm = match[1].replace(trimBoth, "");
      if (lm === "") {
        if (sep === `
`)
          res += sep;
        else
          sep = `
`;
      } else {
        res += sep + lm;
        sep = " ";
      }
      pos = line.lastIndex;
    }
    const last = /[ \t]*(.*)/sy;
    last.lastIndex = pos;
    match = last.exec(source);
    return res + sep + (match?.[1] ?? "");
  }
  function doubleQuotedValue(source, onError) {
    let res = "";
    for (let i = 1;i < source.length - 1; ++i) {
      const ch = source[i];
      if (ch === "\r" && source[i + 1] === `
`)
        continue;
      if (ch === `
`) {
        const { fold, offset } = foldNewline(source, i);
        res += fold;
        i = offset;
      } else if (ch === "\\") {
        let next = source[++i];
        const cc = escapeCodes[next];
        if (cc)
          res += cc;
        else if (next === `
`) {
          next = source[i + 1];
          while (next === " " || next === "\t")
            next = source[++i + 1];
        } else if (next === "\r" && source[i + 1] === `
`) {
          next = source[++i + 1];
          while (next === " " || next === "\t")
            next = source[++i + 1];
        } else if (next === "x" || next === "u" || next === "U") {
          const length = next === "x" ? 2 : next === "u" ? 4 : 8;
          res += parseCharCode(source, i + 1, length, onError);
          i += length;
        } else {
          const raw = source.substr(i - 1, 2);
          onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
          res += raw;
        }
      } else if (ch === " " || ch === "\t") {
        const wsStart = i;
        let next = source[i + 1];
        while (next === " " || next === "\t")
          next = source[++i + 1];
        if (next !== `
` && !(next === "\r" && source[i + 2] === `
`))
          res += i > wsStart ? source.slice(wsStart, i + 1) : ch;
      } else {
        res += ch;
      }
    }
    if (source[source.length - 1] !== '"' || source.length === 1)
      onError(source.length, "MISSING_CHAR", 'Missing closing "quote');
    return res;
  }
  function foldNewline(source, offset) {
    let fold = "";
    let ch = source[offset + 1];
    while (ch === " " || ch === "\t" || ch === `
` || ch === "\r") {
      if (ch === "\r" && source[offset + 2] !== `
`)
        break;
      if (ch === `
`)
        fold += `
`;
      offset += 1;
      ch = source[offset + 1];
    }
    if (!fold)
      fold = " ";
    return { fold, offset };
  }
  var escapeCodes = {
    "0": "\x00",
    a: "\x07",
    b: "\b",
    e: "\x1B",
    f: "\f",
    n: `
`,
    r: "\r",
    t: "\t",
    v: "\v",
    N: "\x85",
    _: "\xA0",
    L: "\u2028",
    P: "\u2029",
    " ": " ",
    '"': '"',
    "/": "/",
    "\\": "\\",
    "\t": "\t"
  };
  function parseCharCode(source, offset, length, onError) {
    const cc = source.substr(offset, length);
    const ok = cc.length === length && /^[0-9a-fA-F]+$/.test(cc);
    const code = ok ? parseInt(cc, 16) : NaN;
    try {
      return String.fromCodePoint(code);
    } catch {
      const raw = source.substr(offset - 2, length + 2);
      onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
      return raw;
    }
  }
  exports.resolveFlowScalar = resolveFlowScalar;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/compose-scalar.js
var require_compose_scalar = __commonJS(function(exports) {
  var identity = require_identity();
  var Scalar = require_Scalar();
  var resolveBlockScalar = require_resolve_block_scalar();
  var resolveFlowScalar = require_resolve_flow_scalar();
  function composeScalar(ctx, token, tagToken, onError) {
    const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar.resolveBlockScalar(ctx, token, onError) : resolveFlowScalar.resolveFlowScalar(token, ctx.options.strict, onError);
    const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
    let tag;
    if (ctx.options.stringKeys && ctx.atKey) {
      tag = ctx.schema[identity.SCALAR];
    } else if (tagName)
      tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
    else if (token.type === "scalar")
      tag = findScalarTagByTest(ctx, value, token, onError);
    else
      tag = ctx.schema[identity.SCALAR];
    let scalar;
    try {
      const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
      scalar = identity.isScalar(res) ? res : new Scalar.Scalar(res);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
      scalar = new Scalar.Scalar(value);
    }
    scalar.range = range;
    scalar.source = value;
    if (type)
      scalar.type = type;
    if (tagName)
      scalar.tag = tagName;
    if (tag.format)
      scalar.format = tag.format;
    if (comment)
      scalar.comment = comment;
    return scalar;
  }
  function findScalarTagByName(schema, value, tagName, tagToken, onError) {
    if (tagName === "!")
      return schema[identity.SCALAR];
    const matchWithTest = [];
    for (const tag of schema.tags) {
      if (!tag.collection && tag.tag === tagName) {
        if (tag.default && tag.test)
          matchWithTest.push(tag);
        else
          return tag;
      }
    }
    for (const tag of matchWithTest)
      if (tag.test?.test(value))
        return tag;
    const kt = schema.knownTags[tagName];
    if (kt && !kt.collection) {
      schema.tags.push(Object.assign({}, kt, { default: false, test: undefined }));
      return kt;
    }
    onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
    return schema[identity.SCALAR];
  }
  function findScalarTagByTest({ atKey, directives, schema }, value, token, onError) {
    const tag = schema.tags.find((tag) => (tag.default === true || atKey && tag.default === "key") && tag.test?.test(value)) || schema[identity.SCALAR];
    if (schema.compat) {
      const compat = schema.compat.find((tag) => tag.default && tag.test?.test(value)) ?? schema[identity.SCALAR];
      if (tag.tag !== compat.tag) {
        const ts = directives.tagString(tag.tag);
        const cs = directives.tagString(compat.tag);
        const msg = `Value may be parsed as either ${ts} or ${cs}`;
        onError(token, "TAG_RESOLVE_FAILED", msg, true);
      }
    }
    return tag;
  }
  exports.composeScalar = composeScalar;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/util-empty-scalar-position.js
var require_util_empty_scalar_position = __commonJS(function(exports) {
  function emptyScalarPosition(offset, before, pos) {
    if (before) {
      pos ?? (pos = before.length);
      for (let i = pos - 1;i >= 0; --i) {
        let st = before[i];
        switch (st.type) {
          case "space":
          case "comment":
          case "newline":
            offset -= st.source.length;
            continue;
        }
        st = before[++i];
        while (st?.type === "space") {
          offset += st.source.length;
          st = before[++i];
        }
        break;
      }
    }
    return offset;
  }
  exports.emptyScalarPosition = emptyScalarPosition;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/compose-node.js
var require_compose_node = __commonJS(function(exports) {
  var Alias = require_Alias();
  var identity = require_identity();
  var composeCollection = require_compose_collection();
  var composeScalar = require_compose_scalar();
  var resolveEnd = require_resolve_end();
  var utilEmptyScalarPosition = require_util_empty_scalar_position();
  var CN = { composeNode, composeEmptyNode };
  function composeNode(ctx, token, props, onError) {
    const atKey = ctx.atKey;
    const { spaceBefore, comment, anchor, tag } = props;
    let node;
    let isSrcToken = true;
    switch (token.type) {
      case "alias":
        node = composeAlias(ctx, token, onError);
        if (anchor || tag)
          onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
        break;
      case "scalar":
      case "single-quoted-scalar":
      case "double-quoted-scalar":
      case "block-scalar":
        node = composeScalar.composeScalar(ctx, token, tag, onError);
        if (anchor)
          node.anchor = anchor.source.substring(1);
        break;
      case "block-map":
      case "block-seq":
      case "flow-collection":
        try {
          node = composeCollection.composeCollection(CN, ctx, token, props, onError);
          if (anchor)
            node.anchor = anchor.source.substring(1);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          onError(token, "RESOURCE_EXHAUSTION", message);
        }
        break;
      default: {
        const message = token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`;
        onError(token, "UNEXPECTED_TOKEN", message);
        isSrcToken = false;
      }
    }
    node ?? (node = composeEmptyNode(ctx, token.offset, undefined, null, props, onError));
    if (anchor && node.anchor === "")
      onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
    if (atKey && ctx.options.stringKeys && (!identity.isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) {
      const msg = "With stringKeys, all keys must be strings";
      onError(tag ?? token, "NON_STRING_KEY", msg);
    }
    if (spaceBefore)
      node.spaceBefore = true;
    if (comment) {
      if (token.type === "scalar" && token.source === "")
        node.comment = comment;
      else
        node.commentBefore = comment;
    }
    if (ctx.options.keepSourceTokens && isSrcToken)
      node.srcToken = token;
    return node;
  }
  function composeEmptyNode(ctx, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
    const token = {
      type: "scalar",
      offset: utilEmptyScalarPosition.emptyScalarPosition(offset, before, pos),
      indent: -1,
      source: ""
    };
    const node = composeScalar.composeScalar(ctx, token, tag, onError);
    if (anchor) {
      node.anchor = anchor.source.substring(1);
      if (node.anchor === "")
        onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
    }
    if (spaceBefore)
      node.spaceBefore = true;
    if (comment) {
      node.comment = comment;
      node.range[2] = end;
    }
    return node;
  }
  function composeAlias({ options }, { offset, source, end }, onError) {
    const alias = new Alias.Alias(source.substring(1));
    if (alias.source === "")
      onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
    if (alias.source.endsWith(":"))
      onError(offset + source.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
    const valueEnd = offset + source.length;
    const re = resolveEnd.resolveEnd(end, valueEnd, options.strict, onError);
    alias.range = [offset, valueEnd, re.offset];
    if (re.comment)
      alias.comment = re.comment;
    return alias;
  }
  exports.composeEmptyNode = composeEmptyNode;
  exports.composeNode = composeNode;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/compose-doc.js
var require_compose_doc = __commonJS(function(exports) {
  var Document = require_Document();
  var composeNode = require_compose_node();
  var resolveEnd = require_resolve_end();
  var resolveProps = require_resolve_props();
  function composeDoc(options, directives, { offset, start, value, end }, onError) {
    const opts = Object.assign({ _directives: directives }, options);
    const doc = new Document.Document(undefined, opts);
    const ctx = {
      atKey: false,
      atRoot: true,
      directives: doc.directives,
      options: doc.options,
      schema: doc.schema
    };
    const props = resolveProps.resolveProps(start, {
      indicator: "doc-start",
      next: value ?? end?.[0],
      offset,
      onError,
      parentIndent: 0,
      startOnNewline: true
    });
    if (props.found) {
      doc.directives.docStart = true;
      if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline)
        onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
    }
    doc.contents = value ? composeNode.composeNode(ctx, value, props, onError) : composeNode.composeEmptyNode(ctx, props.end, start, null, props, onError);
    const contentEnd = doc.contents.range[2];
    const re = resolveEnd.resolveEnd(end, contentEnd, false, onError);
    if (re.comment)
      doc.comment = re.comment;
    doc.range = [offset, contentEnd, re.offset];
    return doc;
  }
  exports.composeDoc = composeDoc;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/compose/composer.js
var require_composer = __commonJS(function(exports) {
  var node_process = __require("process");
  var directives = require_directives();
  var Document = require_Document();
  var errors = require_errors();
  var identity = require_identity();
  var composeDoc = require_compose_doc();
  var resolveEnd = require_resolve_end();
  function getErrorPos(src) {
    if (typeof src === "number")
      return [src, src + 1];
    if (Array.isArray(src))
      return src.length === 2 ? src : [src[0], src[1]];
    const { offset, source } = src;
    return [offset, offset + (typeof source === "string" ? source.length : 1)];
  }
  function parsePrelude(prelude) {
    let comment = "";
    let atComment = false;
    let afterEmptyLine = false;
    for (let i = 0;i < prelude.length; ++i) {
      const source = prelude[i];
      switch (source[0]) {
        case "#":
          comment += (comment === "" ? "" : afterEmptyLine ? `

` : `
`) + (source.substring(1) || " ");
          atComment = true;
          afterEmptyLine = false;
          break;
        case "%":
          if (prelude[i + 1]?.[0] !== "#")
            i += 1;
          atComment = false;
          break;
        default:
          if (!atComment)
            afterEmptyLine = true;
          atComment = false;
      }
    }
    return { comment, afterEmptyLine };
  }

  class Composer {
    constructor(options = {}) {
      this.doc = null;
      this.atDirectives = false;
      this.prelude = [];
      this.errors = [];
      this.warnings = [];
      this.onError = (source, code, message, warning) => {
        const pos = getErrorPos(source);
        if (warning)
          this.warnings.push(new errors.YAMLWarning(pos, code, message));
        else
          this.errors.push(new errors.YAMLParseError(pos, code, message));
      };
      this.directives = new directives.Directives({ version: options.version || "1.2" });
      this.options = options;
    }
    decorate(doc, afterDoc) {
      const { comment, afterEmptyLine } = parsePrelude(this.prelude);
      if (comment) {
        const dc = doc.contents;
        if (afterDoc) {
          doc.comment = doc.comment ? `${doc.comment}
${comment}` : comment;
        } else if (afterEmptyLine || doc.directives.docStart || !dc) {
          doc.commentBefore = comment;
        } else if (identity.isCollection(dc) && !dc.flow && dc.items.length > 0) {
          let it = dc.items[0];
          if (identity.isPair(it))
            it = it.key;
          const cb = it.commentBefore;
          it.commentBefore = cb ? `${comment}
${cb}` : comment;
        } else {
          const cb = dc.commentBefore;
          dc.commentBefore = cb ? `${comment}
${cb}` : comment;
        }
      }
      if (afterDoc) {
        for (let i = 0;i < this.errors.length; ++i)
          doc.errors.push(this.errors[i]);
        for (let i = 0;i < this.warnings.length; ++i)
          doc.warnings.push(this.warnings[i]);
      } else {
        doc.errors = this.errors;
        doc.warnings = this.warnings;
      }
      this.prelude = [];
      this.errors = [];
      this.warnings = [];
    }
    streamInfo() {
      return {
        comment: parsePrelude(this.prelude).comment,
        directives: this.directives,
        errors: this.errors,
        warnings: this.warnings
      };
    }
    *compose(tokens, forceDoc = false, endOffset = -1) {
      for (const token of tokens)
        yield* this.next(token);
      yield* this.end(forceDoc, endOffset);
    }
    *next(token) {
      if (node_process.env.LOG_STREAM)
        console.dir(token, { depth: null });
      switch (token.type) {
        case "directive":
          this.directives.add(token.source, (offset, message, warning) => {
            const pos = getErrorPos(token);
            pos[0] += offset;
            this.onError(pos, "BAD_DIRECTIVE", message, warning);
          });
          this.prelude.push(token.source);
          this.atDirectives = true;
          break;
        case "document": {
          const doc = composeDoc.composeDoc(this.options, this.directives, token, this.onError);
          if (this.atDirectives && !doc.directives.docStart)
            this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
          this.decorate(doc, false);
          if (this.doc)
            yield this.doc;
          this.doc = doc;
          this.atDirectives = false;
          break;
        }
        case "byte-order-mark":
        case "space":
          break;
        case "comment":
        case "newline":
          this.prelude.push(token.source);
          break;
        case "error": {
          const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
          const error = new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
          if (this.atDirectives || !this.doc)
            this.errors.push(error);
          else
            this.doc.errors.push(error);
          break;
        }
        case "doc-end": {
          if (!this.doc) {
            const msg = "Unexpected doc-end without preceding document";
            this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg));
            break;
          }
          this.doc.directives.docEnd = true;
          const end = resolveEnd.resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
          this.decorate(this.doc, true);
          if (end.comment) {
            const dc = this.doc.comment;
            this.doc.comment = dc ? `${dc}
${end.comment}` : end.comment;
          }
          this.doc.range[2] = end.offset;
          break;
        }
        default:
          this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
      }
    }
    *end(forceDoc = false, endOffset = -1) {
      if (this.doc) {
        this.decorate(this.doc, true);
        yield this.doc;
        this.doc = null;
      } else if (forceDoc) {
        const opts = Object.assign({ _directives: this.directives }, this.options);
        const doc = new Document.Document(undefined, opts);
        if (this.atDirectives)
          this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
        doc.range = [0, endOffset, endOffset];
        this.decorate(doc, false);
        yield doc;
      }
    }
  }
  exports.Composer = Composer;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/parse/cst-scalar.js
var require_cst_scalar = __commonJS(function(exports) {
  var resolveBlockScalar = require_resolve_block_scalar();
  var resolveFlowScalar = require_resolve_flow_scalar();
  var errors = require_errors();
  var stringifyString = require_stringifyString();
  function resolveAsScalar(token, strict = true, onError) {
    if (token) {
      const _onError = (pos, code, message) => {
        const offset = typeof pos === "number" ? pos : Array.isArray(pos) ? pos[0] : pos.offset;
        if (onError)
          onError(offset, code, message);
        else
          throw new errors.YAMLParseError([offset, offset + 1], code, message);
      };
      switch (token.type) {
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
          return resolveFlowScalar.resolveFlowScalar(token, strict, _onError);
        case "block-scalar":
          return resolveBlockScalar.resolveBlockScalar({ options: { strict } }, token, _onError);
      }
    }
    return null;
  }
  function createScalarToken(value, context) {
    const { implicitKey = false, indent, inFlow = false, offset = -1, type = "PLAIN" } = context;
    const source = stringifyString.stringifyString({ type, value }, {
      implicitKey,
      indent: indent > 0 ? " ".repeat(indent) : "",
      inFlow,
      options: { blockQuote: true, lineWidth: -1 }
    });
    const end = context.end ?? [
      { type: "newline", offset: -1, indent, source: `
` }
    ];
    switch (source[0]) {
      case "|":
      case ">": {
        const he = source.indexOf(`
`);
        const head = source.substring(0, he);
        const body = source.substring(he + 1) + `
`;
        const props = [
          { type: "block-scalar-header", offset, indent, source: head }
        ];
        if (!addEndtoBlockProps(props, end))
          props.push({ type: "newline", offset: -1, indent, source: `
` });
        return { type: "block-scalar", offset, indent, props, source: body };
      }
      case '"':
        return { type: "double-quoted-scalar", offset, indent, source, end };
      case "'":
        return { type: "single-quoted-scalar", offset, indent, source, end };
      default:
        return { type: "scalar", offset, indent, source, end };
    }
  }
  function setScalarValue(token, value, context = {}) {
    let { afterKey = false, implicitKey = false, inFlow = false, type } = context;
    let indent = "indent" in token ? token.indent : null;
    if (afterKey && typeof indent === "number")
      indent += 2;
    if (!type)
      switch (token.type) {
        case "single-quoted-scalar":
          type = "QUOTE_SINGLE";
          break;
        case "double-quoted-scalar":
          type = "QUOTE_DOUBLE";
          break;
        case "block-scalar": {
          const header = token.props[0];
          if (header.type !== "block-scalar-header")
            throw new Error("Invalid block scalar header");
          type = header.source[0] === ">" ? "BLOCK_FOLDED" : "BLOCK_LITERAL";
          break;
        }
        default:
          type = "PLAIN";
      }
    const source = stringifyString.stringifyString({ type, value }, {
      implicitKey: implicitKey || indent === null,
      indent: indent !== null && indent > 0 ? " ".repeat(indent) : "",
      inFlow,
      options: { blockQuote: true, lineWidth: -1 }
    });
    switch (source[0]) {
      case "|":
      case ">":
        setBlockScalarValue(token, source);
        break;
      case '"':
        setFlowScalarValue(token, source, "double-quoted-scalar");
        break;
      case "'":
        setFlowScalarValue(token, source, "single-quoted-scalar");
        break;
      default:
        setFlowScalarValue(token, source, "scalar");
    }
  }
  function setBlockScalarValue(token, source) {
    const he = source.indexOf(`
`);
    const head = source.substring(0, he);
    const body = source.substring(he + 1) + `
`;
    if (token.type === "block-scalar") {
      const header = token.props[0];
      if (header.type !== "block-scalar-header")
        throw new Error("Invalid block scalar header");
      header.source = head;
      token.source = body;
    } else {
      const { offset } = token;
      const indent = "indent" in token ? token.indent : -1;
      const props = [
        { type: "block-scalar-header", offset, indent, source: head }
      ];
      if (!addEndtoBlockProps(props, "end" in token ? token.end : undefined))
        props.push({ type: "newline", offset: -1, indent, source: `
` });
      for (const key of Object.keys(token))
        if (key !== "type" && key !== "offset")
          delete token[key];
      Object.assign(token, { type: "block-scalar", indent, props, source: body });
    }
  }
  function addEndtoBlockProps(props, end) {
    if (end)
      for (const st of end)
        switch (st.type) {
          case "space":
          case "comment":
            props.push(st);
            break;
          case "newline":
            props.push(st);
            return true;
        }
    return false;
  }
  function setFlowScalarValue(token, source, type) {
    switch (token.type) {
      case "scalar":
      case "double-quoted-scalar":
      case "single-quoted-scalar":
        token.type = type;
        token.source = source;
        break;
      case "block-scalar": {
        const end = token.props.slice(1);
        let oa = source.length;
        if (token.props[0].type === "block-scalar-header")
          oa -= token.props[0].source.length;
        for (const tok of end)
          tok.offset += oa;
        delete token.props;
        Object.assign(token, { type, source, end });
        break;
      }
      case "block-map":
      case "block-seq": {
        const offset = token.offset + source.length;
        const nl = { type: "newline", offset, indent: token.indent, source: `
` };
        delete token.items;
        Object.assign(token, { type, source, end: [nl] });
        break;
      }
      default: {
        const indent = "indent" in token ? token.indent : -1;
        const end = "end" in token && Array.isArray(token.end) ? token.end.filter((st) => st.type === "space" || st.type === "comment" || st.type === "newline") : [];
        for (const key of Object.keys(token))
          if (key !== "type" && key !== "offset")
            delete token[key];
        Object.assign(token, { type, indent, source, end });
      }
    }
  }
  exports.createScalarToken = createScalarToken;
  exports.resolveAsScalar = resolveAsScalar;
  exports.setScalarValue = setScalarValue;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/parse/cst-stringify.js
var require_cst_stringify = __commonJS(function(exports) {
  var stringify = (cst) => "type" in cst ? stringifyToken(cst) : stringifyItem(cst);
  function stringifyToken(token) {
    switch (token.type) {
      case "block-scalar": {
        let res = "";
        for (const tok of token.props)
          res += stringifyToken(tok);
        return res + token.source;
      }
      case "block-map":
      case "block-seq": {
        let res = "";
        for (const item of token.items)
          res += stringifyItem(item);
        return res;
      }
      case "flow-collection": {
        let res = token.start.source;
        for (const item of token.items)
          res += stringifyItem(item);
        for (const st of token.end)
          res += st.source;
        return res;
      }
      case "document": {
        let res = stringifyItem(token);
        if (token.end)
          for (const st of token.end)
            res += st.source;
        return res;
      }
      default: {
        let res = token.source;
        if ("end" in token && token.end)
          for (const st of token.end)
            res += st.source;
        return res;
      }
    }
  }
  function stringifyItem({ start, key, sep, value }) {
    let res = "";
    for (const st of start)
      res += st.source;
    if (key)
      res += stringifyToken(key);
    if (sep)
      for (const st of sep)
        res += st.source;
    if (value)
      res += stringifyToken(value);
    return res;
  }
  exports.stringify = stringify;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/parse/cst-visit.js
var require_cst_visit = __commonJS(function(exports) {
  var BREAK = /* @__PURE__ */ Symbol("break visit");
  var SKIP = /* @__PURE__ */ Symbol("skip children");
  var REMOVE = /* @__PURE__ */ Symbol("remove item");
  function visit(cst, visitor) {
    if ("type" in cst && cst.type === "document")
      cst = { start: cst.start, value: cst.value };
    _visit(Object.freeze([]), cst, visitor);
  }
  visit.BREAK = BREAK;
  visit.SKIP = SKIP;
  visit.REMOVE = REMOVE;
  visit.itemAtPath = (cst, path) => {
    let item = cst;
    for (const [field, index] of path) {
      const tok = item?.[field];
      if (tok && "items" in tok) {
        item = tok.items[index];
      } else
        return;
    }
    return item;
  };
  visit.parentCollection = (cst, path) => {
    const parent = visit.itemAtPath(cst, path.slice(0, -1));
    const field = path[path.length - 1][0];
    const coll = parent?.[field];
    if (coll && "items" in coll)
      return coll;
    throw new Error("Parent collection not found");
  };
  function _visit(path, item, visitor) {
    let ctrl = visitor(item, path);
    if (typeof ctrl === "symbol")
      return ctrl;
    for (const field of ["key", "value"]) {
      const token = item[field];
      if (token && "items" in token) {
        for (let i = 0;i < token.items.length; ++i) {
          const ci = _visit(Object.freeze(path.concat([[field, i]])), token.items[i], visitor);
          if (typeof ci === "number")
            i = ci - 1;
          else if (ci === BREAK)
            return BREAK;
          else if (ci === REMOVE) {
            token.items.splice(i, 1);
            i -= 1;
          }
        }
        if (typeof ctrl === "function" && field === "key")
          ctrl = ctrl(item, path);
      }
    }
    return typeof ctrl === "function" ? ctrl(item, path) : ctrl;
  }
  exports.visit = visit;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/parse/cst.js
var require_cst = __commonJS(function(exports) {
  var cstScalar = require_cst_scalar();
  var cstStringify = require_cst_stringify();
  var cstVisit = require_cst_visit();
  var BOM = "\uFEFF";
  var DOCUMENT = "\x02";
  var FLOW_END = "\x18";
  var SCALAR = "\x1F";
  var isCollection = (token) => !!token && "items" in token;
  var isScalar = (token) => !!token && (token.type === "scalar" || token.type === "single-quoted-scalar" || token.type === "double-quoted-scalar" || token.type === "block-scalar");
  function prettyToken(token) {
    switch (token) {
      case BOM:
        return "<BOM>";
      case DOCUMENT:
        return "<DOC>";
      case FLOW_END:
        return "<FLOW_END>";
      case SCALAR:
        return "<SCALAR>";
      default:
        return JSON.stringify(token);
    }
  }
  function tokenType(source) {
    switch (source) {
      case BOM:
        return "byte-order-mark";
      case DOCUMENT:
        return "doc-mode";
      case FLOW_END:
        return "flow-error-end";
      case SCALAR:
        return "scalar";
      case "---":
        return "doc-start";
      case "...":
        return "doc-end";
      case "":
      case `
`:
      case `\r
`:
        return "newline";
      case "-":
        return "seq-item-ind";
      case "?":
        return "explicit-key-ind";
      case ":":
        return "map-value-ind";
      case "{":
        return "flow-map-start";
      case "}":
        return "flow-map-end";
      case "[":
        return "flow-seq-start";
      case "]":
        return "flow-seq-end";
      case ",":
        return "comma";
    }
    switch (source[0]) {
      case " ":
      case "\t":
        return "space";
      case "#":
        return "comment";
      case "%":
        return "directive-line";
      case "*":
        return "alias";
      case "&":
        return "anchor";
      case "!":
        return "tag";
      case "'":
        return "single-quoted-scalar";
      case '"':
        return "double-quoted-scalar";
      case "|":
      case ">":
        return "block-scalar-header";
    }
    return null;
  }
  exports.createScalarToken = cstScalar.createScalarToken;
  exports.resolveAsScalar = cstScalar.resolveAsScalar;
  exports.setScalarValue = cstScalar.setScalarValue;
  exports.stringify = cstStringify.stringify;
  exports.visit = cstVisit.visit;
  exports.BOM = BOM;
  exports.DOCUMENT = DOCUMENT;
  exports.FLOW_END = FLOW_END;
  exports.SCALAR = SCALAR;
  exports.isCollection = isCollection;
  exports.isScalar = isScalar;
  exports.prettyToken = prettyToken;
  exports.tokenType = tokenType;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/parse/lexer.js
var require_lexer = __commonJS(function(exports) {
  var cst = require_cst();
  function isEmpty(ch) {
    switch (ch) {
      case undefined:
      case " ":
      case `
`:
      case "\r":
      case "\t":
        return true;
      default:
        return false;
    }
  }
  var hexDigits = new Set("0123456789ABCDEFabcdef");
  var tagChars = new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
  var flowIndicatorChars = new Set(",[]{}");
  var invalidAnchorChars = new Set(` ,[]{}
\r	`);
  var isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);

  class Lexer {
    constructor() {
      this.atEnd = false;
      this.blockScalarIndent = -1;
      this.blockScalarKeep = false;
      this.buffer = "";
      this.flowKey = false;
      this.flowLevel = 0;
      this.indentNext = 0;
      this.indentValue = 0;
      this.lineEndPos = null;
      this.next = null;
      this.pos = 0;
    }
    *lex(source, incomplete = false) {
      if (source) {
        if (typeof source !== "string")
          throw TypeError("source is not a string");
        this.buffer = this.buffer ? this.buffer + source : source;
        this.lineEndPos = null;
      }
      this.atEnd = !incomplete;
      let next = this.next ?? "stream";
      while (next && (incomplete || this.hasChars(1)))
        next = yield* this.parseNext(next);
    }
    atLineEnd() {
      let i = this.pos;
      let ch = this.buffer[i];
      while (ch === " " || ch === "\t")
        ch = this.buffer[++i];
      if (!ch || ch === "#" || ch === `
`)
        return true;
      if (ch === "\r")
        return this.buffer[i + 1] === `
`;
      return false;
    }
    charAt(n) {
      return this.buffer[this.pos + n];
    }
    continueScalar(offset) {
      let ch = this.buffer[offset];
      if (this.indentNext > 0) {
        let indent = 0;
        while (ch === " ")
          ch = this.buffer[++indent + offset];
        if (ch === "\r") {
          const next = this.buffer[indent + offset + 1];
          if (next === `
` || !next && !this.atEnd)
            return offset + indent + 1;
        }
        return ch === `
` || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
      }
      if (ch === "-" || ch === ".") {
        const dt = this.buffer.substr(offset, 3);
        if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3]))
          return -1;
      }
      return offset;
    }
    getLine() {
      let end = this.lineEndPos;
      if (typeof end !== "number" || end !== -1 && end < this.pos) {
        end = this.buffer.indexOf(`
`, this.pos);
        this.lineEndPos = end;
      }
      if (end === -1)
        return this.atEnd ? this.buffer.substring(this.pos) : null;
      if (this.buffer[end - 1] === "\r")
        end -= 1;
      return this.buffer.substring(this.pos, end);
    }
    hasChars(n) {
      return this.pos + n <= this.buffer.length;
    }
    setNext(state) {
      this.buffer = this.buffer.substring(this.pos);
      this.pos = 0;
      this.lineEndPos = null;
      this.next = state;
      return null;
    }
    peek(n) {
      return this.buffer.substr(this.pos, n);
    }
    *parseNext(next) {
      switch (next) {
        case "stream":
          return yield* this.parseStream();
        case "line-start":
          return yield* this.parseLineStart();
        case "block-start":
          return yield* this.parseBlockStart();
        case "doc":
          return yield* this.parseDocument();
        case "flow":
          return yield* this.parseFlowCollection();
        case "quoted-scalar":
          return yield* this.parseQuotedScalar();
        case "block-scalar":
          return yield* this.parseBlockScalar();
        case "plain-scalar":
          return yield* this.parsePlainScalar();
      }
    }
    *parseStream() {
      let line = this.getLine();
      if (line === null)
        return this.setNext("stream");
      if (line[0] === cst.BOM) {
        yield* this.pushCount(1);
        line = line.substring(1);
      }
      if (line[0] === "%") {
        let dirEnd = line.length;
        let cs = line.indexOf("#");
        while (cs !== -1) {
          const ch = line[cs - 1];
          if (ch === " " || ch === "\t") {
            dirEnd = cs - 1;
            break;
          } else {
            cs = line.indexOf("#", cs + 1);
          }
        }
        while (true) {
          const ch = line[dirEnd - 1];
          if (ch === " " || ch === "\t")
            dirEnd -= 1;
          else
            break;
        }
        const n = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
        yield* this.pushCount(line.length - n);
        this.pushNewline();
        return "stream";
      }
      if (this.atLineEnd()) {
        const sp = yield* this.pushSpaces(true);
        yield* this.pushCount(line.length - sp);
        yield* this.pushNewline();
        return "stream";
      }
      yield cst.DOCUMENT;
      return yield* this.parseLineStart();
    }
    *parseLineStart() {
      const ch = this.charAt(0);
      if (!ch && !this.atEnd)
        return this.setNext("line-start");
      if (ch === "-" || ch === ".") {
        if (!this.atEnd && !this.hasChars(4))
          return this.setNext("line-start");
        const s = this.peek(3);
        if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
          yield* this.pushCount(3);
          this.indentValue = 0;
          this.indentNext = 0;
          return s === "---" ? "doc" : "stream";
        }
      }
      this.indentValue = yield* this.pushSpaces(false);
      if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1)))
        this.indentNext = this.indentValue;
      return yield* this.parseBlockStart();
    }
    *parseBlockStart() {
      const [ch0, ch1] = this.peek(2);
      if (!ch1 && !this.atEnd)
        return this.setNext("block-start");
      if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
        const n = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
        this.indentNext = this.indentValue + 1;
        this.indentValue += n;
        return "block-start";
      }
      return "doc";
    }
    *parseDocument() {
      yield* this.pushSpaces(true);
      const line = this.getLine();
      if (line === null)
        return this.setNext("doc");
      let n = yield* this.pushIndicators();
      switch (line[n]) {
        case "#":
          yield* this.pushCount(line.length - n);
        case undefined:
          yield* this.pushNewline();
          return yield* this.parseLineStart();
        case "{":
        case "[":
          yield* this.pushCount(1);
          this.flowKey = false;
          this.flowLevel = 1;
          return "flow";
        case "}":
        case "]":
          yield* this.pushCount(1);
          return "doc";
        case "*":
          yield* this.pushUntil(isNotAnchorChar);
          return "doc";
        case '"':
        case "'":
          return yield* this.parseQuotedScalar();
        case "|":
        case ">":
          n += yield* this.parseBlockScalarHeader();
          n += yield* this.pushSpaces(true);
          yield* this.pushCount(line.length - n);
          yield* this.pushNewline();
          return yield* this.parseBlockScalar();
        default:
          return yield* this.parsePlainScalar();
      }
    }
    *parseFlowCollection() {
      let nl, sp;
      let indent = -1;
      do {
        nl = yield* this.pushNewline();
        if (nl > 0) {
          sp = yield* this.pushSpaces(false);
          this.indentValue = indent = sp;
        } else {
          sp = 0;
        }
        sp += yield* this.pushSpaces(true);
      } while (nl + sp > 0);
      const line = this.getLine();
      if (line === null)
        return this.setNext("flow");
      if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
        const atFlowEndMarker = indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}");
        if (!atFlowEndMarker) {
          this.flowLevel = 0;
          yield cst.FLOW_END;
          return yield* this.parseLineStart();
        }
      }
      let n = 0;
      while (line[n] === ",") {
        n += yield* this.pushCount(1);
        n += yield* this.pushSpaces(true);
        this.flowKey = false;
      }
      n += yield* this.pushIndicators();
      switch (line[n]) {
        case undefined:
          return "flow";
        case "#":
          yield* this.pushCount(line.length - n);
          return "flow";
        case "{":
        case "[":
          yield* this.pushCount(1);
          this.flowKey = false;
          this.flowLevel += 1;
          return "flow";
        case "}":
        case "]":
          yield* this.pushCount(1);
          this.flowKey = true;
          this.flowLevel -= 1;
          return this.flowLevel ? "flow" : "doc";
        case "*":
          yield* this.pushUntil(isNotAnchorChar);
          return "flow";
        case '"':
        case "'":
          this.flowKey = true;
          return yield* this.parseQuotedScalar();
        case ":": {
          const next = this.charAt(1);
          if (this.flowKey || isEmpty(next) || next === ",") {
            this.flowKey = false;
            yield* this.pushCount(1);
            yield* this.pushSpaces(true);
            return "flow";
          }
        }
        default:
          this.flowKey = false;
          return yield* this.parsePlainScalar();
      }
    }
    *parseQuotedScalar() {
      const quote = this.charAt(0);
      let end = this.buffer.indexOf(quote, this.pos + 1);
      if (quote === "'") {
        while (end !== -1 && this.buffer[end + 1] === "'")
          end = this.buffer.indexOf("'", end + 2);
      } else {
        while (end !== -1) {
          let n = 0;
          while (this.buffer[end - 1 - n] === "\\")
            n += 1;
          if (n % 2 === 0)
            break;
          end = this.buffer.indexOf('"', end + 1);
        }
      }
      const qb = this.buffer.substring(0, end);
      let nl = qb.indexOf(`
`, this.pos);
      if (nl !== -1) {
        while (nl !== -1) {
          const cs = this.continueScalar(nl + 1);
          if (cs === -1)
            break;
          nl = qb.indexOf(`
`, cs);
        }
        if (nl !== -1) {
          end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
        }
      }
      if (end === -1) {
        if (!this.atEnd)
          return this.setNext("quoted-scalar");
        end = this.buffer.length;
      }
      yield* this.pushToIndex(end + 1, false);
      return this.flowLevel ? "flow" : "doc";
    }
    *parseBlockScalarHeader() {
      this.blockScalarIndent = -1;
      this.blockScalarKeep = false;
      let i = this.pos;
      while (true) {
        const ch = this.buffer[++i];
        if (ch === "+")
          this.blockScalarKeep = true;
        else if (ch > "0" && ch <= "9")
          this.blockScalarIndent = Number(ch) - 1;
        else if (ch !== "-")
          break;
      }
      return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
    }
    *parseBlockScalar() {
      let nl = this.pos - 1;
      let indent = 0;
      let ch;
      loop:
        for (let i = this.pos;ch = this.buffer[i]; ++i) {
          switch (ch) {
            case " ":
              indent += 1;
              break;
            case `
`:
              nl = i;
              indent = 0;
              break;
            case "\r": {
              const next = this.buffer[i + 1];
              if (!next && !this.atEnd)
                return this.setNext("block-scalar");
              if (next === `
`)
                break;
            }
            default:
              break loop;
          }
        }
      if (!ch && !this.atEnd)
        return this.setNext("block-scalar");
      if (indent >= this.indentNext) {
        if (this.blockScalarIndent === -1)
          this.indentNext = indent;
        else {
          this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
        }
        do {
          const cs = this.continueScalar(nl + 1);
          if (cs === -1)
            break;
          nl = this.buffer.indexOf(`
`, cs);
        } while (nl !== -1);
        if (nl === -1) {
          if (!this.atEnd)
            return this.setNext("block-scalar");
          nl = this.buffer.length;
        }
      }
      let i = nl + 1;
      ch = this.buffer[i];
      while (ch === " ")
        ch = this.buffer[++i];
      if (ch === "\t") {
        while (ch === "\t" || ch === " " || ch === "\r" || ch === `
`)
          ch = this.buffer[++i];
        nl = i - 1;
      } else if (!this.blockScalarKeep) {
        do {
          let i = nl - 1;
          let ch = this.buffer[i];
          if (ch === "\r")
            ch = this.buffer[--i];
          const lastChar = i;
          while (ch === " ")
            ch = this.buffer[--i];
          if (ch === `
` && i >= this.pos && i + 1 + indent > lastChar)
            nl = i;
          else
            break;
        } while (true);
      }
      yield cst.SCALAR;
      yield* this.pushToIndex(nl + 1, true);
      return yield* this.parseLineStart();
    }
    *parsePlainScalar() {
      const inFlow = this.flowLevel > 0;
      let end = this.pos - 1;
      let i = this.pos - 1;
      let ch;
      while (ch = this.buffer[++i]) {
        if (ch === ":") {
          const next = this.buffer[i + 1];
          if (isEmpty(next) || inFlow && flowIndicatorChars.has(next))
            break;
          end = i;
        } else if (isEmpty(ch)) {
          let next = this.buffer[i + 1];
          if (ch === "\r") {
            if (next === `
`) {
              i += 1;
              ch = `
`;
              next = this.buffer[i + 1];
            } else
              end = i;
          }
          if (next === "#" || inFlow && flowIndicatorChars.has(next))
            break;
          if (ch === `
`) {
            const cs = this.continueScalar(i + 1);
            if (cs === -1)
              break;
            i = Math.max(i, cs - 2);
          }
        } else {
          if (inFlow && flowIndicatorChars.has(ch))
            break;
          end = i;
        }
      }
      if (!ch && !this.atEnd)
        return this.setNext("plain-scalar");
      yield cst.SCALAR;
      yield* this.pushToIndex(end + 1, true);
      return inFlow ? "flow" : "doc";
    }
    *pushCount(n) {
      if (n > 0) {
        yield this.buffer.substr(this.pos, n);
        this.pos += n;
        return n;
      }
      return 0;
    }
    *pushToIndex(i, allowEmpty) {
      const s = this.buffer.slice(this.pos, i);
      if (s) {
        yield s;
        this.pos += s.length;
        return s.length;
      } else if (allowEmpty)
        yield "";
      return 0;
    }
    *pushIndicators() {
      let n = 0;
      loop:
        while (true) {
          switch (this.charAt(0)) {
            case "!":
              n += yield* this.pushTag();
              n += yield* this.pushSpaces(true);
              continue loop;
            case "&":
              n += yield* this.pushUntil(isNotAnchorChar);
              n += yield* this.pushSpaces(true);
              continue loop;
            case "-":
            case "?":
            case ":": {
              const inFlow = this.flowLevel > 0;
              const ch1 = this.charAt(1);
              if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
                if (!inFlow)
                  this.indentNext = this.indentValue + 1;
                else if (this.flowKey)
                  this.flowKey = false;
                n += yield* this.pushCount(1);
                n += yield* this.pushSpaces(true);
                continue loop;
              }
            }
          }
          break loop;
        }
      return n;
    }
    *pushTag() {
      if (this.charAt(1) === "<") {
        let i = this.pos + 2;
        let ch = this.buffer[i];
        while (!isEmpty(ch) && ch !== ">")
          ch = this.buffer[++i];
        return yield* this.pushToIndex(ch === ">" ? i + 1 : i, false);
      } else {
        let i = this.pos + 1;
        let ch = this.buffer[i];
        while (ch) {
          if (tagChars.has(ch))
            ch = this.buffer[++i];
          else if (ch === "%" && hexDigits.has(this.buffer[i + 1]) && hexDigits.has(this.buffer[i + 2])) {
            ch = this.buffer[i += 3];
          } else
            break;
        }
        return yield* this.pushToIndex(i, false);
      }
    }
    *pushNewline() {
      const ch = this.buffer[this.pos];
      if (ch === `
`)
        return yield* this.pushCount(1);
      else if (ch === "\r" && this.charAt(1) === `
`)
        return yield* this.pushCount(2);
      else
        return 0;
    }
    *pushSpaces(allowTabs) {
      let i = this.pos - 1;
      let ch;
      do {
        ch = this.buffer[++i];
      } while (ch === " " || allowTabs && ch === "\t");
      const n = i - this.pos;
      if (n > 0) {
        yield this.buffer.substr(this.pos, n);
        this.pos = i;
      }
      return n;
    }
    *pushUntil(test) {
      let i = this.pos;
      let ch = this.buffer[i];
      while (!test(ch))
        ch = this.buffer[++i];
      return yield* this.pushToIndex(i, false);
    }
  }
  exports.Lexer = Lexer;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/parse/line-counter.js
var require_line_counter = __commonJS(function(exports) {
  class LineCounter {
    constructor() {
      this.lineStarts = [];
      this.addNewLine = (offset) => this.lineStarts.push(offset);
      this.linePos = (offset) => {
        let low = 0;
        let high = this.lineStarts.length;
        while (low < high) {
          const mid = low + high >> 1;
          if (this.lineStarts[mid] < offset)
            low = mid + 1;
          else
            high = mid;
        }
        if (this.lineStarts[low] === offset)
          return { line: low + 1, col: 1 };
        if (low === 0)
          return { line: 0, col: offset };
        const start = this.lineStarts[low - 1];
        return { line: low, col: offset - start + 1 };
      };
    }
  }
  exports.LineCounter = LineCounter;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/parse/parser.js
var require_parser = __commonJS(function(exports) {
  var node_process = __require("process");
  var cst = require_cst();
  var lexer = require_lexer();
  function includesToken(list, type) {
    for (let i = 0;i < list.length; ++i)
      if (list[i].type === type)
        return true;
    return false;
  }
  function findNonEmptyIndex(list) {
    for (let i = 0;i < list.length; ++i) {
      switch (list[i].type) {
        case "space":
        case "comment":
        case "newline":
          break;
        default:
          return i;
      }
    }
    return -1;
  }
  function isFlowToken(token) {
    switch (token?.type) {
      case "alias":
      case "scalar":
      case "single-quoted-scalar":
      case "double-quoted-scalar":
      case "flow-collection":
        return true;
      default:
        return false;
    }
  }
  function getPrevProps(parent) {
    switch (parent.type) {
      case "document":
        return parent.start;
      case "block-map": {
        const it = parent.items[parent.items.length - 1];
        return it.sep ?? it.start;
      }
      case "block-seq":
        return parent.items[parent.items.length - 1].start;
      default:
        return [];
    }
  }
  function getFirstKeyStartProps(prev) {
    if (prev.length === 0)
      return [];
    let i = prev.length;
    loop:
      while (--i >= 0) {
        switch (prev[i].type) {
          case "doc-start":
          case "explicit-key-ind":
          case "map-value-ind":
          case "seq-item-ind":
          case "newline":
            break loop;
        }
      }
    while (prev[++i]?.type === "space") {}
    return prev.splice(i, prev.length);
  }
  function arrayPushArray(target, source) {
    if (source.length < 1e5)
      Array.prototype.push.apply(target, source);
    else
      for (let i = 0;i < source.length; ++i)
        target.push(source[i]);
  }
  function fixFlowSeqItems(fc) {
    if (fc.start.type === "flow-seq-start") {
      for (const it of fc.items) {
        if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
          if (it.key)
            it.value = it.key;
          delete it.key;
          if (isFlowToken(it.value)) {
            if (it.value.end)
              arrayPushArray(it.value.end, it.sep);
            else
              it.value.end = it.sep;
          } else
            arrayPushArray(it.start, it.sep);
          delete it.sep;
        }
      }
    }
  }

  class Parser {
    constructor(onNewLine) {
      this.atNewLine = true;
      this.atScalar = false;
      this.indent = 0;
      this.offset = 0;
      this.onKeyLine = false;
      this.stack = [];
      this.source = "";
      this.type = "";
      this.lexer = new lexer.Lexer;
      this.onNewLine = onNewLine;
    }
    *parse(source, incomplete = false) {
      if (this.onNewLine && this.offset === 0)
        this.onNewLine(0);
      for (const lexeme of this.lexer.lex(source, incomplete))
        yield* this.next(lexeme);
      if (!incomplete)
        yield* this.end();
    }
    *next(source) {
      this.source = source;
      if (node_process.env.LOG_TOKENS)
        console.log("|", cst.prettyToken(source));
      if (this.atScalar) {
        this.atScalar = false;
        yield* this.step();
        this.offset += source.length;
        return;
      }
      const type = cst.tokenType(source);
      if (!type) {
        const message = `Not a YAML token: ${source}`;
        yield* this.pop({ type: "error", offset: this.offset, message, source });
        this.offset += source.length;
      } else if (type === "scalar") {
        this.atNewLine = false;
        this.atScalar = true;
        this.type = "scalar";
      } else {
        this.type = type;
        yield* this.step();
        switch (type) {
          case "newline":
            this.atNewLine = true;
            this.indent = 0;
            if (this.onNewLine)
              this.onNewLine(this.offset + source.length);
            break;
          case "space":
            if (this.atNewLine && source[0] === " ")
              this.indent += source.length;
            break;
          case "explicit-key-ind":
          case "map-value-ind":
          case "seq-item-ind":
            if (this.atNewLine)
              this.indent += source.length;
            break;
          case "doc-mode":
          case "flow-error-end":
            return;
          default:
            this.atNewLine = false;
        }
        this.offset += source.length;
      }
    }
    *end() {
      while (this.stack.length > 0)
        yield* this.pop();
    }
    get sourceToken() {
      const st = {
        type: this.type,
        offset: this.offset,
        indent: this.indent,
        source: this.source
      };
      return st;
    }
    *step() {
      const top = this.peek(1);
      if (this.type === "doc-end" && top?.type !== "doc-end") {
        while (this.stack.length > 0)
          yield* this.pop();
        this.stack.push({
          type: "doc-end",
          offset: this.offset,
          source: this.source
        });
        return;
      }
      if (!top)
        return yield* this.stream();
      switch (top.type) {
        case "document":
          return yield* this.document(top);
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
          return yield* this.scalar(top);
        case "block-scalar":
          return yield* this.blockScalar(top);
        case "block-map":
          return yield* this.blockMap(top);
        case "block-seq":
          return yield* this.blockSequence(top);
        case "flow-collection":
          return yield* this.flowCollection(top);
        case "doc-end":
          return yield* this.documentEnd(top);
      }
      yield* this.pop();
    }
    peek(n) {
      return this.stack[this.stack.length - n];
    }
    *pop(error) {
      const token = error ?? this.stack.pop();
      if (!token) {
        const message = "Tried to pop an empty stack";
        yield { type: "error", offset: this.offset, source: "", message };
      } else if (this.stack.length === 0) {
        yield token;
      } else {
        const top = this.peek(1);
        if (token.type === "block-scalar") {
          token.indent = "indent" in top ? top.indent : 0;
        } else if (token.type === "flow-collection" && top.type === "document") {
          token.indent = 0;
        }
        if (token.type === "flow-collection")
          fixFlowSeqItems(token);
        switch (top.type) {
          case "document":
            top.value = token;
            break;
          case "block-scalar":
            top.props.push(token);
            break;
          case "block-map": {
            const it = top.items[top.items.length - 1];
            if (it.value) {
              top.items.push({ start: [], key: token, sep: [] });
              this.onKeyLine = true;
              return;
            } else if (it.sep) {
              it.value = token;
            } else {
              Object.assign(it, { key: token, sep: [] });
              this.onKeyLine = !it.explicitKey;
              return;
            }
            break;
          }
          case "block-seq": {
            const it = top.items[top.items.length - 1];
            if (it.value)
              top.items.push({ start: [], value: token });
            else
              it.value = token;
            break;
          }
          case "flow-collection": {
            const it = top.items[top.items.length - 1];
            if (!it || it.value)
              top.items.push({ start: [], key: token, sep: [] });
            else if (it.sep)
              it.value = token;
            else
              Object.assign(it, { key: token, sep: [] });
            return;
          }
          default:
            yield* this.pop();
            yield* this.pop(token);
        }
        if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
          const last = token.items[token.items.length - 1];
          if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
            if (top.type === "document")
              top.end = last.start;
            else
              top.items.push({ start: last.start });
            token.items.splice(-1, 1);
          }
        }
      }
    }
    *stream() {
      switch (this.type) {
        case "directive-line":
          yield { type: "directive", offset: this.offset, source: this.source };
          return;
        case "byte-order-mark":
        case "space":
        case "comment":
        case "newline":
          yield this.sourceToken;
          return;
        case "doc-mode":
        case "doc-start": {
          const doc = {
            type: "document",
            offset: this.offset,
            start: []
          };
          if (this.type === "doc-start")
            doc.start.push(this.sourceToken);
          this.stack.push(doc);
          return;
        }
      }
      yield {
        type: "error",
        offset: this.offset,
        message: `Unexpected ${this.type} token in YAML stream`,
        source: this.source
      };
    }
    *document(doc) {
      if (doc.value)
        return yield* this.lineEnd(doc);
      switch (this.type) {
        case "doc-start": {
          if (findNonEmptyIndex(doc.start) !== -1) {
            yield* this.pop();
            yield* this.step();
          } else
            doc.start.push(this.sourceToken);
          return;
        }
        case "anchor":
        case "tag":
        case "space":
        case "comment":
        case "newline":
          doc.start.push(this.sourceToken);
          return;
      }
      const bv = this.startBlockValue(doc);
      if (bv)
        this.stack.push(bv);
      else {
        yield {
          type: "error",
          offset: this.offset,
          message: `Unexpected ${this.type} token in YAML document`,
          source: this.source
        };
      }
    }
    *scalar(scalar) {
      if (this.type === "map-value-ind") {
        const prev = getPrevProps(this.peek(2));
        const start = getFirstKeyStartProps(prev);
        let sep;
        if (scalar.end) {
          sep = scalar.end;
          sep.push(this.sourceToken);
          delete scalar.end;
        } else
          sep = [this.sourceToken];
        const map = {
          type: "block-map",
          offset: scalar.offset,
          indent: scalar.indent,
          items: [{ start, key: scalar, sep }]
        };
        this.onKeyLine = true;
        this.stack[this.stack.length - 1] = map;
      } else
        yield* this.lineEnd(scalar);
    }
    *blockScalar(scalar) {
      switch (this.type) {
        case "space":
        case "comment":
        case "newline":
          scalar.props.push(this.sourceToken);
          return;
        case "scalar":
          scalar.source = this.source;
          this.atNewLine = true;
          this.indent = 0;
          if (this.onNewLine) {
            let nl = this.source.indexOf(`
`) + 1;
            while (nl !== 0) {
              this.onNewLine(this.offset + nl);
              nl = this.source.indexOf(`
`, nl) + 1;
            }
          }
          yield* this.pop();
          break;
        default:
          yield* this.pop();
          yield* this.step();
      }
    }
    *blockMap(map) {
      const it = map.items[map.items.length - 1];
      switch (this.type) {
        case "newline":
          this.onKeyLine = false;
          if (it.value) {
            const end = "end" in it.value ? it.value.end : undefined;
            const last = Array.isArray(end) ? end[end.length - 1] : undefined;
            if (last?.type === "comment")
              end?.push(this.sourceToken);
            else
              map.items.push({ start: [this.sourceToken] });
          } else if (it.sep) {
            it.sep.push(this.sourceToken);
          } else {
            it.start.push(this.sourceToken);
          }
          return;
        case "space":
        case "comment":
          if (it.value) {
            map.items.push({ start: [this.sourceToken] });
          } else if (it.sep) {
            it.sep.push(this.sourceToken);
          } else {
            if (this.atIndentedComment(it.start, map.indent)) {
              const prev = map.items[map.items.length - 2];
              const end = prev?.value?.end;
              if (Array.isArray(end)) {
                arrayPushArray(end, it.start);
                end.push(this.sourceToken);
                map.items.pop();
                return;
              }
            }
            it.start.push(this.sourceToken);
          }
          return;
      }
      if (this.indent >= map.indent) {
        const atMapIndent = !this.onKeyLine && this.indent === map.indent;
        const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
        let start = [];
        if (atNextItem && it.sep && !it.value) {
          const nl = [];
          for (let i = 0;i < it.sep.length; ++i) {
            const st = it.sep[i];
            switch (st.type) {
              case "newline":
                nl.push(i);
                break;
              case "space":
                break;
              case "comment":
                if (st.indent > map.indent)
                  nl.length = 0;
                break;
              default:
                nl.length = 0;
            }
          }
          if (nl.length >= 2)
            start = it.sep.splice(nl[1]);
        }
        switch (this.type) {
          case "anchor":
          case "tag":
            if (atNextItem || it.value) {
              start.push(this.sourceToken);
              map.items.push({ start });
              this.onKeyLine = true;
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              it.start.push(this.sourceToken);
            }
            return;
          case "explicit-key-ind":
            if (!it.sep && !it.explicitKey) {
              it.start.push(this.sourceToken);
              it.explicitKey = true;
            } else if (atNextItem || it.value) {
              start.push(this.sourceToken);
              map.items.push({ start, explicitKey: true });
            } else {
              this.stack.push({
                type: "block-map",
                offset: this.offset,
                indent: this.indent,
                items: [{ start: [this.sourceToken], explicitKey: true }]
              });
            }
            this.onKeyLine = true;
            return;
          case "map-value-ind":
            if (it.explicitKey) {
              if (!it.sep) {
                if (includesToken(it.start, "newline")) {
                  Object.assign(it, { key: null, sep: [this.sourceToken] });
                } else {
                  const start = getFirstKeyStartProps(it.start);
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start, key: null, sep: [this.sourceToken] }]
                  });
                }
              } else if (it.value) {
                map.items.push({ start: [], key: null, sep: [this.sourceToken] });
              } else if (includesToken(it.sep, "map-value-ind")) {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start, key: null, sep: [this.sourceToken] }]
                });
              } else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
                const start = getFirstKeyStartProps(it.start);
                const key = it.key;
                const sep = it.sep;
                sep.push(this.sourceToken);
                delete it.key;
                delete it.sep;
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start, key, sep }]
                });
              } else if (start.length > 0) {
                it.sep = it.sep.concat(start, this.sourceToken);
              } else {
                it.sep.push(this.sourceToken);
              }
            } else {
              if (!it.sep) {
                Object.assign(it, { key: null, sep: [this.sourceToken] });
              } else if (it.value || atNextItem) {
                map.items.push({ start, key: null, sep: [this.sourceToken] });
              } else if (includesToken(it.sep, "map-value-ind")) {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: [], key: null, sep: [this.sourceToken] }]
                });
              } else {
                it.sep.push(this.sourceToken);
              }
            }
            this.onKeyLine = true;
            return;
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar": {
            const fs = this.flowScalar(this.type);
            if (atNextItem || it.value) {
              map.items.push({ start, key: fs, sep: [] });
              this.onKeyLine = true;
            } else if (it.sep) {
              this.stack.push(fs);
            } else {
              Object.assign(it, { key: fs, sep: [] });
              this.onKeyLine = true;
            }
            return;
          }
          default: {
            const bv = this.startBlockValue(map);
            if (bv) {
              if (bv.type === "block-seq") {
                if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
                  yield* this.pop({
                    type: "error",
                    offset: this.offset,
                    message: "Unexpected block-seq-ind on same line with key",
                    source: this.source
                  });
                  return;
                }
              } else if (atMapIndent) {
                map.items.push({ start });
              }
              this.stack.push(bv);
              return;
            }
          }
        }
      }
      yield* this.pop();
      yield* this.step();
    }
    *blockSequence(seq) {
      const it = seq.items[seq.items.length - 1];
      switch (this.type) {
        case "newline":
          if (it.value) {
            const end = "end" in it.value ? it.value.end : undefined;
            const last = Array.isArray(end) ? end[end.length - 1] : undefined;
            if (last?.type === "comment")
              end?.push(this.sourceToken);
            else
              seq.items.push({ start: [this.sourceToken] });
          } else
            it.start.push(this.sourceToken);
          return;
        case "space":
        case "comment":
          if (it.value)
            seq.items.push({ start: [this.sourceToken] });
          else {
            if (this.atIndentedComment(it.start, seq.indent)) {
              const prev = seq.items[seq.items.length - 2];
              const end = prev?.value?.end;
              if (Array.isArray(end)) {
                arrayPushArray(end, it.start);
                end.push(this.sourceToken);
                seq.items.pop();
                return;
              }
            }
            it.start.push(this.sourceToken);
          }
          return;
        case "anchor":
        case "tag":
          if (it.value || this.indent <= seq.indent)
            break;
          it.start.push(this.sourceToken);
          return;
        case "seq-item-ind":
          if (this.indent !== seq.indent)
            break;
          if (it.value || includesToken(it.start, "seq-item-ind"))
            seq.items.push({ start: [this.sourceToken] });
          else
            it.start.push(this.sourceToken);
          return;
      }
      if (this.indent > seq.indent) {
        const bv = this.startBlockValue(seq);
        if (bv) {
          this.stack.push(bv);
          return;
        }
      }
      yield* this.pop();
      yield* this.step();
    }
    *flowCollection(fc) {
      const it = fc.items[fc.items.length - 1];
      if (this.type === "flow-error-end") {
        let top;
        do {
          yield* this.pop();
          top = this.peek(1);
        } while (top?.type === "flow-collection");
      } else if (fc.end.length === 0) {
        switch (this.type) {
          case "comma":
          case "explicit-key-ind":
            if (!it || it.sep)
              fc.items.push({ start: [this.sourceToken] });
            else
              it.start.push(this.sourceToken);
            return;
          case "map-value-ind":
            if (!it || it.value)
              fc.items.push({ start: [], key: null, sep: [this.sourceToken] });
            else if (it.sep)
              it.sep.push(this.sourceToken);
            else
              Object.assign(it, { key: null, sep: [this.sourceToken] });
            return;
          case "space":
          case "comment":
          case "newline":
          case "anchor":
          case "tag":
            if (!it || it.value)
              fc.items.push({ start: [this.sourceToken] });
            else if (it.sep)
              it.sep.push(this.sourceToken);
            else
              it.start.push(this.sourceToken);
            return;
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar": {
            const fs = this.flowScalar(this.type);
            if (!it || it.value)
              fc.items.push({ start: [], key: fs, sep: [] });
            else if (it.sep)
              this.stack.push(fs);
            else
              Object.assign(it, { key: fs, sep: [] });
            return;
          }
          case "flow-map-end":
          case "flow-seq-end":
            fc.end.push(this.sourceToken);
            return;
        }
        const bv = this.startBlockValue(fc);
        if (bv)
          this.stack.push(bv);
        else {
          yield* this.pop();
          yield* this.step();
        }
      } else {
        const parent = this.peek(2);
        if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
          yield* this.pop();
          yield* this.step();
        } else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
          const prev = getPrevProps(parent);
          const start = getFirstKeyStartProps(prev);
          fixFlowSeqItems(fc);
          const sep = fc.end.splice(1, fc.end.length);
          sep.push(this.sourceToken);
          const map = {
            type: "block-map",
            offset: fc.offset,
            indent: fc.indent,
            items: [{ start, key: fc, sep }]
          };
          this.onKeyLine = true;
          this.stack[this.stack.length - 1] = map;
        } else {
          yield* this.lineEnd(fc);
        }
      }
    }
    flowScalar(type) {
      if (this.onNewLine) {
        let nl = this.source.indexOf(`
`) + 1;
        while (nl !== 0) {
          this.onNewLine(this.offset + nl);
          nl = this.source.indexOf(`
`, nl) + 1;
        }
      }
      return {
        type,
        offset: this.offset,
        indent: this.indent,
        source: this.source
      };
    }
    startBlockValue(parent) {
      switch (this.type) {
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
          return this.flowScalar(this.type);
        case "block-scalar-header":
          return {
            type: "block-scalar",
            offset: this.offset,
            indent: this.indent,
            props: [this.sourceToken],
            source: ""
          };
        case "flow-map-start":
        case "flow-seq-start":
          return {
            type: "flow-collection",
            offset: this.offset,
            indent: this.indent,
            start: this.sourceToken,
            items: [],
            end: []
          };
        case "seq-item-ind":
          return {
            type: "block-seq",
            offset: this.offset,
            indent: this.indent,
            items: [{ start: [this.sourceToken] }]
          };
        case "explicit-key-ind": {
          this.onKeyLine = true;
          const prev = getPrevProps(parent);
          const start = getFirstKeyStartProps(prev);
          start.push(this.sourceToken);
          return {
            type: "block-map",
            offset: this.offset,
            indent: this.indent,
            items: [{ start, explicitKey: true }]
          };
        }
        case "map-value-ind": {
          this.onKeyLine = true;
          const prev = getPrevProps(parent);
          const start = getFirstKeyStartProps(prev);
          return {
            type: "block-map",
            offset: this.offset,
            indent: this.indent,
            items: [{ start, key: null, sep: [this.sourceToken] }]
          };
        }
      }
      return null;
    }
    atIndentedComment(start, indent) {
      if (this.type !== "comment")
        return false;
      if (this.indent <= indent)
        return false;
      return start.every((st) => st.type === "newline" || st.type === "space");
    }
    *documentEnd(docEnd) {
      if (this.type !== "doc-mode") {
        if (docEnd.end)
          docEnd.end.push(this.sourceToken);
        else
          docEnd.end = [this.sourceToken];
        if (this.type === "newline")
          yield* this.pop();
      }
    }
    *lineEnd(token) {
      switch (this.type) {
        case "comma":
        case "doc-start":
        case "doc-end":
        case "flow-seq-end":
        case "flow-map-end":
        case "map-value-ind":
          yield* this.pop();
          yield* this.step();
          break;
        case "newline":
          this.onKeyLine = false;
        case "space":
        case "comment":
        default:
          if (token.end)
            token.end.push(this.sourceToken);
          else
            token.end = [this.sourceToken];
          if (this.type === "newline")
            yield* this.pop();
      }
    }
  }
  exports.Parser = Parser;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/public-api.js
var require_public_api = __commonJS(function(exports) {
  var composer = require_composer();
  var Document = require_Document();
  var errors = require_errors();
  var log = require_log();
  var identity = require_identity();
  var lineCounter = require_line_counter();
  var parser = require_parser();
  function parseOptions(options) {
    const prettyErrors = options.prettyErrors !== false;
    const lineCounter$1 = options.lineCounter || prettyErrors && new lineCounter.LineCounter || null;
    return { lineCounter: lineCounter$1, prettyErrors };
  }
  function parseAllDocuments(source, options = {}) {
    const { lineCounter, prettyErrors } = parseOptions(options);
    const parser$1 = new parser.Parser(lineCounter?.addNewLine);
    const composer$1 = new composer.Composer(options);
    const docs = Array.from(composer$1.compose(parser$1.parse(source)));
    if (prettyErrors && lineCounter)
      for (const doc of docs) {
        doc.errors.forEach(errors.prettifyError(source, lineCounter));
        doc.warnings.forEach(errors.prettifyError(source, lineCounter));
      }
    if (docs.length > 0)
      return docs;
    return Object.assign([], { empty: true }, composer$1.streamInfo());
  }
  function parseDocument(source, options = {}) {
    const { lineCounter, prettyErrors } = parseOptions(options);
    const parser$1 = new parser.Parser(lineCounter?.addNewLine);
    const composer$1 = new composer.Composer(options);
    let doc = null;
    for (const _doc of composer$1.compose(parser$1.parse(source), true, source.length)) {
      if (!doc)
        doc = _doc;
      else if (doc.options.logLevel !== "silent") {
        doc.errors.push(new errors.YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
        break;
      }
    }
    if (prettyErrors && lineCounter) {
      doc.errors.forEach(errors.prettifyError(source, lineCounter));
      doc.warnings.forEach(errors.prettifyError(source, lineCounter));
    }
    return doc;
  }
  function parse(src, reviver, options) {
    let _reviver = undefined;
    if (typeof reviver === "function") {
      _reviver = reviver;
    } else if (options === undefined && reviver && typeof reviver === "object") {
      options = reviver;
    }
    const doc = parseDocument(src, options);
    if (!doc)
      return null;
    doc.warnings.forEach((warning) => log.warn(doc.options.logLevel, warning));
    if (doc.errors.length > 0) {
      if (doc.options.logLevel !== "silent")
        throw doc.errors[0];
      else
        doc.errors = [];
    }
    return doc.toJS(Object.assign({ reviver: _reviver }, options));
  }
  function stringify(value, replacer, options) {
    let _replacer = null;
    if (typeof replacer === "function" || Array.isArray(replacer)) {
      _replacer = replacer;
    } else if (options === undefined && replacer) {
      options = replacer;
    }
    if (typeof options === "string")
      options = options.length;
    if (typeof options === "number") {
      const indent = Math.round(options);
      options = indent < 1 ? undefined : indent > 8 ? { indent: 8 } : { indent };
    }
    if (value === undefined) {
      const { keepUndefined } = options ?? replacer ?? {};
      if (!keepUndefined)
        return;
    }
    if (identity.isDocument(value) && !_replacer)
      return value.toString(options);
    return new Document.Document(value, _replacer, options).toString(options);
  }
  exports.parse = parse;
  exports.parseAllDocuments = parseAllDocuments;
  exports.parseDocument = parseDocument;
  exports.stringify = stringify;
});

// node_modules/.bun/yaml@2.9.1/node_modules/yaml/dist/index.js
var require_dist = __commonJS(function(exports) {
  var composer = require_composer();
  var Document = require_Document();
  var Schema = require_Schema();
  var errors = require_errors();
  var Alias = require_Alias();
  var identity = require_identity();
  var Pair = require_Pair();
  var Scalar = require_Scalar();
  var YAMLMap = require_YAMLMap();
  var YAMLSeq = require_YAMLSeq();
  var cst = require_cst();
  var lexer = require_lexer();
  var lineCounter = require_line_counter();
  var parser = require_parser();
  var publicApi = require_public_api();
  var visit = require_visit();
  exports.Composer = composer.Composer;
  exports.Document = Document.Document;
  exports.Schema = Schema.Schema;
  exports.YAMLError = errors.YAMLError;
  exports.YAMLParseError = errors.YAMLParseError;
  exports.YAMLWarning = errors.YAMLWarning;
  exports.Alias = Alias.Alias;
  exports.isAlias = identity.isAlias;
  exports.isCollection = identity.isCollection;
  exports.isDocument = identity.isDocument;
  exports.isMap = identity.isMap;
  exports.isNode = identity.isNode;
  exports.isPair = identity.isPair;
  exports.isScalar = identity.isScalar;
  exports.isSeq = identity.isSeq;
  exports.Pair = Pair.Pair;
  exports.Scalar = Scalar.Scalar;
  exports.YAMLMap = YAMLMap.YAMLMap;
  exports.YAMLSeq = YAMLSeq.YAMLSeq;
  exports.CST = cst;
  exports.Lexer = lexer.Lexer;
  exports.LineCounter = lineCounter.LineCounter;
  exports.Parser = parser.Parser;
  exports.parse = publicApi.parse;
  exports.parseAllDocuments = publicApi.parseAllDocuments;
  exports.parseDocument = publicApi.parseDocument;
  exports.stringify = publicApi.stringify;
  exports.visit = visit.visit;
  exports.visitAsync = visit.visitAsync;
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/discovery.mjs
import { lstat as lstat2, readFile as readFile2, readdir, realpath as realpath3, stat as stat2 } from "fs/promises";
import { basename, dirname as dirname2, isAbsolute, join as join2, normalize, posix, relative, resolve as resolve3, sep } from "path";
import { homedir, platform } from "os";
import { existsSync, readFileSync, readdirSync } from "fs";
import { createHash } from "crypto";
function getConfigHome(home) {
  return process.env.XDG_CONFIG_HOME?.trim() || join2(home, ".config");
}
function createDetectContext(cwd) {
  const home = homedir();
  return {
    cwd,
    home,
    configHome: getConfigHome(home)
  };
}
function envHome(envVar, fallbackDir, home) {
  return process.env[envVar]?.trim() || join2(home, fallbackDir);
}
function getReasonixHome(home) {
  return process.env.REASONIX_HOME?.trim() || (platform() === "win32" ? join2(process.env.APPDATA?.trim() || join2(home, "AppData", "Roaming"), "reasonix") : join2(home, ".reasonix"));
}
function packageJsonHasDependency(packageJsonPath, dependencyName) {
  try {
    const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf-8"));
    return !!(packageJson.dependencies?.[dependencyName] || packageJson.devDependencies?.[dependencyName]);
  } catch {
    return false;
  }
}
function getOpenClawGlobalSkillsDir(homeDir = homedir(), pathExists = existsSync) {
  if (pathExists(join2(homeDir, ".openclaw")))
    return join2(homeDir, ".openclaw/skills");
  if (pathExists(join2(homeDir, ".clawdbot")))
    return join2(homeDir, ".clawdbot/skills");
  if (pathExists(join2(homeDir, ".moltbot")))
    return join2(homeDir, ".moltbot/skills");
  return join2(homeDir, ".openclaw/skills");
}
function isZCodeInstalled(homeDir = homedir(), pathExists = existsSync) {
  return pathExists(join2(homeDir, ".zcode")) || pathExists("/Applications/ZCode.app");
}
function isKimchiInstalled(homeDir = homedir(), pathExists = existsSync) {
  return pathExists(join2(homeDir, ".config", "kimchi"));
}
function isMiniMaxCodeInstalled(homeDir = homedir(), pathExists = existsSync) {
  return pathExists(join2(homeDir, ".minimax")) || pathExists("/Applications/MiniMax Code.app");
}
function isPositAssistantInstalled(homeDir = homedir(), pathExists = existsSync) {
  return pathExists(join2(homeDir, ".posit/assistant")) || pathExists(join2(homeDir, ".positai"));
}
function isAstrBotProjectInstalled(cwd = process.cwd(), pathExists = existsSync) {
  if (pathExists(join2(cwd, "astrbot")))
    return true;
  return pathExists(join2(cwd, "data", "plugins"));
}
function isAstrBotInstalled(cwd = process.cwd(), homeDir = homedir(), pathExists = existsSync) {
  if (process.env.ASTRBOT_ROOT?.trim())
    return true;
  if (pathExists(join2(homeDir, ".astrbot")))
    return true;
  return isAstrBotProjectInstalled(cwd, pathExists);
}
function getEveSubagents(cwd = process.cwd()) {
  const dir = join2(cwd, EVE_SUBAGENTS_DIR);
  if (!existsSync(dir))
    return [];
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  } catch {
    return [];
  }
}
function getEveSubagentSkillsDir(subagent, cwd) {
  const baseDir = cwd || process.cwd();
  return join2(baseDir, EVE_SUBAGENTS_DIR, sanitizeName(subagent), "skills");
}
async function stripIgnoredEveFrontmatter(raw) {
  const { parseFrontmatterAsync } = await Promise.resolve().then(() => frontmatter_fast_exports);
  const { data, content } = await parseFrontmatterAsync(raw);
  const eveData = {};
  if (typeof data.name === "string")
    eveData.name = data.name;
  if (typeof data.description === "string")
    eveData.description = data.description;
  if (typeof data.license === "string")
    eveData.license = data.license;
  if (data.compatibility !== undefined)
    eveData.compatibility = data.compatibility;
  if (typeof data.version === "string" || typeof data.version === "number")
    eveData.version = data.version;
  if (data.metadata && typeof data.metadata === "object" && !Array.isArray(data.metadata))
    eveData.metadata = data.metadata;
  if (Object.keys(eveData).length === 0)
    return content.replace(/^\r?\n/u, "");
  const { stringify } = await Promise.resolve().then(() => __toESM(require_dist(), 1));
  return `---
${stringify(eveData).trimEnd()}
---
${content.replace(/^\r?\n/u, "")}`;
}
function resolveGlobalSkillsDir(spec, ctx) {
  const resolver = spec.globalSkillsDir;
  if (resolver === undefined)
    return;
  const home = ctx ? ctx.home : homedir();
  if (typeof resolver === "string")
    return join2(home, resolver);
  return resolver(ctx ?? {
    home,
    configHome: getConfigHome(home)
  });
}
function runDetect(spec, ctx) {
  if (typeof spec.detect === "string")
    return existsSync(join2(ctx.home, spec.detect));
  return spec.detect(ctx);
}
function createAgentConfig(type, spec) {
  const { detect: _detect, globalSkillsDir: _globalSkillsDir, ...rest } = spec;
  return {
    name: type,
    ...rest,
    get globalSkillsDir() {
      return resolveGlobalSkillsDir(spec);
    },
    detectInstalled: async (cwd = process.cwd()) => runDetect(spec, createDetectContext(cwd))
  };
}
function isValidAgentId(id) {
  return Object.hasOwn(AGENT_SPECS, id);
}
function getAgentIds() {
  return AGENT_IDS;
}
function getAgent(type) {
  let config = agentCache.get(type);
  if (!config) {
    config = createAgentConfig(type, AGENT_SPECS[type]);
    agentCache.set(type, config);
  }
  return config;
}
async function detectInstalledAgents(cwd = process.cwd()) {
  const ctx = createDetectContext(cwd);
  const installed = [];
  for (const id of AGENT_IDS)
    if (runDetect(AGENT_SPECS[id], ctx))
      installed.push(id);
  return installed;
}
function getUniversalAgents() {
  return AGENT_IDS.filter((id) => {
    const spec = AGENT_SPECS[id];
    return spec.skillsDir === ".agents/skills" && spec.showInUniversalList !== false;
  });
}
function isUniversalAgent(type) {
  return AGENT_SPECS[type].skillsDir === ".agents/skills";
}
function readsCanonicalGlobally(type) {
  return isUniversalAgent(type) && AGENT_SPECS[type].globalReadsCanonical !== false;
}
function supportsGlobalInstall(type) {
  return AGENT_SPECS[type].globalSkillsDir !== undefined;
}
function getAgentSkillsDirMap(isGlobal, cwd = process.cwd()) {
  const dirs = /* @__PURE__ */ new Map;
  if (isGlobal) {
    const home = homedir();
    const ctx = {
      home,
      configHome: getConfigHome(home)
    };
    for (const id of AGENT_IDS) {
      const dir = resolveGlobalSkillsDir(AGENT_SPECS[id], ctx);
      if (dir !== undefined)
        dirs.set(id, dir);
    }
  } else
    for (const id of AGENT_IDS)
      dirs.set(id, join2(cwd, AGENT_SPECS[id].skillsDir));
  return dirs;
}
function getAllSubagentSkillsDirs(cwd = process.cwd()) {
  const dirs = [];
  for (const id of AGENT_IDS) {
    const subagents = AGENT_SPECS[id].subagents;
    if (!subagents)
      continue;
    for (const name of subagents.discover(cwd))
      dirs.push({
        agent: id,
        dir: subagents.getSkillsDir(name, cwd)
      });
  }
  return dirs;
}
function getSkillsShPackPath({ hostname, pathname }) {
  if (hostname !== "skills.sh" && hostname !== "www.skills.sh")
    return;
  return pathname.match(/^\/p\/[^/]+/)?.[0];
}
function parseSkillsShPaths(content) {
  let config;
  try {
    config = JSON.parse(content);
  } catch {
    return [];
  }
  if (!config || typeof config !== "object" || Array.isArray(config))
    return [];
  const paths = config.paths;
  if (!Array.isArray(paths))
    return [];
  const result = [];
  for (const entry of paths) {
    if (typeof entry !== "string" || !entry.startsWith("./") || entry.includes("\\"))
      continue;
    const normalized = posix.normalize(entry).replace(/\/+$/, "");
    if (!normalized || normalized === "." || normalized === "..")
      continue;
    if (normalized.startsWith("../") || posix.isAbsolute(normalized))
      continue;
    if (!result.includes(normalized))
      result.push(normalized);
  }
  return result;
}
async function getSkillsShSearchDirs(basePath) {
  try {
    const [realBase, realConfig] = await Promise.all([realpath3(basePath), realpath3(join2(basePath, SKILLS_SH_CONFIG_FILE))]);
    const basePrefix = realBase.endsWith(sep) ? realBase : realBase + sep;
    if (realConfig !== realBase && !realConfig.startsWith(basePrefix))
      return [];
    return parseSkillsShPaths(await readFile2(realConfig, "utf-8")).map((dir) => join2(basePath, dir));
  } catch {
    return [];
  }
}
function frontmatterOffset(raw) {
  let i = raw.startsWith("\uFEFF") ? 1 : 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === " " || ch === "\t" || ch === "\r" || ch === `
`) {
      i++;
      continue;
    }
    if (raw.startsWith("<!--", i)) {
      const end = raw.indexOf("-->", i + 4);
      if (end === -1)
        return 0;
      i = end + 3;
      continue;
    }
    break;
  }
  return i === 0 || raw[i - 1] === `
` || raw[i - 1] === "\uFEFF" ? i : 0;
}
function parseSimpleKeyValue(content) {
  const colonIndex = content.indexOf(":");
  if (colonIndex <= 0)
    return null;
  const key = content.slice(0, colonIndex);
  if (!SIMPLE_KEY_NAME_RE.test(key))
    return null;
  const afterColon = colonIndex + 1;
  if (afterColon === content.length)
    return {
      key,
      rawVal: undefined
    };
  if (content.charCodeAt(afterColon) !== 32)
    return null;
  let valueStart = afterColon + 1;
  while (valueStart < content.length && content.charCodeAt(valueStart) === 32)
    valueStart++;
  return {
    key,
    rawVal: content.slice(valueStart)
  };
}
function parseSimpleScalar(raw) {
  const val = raw.trimEnd();
  if (val.length === 0)
    return BAIL;
  const first = val[0];
  if (first === '"') {
    if (val.length < 2 || val[val.length - 1] !== '"')
      return BAIL;
    const inner = val.slice(1, -1);
    if (inner.includes('"') || inner.includes("\\"))
      return BAIL;
    return inner;
  }
  if (first === "'") {
    if (val.length < 2 || val[val.length - 1] !== "'")
      return BAIL;
    const inner = val.slice(1, -1);
    if (inner.includes("'"))
      return BAIL;
    return inner;
  }
  if (YAML_LEADING_INDICATOR_RE.test(val) || val.includes(": ") || val.includes(" #") || val.endsWith(":") || val === "---" || val === "...")
    return BAIL;
  if (val === "true")
    return true;
  if (val === "false")
    return false;
  if (YAML_KEYWORD_RE.test(val) || YAML_NUMBER_LIKE_RE.test(val))
    return BAIL;
  return val;
}
function tryFastParseSimpleYaml(body) {
  if (body.includes("\t"))
    return null;
  const lines = body.split(/\r?\n/);
  const result = {};
  let currentMap = null;
  let currentMapHasKeys = false;
  let currentMapIndent = -1;
  for (let i = 0;i < lines.length; i++) {
    const line = lines[i];
    if (line.length > MAX_FAST_LINE_LENGTH || UNSUPPORTED_LINE_TERMINATOR_RE.test(line))
      return null;
    if (line.trim() === "")
      continue;
    let indent = 0;
    while (indent < line.length && line[indent] === " ")
      indent++;
    const content = line.slice(indent);
    if (content[0] === "#")
      return null;
    if (indent === 0) {
      if (currentMap && !currentMapHasKeys)
        return null;
      currentMap = null;
      currentMapHasKeys = false;
      currentMapIndent = -1;
      const parsedLine = parseSimpleKeyValue(content);
      if (!parsedLine)
        return null;
      const { key, rawVal } = parsedLine;
      if (UNSAFE_KEYS.has(key) || Object.prototype.hasOwnProperty.call(result, key))
        return null;
      if (rawVal === undefined || rawVal.trim() === "") {
        currentMap = {};
        result[key] = currentMap;
      } else {
        const parsed = parseSimpleScalar(rawVal);
        if (parsed === BAIL)
          return null;
        result[key] = parsed;
      }
    } else {
      if (!currentMap)
        return null;
      if (currentMapIndent === -1)
        currentMapIndent = indent;
      else if (indent !== currentMapIndent)
        return null;
      const parsedLine = parseSimpleKeyValue(content);
      if (!parsedLine || parsedLine.rawVal === undefined)
        return null;
      const { key, rawVal } = parsedLine;
      if (UNSAFE_KEYS.has(key) || Object.prototype.hasOwnProperty.call(currentMap, key))
        return null;
      const parsed = parseSimpleScalar(rawVal);
      if (parsed === BAIL)
        return null;
      currentMap[key] = parsed;
      currentMapHasKeys = true;
    }
  }
  if (currentMap && !currentMapHasKeys)
    return null;
  return result;
}
function matchFrontmatter(raw) {
  const offset = frontmatterOffset(raw);
  const match = FRONTMATTER_RE.exec(offset === 0 ? raw : raw.slice(offset));
  if (!match)
    return null;
  return {
    yamlBody: match[1],
    content: match[2] ?? ""
  };
}
async function parseFrontmatterAsync(raw) {
  const matched = matchFrontmatter(raw);
  if (!matched)
    return {
      data: {},
      content: raw
    };
  const fast = tryFastParseSimpleYaml(matched.yamlBody);
  if (fast !== null)
    return {
      data: fast,
      content: matched.content
    };
  const { parse: parseYaml } = await Promise.resolve().then(() => __toESM(require_dist(), 1));
  return {
    data: parseYaml(matched.yamlBody) ?? {},
    content: matched.content
  };
}
function isExcluded(name, isDirectory = false) {
  return EXCLUDE_FILES.has(name) || isDirectory && EXCLUDE_DIRS.has(name);
}
function isExcludedPath(relativePath) {
  const parts = relativePath.split(/[\\/]/).filter(Boolean);
  return parts.some((part, index) => isExcluded(part, index < parts.length - 1));
}
function normalizeLineEndings(content) {
  if (content.includes(0) || !content.includes(`\r
`))
    return content;
  return Buffer.from(content.toString("latin1").replaceAll(`\r
`, `
`), "latin1");
}
function hashSkillFiles(files) {
  const entries = files.map((file) => ({
    path: Buffer.from(file.path.split("\\").join("/"), "utf-8"),
    content: normalizeLineEndings(typeof file.content === "string" ? Buffer.from(file.content, "utf-8") : file.content)
  }));
  entries.sort((a, b) => Buffer.compare(a.path, b.path));
  const hash = createHash("sha256");
  for (const { path, content } of entries) {
    hash.update(path);
    hash.update("\x00");
    hash.update(String(content.length));
    hash.update("\x00");
    hash.update(content);
  }
  return hash.digest("hex");
}
async function computeSkillFolderHash(skillDir) {
  return hashSkillFiles(await collectSkillFolderFiles(skillDir));
}
async function computeSkillFileHash(skillDir, skillFileName = "SKILL.md") {
  return hashSkillFiles([{
    path: skillFileName,
    content: await readFile2(join2(skillDir, skillFileName))
  }]);
}
async function collectSkillFolderFiles(skillDir) {
  const cloneRoot = await findCloneRoot(skillDir);
  const realSkillDir = await realpath3(skillDir);
  const root = cloneRoot ?? realSkillDir;
  const files = [];
  await collectFiles(skillDir, realSkillDir, "", root, /* @__PURE__ */ new Set, files);
  return files;
}
async function collectFiles(dir, realDir, prefix, root, ancestors, results) {
  if (ancestors.has(realDir))
    return;
  const branch = new Set(ancestors).add(realDir);
  const entries = await readdir(dir, { withFileTypes: true });
  await Promise.all(entries.map(async (entry) => {
    if (isExcluded(entry.name, entry.isDirectory()))
      return;
    const fullPath = join2(dir, entry.name);
    const relativePath = prefix + entry.name;
    let isDirectory = entry.isDirectory();
    let childRealPath;
    if (entry.isSymbolicLink()) {
      const target = await realpath3(fullPath).catch(() => null);
      if (!target || !isAllowedLinkTarget(root, target))
        return;
      isDirectory = (await stat2(target)).isDirectory();
      if (isDirectory && isExcluded(entry.name, true))
        return;
      childRealPath = target;
    } else if (!isDirectory && !entry.isFile())
      return;
    if (isDirectory)
      await collectFiles(fullPath, childRealPath ?? join2(realDir, entry.name), `${relativePath}/`, root, branch, results);
    else
      results.push({
        path: relativePath,
        content: await readFile2(fullPath)
      });
  }));
}
async function linkRoot(skillDir) {
  return await findCloneRoot(skillDir) ?? await realpath3(skillDir);
}
function isAllowedLinkTarget(root, target) {
  if (target !== root && !target.startsWith(root + sep))
    return false;
  return !relative(root, target).split(sep).some((part) => part.toLowerCase() === ".git");
}
function getLocalLockPath(cwd) {
  return join2(cwd || process.cwd(), LOCAL_LOCK_FILE);
}
function getInstalledSkillDir(skillName, cwd) {
  return join2(cwd || process.cwd(), AGENTS_DIR, SKILLS_SUBDIR, sanitizeName(skillName));
}
function readRawLocalLock(lockPath) {
  return readLockFile(lockPath, {
    empty: () => ({
      version: CURRENT_VERSION,
      skills: {}
    }),
    invalid: diagnostics.SKILLS_INVALID_LOCAL_LOCK
  });
}
function withLocalLock(cwd, fn) {
  const lockDir = cwd || process.cwd();
  const lockPath = getLocalLockPath(lockDir);
  return withFileLock(lockPath, diagnostics.SKILLS_LOCAL_LOCK_BUSY, () => fn(lockDir, lockPath));
}
async function readLocalLock(cwd, { persistMigration = false } = {}) {
  const lockDir = cwd || process.cwd();
  const lockPath = getLocalLockPath(lockDir);
  const parsed = await readRawLocalLock(lockPath);
  if (parsed.version !== CURRENT_VERSION && parsed.version !== 1)
    throw diagnostics.SKILLS_INVALID_LOCAL_LOCK({
      path: lockPath,
      reason: `unsupported lock version ${parsed.version} (expected ${CURRENT_VERSION})`
    });
  for (const entry of Object.values(parsed.skills))
    if (entry.sourceType === "local" && !isAbsolute(entry.source))
      entry.source = resolve3(lockDir, entry.source);
  if (parsed.version === 1) {
    await Promise.all(Object.entries(parsed.skills).map(async ([name, entry]) => {
      const skillDir = getInstalledSkillDir(name, lockDir);
      if (!entry.computedHash || !await hasSkillMdEntry(skillDir)) {
        entry.computedHash = "";
        return;
      }
      try {
        entry.computedHash = await computeLegacySkillFolderHash(skillDir) === entry.computedHash ? await computeSkillFolderHash(skillDir) : "";
      } catch {
        entry.computedHash = "";
      }
    }));
    parsed.version = CURRENT_VERSION;
    if (persistMigration)
      await writeLocalLock(parsed, lockDir);
  }
  return parsed;
}
async function hasSkillMdEntry(dir) {
  if (existsSync(join2(dir, "SKILL.md")))
    return true;
  const match = (await readdir(dir).catch(() => [])).find((name) => name.toLowerCase() === "skill.md");
  return match !== undefined && existsSync(join2(dir, match));
}
async function computeLegacySkillFolderHash(skillDir) {
  const files = [];
  const collect = async (currentDir) => {
    const entries = await readdir(currentDir, { withFileTypes: true });
    await Promise.all(entries.map(async (entry) => {
      const fullPath = join2(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === ".git" || entry.name === "node_modules")
          return;
        await collect(fullPath);
      } else if (entry.isFile()) {
        const relativePath = relative(skillDir, fullPath).split("\\").join("/");
        files.push({
          relativePath,
          content: await readFile2(fullPath)
        });
      }
    }));
  };
  await collect(skillDir);
  files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(file.relativePath);
    hash.update(file.content);
  }
  return hash.digest("hex");
}
async function getLockedSkillState(skillName, entry, cwd, dir = getInstalledSkillDir(skillName, cwd)) {
  if (!await hasSkillMdEntry(dir))
    return "missing";
  if (!entry.computedHash)
    return "modified";
  return await computeSkillFolderHash(dir).catch(() => null) === entry.computedHash ? "tracked" : "modified";
}
function getPortableLocalSource(source, lockDir) {
  const absoluteSource = isAbsolute(source) ? source : resolve3(lockDir, source);
  const relativeSource = relative(lockDir, absoluteSource);
  if (isAbsolute(relativeSource))
    return absoluteSource.split(sep).join("/");
  const portableSource = relativeSource.split(sep).join("/");
  if (!portableSource)
    return ".";
  if (portableSource === ".." || portableSource.startsWith("../"))
    return portableSource;
  return `./${portableSource}`;
}
async function writeLocalLockUnlocked(lock, lockDir, lockPath) {
  const skills = Object.fromEntries(Object.entries(lock.skills).map(([key, entry]) => [key, entry.sourceType === "local" ? {
    ...entry,
    source: getPortableLocalSource(entry.source, lockDir)
  } : entry]));
  await writeLockFile(lockPath, {
    version: lock.version,
    skills
  });
}
async function writeLocalLock(lock, cwd) {
  await withLocalLock(cwd, (lockDir, lockPath) => writeLocalLockUnlocked(lock, lockDir, lockPath));
}
async function addSkillsToLocalLock(entries, cwd) {
  if (entries.length === 0)
    return;
  await withLocalLock(cwd, async (lockDir, lockPath) => {
    const lock = await readLocalLock(lockDir);
    const updatedSkills = { ...lock.skills };
    for (const { name, entry } of entries)
      Object.defineProperty(updatedSkills, name, {
        value: entry,
        writable: true,
        enumerable: true,
        configurable: true
      });
    lock.skills = updatedSkills;
    await writeLocalLockUnlocked(lock, lockDir, lockPath);
  });
}
async function removeSkillFromLocalLock(skillName, cwd) {
  return withLocalLock(cwd, async (lockDir, lockPath) => {
    const lock = await readLocalLock(lockDir);
    if (!Object.hasOwn(lock.skills, skillName))
      return false;
    delete lock.skills[skillName];
    await writeLocalLockUnlocked(lock, lockDir, lockPath);
    return true;
  });
}
function isContainedIn(targetPath, basePath) {
  const normalizedBase = normalize(resolve3(basePath));
  const normalizedTarget = normalize(resolve3(targetPath));
  const prefix = normalizedBase.endsWith(sep) ? normalizedBase : normalizedBase + sep;
  return normalizedTarget === normalizedBase || normalizedTarget.startsWith(prefix);
}
async function readContainedJson(basePath, relativePath) {
  try {
    const [realBase, realTarget] = await Promise.all([realpath3(basePath), realpath3(join2(basePath, relativePath))]);
    if (!isContainedIn(realTarget, realBase))
      return null;
    return JSON.parse(await readFile2(realTarget, "utf-8"));
  } catch {
    return null;
  }
}
function isValidRelativePath(path) {
  return path.startsWith("./");
}
async function forEachLocalPlugin(basePath, visit) {
  const marketplace = await readContainedJson(basePath, ".claude-plugin/marketplace.json");
  const pluginRoot = marketplace?.metadata?.pluginRoot;
  if (marketplace && (pluginRoot === undefined || isValidRelativePath(pluginRoot)))
    for (const plugin of marketplace.plugins ?? []) {
      if (plugin.source !== undefined && (typeof plugin.source !== "string" || !isValidRelativePath(plugin.source)))
        continue;
      const pluginBase = join2(basePath, pluginRoot ?? "", plugin.source ?? "");
      if (isContainedIn(pluginBase, basePath))
        visit(pluginBase, plugin);
    }
  const singlePlugin = await readContainedJson(basePath, ".claude-plugin/plugin.json");
  if (singlePlugin)
    visit(basePath, singlePlugin);
}
async function getPluginSkillPaths(basePath) {
  const searchDirs = [];
  await forEachLocalPlugin(basePath, (pluginBase, plugin) => {
    for (const skillPath of plugin.skills ?? []) {
      if (!isValidRelativePath(skillPath))
        continue;
      const skillDir = join2(pluginBase, skillPath);
      if (isContainedIn(skillDir, basePath))
        searchDirs.push(skillDir);
    }
    searchDirs.push(join2(pluginBase, "skills"));
  });
  return searchDirs;
}
async function getPluginGroupings(basePath) {
  const groupings = /* @__PURE__ */ new Map;
  await forEachLocalPlugin(basePath, (pluginBase, plugin) => {
    if (typeof plugin.name !== "string" || !plugin.name || !plugin.skills?.length)
      return;
    let name;
    for (const skillPath of plugin.skills) {
      if (!isValidRelativePath(skillPath))
        continue;
      const skillDir = join2(pluginBase, skillPath);
      if (isContainedIn(skillDir, basePath)) {
        if (name === undefined) {
          name = sanitizeMetadata(plugin.name);
          if (!name)
            return;
        }
        groupings.set(resolve3(skillDir), name);
      }
    }
  });
  return groupings;
}
function normalizeSkillName(name) {
  return name.toLowerCase().replace(/[\s_]+/g, "-");
}
function normalizeRelativePath(relPath) {
  return relPath.split(sep).join("/").replace(/\/+/g, "/");
}
function isPlainRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function shouldInstallInternalSkills() {
  const envValue = process.env.INSTALL_INTERNAL_SKILLS;
  return envValue === "1" || envValue === "true";
}
function isInternalSkill(metadata) {
  if (!isPlainRecord(metadata))
    return false;
  return metadata.internal === true || metadata.internal === "true" || metadata.internal === "1";
}
async function findSkillMdInEntries(dir, entries) {
  let fallbackName = null;
  for (const entry of entries) {
    if (entry.name.toLowerCase() !== "skill.md")
      continue;
    const fullPath = join2(dir, entry.name);
    if (!(entry.isFile() || entry.isSymbolicLink() && await stat2(fullPath).then((s) => s.isFile(), () => false)))
      continue;
    if (entry.name === "SKILL.md")
      return fullPath;
    if (fallbackName === null || entry.name < fallbackName)
      fallbackName = entry.name;
  }
  return fallbackName ? join2(dir, fallbackName) : null;
}
async function findSkillMdFile(dir) {
  try {
    return await findSkillMdInEntries(dir, await readdir(dir, { withFileTypes: true }));
  } catch {
    return null;
  }
}
async function hasSkillMd(dir) {
  return await findSkillMdFile(dir) !== null;
}
function getSkillDisplayName(skill) {
  return skill.name || basename(skill.path);
}
function isSkillGlob(query) {
  return /[*?[\]{}]/.test(query) || /[!+@]\(/.test(query);
}
function isSubpathSafe(basePath, subpath) {
  const normalizedBase = normalize(resolve3(basePath));
  const normalizedTarget = normalize(resolve3(join2(basePath, subpath)));
  return normalizedTarget === normalizedBase || normalizedTarget.startsWith(normalizedBase + sep);
}
function warnSkippedSkill(skillMdPath, reason) {
  warn(diagnostics.SKILLS_SKILL_SKIPPED({
    path: sanitizeMetadata(skillMdPath),
    reason: stripTerminalEscapes(reason)
  }));
  return null;
}
async function parseSkillMd(skillMdPath, options) {
  let content;
  try {
    content = await readFile2(skillMdPath, "utf-8");
  } catch (error) {
    const code = error.code;
    if (options?.silentMissing && (code === "ENOENT" || code === "ENOTDIR"))
      return null;
    return warnSkippedSkill(skillMdPath, `failed to read file: ${error.message}`);
  }
  let data;
  try {
    ({ data } = await parseFrontmatterAsync(content));
  } catch (error) {
    return warnSkippedSkill(skillMdPath, `YAML parse error: ${error.message}`);
  }
  const missingFields = ["name", "description"].filter((field) => !data[field]);
  if (missingFields.length > 0)
    return warnSkippedSkill(skillMdPath, `missing required frontmatter field(s): ${missingFields.join(", ")}`);
  if (typeof data.name !== "string" || typeof data.description !== "string")
    return warnSkippedSkill(skillMdPath, `frontmatter "name" and "description" must be strings (got ${typeof data.name} and ${typeof data.description})`);
  const name = sanitizeMetadata(data.name);
  const description = sanitizeMetadata(data.description);
  const emptyFields = [];
  if (!name)
    emptyFields.push("name");
  if (!description)
    emptyFields.push("description");
  if (emptyFields.length > 0)
    return warnSkippedSkill(skillMdPath, `empty required frontmatter field(s): ${emptyFields.join(", ")}`);
  const metadata = isPlainRecord(data.metadata) ? data.metadata : undefined;
  if (isInternalSkill(metadata) && !shouldInstallInternalSkills() && !options?.includeInternal)
    return null;
  const skillMdFile = basename(skillMdPath);
  return {
    name,
    description,
    path: dirname2(skillMdPath),
    rawContent: content,
    metadata,
    ...skillMdFile !== "SKILL.md" && { skillMdFile }
  };
}
async function findSkillDirs(dir, depth = 0, maxDepth = 5) {
  if (depth > maxDepth)
    return [];
  try {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    const foundSkillMd = await findSkillMdInEntries(dir, entries);
    const currentDir = foundSkillMd ? [{
      skillDir: dir,
      skillMdPath: resolve3(foundSkillMd)
    }] : [];
    const subDirResults = await Promise.all(entries.filter((entry) => entry.isDirectory() && !SKIP_DIRS.has(entry.name)).map((entry) => findSkillDirs(join2(dir, entry.name), depth + 1, maxDepth)));
    return [...currentDir, ...subDirResults.flat()];
  } catch {
    return [];
  }
}
async function sourceLockedSkillNames(basePath, isWithinRealBase) {
  const realLockPath = await realpath3(getLocalLockPath(basePath)).catch(() => null);
  if (!realLockPath || !isWithinRealBase(realLockPath))
    return [];
  try {
    return Object.keys((await readLocalLock(basePath)).skills);
  } catch (error) {
    if (diagnostics.SKILLS_INVALID_LOCAL_LOCK.is(error))
      return [];
    throw error;
  }
}
async function discoverSkills(basePath, subpath, options) {
  if (subpath && !isSubpathSafe(basePath, subpath))
    throw diagnostics.SKILLS_SUBPATH_OUTSIDE_REPO({ subpath });
  const skills = [];
  const seenNames = /* @__PURE__ */ new Set;
  const parsedSkillPaths = /* @__PURE__ */ new Set;
  const realBase = await realpath3(basePath).catch(() => null);
  const isWithinRealBase = (realTarget) => {
    if (realBase === null)
      return false;
    if (realTarget === realBase)
      return true;
    const prefix = realBase.endsWith(sep) ? realBase : realBase + sep;
    return realTarget.startsWith(prefix);
  };
  const searchPath = subpath ? join2(basePath, subpath) : basePath;
  const [lockedNamesList, pluginGroupings, rootSkillMd] = await Promise.all([
    sourceLockedSkillNames(basePath, isWithinRealBase),
    getPluginGroupings(searchPath),
    findSkillMdFile(searchPath)
  ]);
  const lockedSkillNames = new Set(lockedNamesList.map(normalizeSkillName));
  const enhanceSkill = (skill) => {
    const pluginName = pluginGroupings.get(resolve3(skill.path));
    if (pluginName !== undefined)
      skill.pluginName = pluginName;
    return skill;
  };
  const isInstalledProjectSkill = (skill) => {
    if (lockedSkillNames.size === 0)
      return false;
    const relativeDir = normalizeRelativePath(relative(basePath, skill.path));
    if (!AGENT_PROJECT_SKILL_DIRS.some((dir) => relativeDir === dir || relativeDir.startsWith(`${dir}/`)))
      return false;
    return lockedSkillNames.has(normalizeSkillName(skill.name)) || lockedSkillNames.has(normalizeSkillName(basename(skill.path)));
  };
  const parseSkillAt = async (skillMdFilePath) => {
    const skillMdPath = resolve3(skillMdFilePath);
    const realSkillMd = await realpath3(skillMdPath).catch(() => null);
    if (!realSkillMd || !isWithinRealBase(realSkillMd))
      return null;
    if (parsedSkillPaths.has(realSkillMd))
      return null;
    parsedSkillPaths.add(realSkillMd);
    return parseSkillMd(skillMdPath, options);
  };
  if (rootSkillMd) {
    const skill = await parseSkillAt(rootSkillMd);
    if (skill && !isInstalledProjectSkill(skill)) {
      skills.push(enhanceSkill(skill));
      seenNames.add(skill.name);
      if (!options?.fullDepth)
        return skills;
    }
  }
  const dirEntriesCache = /* @__PURE__ */ new Map;
  const readDirEntries = (dir) => {
    let pending = dirEntriesCache.get(dir);
    if (!pending) {
      pending = readdir(dir, { withFileTypes: true }).catch(() => null);
      dirEntriesCache.set(dir, pending);
    }
    return pending;
  };
  const resolveRealCase = async (base, relPath) => {
    let current = base;
    for (const segment of relPath.split(/[\\/]/)) {
      if (!segment || segment === ".")
        continue;
      const entries = await readDirEntries(current);
      if (!entries)
        return null;
      const lower = segment.toLowerCase();
      const dirs = entries.filter((entry) => entry.isDirectory() || entry.isSymbolicLink());
      const match = dirs.find((entry) => entry.name === segment) ?? dirs.find((entry) => entry.name.toLowerCase() === lower);
      if (!match)
        return null;
      const next = join2(current, match.name);
      if (match.isSymbolicLink()) {
        const realNext = await realpath3(next).catch(() => null);
        if (!realNext || !isWithinRealBase(realNext))
          return null;
      }
      current = next;
    }
    return current;
  };
  const [skillsShSearchDirs, pluginSkillPaths, resolvedPriorityDirs] = await Promise.all([
    getSkillsShSearchDirs(searchPath),
    getPluginSkillPaths(searchPath),
    Promise.all([...STANDARD_SKILL_DIRS, ...AGENT_PROJECT_SKILL_DIRS].map((dir) => resolveRealCase(searchPath, dir)))
  ]);
  const rawPriorityDirs = [
    searchPath,
    ...resolvedPriorityDirs.filter((dir) => dir !== null),
    ...skillsShSearchDirs
  ];
  const searchPathIsContainer = basename(resolve3(searchPath)) === "skills" && !await stat2(join2(searchPath, "skills")).then((stats) => stats.isDirectory()).catch(() => false);
  const deepContainerDirs = new Set(rawPriorityDirs.slice(searchPathIsContainer ? 0 : 1));
  const pluginSkillDirSet = new Set(pluginSkillPaths);
  const prioritySearchDirs = [];
  const seenPriorityDirs = /* @__PURE__ */ new Set;
  for (const dir of [...rawPriorityDirs, ...pluginSkillPaths])
    if (!seenPriorityDirs.has(dir)) {
      seenPriorityDirs.add(dir);
      prioritySearchDirs.push(dir);
    }
  const collectSkillDirsIn = async (dir, maxDepth, depth = 1, prefetchedEntries) => {
    const entries = prefetchedEntries !== undefined ? prefetchedEntries : await readdir(dir, { withFileTypes: true }).catch(() => null);
    if (!entries || entries.length === 0)
      return [];
    const childDirs = entries.filter((entry) => entry.isDirectory());
    if (childDirs.length === 0)
      return [];
    return (await Promise.all(childDirs.map(async (entry) => {
      const childDir = join2(dir, entry.name);
      const found = await findSkillMdFile(childDir);
      if (found) {
        const skillMdPath = resolve3(found);
        return [{
          skillDir: childDir,
          skillMdPath,
          realSkillMd: await realpath3(skillMdPath).catch(() => null)
        }];
      }
      if (depth >= maxDepth || CONTAINER_SKIP_DIRS.has(entry.name))
        return [];
      return collectSkillDirsIn(childDir, maxDepth, depth + 1);
    }))).flat();
  };
  const registerCandidates = async (candidates) => {
    const toParse = [];
    for (const candidate of candidates) {
      if (!candidate.realSkillMd || !isWithinRealBase(candidate.realSkillMd))
        continue;
      if (parsedSkillPaths.has(candidate.realSkillMd))
        continue;
      parsedSkillPaths.add(candidate.realSkillMd);
      toParse.push(candidate);
    }
    if (toParse.length === 0)
      return;
    const parsed = await Promise.all(toParse.map(({ skillMdPath }) => parseSkillMd(skillMdPath, options)));
    for (const skill of parsed) {
      if (!skill || !options?.includeDuplicateNames && seenNames.has(skill.name))
        continue;
      if (isInstalledProjectSkill(skill))
        continue;
      skills.push(enhanceSkill(skill));
      seenNames.add(skill.name);
    }
  };
  if (options?.knownSkillDirs?.length)
    await registerCandidates((await Promise.all(options.knownSkillDirs.map(async (dir) => {
      if (!realBase || !isSubpathSafe(basePath, dir))
        return null;
      const skillDir = await resolveRealCase(basePath, normalize(dir));
      if (!skillDir)
        return null;
      const realDir = await realpath3(skillDir).catch(() => null);
      if (!realDir || !isWithinRealBase(realDir))
        return null;
      const found = await findSkillMdFile(skillDir);
      if (!found)
        return null;
      const skillMdPath = resolve3(found);
      return {
        skillDir,
        skillMdPath,
        realSkillMd: await realpath3(skillMdPath).catch(() => null)
      };
    }))).filter((candidate) => candidate !== null));
  const priorityEntries = await Promise.all(prioritySearchDirs.map((dir) => readDirEntries(dir)));
  await registerCandidates((await Promise.all(prioritySearchDirs.map(async (dir, index) => {
    const entries = priorityEntries[index];
    if (!entries)
      return [];
    if (pluginSkillDirSet.has(dir) && !deepContainerDirs.has(dir)) {
      const found = await findSkillMdInEntries(dir, entries);
      if (found) {
        const skillMdPath = resolve3(found);
        return [{
          skillDir: dir,
          skillMdPath,
          realSkillMd: await realpath3(skillMdPath).catch(() => null)
        }];
      }
    }
    const maxDepth = deepContainerDirs.has(dir) ? 3 : 1;
    return collectSkillDirsIn(dir, maxDepth, 1, entries);
  }))).flat());
  if (skills.length === 0 || options?.fullDepth) {
    const allSkillDirs = await findSkillDirs(searchPath);
    await registerCandidates(await Promise.all(allSkillDirs.map(async ({ skillDir, skillMdPath }) => {
      return {
        skillDir,
        skillMdPath,
        realSkillMd: await realpath3(skillMdPath).catch(() => null)
      };
    })));
  }
  return skills;
}
function matchSkillName(skills, input, namesOf) {
  const lowerInput = input.toLowerCase();
  const exactMatches = skills.filter((skill) => namesOf(skill).some((name) => name.toLowerCase() === lowerInput));
  if (exactMatches.length > 0)
    return exactMatches;
  const normalizedInput = normalizeSkillName(input);
  return skills.filter((skill) => namesOf(skill).some((name) => normalizeSkillName(name) === normalizedInput));
}
function filterSkills(skills, inputNames) {
  const matched = new Set(inputNames.flatMap((input) => matchSkillName(skills, input, (skill) => [getSkillDisplayName(skill)])));
  return skills.filter((skill) => matched.has(skill));
}
function createSkillGlobMatcher(selector) {
  const lowerSelector = selector.toLowerCase();
  return (name) => posix.matchesGlob(name.toLowerCase(), lowerSelector);
}
function matchSkillGlob(skills, selector, namesOf) {
  const matchesName = createSkillGlobMatcher(selector);
  return skills.filter((skill) => (!isInternalSkill(skill.metadata) || shouldInstallInternalSkills()) && namesOf(skill).some(matchesName));
}
function matchSkillExclusions(skills, patterns, namesOf) {
  const excluded = /* @__PURE__ */ new Set;
  for (const pattern of patterns ?? []) {
    const name = pattern.replaceAll("\\,", ",");
    let matches = pattern === "*" ? skills : matchSkillName(skills, name, namesOf);
    if (matches.length === 0 && isSkillGlob(pattern)) {
      const matchesName = createSkillGlobMatcher(pattern);
      matches = skills.filter((skill) => namesOf(skill).some(matchesName));
    }
    for (const skill of matches)
      excluded.add(skill);
  }
  return excluded;
}
function filterSkillsForAdd(skills, selectors) {
  const matched = new Set(selectors.flatMap((selector) => {
    const namedMatches = filterSkills(skills, [selector]);
    if (namedMatches.length > 0 || !isSkillGlob(selector))
      return namedMatches;
    return matchSkillGlob(skills, selector, (skill) => [getSkillDisplayName(skill)]);
  }));
  return skills.filter((skill) => matched.has(skill));
}
var EVE_SUBAGENTS_DIR, AGENT_SPECS, AGENT_IDS, agentCache, agents, LEGACY_AGENT_PROJECT_SKILL_DIRS, AGENT_PROJECT_SKILL_DIRS, SKILLS_SH_CONFIG_FILE = "skills.sh.json", frontmatter_fast_exports, FRONTMATTER_RE, SIMPLE_KEY_NAME_RE, UNSUPPORTED_LINE_TERMINATOR_RE, MAX_FAST_LINE_LENGTH = 8192, UNSAFE_KEYS, YAML_LEADING_INDICATOR_RE, YAML_KEYWORD_RE, YAML_NUMBER_LIKE_RE, BAIL, EXCLUDE_FILES, EXCLUDE_DIRS, AGENTS_DIR = ".agents", SKILLS_SUBDIR = "skills", LOCAL_LOCK_FILE = "skills-lock.json", CURRENT_VERSION = 2, CONTAINER_SKIP_DIRS, SKIP_DIRS, STANDARD_SKILL_DIRS;
var init_discovery = __esm(() => {
  init_rolldown_runtime();
  init_diagnostics();
  init_clone_marker();
  init_file();
  EVE_SUBAGENTS_DIR = join2("agent", "subagents");
  AGENT_SPECS = {
    "aider-desk": {
      displayName: "AiderDesk",
      skillsDir: ".aider-desk/skills",
      globalSkillsDir: ".aider-desk/skills",
      detect: ".aider-desk"
    },
    amp: {
      displayName: "Amp",
      skillsDir: ".agents/skills",
      globalSkillsDir: ({ configHome }) => join2(configHome, "agents/skills"),
      detect: ({ configHome }) => existsSync(join2(configHome, "amp"))
    },
    antigravity: {
      displayName: "Antigravity",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".gemini/config/skills",
      globalReadsCanonical: false,
      showInUniversalPrompt: false,
      detect: ({ home }) => existsSync(join2(home, ".gemini/antigravity")) || existsSync(join2(home, ".gemini/antigravity-ide")) || existsSync(join2(home, ".gemini/config/skills")) || existsSync(join2(home, ".gemini/config/config.json"))
    },
    "antigravity-cli": {
      displayName: "Antigravity CLI",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".gemini/config/skills",
      globalReadsCanonical: false,
      showInUniversalPrompt: false,
      detect: ".gemini/antigravity-cli"
    },
    astrbot: {
      displayName: "AstrBot",
      skillsDir: "data/skills",
      globalSkillsDir: ".astrbot/data/skills",
      detect: ({ cwd, home }) => isAstrBotInstalled(cwd, home),
      detectProject: (cwd) => isAstrBotProjectInstalled(cwd)
    },
    "autohand-code": {
      displayName: "Autohand Code CLI",
      skillsDir: ".autohand/skills",
      globalSkillsDir: ({ home }) => join2(envHome("AUTOHAND_HOME", ".autohand", home), "skills"),
      detect: ({ home }) => existsSync(envHome("AUTOHAND_HOME", ".autohand", home))
    },
    augment: {
      displayName: "Augment",
      skillsDir: ".augment/skills",
      globalSkillsDir: ".augment/skills",
      detect: ".augment"
    },
    bob: {
      displayName: "IBM Bob",
      skillsDir: ".bob/skills",
      globalSkillsDir: ".bob/skills",
      detect: ".bob"
    },
    "claude-code": {
      displayName: "Claude Code",
      skillsDir: ".claude/skills",
      globalSkillsDir: ({ home }) => join2(envHome("CLAUDE_CONFIG_DIR", ".claude", home), "skills"),
      createProjectSkillsDirByDefault: true,
      useCommand: "claude",
      detect: ({ home }) => existsSync(envHome("CLAUDE_CONFIG_DIR", ".claude", home))
    },
    openclaw: {
      displayName: "OpenClaw",
      skillsDir: "skills",
      globalSkillsDir: ({ home }) => getOpenClawGlobalSkillsDir(home),
      detect: ({ home }) => existsSync(join2(home, ".openclaw")) || existsSync(join2(home, ".clawdbot")) || existsSync(join2(home, ".moltbot"))
    },
    cline: {
      displayName: "Cline",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".agents/skills",
      detect: ".cline"
    },
    "codearts-agent": {
      displayName: "CodeArts Agent",
      skillsDir: ".codeartsdoer/skills",
      globalSkillsDir: ".codeartsdoer/skills",
      detect: ".codeartsdoer"
    },
    codebuddy: {
      displayName: "CodeBuddy",
      skillsDir: ".codebuddy/skills",
      globalSkillsDir: ".codebuddy/skills",
      detect: ({ cwd, home }) => existsSync(join2(cwd, ".codebuddy")) || existsSync(join2(home, ".codebuddy"))
    },
    codemaker: {
      displayName: "Codemaker",
      skillsDir: ".codemaker/skills",
      globalSkillsDir: ".codemaker/skills",
      detect: ".codemaker"
    },
    codestudio: {
      displayName: "Code Studio",
      skillsDir: ".codestudio/skills",
      globalSkillsDir: ".codestudio/skills",
      detect: ".codestudio"
    },
    codex: {
      displayName: "Codex",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".agents/skills",
      useCommand: "codex",
      detect: ({ home }) => existsSync(envHome("CODEX_HOME", ".codex", home)) || existsSync("/etc/codex")
    },
    "command-code": {
      displayName: "Command Code",
      skillsDir: ".commandcode/skills",
      globalSkillsDir: ".commandcode/skills",
      detect: ".commandcode"
    },
    continue: {
      displayName: "Continue",
      skillsDir: ".continue/skills",
      globalSkillsDir: ".continue/skills",
      detect: ({ cwd, home }) => existsSync(join2(cwd, ".continue")) || existsSync(join2(home, ".continue"))
    },
    cortex: {
      displayName: "Cortex Code",
      skillsDir: ".cortex/skills",
      globalSkillsDir: ".snowflake/cortex/skills",
      detect: ".snowflake/cortex"
    },
    crush: {
      displayName: "Crush",
      skillsDir: ".crush/skills",
      globalSkillsDir: ".config/crush/skills",
      detect: ".config/crush"
    },
    cursor: {
      displayName: "Cursor",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".cursor/skills",
      detect: ".cursor"
    },
    deepagents: {
      displayName: "Deep Agents",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".deepagents/agent/skills",
      showInUniversalPrompt: false,
      detect: ".deepagents"
    },
    devin: {
      displayName: "Devin for Terminal",
      skillsDir: ".devin/skills",
      globalSkillsDir: ({ configHome }) => join2(configHome, "devin/skills"),
      detect: ({ configHome }) => existsSync(join2(configHome, "devin"))
    },
    dexto: {
      displayName: "Dexto",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".agents/skills",
      showInUniversalPrompt: false,
      detect: ".dexto"
    },
    droid: {
      displayName: "Droid",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".factory/skills",
      detect: ".factory"
    },
    eve: {
      displayName: "Eve",
      skillsDir: "agent/skills",
      globalSkillsDir: undefined,
      ownsCanonicalDir: true,
      transformSkillMd: stripIgnoredEveFrontmatter,
      supportsFlatMarkdownSkill: true,
      subagents: {
        discover: getEveSubagents,
        getSkillsDir: getEveSubagentSkillsDir,
        formatHint: (safeName) => `agent/subagents/${safeName}/skills`,
        promptMessage: "Where should Eve skills be installed?"
      },
      projectExclusive: {
        targetLabel: "eve agent",
        formatInstallPrompt: (subject) => `Detected an eve project. Install ${subject} for your eve agent to use?`
      },
      detect: ({ cwd }) => existsSync(join2(cwd, "agent")) && packageJsonHasDependency(join2(cwd, "package.json"), "eve")
    },
    firebender: {
      displayName: "Firebender",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".firebender/skills",
      showInUniversalPrompt: false,
      detect: ".firebender"
    },
    forgecode: {
      displayName: "ForgeCode",
      skillsDir: ".forge/skills",
      globalSkillsDir: ".forge/skills",
      detect: ".forge"
    },
    fx: {
      displayName: "fx",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".agents/skills",
      detect: ".fx"
    },
    "gemini-cli": {
      displayName: "Gemini CLI",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".gemini/skills",
      detect: ".gemini"
    },
    "github-copilot": {
      displayName: "GitHub Copilot",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".copilot/skills",
      detect: ".copilot"
    },
    goose: {
      displayName: "Goose",
      skillsDir: ".agents/skills",
      globalSkillsDir: ({ configHome }) => join2(configHome, "goose/skills"),
      detect: ({ configHome }) => existsSync(join2(configHome, "goose"))
    },
    grok: {
      displayName: "Grok Build",
      skillsDir: ".grok/skills",
      globalSkillsDir: ({ home }) => join2(envHome("GROK_HOME", ".grok", home), "skills"),
      detect: ({ home }) => existsSync(envHome("GROK_HOME", ".grok", home))
    },
    "hermes-agent": {
      displayName: "Hermes Agent",
      skillsDir: ".hermes/skills",
      globalSkillsDir: ({ home }) => join2(envHome("HERMES_HOME", ".hermes", home), "skills"),
      detect: ({ home }) => existsSync(envHome("HERMES_HOME", ".hermes", home))
    },
    "inference-sh": {
      displayName: "inference.sh",
      skillsDir: ".inferencesh/skills",
      globalSkillsDir: ".inferencesh/skills",
      detect: ".inferencesh"
    },
    jazz: {
      displayName: "Jazz",
      skillsDir: ".jazz/skills",
      globalSkillsDir: ".jazz/skills",
      detect: ({ cwd, home }) => existsSync(join2(home, ".jazz")) || existsSync(join2(cwd, ".jazz"))
    },
    junie: {
      displayName: "Junie",
      skillsDir: ".junie/skills",
      globalSkillsDir: ".junie/skills",
      detect: ".junie"
    },
    "iflow-cli": {
      displayName: "iFlow CLI",
      skillsDir: ".iflow/skills",
      globalSkillsDir: ".iflow/skills",
      detect: ".iflow"
    },
    kilo: {
      displayName: "Kilo Code",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".kilo/skills",
      detect: ({ home }) => existsSync(join2(home, ".kilo")) || existsSync(join2(home, ".kilocode"))
    },
    kimchi: {
      displayName: "Kimchi",
      skillsDir: ".kimchi/skills",
      globalSkillsDir: ".config/kimchi/harness/skills",
      detect: ({ home }) => isKimchiInstalled(home)
    },
    "kimi-code-cli": {
      displayName: "Kimi Code CLI",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".agents/skills",
      detect: ({ home }) => existsSync(join2(home, ".kimi-code")) || existsSync(join2(home, ".kimi"))
    },
    "kiro-cli": {
      displayName: "Kiro CLI",
      skillsDir: ".kiro/skills",
      globalSkillsDir: ".kiro/skills",
      detect: ".kiro"
    },
    kode: {
      displayName: "Kode",
      skillsDir: ".kode/skills",
      globalSkillsDir: ".kode/skills",
      detect: ".kode"
    },
    lingma: {
      displayName: "Lingma",
      skillsDir: ".lingma/skills",
      globalSkillsDir: ".lingma/skills",
      detect: ".lingma"
    },
    loaf: {
      displayName: "Loaf",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".agents/skills",
      showInUniversalPrompt: false,
      detect: ".loaf"
    },
    mcpjam: {
      displayName: "MCPJam",
      skillsDir: ".mcpjam/skills",
      globalSkillsDir: ".mcpjam/skills",
      detect: ".mcpjam"
    },
    "minimax-code": {
      displayName: "MiniMax Code",
      skillsDir: ".minimax/skills",
      globalSkillsDir: ".minimax/skills",
      detect: ({ home }) => isMiniMaxCodeInstalled(home)
    },
    "mistral-vibe": {
      displayName: "Mistral Vibe",
      skillsDir: ".vibe/skills",
      globalSkillsDir: ({ home }) => join2(envHome("VIBE_HOME", ".vibe", home), "skills"),
      detect: ({ home }) => existsSync(envHome("VIBE_HOME", ".vibe", home))
    },
    moxby: {
      displayName: "Moxby",
      skillsDir: ".moxby/skills",
      globalSkillsDir: ".moxby/skills",
      detect: ".moxby"
    },
    mux: {
      displayName: "Mux",
      skillsDir: ".mux/skills",
      globalSkillsDir: ".mux/skills",
      detect: ".mux"
    },
    opencode: {
      displayName: "OpenCode",
      skillsDir: ".agents/skills",
      globalSkillsDir: ({ configHome }) => join2(configHome, "opencode/skills"),
      detect: ({ configHome }) => existsSync(join2(configHome, "opencode"))
    },
    openhands: {
      displayName: "OpenHands",
      skillsDir: ".openhands/skills",
      globalSkillsDir: ".openhands/skills",
      detect: ".openhands"
    },
    ona: {
      displayName: "Ona",
      skillsDir: ".ona/skills",
      globalSkillsDir: ".ona/skills",
      detect: ".ona"
    },
    pi: {
      displayName: "Pi",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".agents/skills",
      detect: ".pi/agent"
    },
    "posit-assistant": {
      displayName: "Posit Assistant",
      skillsDir: ".posit/assistant/skills",
      globalSkillsDir: ".posit/assistant/skills",
      detect: ({ home }) => isPositAssistantInstalled(home)
    },
    qoder: {
      displayName: "Qoder",
      skillsDir: ".qoder/skills",
      globalSkillsDir: ".qoder/skills",
      detect: ".qoder"
    },
    "qoder-cn": {
      displayName: "Qoder CN",
      skillsDir: ".qoder/skills",
      globalSkillsDir: ".qoder-cn/skills",
      detect: ".qoder-cn"
    },
    "qwen-code": {
      displayName: "Qwen Code",
      skillsDir: ".qwen/skills",
      globalSkillsDir: ".qwen/skills",
      detect: ".qwen"
    },
    replit: {
      displayName: "Replit",
      skillsDir: ".agents/skills",
      globalSkillsDir: ({ configHome }) => join2(configHome, "agents/skills"),
      showInUniversalList: false,
      excludeFromFindSkills: true,
      detect: ({ cwd }) => existsSync(join2(cwd, ".replit"))
    },
    reasonix: {
      displayName: "Reasonix",
      skillsDir: ".reasonix/skills",
      globalSkillsDir: ({ home }) => join2(getReasonixHome(home), "skills"),
      detect: ({ home }) => existsSync(getReasonixHome(home))
    },
    rovodev: {
      displayName: "Rovo Dev",
      skillsDir: ".rovodev/skills",
      globalSkillsDir: ".rovodev/skills",
      detect: ".rovodev"
    },
    roo: {
      displayName: "Roo Code",
      skillsDir: ".roo/skills",
      globalSkillsDir: ".roo/skills",
      detect: ".roo"
    },
    "sarvam-code": {
      displayName: "Sarvam Code",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".agents/skills",
      showInUniversalPrompt: false,
      useCommand: "sarvam-code",
      detect: ({ home }) => existsSync(envHome("SARVAM_HOME", ".sarvam", home))
    },
    "tabnine-cli": {
      displayName: "Tabnine CLI",
      skillsDir: ".tabnine/agent/skills",
      globalSkillsDir: ".tabnine/agent/skills",
      detect: ".tabnine"
    },
    terramind: {
      displayName: "Terramind",
      skillsDir: ".terramind/skills",
      globalSkillsDir: ".terramind/skills",
      detect: ".terramind"
    },
    tinycloud: {
      displayName: "Tinycloud",
      skillsDir: ".tinycloud/skills",
      globalSkillsDir: ".tinycloud/skills",
      detect: ".tinycloud"
    },
    trae: {
      displayName: "Trae",
      skillsDir: ".trae/skills",
      globalSkillsDir: ".trae/skills",
      detect: ".trae"
    },
    "trae-cn": {
      displayName: "Trae CN",
      skillsDir: ".trae/skills",
      globalSkillsDir: ".trae-cn/skills",
      detect: ".trae-cn"
    },
    warp: {
      displayName: "Warp",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".agents/skills",
      detect: ".warp"
    },
    windsurf: {
      displayName: "Windsurf",
      skillsDir: ".windsurf/skills",
      globalSkillsDir: ".codeium/windsurf/skills",
      detect: ".codeium/windsurf"
    },
    zed: {
      displayName: "Zed",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".agents/skills",
      detect: ({ configHome }) => {
        const zedAppDataHome = process.env.APPDATA?.trim();
        const zedFlatpakConfigHome = process.env.FLATPAK_XDG_CONFIG_HOME?.trim();
        return existsSync(join2(configHome, "zed")) || !!zedAppDataHome && existsSync(join2(zedAppDataHome, "Zed")) || !!zedFlatpakConfigHome && existsSync(join2(zedFlatpakConfigHome, "zed"));
      }
    },
    zcode: {
      displayName: "ZCode",
      skillsDir: ".zcode/skills",
      globalSkillsDir: ".zcode/skills",
      detect: ({ home }) => isZCodeInstalled(home)
    },
    zencoder: {
      displayName: "Zencoder",
      skillsDir: ".agents/skills",
      globalSkillsDir: ".agents/skills",
      detect: ".zencoder"
    },
    zenflow: {
      displayName: "Zenflow",
      skillsDir: ".zencoder/skills",
      globalSkillsDir: ".zencoder/skills",
      detect: ".zencoder"
    },
    neovate: {
      displayName: "Neovate",
      skillsDir: ".neovate/skills",
      globalSkillsDir: ".neovate/skills",
      detect: ".neovate"
    },
    pochi: {
      displayName: "Pochi",
      skillsDir: ".pochi/skills",
      globalSkillsDir: ".pochi/skills",
      detect: ".pochi"
    },
    promptscript: {
      displayName: "PromptScript",
      skillsDir: ".agents/skills",
      globalSkillsDir: undefined,
      showInUniversalPrompt: false,
      detect: ({ cwd }) => existsSync(join2(cwd, ".promptscript")) || existsSync(join2(cwd, "promptscript.yaml"))
    },
    adal: {
      displayName: "AdaL",
      skillsDir: ".adal/skills",
      globalSkillsDir: ".adal/skills",
      detect: ".adal"
    },
    universal: {
      displayName: "Universal",
      skillsDir: ".agents/skills",
      globalSkillsDir: ({ configHome }) => join2(configHome, "agents/skills"),
      showInUniversalList: false,
      detect: () => false
    }
  };
  AGENT_IDS = Object.keys(AGENT_SPECS);
  agentCache = /* @__PURE__ */ new Map;
  agents = new Proxy({}, {
    get(_target, prop) {
      if (typeof prop === "string" && isValidAgentId(prop))
        return getAgent(prop);
    },
    has(_target, prop) {
      return typeof prop === "string" && isValidAgentId(prop);
    },
    ownKeys() {
      return AGENT_IDS;
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (typeof prop === "string" && isValidAgentId(prop))
        return {
          configurable: true,
          enumerable: true,
          get: () => getAgent(prop)
        };
    }
  });
  LEGACY_AGENT_PROJECT_SKILL_DIRS = [
    ".cline/skills",
    ".codex/skills",
    ".factory/skills",
    ".github/skills",
    ".goose/skills",
    ".kilo/skills",
    ".kilocode/skills",
    ".opencode/skills",
    ".pi/skills",
    ".zencoder/skills"
  ];
  AGENT_PROJECT_SKILL_DIRS = [.../* @__PURE__ */ new Set([...AGENT_IDS.map((id) => AGENT_SPECS[id].skillsDir), ...LEGACY_AGENT_PROJECT_SKILL_DIRS])].filter((dir) => dir !== "skills").sort();
  frontmatter_fast_exports = /* @__PURE__ */ __exportAll({ parseFrontmatterAsync: () => parseFrontmatterAsync });
  FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;
  SIMPLE_KEY_NAME_RE = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
  UNSUPPORTED_LINE_TERMINATOR_RE = /[\r\u0085\u2028\u2029]/;
  UNSAFE_KEYS = /* @__PURE__ */ new Set([
    "__proto__",
    "constructor",
    "prototype"
  ]);
  YAML_LEADING_INDICATOR_RE = /^[-?:,[\]{}#&*!|>'"%@`]/;
  YAML_KEYWORD_RE = /^(?:true|false|null|~|yes|no|on|off)$/i;
  YAML_NUMBER_LIKE_RE = /^[+-]?(?:\d|\.\d|0x|0o|\.inf|\.nan)/i;
  BAIL = /* @__PURE__ */ Symbol("bail");
  EXCLUDE_FILES = /* @__PURE__ */ new Set(["metadata.json"]);
  EXCLUDE_DIRS = /* @__PURE__ */ new Set([
    ".git",
    "__pycache__",
    "__pypackages__"
  ]);
  CONTAINER_SKIP_DIRS = /* @__PURE__ */ new Set([
    "node_modules",
    ".git",
    "__pycache__"
  ]);
  SKIP_DIRS = /* @__PURE__ */ new Set([
    ...CONTAINER_SKIP_DIRS,
    "dist",
    "build"
  ]);
  STANDARD_SKILL_DIRS = [
    "skills",
    "skills/.curated",
    "skills/.experimental",
    "skills/.system"
  ];
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/libs/@simple-git/args-pathspec.mjs
function c3(...n) {
  const e = new String(n);
  return t.set(e, n), e;
}
function r2(n) {
  return n instanceof String && t.has(n);
}
function o2(n) {
  return t.get(n) ?? [];
}
var t;
var init_args_pathspec = __esm(() => {
  t = /* @__PURE__ */ new WeakMap;
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/libs/@simple-git/argv-parser.mjs
function* M2(e, t) {
  const n = t === "global";
  for (const a of e)
    a.isGlobal === n && (yield a);
}
function Z2(e, t) {
  for (const { name: a } of M2(e, "task")) {
    if (Y2.has(a))
      return S(true, t, a === "--rename-section");
    if (J.has(a))
      return S(false, t);
  }
  const n = t.at(0)?.toLowerCase();
  return n === undefined ? null : X.has(n) ? S(true, t.slice(1), n === "rename-section") : Q2.has(n) ? S(false, t.slice(1)) : t.length === 1 ? S(false, t) : S(true, t);
}
function S(e = false, t = [], n = false) {
  const a = t.at(0)?.toLowerCase();
  return a === undefined ? null : {
    isWrite: e,
    isRead: !e,
    key: a,
    value: t.at(1),
    rename: n
  };
}
function ee(e, t) {
  return t.isWrite && t.value !== undefined ? {
    scope: e,
    key: t.key,
    value: t.value,
    rename: t.rename
  } : {
    key: t.key,
    scope: e
  };
}
function te(e) {
  const t = e?.indexOf("=") || -1;
  return !e || t < 0 ? null : {
    key: e.slice(0, t).trim().toLowerCase(),
    value: e.slice(t + 1)
  };
}
function ne(e) {
  for (const { name: t } of M2(e, "task"))
    switch (t) {
      case "--global":
        return "global";
      case "--system":
        return "system";
      case "--worktree":
        return "worktree";
      case "--local":
        return "local";
      case "--file":
      case "-f":
        return "file";
    }
  return "local";
}
function ae({ name: e }) {
  if (e === "-c" || e === "--config")
    return "inline";
  if (e === "--config-env")
    return "env";
}
function* oe(e) {
  for (const t of e) {
    const n = ae(t), a = n && te(t.value);
    a && (yield {
      ...a,
      scope: n
    });
  }
}
function se(e, t, n) {
  const a = {
    read: [],
    write: [...oe(t)]
  };
  return e === "config" && re(a, ne(t), Z2(t, n)), a;
}
function re(e, t, n) {
  if (n === null)
    return;
  const a = ee(t, n);
  n.isWrite ? e.write.push(a) : e.read.push(a);
}
function j2(e) {
  const t = le[e ?? ""] ?? ie;
  return {
    short: new Map([["c", false], ...t.short.entries()]),
    long: t.long
  };
}
function $(e, t = O) {
  if (e.startsWith("--")) {
    const n = e.indexOf("=");
    if (n > 2)
      return [{
        name: e.slice(0, n),
        value: e.slice(n + 1),
        needsNext: false
      }];
    const a = e.slice(2);
    return [{
      name: e,
      needsNext: t.long.has(a)
    }];
  }
  if (e.length === 2) {
    const n = e.charAt(1);
    return [{
      name: e,
      needsNext: t.short.get(n) === true
    }];
  }
  return ce(e, t.short);
}
function ce(e, t) {
  const n = e.slice(1).split(""), a = [];
  for (let o = 0;o < n.length; o++) {
    const s = n[o], r = t.get(s);
    if (r === undefined)
      return [{
        name: e,
        needsNext: false
      }];
    if (r) {
      const i = n.slice(o + 1).join("");
      if (i && ![...i].every((v) => t.has(v)))
        return a.push({
          name: `-${s}`,
          value: i,
          needsNext: false
        }), a;
    }
    a.push({
      name: `-${s}`,
      needsNext: r
    });
  }
  return a;
}
function D(e, t = []) {
  let n = 0;
  for (;n < e.length; ) {
    const a = String(e[n]);
    if (!a.startsWith("-") || a.length < 2)
      break;
    const o = $(a);
    let s = n + 1;
    for (const r of o) {
      const i = {
        name: r.name,
        value: r.value,
        absorbedNext: false,
        isGlobal: true
      };
      r.needsNext && i.value === undefined && s < e.length && (i.value = String(e[s]), i.absorbedNext = true, s++), t.push(i);
    }
    n = s;
  }
  return {
    flags: t,
    taskIndex: n
  };
}
function A2(e, t) {
  const n = e ? fe[e] : undefined;
  return !!n && (n.size === 0 || n.has(t[0]));
}
function Ke(...e) {
  const { taskIndex: t } = D(e);
  if (t >= e.length)
    return false;
  const n = String(e[t]).toLowerCase(), a = e.slice(t + 1).find((o) => !r2(o) && !String(o).startsWith("-"));
  return A2(n, a === undefined ? [] : [String(a)]);
}
function ue(e, t, n = []) {
  const a = j2(t), o$1 = [], s = [];
  let r$1 = 0;
  for (;r$1 < e.length; ) {
    const i = e[r$1];
    if (r2(i)) {
      s.push(...o2(i)), r$1++;
      continue;
    }
    const g = String(i);
    if (g === "--") {
      for (let w = r$1 + 1;w < e.length; w++) {
        const d = e[w];
        r2(d) ? s.push(...o2(d)) : s.push(String(d));
      }
      break;
    }
    if (!g.startsWith("-") || g.length < 2) {
      o$1.push(g), r$1++;
      continue;
    }
    const v = $(g, a);
    let p = r$1 + 1;
    for (const w of v) {
      const d = {
        name: w.name,
        value: w.value,
        absorbedNext: false,
        isGlobal: false
      };
      w.needsNext && d.value === undefined && p < e.length && !r2(e[p]) ? (d.value = String(e[p]), d.absorbedNext = true, p++) : de(w, d, e[p]) && (d.value = String(e[p])), n.push(d);
    }
    r$1 = p;
  }
  if (A2(t, o$1)) {
    for (const i of s)
      if (i.startsWith("-") && i.length > 1)
        for (const g of $(i, a))
          n.push({
            name: g.name,
            value: g.value,
            absorbedNext: false,
            isGlobal: false
          });
  }
  return {
    flags: n,
    positionals: o$1,
    pathspecs: s
  };
}
function de(e, t, n) {
  return e.name === "-c" && !e.needsNext && t.value === undefined && typeof n == "string" && !n.startsWith("-") && n.includes("=");
}
function* me({ write: e }) {
  for (const t of e) {
    if (t.rename) {
      yield {
        category: "allowUnsafeConfigRename",
        level: "default",
        message: `Renaming config section ${t.key} is not permitted without enabling allowUnsafeConfigRename`
      };
      continue;
    }
    for (const n of be) {
      const a = n(t.key);
      if (a) {
        yield a;
        break;
      }
    }
  }
}
function c4(e, t, n = String(e), a = "default") {
  const o = typeof e == "string" ? new RegExp(`\\s*${e.toLowerCase()}`) : e;
  return function(r) {
    if (o.test(r))
      return {
        category: t,
        level: a,
        message: `Configuring ${n} is not permitted without enabling ${t}`,
        configKey: r
      };
  };
}
function f2(e, t) {
  return c4(new RegExp(`\\s*${e.toLowerCase().replace(/\./g, "(..+)?.")}`), t, e);
}
function* ye(e, t) {
  for (const n of t)
    for (const a of xe) {
      const o = a(e, n);
      o && (yield o);
    }
}
function u3(e, t, n, { name: a = String(t), exceptTask: o, globalOnly: s = false, withValue: r = false, level: i = "default" } = {}) {
  const g = typeof t == "string" ? new RegExp(`\\s*${t.toLowerCase()}`) : t, v = `Use of ${e ? `${e} with option ` : ""}${a} is not permitted without enabling ${n}`;
  return function(w, d) {
    if (!(e && w !== e) && !(o && w === o) && !(s && !d.isGlobal) && !(r && d.value === undefined) && g.test(d.name))
      return {
        category: n,
        level: i,
        message: v
      };
  };
}
function K2(e, t, n) {
  return [...ye(e, t), ...me(n)];
}
function Ie(...e) {
  const { flags: t, taskIndex: n } = D(e), a = n < e.length ? String(e[n]).toLowerCase() : null, { positionals: s, pathspecs: r } = ue(a !== null ? e.slice(n + 1) : [], a, t), i = se(a, t, s);
  return {
    task: a,
    flags: t.map(Se),
    paths: r,
    config: i,
    vulnerabilities: Ue(K2(a, t, i))
  };
}
function Ue(e) {
  return Object.defineProperty(e, "vulnerabilities", { value: e });
}
function Se({ value: e, name: t }) {
  return e !== undefined ? {
    name: t,
    value: e
  } : { name: t };
}
function Ee(e) {
  const t = /* @__PURE__ */ new Set, n = [];
  for (const a of e) {
    const o = String(a).trim().toLowerCase();
    o && (o.includes("*") ? n.push(new RegExp(`^${o.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`)) : t.add(o));
  }
  return (a) => {
    const o = a.trim().toLowerCase();
    return t.has(o) || n.some((s) => s.test(o));
  };
}
function V(e) {
  return Object.hasOwn(B, e);
}
function* ke(e) {
  const t = parseInt(e.git_config_count ?? "0", 10);
  for (let n = 0;n < t; n++) {
    const a = e[`git_config_key_${n}`], o = e[`git_config_value_${n}`];
    a !== undefined && (yield {
      key: a.toLowerCase().trim(),
      value: o,
      scope: "env"
    });
  }
}
function* _e(e, t) {
  for (const n of Object.keys(e))
    if (V(n) && e[n] !== t[n]) {
      const a = B[n];
      yield {
        category: a,
        level: "recommended",
        message: `Use of "${n.toUpperCase()}" with a value other than the inherited one is not permitted without enabling ${a}`,
        envKey: n
      };
    }
}
function* $e(e) {
  for (const t of Object.keys(e))
    if (z(t)) {
      const n = I[t];
      yield {
        category: n,
        level: "default",
        message: `Use of "${t.toUpperCase()}" is not permitted without enabling ${n}`,
        envKey: t
      };
    }
}
function z(e) {
  return Object.hasOwn(I, e);
}
function Pe(e) {
  const t = String(e).toLowerCase().trim();
  return t.startsWith("git_") || z(t);
}
function W2(e) {
  const t = {};
  for (const [n, a] of Object.entries(e)) {
    const o = n.toLowerCase().trim();
    (Pe(o) || V(o)) && (t[o] = String(a));
  }
  return t;
}
function Ve(e, t = {}) {
  const n = W2(e), a = {
    read: [],
    write: [...ke(n)]
  };
  return {
    config: a,
    vulnerabilities: [
      ...$e(n),
      ..._e(n, W2(t)),
      ...K2(null, [], a)
    ]
  };
}
function k(e) {
  return e === undefined || !Te.has(e);
}
function P3(e) {
  q.test(e) && m3(`interpolated value ${b3(e)} would select a git remote helper transport`);
}
function Ne(e, t) {
  if (!e.startsWith("-") || e === "--" || e.length < 2 || e.includes("="))
    return false;
  if (e.startsWith("--"))
    return true;
  const n = j2(t), a = $(e, n), o = a[a.length - 1];
  return a.length === 1 && o.name === e && e.length > 2 ? true : [...e.slice(1)].some((s) => !n.short.has(s)) || o.needsNext;
}
function m3(e) {
  throw new Re(e);
}
function Ge(e) {
  return Array.isArray(e) && Array.isArray(e.raw) && Object.isFrozen(e);
}
function b3(e) {
  return JSON.stringify(String(e));
}
function G(e) {
  let t;
  if (e instanceof F) {
    t = e.value;
    const n = e.validate(t);
    n && m3(`interpolated value ${b3(t)} is rejected: ${n}`);
  } else
    typeof e == "string" ? t = e : typeof e == "number" && Number.isFinite(e) ? t = String(e) : m3(`interpolated values must be strings, finite numbers or arrays of them, received ${typeof e}`);
  return We.test(t) && m3(`interpolated value ${b3(t)} contains control characters`), t;
}
function Me(e, t) {
  const n = [];
  let a = [];
  const o = () => {
    a.length && (n.push(a), a = []);
  };
  return e.forEach((s, r) => {
    for (const i of s.split(/(\s+)/))
      /^\s+$/.test(i) ? o() : i && a.push({ text: i });
    r < t.length && a.push({
      text: "",
      value: t[r]
    });
  }), o(), n;
}
function He(e, t) {
  Ge(e) || m3("must be used as a tagged template literal");
  const n = [];
  let a, o$2 = false, s, r$2 = false, i = false;
  const g = [], v = () => A2(a, g);
  for (const p of Me(e, t)) {
    if (p.every((l) => !("value" in l))) {
      const l = p.map((x) => x.text).join("");
      n.push(l), s = l, a !== undefined && !o$2 && (l === "--" ? (r$2 ? i = true : o$2 = true, r$2 = false) : r$2 ? r$2 = false : (r$2 = Ne(l, a), l.startsWith("-") || g.push(l))), a === undefined && !l.startsWith("-") && !N.has(n.at(-2) ?? "") && (a = l);
      continue;
    }
    const d = !("value" in p[0]);
    s !== undefined && T2.has(s) && !d && m3('configuration keys must be written literally, use "-c some.key=${value}" rather than "-c ${value}"');
    const H = d && (p[0].text.startsWith("-") || s !== undefined && N.has(s));
    if (a === undefined && !H && m3('the git sub-command must be written literally, interpolated values before it can only be used as option values, for example "-c user.name=${name}"'), r$2 = false, p.length === 1) {
      const { value: l } = p[0];
      if (r2(l))
        (v() || i) && o2(l).some((x) => x.startsWith("-")) && m3(v() ? `pathspec value ${b3(l)} would be read as an option, "git ${a}" passes the arguments after "--" to "git fetch"` : `pathspec value ${b3(l)} would be read as an option, an earlier "--" is the value of an option rather than the end of the options`), k(a) && o2(l).forEach(P3), n.push(l);
      else
        for (const x of Array.isArray(l) ? l : [l]) {
          const U = G(x);
          k(a) && P3(U), U.startsWith("-") && !o$2 && m3(i ? `interpolated value ${b3(U)} would be read as an option, the earlier "--" is the value of an option rather than the end of the options, write "--" after a non-option argument or use "--option=\${value}"` : `interpolated value ${b3(U)} would be read as an option, values that may start with "-" must follow "--" or be wrapped with pathspec()`), U.startsWith("-") && v() && m3(`interpolated value ${b3(U)} would be read as an option, "git ${a}" passes the arguments after "--" to "git fetch"`), n.push(U);
        }
      s = undefined;
      continue;
    }
    let h = "", y = -1;
    for (const l of p)
      if ("value" in l) {
        (Array.isArray(l.value) || r2(l.value)) && m3("arrays and pathspecs must be interpolated as a standalone argument"), y < 0 && (y = h.length);
        const x = G(l.value);
        k(a) && P3(x), h += x;
      } else
        h += l.text;
    if (y === 0 && h.startsWith("-") && (!o$2 || v()) && m3(`interpolated value ${b3(h)} would be read as an option`), y > 0 && h.startsWith("-") && !o$2) {
      const l = h.indexOf("=");
      (l < 0 || l >= y) && m3('interpolated values in options must follow "=", for example "--message=${value}"');
    }
    if (s !== undefined && T2.has(s)) {
      const l = h.indexOf("=");
      (l < 0 || l >= y) && m3('configuration keys must be written literally, use "-c some.key=${value}" rather than "-c ${value}"');
    }
    const L = k(a) ? q.exec(h)?.[0] : undefined;
    L && y < L.length && m3(`interpolated value in ${b3(h)} would select a git remote helper transport`);
    const R = /^(?:--config(?:-env)?=|-c(?=.))/.exec(h)?.[0];
    if (R && !o$2) {
      const l = h.indexOf("=", R.length);
      (l < 0 || l >= y) && m3('configuration keys must be written literally, use "--config=some.key=${value}"');
    }
    n.push(h), s = undefined;
  }
  return a === undefined && m3("no git sub-command supplied"), n;
}
var Y2, J, X, Q2, O, le, ie, fe, be, E2, xe, Ce, Be, I, B, F = class {
  constructor(t, n) {
    this.value = t, this.validate = n;
  }
}, Re, We, q, Te, T2, N;
var init_argv_parser = __esm(() => {
  init_args_pathspec();
  Y2 = /* @__PURE__ */ new Set([
    "--add",
    "--edit",
    "--remove-section",
    "--rename-section",
    "--replace-all",
    "--unset",
    "--unset-all",
    "-e"
  ]);
  J = /* @__PURE__ */ new Set([
    "--get",
    "--get-all",
    "--get-color",
    "--get-colorbool",
    "--get-regexp",
    "--get-urlmatch",
    "--list",
    "-l"
  ]);
  X = /* @__PURE__ */ new Set([
    "edit",
    "remove-section",
    "rename-section",
    "set",
    "unset"
  ]);
  Q2 = /* @__PURE__ */ new Set([
    "get",
    "get-color",
    "get-colorbool",
    "list"
  ]);
  O = {
    short: /* @__PURE__ */ new Map([
      ["C", true],
      ["P", false],
      ["h", false],
      ["p", false],
      ["v", false],
      ["c", true]
    ]),
    long: /* @__PURE__ */ new Set([
      "attr-source",
      "config-env",
      "exec-path",
      "git-dir",
      "list-cmds",
      "namespace",
      "super-prefix",
      "work-tree"
    ])
  };
  le = {
    archive: {
      short: /* @__PURE__ */ new Map([["c", false]]),
      long: /* @__PURE__ */ new Set
    },
    clone: {
      short: /* @__PURE__ */ new Map([
        ["b", true],
        ["c", true],
        ["j", true],
        ["l", false],
        ["n", false],
        ["o", true],
        ["q", false],
        ["s", false],
        ["u", true]
      ]),
      long: /* @__PURE__ */ new Set([
        "branch",
        "config",
        "jobs",
        "origin",
        "upload-pack",
        "u",
        "template"
      ])
    },
    commit: {
      short: /* @__PURE__ */ new Map([
        ["C", true],
        ["F", true],
        ["c", true],
        ["m", true],
        ["t", true]
      ]),
      long: /* @__PURE__ */ new Set([
        "file",
        "message",
        "reedit-message",
        "reuse-message",
        "template"
      ])
    },
    config: {
      short: /* @__PURE__ */ new Map([
        ["e", false],
        ["f", true],
        ["l", false]
      ]),
      long: /* @__PURE__ */ new Set([
        "blob",
        "comment",
        "default",
        "file",
        "type",
        "value"
      ])
    },
    difftool: {
      short: /* @__PURE__ */ new Map([
        ["d", false],
        ["g", false],
        ["h", false],
        ["t", true],
        ["x", true],
        ["y", false]
      ]),
      long: /* @__PURE__ */ new Set(["extcmd", "tool"])
    },
    fetch: {
      short: /* @__PURE__ */ new Map,
      long: /* @__PURE__ */ new Set(["upload-pack"])
    },
    grep: {
      short: /* @__PURE__ */ new Map([["c", false]]),
      long: /* @__PURE__ */ new Set
    },
    init: {
      short: /* @__PURE__ */ new Map,
      long: /* @__PURE__ */ new Set(["template"])
    },
    notes: {
      short: /* @__PURE__ */ new Map([
        ["C", true],
        ["F", true],
        ["c", true],
        ["m", true]
      ]),
      long: /* @__PURE__ */ new Set([
        "file",
        "message",
        "reedit-message",
        "reuse-message"
      ])
    },
    pull: {
      short: /* @__PURE__ */ new Map,
      long: /* @__PURE__ */ new Set(["upload-pack"])
    },
    push: {
      short: /* @__PURE__ */ new Map,
      long: /* @__PURE__ */ new Set(["exec", "receive-pack"])
    },
    rebase: {
      short: /* @__PURE__ */ new Map([
        ["X", true],
        ["f", false],
        ["i", false],
        ["k", false],
        ["m", false],
        ["n", false],
        ["q", false],
        ["r", false],
        ["s", true],
        ["v", false],
        ["x", true]
      ]),
      long: /* @__PURE__ */ new Set([
        "exec",
        "onto",
        "strategy",
        "strategy-option"
      ])
    },
    "send-email": {
      short: /* @__PURE__ */ new Map,
      long: /* @__PURE__ */ new Set([
        "cc-cmd",
        "header-cmd",
        "sendmail-cmd",
        "to-cmd"
      ])
    },
    switch: {
      short: /* @__PURE__ */ new Map([["C", true], ["c", true]]),
      long: /* @__PURE__ */ new Set([
        "create",
        "force-create",
        "orphan"
      ])
    }
  };
  ie = {
    short: /* @__PURE__ */ new Map,
    long: /* @__PURE__ */ new Set
  };
  fe = {
    pull: /* @__PURE__ */ new Set,
    remote: /* @__PURE__ */ new Set(["update"]),
    subtree: /* @__PURE__ */ new Set(["add", "pull"])
  };
  be = [
    c4(/^sendemail\.(.+\.)?(sendmailcmd|tocmd|cccmd|headercmd|smtpserver|smtpserveroption|smtpsslcertpath|smtpsslclientcert|smtpsslclientkey|aliasesfile|mailmap\.file)$/, "allowUnsafeSendEmailConfig", "sendemail.*"),
    c4(/^imap\.(tunnel|host|sslverify)$/, "allowUnsafeSendEmailConfig", "imap.*"),
    c4(/^instaweb\.(httpd|modulepath|gitwebdir)$/, "allowUnsafeWebServerConfig", "instaweb.*"),
    c4(/^(browser|man)\..+\.(path|cmd)$/, "allowUnsafeBrowser", "browser.* / man.*"),
    c4(/^gpg\.(ssh\.(allowedsignersfile|revocationfile)|mintrustlevel)$/, "allowUnsafeSignatureTrust", "gpg.* signature trust"),
    c4("alias", "allowUnsafeAlias"),
    c4("core.askPass", "allowUnsafeAskPass"),
    c4("core.editor", "allowUnsafeEditor"),
    c4("core.fsmonitor", "allowUnsafeFsMonitor"),
    c4("core.gitProxy", "allowUnsafeGitProxy"),
    c4("core.hooksPath", "allowUnsafeHooksPath"),
    c4("core.pager", "allowUnsafePager"),
    c4("core.sshCommand", "allowUnsafeSshCommand"),
    f2("credential.helper", "allowUnsafeCredentialHelper"),
    f2("diff.command", "allowUnsafeDiffExternal"),
    c4("diff.external", "allowUnsafeDiffExternal"),
    f2("difftool.cmd", "allowUnsafeDiffExternal"),
    f2("difftool.path", "allowUnsafeDiffExternal"),
    f2("diff.textconv", "allowUnsafeDiffTextConv"),
    f2("filter.clean", "allowUnsafeFilter"),
    f2("filter.process", "allowUnsafeFilter"),
    f2("filter.smudge", "allowUnsafeFilter"),
    f2("gpg.program", "allowUnsafeGpgProgram"),
    f2("gpg.defaultKeyCommand", "allowUnsafeGpgProgram"),
    c4("gc.recentObjectsHook", "allowUnsafeExec"),
    c4("include.path", "allowUnsafeInclude"),
    f2("includeIf", "allowUnsafeInclude"),
    c4("init.templateDir", "allowUnsafeTemplateDir"),
    c4("interactive.diffFilter", "allowUnsafePager"),
    f2("pager.", "allowUnsafePager"),
    f2("merge.driver", "allowUnsafeMergeDriver"),
    f2("mergetool.path", "allowUnsafeMergeDriver"),
    f2("mergetool.cmd", "allowUnsafeMergeDriver"),
    f2("protocol.allow", "allowUnsafeProtocolOverride"),
    f2("remote.receivepack", "allowUnsafePack"),
    f2("remote.uploadpack", "allowUnsafePack"),
    c4("uploadpack.packObjectsHook", "allowUnsafePack"),
    c4("sequence.editor", "allowUnsafeEditor"),
    f2("submodule.update", "allowUnsafeSubmodule"),
    f2("tar.command", "allowUnsafeCommandBinaries"),
    f2("trailer.cmd", "allowUnsafeCommandBinaries"),
    f2("trailer.command", "allowUnsafeCommandBinaries"),
    f2("url.insteadOf", "allowUnsafeUrlRewrite"),
    c4(/command$/, "allowUnsafeCommandBinaries", "/command$/", "recommended"),
    c4(/\.cmd$/, "allowUnsafeCommandBinaries", "/\\.cmd$/", "recommended"),
    c4(/hook$/, "allowUnsafeCommandBinaries", "/hook$/", "recommended")
  ];
  E2 = {
    globalOnly: true,
    withValue: true
  };
  xe = [
    u3(null, /--(upload|receive)-pack/, "allowUnsafePack", { name: "--upload-pack or --receive-pack" }),
    u3("clone", /^-\w*u/, "allowUnsafePack"),
    u3("clone", "--u", "allowUnsafePack"),
    u3(null, /^--exec$/, "allowUnsafePack", {
      name: "--exec",
      exceptTask: "rebase"
    }),
    u3("rebase", /^(-x|--ex(ec?)?)$/, "allowUnsafeExec", { name: "-x or --exec" }),
    u3("filter-branch", /^--(setup|(env|tree|index|parent|msg|commit|tag-name)-filter)$/, "allowUnsafeExec", { name: "--setup or --<type>-filter" }),
    u3("send-email", /^--?(to-cm|cc-cm|hea|sendm)[a-z-]*(=|$)/, "allowUnsafeExec", { name: "--to-cmd, --cc-cmd, --header-cmd or --sendmail-cmd" }),
    u3("difftool", /^(-[dghy]*x|--extcmd$)/, "allowUnsafeExec", { name: "-x or --extcmd" }),
    u3("grep", /^-\w*O./, "allowUnsafePager", { name: "-O" }),
    u3("grep", "--open-files-in-pager", "allowUnsafePager", { withValue: true }),
    u3(null, /^--output$/, "allowUnsafeOutputPath", {
      name: "--output",
      level: "recommended"
    }),
    u3("format-patch", /^(-\w*o|--output-directory$)/, "allowUnsafeOutputPath", {
      name: "-o or --output-directory",
      level: "recommended"
    }),
    u3("archive", /^-\w*o/, "allowUnsafeOutputPath", {
      name: "-o",
      level: "recommended"
    }),
    u3(null, "--template", "allowUnsafeTemplateDir"),
    u3(null, "--exec-path", "allowUnsafeExec", E2),
    u3(null, "--git-dir", "allowUnsafeConfigPaths", E2),
    u3(null, "--work-tree", "allowUnsafeConfigPaths", E2),
    u3(null, /^-C$/, "allowUnsafeConfigPaths", {
      ...E2,
      name: "-C"
    })
  ];
  Ce = Object.freeze([
    "user.name",
    "user.email",
    "user.useconfigonly",
    "author.name",
    "author.email",
    "committer.name",
    "committer.email",
    "core.abbrev",
    "core.autocrlf",
    "core.bigfilethreshold",
    "core.commentchar",
    "core.commentstring",
    "core.compression",
    "core.eol",
    "core.filemode",
    "core.ignorecase",
    "core.logallrefupdates",
    "core.longpaths",
    "core.precomposeunicode",
    "core.preloadindex",
    "core.quotepath",
    "core.safecrlf",
    "core.untrackedcache",
    "core.whitespace",
    "advice.*",
    "color.*",
    "column.ui",
    "i18n.commitencoding",
    "i18n.logoutputencoding",
    "init.defaultbranch",
    "branch.autosetupmerge",
    "branch.autosetuprebase",
    "branch.sort",
    "checkout.defaultremote",
    "clone.defaultremotename",
    "fetch.prune",
    "fetch.prunetags",
    "merge.conflictstyle",
    "merge.ff",
    "merge.renamelimit",
    "pull.ff",
    "pull.rebase",
    "push.autosetupremote",
    "push.default",
    "push.followtags",
    "rebase.autosquash",
    "rebase.autostash",
    "rerere.enabled",
    "tag.sort",
    "versionsort.suffix",
    "diff.algorithm",
    "diff.colormoved",
    "diff.context",
    "diff.interhunkcontext",
    "diff.mnemonicprefix",
    "diff.noprefix",
    "diff.relative",
    "diff.renamelimit",
    "diff.renames",
    "grep.extendedregexp",
    "grep.linenumber",
    "grep.patterntype",
    "log.abbrevcommit",
    "log.date",
    "log.decorate",
    "log.follow",
    "status.branch",
    "status.renames",
    "status.short",
    "status.showuntrackedfiles",
    "feature.manyfiles",
    "gc.auto",
    "gc.autodetach",
    "http.lowspeedlimit",
    "http.lowspeedtime",
    "http.postbuffer",
    "http.version",
    "index.version",
    "pack.threads",
    "pack.windowmemory",
    "protocol.version",
    "http.extraheader",
    "http.*.extraheader",
    "fetch.fsckobjects",
    "receive.fsckobjects",
    "transfer.fsckobjects"
  ]);
  Be = Ee(Ce);
  I = {
    editor: "allowUnsafeEditor",
    git_askpass: "allowUnsafeAskPass",
    git_config_global: "allowUnsafeConfigPaths",
    git_config_system: "allowUnsafeConfigPaths",
    git_config_count: "allowUnsafeConfigEnvCount",
    git_config_parameters: "allowUnsafeConfigEnvCount",
    git_config: "allowUnsafeConfigPaths",
    git_editor: "allowUnsafeEditor",
    git_exec_path: "allowUnsafeExec",
    git_external_diff: "allowUnsafeDiffExternal",
    git_pager: "allowUnsafePager",
    git_proxy_command: "allowUnsafeGitProxy",
    git_template_dir: "allowUnsafeTemplateDir",
    git_sequence_editor: "allowUnsafeEditor",
    git_ssh: "allowUnsafeSshCommand",
    git_ssh_command: "allowUnsafeSshCommand",
    pager: "allowUnsafePager",
    prefix: "allowUnsafeConfigPaths",
    ssh_askpass: "allowUnsafeAskPass",
    visual: "allowUnsafeEditor"
  };
  B = {
    home: "allowUnsafeConfigPaths",
    xdg_config_home: "allowUnsafeConfigPaths"
  };
  Re = class extends Error {
  };
  We = /[\u0000-\u001f\u007f]/;
  q = /^[a-z][a-z0-9+.-]*::/i;
  Te = /* @__PURE__ */ new Set([
    "add",
    "am",
    "annotate",
    "apply",
    "bisect",
    "blame",
    "branch",
    "cat-file",
    "check-attr",
    "check-ignore",
    "checkout",
    "cherry",
    "cherry-pick",
    "clean",
    "commit",
    "commit-tree",
    "count-objects",
    "describe",
    "diff",
    "diff-files",
    "diff-index",
    "diff-tree",
    "difftool",
    "for-each-ref",
    "format-patch",
    "fsck",
    "gc",
    "grep",
    "hash-object",
    "init",
    "interpret-trailers",
    "log",
    "ls-files",
    "ls-tree",
    "merge",
    "merge-base",
    "mktree",
    "mv",
    "name-rev",
    "notes",
    "range-diff",
    "rebase",
    "reflog",
    "replace",
    "reset",
    "restore",
    "rev-list",
    "rev-parse",
    "revert",
    "rm",
    "shortlog",
    "show",
    "show-ref",
    "sparse-checkout",
    "stash",
    "status",
    "switch",
    "symbolic-ref",
    "tag",
    "update-index",
    "update-ref",
    "verify-commit",
    "verify-tag",
    "whatchanged",
    "worktree",
    "write-tree"
  ]);
  T2 = /* @__PURE__ */ new Set([
    "-c",
    "--config",
    "--config-env"
  ]);
  N = /* @__PURE__ */ new Set([...[...O.short].filter(([, e]) => e).map(([e]) => `-${e}`), ...[...O.long].map((e) => `--${e}`)]);
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/libs/@kwsites/file-exists.mjs
import { createRequire as __createRequire } from "module";
function __require2() {
  const require2 = __createRequire(import.meta.url);
  __require2 = () => require2;
  return require2;
}
var require_ms, require_common, require_browser, require_has_flag, require_supports_color, require_node, require_src$1, require_src, require_dist2;
var init_file_exists = __esm(() => {
  init_rolldown_runtime();
  require_ms = /* @__PURE__ */ __commonJSMin((exports, module) => {
    var s = 1000;
    var m = s * 60;
    var h = m * 60;
    var d = h * 24;
    var w = d * 7;
    var y = d * 365.25;
    module.exports = function(val, options) {
      options = options || {};
      var type = typeof val;
      if (type === "string" && val.length > 0)
        return parse(val);
      else if (type === "number" && isFinite(val))
        return options.long ? fmtLong(val) : fmtShort(val);
      throw new Error("val is not a non-empty string or a valid number. val=" + JSON.stringify(val));
    };
    function parse(str) {
      str = String(str);
      if (str.length > 100)
        return;
      var match = /^(-?(?:\d+)?\.?\d+) *(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)?$/i.exec(str);
      if (!match)
        return;
      var n = parseFloat(match[1]);
      switch ((match[2] || "ms").toLowerCase()) {
        case "years":
        case "year":
        case "yrs":
        case "yr":
        case "y":
          return n * y;
        case "weeks":
        case "week":
        case "w":
          return n * w;
        case "days":
        case "day":
        case "d":
          return n * d;
        case "hours":
        case "hour":
        case "hrs":
        case "hr":
        case "h":
          return n * h;
        case "minutes":
        case "minute":
        case "mins":
        case "min":
        case "m":
          return n * m;
        case "seconds":
        case "second":
        case "secs":
        case "sec":
        case "s":
          return n * s;
        case "milliseconds":
        case "millisecond":
        case "msecs":
        case "msec":
        case "ms":
          return n;
        default:
          return;
      }
    }
    function fmtShort(ms) {
      var msAbs = Math.abs(ms);
      if (msAbs >= d)
        return Math.round(ms / d) + "d";
      if (msAbs >= h)
        return Math.round(ms / h) + "h";
      if (msAbs >= m)
        return Math.round(ms / m) + "m";
      if (msAbs >= s)
        return Math.round(ms / s) + "s";
      return ms + "ms";
    }
    function fmtLong(ms) {
      var msAbs = Math.abs(ms);
      if (msAbs >= d)
        return plural(ms, msAbs, d, "day");
      if (msAbs >= h)
        return plural(ms, msAbs, h, "hour");
      if (msAbs >= m)
        return plural(ms, msAbs, m, "minute");
      if (msAbs >= s)
        return plural(ms, msAbs, s, "second");
      return ms + " ms";
    }
    function plural(ms, msAbs, n, name) {
      var isPlural = msAbs >= n * 1.5;
      return Math.round(ms / n) + " " + name + (isPlural ? "s" : "");
    }
  });
  require_common = /* @__PURE__ */ __commonJSMin((exports, module) => {
    function setup(env) {
      createDebug.debug = createDebug;
      createDebug.default = createDebug;
      createDebug.coerce = coerce;
      createDebug.disable = disable;
      createDebug.enable = enable;
      createDebug.enabled = enabled;
      createDebug.humanize = require_ms();
      createDebug.destroy = destroy;
      Object.keys(env).forEach((key) => {
        createDebug[key] = env[key];
      });
      createDebug.names = [];
      createDebug.skips = [];
      createDebug.formatters = {};
      function selectColor(namespace) {
        let hash = 0;
        for (let i = 0;i < namespace.length; i++) {
          hash = (hash << 5) - hash + namespace.charCodeAt(i);
          hash |= 0;
        }
        return createDebug.colors[Math.abs(hash) % createDebug.colors.length];
      }
      createDebug.selectColor = selectColor;
      function createDebug(namespace) {
        let prevTime;
        let enableOverride = null;
        let namespacesCache;
        let enabledCache;
        function debug(...args) {
          if (!debug.enabled)
            return;
          const self = debug;
          const curr = Number(/* @__PURE__ */ new Date);
          self.diff = curr - (prevTime || curr);
          self.prev = prevTime;
          self.curr = curr;
          prevTime = curr;
          args[0] = createDebug.coerce(args[0]);
          if (typeof args[0] !== "string")
            args.unshift("%O");
          let index = 0;
          args[0] = args[0].replace(/%([a-zA-Z%])/g, (match, format) => {
            if (match === "%%")
              return "%";
            index++;
            const formatter = createDebug.formatters[format];
            if (typeof formatter === "function") {
              const val = args[index];
              match = formatter.call(self, val);
              args.splice(index, 1);
              index--;
            }
            return match;
          });
          createDebug.formatArgs.call(self, args);
          (self.log || createDebug.log).apply(self, args);
        }
        debug.namespace = namespace;
        debug.useColors = createDebug.useColors();
        debug.color = createDebug.selectColor(namespace);
        debug.extend = extend;
        debug.destroy = createDebug.destroy;
        Object.defineProperty(debug, "enabled", {
          enumerable: true,
          configurable: false,
          get: () => {
            if (enableOverride !== null)
              return enableOverride;
            if (namespacesCache !== createDebug.namespaces) {
              namespacesCache = createDebug.namespaces;
              enabledCache = createDebug.enabled(namespace);
            }
            return enabledCache;
          },
          set: (v) => {
            enableOverride = v;
          }
        });
        if (typeof createDebug.init === "function")
          createDebug.init(debug);
        return debug;
      }
      function extend(namespace, delimiter) {
        const newDebug = createDebug(this.namespace + (typeof delimiter === "undefined" ? ":" : delimiter) + namespace);
        newDebug.log = this.log;
        return newDebug;
      }
      function enable(namespaces) {
        createDebug.save(namespaces);
        createDebug.namespaces = namespaces;
        createDebug.names = [];
        createDebug.skips = [];
        const split = (typeof namespaces === "string" ? namespaces : "").trim().replace(/\s+/g, ",").split(",").filter(Boolean);
        for (const ns of split)
          if (ns[0] === "-")
            createDebug.skips.push(ns.slice(1));
          else
            createDebug.names.push(ns);
      }
      function matchesTemplate(search, template) {
        let searchIndex = 0;
        let templateIndex = 0;
        let starIndex = -1;
        let matchIndex = 0;
        while (searchIndex < search.length)
          if (templateIndex < template.length && (template[templateIndex] === search[searchIndex] || template[templateIndex] === "*")) {
            if (template[templateIndex] === "*") {
              starIndex = templateIndex;
              matchIndex = searchIndex;
              templateIndex++;
            } else {
              searchIndex++;
              templateIndex++;
            }
          } else if (starIndex !== -1) {
            templateIndex = starIndex + 1;
            matchIndex++;
            searchIndex = matchIndex;
          } else
            return false;
        while (templateIndex < template.length && template[templateIndex] === "*")
          templateIndex++;
        return templateIndex === template.length;
      }
      function disable() {
        const namespaces = [...createDebug.names, ...createDebug.skips.map((namespace) => "-" + namespace)].join(",");
        createDebug.enable("");
        return namespaces;
      }
      function enabled(name) {
        for (const skip of createDebug.skips)
          if (matchesTemplate(name, skip))
            return false;
        for (const ns of createDebug.names)
          if (matchesTemplate(name, ns))
            return true;
        return false;
      }
      function coerce(val) {
        if (val instanceof Error)
          return val.stack || val.message;
        return val;
      }
      function destroy() {
        console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
      }
      createDebug.enable(createDebug.load());
      return createDebug;
    }
    module.exports = setup;
  });
  require_browser = /* @__PURE__ */ __commonJSMin((exports, module) => {
    exports.formatArgs = formatArgs;
    exports.save = save;
    exports.load = load;
    exports.useColors = useColors;
    exports.storage = localstorage();
    exports.destroy = (() => {
      let warned = false;
      return () => {
        if (!warned) {
          warned = true;
          console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
        }
      };
    })();
    exports.colors = [
      "#0000CC",
      "#0000FF",
      "#0033CC",
      "#0033FF",
      "#0066CC",
      "#0066FF",
      "#0099CC",
      "#0099FF",
      "#00CC00",
      "#00CC33",
      "#00CC66",
      "#00CC99",
      "#00CCCC",
      "#00CCFF",
      "#3300CC",
      "#3300FF",
      "#3333CC",
      "#3333FF",
      "#3366CC",
      "#3366FF",
      "#3399CC",
      "#3399FF",
      "#33CC00",
      "#33CC33",
      "#33CC66",
      "#33CC99",
      "#33CCCC",
      "#33CCFF",
      "#6600CC",
      "#6600FF",
      "#6633CC",
      "#6633FF",
      "#66CC00",
      "#66CC33",
      "#9900CC",
      "#9900FF",
      "#9933CC",
      "#9933FF",
      "#99CC00",
      "#99CC33",
      "#CC0000",
      "#CC0033",
      "#CC0066",
      "#CC0099",
      "#CC00CC",
      "#CC00FF",
      "#CC3300",
      "#CC3333",
      "#CC3366",
      "#CC3399",
      "#CC33CC",
      "#CC33FF",
      "#CC6600",
      "#CC6633",
      "#CC9900",
      "#CC9933",
      "#CCCC00",
      "#CCCC33",
      "#FF0000",
      "#FF0033",
      "#FF0066",
      "#FF0099",
      "#FF00CC",
      "#FF00FF",
      "#FF3300",
      "#FF3333",
      "#FF3366",
      "#FF3399",
      "#FF33CC",
      "#FF33FF",
      "#FF6600",
      "#FF6633",
      "#FF9900",
      "#FF9933",
      "#FFCC00",
      "#FFCC33"
    ];
    function useColors() {
      if (typeof window !== "undefined" && window.process && (window.process.type === "renderer" || window.process.__nwjs))
        return true;
      if (typeof navigator !== "undefined" && navigator.userAgent && navigator.userAgent.toLowerCase().match(/(edge|trident)\/(\d+)/))
        return false;
      let m;
      return typeof document !== "undefined" && document.documentElement && document.documentElement.style && document.documentElement.style.WebkitAppearance || typeof window !== "undefined" && window.console && (window.console.firebug || window.console.exception && window.console.table) || typeof navigator !== "undefined" && navigator.userAgent && (m = navigator.userAgent.toLowerCase().match(/firefox\/(\d+)/)) && parseInt(m[1], 10) >= 31 || typeof navigator !== "undefined" && navigator.userAgent && navigator.userAgent.toLowerCase().match(/applewebkit\/(\d+)/);
    }
    function formatArgs(args) {
      args[0] = (this.useColors ? "%c" : "") + this.namespace + (this.useColors ? " %c" : " ") + args[0] + (this.useColors ? "%c " : " ") + "+" + module.exports.humanize(this.diff);
      if (!this.useColors)
        return;
      const c = "color: " + this.color;
      args.splice(1, 0, c, "color: inherit");
      let index = 0;
      let lastC = 0;
      args[0].replace(/%[a-zA-Z%]/g, (match) => {
        if (match === "%%")
          return;
        index++;
        if (match === "%c")
          lastC = index;
      });
      args.splice(lastC, 0, c);
    }
    exports.log = console.debug || console.log || (() => {});
    function save(namespaces) {
      try {
        if (namespaces)
          exports.storage.setItem("debug", namespaces);
        else
          exports.storage.removeItem("debug");
      } catch (error) {}
    }
    function load() {
      let r;
      try {
        r = exports.storage.getItem("debug") || exports.storage.getItem("DEBUG");
      } catch (error) {}
      if (!r && typeof process !== "undefined" && "env" in process)
        r = process.env.DEBUG;
      return r;
    }
    function localstorage() {
      try {
        return localStorage;
      } catch (error) {}
    }
    module.exports = require_common()(exports);
    const { formatters } = module.exports;
    formatters.j = function(v) {
      try {
        return JSON.stringify(v);
      } catch (error) {
        return "[UnexpectedJSONParseError]: " + error.message;
      }
    };
  });
  require_has_flag = /* @__PURE__ */ __commonJSMin((exports, module) => {
    module.exports = (flag, argv) => {
      argv = argv || process.argv;
      const prefix = flag.startsWith("-") ? "" : flag.length === 1 ? "-" : "--";
      const pos = argv.indexOf(prefix + flag);
      const terminatorPos = argv.indexOf("--");
      return pos !== -1 && (terminatorPos === -1 ? true : pos < terminatorPos);
    };
  });
  require_supports_color = /* @__PURE__ */ __commonJSMin((exports, module) => {
    const os = (/* @__PURE__ */ __require2())("os");
    const hasFlag = require_has_flag();
    const env = process.env;
    let forceColor;
    if (hasFlag("no-color") || hasFlag("no-colors") || hasFlag("color=false"))
      forceColor = false;
    else if (hasFlag("color") || hasFlag("colors") || hasFlag("color=true") || hasFlag("color=always"))
      forceColor = true;
    if ("FORCE_COLOR" in env)
      forceColor = env.FORCE_COLOR.length === 0 || parseInt(env.FORCE_COLOR, 10) !== 0;
    function translateLevel(level) {
      if (level === 0)
        return false;
      return {
        level,
        hasBasic: true,
        has256: level >= 2,
        has16m: level >= 3
      };
    }
    function supportsColor(stream) {
      if (forceColor === false)
        return 0;
      if (hasFlag("color=16m") || hasFlag("color=full") || hasFlag("color=truecolor"))
        return 3;
      if (hasFlag("color=256"))
        return 2;
      if (stream && !stream.isTTY && forceColor !== true)
        return 0;
      const min = forceColor ? 1 : 0;
      if (process.platform === "win32") {
        const osRelease = os.release().split(".");
        if (Number(process.versions.node.split(".")[0]) >= 8 && Number(osRelease[0]) >= 10 && Number(osRelease[2]) >= 10586)
          return Number(osRelease[2]) >= 14931 ? 3 : 2;
        return 1;
      }
      if ("CI" in env) {
        if ([
          "TRAVIS",
          "CIRCLECI",
          "APPVEYOR",
          "GITLAB_CI"
        ].some((sign) => sign in env) || env.CI_NAME === "codeship")
          return 1;
        return min;
      }
      if ("TEAMCITY_VERSION" in env)
        return /^(9\.(0*[1-9]\d*)\.|\d{2,}\.)/.test(env.TEAMCITY_VERSION) ? 1 : 0;
      if (env.COLORTERM === "truecolor")
        return 3;
      if ("TERM_PROGRAM" in env) {
        const version = parseInt((env.TERM_PROGRAM_VERSION || "").split(".")[0], 10);
        switch (env.TERM_PROGRAM) {
          case "iTerm.app":
            return version >= 3 ? 3 : 2;
          case "Apple_Terminal":
            return 2;
        }
      }
      if (/-256(color)?$/i.test(env.TERM))
        return 2;
      if (/^screen|^xterm|^vt100|^vt220|^rxvt|color|ansi|cygwin|linux/i.test(env.TERM))
        return 1;
      if ("COLORTERM" in env)
        return 1;
      if (env.TERM === "dumb")
        return min;
      return min;
    }
    function getSupportLevel(stream) {
      return translateLevel(supportsColor(stream));
    }
    module.exports = {
      supportsColor: getSupportLevel,
      stdout: getSupportLevel(process.stdout),
      stderr: getSupportLevel(process.stderr)
    };
  });
  require_node = /* @__PURE__ */ __commonJSMin((exports, module) => {
    const tty = (/* @__PURE__ */ __require2())("tty");
    const util = (/* @__PURE__ */ __require2())("util");
    exports.init = init;
    exports.log = log;
    exports.formatArgs = formatArgs;
    exports.save = save;
    exports.load = load;
    exports.useColors = useColors;
    exports.destroy = util.deprecate(() => {}, "Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
    exports.colors = [
      6,
      2,
      3,
      4,
      5,
      1
    ];
    try {
      const supportsColor = require_supports_color();
      if (supportsColor && (supportsColor.stderr || supportsColor).level >= 2)
        exports.colors = [
          20,
          21,
          26,
          27,
          32,
          33,
          38,
          39,
          40,
          41,
          42,
          43,
          44,
          45,
          56,
          57,
          62,
          63,
          68,
          69,
          74,
          75,
          76,
          77,
          78,
          79,
          80,
          81,
          92,
          93,
          98,
          99,
          112,
          113,
          128,
          129,
          134,
          135,
          148,
          149,
          160,
          161,
          162,
          163,
          164,
          165,
          166,
          167,
          168,
          169,
          170,
          171,
          172,
          173,
          178,
          179,
          184,
          185,
          196,
          197,
          198,
          199,
          200,
          201,
          202,
          203,
          204,
          205,
          206,
          207,
          208,
          209,
          214,
          215,
          220,
          221
        ];
    } catch (error) {}
    exports.inspectOpts = Object.keys(process.env).filter((key) => {
      return /^debug_/i.test(key);
    }).reduce((obj, key) => {
      const prop = key.substring(6).toLowerCase().replace(/_([a-z])/g, (_, k) => {
        return k.toUpperCase();
      });
      let val = process.env[key];
      if (/^(yes|on|true|enabled)$/i.test(val))
        val = true;
      else if (/^(no|off|false|disabled)$/i.test(val))
        val = false;
      else if (val === "null")
        val = null;
      else
        val = Number(val);
      obj[prop] = val;
      return obj;
    }, {});
    function useColors() {
      return "colors" in exports.inspectOpts ? Boolean(exports.inspectOpts.colors) : tty.isatty(process.stderr.fd);
    }
    function formatArgs(args) {
      const { namespace: name, useColors } = this;
      if (useColors) {
        const c = this.color;
        const colorCode = "\x1B[3" + (c < 8 ? c : "8;5;" + c);
        const prefix = `  ${colorCode};1m${name} \x1B[0m`;
        args[0] = prefix + args[0].split(`
`).join(`
` + prefix);
        args.push(colorCode + "m+" + module.exports.humanize(this.diff) + "\x1B[0m");
      } else
        args[0] = getDate() + name + " " + args[0];
    }
    function getDate() {
      if (exports.inspectOpts.hideDate)
        return "";
      return (/* @__PURE__ */ new Date()).toISOString() + " ";
    }
    function log(...args) {
      return process.stderr.write(util.formatWithOptions(exports.inspectOpts, ...args) + `
`);
    }
    function save(namespaces) {
      if (namespaces)
        process.env.DEBUG = namespaces;
      else
        delete process.env.DEBUG;
    }
    function load() {
      return process.env.DEBUG;
    }
    function init(debug) {
      debug.inspectOpts = {};
      const keys = Object.keys(exports.inspectOpts);
      for (let i = 0;i < keys.length; i++)
        debug.inspectOpts[keys[i]] = exports.inspectOpts[keys[i]];
    }
    module.exports = require_common()(exports);
    const { formatters } = module.exports;
    formatters.o = function(v) {
      this.inspectOpts.colors = this.useColors;
      return util.inspect(v, this.inspectOpts).split(`
`).map((str) => str.trim()).join(" ");
    };
    formatters.O = function(v) {
      this.inspectOpts.colors = this.useColors;
      return util.inspect(v, this.inspectOpts);
    };
  });
  require_src$1 = /* @__PURE__ */ __commonJSMin((exports, module) => {
    if (typeof process === "undefined" || process.type === "renderer" || false || process.__nwjs)
      module.exports = require_browser();
    else
      module.exports = require_node();
  });
  require_src = /* @__PURE__ */ __commonJSMin((exports, module, this$1) => {
    var __importDefault = this$1 && this$1.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports, "__esModule", { value: true });
    const fs_1 = (/* @__PURE__ */ __require2())("fs");
    const log = __importDefault(require_src$1()).default("@kwsites/file-exists");
    function check(path, isFile, isDirectory) {
      log(`checking %s`, path);
      try {
        const stat = fs_1.statSync(path);
        if (stat.isFile() && isFile) {
          log(`[OK] path represents a file`);
          return true;
        }
        if (stat.isDirectory() && isDirectory) {
          log(`[OK] path represents a directory`);
          return true;
        }
        log(`[FAIL] path represents something other than a file or directory`);
        return false;
      } catch (e) {
        if (e.code === "ENOENT") {
          log(`[FAIL] path is not accessible: %o`, e);
          return false;
        }
        log(`[FATAL] %o`, e);
        throw e;
      }
    }
    function exists(path, type = exports.READABLE) {
      return check(path, (type & exports.FILE) > 0, (type & exports.FOLDER) > 0);
    }
    exports.exists = exists;
    exports.FILE = 1;
    exports.FOLDER = 2;
    exports.READABLE = exports.FILE + exports.FOLDER;
  });
  require_dist2 = /* @__PURE__ */ __commonJSMin((exports) => {
    function __export(m) {
      for (var p in m)
        if (!exports.hasOwnProperty(p))
          exports[p] = m[p];
    }
    Object.defineProperty(exports, "__esModule", { value: true });
    __export(require_src());
  });
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/libs/@kwsites/promise-deferred.mjs
var require_dist3;
var init_promise_deferred = __esm(() => {
  init_rolldown_runtime();
  require_dist3 = /* @__PURE__ */ __commonJSMin((exports) => {
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.createDeferred = exports.deferred = undefined;
    function deferred() {
      let done;
      let fail;
      let status = "pending";
      return {
        promise: new Promise((_done, _fail) => {
          done = _done;
          fail = _fail;
        }),
        done(result) {
          if (status === "pending") {
            status = "resolved";
            done(result);
          }
        },
        fail(error) {
          if (status === "pending") {
            status = "rejected";
            fail(error);
          }
        },
        get fulfilled() {
          return status !== "pending";
        },
        get status() {
          return status;
        }
      };
    }
    exports.deferred = deferred;
    exports.createDeferred = deferred;
  });
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/libs/simple-git.mjs
import { spawn } from "child_process";
import { normalize as normalize2 } from "path";
import { EventEmitter } from "events";
function We2(t) {
  return typeof t != "function" ? V2 : t;
}
function Ke2(t) {
  return typeof t == "function" && t !== V2;
}
function He2(t, e) {
  const n = t.indexOf(e);
  return n <= 0 ? [t, ""] : [t.substr(0, n), t.substr(n + 1)];
}
function Ve2(t, e = 0) {
  return Ut(t) && t.length > e ? t[e] : undefined;
}
function M3(t, e = 0) {
  if (Ut(t) && t.length > e)
    return t[t.length - 1 - e];
}
function Ut(t) {
  return zt(t);
}
function Y3(t = "", e = true, n = `
`) {
  return t.split(n).reduce((r, s) => {
    const o = e ? s.trim() : s;
    return o && r.push(o), r;
  }, []);
}
function lt(t, e) {
  return Y3(t, true).map((n) => e(n));
}
function Ft(t) {
  return (0, import_dist.exists)(t, import_dist.FOLDER);
}
function O2(t, e) {
  return Array.isArray(t) ? t.includes(e) || t.push(e) : t.add(e), e;
}
function Ye(t, e) {
  return Array.isArray(t) && !t.includes(e) && t.push(e), t;
}
function ht(t, e) {
  if (Array.isArray(t)) {
    const n = t.indexOf(e);
    n >= 0 && t.splice(n, 1);
  } else
    t.delete(e);
  return e;
}
function _2(t) {
  return Array.isArray(t) ? t : [t];
}
function Gt(t) {
  return t.replace(/[\s-]+(.)/g, (e, n) => n.toUpperCase());
}
function j3(t) {
  return _2(t).map((e) => e instanceof String ? e : String(e));
}
function y(t, e = 0) {
  if (t == null)
    return e;
  const n = parseInt(t, 10);
  return Number.isNaN(n) ? e : n;
}
function z2(t, e) {
  const n = [];
  for (let r = 0, s = t.length;r < s; r++)
    n.push(e, t[r]);
  return n;
}
function q2(t) {
  return (Array.isArray(t) ? Buffer.concat(t) : t).toString("utf-8");
}
function Qe(t) {
  return t ? Buffer.isBuffer(t) ? t.length : Buffer.byteLength(t) : 0;
}
function Xe(t, e) {
  const n = {};
  return e.forEach((r) => {
    t[r] !== undefined && (n[r] = t[r]);
  }), n;
}
function Tt(t = 0) {
  return new Promise((e) => setTimeout(e, t));
}
function kt(t) {
  if (t !== false)
    return t;
}
function w(t, e, n) {
  return e(t) ? t : arguments.length > 2 ? n : undefined;
}
function ut(t, e) {
  const n = r2(t) ? "string" : typeof t;
  return /number|string|boolean/.test(n) && (!e || !e.includes(n));
}
function pt(t) {
  return !!t && mt(t) === "[object Object]";
}
function Ze(t) {
  return typeof t == "function";
}
function tn() {
  throw new Error("LineParser:useMatches not implemented");
}
function nn(...t) {
  const e = process.cwd(), n = Object.assign({
    baseDir: e,
    ...en
  }, ...t.filter((r) => typeof r == "object" && r));
  return n.baseDir = n.baseDir || e, n.trimmed = n.trimmed === true, n;
}
function qt(t, e = []) {
  return pt(t) ? Object.keys(t).reduce((n, r$1) => {
    const s = t[r$1];
    if (r2(s))
      n.push(s);
    else if (ut(s, ["boolean"]))
      n.push(r$1 + "=" + s);
    else if (Array.isArray(s))
      for (const o of s)
        ut(o, ["string", "number"]) || n.push(r$1 + "=" + o);
    else
      n.push(r$1);
    return n;
  }, e) : e;
}
function m4(t, e = 0, n = false) {
  const r = [];
  for (let s = 0, o = e < 0 ? t.length : e;s < o; s++)
    "string|number".includes(typeof t[s]) && r.push(String(t[s]));
  return qt(dt(t), r), n || r.push(...rn(t)), r;
}
function rn(t) {
  return j3(w(M3(t, typeof M3(t) == "function" ? 1 : 0), Q3, []));
}
function dt(t) {
  return w(M3(t, Ze(M3(t)) ? 1 : 0), pt);
}
function u4(t, e = true) {
  const n = We2(M3(t));
  return e || Ke2(n) ? n : undefined;
}
function _t(t, e) {
  return t(e.stdOut, e.stdErr);
}
function S2(t, e, n, r = true) {
  return _2(n).forEach((s) => {
    for (let o = Y3(s, r), i = 0, a = o.length;i < a; i++) {
      const c = (h = 0) => {
        if (!(i + h >= a))
          return o[i + h];
      };
      e.some(({ parse: h }) => h(c, t));
    }
  }), t;
}
function on(t) {
  switch (t) {
    case "bare":
      return un();
    case "root":
      return an();
  }
  return {
    commands: ["rev-parse", "--is-inside-work-tree"],
    format: "utf-8",
    onError: gt,
    parser: Wt
  };
}
function an() {
  return {
    commands: ["rev-parse", "--git-dir"],
    format: "utf-8",
    onError: gt,
    parser(e) {
      return /^\.(git)?$/.test(e.trim());
    }
  };
}
function un() {
  return {
    commands: ["rev-parse", "--is-bare-repository"],
    format: "utf-8",
    onError: gt,
    parser: Wt
  };
}
function cn(t) {
  return /(Not a git repository|Kein Git-Repository)/i.test(String(t));
}
function pn(t, e) {
  const n = new fn(t), r = t ? hn : ln;
  return Y3(e).forEach((s) => {
    const o = s.replace(r, "");
    n.paths.push(o), (mn.test(o) ? n.folders : n.files).push(o);
  }), n;
}
function dn(t) {
  return {
    commands: Kt,
    format: "empty",
    parser: t
  };
}
function b4(t) {
  return {
    commands: Kt,
    format: "empty",
    parser() {
      throw typeof t == "string" ? new qe(t) : t;
    }
  };
}
function g2(t, e = false) {
  return {
    commands: t,
    format: "utf-8",
    parser(n) {
      return e ? String(n).trim() : n;
    }
  };
}
function Ht(t) {
  return {
    commands: t,
    format: "buffer",
    parser(e) {
      return e;
    }
  };
}
function gn(t) {
  return t.format === "buffer";
}
function vt(t) {
  return t.format === "empty" || !t.commands.length;
}
function Tn(t, e) {
  const { cleanMode: n, options: r, valid: s } = vn(t);
  return n ? s.options ? (r.push(...e), r.some(Rn) ? b4(yn) : kn(n, r)) : b4(bn + JSON.stringify(t)) : b4(wn);
}
function kn(t, e) {
  return {
    commands: [
      "clean",
      `-${t}`,
      ...e
    ],
    format: "utf-8",
    parser(r) {
      return pn(t === "n", r);
    }
  };
}
function _n(t) {
  return Array.isArray(t) && t.every((e) => Yt.has(e));
}
function vn(t) {
  let e, n = [], r = {
    cleanMode: false,
    options: true
  };
  return t.replace(/[^a-z]i/g, "").split("").forEach((s) => {
    En(s) ? (e = s, r.cleanMode = true) : r.options = r.options && Sn(n[n.length] = `-${s}`);
  }), {
    cleanMode: e,
    options: n,
    valid: r
  };
}
function En(t) {
  return t === "f" || t === "n";
}
function Sn(t) {
  return /^-[a-z]$/i.test(t) && Yt.has(t.charAt(1));
}
function Rn(t) {
  return /^-[^\-]/.test(t) ? t.indexOf("i") > 0 : t === "--interactive";
}
function Cn(t) {
  const e = new On;
  for (const n of Qt(t))
    e.addValue(n.file, String(n.key), n.value);
  return e;
}
function An(t, e) {
  let n = null;
  const r = [], s = /* @__PURE__ */ new Map;
  for (const o of Qt(t, e))
    o.key === e && (r.push(n = o.value), s.has(o.file) || s.set(o.file, []), s.get(o.file).push(n));
  return {
    key: e,
    paths: Array.from(s.keys()),
    scopes: s,
    value: n,
    values: r
  };
}
function xn(t) {
  return t.replace(/^(file):/, "");
}
function* Qt(t, e = null) {
  const n = t.split("\x00");
  for (let r = 0, s = n.length - 1;r < s; ) {
    const o = xn(n[r++]);
    let i = n[r++], a = e;
    if (i.includes(`
`)) {
      const c = He2(i, `
`);
      a = c[0], i = c[1];
    }
    yield {
      file: o,
      key: a,
      value: i
    };
  }
}
function Z3(t, e) {
  return typeof t == "string" && Object.hasOwn(Xt, t) ? t : e;
}
function $n(t, e, n, r) {
  const s = ["config", `--${r}`];
  return n && s.push("--add"), s.push(t, e), {
    commands: s,
    format: "utf-8",
    parser(o) {
      return o;
    }
  };
}
function Nn(t, e) {
  const n = [
    "config",
    "--null",
    "--show-origin",
    "--get-all",
    t
  ];
  return e && n.splice(1, 0, `--${e}`), {
    commands: n,
    format: "utf-8",
    parser(r) {
      return An(r, t);
    }
  };
}
function Pn(t) {
  const e = [
    "config",
    "--list",
    "--show-origin",
    "--null"
  ];
  return t && e.push(`--${t}`), {
    commands: e,
    format: "utf-8",
    parser(n) {
      return Cn(n);
    }
  };
}
function Mn() {
  return {
    addConfig(t, e, ...n) {
      return this._runTask($n(t, e, n[0] === true, Z3(n[1], "local")), u4(arguments));
    },
    getConfig(t, e) {
      return this._runTask(Nn(t, Z3(e, undefined)), u4(arguments));
    },
    listConfig(...t) {
      return this._runTask(Pn(Z3(t[0], undefined)), u4(arguments));
    }
  };
}
function Ln(t) {
  return Dn.has(t);
}
function Bn(...t) {
  return new Zt().param(...t);
}
function In(t) {
  return t instanceof Zt ? t[U3] : [];
}
function Un(t, e) {
  const n = [...e].sort((r, s) => s.length - r.length).find((r) => t.startsWith(`${r}:`));
  return n === undefined ? { path: t } : {
    path: t.slice(n.length + 1),
    tree: n
  };
}
function Fn(t, e) {
  const n = /* @__PURE__ */ new Set, r = {};
  return lt(t, (s) => {
    const [o, i, a] = s.split(G2), { path: c, tree: h } = Un(o, e);
    n.add(c), (r[c] = r[c] || []).push({
      line: y(i),
      path: c,
      preview: a,
      ...h !== undefined && { tree: h }
    });
  }), {
    paths: n,
    results: r
  };
}
function Gn() {
  return { grep(t) {
    const e = u4(arguments), n = m4(arguments);
    for (const i of jn)
      if (n.includes(i))
        return this._runTask(b4(`git.grep: use of "${i}" is not supported.`), e);
    typeof t == "string" && (t = Bn().param(t));
    const r = In(t), s = r.find((i) => !i || i.startsWith("-"));
    if (s !== undefined)
      return this._runTask(b4(`git.grep: invalid tree "${s}"`), e);
    const o = [
      "grep",
      "--null",
      "-n",
      "--full-name",
      ...n,
      ...t
    ];
    return this._runTask({
      commands: o,
      format: "utf-8",
      parser(i) {
        return Fn(i, r);
      }
    }, e);
  } };
}
function qn(t, e) {
  const n = ["reset"];
  return ee2(t) && n.push(`--${t}`), n.push(...e), g2(n);
}
function Wn(t) {
  if (ee2(t))
    return t;
  switch (typeof t) {
    case "string":
    case "undefined":
      return "soft";
  }
}
function ee2(t) {
  return typeof t == "string" && zn.includes(t);
}
function Kn() {
  return (0, import_src.default)("simple-git");
}
function Rt(t, e, n) {
  return !e || !String(e).replace(/\s*/, "") ? n ? (r, ...s) => {
    t(r, ...s), n(r, ...s);
  } : t : (r, ...s) => {
    t(`%s ${r}`, e, ...s), n && n(r, ...s);
  };
}
function Hn(t, e, { namespace: n }) {
  if (typeof t == "string")
    return t;
  const r = e && e.namespace || "";
  return r.startsWith(n) ? r.substr(n.length + 1) : r || n;
}
function $2(t, e, n, r = Kn()) {
  const s = t && `[${t}]` || "", o = [], i = typeof e == "string" ? r.extend(e) : e, a = Hn(w(e, p4), i, r);
  return h(n);
  function c(d, T) {
    return O2(o, $2(t, a.replace(/^[^:]+/, d), T, r));
  }
  function h(d) {
    const T = d && `[${d}]` || "", k = i && Rt(i, T) || V2, R = Rt(r, `${s} ${T}`, k);
    return Object.assign(i ? k : R, {
      label: t,
      sibling: c,
      info: R,
      step: h
    });
  }
}
function Yn(t, e) {
  return (n) => {
    e("[ERROR] child process exception %o", n), t.push(Buffer.from(String(n.stack), "ascii"));
  };
}
function Ot(t, e, n, r) {
  return (s) => {
    n("%s received %L bytes", e, s), r("%B", s), t.push(s);
  };
}
function Xn(t, e, n = V2) {
  const r = (o) => {
    n(null, o);
  }, s = (o) => {
    o?.task === t && n(o, undefined);
  };
  e.then(r, s);
}
function Ct(t, e) {
  return dn((n) => {
    if (!Ft(t))
      throw new Error(`Git.cwd: cannot change to non-directory "${t}"`);
    return (e || n).cwd = t;
  });
}
function tt(t) {
  const e = ["checkout", ...t];
  return e[1] === "-b" && e.includes("-B") && (e[1] = ht(e, "-B")), g2(e);
}
function Jn() {
  return {
    checkout() {
      return this._runTask(tt(m4(arguments, 1)), u4(arguments));
    },
    checkoutBranch(t, e) {
      return this._runTask(tt([
        "-b",
        t,
        e,
        ...m4(arguments)
      ]), u4(arguments));
    },
    checkoutLocalBranch(t) {
      return this._runTask(tt([
        "-b",
        t,
        ...m4(arguments)
      ]), u4(arguments));
    }
  };
}
function At(t, e, n, ...r) {
  return p4(n) ? e(n, w(r[0], p4), m4(arguments)) : b4(`git.${t}() requires a string 'repoPath'`);
}
function tr() {
  return {
    clone(t, ...e) {
      return this._runTask(At("clone", ne2, w(t, p4), ...e), u4(arguments));
    },
    mirror(t, ...e) {
      return this._runTask(At("mirror", Zn, w(t, p4), ...e), u4(arguments));
    }
  };
}
function er(t, e, n = false) {
  if (!Ge(t))
    return b4("git.cmd must be used as a tagged template literal, for example git.cmd`status`, use git.raw to supply an array of arguments");
  try {
    return g2(He(t, e), n);
  } catch (r) {
    if (r instanceof Re)
      return b4(`git.cmd: ${r.message}`);
    throw r;
  }
}
function rr(t) {
  return S2({
    author: null,
    branch: "",
    commit: "",
    root: false,
    summary: {
      changes: 0,
      insertions: 0,
      deletions: 0
    }
  }, nr, t);
}
function sr(t, e, n) {
  return {
    commands: [
      "-c",
      "core.abbrev=40",
      "commit",
      ...z2(t, "-m"),
      ...e,
      ...n
    ],
    format: "utf-8",
    parser: rr
  };
}
function or() {
  return { commit(e, ...n) {
    const r = u4(arguments), s = t(e) || sr(_2(e), _2(w(n[0], W3, [])), [...j3(w(n[1], Q3, [])), ...m4(arguments, 0, true)]);
    return this._runTask(s, r);
  } };
  function t(e) {
    return !W3(e) && b4("git.commit: requires the commit message to be supplied as a string/string[]");
  }
}
function ir() {
  return {
    count: 0,
    garbage: 0,
    inPack: 0,
    packs: 0,
    prunePackable: 0,
    size: 0,
    sizeGarbage: 0,
    sizePack: 0
  };
}
function ur() {
  return { countObjects() {
    return this._runTask({
      commands: ["count-objects", "--verbose"],
      format: "utf-8",
      parser(t) {
        return S2(ir(), [ar], t);
      }
    });
  } };
}
function cr() {
  return { emptyTreeCommit() {
    return this._runTask(g2([
      "hash-object",
      "-t",
      "tree",
      "/dev/null"
    ], true), u4(arguments));
  } };
}
function fr() {
  return { firstCommit() {
    return this._runTask(g2([
      "rev-list",
      "--max-parents=0",
      "HEAD"
    ], true), u4(arguments));
  } };
}
function lr(t, e) {
  const n = ["hash-object", t];
  return e && n.push("-w"), g2(n, true);
}
function pr(t, e, n) {
  const r = String(n).trim();
  let s;
  if (s = hr.exec(r))
    return new et(t, e, false, s[1]);
  if (s = mr.exec(r))
    return new et(t, e, true, s[1]);
  let o = "";
  const i = r.split(" ");
  for (;i.length; )
    if (i.shift() === "in") {
      o = i.join(" ");
      break;
    }
  return new et(t, e, /^re/i.test(r), o);
}
function dr(t) {
  return t.includes(re2);
}
function gr(t = false, e, n) {
  const r = ["init", ...n];
  return t && !dr(r) && r.splice(1, 0, re2), {
    commands: r,
    format: "utf-8",
    parser(s) {
      return pr(r.includes("--bare"), e, s);
    }
  };
}
function yr(t) {
  return t === undefined ? b4("interpretTrailers called without input content") : {
    format: "utf-8",
    parser(e) {
      return Object.fromEntries(lt(e, (n) => {
        const r = n.indexOf(":");
        return [Gt(n.substring(0, r).toLowerCase()), n.substring(r + 2).trim()];
      }));
    },
    commands: ["interpret-trailers", "--parse"],
    input: t
  };
}
function wr() {
  return { interpretTrailers(t) {
    return this._runTask(yr(w(t, Je)), u4(arguments));
  } };
}
function yt(t) {
  for (let e = 0;e < t.length; e++) {
    const n = se2.exec(t[e]);
    if (n)
      return `--${n[1]}`;
  }
  return "";
}
function br(t) {
  return se2.test(t);
}
function oe2(t = C3.NONE) {
  const e = Er[t];
  return (n) => S2(new Tr, e, n, false);
}
function Rr(t, e) {
  return e.reduce((n, r, s) => (n[r] = t[s] || "", n), /* @__PURE__ */ Object.create({ diff: null }));
}
function ce2(t = ue2, e = Sr, n = C3.NONE) {
  const r = oe2(n);
  return function(s) {
    const o = Y3(s.trim(), false, ie2).map(function(i) {
      const a = i.split(ae2), c = Rr(a[0].split(t), e);
      return a.length > 1 && a[1].trim() && (c.diff = r(a[1])), c;
    });
    return {
      all: o,
      latest: o.length && o[0] || null,
      total: o.length
    };
  };
}
function Or(t) {
  let e = yt(t);
  const n = ["diff"];
  return e === C3.NONE && (e = C3.STAT, n.push("--stat=4096")), n.push(...t), wt(n) || {
    commands: n,
    format: "utf-8",
    parser: oe2(e)
  };
}
function wt(t) {
  const e = t.filter(br);
  if (e.length > 1)
    return b4(`Summary flags are mutually exclusive - pick one of ${e.join(",")}`);
  if (e.length && t.includes("-z"))
    return b4(`Summary flag ${e} parsing is not compatible with null termination option '-z'`);
}
function Cr(t, e) {
  const n = [], r = [];
  return Object.keys(t).forEach((s) => {
    n.push(s), r.push(String(t[s]));
  }), [n, r.join(e)];
}
function Ar(t) {
  return Object.keys(t).reduce((e, n) => ((n in fe2) || (e[n] = t[n]), e), {});
}
function le2(t = {}, e = []) {
  const n = w(t.splitter, p4, ue2), [s, o] = Cr(pt(t.format) ? t.format : {
    hash: "%H",
    date: t.strictDate === false ? "%ai" : "%aI",
    message: "%s",
    refs: "%D",
    body: t.multiLine ? "%B" : "%b",
    author_name: t.mailMap !== false ? "%aN" : "%an",
    author_email: t.mailMap !== false ? "%aE" : "%ae"
  }, n), i = [], a = [`--pretty=format:${ie2}${o}${ae2}`, ...e], c$1 = t.n || t["max-count"] || t.maxCount;
  if (c$1 && a.push(`--max-count=${c$1}`), t.from || t.to) {
    const h = t.symmetric !== false ? "..." : "..";
    i.push(`${t.from || ""}${h}${t.to || ""}`);
  }
  return p4(t.file) && a.push("--follow", c3(t.file)), qt(Ar(t), a), {
    fields: s,
    splitter: n,
    commands: [...a, ...i]
  };
}
function xr(t, e, n) {
  const r = ce2(t, e, yt(n));
  return {
    commands: ["log", ...n],
    format: "utf-8",
    parser: r
  };
}
function $r() {
  return { log(...n) {
    const r = u4(arguments), s = le2(dt(arguments), j3(w(arguments[0], Q3, []))), o = e(...n) || wt(s.commands) || t(s);
    return this._runTask(o, r);
  } };
  function t(n) {
    return xr(n.splitter, n.fields, n.commands);
  }
  function e(n, r) {
    return p4(n) && p4(r) && b4("git.log(string, string) should be replaced with git.log({ from: string, to: string })");
  }
}
function rt(t) {
  return t.objects = t.objects || {
    compressing: 0,
    counting: 0,
    enumerating: 0,
    packReused: 0,
    reused: {
      count: 0,
      delta: 0
    },
    total: {
      count: 0,
      delta: 0
    }
  };
}
function $t(t) {
  const e = /^\s*(\d+)/.exec(t), n = /delta (\d+)/i.exec(t);
  return {
    count: y(e && e[1] || "0"),
    delta: y(n && n[1] || "0")
  };
}
function me2(t, e) {
  return S2({ remoteMessages: new Lr }, Dr, e);
}
function zr(t, e) {
  const n = S2(new Pr, Fr, [t, e]);
  return n.message && n;
}
function Nt(t) {
  return t.length ? {
    commands: ["merge", ...t],
    format: "utf-8",
    parser(e, n) {
      const r = de2(e, n);
      if (r.failed)
        throw new F2(r);
      return r;
    }
  } : b4("Git.merge requires at least one option");
}
function Kr(t, e, n) {
  const r = n.includes("deleted"), s = n.includes("tag") || /^refs\/tags/.test(t), o = !n.includes("new");
  return {
    deleted: r,
    tag: s,
    branch: !s,
    new: !o,
    alreadyUpdated: o,
    local: t,
    remote: e
  };
}
function Qr(t = {}, e) {
  return O2(e, "--tags"), ge(t, e);
}
function ge(t = {}, e) {
  const n = ["push", ...e];
  return t.branch && n.splice(1, 0, t.branch), t.remote && n.splice(1, 0, t.remote), ht(n, "-v"), O2(n, "--verbose"), O2(n, "--porcelain"), {
    commands: n,
    format: "utf-8",
    parser: Vr
  };
}
function Xr() {
  return {
    showBuffer() {
      const t = ["show", ...m4(arguments, 1)];
      return t.includes("--binary") || t.splice(1, 0, "--binary"), this._runTask(Ht(t), u4(arguments));
    },
    show() {
      const t = ["show", ...m4(arguments, 1)];
      return this._runTask(g2(t), u4(arguments));
    }
  };
}
function Pt(t) {
  const [e, n] = t.split(G2);
  return {
    from: n || e,
    to: e
  };
}
function E3(t, e, n) {
  return [`${t}${e}`, n];
}
function st(t, ...e) {
  return e.map((n) => E3(t, n, (r, s) => r.conflicted.push(s)));
}
function rs(t, e) {
  const n = e.trim();
  switch (" ") {
    case n.charAt(2):
      return r(n.charAt(0), n.charAt(1), n.slice(3));
    case n.charAt(1):
      return r(" ", n.charAt(0), n.slice(2));
    default:
      return;
  }
  function r(s, o, i) {
    const a = `${s}${o}`, c = es.get(a);
    c && c(t, i), a !== "##" && a !== "!!" && t.files.push(new Zr(i, s, o));
  }
}
function os(t) {
  return {
    format: "utf-8",
    commands: [
      "status",
      "--porcelain",
      "-b",
      "-u",
      "--null",
      ...t.filter((n) => !ss.includes(n))
    ],
    parser(n) {
      return ns(n);
    }
  };
}
function H(t = 0, e = 0, n = 0, r = "", s = true) {
  return Object.defineProperty({
    major: t,
    minor: e,
    patch: n,
    agent: r,
    installed: s
  }, "toString", {
    value() {
      return `${this.major}.${this.minor}.${this.patch}`;
    },
    configurable: false,
    enumerable: false
  });
}
function is() {
  return H(0, 0, 0, "", false);
}
function as() {
  return { version() {
    return this._runTask({
      commands: ["--version"],
      format: "utf-8",
      parser: cs,
      onError(t, e, n, r) {
        if (t.exitCode === X2.NOT_FOUND)
          return n(Buffer.from(ye2));
        r(e);
      }
    });
  } };
}
function cs(t) {
  return t === ye2 ? is() : S2(H(0, 0, 0, t), us, t);
}
function hs(t, e) {
  return g2([
    "apply",
    ...e,
    ...t
  ]);
}
function Mt(t) {
  return t ? t.charAt(0) : "";
}
function Te2(t, e = false) {
  return S2(new ms, e ? [ds] : ps, t);
}
function ys(t, e) {
  return {
    branch: t,
    hash: e,
    success: true
  };
}
function ws(t) {
  return {
    branch: t,
    hash: null,
    success: false
  };
}
function _e2(t, e) {
  return e === X2.ERROR && ke2.test(t);
}
function ks(t) {
  const e = [
    "-d",
    "-D",
    "--delete"
  ];
  return t.some((n) => e.includes(n));
}
function _s(t) {
  const e = ks(t), n = t.includes("--show-current"), r = ["branch", ...t];
  return r.length === 1 && r.push("-a"), r.includes("-v") || r.splice(1, 0, "-v"), {
    format: "utf-8",
    commands: r,
    parser(s, o) {
      return e ? bt(s, o).all[0] : Te2(s, n);
    }
  };
}
function vs() {
  return {
    format: "utf-8",
    commands: ["branch", "-v"],
    parser(t) {
      return Te2(t);
    }
  };
}
function Es(t, e = false) {
  return {
    format: "utf-8",
    commands: [
      "branch",
      "-v",
      e ? "-D" : "-d",
      ...t
    ],
    parser(n, r) {
      return bt(n, r);
    },
    onError({ exitCode: n, stdOut: r }, s, o, i) {
      if (!_e2(String(s), n))
        return i(s);
      o(r);
    }
  };
}
function Ss(t, e = false) {
  const n = {
    format: "utf-8",
    commands: [
      "branch",
      "-v",
      e ? "-D" : "-d",
      t
    ],
    parser(r, s) {
      return bt(r, s).branches[t];
    },
    onError({ exitCode: r, stdErr: s, stdOut: o }, i, a, c) {
      if (!_e2(String(i), r))
        return c(i);
      throw new F2(n.parser(q2(o), q2(s)), String(i));
    }
  };
  return n;
}
function Rs(t) {
  return {
    commands: ["check-ignore", ...t],
    format: "utf-8",
    parser: Os
  };
}
function Os(t) {
  return t.split(/\n/g).map(Cs).filter(Boolean);
}
function Cs(t) {
  const e = t.trim().replace(/^["']|["']$/g, "");
  return e && normalize2(e);
}
function xs(t, e) {
  return S2({
    raw: t,
    remote: null,
    branches: [],
    tags: [],
    updated: [],
    deleted: []
  }, As, [t, e]);
}
function $s(t) {
  return /^--upload-pack(=|$)/.test(t);
}
function Ns(t, e, n) {
  const r = ["fetch", ...n];
  return t && e && r.push(t, e), r.find($s) ? b4("git.fetch: potential exploit argument blocked.") : {
    commands: r,
    format: "utf-8",
    parser: xs
  };
}
function Ms(t) {
  return S2({ moves: [] }, Ps, t);
}
function Ds(t, e) {
  return {
    commands: [
      "mv",
      "-v",
      ..._2(t),
      e
    ],
    format: "utf-8",
    parser: Ms
  };
}
function Ls(t, e, n) {
  const r = ["pull", ...n];
  return t && e && r.splice(1, 0, t, e), {
    commands: r,
    format: "utf-8",
    parser(s, o) {
      return pe(s, o);
    },
    onError(s, o, i, a) {
      const c = q2(s.stdOut), h = q2(s.stdErr), d = zr(c, h);
      if (d)
        return a(new F2(d));
      const T = de2(c, h);
      if (T.failed)
        return a(new F2(T));
      a(o);
    }
  };
}
function js(t) {
  const e = {};
  return ve(t, ([n]) => e[n] = { name: n }), Object.values(e);
}
function Bs(t) {
  const e = {};
  return ve(t, ([n, r, s]) => {
    Object.hasOwn(e, n) || (e[n] = {
      name: n,
      refs: {
        fetch: "",
        push: ""
      }
    }), s && r && (e[n].refs[s.replace(/[^a-z]/g, "")] = r);
  }), Object.values(e);
}
function ve(t, e) {
  lt(t, (n) => e(n.split(/\s+/)));
}
function Is(t, e, n) {
  return g2([
    "remote",
    "add",
    ...n,
    t,
    e
  ]);
}
function Us(t) {
  const e = ["remote"];
  return t && e.push("-v"), {
    commands: e,
    format: "utf-8",
    parser: t ? Bs : js
  };
}
function Fs(t) {
  const e = [...t];
  return e[0] !== "ls-remote" && e.unshift("ls-remote"), g2(e);
}
function Gs(t) {
  const e = [...t];
  return e[0] !== "remote" && e.unshift("remote"), g2(e);
}
function zs(t) {
  return g2([
    "remote",
    "remove",
    t
  ]);
}
function qs(t = {}, e) {
  const n = le2(t), r = [
    "stash",
    "list",
    ...n.commands,
    ...e
  ], s = ce2(n.splitter, n.fields, yt(r));
  return wt(r) || {
    commands: r,
    format: "utf-8",
    parser: s
  };
}
function Ws(t, e) {
  return J2([
    "add",
    t,
    e
  ]);
}
function Ks(t) {
  return J2(["init", ...t]);
}
function J2(t) {
  const e = [...t];
  return e[0] !== "submodule" && e.unshift("submodule"), g2(e);
}
function Hs(t) {
  return J2(["update", ...t]);
}
function Qs(t, e) {
  const n = Number.isNaN(t);
  return n !== Number.isNaN(e) ? n ? 1 : -1 : n ? Ee2(t, e) : 0;
}
function Ee2(t, e) {
  return t === e ? 0 : t > e ? 1 : -1;
}
function Xs(t) {
  return t.trim();
}
function I2(t) {
  return typeof t == "string" && parseInt(t.replace(/^\D+/g, ""), 10) || 0;
}
function Js(t = []) {
  const e = t.some((n) => /^--sort=/.test(n));
  return {
    format: "utf-8",
    commands: [
      "tag",
      "-l",
      ...t
    ],
    parser(n) {
      return Ys(n, e);
    }
  };
}
function Zs(t) {
  return {
    format: "utf-8",
    commands: ["tag", t],
    parser() {
      return { name: t };
    }
  };
}
function to(t, e) {
  return {
    format: "utf-8",
    commands: [
      "tag",
      "-a",
      "-m",
      e,
      t
    ],
    parser() {
      return { name: t };
    }
  };
}
function f3(t, e) {
  this._plugins = e, this._executor = new Qn(t.baseDir, new ls(t.maxConcurrentProcesses), e), this._trimmed = t.trimmed;
}
function eo(t) {
  return t ? [{
    type: "spawn.before",
    action(r, s) {
      t.aborted && s.kill(new x2(undefined, "abort", "Abort already signaled"));
    }
  }, {
    type: "spawn.after",
    action(r, s) {
      function o() {
        s.kill(new x2(undefined, "abort", "Abort signal received"));
      }
      t.addEventListener("abort", o), s.spawned.on("close", () => t.removeEventListener("abort", o));
    }
  }] : undefined;
}
function ro(t, e = false) {
  const n = new Set(t.map((r) => r.toLowerCase().trim()));
  return {
    type: "spawn.options",
    action(r, s) {
      const o = { ...r.env ?? process.env }, i = new Set(Object.keys(s.env).map((a) => a.toLowerCase().trim()));
      for (const a of Object.keys(o)) {
        const c = a.toLowerCase().trim();
        if (!(!Pe(c) || n.has(c))) {
          if (i.has(c))
            throw new x2(undefined, "allowEnvironment", `Use of "${a}" is blocked by the environment guard - add it to the allowEnvironment option to permit it`);
          no("removing ambient guarded environment variable %s", a), delete o[a];
        }
      }
      return {
        ...r,
        env: {
          ...o,
          GIT_TEST_DISALLOW_ABBREVIATED_OPTIONS: String(!e)
        }
      };
    }
  };
}
function oo({ unsafe: t = {}, allowConfig: e = [], allowEnvironment: n = [], strict: r }) {
  const s = Ee(Lt(e)), o = new Set(Lt(n, (h) => h.toLowerCase())), i = t.recommended === true || r;
  function a(h) {
    return h.level !== "recommended" || i;
  }
  function c(h) {
    return t[h.category] === true ? true : h.configKey !== undefined ? s(h.configKey) : h.envKey !== undefined ? !Se2.has(h.envKey) && o.has(h.envKey) : false;
  }
  return {
    type: "spawn.args",
    action(h, { env: d }) {
      const T = Ie(...h), k = Ve(d ?? {}, process.env), R = /* @__PURE__ */ new Set;
      for (const v of [...T.vulnerabilities, ...k.vulnerabilities]) {
        if (!c(v)) {
          if (!a(v))
            continue;
          throw new x2(undefined, "unsafe", io(v));
        }
        v.configKey !== undefined && R.add(v.configKey);
      }
      for (const { key: v } of [...T.config.write, ...k.config.write])
        if (!(R.has(v) || Be(v) || s(v))) {
          if (r)
            throw new x2(undefined, "allowConfig", `Configuring "${v}" is not permitted without adding it to the allowConfig option`);
          ao(v);
        }
      return h;
    }
  };
}
function Lt(t, e = (n) => n) {
  return _2(t ?? []).flatMap((n) => e(String(n ?? "").trim()) || []);
}
function io({ message: t, configKey: e, envKey: n }) {
  return e !== undefined ? `${t} or adding "${e}" to the allowConfig option` : n !== undefined && !Se2.has(n) ? `${t} or adding "${n.toUpperCase()}" to the allowEnvironment option` : t;
}
function ao(t) {
  so("config key %s is not in the allowConfig list", t), !Dt.has(t) && (Dt.add(t), process.emitWarning(`simple-git: configuration key "${t}" is not in the list of known-safe keys. Add it to the allowConfig option to keep using it, it will be blocked by default in the next major version.`, { code: "SIMPLE_GIT_UNLISTED_CONFIG" }));
}
function uo(t) {
  const e = z2(t, "-c");
  return {
    type: "spawn.args",
    action(n) {
      return [...e, ...n];
    }
  };
}
function co({ onClose: t = true, onExit: e = 50 } = {}) {
  function n() {
    let s = -1;
    const o = {
      close: (0, import_dist$1.deferred)(),
      closeTimeout: (0, import_dist$1.deferred)(),
      exit: (0, import_dist$1.deferred)(),
      exitTimeout: (0, import_dist$1.deferred)()
    }, i = Promise.race([t === false ? jt : o.closeTimeout.promise, e === false ? jt : o.exitTimeout.promise]);
    return r(t, o.close, o.closeTimeout), r(e, o.exit, o.exitTimeout), {
      close(a) {
        s = a, o.close.done();
      },
      exit(a) {
        s = a, o.exit.done();
      },
      get exitCode() {
        return s;
      },
      result: i
    };
  }
  function r(s, o, i) {
    s !== false && (s === true ? o.promise : o.promise.then(() => Tt(s))).then(i.done);
  }
  return {
    type: "spawn.after",
    async action(s, { spawned: o, close: i }) {
      const a = n();
      let c = true, h = () => {
        c = false;
      };
      o.stdout?.on("data", h), o.stderr?.on("data", h), o.on("error", h), o.on("close", (d) => a.close(d)), o.on("exit", (d) => a.exit(d));
      try {
        await a.result, c && await Tt(50), i(a.exitCode);
      } catch (d) {
        i(a.exitCode, d);
      }
    }
  };
}
function po(t, e) {
  return !t || !(ho.test(t) || e === 0 && mo.test(t));
}
function Bt(t, e) {
  if (t.length < 1 || t.length > 2)
    throw new x2(undefined, "binary", fo);
  if (t.some(po))
    if (e)
      Re2("permitted unsafe binary %o", t);
    else
      throw new x2(undefined, "binary", lo);
  const [r, s] = t;
  return {
    binary: r,
    prefix: s
  };
}
function go(t, e = ["git"], n = false) {
  let r = Bt(_2(e), n);
  t.on("binary", (s) => {
    r = Bt(_2(s), n), Re2.info("reconfiguring %o", r);
  }), t.append("spawn.binary", () => r.binary), t.append("spawn.args", (s) => r.prefix ? [r.prefix, ...s] : s);
}
function yo(t) {
  if (!t)
    return "UNKNOWN";
  for (const [e, { text: n }] of Object.entries(Oe))
    if (t.startsWith(`fatal: ${n}`))
      return e;
  return "UNKNOWN";
}
function bo(t) {
  return !!(t.exitCode && t.stdErr.length);
}
function To(t) {
  return Buffer.concat([...t.stdOut, ...t.stdErr]);
}
function ko(t = false, e = bo, n = To) {
  return (r, s) => !t && r || !e(s) ? r : n(s);
}
function _o(t, e) {
  return t === 128 && e.startsWith("fatal:") ? new wo(e) : new A3(undefined, e);
}
function It(t) {
  return {
    type: "task.error",
    action(e, n) {
      const r = t(e.error, {
        stdErr: n.stdErr,
        stdOut: n.stdOut,
        exitCode: n.exitCode
      });
      return Buffer.isBuffer(r) ? { error: _o(n.exitCode, r.toString("utf-8")) } : { error: r };
    }
  };
}
function vo(t) {
  return {
    type: "spawn.after",
    action(e, { commands: n, input: r, spawned: { stdin: s } }) {
      if (!s)
        return;
      const o = t?.([...n]) ?? r;
      if (!o)
        return ot("generated zero length content, not writing to stdin");
      ot("writing %s bytes to stdin", Qe(o)), s.on("error", (i) => {
        i.code !== "EPIPE" && ot("[ERROR] stdin error %o", i);
      }), s.end(o);
    }
  };
}
function So(t) {
  const e = "--progress", n = [
    "checkout",
    "clone",
    "fetch",
    "pull",
    "push"
  ];
  return [{
    type: "spawn.args",
    action(o, i) {
      return n.includes(i.method) ? Ye(o, e) : o;
    }
  }, {
    type: "spawn.after",
    action(o, i) {
      i.commands.includes(e) && i.spawned.stderr?.on("data", (a) => {
        const c = /^([\s\S]+?):\s*(\d+)% \((\d+)\/(\d+)\)/.exec(a.toString("utf8"));
        c && t({
          method: i.method,
          stage: Ro(c[1]),
          progress: y(c[2]),
          processed: y(c[3]),
          total: y(c[4])
        });
      });
    }
  }];
}
function Ro(t) {
  return String(t.toLowerCase().split(" ", 1)) || "unknown";
}
function Oo(t) {
  const e = Xe(t, ["uid", "gid"]);
  return {
    type: "spawn.options",
    action(n) {
      return {
        ...e,
        ...n
      };
    }
  };
}
function Co() {
  return {
    type: "spawn.args",
    action(t) {
      const e = [];
      let n;
      function r$2(s) {
        (n = n || []).push(...s);
      }
      for (let s = 0;s < t.length; s++) {
        const o$1 = t[s];
        if (r2(o$1)) {
          r$2(o2(o$1));
          continue;
        }
        if (o$1 === "--") {
          r$2(t.slice(s + 1).flatMap((i) => r2(i) && o2(i) || i));
          break;
        }
        e.push(o$1);
      }
      if (n && Ao(t) && Ke(...t))
        throw new x2(undefined, "unsafe", `pathspec values starting with "-" can't be used with "git ${e.find((s) => !s.startsWith("-"))}", it passes the arguments after "--" to "git fetch" where they would be read as options`);
      return n ? [
        ...e,
        "--",
        ...n.map(String)
      ] : e;
    }
  };
}
function Ao(t) {
  return t.some((e) => r2(e) && o2(e).some((n) => n.startsWith("-")));
}
function xo({ block: t, stdErr: e = true, stdOut: n = true }) {
  if (t > 0)
    return {
      type: "spawn.after",
      action(r, s) {
        let o;
        function i() {
          o && clearTimeout(o), o = setTimeout(c, t);
        }
        function a() {
          s.spawned.stdout?.off("data", i), s.spawned.stderr?.off("data", i), s.spawned.off("exit", a), s.spawned.off("close", a), o && clearTimeout(o);
        }
        function c() {
          a(), s.kill(new x2(undefined, "timeout", "block timeout reached"));
        }
        n && s.spawned.stdout?.on("data", i), e && s.spawned.stderr?.on("data", i), s.spawned.on("exit", a), s.spawned.on("close", a), i();
      }
    };
}
var import_dist, import_src, import_dist$1, A3, ze, x2, F2, qe, G2 = "\x00", V2 = () => {}, mt, Q3 = (t) => Array.isArray(t), p4 = (t) => typeof t == "string" || r2(t), Je = (t) => p4(t) || Buffer.isBuffer(t), W3 = (t) => p4(t) || Array.isArray(t) && t.every(p4), zt = (t) => t == null || "number|boolean|function".includes(typeof t) ? false : typeof t.length == "number", X2, K3 = class K {
  constructor(e, n) {
    this.stdOut = e, this.stdErr = n;
  }
  asStrings() {
    return new K(this.stdOut.toString("utf8"), this.stdErr.toString("utf8"));
  }
}, l = class {
  constructor(e, n) {
    this.matches = [], this.useMatches = tn, this.parse = (r, s) => (this.resetMatches(), this._regExp.every((o, i) => this.addMatch(o, i, r(i))) ? this.useMatches(s, this.prepareMatches()) !== false : false), this._regExp = Array.isArray(e) ? e : [e], n && (this.useMatches = n);
  }
  resetMatches() {
    this.matches.length = 0;
  }
  prepareMatches() {
    return this.matches;
  }
  addMatch(e, n, r) {
    const s = r && e.exec(r);
    return s && this.pushMatch(n, s), !!s;
  }
  pushMatch(e, n) {
    this.matches.push(...n.slice(1));
  }
}, N2, en, gt = ({ exitCode: t }, e, n, r) => {
  if (t === X2.UNCLEAN && cn(e))
    return n(Buffer.from("false"));
  r(e);
}, Wt = (t) => t.trim() === "true", fn = class {
  constructor(e) {
    this.paths = [], this.files = [], this.folders = [], this.dryRun = e;
  }
}, ln, hn, mn, Kt, yn = "Git clean interactive mode is not supported", wn = 'Git clean mode parameter ("n" or "f") is required', bn = "Git clean unknown option found in: ", Vt, Yt, On = class {
  constructor() {
    this.files = [], this.values = /* @__PURE__ */ Object.create(null);
  }
  get all() {
    return this._all || (this._all = this.files.reduce((e, n) => Object.assign(e, this.values[n]), {})), this._all;
  }
  addFile(e) {
    if (!(e in this.values)) {
      const n = M3(this.files);
      this.values[e] = n ? Object.create(this.values[n]) : {}, this.files.push(e);
    }
    return this.values[e];
  }
  addValue(e, n, r) {
    const s = this.addFile(e);
    Object.hasOwn(s, n) ? Array.isArray(s[n]) ? s[n].push(r) : s[n] = [s[n], r] : s[n] = r, this._all = undefined;
  }
}, Xt, Jt, Dn, Et, St, jn, B2, U3, Zt, te2, zn, L = class L {
  constructor(e = "GitExecutor") {
    this.logLabel = e, this._queue = /* @__PURE__ */ new Map;
  }
  withProgress(e) {
    return this._queue.get(e);
  }
  createProgress(e) {
    const n = L.getName(e.commands[0]);
    return {
      task: e,
      logger: $2(this.logLabel, n),
      name: n
    };
  }
  push(e) {
    const n = this.createProgress(e);
    return n.logger("Adding task to the queue, commands = %o", e.commands), this._queue.set(e, n), n;
  }
  fatal(e) {
    for (const [n, { logger: r }] of Array.from(this._queue.entries()))
      n === e.task ? (r.info("Failed %o", e), r("Fatal exception, any as-yet un-started tasks run through this executor will not be attempted")) : r.info("A fatal exception occurred in a previous task, the queue has been purged: %o", e.message), this.complete(n);
    if (this._queue.size !== 0)
      throw new Error(`Queue size should be zero after fatal: ${this._queue.size}`);
  }
  complete(e) {
    this.withProgress(e) && this._queue.delete(e);
  }
  attempt(e) {
    const n = this.withProgress(e);
    if (!n)
      throw new A3(undefined, "TasksPendingQueue: attempt called for an unknown task");
    return n.logger("Starting task"), n;
  }
  static getName(e = "empty") {
    return `task:${e}:${++L.counter}`;
  }
}, ct, Vn = class {
  constructor(e, n, r) {
    this._executor = e, this._scheduler = n, this._plugins = r, this._chain = Promise.resolve(), this._queue = new ct;
  }
  get cwd() {
    return this._cwd || this._executor.cwd;
  }
  set cwd(e) {
    this._cwd = e;
  }
  get env() {
    return this._executor.env;
  }
  get outputHandler() {
    return this._executor.outputHandler;
  }
  chain() {
    return this;
  }
  push(e) {
    return this._queue.push(e), this._chain = this._chain.then(() => this.attemptTask(e));
  }
  async attemptTask(e) {
    const n = await this._scheduler.next(), r = () => this._queue.complete(e);
    try {
      const { logger: s } = this._queue.attempt(e);
      return await (vt(e) ? this.attemptEmptyTask(e, s) : this.attemptRemoteTask(e, s));
    } catch (s) {
      throw this.onFatalException(e, s);
    } finally {
      r(), n();
    }
  }
  onFatalException(e, n) {
    const r = n instanceof A3 ? Object.assign(n, { task: e }) : new A3(e, n && String(n));
    return this._chain = Promise.resolve(), this._queue.fatal(r), r;
  }
  async attemptRemoteTask(e, n) {
    const r = this._plugins.exec("spawn.binary", "", this.taskContext(e, e.commands)), s = this._plugins.exec("spawn.args", [...e.commands], this.taskContext(e, e.commands)), o = await this.gitResponse(e, r, s, this.outputHandler, n.step("SPAWN")), i = await this.handleTaskData(e, s, o, n.step("HANDLE"));
    return n("passing response to task's parser as a %s", e.format), gn(e) ? _t(e.parser, i) : _t(e.parser, i.asStrings());
  }
  async attemptEmptyTask(e, n) {
    return n("empty task bypassing child process to call to task's parser"), e.parser(this);
  }
  handleTaskData(e, n, r, s) {
    const { exitCode: o, rejection: i, stdOut: a, stdErr: c } = r;
    return new Promise((h, d) => {
      s("Preparing to handle process response exitCode=%d stdOut=", o);
      const { error: T } = this._plugins.exec("task.error", { error: i }, {
        ...this.taskContext(e, n),
        ...r
      });
      if (T && e.onError)
        return s.info("exitCode=%s handling with custom error handler"), e.onError(r, T, (k) => {
          s.info("custom error handler treated as success"), s("custom error returned a %s", mt(k)), h(new K3(Array.isArray(k) ? Buffer.concat(k) : k, Buffer.concat(c)));
        }, d);
      if (T)
        return s.info("handling as error: exitCode=%s stdErr=%s rejection=%o", o, c.length, i), d(T);
      s.info("retrieving task output complete"), h(new K3(Buffer.concat(a), Buffer.concat(c)));
    });
  }
  async gitResponse(e, n, r, s, o) {
    const i = o.sibling("output"), a = this._plugins.exec("spawn.options", {
      cwd: this.cwd,
      env: this.env,
      windowsHide: true
    }, this.taskContext(e, e.commands));
    return new Promise((c) => {
      const h = [], d = [];
      o.info("%s %o", n, r), o("%O", a);
      let T = this._beforeSpawn(e, r);
      if (T)
        return c({
          stdOut: h,
          stdErr: d,
          exitCode: 9901,
          rejection: T
        });
      this._plugins.exec("spawn.before", undefined, {
        ...this.taskContext(e, r),
        kill(R) {
          T = R || T;
        }
      });
      const k = spawn(n, r, a);
      k.stdout.on("data", Ot(h, "stdOut", o, i.step("stdOut"))), k.stderr.on("data", Ot(d, "stdErr", o, i.step("stdErr"))), k.on("error", Yn(d, o)), s && (o("Passing child process stdOut/stdErr to custom outputHandler"), s(n, k.stdout, k.stderr, [...r])), this._plugins.exec("spawn.after", undefined, {
        ...this.taskContext(e, r),
        spawned: k,
        close(R, v) {
          c({
            stdOut: h,
            stdErr: d,
            exitCode: R,
            rejection: T || v
          });
        },
        kill(R) {
          k.killed || (T = R, k.kill("SIGINT"));
        }
      });
    });
  }
  _beforeSpawn(e, n) {
    let r;
    return this._plugins.exec("spawn.before", undefined, {
      ...this.taskContext(e, n),
      kill(s) {
        r = s || r;
      }
    }), r;
  }
  taskContext(e, n) {
    return {
      method: String(Ve2(e.commands) || ""),
      commands: n,
      env: { ...this.env },
      input: vt(e) ? undefined : e.input
    };
  }
}, Qn = class {
  constructor(e, n, r) {
    this.cwd = e, this._scheduler = n, this._plugins = r, this._chain = this.chain();
  }
  chain() {
    return new Vn(this, this._scheduler, this._plugins);
  }
  push(e) {
    return this._chain.push(e);
  }
}, ne2 = (t, e, n) => {
  const r = ["clone", ...n];
  return p4(t) && r.push(c3(t)), p4(e) && r.push(c3(e)), g2(r);
}, Zn = (t, e, n) => (O2(n, "--mirror"), ne2(t, e, n)), nr, ar, et = class {
  constructor(e, n, r, s) {
    this.bare = e, this.path = n, this.existing = r, this.gitDir = s;
  }
}, hr, mr, re2 = "--bare", C3, se2, Tr = class {
  constructor() {
    this.changed = 0, this.deletions = 0, this.insertions = 0, this.files = [];
  }
}, xt, kr, _r, vr, Er, ie2 = "\xF2\xF2\xF2\xF2\xF2\xF2 ", ae2 = " \xF2\xF2", ue2 = " \xF2 ", Sr, fe2, nt = class {
  constructor(e, n = null, r) {
    this.reason = e, this.file = n, this.meta = r;
  }
  toString() {
    return `${this.file}:${this.reason}`;
  }
}, Nr = class {
  constructor() {
    this.conflicts = [], this.merges = [], this.result = "success";
  }
  get failed() {
    return this.conflicts.length > 0;
  }
  get reason() {
    return this.result;
  }
  toString() {
    return this.conflicts.length ? `CONFLICTS: ${this.conflicts.join(", ")}` : "OK";
  }
}, he = class {
  constructor() {
    this.remoteMessages = { all: [] }, this.created = [], this.deleted = [], this.files = [], this.deletions = {}, this.insertions = {}, this.summary = {
      changes: 0,
      deletions: 0,
      insertions: 0
    };
  }
}, Pr = class {
  constructor() {
    this.remote = "", this.hash = {
      local: "",
      remote: ""
    }, this.branch = {
      local: "",
      remote: ""
    }, this.message = "";
  }
  toString() {
    return this.message;
  }
}, Mr, Dr, Lr = class {
  constructor() {
    this.all = [];
  }
}, Ur, Fr, Gr = (t, e) => S2(new he, Ur, [t, e]), pe = (t, e) => Object.assign(new he, Gr(t, e), me2(t, e)), qr, de2 = (t, e) => Object.assign(Wr(t), pe(t, e)), Wr = (t) => S2(new Nr, qr, t), Hr, Vr = (t, e) => {
  const n = Yr(t, e), r = me2(t, e);
  return {
    ...n,
    ...r
  };
}, Yr = (t, e) => S2({ pushed: [] }, Hr, [t, e]), Jr, Zr = class {
  constructor(e, n, r) {
    if (this.path = e, this.index = n, this.working_dir = r, n === "R" || r === "R") {
      const s = Jr.exec(e) || [
        null,
        e,
        e
      ];
      this.from = s[2] || "", this.path = s[1] || "";
    }
  }
}, ts = class {
  constructor() {
    this.not_added = [], this.conflicted = [], this.created = [], this.deleted = [], this.ignored = undefined, this.modified = [], this.renamed = [], this.files = [], this.staged = [], this.ahead = 0, this.behind = 0, this.current = null, this.tracking = null, this.detached = false, this.isClean = () => !this.files.length;
  }
}, es, ns = function(t) {
  const e = t.split(G2), n = new ts;
  for (let r = 0, s = e.length;r < s; ) {
    let o = e[r++].trim();
    o && (o.charAt(0) === "R" && (o += G2 + (e[r++] || "")), rs(n, o));
  }
  return n;
}, ss, ye2 = "installed=false", us, we = class {
  constructor(e) {
    this._executor = e, this._trimmed = false;
  }
  _runTask(e, n) {
    const r = this._executor.chain(), s = r.push(e);
    return n && Xn(e, s, n), Object.create(this, {
      then: { value: s.then.bind(s) },
      catch: { value: s.catch.bind(s) },
      _executor: { value: r }
    });
  }
  add(e) {
    return this._runTask(g2(["add", ..._2(e)]), u4(arguments));
  }
  cmd(e, ...n) {
    return this._runTask(er(e, n, this._trimmed));
  }
  cwd(e) {
    const n = u4(arguments);
    return typeof e == "string" ? this._runTask(Ct(e, this._executor), n) : typeof e?.path == "string" ? this._runTask(Ct(e.path, e.root && this._executor || undefined), n) : this._runTask(b4("Git.cwd: workingDirectory must be supplied as a string"), n);
  }
  hashObject(e, n) {
    return this._runTask(lr(e, n === true), u4(arguments));
  }
  init(e) {
    return this._runTask(gr(e === true, this._executor.cwd, m4(arguments)), u4(arguments));
  }
  merge() {
    return this._runTask(Nt(m4(arguments)), u4(arguments));
  }
  mergeFromTo(e, n) {
    return p4(e) && p4(n) ? this._runTask(Nt([
      e,
      n,
      ...m4(arguments)
    ]), u4(arguments, false)) : this._runTask(b4("Git.mergeFromTo requires that the 'remote' and 'branch' arguments are supplied as strings"));
  }
  outputHandler(e) {
    return this._executor.outputHandler = e, this;
  }
  push() {
    const e = ge({
      remote: w(arguments[0], p4),
      branch: w(arguments[1], p4)
    }, m4(arguments));
    return this._runTask(e, u4(arguments));
  }
  stash() {
    return this._runTask(g2(["stash", ...m4(arguments)]), u4(arguments));
  }
  status() {
    return this._runTask(os(m4(arguments)), u4(arguments));
  }
}, fs, ls = class {
  constructor(e = 2) {
    this.concurrency = e, this.logger = $2("", "scheduler"), this.pending = [], this.running = [], this.logger("Constructed, concurrency=%s", e);
  }
  schedule() {
    if (!this.pending.length || this.running.length >= this.concurrency) {
      this.logger("Schedule attempt ignored, pending=%s running=%s concurrency=%s", this.pending.length, this.running.length, this.concurrency);
      return;
    }
    const e = O2(this.running, this.pending.shift());
    this.logger("Attempting id=%s", e.id), e.done(() => {
      this.logger("Completing id=", e.id), ht(this.running, e), this.schedule();
    });
  }
  next() {
    const { promise: e, id: n } = O2(this.pending, fs());
    return this.logger("Scheduling id=%s", n), this.schedule(), e;
  }
}, be2, ms = class {
  constructor() {
    this.all = [], this.branches = {}, this.current = "", this.detached = false;
  }
  push(e, n, r, s, o) {
    e === "*" && (this.detached = n, this.current = r), this.all.push(r), this.branches[r] = {
      current: e === "*",
      linkedWorkTree: e === "+",
      name: r,
      commit: s,
      label: o
    };
  }
}, ps, ds, gs = class {
  constructor() {
    this.all = [], this.branches = {}, this.errors = [];
  }
  get success() {
    return !this.errors.length;
  }
}, bs, ke2, Ts, bt = (t, e) => S2(new gs, Ts, [t, e]), As, Ps, Vs = class {
  constructor(e, n) {
    this.all = e, this.latest = n;
  }
}, Ys = function(t, e = false) {
  const n = t.split(`
`).map(Xs).filter(Boolean);
  e || n.sort(function(s, o) {
    const i = s.split("."), a = o.split(".");
    if (i.length === 1 || a.length === 1)
      return Qs(I2(i[0]), I2(a[0]));
    for (let c = 0, h = Math.max(i.length, a.length);c < h; c++) {
      const d = Ee2(I2(i[c]), I2(a[c]));
      if (d)
        return d;
    }
    return 0;
  });
  return new Vs(n, e ? n[0] : [...n].reverse().find((s) => s.indexOf(".") >= 0));
}, no, so, Se2, Dt, jt, Re2, fo = "Invalid value supplied for custom binary, requires a single string or an array containing either one or two strings", lo = "Invalid value supplied for custom binary, restricted characters must be removed or supply the unsafe.allowUnsafeCustomBinary option", ho, mo, Oe, wo, ot, Eo = class {
  constructor() {
    this.plugins = /* @__PURE__ */ new Set, this.events = new EventEmitter;
  }
  on(e, n) {
    this.events.on(e, n);
  }
  reconfigure(e, n) {
    this.events.emit(e, n);
  }
  append(e, n) {
    const r = O2(this.plugins, {
      type: e,
      action: n
    });
    return () => this.plugins.delete(r);
  }
  add(e) {
    const n = [];
    return _2(e).forEach((r) => {
      r && this.plugins.add(O2(n, r));
    }), () => {
      n.forEach((r) => {
        this.plugins.delete(r);
      });
    };
  }
  exec(e, n, r) {
    let s = n;
    const o = Object.freeze(Object.create(r));
    for (const i of this.plugins)
      i.type === e && (s = i.action(s, o));
    return s;
  }
}, Io = (t, e) => {
  const n = new Eo, r = nn(t && (typeof t == "string" ? { baseDir: t } : t) || {}, e);
  if (!Ft(r.baseDir))
    throw new ze(r, "Cannot use simple-git on a directory that does not exist");
  return Array.isArray(r.config) && n.add(uo(r.config)), n.add(oo({
    unsafe: r.unsafe,
    allowConfig: r.allowConfig,
    allowEnvironment: r.allowEnvironment,
    strict: r.strict === true
  })), n.add(co(r.completion)), r.abort && n.add(eo(r.abort)), r.progress && n.add(So(r.progress)), r.timeout && n.add(xo(r.timeout)), r.spawnOptions && n.add(Oo(r.spawnOptions)), n.add(Co()), n.add(vo(r.input)), n.add(It(ko(true))), r.errors && n.add(It(r.errors)), go(n, r.binary, r.unsafe?.allowUnsafeCustomBinary), n.add(ro(r.allowEnvironment ?? [], r.unsafe?.allowAbbreviatedOptions)), new f3(r, n);
};
var init_simple_git = __esm(() => {
  init_rolldown_runtime();
  init_args_pathspec();
  init_argv_parser();
  init_file_exists();
  init_promise_deferred();
  import_dist = require_dist2();
  import_src = /* @__PURE__ */ __toESM2(require_src$1(), 1);
  import_dist$1 = require_dist3();
  A3 = class extends Error {
    constructor(e, n) {
      super(n), this.task = e, Object.setPrototypeOf(this, new.target.prototype);
    }
  };
  ze = class extends A3 {
    constructor(e, n) {
      super(undefined, n), this.config = e;
    }
  };
  x2 = class extends A3 {
    constructor(e, n, r) {
      super(e, r), this.task = e, this.plugin = n, Object.setPrototypeOf(this, new.target.prototype);
    }
  };
  F2 = class extends A3 {
    constructor(e, n) {
      super(undefined, n || String(e)), this.git = e;
    }
  };
  qe = class extends A3 {
    constructor(e) {
      super(undefined, e);
    }
  };
  mt = Object.prototype.toString.call.bind(Object.prototype.toString);
  X2 = /* @__PURE__ */ ((t) => (t[t.SUCCESS = 0] = "SUCCESS", t[t.ERROR = 1] = "ERROR", t[t.NOT_FOUND = -2] = "NOT_FOUND", t[t.UNCLEAN = 128] = "UNCLEAN", t))(X2 || {});
  N2 = class extends l {
    addMatch(e, n, r) {
      return /^remote:\s/.test(String(r)) && super.addMatch(e, n, r);
    }
    pushMatch(e, n) {
      (e > 0 || n.length > 1) && super.pushMatch(e, n);
    }
  };
  en = {
    binary: "git",
    maxConcurrentProcesses: 5,
    config: [],
    trimmed: false
  };
  ln = /^[a-z]+\s*/i;
  hn = /^[a-z]+\s+[a-z]+\s*/i;
  mn = /\/$/;
  Kt = [];
  Vt = /* @__PURE__ */ ((t) => (t.DRY_RUN = "n", t.FORCE = "f", t.IGNORED_INCLUDED = "x", t.IGNORED_ONLY = "X", t.EXCLUDING = "e", t.QUIET = "q", t.RECURSIVE = "d", t))(Vt || {});
  Yt = /* @__PURE__ */ new Set(["i", ...j3(Object.values(Vt))]);
  Xt = /* @__PURE__ */ ((t) => (t.system = "system", t.global = "global", t.local = "local", t.worktree = "worktree", t))(Xt || {});
  Jt = /* @__PURE__ */ ((t) => (t.ADDED = "A", t.COPIED = "C", t.DELETED = "D", t.MODIFIED = "M", t.RENAMED = "R", t.CHANGED = "T", t.UNMERGED = "U", t.UNKNOWN = "X", t.BROKEN = "B", t))(Jt || {});
  Dn = new Set(Object.values(Jt));
  jn = ["-h"];
  B2 = /* @__PURE__ */ Symbol("grepQuery");
  U3 = /* @__PURE__ */ Symbol("grepTrees");
  Zt = class {
    constructor() {
      this[St] = [], this[Et] = [];
    }
    *[(St = B2, Et = U3, Symbol.iterator)]() {
      yield* this[B2], yield* this[U3];
    }
    and(...e) {
      return e.length && this[B2].push("--and", "(", ...z2(e, "-e"), ")"), this;
    }
    param(...e) {
      return this[B2].push(...z2(e, "-e")), this;
    }
    tree(...e) {
      return this[U3].push(...e), this;
    }
  };
  te2 = /* @__PURE__ */ ((t) => (t.MIXED = "mixed", t.SOFT = "soft", t.HARD = "hard", t.MERGE = "merge", t.KEEP = "keep", t))(te2 || {});
  zn = j3(Object.values(te2));
  import_src.default.formatters.L = (t) => String(zt(t) ? t.length : "-");
  import_src.default.formatters.B = (t) => Buffer.isBuffer(t) ? t.toString("utf8") : mt(t);
  L.counter = 0;
  ct = L;
  nr = [
    new l(/^\[([^\s]+)( \([^)]+\))? ([^\]]+)/, (t, [e, n, r]) => {
      t.branch = e, t.commit = r, t.root = !!n;
    }),
    new l(/\s*Author:\s(.+)/i, (t, [e]) => {
      const n = e.split("<"), r = n.pop();
      !r || !r.includes("@") || (t.author = {
        email: r.substr(0, r.length - 1),
        name: n.join("<").trim()
      });
    }),
    new l(/(\d+)[^,]*(?:,\s*(\d+)[^,]*)(?:,\s*(\d+))/g, (t, [e, n, r]) => {
      t.summary.changes = parseInt(e, 10) || 0, t.summary.insertions = parseInt(n, 10) || 0, t.summary.deletions = parseInt(r, 10) || 0;
    }),
    new l(/^(\d+)[^,]*(?:,\s*(\d+)[^(]+\(([+-]))?/, (t, [e, n, r]) => {
      t.summary.changes = parseInt(e, 10) || 0;
      const s = parseInt(n, 10) || 0;
      r === "-" ? t.summary.deletions = s : r === "+" && (t.summary.insertions = s);
    })
  ];
  ar = new l(/([a-z-]+): (\d+)$/, (t, [e, n]) => {
    const r = Gt(e);
    Object.hasOwn(t, r) && (t[r] = y(n));
  });
  hr = /^Init.+ repository in (.+)$/;
  mr = /^Rein.+ in (.+)$/;
  C3 = /* @__PURE__ */ ((t) => (t.NONE = "", t.STAT = "--stat", t.NUM_STAT = "--numstat", t.NAME_ONLY = "--name-only", t.NAME_STATUS = "--name-status", t))(C3 || {});
  se2 = /^--(stat|numstat|name-only|name-status)(=|$)/;
  xt = [
    new l(/^(.+)\s+\|\s+(\d+)(\s+[+\-]+)?$/, (t, [e, n, r = ""]) => {
      t.files.push({
        file: e.trim(),
        changes: y(n),
        insertions: r.replace(/[^+]/g, "").length,
        deletions: r.replace(/[^-]/g, "").length,
        binary: false
      });
    }),
    new l(/^(.+) \|\s+Bin ([0-9.]+) -> ([0-9.]+) ([a-z]+)/, (t, [e, n, r]) => {
      t.files.push({
        file: e.trim(),
        before: y(n),
        after: y(r),
        binary: true
      });
    }),
    new l(/^(.+)\s+\|\s+Bin\s*$/, (t, [e]) => {
      t.files.push({
        file: e.trim(),
        before: 0,
        after: 0,
        binary: true
      });
    }),
    new l(/(\d+) files? changed\s*((?:, \d+ [^,]+){0,2})/, (t, [e, n]) => {
      const r = /(\d+) i/.exec(n), s = /(\d+) d/.exec(n);
      t.changed = y(e), t.insertions = y(r?.[1]), t.deletions = y(s?.[1]);
    })
  ];
  kr = [new l(/(\d+)\t(\d+)\t(.+)$/, (t, [e, n, r]) => {
    const s = y(e), o = y(n);
    t.changed++, t.insertions += s, t.deletions += o, t.files.push({
      file: r,
      changes: s + o,
      insertions: s,
      deletions: o,
      binary: false
    });
  }), new l(/-\t-\t(.+)$/, (t, [e]) => {
    t.changed++, t.files.push({
      file: e,
      after: 0,
      before: 0,
      binary: true
    });
  })];
  _r = [new l(/(.+)$/, (t, [e]) => {
    t.changed++, t.files.push({
      file: e,
      changes: 0,
      insertions: 0,
      deletions: 0,
      binary: false
    });
  })];
  vr = [new l(/([ACDMRTUXB])([0-9]{0,3})\t(.[^\t]*)(\t(.[^\t]*))?$/, (t, [e, n, r, s, o]) => {
    t.changed++, t.files.push({
      file: o ?? r,
      changes: 0,
      insertions: 0,
      deletions: 0,
      binary: false,
      status: kt(Ln(e) && e),
      from: kt(!!o && r !== o && r),
      similarity: y(n)
    });
  })];
  Er = {
    [C3.NONE]: xt,
    [C3.STAT]: xt,
    [C3.NUM_STAT]: kr,
    [C3.NAME_STATUS]: vr,
    [C3.NAME_ONLY]: _r
  };
  Sr = [
    "hash",
    "date",
    "message",
    "refs",
    "author_name",
    "author_email"
  ];
  fe2 = /* @__PURE__ */ ((t) => (t[t["--pretty"] = 0] = "--pretty", t[t["max-count"] = 1] = "max-count", t[t.maxCount = 2] = "maxCount", t[t.n = 3] = "n", t[t.file = 4] = "file", t[t.format = 5] = "format", t[t.from = 6] = "from", t[t.to = 7] = "to", t[t.splitter = 8] = "splitter", t[t.symmetric = 9] = "symmetric", t[t.mailMap = 10] = "mailMap", t[t.multiLine = 11] = "multiLine", t[t.strictDate = 12] = "strictDate", t))(fe2 || {});
  Mr = [
    new N2(/^remote:\s*(enumerating|counting|compressing) objects: (\d+),/i, (t, [e, n]) => {
      const r = e.toLowerCase(), s = rt(t.remoteMessages);
      Object.assign(s, { [r]: y(n) });
    }),
    new N2(/^remote:\s*(enumerating|counting|compressing) objects: \d+% \(\d+\/(\d+)\),/i, (t, [e, n]) => {
      const r = e.toLowerCase(), s = rt(t.remoteMessages);
      Object.assign(s, { [r]: y(n) });
    }),
    new N2(/total ([^,]+), reused ([^,]+), pack-reused (\d+)/i, (t, [e, n, r]) => {
      const s = rt(t.remoteMessages);
      s.total = $t(e), s.reused = $t(n), s.packReused = y(r);
    })
  ];
  Dr = [
    new N2(/^remote:\s*(.+)$/, (t, [e]) => (t.remoteMessages.all.push(e.trim()), false)),
    ...Mr,
    new N2([/create a (?:pull|merge) request/i, /\s(https?:\/\/\S+)$/], (t, [e]) => {
      t.remoteMessages.pullRequestUrl = e;
    }),
    new N2([/found (\d+) vulnerabilities.+\(([^)]+)\)/i, /\s(https?:\/\/\S+)$/], (t, [e, n, r]) => {
      t.remoteMessages.vulnerabilities = {
        count: y(e),
        summary: n,
        url: r
      };
    })
  ];
  Ur = [
    new l(/^\s*(.+?)\s+\|\s+\d+\s*(\+*)(-*)/, (t, [e, n, r]) => {
      t.files.push(e), n && (t.insertions[e] = n.length), r && (t.deletions[e] = r.length);
    }),
    new l(/(\d+)\D+((\d+)\D+\(\+\))?(\D+(\d+)\D+\(-\))?/, (t, [e, , n, , r]) => n !== undefined || r !== undefined ? (t.summary.changes = +e || 0, t.summary.insertions = +n || 0, t.summary.deletions = +r || 0, true) : false),
    new l(/^(create|delete) mode \d+ (.+)/, (t, [e, n]) => {
      O2(t.files, n), O2(e === "create" ? t.created : t.deleted, n);
    })
  ];
  Fr = [
    new l(/^from\s(.+)$/i, (t, [e]) => {
      t.remote = e;
    }),
    new l(/^fatal:\s(.+)$/, (t, [e]) => {
      t.message = e;
    }),
    new l(/([a-z0-9]+)\.\.([a-z0-9]+)\s+(\S+)\s+->\s+(\S+)$/, (t, [e, n, r, s]) => {
      t.branch.local = r, t.hash.local = e, t.branch.remote = s, t.hash.remote = n;
    })
  ];
  qr = [
    new l(/^Auto-merging\s+(.+)$/, (t, [e]) => {
      t.merges.push(e);
    }),
    new l(/^CONFLICT\s+\((.+)\): Merge conflict in (.+)$/, (t, [e, n]) => {
      t.conflicts.push(new nt(e, n));
    }),
    new l(/^CONFLICT\s+\((.+\/delete)\): (.+) deleted in (.+) and/, (t, [e, n, r]) => {
      t.conflicts.push(new nt(e, n, { deleteRef: r }));
    }),
    new l(/^CONFLICT\s+\((.+)\):/, (t, [e]) => {
      t.conflicts.push(new nt(e, null));
    }),
    new l(/^Automatic merge failed;\s+(.+)$/, (t, [e]) => {
      t.result = e;
    })
  ];
  Hr = [
    new l(/^Pushing to (.+)$/, (t, [e]) => {
      t.repo = e;
    }),
    new l(/^updating local tracking ref '(.+)'/, (t, [e]) => {
      t.ref = {
        ...t.ref || {},
        local: e
      };
    }),
    new l(/^[=*-]\s+([^:]+):(\S+)\s+\[(.+)]$/, (t, [e, n, r]) => {
      t.pushed.push(Kr(e, n, r));
    }),
    new l(/^Branch '([^']+)' set up to track remote branch '([^']+)' from '([^']+)'/, (t, [e, n, r]) => {
      t.branch = {
        ...t.branch || {},
        local: e,
        remote: n,
        remoteName: r
      };
    }),
    new l(/^([^:]+):(\S+)\s+([a-z0-9]+)\.\.([a-z0-9]+)$/, (t, [e, n, r, s]) => {
      t.update = {
        head: {
          local: e,
          remote: n
        },
        hash: {
          from: r,
          to: s
        }
      };
    })
  ];
  Jr = /^(.+)\0(.+)$/;
  es = new Map([
    E3(" ", "A", (t, e) => t.created.push(e)),
    E3(" ", "D", (t, e) => t.deleted.push(e)),
    E3(" ", "M", (t, e) => t.modified.push(e)),
    E3("A", " ", (t, e) => {
      t.created.push(e), t.staged.push(e);
    }),
    E3("A", "M", (t, e) => {
      t.created.push(e), t.staged.push(e), t.modified.push(e);
    }),
    E3("D", " ", (t, e) => {
      t.deleted.push(e), t.staged.push(e);
    }),
    E3("M", " ", (t, e) => {
      t.modified.push(e), t.staged.push(e);
    }),
    E3("M", "M", (t, e) => {
      t.modified.push(e), t.staged.push(e);
    }),
    E3("R", " ", (t, e) => {
      t.renamed.push(Pt(e));
    }),
    E3("R", "M", (t, e) => {
      const n = Pt(e);
      t.renamed.push(n), t.modified.push(n.to);
    }),
    E3("!", "!", (t, e) => {
      (t.ignored = t.ignored || []).push(e);
    }),
    E3("?", "?", (t, e) => t.not_added.push(e)),
    ...st("A", "A", "U"),
    ...st("D", "D", "U"),
    ...st("U", "A", "D", "U"),
    ["##", (t, e) => {
      const n = /ahead (\d+)/, r = /behind (\d+)/, s = /^(.+?(?=(?:\.{3}|\s|$)))/, o = /\.{3}(\S*)/, i = /\son\s(\S+?)(?=\.{3}|$)/;
      let a = n.exec(e);
      t.ahead = a && +a[1] || 0, a = r.exec(e), t.behind = a && +a[1] || 0, a = s.exec(e), t.current = w(a?.[1], p4, null), a = o.exec(e), t.tracking = w(a?.[1], p4, null), a = i.exec(e), a && (t.current = w(a?.[1], p4, t.current)), t.detached = /\(no branch\)/.test(e);
    }]
  ]);
  ss = ["--null", "-z"];
  us = [new l(/version (\d+)\.(\d+)\.(\d+)(?:\s*\((.+)\))?/, (t, [e, n, r, s = ""]) => {
    Object.assign(t, H(y(e), y(n), y(r), s));
  }), new l(/version (\d+)\.(\d+)\.(\D+)(.+)?$/, (t, [e, n, r, s = ""]) => {
    Object.assign(t, H(y(e), y(n), r, s));
  })];
  Object.assign(we.prototype, Jn(), tr(), or(), Mn(), ur(), cr(), fr(), Gn(), wr(), $r(), Xr(), as());
  fs = /* @__PURE__ */ (() => {
    let t = 0;
    return () => {
      t++;
      const { promise: e, done: n } = (0, import_dist$1.createDeferred)();
      return {
        promise: e,
        done: n,
        id: t
      };
    };
  })();
  be2 = /* @__PURE__ */ ((t) => (t.CURRENT = "*", t.LINKED = "+", t))(be2 || {});
  ps = [new l(/^([*+]\s)?\((?:HEAD )?detached (?:from|at) (\S+)\)\s+([a-z0-9]+)\s(.*)$/, (t, [e, n, r, s]) => {
    t.push(Mt(e), true, n, r, s);
  }), new l(/^([*+]\s)?(\S+)\s+([a-z0-9]+)\s?(.*)$/s, (t, [e, n, r, s]) => {
    t.push(Mt(e), false, n, r, s);
  })];
  ds = new l(/^(\S+)$/s, (t, [e]) => {
    t.push(be2.CURRENT, false, e, "", "");
  });
  bs = /(\S+)\s+\(\S+\s([^)]+)\)/;
  ke2 = /^error[^']+'([^']+)'/m;
  Ts = [new l(bs, (t, [e, n]) => {
    const r = ys(e, n);
    t.all.push(r), t.branches[e] = r;
  }), new l(ke2, (t, [e]) => {
    const n = ws(e);
    t.errors.push(n), t.all.push(n), t.branches[e] = n;
  })];
  As = [
    new l(/From (.+)$/, (t, [e]) => {
      t.remote = e;
    }),
    new l(/\* \[new branch]\s+(\S+)\s*-> (.+)$/, (t, [e, n]) => {
      t.branches.push({
        name: e,
        tracking: n
      });
    }),
    new l(/\* \[new tag]\s+(\S+)\s*-> (.+)$/, (t, [e, n]) => {
      t.tags.push({
        name: e,
        tracking: n
      });
    }),
    new l(/- \[deleted]\s+\S+\s*-> (.+)$/, (t, [e]) => {
      t.deleted.push({ tracking: e });
    }),
    new l(/\s*([^.]+)\.\.(\S+)\s+(\S+)\s*-> (.+)$/, (t, [e, n, r, s]) => {
      t.updated.push({
        name: r,
        tracking: s,
        to: n,
        from: e
      });
    })
  ];
  Ps = [new l(/^Renaming (.+) to (.+)$/, (t, [e, n]) => {
    t.moves.push({
      from: e,
      to: n
    });
  })];
  (f3.prototype = Object.create(we.prototype)).constructor = f3;
  f3.prototype.customBinary = function(t) {
    return this._plugins.reconfigure("binary", t), this;
  };
  f3.prototype.env = function(t, e) {
    return arguments.length === 1 && typeof t == "object" ? this._executor.env = t : (this._executor.env = this._executor.env || {})[t] = e, this;
  };
  f3.prototype.stashList = function(t) {
    return this._runTask(qs(dt(arguments) || {}, Q3(t) && t || []), u4(arguments));
  };
  f3.prototype.mv = function(t, e) {
    return this._runTask(Ds(t, e), u4(arguments));
  };
  f3.prototype.checkoutLatestTag = function(t) {
    var e = this;
    return this.pull(function() {
      e.tags(function(n, r) {
        e.checkout(r.latest, t);
      });
    });
  };
  f3.prototype.pull = function(t, e, n, r) {
    return this._runTask(Ls(w(t, p4), w(e, p4), m4(arguments)), u4(arguments));
  };
  f3.prototype.fetch = function(t, e) {
    return this._runTask(Ns(w(t, p4), w(e, p4), m4(arguments)), u4(arguments));
  };
  f3.prototype.tags = function(t, e) {
    return this._runTask(Js(m4(arguments)), u4(arguments));
  };
  f3.prototype.rebase = function() {
    return this._runTask(g2(["rebase", ...m4(arguments)]), u4(arguments));
  };
  f3.prototype.reset = function(t) {
    return this._runTask(qn(Wn(t), m4(arguments)), u4(arguments));
  };
  f3.prototype.revert = function(t) {
    const e = u4(arguments);
    return typeof t != "string" ? this._runTask(b4("Commit must be a string"), e) : this._runTask(g2([
      "revert",
      ...m4(arguments, 0, true),
      t
    ]), e);
  };
  f3.prototype.addTag = function(t) {
    const e = typeof t == "string" ? Zs(t) : b4("Git.addTag requires a tag name");
    return this._runTask(e, u4(arguments));
  };
  f3.prototype.addAnnotatedTag = function(t, e) {
    return this._runTask(to(t, e), u4(arguments));
  };
  f3.prototype.deleteLocalBranch = function(t, e, n) {
    return this._runTask(Ss(t, typeof e == "boolean" ? e : false), u4(arguments));
  };
  f3.prototype.deleteLocalBranches = function(t, e, n) {
    return this._runTask(Es(t, typeof e == "boolean" ? e : false), u4(arguments));
  };
  f3.prototype.branch = function(t, e) {
    return this._runTask(_s(m4(arguments)), u4(arguments));
  };
  f3.prototype.branchLocal = function(t) {
    return this._runTask(vs(), u4(arguments));
  };
  f3.prototype.raw = function(t) {
    const e = !Array.isArray(t), n = [].slice.call(e ? arguments : t, 0);
    for (let s = 0;s < n.length && e; s++)
      if (!ut(n[s])) {
        n.splice(s, n.length - s);
        break;
      }
    n.push(...m4(arguments, 0, true));
    var r = u4(arguments);
    return n.length ? this._runTask(g2(n, this._trimmed), r) : this._runTask(b4("Raw: must supply one or more command to execute"), r);
  };
  f3.prototype.submoduleAdd = function(t, e, n) {
    return this._runTask(Ws(t, e), u4(arguments));
  };
  f3.prototype.submoduleUpdate = function(t, e) {
    return this._runTask(Hs(m4(arguments, true)), u4(arguments));
  };
  f3.prototype.submoduleInit = function(t, e) {
    return this._runTask(Ks(m4(arguments, true)), u4(arguments));
  };
  f3.prototype.subModule = function(t, e) {
    return this._runTask(J2(m4(arguments)), u4(arguments));
  };
  f3.prototype.listRemote = function() {
    return this._runTask(Fs(m4(arguments)), u4(arguments));
  };
  f3.prototype.addRemote = function(t, e, n) {
    return this._runTask(Is(t, e, m4(arguments)), u4(arguments));
  };
  f3.prototype.removeRemote = function(t, e) {
    return this._runTask(zs(t), u4(arguments));
  };
  f3.prototype.getRemotes = function(t, e) {
    return this._runTask(Us(t === true), u4(arguments));
  };
  f3.prototype.remote = function(t, e) {
    return this._runTask(Gs(m4(arguments)), u4(arguments));
  };
  f3.prototype.tag = function(t, e) {
    const n = m4(arguments);
    return n[0] !== "tag" && n.unshift("tag"), this._runTask(g2(n), u4(arguments));
  };
  f3.prototype.updateServerInfo = function(t) {
    return this._runTask(g2(["update-server-info"]), u4(arguments));
  };
  f3.prototype.pushTags = function(t, e) {
    const n = Qr({ remote: w(t, p4) }, m4(arguments));
    return this._runTask(n, u4(arguments));
  };
  f3.prototype.rm = function(t) {
    return this._runTask(g2([
      "rm",
      "-f",
      ..._2(t)
    ]), u4(arguments));
  };
  f3.prototype.rmKeepLocal = function(t) {
    return this._runTask(g2([
      "rm",
      "--cached",
      ..._2(t)
    ]), u4(arguments));
  };
  f3.prototype.catFile = function(t, e) {
    return this._catFile("utf-8", arguments);
  };
  f3.prototype.binaryCatFile = function() {
    return this._catFile("buffer", arguments);
  };
  f3.prototype._catFile = function(t, e) {
    var n = u4(e), r = ["cat-file"], s = e[0];
    if (typeof s == "string")
      return this._runTask(b4("Git.catFile: options must be supplied as an array of strings"), n);
    Array.isArray(s) && r.push.apply(r, s);
    const o = t === "buffer" ? Ht(r) : g2(r);
    return this._runTask(o, n);
  };
  f3.prototype.diff = function(t, e) {
    const n = p4(t) ? b4("git.diff: supplying options as a single string is no longer supported, switch to an array of strings") : g2(["diff", ...m4(arguments)]);
    return this._runTask(n, u4(arguments));
  };
  f3.prototype.diffSummary = function() {
    return this._runTask(Or(m4(arguments, 1)), u4(arguments));
  };
  f3.prototype.applyPatch = function(t) {
    const e = W3(t) ? hs(_2(t), m4([].slice.call(arguments, 1))) : b4("git.applyPatch requires one or more string patches as the first argument");
    return this._runTask(e, u4(arguments));
  };
  f3.prototype.revparse = function() {
    const t = ["rev-parse", ...m4(arguments, true)];
    return this._runTask(g2(t, true), u4(arguments));
  };
  f3.prototype.clean = function(t, e, n) {
    const r = _n(t), s = r && t.join("") || w(t, p4) || "", o = m4([].slice.call(arguments, r ? 1 : 0));
    return this._runTask(Tn(s, o), u4(arguments));
  };
  f3.prototype.exec = function(t) {
    return this._runTask({
      commands: [],
      format: "utf-8",
      parser() {
        typeof t == "function" && t();
      }
    });
  };
  f3.prototype.checkIgnore = function(t, e) {
    return this._runTask(Rs(_2(w(t, W3, []))), u4(arguments));
  };
  f3.prototype.checkIsRepo = function(t, e) {
    return this._runTask(on(w(t, p4)), u4(arguments));
  };
  no = $2("", "plugin:allowEnvironment");
  so = $2("", "plugin:unsafe");
  Se2 = /* @__PURE__ */ new Set(["git_config_parameters"]);
  Dt = /* @__PURE__ */ new Set;
  jt = (0, import_dist$1.deferred)().promise;
  Re2 = $2("", "plugin:binary");
  ho = /^([a-z]:)?([a-z0-9/.\\_~-]+)$/i;
  mo = /^([a-z]:)?([a-z0-9._~-]+( [a-z0-9._~-]+)*)?([/\\][a-z0-9._~-]+( [a-z0-9._~-]+)*)+$/i;
  Oe = {
    DISALLOWED_ABBREVIATED: {
      text: "disallowed abbreviated or ambiguous option",
      solution: "Unambiguous abbreviated options blocked with unsafe.allowAbbreviatedOptions setting: {message}"
    },
    UNKNOWN: {
      text: "~ unknown ~",
      solution: undefined
    }
  };
  wo = class extends A3 {
    constructor(e = "") {
      const n = yo(e);
      super(undefined, Oe[n].solution?.replace("{message}", e) ?? e), this.reason = n;
    }
  };
  ot = $2("", "plugin:input");
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/git.mjs
import { isAbsolute as isAbsolute2, join as join4, normalize as normalize3, resolve as resolve4, sep as sep2 } from "path";
import { existsSync as existsSync3 } from "fs";
import { mkdir, mkdtemp, rm } from "fs/promises";
import { devNull, tmpdir } from "os";
import { execFile, execFileSync } from "child_process";
import { promisify } from "util";
function getGitHubHost() {
  const configuredHost = process.env.GH_HOST?.trim();
  if (!configuredHost)
    return DEFAULT_GITHUB_HOST;
  try {
    const parsed = new URL(`https://${configuredHost}`);
    if (parsed.username || parsed.password || parsed.port || parsed.pathname !== "/" || parsed.search || parsed.hash)
      return DEFAULT_GITHUB_HOST;
    const hostname = parsed.hostname.replace(/\.$/, "");
    return VALID_HOSTNAME.test(hostname) ? hostname : DEFAULT_GITHUB_HOST;
  } catch {
    return DEFAULT_GITHUB_HOST;
  }
}
function isGitHubHost(host) {
  const normalizedHost = host.toLowerCase().replace(/\.$/, "");
  return normalizedHost === DEFAULT_GITHUB_HOST || normalizedHost === getGitHubHost().toLowerCase();
}
function isCallerPathConfigKey(key) {
  const lower = key.toLowerCase();
  return lower === "init.templatedir" || lower === "include.path" || lower.startsWith("includeif.") && lower.endsWith(".path") && lower.length > 15;
}
function resolveCallerConfigPath(value) {
  if (!value || value.startsWith("~") || isAbsolute2(value))
    return value;
  return resolve4(value);
}
function isGitSpace(ch) {
  return ch === " " || ch === "\t" || ch === `
` || ch === "\r";
}
function readSingleQuotedToken(raw, start, allowTrailingEquals) {
  if (raw[start] !== "'")
    return null;
  let pos = start + 1;
  let value = "";
  while (pos < raw.length) {
    const ch = raw[pos++];
    if (ch !== "'") {
      value += ch;
      continue;
    }
    const after = raw[pos];
    if (after === undefined || isGitSpace(after) || allowTrailingEquals && after === "=")
      return {
        value,
        next: pos
      };
    if (after === "\\" && (raw[pos + 1] === "'" || raw[pos + 1] === "!") && raw[pos + 2] === "'") {
      value += raw[pos + 1];
      pos += 3;
      continue;
    }
    return null;
  }
  return null;
}
function parseGitConfigParameters(raw) {
  const entries = [];
  let pos = 0;
  while (pos < raw.length) {
    const first = readSingleQuotedToken(raw, pos, true);
    if (!first)
      return null;
    pos = first.next;
    if (raw[pos] === "=") {
      if (!first.value)
        return null;
      pos++;
      if (pos === raw.length || isGitSpace(raw[pos]))
        entries.push({ key: first.value });
      else {
        const second = readSingleQuotedToken(raw, pos, false);
        if (!second)
          return null;
        pos = second.next;
        entries.push({
          key: first.value,
          value: second.value
        });
      }
    } else {
      const eq = first.value.indexOf("=");
      if (eq === -1) {
        if (!first.value)
          return null;
        entries.push({ key: first.value });
      } else if (eq === 0)
        return null;
      else
        entries.push({
          key: first.value.slice(0, eq),
          value: first.value.slice(eq + 1)
        });
    }
    while (pos < raw.length && isGitSpace(raw[pos]))
      pos++;
  }
  return entries;
}
function sqQuote(value) {
  return `'${value.replace(/'/g, "'\\''").replace(/!/g, "'\\!'")}'`;
}
function normalizeConfigParameters(raw) {
  const entries = parseGitConfigParameters(raw);
  if (!entries)
    return;
  return entries.map(({ key, value }) => {
    if (value === undefined)
      return `${sqQuote(key)}=`;
    const resolved = isCallerPathConfigKey(key) ? resolveCallerConfigPath(value) : value;
    return `${sqQuote(key)}=${sqQuote(resolved)}`;
  }).join(" ");
}
function getRepoLocalVars() {
  if (repoLocalVars)
    return repoLocalVars;
  try {
    repoLocalVars = new Set(execFileSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8" }).trim().split(/\s+/).filter((name) => name && !CALLER_CONFIG_VARS.includes(name)));
    return repoLocalVars;
  } catch {
    return FALLBACK_REPO_LOCAL_VARS;
  }
}
function gitEnvForOtherRepo() {
  const vars = getRepoLocalVars();
  const env = {};
  const keyToEnvName = /* @__PURE__ */ new Map;
  for (const [name, value] of Object.entries(process.env)) {
    const key = envKey(name);
    if (vars.has(key))
      continue;
    keyToEnvName.set(key, name);
    if (key === "GIT_CONFIG_PARAMETERS" && value) {
      const normalized = normalizeConfigParameters(value);
      if (normalized !== undefined)
        env[name] = normalized;
    } else
      env[name] = value && CALLER_PATH_VARS.has(key) && !isAbsolute2(value) ? resolve4(value) : value;
  }
  const countName = keyToEnvName.get("GIT_CONFIG_COUNT");
  const count = countName ? Number.parseInt(env[countName] ?? "", 10) : NaN;
  if (Number.isFinite(count) && count > 0)
    for (const [key, kName] of keyToEnvName) {
      const match = /^GIT_CONFIG_KEY_(0|[1-9]\d*)$/.exec(key);
      if (!match)
        continue;
      if (Number.parseInt(match[1], 10) >= count)
        continue;
      const vName = keyToEnvName.get(`GIT_CONFIG_VALUE_${match[1]}`);
      if (!vName)
        continue;
      const configKey = env[kName];
      const configValue = env[vName];
      if (configKey && configValue && isCallerPathConfigKey(configKey))
        env[vName] = resolveCallerConfigPath(configValue);
    }
  return env;
}
async function resetTempDir(dir) {
  await removeDirQuietly(dir);
  await mkdir(dir, { recursive: true });
}
function execGitInRepo(repoDir, args, extraEnv) {
  return new Promise((resolve, reject) => {
    execFile("git", [
      "-C",
      repoDir,
      ...args
    ], {
      encoding: "utf8",
      timeout: CLONE_TIMEOUT_MS,
      env: {
        ...gitEnvForOtherRepo(),
        GIT_OPTIONAL_LOCKS: "0",
        ...extraEnv
      }
    }, (error, stdout) => {
      if (error)
        reject(error);
      else
        resolve(stdout);
    });
  });
}
function isCommitSha(ref) {
  return /^[0-9a-f]{40}$/i.test(ref);
}
function isMissingRefError(message) {
  return /Remote branch .* not found in upstream origin|couldn't find remote ref|upload-pack: not our ref/i.test(message);
}
function isGitHubSsoAuthError(message) {
  return /saml sso|enforced sso|enabled or enforced saml|re-authorize the oauth application/i.test(message);
}
function isAuthFailure(message) {
  return /Authentication failed|could not read Username|Permission denied|Repository not found|requested URL returned error: 403/.test(message) || isGitHubSsoAuthError(message);
}
function assertSafeGitArg(value, label, url) {
  if (!value || value.startsWith("-") || /[\u0000-\u001f\u007f]/.test(value))
    throw diagnostics.SKILLS_GIT_CLONE_FAILED({
      url,
      detail: `Refusing unsafe git ${label}`
    });
}
function makeGitHubRepoInfo(host, owner, repo) {
  if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(owner) || !/^(?!\.\.?$)[A-Za-z0-9._-]+$/.test(repo))
    return null;
  return {
    owner,
    repo,
    slug: `${owner}/${repo}`,
    sshUrl: `git@${host}:${owner}/${repo}.git`
  };
}
function parseGitHubRepoUrl(url) {
  const sshMatch = url.match(/^git@([^:]+):([^/]+)\/([^/]+?)(?:\.git)?$/i);
  if (sshMatch && isGitHubHost(sshMatch[1]))
    return makeGitHubRepoInfo(sshMatch[1], sshMatch[2], sshMatch[3]);
  try {
    const parsed = new URL(url);
    if (!isGitHubHost(parsed.host))
      return null;
    const match = parsed.pathname.match(/^\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/);
    return match ? makeGitHubRepoInfo(parsed.host, match[1], match[2]) : null;
  } catch {
    return null;
  }
}
function isGitHubHttpsCloneUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && isGitHubHost(parsed.host);
  } catch {
    return false;
  }
}
function createGitClient(extraEnv) {
  const env = {
    ...gitEnvForOtherRepo(),
    GIT_TERMINAL_PROMPT: "0",
    GIT_ALLOW_PROTOCOL: NETWORK_GIT_PROTOCOLS,
    GIT_LFS_SKIP_SMUDGE: "1",
    LC_ALL: "C",
    ...extraEnv
  };
  const parsedEnv = Ve(env, process.env);
  return Io({
    timeout: { block: CLONE_TIMEOUT_MS },
    config: [...GIT_CONFIG_OVERRIDES],
    allowConfig: [
      "filter.lfs.required",
      "submodule.recurse",
      ...parsedEnv.config.write.map(({ key }) => key).filter((key) => !key.includes("*"))
    ],
    allowEnvironment: Object.keys(env),
    unsafe: {
      allowUnsafeAskPass: true,
      allowUnsafeConfigEnvCount: true,
      allowUnsafeConfigPaths: true,
      allowUnsafeCredentialHelper: true,
      allowUnsafeEditor: true,
      allowUnsafeFilter: true,
      allowUnsafeGitProxy: true,
      allowUnsafePager: true,
      allowUnsafeSshCommand: true,
      allowUnsafeProtocolOverride: true,
      allowUnsafeUrlRewrite: true,
      allowUnsafeHooksPath: true,
      allowUnsafeFsMonitor: true,
      ...Object.fromEntries(parsedEnv.vulnerabilities.map(({ category }) => [category, true]))
    }
  }).env(env);
}
async function cloneAtSha(url, sha, tempDir, extraEnv) {
  assertSafeGitArg(url, "URL", url);
  if (!isCommitSha(sha))
    throw diagnostics.SKILLS_GIT_CLONE_FAILED({
      url,
      detail: "Refusing unsafe git ref"
    });
  const git = createGitClient({
    ...extraEnv,
    GIT_ALLOW_PROTOCOL: TOP_LEVEL_GIT_PROTOCOLS
  });
  await git.cwd(tempDir);
  await git.init();
  await git.raw([
    "remote",
    "add",
    "--",
    "origin",
    url
  ]);
  await git.fetch([
    "--depth",
    "1",
    "origin",
    sha
  ]);
  await git.checkout("FETCH_HEAD");
}
function hasExplicitFileProtocolOptIn(env) {
  const count = Number.parseInt(env.GIT_CONFIG_COUNT ?? "", 10);
  if (Number.isFinite(count)) {
    for (let i = 0;i < Math.min(count, 1000); i++)
      if (env[`GIT_CONFIG_KEY_${i}`]?.toLowerCase() === "protocol.file.allow" && env[`GIT_CONFIG_VALUE_${i}`]?.toLowerCase() === "always")
        return true;
  }
  const params = env.GIT_CONFIG_PARAMETERS;
  if (!params)
    return false;
  return parseGitConfigParameters(params)?.some(({ key, value }) => key.toLowerCase() === "protocol.file.allow" && value?.toLowerCase() === "always") ?? false;
}
function isRemoteHelperName(url, start, end) {
  for (let i = start;i < end; i++) {
    const code = url.charCodeAt(i);
    if (!(code >= 97 && code <= 122 || code >= 65 && code <= 90 || code >= 48 && code <= 57 || code === 46 || code === 95 || code === 43 || code === 45))
      return false;
  }
  return end > start;
}
function isValidSchemePrefix(url, start, end) {
  for (let i = start;i < end; i++) {
    const code = url.charCodeAt(i);
    if (code === 47 || code === 63 || code === 35 || code === 58 || code === 64)
      return false;
  }
  return end > start;
}
function isLocalPath(url, start) {
  const len = url.length - start;
  if (len <= 0)
    return false;
  const c0 = url.charCodeAt(start);
  if (c0 === 47)
    return true;
  if (c0 === 46) {
    if (len === 1)
      return true;
    const c1 = url.charCodeAt(start + 1);
    if (c1 === 47 || c1 === 92)
      return true;
    if (c1 === 46) {
      if (len === 2)
        return true;
      const c2 = url.charCodeAt(start + 2);
      if (c2 === 47 || c2 === 92)
        return true;
    }
  }
  if (len >= 3 && (c0 >= 65 && c0 <= 90 || c0 >= 97 && c0 <= 122) && url.charCodeAt(start + 1) === 58 && (url.charCodeAt(start + 2) === 47 || url.charCodeAt(start + 2) === 92))
    return true;
  return false;
}
function redactUrlUserinfo(url) {
  let start = 0;
  while (start < url.length) {
    const helperSep = url.indexOf("::", start);
    if (helperSep <= start || !isRemoteHelperName(url, start, helperSep))
      break;
    start = helperSep + 2;
  }
  const schemeSep = url.indexOf("://", start);
  if (schemeSep > start && isValidSchemePrefix(url, start, schemeSep)) {
    const authorityStart = schemeSep + 3;
    let authorityEnd = url.length;
    for (let i = authorityStart;i < url.length; i++) {
      const code = url.charCodeAt(i);
      if (code === 47 || code === 63 || code === 35) {
        authorityEnd = i;
        break;
      }
    }
    if (authorityEnd > authorityStart) {
      const atIndex = url.lastIndexOf("@", authorityEnd - 1);
      if (atIndex >= authorityStart)
        return url.slice(0, authorityStart) + url.slice(atIndex + 1);
    }
    return url;
  }
  if (isLocalPath(url, start))
    return url;
  const firstSlash = url.indexOf("/", start);
  const headEnd = firstSlash === -1 ? url.length : firstSlash;
  if (headEnd > start) {
    const lastColon = url.lastIndexOf(":", headEnd - 1);
    if (lastColon > start) {
      const atIndex = url.lastIndexOf("@", lastColon - 1);
      if (atIndex >= start)
        return url.slice(0, start) + url.slice(atIndex + 1);
    }
  }
  return url;
}
function formatSubmoduleWarningUrl(url) {
  const redacted = redactUrlUserinfo(url);
  if (redacted.length <= MAX_SUBMODULE_WARNING_URL_LENGTH)
    return redactUrlUserinfo(sanitizeMetadata(redacted));
  const lastCode = redacted.charCodeAt(511);
  const end = lastCode >= 55296 && lastCode <= 56319 ? 511 : MAX_SUBMODULE_WARNING_URL_LENGTH;
  return `${redactUrlUserinfo(sanitizeMetadata(redacted.slice(0, end)))}...`;
}
function gitRemoteHost(url) {
  if (!url.trim())
    return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
    if (AMBIGUOUS_URL_CHARS.test(url))
      return null;
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "file:")
        return parsed.hostname === "" ? "" : null;
      return parsed.hostname.toLowerCase().replace(/\.$/, "") || null;
    } catch {
      return null;
    }
  }
  if (/^(?:\/|\.{1,2}(?:[\\/]|$)|[a-z]:[\\/])/i.test(url))
    return "";
  if (/^[a-z0-9._+-]+::/i.test(url))
    return null;
  const scp = url.match(/^(?:[^@/]+@)?(\[[^\]/]+\]|[^:/]+):/);
  if (scp) {
    const rawHost = scp[1];
    if (url.startsWith("-") || AMBIGUOUS_URL_CHARS.test(scp[0]) || rawHost.includes("@") || /[\u0000-\u001f\u007f]/.test(url))
      return null;
    if (rawHost.startsWith("["))
      try {
        return new URL(`http://${rawHost}`).hostname;
      } catch {
        return null;
      }
    return rawHost.toLowerCase().replace(/\.$/, "");
  }
  return "";
}
function isSameHostSubmoduleUrl(submoduleUrl, repoHost) {
  return repoHost !== null && gitRemoteHost(submoduleUrl) === repoHost;
}
async function readSubmoduleConfig(git, sourceArgs, field) {
  let output;
  try {
    output = await git.raw([
      "config",
      ...sourceArgs,
      "-z",
      "--get-regexp",
      `^submodule\\..*\\.${field}$`
    ]);
  } catch {
    return /* @__PURE__ */ new Map;
  }
  const suffix = `.${field}`;
  const values = /* @__PURE__ */ new Map;
  for (const entry of output.split("\x00")) {
    const newline = entry.indexOf(`
`);
    if (newline < 0)
      continue;
    const key = entry.slice(0, newline);
    if (!key.startsWith("submodule.") || !key.endsWith(suffix))
      continue;
    values.set(key.slice(10, -suffix.length), entry.slice(newline + 1));
  }
  return values;
}
async function updateSameHostSubmodules(git, repoDir, repoHost, depth) {
  if (depth > MAX_SUBMODULE_DEPTH || !existsSync3(join4(repoDir, ".gitmodules")))
    return;
  await git.cwd(repoDir);
  await git.raw(["submodule", "init"]);
  const urls = await readSubmoduleConfig(git, ["--local"], "url");
  if (urls.size === 0)
    return;
  const paths = await readSubmoduleConfig(git, ["-f", ".gitmodules"], "path");
  let declaredUrls;
  const allowedPaths = [];
  for (const [name, url] of urls) {
    const path = paths.get(name);
    if (path && isSameHostSubmoduleUrl(url, repoHost)) {
      allowedPaths.push(path);
      continue;
    }
    await git.raw([
      "config",
      "--local",
      "--remove-section",
      `submodule.${name}`
    ]);
    await git.raw([
      "config",
      "--local",
      `submodule.${name}.active`,
      "false"
    ]);
    if (path) {
      declaredUrls ??= await readSubmoduleConfig(git, ["-f", ".gitmodules"], "url");
      warn(diagnostics.SKILLS_SUBMODULE_OTHER_HOST({ url: formatSubmoduleWarningUrl(declaredUrls.get(name) ?? url) }));
    }
  }
  if (allowedPaths.length === 0)
    return;
  await git.submoduleUpdate([
    "--depth",
    "1",
    "--",
    ...allowedPaths
  ]);
  const repoPrefix = resolve4(repoDir) + sep2;
  for (const path of allowedPaths) {
    const submoduleDir = resolve4(repoDir, path);
    if (!submoduleDir.startsWith(repoPrefix))
      continue;
    await updateSameHostSubmodules(git, submoduleDir, repoHost, depth + 1);
  }
}
async function initializeSubmodules(repoDir, repoUrl, submodules, extraEnv) {
  if (existsSync3(join4(repoDir, ".git")) && !existsSync3(join4(repoDir, ".gitmodules")))
    return;
  try {
    const allowFile = hasExplicitFileProtocolOptIn({
      ...process.env,
      ...extraEnv
    });
    const git = createGitClient({
      ...extraEnv,
      GIT_ALLOW_PROTOCOL: allowFile ? TOP_LEVEL_GIT_PROTOCOLS : NETWORK_GIT_PROTOCOLS,
      GIT_LITERAL_PATHSPECS: "1"
    });
    await git.cwd(repoDir);
    if ((submodules ?? defaultSubmodulesPolicy) === "all") {
      await git.submoduleUpdate([
        "--init",
        "--recursive",
        "--depth",
        "1"
      ]);
      return;
    }
    await updateSameHostSubmodules(git, repoDir, gitRemoteHost(repoUrl), 0);
  } catch {
    console.warn("Warning: failed to initialize Git submodules; installed skills may be incomplete.");
  }
}
async function tryGhClone(repo, tempDir, ref) {
  let cloneTarget = repo.slug;
  const host = repo.sshUrl.match(/^git@([^:]+):/)?.[1] || "github.com";
  const callerEnv = gitEnvForOtherRepo();
  const baseEnv = {
    ...callerEnv,
    GIT_TERMINAL_PROMPT: "0"
  };
  try {
    const { stdout, stderr } = await execFileAsync("gh", [
      "auth",
      "status",
      "-h",
      host
    ], {
      timeout: 5000,
      env: baseEnv
    });
    if (/Git operations protocol:\s+ssh/i.test(`${stdout}${stderr}`))
      cloneTarget = repo.sshUrl;
  } catch {
    return false;
  }
  await execFileAsync("gh", [
    "repo",
    "clone",
    cloneTarget,
    tempDir,
    "--",
    ...ref ? [
      "--depth=1",
      "--branch",
      ref
    ] : ["--depth=1"]
  ], {
    timeout: CLONE_TIMEOUT_MS,
    env: {
      ...baseEnv,
      GIT_ALLOW_PROTOCOL: NETWORK_GIT_PROTOCOLS,
      GIT_CONFIG_PARAMETERS: [callerEnv.GIT_CONFIG_PARAMETERS, ...NO_REPO_EXECUTABLES.map((entry) => `'${entry}'`)].filter(Boolean).join(" ")
    }
  });
  return true;
}
function authError(url, repo, message, cause) {
  const host = repo?.sshUrl.match(/^git@([^:]+):/)?.[1] || "github.com";
  if (repo && isGitHubSsoAuthError(message))
    return diagnostics.SKILLS_GIT_SAML_SSO_BLOCKED({
      url,
      sshUrl: repo.sshUrl,
      host,
      cause
    });
  return diagnostics.SKILLS_GIT_AUTH_FAILED({
    url,
    sshUrl: repo?.sshUrl,
    host,
    cause
  });
}
function normalizeSparseSubpath(subpath) {
  if (!subpath || subpath.length > MAX_SPARSE_SUBPATH_LENGTH)
    return null;
  let start = 0;
  let end = subpath.length;
  while (start < end && subpath.charCodeAt(start) === 47)
    start++;
  while (end > start && subpath.charCodeAt(end - 1) === 47)
    end--;
  if (start === end)
    return null;
  const trimmed = subpath.slice(start, end);
  if (trimmed.includes("\\") || trimmed.startsWith("-") || trimmed.includes("//") || /[\u0000-\u001f\u007f]/.test(trimmed) || trimmed.split("/").some((segment) => segment === "" || segment === "." || segment === ".."))
    return null;
  return trimmed;
}
async function trySparseClone(url, tempDir, subpath, ref, extraEnv) {
  if (!REMOTE_GIT_URL_RE.test(url))
    return false;
  const env = {
    ...gitEnvForOtherRepo(),
    GIT_TERMINAL_PROMPT: "0",
    GIT_ALLOW_PROTOCOL: TOP_LEVEL_GIT_PROTOCOLS,
    GIT_LFS_SKIP_SMUDGE: "1",
    LC_ALL: "C",
    ...extraEnv
  };
  const gitOpts = {
    encoding: "utf8",
    timeout: CLONE_TIMEOUT_MS,
    env
  };
  const cloneArgs = [
    ...SAFE_GIT_CONFIG_ARGS,
    "clone",
    "--depth",
    "1",
    "--filter=blob:none",
    "--sparse",
    "--no-checkout",
    ...ref ? ["--branch", ref] : [],
    "--",
    url,
    tempDir
  ];
  try {
    await execFileAsync("git", cloneArgs, gitOpts);
    const segments = subpath.split("/");
    const pathSpecs = segments.map((_, index) => segments.slice(0, index + 1).join("/"));
    const { stdout: treeOut } = await execFileAsync("git", [
      "-C",
      tempDir,
      "--literal-pathspecs",
      "ls-tree",
      "-r",
      "-z",
      "HEAD",
      "--",
      ...pathSpecs
    ], {
      ...gitOpts,
      env: {
        ...env,
        GIT_OPTIONAL_LOCKS: "0"
      }
    });
    if (treeOut.split("\x00").some((entry) => entry.startsWith("120000 ")))
      await execFileAsync("git", [
        ...SAFE_GIT_CONFIG_ARGS,
        "-C",
        tempDir,
        "sparse-checkout",
        "disable"
      ], gitOpts);
    else {
      await execFileAsync("git", [
        ...SAFE_GIT_CONFIG_ARGS,
        "-C",
        tempDir,
        "sparse-checkout",
        "set",
        "--cone",
        "--",
        subpath
      ], gitOpts);
      await execFileAsync("git", [
        ...SAFE_GIT_CONFIG_ARGS,
        "-C",
        tempDir,
        "checkout"
      ], gitOpts);
    }
    return true;
  } catch {
    await resetTempDir(tempDir);
    return false;
  }
}
async function cloneRepo(url, ref, options) {
  const tempDir = await cloneIntoTempDir(url, ref, options);
  await markClone(tempDir);
  return tempDir;
}
async function cloneIntoTempDir(url, ref, options) {
  if (/^ext::/i.test(url))
    throw diagnostics.SKILLS_UNSUPPORTED_GIT_TRANSPORT({ transport: "ext" });
  assertSafeGitArg(url, "URL", url);
  if (ref !== undefined)
    assertSafeGitArg(ref, "ref", url);
  const tempDir = await mkdtemp(join4(tmpdir(), "skills-"));
  const sparseSubpath = normalizeSparseSubpath(options?.subpath);
  if (sparseSubpath && await trySparseClone(url, tempDir, sparseSubpath, ref)) {
    await initializeSubmodules(tempDir, url, options?.submodules);
    return tempDir;
  }
  const cloneOptions = ref ? [
    "--depth",
    "1",
    "--branch",
    ref,
    "--"
  ] : [
    "--depth",
    "1",
    "--"
  ];
  const refCanBeSha = !!ref && isCommitSha(ref);
  const repo = parseGitHubRepoUrl(url);
  try {
    await createGitClient({ GIT_ALLOW_PROTOCOL: TOP_LEVEL_GIT_PROTOCOLS }).clone(url, tempDir, cloneOptions);
    await initializeSubmodules(tempDir, url, options?.submodules);
    return tempDir;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    if (refCanBeSha && isMissingRefError(errorMessage))
      try {
        await resetTempDir(tempDir);
        await cloneAtSha(url, ref, tempDir);
        await initializeSubmodules(tempDir, url, options?.submodules);
        return tempDir;
      } catch {}
    if (errorMessage.includes("block timeout") || errorMessage.includes("timed out")) {
      await removeDirQuietly(tempDir);
      throw diagnostics.SKILLS_GIT_CLONE_TIMEOUT({
        seconds: Math.round(CLONE_TIMEOUT_MS / 1000),
        cause: error
      });
    }
    const isAuthError = isAuthFailure(errorMessage);
    if (isAuthError && repo && isGitHubHttpsCloneUrl(url)) {
      try {
        await resetTempDir(tempDir);
        if (await tryGhClone(repo, tempDir, ref)) {
          await initializeSubmodules(tempDir, url, options?.submodules);
          return tempDir;
        }
      } catch {}
      try {
        await resetTempDir(tempDir);
        const sshEnv = { GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND ?? "ssh -o BatchMode=yes" };
        try {
          await createGitClient(sshEnv).clone(repo.sshUrl, tempDir, cloneOptions);
        } catch (sshError) {
          const sshMessage = sshError instanceof Error ? sshError.message : String(sshError);
          if (!refCanBeSha || !isMissingRefError(sshMessage))
            throw sshError;
          await resetTempDir(tempDir);
          await cloneAtSha(repo.sshUrl, ref, tempDir, sshEnv);
        }
        await initializeSubmodules(tempDir, repo.sshUrl, options?.submodules, sshEnv);
        return tempDir;
      } catch {}
    }
    await removeDirQuietly(tempDir);
    if (isAuthError)
      throw authError(url, repo, errorMessage, error);
    throw diagnostics.SKILLS_GIT_CLONE_FAILED({
      url,
      detail: errorMessage,
      cause: error
    });
  }
}
function getHeadCommit(repoDir) {
  return revParse(repoDir, "HEAD^{commit}");
}
async function revParse(repoDir, revision) {
  try {
    const hash = (await execGitInRepo(repoDir, [
      "rev-parse",
      "--verify",
      "--end-of-options",
      revision
    ], { GIT_TERMINAL_PROMPT: "0" })).trim();
    return /^[0-9a-f]{40}$/i.test(hash) ? hash.toLowerCase() : null;
  } catch {
    return null;
  }
}
async function cleanupTempDir(dir) {
  const normalizedDir = normalize3(resolve4(dir));
  const normalizedTmpDir = normalize3(resolve4(tmpdir()));
  if (!normalizedDir.startsWith(normalizedTmpDir + sep2) && normalizedDir !== normalizedTmpDir)
    throw diagnostics.SKILLS_CLEANUP_OUTSIDE_TEMP_DIR();
  await unmarkClone(dir);
  await rm(dir, {
    recursive: true,
    force: true
  });
}
var DEFAULT_GITHUB_HOST = "github.com", VALID_HOSTNAME, CALLER_CONFIG_VARS, CALLER_PATH_VARS, FALLBACK_REPO_LOCAL_VARS, repoLocalVars, envKey = (name) => process.platform === "win32" ? name.toUpperCase() : name, NO_REPO_EXECUTABLES, DEFAULT_CLONE_TIMEOUT_MS = 300000, NETWORK_GIT_PROTOCOLS = "https:http:ssh:git", TOP_LEVEL_GIT_PROTOCOLS, CLONE_TIMEOUT_MS, execFileAsync, GIT_CONFIG_OVERRIDES, SAFE_GIT_CONFIG_ARGS, REMOTE_GIT_URL_RE, removeDirQuietly = (dir) => rm(dir, {
  recursive: true,
  force: true
}).catch(() => {}), MAX_SUBMODULE_DEPTH = 8, MAX_SUBMODULE_WARNING_URL_LENGTH = 512, AMBIGUOUS_URL_CHARS, defaultSubmodulesPolicy = "same-host", MAX_SPARSE_SUBPATH_LENGTH = 4096;
var init_git = __esm(() => {
  init_simple_git();
  init_argv_parser();
  init_diagnostics();
  init_clone_marker();
  VALID_HOSTNAME = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;
  CALLER_CONFIG_VARS = ["GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT"];
  CALLER_PATH_VARS = /* @__PURE__ */ new Set([
    "GIT_EXEC_PATH",
    "GIT_TEMPLATE_DIR",
    "GIT_CONFIG_GLOBAL",
    "GIT_CONFIG_SYSTEM"
  ]);
  FALLBACK_REPO_LOCAL_VARS = /* @__PURE__ */ new Set([
    "GIT_ALTERNATE_OBJECT_DIRECTORIES",
    "GIT_COMMON_DIR",
    "GIT_CONFIG",
    "GIT_DIR",
    "GIT_GRAFT_FILE",
    "GIT_IMPLICIT_WORK_TREE",
    "GIT_INDEX_FILE",
    "GIT_NO_REPLACE_OBJECTS",
    "GIT_OBJECT_DIRECTORY",
    "GIT_PREFIX",
    "GIT_REPLACE_REF_BASE",
    "GIT_SHALLOW_FILE",
    "GIT_WORK_TREE"
  ]);
  NO_REPO_EXECUTABLES = [`core.hooksPath=${devNull}`, "core.fsmonitor=false"];
  TOP_LEVEL_GIT_PROTOCOLS = `${NETWORK_GIT_PROTOCOLS}:file`;
  CLONE_TIMEOUT_MS = (() => {
    const parsed = Number.parseInt(process.env.SKILLS_CLONE_TIMEOUT_MS ?? "", 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_CLONE_TIMEOUT_MS;
  })();
  execFileAsync = promisify(execFile);
  GIT_CONFIG_OVERRIDES = [
    "filter.lfs.required=false",
    "filter.lfs.smudge=",
    "filter.lfs.clean=",
    "filter.lfs.process=",
    "core.longpaths=true",
    "submodule.recurse=false",
    ...NO_REPO_EXECUTABLES
  ];
  SAFE_GIT_CONFIG_ARGS = GIT_CONFIG_OVERRIDES.flatMap((entry) => ["-c", entry]);
  REMOTE_GIT_URL_RE = /^(?:https?:\/\/|ssh:\/\/|git@)/i;
  AMBIGUOUS_URL_CHARS = /[\\\s\u0000-\u001f\u007f]/;
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/frontmatter.mjs
function parseFrontmatter(raw) {
  const matched = matchFrontmatter(raw);
  if (!matched)
    return {
      data: {},
      content: raw
    };
  const fast = tryFastParseSimpleYaml(matched.yamlBody);
  if (fast !== null)
    return {
      data: fast,
      content: matched.content
    };
  return {
    data: import_yaml.parse(matched.yamlBody) ?? {},
    content: matched.content
  };
}
function setFrontmatterName(raw, name) {
  const offset = frontmatterOffset(raw);
  const tail = raw.slice(offset);
  const match = tail.match(/^(---(\r?\n))([\s\S]*?)(\r?\n---(?:\r?\n|$))/);
  if (!match)
    return raw;
  const [fullMatch, openDelimiter, eol, yamlBody, closeDelimiter] = match;
  const nameLine = import_yaml.stringify({ name }).trimEnd();
  const lines = yamlBody.split(/\r?\n/);
  const nameIndex = lines.findIndex((line) => /^name\s*:/.test(line));
  if (nameIndex === -1)
    lines.unshift(nameLine);
  else {
    let endIndex = nameIndex + 1;
    while (endIndex < lines.length && /^[ \t]/.test(lines[endIndex]))
      endIndex++;
    lines.splice(nameIndex, endIndex - nameIndex, nameLine);
  }
  return raw.slice(0, offset) + openDelimiter + lines.join(eol) + closeDelimiter + tail.slice(fullMatch.length);
}
var import_yaml, frontmatter_exports;
var init_frontmatter = __esm(() => {
  init_rolldown_runtime();
  import_yaml = __toESM(require_dist(), 1);
  init_discovery();
  frontmatter_exports = /* @__PURE__ */ __exportAll({
    parseFrontmatter: () => parseFrontmatter,
    setFrontmatterName: () => setFrontmatterName
  });
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/blob.mjs
import { createHash as createHash2 } from "crypto";
import { execFile as execFile2 } from "child_process";
function toSkillSlug(name) {
  return name.toLowerCase().replace(/[\s_]+/g, "-").replace(/[^a-z0-9-]/g, "").replace(/-+/g, "-").replace(/^-|-$/g, "");
}
function resetRepoTreeAuthState() {
  _rateLimitedThisSession = false;
  _ghCliUnavailable = false;
}
async function fetchWithTimeout(url, headers) {
  try {
    return await fetch(url, {
      headers,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    }) ?? null;
  } catch {
    return null;
  }
}
async function fetchGitHubApi(endpoint, token, parse, githubHost) {
  const response = await fetchWithTimeout(`${githubHost === "github.com" ? "https://api.github.com" : `https://${githubHost}/api/v3`}/${endpoint}`, {
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "skills-cli",
    ...token ? { Authorization: `Bearer ${token}` } : {}
  });
  if (!response)
    return API_FETCH_FAILED;
  if (response.ok)
    try {
      return {
        value: parse(await response.json()),
        rateLimited: false,
        authRetryable: false
      };
    } catch {
      return API_FETCH_FAILED;
    }
  return {
    value: null,
    rateLimited: response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0",
    authRetryable: response.status === 401 || response.status === 404
  };
}
async function fetchGitHubApiWithAvailableAuth(targets, host, getToken) {
  const token = getToken?.();
  if (token)
    for (const [endpoint, parse] of targets) {
      const result = await fetchGitHubApi(endpoint, token, parse, host);
      if (result.value)
        return result.value;
    }
  if (_ghCliUnavailable)
    return null;
  const execOptions = {
    encoding: "utf8",
    timeout: FETCH_TIMEOUT_MS,
    maxBuffer: GH_API_MAX_BUFFER,
    windowsHide: true,
    env: {
      ...process.env,
      GH_PROMPT_DISABLED: "1"
    }
  };
  for (const [endpoint, parse] of targets)
    try {
      const stdout = await new Promise((resolve, reject) => {
        execFile2("gh", [
          "api",
          endpoint,
          "--method",
          "GET",
          "--hostname",
          host
        ], execOptions, (error, output) => {
          if (error)
            reject(error);
          else
            resolve(output);
        });
      });
      const value = parse(JSON.parse(stdout));
      if (value)
        return value;
    } catch (error) {
      if (error?.code === "ENOENT") {
        _ghCliUnavailable = true;
        return null;
      }
    }
  return null;
}
async function fetchFirstGitHubApi(ownerRepo, targets, host, getToken, unanswered = null) {
  if (!GITHUB_FULL_NAME.test(ownerRepo))
    return null;
  if (_rateLimitedThisSession)
    return await fetchGitHubApiWithAvailableAuth(targets, host, getToken) ?? unanswered;
  for (const [endpoint, parse] of targets) {
    const result = await fetchGitHubApi(endpoint, null, parse, host);
    if (result.value)
      return result.value;
    if (result.rateLimited) {
      _rateLimitedThisSession = true;
      return await fetchGitHubApiWithAvailableAuth(targets, host, getToken) ?? unanswered;
    }
    if (result.authRetryable)
      return fetchGitHubApiWithAvailableAuth(targets, host, getToken);
  }
  return unanswered;
}
function fetchRepoInfo(ownerRepo, getToken) {
  const parseRepoInfo = (data) => {
    if (!data || typeof data !== "object")
      return null;
    const { private: isPrivate, full_name: fullName } = data;
    return {
      private: isPrivate === true,
      fullName: typeof fullName === "string" && GITHUB_FULL_NAME.test(fullName) ? fullName : null
    };
  };
  return fetchFirstGitHubApi(ownerRepo, [[`repos/${ownerRepo}`, parseRepoInfo]], "github.com", getToken, {
    private: null,
    fullName: null
  });
}
function fetchRepoTree(ownerRepo, ref, getToken, host = getGitHubHost()) {
  return fetchFirstGitHubApi(ownerRepo, (ref ? [ref] : [
    "HEAD",
    "main",
    "master"
  ]).map((branch) => [`repos/${ownerRepo}/git/trees/${encodeURIComponent(branch)}?recursive=1`, (data) => {
    const { sha, tree } = data ?? {};
    return typeof sha === "string" && Array.isArray(tree) ? {
      sha,
      branch,
      tree
    } : null;
  }]), host, getToken);
}
function fetchTreeCommit(ownerRepo, tree, getToken, host = getGitHubHost()) {
  const branchQuery = tree.branch === "HEAD" ? "" : `&sha=${encodeURIComponent(tree.branch)}`;
  const parseCommit = (data) => {
    const latest = Array.isArray(data) ? data[0] : null;
    const sha = latest?.sha;
    if (typeof sha !== "string" || !/^[0-9a-f]{40}$/i.test(sha))
      return null;
    return sha === tree.sha || latest?.commit?.tree?.sha === tree.sha ? sha.toLowerCase() : null;
  };
  return fetchFirstGitHubApi(ownerRepo, [[`repos/${ownerRepo}/commits?per_page=1${branchQuery}`, parseCommit]], host, getToken);
}
function getSkillFolderHashFromTree(tree, skillPath) {
  const folderPath = skillPath.replace(/\\/g, "/").replace(/\/?skill\.md$/i, "").replace(/\/$/, "");
  if (!folderPath)
    return tree.sha;
  const exact = tree.tree.find((entry) => entry.type === "tree" && entry.path === folderPath);
  if (exact)
    return exact.sha;
  const lowerFolderPath = folderPath.toLowerCase();
  const matches = tree.tree.filter((entry) => entry.type === "tree" && entry.path.toLowerCase() === lowerFolderPath);
  return matches.length === 1 ? matches[0].sha : null;
}
function findSkillMdPaths(tree, subpath, extraContainers = []) {
  const subpathPrefix = subpath ? subpath.endsWith("/") ? subpath : `${subpath}/` : "";
  const filteredPaths = tree.tree.filter((entry) => entry.type === "blob" && entry.path.split("/").at(-1).toLowerCase() === "skill.md").map((entry) => entry.path).filter((path) => !subpathPrefix || path.startsWith(subpathPrefix) || path === `${subpathPrefix}SKILL.md`);
  if (filteredPaths.length === 0)
    return [];
  const found = /* @__PURE__ */ new Set;
  const lowerSkillMdSet = new Set(filteredPaths.map((path) => path.toLowerCase()));
  const extraPrefixes = new Set(extraContainers.map((dir) => `${dir}/`).filter((prefix) => !PRIORITY_PREFIXES.includes(prefix)));
  const subpathIsContainer = (subpathPrefix === "skills/" || subpathPrefix.endsWith("/skills/")) && !tree.tree.some((entry) => entry.path.startsWith(`${subpathPrefix}skills/`));
  for (const priorityPrefix of [...PRIORITY_PREFIXES, ...extraPrefixes]) {
    const fullPrefix = subpathPrefix + priorityPrefix;
    const isContainer = priorityPrefix !== "" || subpathIsContainer;
    const isExtraContainer = extraPrefixes.has(priorityPrefix);
    for (const skillMdPath of filteredPaths) {
      if (!skillMdPath.startsWith(fullPrefix))
        continue;
      const parts = skillMdPath.slice(fullPrefix.length).split("/");
      if (parts.length === 1) {
        if (!isExtraContainer)
          found.add(skillMdPath);
      } else if (parts.length === 2)
        found.add(skillMdPath);
      else if (isContainer && parts.length >= 3 && parts.length <= 4) {
        const skillDirs = parts.slice(0, -1);
        const hasAncestorSkill = skillDirs.slice(0, -1).some((_, index) => {
          const ancestorPath = skillDirs.slice(0, index + 1).join("/");
          return lowerSkillMdSet.has(`${fullPrefix}${ancestorPath}/skill.md`.toLowerCase());
        });
        if (skillDirs.every((dir) => !CONTAINER_SKIP_DIRS.has(dir)) && !hasAncestorSkill)
          found.add(skillMdPath);
      }
    }
  }
  if (found.size > 0)
    return [...found];
  return filteredPaths.filter((path) => path.split("/").length <= 6);
}
async function fetchRawContent(ownerRepo, branch, filePath) {
  const response = await fetchWithTimeout(`https://raw.githubusercontent.com/${ownerRepo}/${branch}/${filePath}`);
  return response?.ok ? response.text().catch(() => null) : null;
}
async function fetchSkillDownload(source, slug) {
  const [owner, repo] = source.split("/");
  const response = await fetchWithTimeout(BLOB_ALLOWED_REPOS[source.toLowerCase()]?.downloadUrl(slug) ?? `${DOWNLOAD_BASE_URL}/api/download/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(slug)}`);
  return response?.ok ? await response.json().catch(() => null) : null;
}
function getSkillFolderPath(skillMdPath) {
  return skillMdPath.toLowerCase() === "skill.md" ? "" : skillMdPath.slice(0, -9);
}
function gitBlobSha(contents) {
  return createHash2("sha1").update(`blob ${Buffer.byteLength(contents, "utf8")}\x00`).update(contents, "utf8").digest("hex");
}
function hasCurrentSnapshot(tree, skillMdPath, files) {
  const folderPath = getSkillFolderPath(skillMdPath);
  const folderPrefix = folderPath ? `${folderPath}/` : "";
  const treeBlobs = new Map(tree.tree.filter((entry) => entry.type === "blob" && entry.path.startsWith(folderPrefix)).map((entry) => [entry.path.slice(folderPrefix.length), entry.sha]));
  const requiredPaths = folderPath ? [...treeBlobs.keys()].filter((path) => !isExcludedPath(path)) : [skillMdPath];
  const snapshotPaths = new Set(files.map((file) => file.path));
  if (!requiredPaths.every((path) => snapshotPaths.has(path)))
    return false;
  return files.every((file) => treeBlobs.get(file.path) === gitBlobSha(file.contents));
}
async function tryBlobInstall(ownerRepo, options = {}) {
  if (options.ref !== undefined || !GITHUB_FULL_NAME.test(ownerRepo))
    return null;
  const tree = await fetchRepoTree(ownerRepo, options.ref, options.getToken, "github.com");
  if (!tree) {
    options.onFallback?.({ reason: _rateLimitedThisSession ? "rate-limited" : "tree-unavailable" });
    return null;
  }
  let trimmedSubpath = "";
  if (options.subpath) {
    let end = options.subpath.length;
    while (end > 0 && options.subpath.charCodeAt(end - 1) === 47)
      end--;
    trimmedSubpath = options.subpath.slice(0, end);
  }
  const configPath = `${trimmedSubpath ? `${trimmedSubpath}/` : ""}${SKILLS_SH_CONFIG_FILE}`;
  const configContent = tree.tree.some((entry) => entry.type === "blob" && entry.path === configPath) ? await fetchRawContent(ownerRepo, tree.branch, configPath) : null;
  const extraContainers = configContent ? parseSkillsShPaths(configContent) : [];
  let skillMdPaths = findSkillMdPaths(tree, options.subpath, extraContainers);
  if (skillMdPaths.length === 0)
    return null;
  const filterSlug = options.skillFilter ? toSkillSlug(options.skillFilter) : null;
  if (filterSlug) {
    const matchedByFolder = skillMdPaths.filter((path) => {
      const segments = path.split("/");
      return segments.length >= 2 && toSkillSlug(segments[segments.length - 2]) === filterSlug;
    });
    if (matchedByFolder.length > 0)
      skillMdPaths = matchedByFolder;
  }
  const rawFetches = await Promise.all(skillMdPaths.map(async (mdPath) => ({
    mdPath,
    content: await fetchRawContent(ownerRepo, tree.branch, mdPath)
  })));
  if (options.selectSkills) {
    const hashes = new Map(tree.tree.map((entry) => [entry.path, entry.sha]));
    if (rawFetches.some(({ mdPath, content }) => content === null || gitBlobSha(content) !== hashes.get(mdPath)))
      return null;
  }
  const parsedSkills = [];
  for (const { mdPath, content } of rawFetches) {
    if (!content)
      continue;
    const { data } = parseFrontmatter(content);
    if (typeof data.name !== "string" || !data.name || typeof data.description !== "string" || !data.description)
      continue;
    if (isInternalSkill(data.metadata) && !options.includeInternal)
      continue;
    const name = sanitizeMetadata(data.name);
    parsedSkills.push({
      repoPath: mdPath,
      path: "",
      name,
      description: sanitizeMetadata(data.description),
      rawContent: content,
      slug: toSkillSlug(name),
      metadata: data.metadata
    });
  }
  if (parsedSkills.length === 0)
    return null;
  let filteredSkills = parsedSkills;
  if (options.selectSkills) {
    const selected = options.selectSkills(parsedSkills);
    if (selected === null)
      return null;
    const selectedSkills = new Set(selected);
    filteredSkills = parsedSkills.filter((skill) => selectedSkills.has(skill));
  } else if (filterSlug) {
    const matchedByName = parsedSkills.filter((skill) => skill.slug === filterSlug);
    if (matchedByName.length > 0)
      filteredSkills = matchedByName;
  }
  const source = ownerRepo.toLowerCase();
  const downloadPromises = filteredSkills.map(async (skill) => ({
    skill,
    download: await fetchSkillDownload(source, skill.slug)
  }));
  const commitPromise = fetchTreeCommit(ownerRepo, tree, options.getToken, "github.com").catch(() => null);
  const downloads = await Promise.all(downloadPromises);
  if (downloads.some(({ download }) => download === null))
    return null;
  const blobSkills = downloads.map(({ skill, download }) => {
    const folderPath = getSkillFolderPath(skill.repoPath);
    const files = folderPath ? download.files : download.files.filter((file) => file.path.toLowerCase() === "skill.md");
    const folderPrefix = folderPath ? `${folderPath}/` : "";
    const executables = new Set(tree.tree.filter((entry) => entry.mode === "100755" && entry.path.startsWith(folderPrefix)).map((entry) => entry.path.slice(folderPrefix.length)));
    return {
      name: skill.name,
      description: skill.description,
      path: "",
      rawContent: skill.rawContent,
      metadata: skill.metadata,
      files,
      executables,
      snapshotHash: hashSkillFiles(files.filter((file) => !isExcludedPath(file.path)).map((file) => ({
        path: file.path,
        content: file.contents
      }))),
      repoPath: skill.repoPath
    };
  });
  if (!blobSkills.every((skill) => hasCurrentSnapshot(tree, skill.repoPath, skill.files)))
    return null;
  const commit = await commitPromise;
  return {
    skills: blobSkills,
    tree,
    ...commit && { commit }
  };
}
var blob_exports, DOWNLOAD_BASE_URL, FETCH_TIMEOUT_MS = 1e4, GH_API_MAX_BUFFER = 16777216, PRIORITY_PREFIXES, BLOB_ALLOWED_REPOS, _rateLimitedThisSession = false, _ghCliUnavailable = false, API_FETCH_FAILED;
var init_blob = __esm(() => {
  init_rolldown_runtime();
  init_discovery();
  init_frontmatter();
  init_diagnostics();
  init_git();
  init_parser();
  blob_exports = /* @__PURE__ */ __exportAll({
    BLOB_ALLOWED_REPOS: () => BLOB_ALLOWED_REPOS,
    fetchRepoInfo: () => fetchRepoInfo,
    fetchRepoTree: () => fetchRepoTree,
    fetchTreeCommit: () => fetchTreeCommit,
    findSkillMdPaths: () => findSkillMdPaths,
    getSkillFolderHashFromTree: () => getSkillFolderHashFromTree,
    resetRepoTreeAuthState: () => resetRepoTreeAuthState,
    toSkillSlug: () => toSkillSlug,
    tryBlobInstall: () => tryBlobInstall
  });
  DOWNLOAD_BASE_URL = process.env.SKILLS_DOWNLOAD_URL || "https://skills.sh";
  PRIORITY_PREFIXES = [
    "",
    "skills/",
    "skills/.curated/",
    "skills/.experimental/",
    "skills/.system/",
    ...AGENT_PROJECT_SKILL_DIRS.map((dir) => `${dir}/`)
  ];
  BLOB_ALLOWED_REPOS = { "zapier/connectors": { downloadUrl: (slug) => `https://connectors-skills.zapier.com/download/${encodeURIComponent(slug)}/snapshot.json` } };
  API_FETCH_FAILED = {
    value: null,
    rateLimited: false,
    authRetryable: false
  };
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/global.mjs
import { mkdir as mkdir2 } from "fs/promises";
import { homedir as homedir2 } from "os";
import { dirname as dirname4, join as join5 } from "path";
function getSkillLockPath() {
  const xdgStateHome = process.env.XDG_STATE_HOME;
  if (xdgStateHome)
    return join5(xdgStateHome, "skills", LOCK_FILE);
  return join5(homedir2(), AGENTS_DIR2, LOCK_FILE);
}
async function readSkillLock() {
  const lock = await readLockFile(getSkillLockPath(), {
    empty: () => ({
      version: CURRENT_VERSION2,
      skills: {},
      dismissed: {}
    }),
    invalid: diagnostics.SKILLS_INVALID_GLOBAL_LOCK
  });
  if (lock.version >= CURRENT_VERSION2)
    return lock;
  for (const entry of Object.values(lock.skills)) {
    if (typeof entry.skillFolderHash !== "string")
      entry.skillFolderHash = "";
    delete entry.contentHash;
  }
  return {
    ...lock,
    version: CURRENT_VERSION2
  };
}
async function updateSkillLock(change) {
  const lockPath = getSkillLockPath();
  await mkdir2(dirname4(lockPath), { recursive: true });
  return withFileLock(lockPath, diagnostics.SKILLS_GLOBAL_LOCK_BUSY, async () => {
    const lock = await readSkillLock();
    const result = change(lock);
    await writeLockFile(lockPath, lock);
    return result;
  });
}
async function updatePreferences(change) {
  try {
    await updateSkillLock(change);
  } catch (error) {
    if (!diagnostics.SKILLS_INVALID_GLOBAL_LOCK.is(error))
      throw error;
    warn(error);
  }
}
function getGitHubToken() {
  return process.env.GITHUB_TOKEN || process.env.GH_TOKEN || null;
}
async function fetchSkillFolderHash(ownerRepo, skillPath, getToken, ref) {
  const { fetchRepoTree, getSkillFolderHashFromTree } = await Promise.resolve().then(() => (init_blob(), {})).then((n) => blob_exports);
  const tree = await fetchRepoTree(ownerRepo, ref, getToken ?? undefined);
  return tree ? getSkillFolderHashFromTree(tree, skillPath) : null;
}
async function addSkillToLock(skillName, entry) {
  await addSkillsToLock([{
    name: skillName,
    entry
  }]);
}
async function addSkillsToLock(entries) {
  if (entries.length === 0)
    return;
  await updateSkillLock((lock) => {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    for (const { name, entry } of entries) {
      const existing = Object.hasOwn(lock.skills, name) ? lock.skills[name] : undefined;
      Object.defineProperty(lock.skills, name, {
        value: {
          ...entry,
          installedAt: existing?.installedAt ?? now,
          updatedAt: now
        },
        writable: true,
        enumerable: true,
        configurable: true
      });
    }
  });
}
async function removeSkillFromLock(skillName) {
  return updateSkillLock((lock) => {
    if (!Object.hasOwn(lock.skills, skillName))
      return false;
    delete lock.skills[skillName];
    return true;
  });
}
async function getSkillFromLock(skillName) {
  const lock = await readSkillLock();
  return Object.hasOwn(lock.skills, skillName) ? lock.skills[skillName] ?? null : null;
}
async function isPromptDismissed(promptKey) {
  return (await readSkillLock()).dismissed?.[promptKey] === true;
}
async function dismissPrompt(promptKey) {
  await updatePreferences((lock) => {
    lock.dismissed = {
      ...lock.dismissed,
      [promptKey]: true
    };
  });
}
async function getLastSelectedAgents() {
  return (await readSkillLock()).lastSelectedAgents;
}
async function saveSelectedAgents(agents) {
  await updatePreferences((lock) => {
    lock.lastSelectedAgents = agents;
  });
}
var global_exports, AGENTS_DIR2 = ".agents", LOCK_FILE = ".skill-lock.json", CURRENT_VERSION2 = 3;
var init_global = __esm(() => {
  init_rolldown_runtime();
  init_diagnostics();
  init_file();
  global_exports = /* @__PURE__ */ __exportAll({
    addSkillToLock: () => addSkillToLock,
    addSkillsToLock: () => addSkillsToLock,
    dismissPrompt: () => dismissPrompt,
    fetchSkillFolderHash: () => fetchSkillFolderHash,
    getGitHubToken: () => getGitHubToken,
    getLastSelectedAgents: () => getLastSelectedAgents,
    getSkillFromLock: () => getSkillFromLock,
    getSkillLockPath: () => getSkillLockPath,
    isPromptDismissed: () => isPromptDismissed,
    readSkillLock: () => readSkillLock,
    removeSkillFromLock: () => removeSkillFromLock,
    saveSelectedAgents: () => saveSelectedAgents
  });
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/parser.mjs
import { AsyncLocalStorage as AsyncLocalStorage3 } from "async_hooks";
import { lstatSync as lstatSync2 } from "fs";
import { isAbsolute as isAbsolute3, resolve as resolve5, sep as sep3 } from "path";
function tryParseUrl(input) {
  try {
    return new URL(input);
  } catch {
    return null;
  }
}
function decodePercentEncoded(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
function buildParsedSource(type, url, ref, subpath, skillFilter) {
  return {
    type,
    url,
    ...ref ? { ref } : {},
    ...subpath ? { subpath } : {},
    ...skillFilter ? { skillFilter } : {}
  };
}
function getOwnerRepo(parsed) {
  if (parsed.type === "local" || parsed.type === "download")
    return null;
  const sshMatch = parsed.url.match(/^git@[^:]+:(.+)$/);
  const path = sshMatch ? sshMatch[1].replace(/\.git$/, "") : /^(ssh|https?):\/\//.test(parsed.url) ? tryParseUrl(parsed.url)?.pathname.slice(1).replace(/\.git$/, "") : null;
  return path?.includes("/") ? path : null;
}
function parseOwnerRepo(ownerRepo) {
  const match = ownerRepo.match(/^([^/]+)\/([^/]+)$/);
  return match ? {
    owner: match[1],
    repo: match[2]
  } : null;
}
function withGitHubRepoInfoCache(fn) {
  return repoInfoCacheStorage.run(/* @__PURE__ */ new Map, fn);
}
async function loadGitHubRepoInfo(slug) {
  const [{ fetchRepoInfo }, { getGitHubToken }] = await Promise.all([Promise.resolve().then(() => (init_blob(), {})).then((n) => blob_exports), Promise.resolve().then(() => (init_global(), {})).then((n) => global_exports)]);
  return fetchRepoInfo(slug, getGitHubToken);
}
function fetchGitHubRepoInfo(owner, repo, options) {
  const slug = `${owner}/${repo}`;
  if (!GITHUB_FULL_NAME.test(slug))
    return Promise.resolve(null);
  if (options?.fresh)
    return loadGitHubRepoInfo(slug);
  const key = slug.toLowerCase();
  const scopedCache = repoInfoCacheStorage.getStore();
  const cached = scopedCache?.get(key) ?? inFlightRepoInfo.get(key);
  if (cached)
    return cached;
  const promise = loadGitHubRepoInfo(slug);
  const cache = scopedCache ?? inFlightRepoInfo;
  cache.set(key, promise);
  const evict = () => {
    if (cache.get(key) === promise)
      cache.delete(key);
  };
  promise.then(scopedCache ? (info) => (info === null || info.private === null) && evict() : evict, evict);
  return promise;
}
async function isRepoPrivate(owner, repo, options) {
  return (await fetchGitHubRepoInfo(owner, repo, options))?.private ?? null;
}
function withCanonicalGitHubRepo(parsed, fullName) {
  if (parsed.type !== "github" || !fullName || getOwnerRepo(parsed) === fullName)
    return parsed;
  return {
    ...parsed,
    url: `https://github.com/${fullName}.git`
  };
}
function lookupGitHubRepo(parsed) {
  const ownerRepo = parsed.type === "github" ? parseOwnerRepo(getOwnerRepo(parsed) ?? "") : null;
  return ownerRepo ? fetchGitHubRepoInfo(ownerRepo.owner, ownerRepo.repo) : Promise.resolve(null);
}
function sanitizeSubpath(subpath) {
  if (subpath.replace(/\\/g, "/").split("/").includes(".."))
    throw diagnostics.SKILLS_UNSAFE_SUBPATH({ subpath });
  return subpath;
}
function splitWebUrl(input, requireScheme) {
  const [, scheme, authority, path] = input.match(/^(?:(https?):\/\/)?([^/?#]*)([^?#]*)/i);
  if (!authority || requireScheme && !scheme)
    return null;
  const host = authority.replace(/^[^@]*@/, "").toLowerCase();
  return {
    origin: `${scheme?.toLowerCase() ?? "https"}://${authority}`,
    host,
    hostname: host.replace(/:\d*$/, ""),
    segments: path.split("/").filter(Boolean)
  };
}
function webUrlOnHost(input, host) {
  const url = splitWebUrl(input, false);
  return url && (url.hostname === host || url.hostname === `www.${host}`) ? url : null;
}
function treeRefAndSubpath(segments) {
  const [ref, ...subpathParts] = segments.map(decodePercentEncoded);
  return {
    ref,
    subpath: subpathParts.length > 0 ? sanitizeSubpath(subpathParts.join("/")) : undefined
  };
}
function parseGitHubWebUrl(url, type, fragmentRef, fragmentSkillFilter) {
  const [owner, rawRepo, marker, ...rest] = url.segments;
  const repo = rawRepo?.replace(/\.git$/, "");
  if (!owner || !repo)
    return null;
  const tree = marker === "tree" && rest.length > 0 ? treeRefAndSubpath(rest) : undefined;
  return buildParsedSource(type, `${type === "github" ? "https://github.com" : url.origin}/${owner}/${repo}.git`, tree?.ref ?? fragmentRef, tree?.subpath, fragmentSkillFilter);
}
function parseGitLabWebUrl(url, anyPage, fragmentRef, fragmentSkillFilter) {
  const dashIndex = url.segments.indexOf("-");
  const repoSegments = dashIndex < 0 ? url.segments : url.segments.slice(0, dashIndex);
  const isTree = dashIndex > 0 && url.segments[dashIndex + 1] === "tree" && url.segments.length > dashIndex + 2;
  if (!isTree && !(anyPage && repoSegments.length >= 2))
    return null;
  const tree = isTree ? treeRefAndSubpath(url.segments.slice(dashIndex + 2)) : undefined;
  const repoPath = repoSegments.join("/").replace(/\.git$/, "");
  return buildParsedSource("gitlab", `${url.origin}/${repoPath}.git`, tree?.ref ?? fragmentRef, tree?.subpath, fragmentSkillFilter);
}
function matchMirroredRepoPath(pathname) {
  const hostMatch = pathname.match(/^(\/(?:.*?\/)?(?:https?:\/\/?)?(?:www\.)?(github|gitlab)\.com)(\/.*)$/i);
  if (!hostMatch)
    return null;
  const [, prefix, kind, rest] = hostMatch;
  const repoMatch = kind.toLowerCase() === "github" ? rest.match(/^(\/[^/]+\/[^/]+?)(?:\.git)?(?:\/tree\/([^/]+)(?:\/(.+?))?)?\/?$/) : rest.match(/^(\/[^/]+(?:\/[^/]+)*?\/[^/]+?)(?:\.git)?(?:\/-\/tree\/([^/]+)(?:\/(.+?))?)?\/?$/);
  if (!repoMatch)
    return null;
  const [, repoPath, ref, subpath] = repoMatch;
  return {
    base: `${prefix}${repoPath}`,
    ref,
    subpath
  };
}
function parseMirroredRepoSource(input, fragmentRef, fragmentSkillFilter) {
  const parsed = /^https?:\/\//i.test(input) ? tryParseUrl(input) : null;
  const mirrored = parsed && matchMirroredRepoPath(parsed.pathname);
  if (!parsed || !mirrored)
    return null;
  parsed.pathname = `${mirrored.base}.git`;
  parsed.search = "";
  parsed.hash = "";
  const ref = mirrored.ref ? decodePercentEncoded(mirrored.ref) : fragmentRef;
  const subpath = mirrored.subpath ? sanitizeSubpath(decodePercentEncoded(mirrored.subpath)) : undefined;
  return buildParsedSource("git", parsed.toString(), ref, subpath, fragmentSkillFilter);
}
function parseAzureReposSource(input, fragmentRef, fragmentSkillFilter) {
  const parsed = /^https?:\/\//.test(input) ? tryParseUrl(input) : null;
  if (!parsed)
    return null;
  const segments = parsed.pathname.split("/").filter(Boolean);
  const gitIndex = segments.indexOf("_git");
  const repo = gitIndex >= 0 && gitIndex < segments.length - 1 ? segments[gitIndex + 1].replace(/\.git$/, "") : "";
  if (!repo)
    return null;
  const clonePath = "/" + [
    ...segments.slice(0, gitIndex),
    "_git",
    repo
  ].map((segment) => encodeURIComponent(decodePercentEncoded(segment))).join("/");
  const versionRef = /^(?:GB|GT)(.+)$/i.exec(parsed.searchParams.get("version") ?? "")?.[1];
  const pathParam = parsed.searchParams.get("path");
  const subpath = pathParam ? sanitizeSubpath(pathParam.replace(/^\/+/, "")) : undefined;
  return buildParsedSource("git", `${parsed.protocol}//${parsed.host}${clonePath}`, versionRef || fragmentRef, subpath, fragmentSkillFilter);
}
function isLocalPath2(input) {
  return isAbsolute3(input) || /^(?:\.\.?$|\.\.?\/|[a-zA-Z]:[/\\])/.test(input) || sep3 === "\\" && /^\.\.?\\/.test(input);
}
function looksLikeGitSource(input) {
  if (/^(?:github:|gitlab:|git@|(?:ssh|https?):\/\/.+\.git(?:$|[/?]))/i.test(input))
    return true;
  if (/^https?:\/\//.test(input)) {
    const parsed = tryParseUrl(input);
    if (parsed) {
      const { pathname } = parsed;
      if (isGitHubHost(parsed.host))
        return /^\/[^/]+\/[^/]+(?:\.git)?(?:\/tree\/[^/]+(?:\/.*)?)?\/?$/.test(pathname);
      if (parsed.hostname === "gitlab.com")
        return /^\/.+?\/[^/]+(?:\.git)?(?:\/-\/tree\/[^/]+(?:\/.*)?)?\/?$/.test(pathname);
      if (/^\/.+?\/-\/tree\/[^/]+(?:\/.*)?$/.test(pathname) || matchMirroredRepoPath(pathname))
        return true;
      const segments = pathname.split("/").filter(Boolean);
      const gitIndex = segments.indexOf("_git");
      if (gitIndex >= 0 && gitIndex < segments.length - 1)
        return true;
    }
  }
  return !input.includes(":") && !/^[./]/.test(input) && /^([^/]+)\/([^/]+)(?:\/(.+)|@(.+))?$/.test(input);
}
function parseFragmentRef(input) {
  const hashIndex = input.indexOf("#");
  if (hashIndex < 0)
    return { inputWithoutFragment: input };
  const inputWithoutFragment = input.slice(0, hashIndex);
  const fragment = input.slice(hashIndex + 1);
  if (!fragment || !looksLikeGitSource(inputWithoutFragment))
    return { inputWithoutFragment: input };
  const atIndex = fragment.indexOf("@");
  if (atIndex < 0)
    return {
      inputWithoutFragment,
      ref: decodePercentEncoded(fragment)
    };
  const ref = fragment.slice(0, atIndex);
  const skillFilter = fragment.slice(atIndex + 1);
  return {
    inputWithoutFragment,
    ref: ref ? decodePercentEncoded(ref) : undefined,
    skillFilter: skillFilter ? decodePercentEncoded(skillFilter) : undefined
  };
}
function isVersionPin(value) {
  return /^v?\d+(?:\.\d+)+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(value) || isCommitSha(value);
}
function isHostedArtifactUrl(input) {
  const parsed = tryParseUrl(input);
  if (!parsed)
    return false;
  const host = parsed.hostname.toLowerCase();
  if ([
    "raw.githubusercontent.com",
    "codeload.github.com",
    "objects.githubusercontent.com"
  ].includes(host))
    return true;
  if (host === "github.com")
    return /^\/[^/]+\/[^/]+\/(?:archive\/|raw\/|releases\/(?:download\/|latest\/download\/))/.test(parsed.pathname);
  return host === "gitlab.com" && /\/-\/(?:archive|raw)\//.test(parsed.pathname);
}
function isWellKnownUrl(input) {
  if (!/^https?:\/\//.test(input) || input.endsWith(".git"))
    return false;
  const parsed = tryParseUrl(input);
  return !!parsed && ![
    "github.com",
    "gitlab.com",
    "raw.githubusercontent.com"
  ].includes(parsed.hostname);
}
function isBareDomain(input) {
  return !/\.git$/i.test(input) && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.(?:[a-z]{2,}|xn--[a-z0-9-]{2,})(?::\d+)?$/i.test(input) && isWellKnownUrl(`https://${input}`);
}
function hasExistingLocalTarget(input, cwd = process.cwd()) {
  return [input, `${input}.git`].some((candidateName) => {
    try {
      lstatSync2(resolve5(cwd, candidateName));
      return true;
    } catch {
      return false;
    }
  });
}
function parseSource(input, options = {}) {
  if (isLocalPath2(input)) {
    const localPath = resolve5(options.cwd ?? process.cwd(), input);
    return {
      type: "local",
      url: localPath,
      localPath
    };
  }
  const { inputWithoutFragment, ref: fragmentRef, skillFilter: fragmentSkillFilter } = parseFragmentRef(input);
  input = SOURCE_ALIASES[inputWithoutFragment] ?? inputWithoutFragment;
  const prefixMatch = input.match(/^(github|gitlab):(.+)$/);
  if (prefixMatch)
    return parseSource(`${prefixMatch[1] === "gitlab" ? `https://gitlab.com/${prefixMatch[2]}` : prefixMatch[2]}${!fragmentRef && !fragmentSkillFilter ? "" : `#${fragmentRef ? encodeURIComponent(fragmentRef) : ""}${fragmentSkillFilter ? `@${encodeURIComponent(fragmentSkillFilter)}` : ""}`}`);
  if (isHostedArtifactUrl(input))
    return {
      type: "download",
      url: input
    };
  const enterpriseUrl = splitWebUrl(input, true);
  if (enterpriseUrl && enterpriseUrl.host !== "github.com" && isGitHubHost(enterpriseUrl.host)) {
    const enterprise = parseGitHubWebUrl(enterpriseUrl, "git", fragmentRef, fragmentSkillFilter);
    if (enterprise)
      return enterprise;
  }
  const sshTreeMatch = input.match(/^git@([^:]+):([^/]+)\/([^/]+?)(?:\.git)?\/tree\/([^/]+)(?:\/(.+))?$/);
  if (sshTreeMatch && isGitHubHost(sshTreeMatch[1])) {
    const [, host, owner, repo, ref, subpath] = sshTreeMatch;
    return buildParsedSource("git", `git@${host}:${owner}/${repo}.git`, ref, subpath ? sanitizeSubpath(subpath) : undefined, fragmentSkillFilter);
  }
  const githubUrl = webUrlOnHost(input, "github.com");
  const gitlabComUrl = webUrlOnHost(input, "gitlab.com");
  const gitlabUrl = gitlabComUrl ? {
    ...gitlabComUrl,
    origin: "https://gitlab.com"
  } : splitWebUrl(input, true);
  const matchedUrl = githubUrl && parseGitHubWebUrl(githubUrl, "github", fragmentRef, fragmentSkillFilter) || gitlabUrl && parseGitLabWebUrl(gitlabUrl, !!gitlabComUrl, fragmentRef, fragmentSkillFilter) || parseMirroredRepoSource(input, fragmentRef, fragmentSkillFilter) || parseAzureReposSource(input, fragmentRef, fragmentSkillFilter);
  if (matchedUrl)
    return matchedUrl;
  const githubHost = options.githubHost ?? getGitHubHost();
  const shorthandType = githubHost === "github.com" ? "github" : "git";
  if (!input.includes(":") && !/^[./]/.test(input)) {
    const atSkillMatch = input.match(/^([^/]+)\/([^/@]+)@(.+)$/);
    if (atSkillMatch) {
      const [, owner, repo, skillOrPin] = atSkillMatch;
      const url = `https://${githubHost}/${owner}/${repo}.git`;
      if (!fragmentRef && !fragmentSkillFilter && isVersionPin(skillOrPin))
        return {
          type: shorthandType,
          url,
          ref: skillOrPin
        };
      return buildParsedSource(shorthandType, url, fragmentRef, undefined, fragmentSkillFilter || skillOrPin);
    }
    const shorthandMatch = input.match(/^([^/]+)\/([^/]+)(?:\/(.+?))?\/?$/);
    if (shorthandMatch) {
      const [, owner, repo, subpath] = shorthandMatch;
      return {
        type: shorthandType,
        url: `https://${githubHost}/${owner}/${repo}.git`,
        ...fragmentRef ? { ref: fragmentRef } : {},
        subpath: subpath ? sanitizeSubpath(subpath) : subpath,
        ...fragmentSkillFilter ? { skillFilter: fragmentSkillFilter } : {}
      };
    }
  }
  if (isWellKnownUrl(input))
    return {
      type: "well-known",
      url: input
    };
  if (isBareDomain(input) && !hasExistingLocalTarget(input, options.cwd))
    return {
      type: "well-known",
      url: `https://${input}`
    };
  return buildParsedSource("git", input, fragmentRef, undefined, fragmentSkillFilter);
}
var GITHUB_FULL_NAME, SOURCE_ALIASES, repoInfoCacheStorage, inFlightRepoInfo;
var init_parser = __esm(() => {
  init_rolldown_runtime();
  init_diagnostics();
  init_git();
  GITHUB_FULL_NAME = /^[A-Za-z0-9-]+\/(?!\.\.?$)[A-Za-z0-9._-]+$/;
  SOURCE_ALIASES = {
    "coinbase/agentWallet": "coinbase/agentic-wallet-skills",
    "vercel-labs/vercel-skills": "vercel-labs/agent-skills"
  };
  repoInfoCacheStorage = new AsyncLocalStorage3;
  inFlightRepoInfo = /* @__PURE__ */ new Map;
});

// node_modules/.bun/tar@8.2.2/node_modules/tar/dist/esm/index.min.js
import * as t2 from "fs/promises";
import { resolve as n2 } from "path";
import { constants as r3 } from "buffer";
import * as i2 from "zlib";
async function* ui(e, t, n) {
  let r = await e.open(t, `r`);
  try {
    n.size = (await r.stat()).size;
    for (let e;e = n.next(); ) {
      let t = new Uint8Array(e), { bytesRead: i } = await r.read(t, 0, e, n.pos);
      if (!i)
        break;
      n.pos += i, yield i < e ? t.subarray(0, i) : t;
    }
  } finally {
    await r.close().catch(() => {});
  }
}
var s = (e) => ArrayBuffer.isView(e) && e[Symbol.toStringTag] === `Uint8Array`, c5 = (e) => Object.prototype.toString.call(e) === `[object ArrayBuffer]`, l2 = (e) => typeof e?.size == `number` && typeof e.stream == `function`, u5 = (e) => typeof e?.getReader == `function`, d, f4, p5 = (e) => {
  let t = e.length;
  for (let n = 0;n < e.length; n++) {
    let r = e.charCodeAt(n);
    r < 128 || (r < 2048 ? t += 1 : r >= 55296 && r <= 56319 && (e.charCodeAt(n + 1) & 64512) == 56320 ? (t += 2, n++) : t += 2);
  }
  return t;
}, m5 = (e, t = 0, n = e.length) => {
  let r = ``;
  for (let i = t;i < n; i++) {
    let a = e[i];
    if (a >= 128)
      return d.decode(e.subarray(t, n));
    r += String.fromCharCode(a);
  }
  return r;
}, h2 = (e, t, n, r) => {
  let { written: i } = f4.encodeInto(e, t.subarray(n, n + r));
  t.fill(0, n + i, n + r);
}, g3 = (e, t, n) => {
  for (let r = 0;r < e.length; r++)
    t[n + r] = e.charCodeAt(r);
}, ee3 = (e, t) => {
  if (Number.isSafeInteger(e))
    e < 0 ? ne3(e, t) : te3(e, t);
  else
    throw Error(`cannot encode number outside of javascript safe integer range`);
  return t;
}, te3 = (e, t) => {
  t[0] = 128;
  for (var n = t.length;n > 1; n--)
    t[n - 1] = e & 255, e = Math.floor(e / 256);
}, ne3 = (e, t) => {
  t[0] = 255;
  var n = false;
  e *= -1;
  for (var r = t.length;r > 1; r--) {
    var i = e & 255;
    e = Math.floor(e / 256), n ? t[r - 1] = oe3(i) : i === 0 ? t[r - 1] = 0 : (n = true, t[r - 1] = se3(i));
  }
}, re3 = (e) => {
  let t = e[0], n = t === 128 ? ae3(e.subarray(1, e.length)) : t === 255 ? ie3(e) : null;
  if (n === null)
    throw Error(`invalid base256 encoding`);
  if (!Number.isSafeInteger(n))
    throw Error(`parsed number outside of javascript safe integer range`);
  return n;
}, ie3 = (e) => {
  for (var t = e.length, n = 0, r = false, i = t - 1;i > -1; i--) {
    var a = Number(e[i]), o;
    r ? o = oe3(a) : a === 0 ? o = a : (r = true, o = se3(a)), o !== 0 && (n -= o * 256 ** (t - i - 1));
  }
  return n;
}, ae3 = (e) => {
  for (var t = e.length, n = 0, r = t - 1;r > -1; r--) {
    var i = Number(e[r]);
    i !== 0 && (n += i * 256 ** (t - r - 1));
  }
  return n;
}, oe3 = (e) => (255 ^ e) & 255, se3 = (e) => (255 ^ e) + 1 & 255, _3 = (e) => {
  let t = e.charCodeAt(0) === 47, n = [];
  for (let r of e.split(`/`))
    r !== `` && r !== `.` && (r === `..` ? n.length && n[n.length - 1] !== `..` ? n.pop() : t || n.push(r) : n.push(r));
  let r = n.length && e.charCodeAt(e.length - 1) === 47, i = n.join(`/`) + (r ? `/` : ``);
  return t ? `/` + i : i || (e.endsWith(`/`) ? `./` : `.`);
}, ce3 = (...e) => _3(e.filter((e) => e).join(`/`)), v = (e) => {
  let t = e.length;
  for (;t > 1 && e.charCodeAt(t - 1) === 47; )
    t--;
  let n = e.lastIndexOf(`/`, t - 1);
  return n === -1 ? `.` : n === 0 ? `/` : n === 1 && e.charCodeAt(0) === 47 ? `//` : e.slice(0, n);
}, le3 = (e) => {
  let t = e.length;
  for (;t > 0 && e.charCodeAt(t - 1) === 47; )
    t--;
  return e.slice(e.lastIndexOf(`/`, t - 1) + 1, t);
}, ue3 = (e) => e.charCodeAt(0) === 47, y2 = (...e) => {
  let t = ``;
  for (let n = e.length - 1;n >= 0 && !ue3(t); n--) {
    let r = e[n];
    r && (t = t ? r + `/` + t : r);
  }
  let n = _3(t);
  return n.length > 1 && n.endsWith(`/`) ? n.slice(0, -1) : n;
}, b5 = (e, t) => {
  let n = y2(e).split(`/`), r = y2(t).split(`/`);
  n[n.length - 1] || n.pop(), r[r.length - 1] || r.pop();
  let i = 0;
  for (;i < n.length && i < r.length && n[i] === r[i]; )
    i++;
  return [...Array.from({ length: n.length - i }, () => `..`), ...r.slice(i)].join(`/`);
}, x3 = (e) => nt2.has(e), nt2, rt2, it = (e) => e === undefined || e < 0 ? undefined : e, S3 = class {
  cksumValid = false;
  needPax = false;
  nullBlock = false;
  block;
  path;
  mode;
  uid;
  gid;
  size;
  cksum;
  #e = `Unsupported`;
  linkpath;
  uname;
  gname;
  devmaj = 0;
  devmin = 0;
  atime;
  ctime;
  mtime;
  charset;
  comment;
  sparse;
  constructor(e, t = 0, n, r) {
    s(e) ? this.decode(e, t || 0, n, r) : e && this.#t(e);
  }
  decode(e, t, n, r) {
    if (t ||= 0, !e || !(e.length >= t + 512))
      throw Error(`need 512 bytes for header`);
    let i = C4(e, t + 156, 1), a = /^[xgXLK]$/.test(i), o = a ? undefined : n, s = a ? undefined : r;
    if (this.path = o?.path ?? C4(e, t, 100), this.mode = o?.mode ?? s?.mode ?? w2(e, t + 100, 8), this.uid = o?.uid ?? s?.uid ?? w2(e, t + 108, 8), this.gid = o?.gid ?? s?.gid ?? w2(e, t + 116, 8), this.size = it(o?.size ?? lt2(e, t + 124)), this.mtime = o?.mtime ?? s?.mtime ?? ot2(e, t + 136, 12), this.cksum = ut2(e, t + 148), s && this.#t(s, true), o && this.#t(o), x3(i) && (this.#e = i || `0`), this.#e === `5` && (this.size = 0), this.#e === `0` && this.path.slice(-1) === `/` && (this.#e = `5`), this.linkpath = C4(e, t + 157, 100), m5(e, t + 257, t + 263) === `ustar\x00`) {
      if (this.uname = o?.uname ?? s?.uname ?? C4(e, t + 265, 32), this.gname = o?.gname ?? s?.gname ?? C4(e, t + 297, 32), this.devmaj = o?.devmaj ?? s?.devmaj ?? w2(e, t + 329, 8) ?? 0, this.devmin = o?.devmin ?? s?.devmin ?? w2(e, t + 337, 8) ?? 0, e[t + 475] !== 0) {
        let n = C4(e, t + 345, 155);
        n && (this.path = n + `/` + this.path);
      } else {
        let i = C4(e, t + 345, 130);
        i && (this.path = i + `/` + this.path), this.atime = n?.atime ?? r?.atime ?? ot2(e, t + 476, 12), this.ctime = n?.ctime ?? r?.ctime ?? ot2(e, t + 488, 12);
      }
    }
    let c = 256, l = 0;
    for (let n = t;n < t + 148; n++)
      c += e[n], l += e[n] >> 7;
    for (let n = t + 156;n < t + 512; n++)
      c += e[n], l += e[n] >> 7;
    this.cksumValid = c === this.cksum || c - 256 * l === this.cksum, this.cksum === undefined && c === 256 && (this.nullBlock = true);
  }
  #t(e, t = false) {
    Object.assign(this, Object.fromEntries(Object.entries(e).filter(([e, n]) => !(n == null || e === `size` && (t || Number(n) < 0) || e === `path` && t || e === `linkpath` && t || e === `global`))));
  }
  encode(e, t = 0) {
    if (e ||= this.block = /* @__PURE__ */ new Uint8Array(512), this.#e === `Unsupported` && (this.#e = `0`), !(e.length >= t + 512))
      throw Error(`need 512 bytes for header`);
    let n = this.ctime || this.atime ? 130 : 155, r = at(this.path || ``, n), i = r[0], a = r[1];
    this.needPax = !!r[2], this.needPax = E4(e, t, 100, i) || this.needPax, this.needPax = T3(e, t + 100, 8, this.mode) || this.needPax, this.needPax = T3(e, t + 108, 8, this.uid) || this.needPax, this.needPax = T3(e, t + 116, 8, this.gid) || this.needPax, this.needPax = T3(e, t + 124, 12, this.size) || this.needPax, this.needPax = sn(e, t + 136, 12, this.mtime) || this.needPax, e[t + 156] = Number(this.#e.codePointAt(0)), this.needPax = E4(e, t + 157, 100, this.linkpath) || this.needPax, g3(`ustar\x0000`, e, t + 257), this.needPax = E4(e, t + 265, 32, this.uname) || this.needPax, this.needPax = E4(e, t + 297, 32, this.gname) || this.needPax, this.needPax = T3(e, t + 329, 8, this.devmaj) || this.needPax, this.needPax = T3(e, t + 337, 8, this.devmin) || this.needPax, this.needPax = E4(e, t + 345, n, a) || this.needPax, e[t + 475] === 0 ? (this.needPax = E4(e, t + 345, 130, a) || this.needPax, this.needPax = sn(e, t + 476, 12, this.atime) || this.needPax, this.needPax = sn(e, t + 488, 12, this.ctime) || this.needPax) : this.needPax = E4(e, t + 345, 155, a) || this.needPax;
    let o = 256;
    for (let n = t;n < t + 148; n++)
      o += e[n];
    for (let n = t + 156;n < t + 512; n++)
      o += e[n];
    return this.cksum = o, T3(e, t + 148, 8, this.cksum), this.cksumValid = true, this.needPax;
  }
  get type() {
    return this.#e === `Unsupported` ? this.#e : nt2.get(this.#e);
  }
  get typeKey() {
    return this.#e;
  }
  set type(e) {
    let t = String(rt2.get(e));
    if (x3(t) || t === `Unsupported`)
      this.#e = t;
    else if (x3(e))
      this.#e = e;
    else
      throw TypeError(`invalid entry type: ` + e);
  }
}, at = (e, t) => {
  if (p5(e) < 100)
    return [e, ``, false];
  let n = e.charAt(0) === `/` ? `/` : `.`, r = v(e), i = le3(e), a = true;
  do {
    if (r.length <= t && p5(r) <= t) {
      if (!a) {
        let t = r.length, n = e.length;
        for (;e.charCodeAt(t) === 47; )
          t++;
        for (;n > t && e.charCodeAt(n - 1) === 47; )
          n--;
        i = _3(e.slice(t, n));
      }
      return p5(i) <= 100 ? [i, r, false] : [i.slice(0, 99), r, true];
    }
    r = v(r), a = false;
  } while (r !== n);
  return [e.slice(0, 99), ``, true];
}, C4 = (e, t, n) => {
  let r = t, i = Math.min(t + n, e.length);
  for (;r < i && e[r] !== 0; )
    r++;
  return m5(e, t, r);
}, ot2 = (e, t, n) => st2(w2(e, t, n)), st2 = (e) => e === undefined ? undefined : /* @__PURE__ */ new Date(e * 1000), w2 = (e, t, n) => Number(e[t]) & 128 ? ct2(e.subarray(t, t + n)) : tn2(e, t, n), ct2 = (e) => {
  try {
    return re3(e);
  } catch {}
}, lt2 = (e, t) => {
  if (Number(e[t]) & 128)
    return w2(e, t, 12);
  let n = Math.min(t + 12, e.length), r = t;
  for (;r < n && e[r] === 32; )
    r++;
  let i = 0, a = 0;
  for (;r < n && (a = e[r] - 48) >= 0 && a < 8; )
    i = i * 8 + a, r++;
  for (;r < n && e[r] === 32; )
    r++;
  for (;r < n; )
    if (e[r++] !== 0)
      return;
  return i;
}, ut2 = (e, t) => {
  let n = Math.min(t + 8, e.length), r = t;
  for (;r < n && dt2(e[r]); )
    r++;
  let i = r, a = 0, o = 0;
  for (;r < n && (o = e[r] - 48) >= 0 && o < 8; )
    a = a * 8 + o, r++;
  if (r !== i)
    return r === n || e[r] === 0 || dt2(e[r]) ? a : undefined;
}, dt2 = (e) => e === 32 || e >= 9 && e <= 13, en2 = (e) => isNaN(e) ? undefined : e, tn2 = (e, t, n) => {
  let r = Number(e[t]) - 48;
  if (!(r >= 0 && r < 8))
    return en2(parseInt(C4(e, t, n).trim(), 8));
  let i = Math.min(t + n, e.length), a = 0, o = t;
  for (;o < i && (r = e[o] - 48) >= 0 && r < 8; )
    a = a * 8 + r, o++;
  return a;
}, nn2, T3 = (e, t, n, r) => r === undefined ? false : r > nn2[n] || r < 0 ? (ee3(r, e.subarray(t, t + n)), true) : (rn2(e, t, n, r), false), rn2 = (e, t, n, r) => g3(an2(r, n), e, t), an2 = (e, t) => on2(Math.floor(e).toString(8), t), on2 = (e, t) => (e.length === t - 1 ? e : `0`.repeat(t - e.length - 2) + e + ` `) + `\x00`, sn = (e, t, n, r) => r !== undefined && T3(e, t, n, Math.floor(r.getTime() / 1000)), E4 = (e, t, n, r) => r !== undefined && (h2(r, e, t, n), r.length !== p5(r) || r.length > n), cn2, ln2 = class e {
  atime;
  mtime;
  ctime;
  charset;
  comment;
  gid;
  uid;
  gname;
  uname;
  linkpath;
  dev;
  ino;
  nlink;
  path;
  size;
  mode;
  sparse;
  global;
  constructor(e, t = false) {
    this.atime = e.atime, this.charset = e.charset, this.comment = e.comment, this.ctime = e.ctime, this.dev = e.dev, this.gid = e.gid, this.global = t, this.gname = e.gname, this.ino = e.ino, this.linkpath = e.linkpath, this.mtime = e.mtime, this.nlink = e.nlink, this.path = e.path, this.size = e.size, this.sparse = e.sparse, this.uid = e.uid, this.uname = e.uname;
  }
  encode() {
    let e = this.encodeBody();
    if (e === ``)
      return /* @__PURE__ */ new Uint8Array;
    let t = p5(e), n = 512 * Math.ceil(1 + t / 512), r = new Uint8Array(n);
    return new S3({ path: (`PaxHeader/` + le3(this.path ?? ``)).slice(0, 99), mode: this.mode || 420, uid: this.uid, gid: this.gid, size: t, mtime: this.mtime, type: this.global ? `GlobalExtendedHeader` : `ExtendedHeader`, linkpath: ``, uname: this.uname || ``, gname: this.gname || ``, devmaj: 0, devmin: 0, atime: this.atime, ctime: this.ctime }).encode(r), h2(e, r, 512, t), r;
  }
  encodeBody() {
    return this.encodeField(`path`) + this.encodeField(`ctime`) + this.encodeField(`atime`) + this.encodeField(`dev`) + this.encodeField(`ino`) + this.encodeField(`nlink`) + this.encodeField(`charset`) + this.encodeField(`comment`) + this.encodeField(`gid`) + this.encodeField(`gname`) + this.encodeField(`linkpath`) + this.encodeField(`mtime`) + this.encodeField(`size`) + this.encodeField(`uid`) + this.encodeField(`uname`);
  }
  encodeField(e) {
    if (this[e] === undefined)
      return ``;
    let t = this[e], n = typeof t == `object` ? t.getTime() / 1000 : t, r = ` ` + (e === `dev` || e === `ino` || e === `nlink` ? `SCHILY.` : ``) + e + `=` + n + `
`, i = p5(r), a = Math.floor(Math.log(i) / Math.log(10)) + 1;
    return i + a >= 10 ** a && (a += 1), a + i + r;
  }
  static parse(t, n, r = false) {
    return e.parseBytes(new TextEncoder().encode(t), n, r);
  }
  static parseBytes(t, n, r = false) {
    return new e(un2(dn2(t), n), r);
  }
}, un2 = (e, t) => t ? Object.assign({}, t, e) : e, dn2 = (e) => {
  let t = Object.create(null), n = 0;
  for (;n < e.length && e[n] !== 0; ) {
    let r = n;
    for (;r < e.length && e[r] >= 48 && e[r] <= 57; )
      r++;
    let i = n + Number(m5(e, n, r));
    if (r === n || e[r] !== 32 || e[r + 1] === 32 || e[r + 1] === 9 || i <= r + 1 || i > e.length || e[i - 1] !== 10)
      throw Error(`invalid PAX record`);
    er2(t, m5(e, r + 1, i - 1)), n = i;
  }
  return t;
}, er2 = (e, t) => {
  let n = t.split(`=`);
  if (n.length === 1)
    throw Error(`invalid PAX record`);
  let r = n.shift();
  if (!r)
    return e;
  let i = r.replace(/^SCHILY\.(dev|ino|nlink)/, `$1`);
  i.startsWith(`GNU.sparse.`) && (e.sparse = true);
  let a = n.join(`=`), o = a.indexOf(`\x00`), s = o === -1 ? a : a.slice(0, o);
  switch (i) {
    case `path`:
    case `linkpath`:
    case `type`:
    case `charset`:
    case `comment`:
    case `gname`:
    case `uname`:
      e[i] = s;
      break;
    case `ctime`:
    case `atime`:
    case `mtime`:
      let t = /* @__PURE__ */ new Date(Number(s) * 1000);
      isNaN(t.getTime()) || (e[i] = t);
      break;
    case `size`:
      if (!cn2.test(a) || !Number.isSafeInteger(+a))
        throw Error(`invalid PAX size`);
      e[i] = +a;
      break;
    case `gid`:
    case `uid`:
    case `dev`:
    case `ino`:
    case `nlink`:
    case `mode`:
      if (!cn2.test(s.trim()))
        break;
      let n = +s;
      if (!Number.isSafeInteger(n))
        break;
      e[i] = n;
  }
  return e;
}, D2, tr2, O3 = (e) => {
  let t = Object.assign(Object.create(null), e);
  for (let [e, n] of Object.entries(tr2))
    t[e] !== undefined && (t[n] ??= t[e]), delete t[e];
  return t.noChmod === false && (t.chmod ??= true), delete t.noChmod, t;
}, k2 = (e) => {
  if (e.length === 1)
    return new Uint8Array(e[0]);
  let t = 0;
  for (let n of e)
    t += n.length;
  let n = new Uint8Array(t), r = 0;
  for (let t of e)
    n.set(t, r), r += t.length;
  return n;
}, A4 = (e, t) => Object.assign(Object.create(null), e, t), j4 = (e, t, n) => {
  if (t == null || t === 0)
    return n;
  if (t === 1 / 0 || Number.isInteger(t) && Number(t) > 0)
    return t;
  throw TypeError(`${e} must be a positive integer`);
}, nr2, rr2, M4 = (e) => e.replaceAll(`\\`, `/`), ir2 = class {
  header;
  extended;
  globalExtended;
  type;
  path;
  mode;
  uid;
  gid;
  uname;
  gname;
  size;
  mtime;
  atime;
  ctime;
  linkpath;
  devmaj;
  devmin;
  dev;
  ino;
  nlink;
  absolute;
  ignore;
  invalid = false;
  unsupported = false;
  constructor(e, t, n, r = false) {
    if (!e.path)
      throw Error(`no path provided for tar.ReadEntry`);
    this.header = e, this.extended = t, this.globalExtended = n, this.type = e.sparse && nr2.has(e.type) ? `SparseFile` : e.type, this.ignore = !rr2.has(this.type), this.path = r ? M4(e.path) : e.path, this.mode = e.mode && e.mode & 4095, this.uid = e.uid, this.gid = e.gid, this.uname = e.uname, this.gname = e.gname, this.size = e.size ?? 0, this.mtime = e.mtime, this.atime = e.atime, this.ctime = e.ctime;
    let i = this.type === `Link` || this.type === `SymbolicLink`;
    this.linkpath = i && e.linkpath ? r ? M4(e.linkpath) : e.linkpath : undefined, this.devmaj = e.devmaj, this.devmin = e.devmin, n && this.#e(n), t && (this.#e(t), t.path != null && (this.path = r ? M4(t.path) : t.path), i && t.linkpath != null && (this.linkpath = r ? M4(t.linkpath) : t.linkpath));
  }
  #e(e) {
    e.uid != null && (this.uid = e.uid), e.gid != null && (this.gid = e.gid), e.uname != null && (this.uname = e.uname), e.gname != null && (this.gname = e.gname), e.mtime != null && (this.mtime = e.mtime), e.atime != null && (this.atime = e.atime), e.ctime != null && (this.ctime = e.ctime), e.dev != null && (this.dev = e.dev), e.ino != null && (this.ino = e.ino), e.nlink != null && (this.nlink = e.nlink);
  }
}, ar2, or2 = (e) => {
  let t = ``;
  for (let n of e)
    t += ar2.decode(n, { stream: true });
  return t + ar2.decode();
}, sr2 = () => /* @__PURE__ */ TypeError(`Body has already been consumed`), cr2, ur2 = (e, t, n, r) => (e.file && (r.file = e.file), r.code = typeof n == `object` && n.code || t, r.tarCode = t, r), dr2 = (e, t, n, r = {}) => Object.assign(typeof n == `object` ? n : /* @__PURE__ */ Error(`${t}: ${n}`), ur2(e, t, n, r)), N3 = (e, t, n, r = {}) => {
  let i = Object.hasOwn(r, `recoverable`) && r.recoverable === false;
  if (e.strict || i)
    throw dr2(e, t, n, r);
  ur2(e, t, n, r), typeof n == `object` && (r = Object.assign(n, r), n = n.message), e.onwarn?.(t, n, r);
}, ei, ti, ni, ri, ii = (e, t, n) => {
  for (let r = 0;r < n; r++)
    if (!e[t + r * 24] || !e[t + r * 24 + 12])
      return false;
  return true;
}, ai = (e) => {
  let t = e.indexOf(0);
  return m5(e, 0, t === -1 ? e.length : t);
}, oi = class {
  maxMetaEntrySize;
  position = 0;
  offset = 0;
  #e;
  #t;
  #n;
  #r = [];
  #i;
  #a = 0;
  #o;
  #s = 0;
  #c = 0;
  #l;
  #u;
  #d;
  #f = 0;
  #p = 0;
  #m = 0;
  #h;
  #g;
  #_;
  #v;
  #y;
  #b = false;
  #x;
  #S = false;
  #C = false;
  #w = 0;
  constructor(e = {}, t) {
    e = this.#e = A4(e), this.maxMetaEntrySize = e.maxMetaEntrySize || 1048576, this.#t = e.filter;
    let n = e.platform === `win32`;
    this.#n = t ?? ((e, t, r) => new ir2(e, t, r, n));
  }
  warn(e, t, n) {
    N3(this.#e, e, t, n);
  }
  push(e) {
    this.#b || this.#r.push(e);
  }
  end() {
    this.#b = true;
  }
  get bodyRemain() {
    let e = this.#i, t = this.#c;
    return t !== 2 && t !== 3 || this.#r.length || e && this.#a < e.length ? 0 : this.#m;
  }
  skipBody() {
    this.#C = this.#c === 2, this.offset += this.#m, this.#p = this.#m = 0, this.#T();
  }
  next() {
    if (this.#C)
      return this.#C = false, ei;
    for (;; ) {
      let e = this.#i, t = this.#a;
      if (!e || t === e.length) {
        if (e = this.#i = this.#r.shift(), t = this.#a = 0, !e) {
          if (!this.#b || this.#w === 2)
            return;
          let e = this.#E();
          if (e)
            return e;
        }
        continue;
      }
      let n = e.length - t, r = this.#c;
      if (r <= 1) {
        let r;
        if (this.#s === 0 && n >= 512)
          this.#a = t + 512, r = this.#D(e, t);
        else {
          let i = this.#o ??= /* @__PURE__ */ new Uint8Array(512), a = Math.min(512 - this.#s, n);
          if (i.set(e.subarray(t, t + a), this.#s), this.#a = t + a, this.#s += a, this.#s < 512)
            continue;
          this.#s = 0, r = this.#D(i, 0);
        }
        if (r)
          return r;
        continue;
      }
      let i = this.#m, a = n < i ? n : i, o = this.#p, s = a < o ? a : o;
      this.#a = t + a, this.offset += a, this.#m = i - a, this.#p = o - s;
      let c = a === i;
      if (r === 4) {
        let n = this.#d;
        n.set(e.subarray(t, t + s), this.#f), this.#f += s, c && (this.#T(), this.#j(n));
      } else if (c && this.#T(), r !== 3) {
        if (s === 0) {
          if (c)
            return ei;
        } else
          return this.#C = c, { type: `body`, data: s === e.length ? e : e.subarray(t, t + s) };
      }
    }
  }
  #T() {
    let e = this.#l;
    e && (this.position = this.offset, this.#l = undefined), !e?.invalid && !this.#S && (this.#x = true), this.#S = false, this.#c = 1;
  }
  #E() {
    let e = this.#c;
    if (e > 1) {
      let t = this.#l, n = (512 - this.#m % 512) % 512, r = this.#m + n;
      this.#l = undefined, this.#d = undefined, this.#c = 1, !t?.invalid && !this.#S && (this.#x = true), this.#S = false, this.#C = e === 2, this.warn(`TAR_BAD_ARCHIVE`, `Truncated input (needed ${r} more bytes, only ${n} available)`, { entry: t, header: this.#u });
    } else {
      if (this.#C)
        return this.#C = false, ei;
      if (this.#y)
        this.#y = undefined, this.warn(`TAR_BAD_ARCHIVE`, `Truncated input (in the extension blocks of a GNU sparse header)`, { header: this.#u });
      else
        return this.#w === 0 && (this.#w = 1, e === 0 || this.#x === false) && this.warn(`TAR_BAD_ARCHIVE`, `Unrecognized archive format`), this.#w = 2, ti;
    }
  }
  #D(e, t) {
    this.offset += 512, this.#x === undefined && (this.#x = false);
    let n = this.#y;
    if (n) {
      let r = this.#u;
      if (!e[t + 504])
        return this.#y = undefined, this.#O(r, n.ex);
      ii(e, t, 21) || this.#A(`GNU sparse extension block with an unused extent`, r);
      return;
    }
    let r = this.#h, i = this.#g, a = this.#_;
    (i !== undefined || a !== undefined) && (r = Object.assign(Object.create(null), r), r.path ??= i, r.linkpath ??= a);
    let o = new S3(e, t, r, this.#v);
    if (o.nullBlock) {
      this.#b = true, this.#i = undefined, this.#r.length = 0, this.#s = 0, this.#c = 1;
      return;
    }
    let s = o.type, c = ni.has(s);
    if (!o.cksumValid) {
      this.#k(o, `checksum failure`, false);
      return;
    }
    let l = m5(e, t + 257, t + 265);
    e[t + 345] && l.startsWith(`ustar`) && l[5] !== `\x00` && l !== `ustar  \x00` && this.#A(`prefix with an unknown ustar magic`, o);
    let u = o.size;
    u === undefined && this.#A(`invalid size`, o), (u && ri.has(s) || s === `Directory` && r?.size) && this.#A(`${s} entry with a body`, o), u && !c && s !== `GNUDumpDir` && o.path?.endsWith(`/`) && this.#A(`entry with a body and a directory name`, o);
    let d = false;
    if (e[t + 482]) {
      let n = l === `ustar  \x00`;
      s === `SparseFile` ? (n && ii(e, t + 386, 4) || this.#A(`GNU sparse extension without the GNU magic and 4 extents`, o), d = true) : n && e[t + 386] && this.#A(`GNU sparse extension in a ${s} header`, o);
    }
    if (!o.path && !c)
      d && this.#A(`path is required`, o), this.#k(o, `path is required`, true);
    else if ((s === `Link` || s === `SymbolicLink`) && !(r?.linkpath ?? o.linkpath))
      this.#k(o, `linkpath required`, true);
    else if (this.#u = o, this.#p = u, this.#m = 512 * Math.ceil(u / 512), u || (this.#x = true), c)
      u > this.maxMetaEntrySize && this.#A(`${s} entry larger than maxMetaEntrySize`, o), (s === `NextFileHasLongPath` ? i !== undefined : s === `NextFileHasLongLinkpath` ? a !== undefined : s !== `GlobalExtendedHeader` && this.#h) && this.#A(`two ${s} entries for one entry`, o), this.#h && s.startsWith(`NextFile`) && this.#A(`${s} entry after a PAX header`, o), u > 0 && (this.#d = new Uint8Array(u), this.#f = 0, this.#c = 4);
    else if (d)
      this.#y = { ex: r };
    else
      return this.#O(o, r);
  }
  #O(e, t) {
    let n = e.size;
    this.#h = this.#g = this.#_ = undefined;
    let r = this.#n(e, t, this.#v);
    return !r.ignore && this.#t && !this.#t(r.path, r) && (r.ignore = true), n ? (this.#l = r, this.#c = r.ignore ? 3 : 2) : (this.#c = 1, this.position = this.offset, this.#C = !r.ignore), { type: `entry`, entry: r };
  }
  #k(e, t, n) {
    this.#h = this.#g = this.#_ = undefined;
    let r = n ? e.size : 0;
    r && (this.#u = e, this.#p = r, this.#m = 512 * Math.ceil(r / 512), this.#c = 3, this.#S = true), this.warn(`TAR_ENTRY_INVALID`, t, { header: e });
  }
  #A(e, t) {
    throw this.#b = true, this.#i = this.#d = undefined, this.#r.length = 0, this.#s = 0, this.#c = 1, this.#w = 2, dr2(this.#e, `TAR_BAD_ARCHIVE`, e, { header: t, recoverable: false });
  }
  #j(e) {
    let t = this.#u, n = t.type;
    if (n === `NextFileHasLongPath`) {
      this.#g = ai(e);
      return;
    }
    if (n === `NextFileHasLongLinkpath`) {
      this.#_ = ai(e);
      return;
    }
    let r = n === `GlobalExtendedHeader`, i;
    try {
      i = ln2.parseBytes(e, r ? this.#v : undefined, r);
    } catch (e) {
      this.#A(e.message, t);
    }
    r ? ((i.size !== undefined || i.path !== undefined || i.linkpath !== undefined) && this.#A(`size or path in a global PAX header`, t), this.#v = i) : ((i.path !== undefined && this.#g !== undefined || i.linkpath !== undefined && this.#_ !== undefined) && this.#A(`PAX name after a GNU long name`, t), this.#h = i);
  }
}, si = 65536, ci, li = class {
  pos = 0;
  size = 0;
  #e;
  #t = si;
  constructor(e) {
    this.#e = j4(`maxReadSize`, e, 16777216);
  }
  next() {
    let e = Math.min(this.#t, this.#e, this.size - this.pos);
    return this.#t *= 2, e;
  }
  skip(e) {
    return e < 1048576 || this.pos + e > this.size ? false : (this.pos += e, this.#t = si, true);
  }
}, ea = (e, t, n) => {
  let r = new li(n);
  return Object.assign(ui(e, t, r), { [ci]: (e) => r.skip(e) });
}, na = () => {}, ra = (e) => Math.max(512, ...e.map((e) => e.headLength)), ia = (e) => {
  try {
    let t = new S3(e);
    return t.cksumValid || t.nullBlock;
  } catch {
    return false;
  }
}, P4 = (e, t, n = ``) => e.find((e) => e.detect(t)) ?? (ia(t) ? undefined : e.find((e) => e.extensions?.some((e) => n.endsWith(e)))), aa = (e) => typeof e.maxDecompressionRatio == `number` ? e.maxDecompressionRatio : 1000, F3 = (e, t) => dr2(e, `TAR_ABORT`, t, { recoverable: false }), oa = (e, t, n) => F3(e, /* @__PURE__ */ Error(`max decompression ratio exceeded: ${t.toFixed(2)} > ${n}`)), sa = () => /* @__PURE__ */ TypeError(`The body of an entry cannot be read after a later entry`), ca = class {
  parser;
  current;
  ended = false;
  constructor(e) {
    this.parser = e;
  }
  entry() {
    if (this.current = undefined, this.ended)
      return null;
    for (let e;e = this.parser.next(); ) {
      if (e.type === `end`)
        return this.ended = true, null;
      if (e.type === `entry` && !e.entry.ignore)
        return this.current = e.entry;
    }
  }
  body(e) {
    if (e !== this.current)
      throw sa();
    let t = this.parser.next();
    if (t)
      return t.type === `body` ? t.data : (this.current = undefined, null);
  }
}, la = (e, t) => {
  if (e.current)
    return;
  let n = e.parser.bodyRemain;
  n && t[ci]?.(n) && e.parser.skipBody();
}, ua = (e) => {
  if (s(e))
    return [e].values();
  if (c5(e))
    return [new Uint8Array(e)].values();
  if (l2(e) && (e = e.stream()), u5(e)) {
    let t = e.getReader();
    return { next: () => t.read(), return: () => t.cancel() };
  }
  return Symbol.asyncIterator in e ? e[Symbol.asyncIterator]() : e[Symbol.iterator]();
}, I3, R2, no2, ro2, io2, ao2 = (e) => R2.reduce((e, t) => e.split(t).join(ro2.get(t)), e), z3 = (e) => e === 47 || e === 92, so2 = (e) => e >= 65 && e <= 90 || e >= 97 && e <= 122, B3 = (e) => {
  let t = e.length, n = 0;
  if (z3(e.charCodeAt(0))) {
    if (n = 1, z3(e.charCodeAt(1))) {
      let r = 2, i = r;
      for (;r < t && !z3(e.charCodeAt(r)); )
        r++;
      if (r < t && r !== i) {
        for (i = r;r < t && z3(e.charCodeAt(r)); )
          r++;
        if (r < t && r !== i) {
          for (i = r;r < t && !z3(e.charCodeAt(r)); )
            r++;
          r === t ? n = r : r !== i && (n = r + 1);
        }
      }
    }
  } else
    so2(e.charCodeAt(0)) && e.charCodeAt(1) === 58 && (n = z3(e.charCodeAt(2)) ? 3 : 2);
  return e.slice(0, n);
}, co2 = (e) => z3(e.charCodeAt(0)) || B3(e).length === 3, lo2 = (e, t) => {
  let n = co2(t) ? t : e + `/` + t, r = B3(n);
  return r + y2(`/`, n.slice(r.length)).slice(1);
}, uo2 = (e) => {
  let t = B3(e), n = v(e.slice(t.length));
  return n === `.` ? t : t + n;
}, es2 = (e) => {
  let t = ``;
  for (let n;n = B3(e); )
    e.charAt(0) === `/` && e.slice(0, 4) !== `//?/` && (n = `/`), e = e.slice(n.length), t += n;
  return [t, e];
}, ns2 = (e) => {
  let t = e.length - 1, n = -1;
  for (;t > -1 && e.charAt(t) === `/`; )
    n = t, t--;
  return n === -1 ? e : e.slice(0, n);
}, rs2, K4 = 65536, ol, ou = (e) => e.length > 2 && e.startsWith(`./`) && e.charAt(2) !== `/` ? e.slice(2) : e, q3 = (e, t) => {
  let n = (e) => ou(ns2(e)), r = new Set(e.map(n)), i = new Set(r), a = 0;
  for (let e of r)
    a = Math.max(a, e.length);
  let o = (e) => {
    let t = n(e), o = t.charAt(0) === `/` ? `/` : `.`, s = false;
    for (let e = t.length;e > 0; e = t.lastIndexOf(`/`, e - 1)) {
      if (e > a)
        continue;
      let n = t.slice(0, e);
      if (n !== o && r.has(n) && (s = true, i.delete(n), !i.size))
        break;
    }
    return s;
  };
  return [(e, n) => {
    let r = !t || t(e, n);
    return o(e) && r;
  }, (e) => {
    for (let t of i)
      N3(e, `TAR_ENTRY_ERROR`, `${t}: not found in archive`, { path: t });
  }];
}, rd, id, ad = (e) => {
  let t = e.mode | 448, { uid: n, gid: r } = e;
  return { mode: t, needChmod: (t & e.umask) !== 0, owner: typeof n == `number` && typeof r == `number` && (n !== e.processUid || r !== e.processGid) ? { uid: n, gid: r } : undefined };
}, od = (e, t) => e.endsWith(`/`) ? e + t : e + `/` + t, sd = (e, t) => {
  let n = e.replaceAll(`\\`, `/`), r = [t];
  for (let e = t.length;!n.endsWith(t.slice(0, e)); ) {
    if ((e = t.lastIndexOf(`/`, e - 1)) <= 0)
      return [t];
    r.push(t.slice(0, e));
  }
  return r;
}, cd = async (e, t, n) => {
  let { mode: r, needChmod: i, owner: a } = ad(n), { cwd: o } = n, s = [];
  if (t === o) {
    let n = `ENOTDIR`;
    if (!await e.stat(t).then((e) => e.isDirectory(), (e) => (n = e?.code || n, false)))
      throw new rd(t, n);
  } else if (n.preserve) {
    let n = await e.mkdir(t, { mode: r, recursive: true });
    n && (s = sd(n, t));
  } else {
    let i = b5(o, t).split(`/`), a = o;
    for (let t = 0;t < i.length; t++)
      if (a = od(a, i[t]), !(await e.lstat(a).catch(() => {
        return;
      }))?.isDirectory()) {
        try {
          await e.mkdir(a, { mode: r });
        } catch (o) {
          let s = await e.lstat(a).catch((e) => {
            if (!n.unlink)
              throw e;
          });
          if (s?.isDirectory())
            continue;
          if (s && !n.unlink)
            throw s.isSymbolicLink() ? new id(a, a + `/` + i.slice(t + 1).join(`/`)) : o;
          try {
            s && await e.unlink(a).catch((e) => {
              if (e?.code !== `ENOENT`)
                throw e;
            }), await e.mkdir(a, { mode: r });
          } catch (t) {
            if ((await e.lstat(a).catch(() => {
              return;
            }))?.isDirectory())
              continue;
            throw t;
          }
        }
        s.push(a);
      }
  }
  if (a)
    for (let t of s)
      await e.lchown(t, a.uid, a.gid);
  i && await e.chmod(t, r);
}, ud, dd = 1e4, J3, ef = (e) => {
  if (e.length > 256)
    return e.normalize(`NFD`).toLocaleLowerCase(`en`).toLocaleUpperCase(`en`);
  J3.has(e) ? J3.delete(e) : ud[e] = e.normalize(`NFD`).toLocaleLowerCase(`en`).toLocaleUpperCase(`en`), J3.add(e);
  let t = ud[e], n = J3.size - dd;
  if (n > dd / 10) {
    for (let e of J3)
      if (J3.delete(e), delete ud[e], --n <= 0)
        break;
  }
  return t;
}, tf = class {
  #e = { queue: [], name: `` };
  #t = /* @__PURE__ */ new Map;
  #n = /* @__PURE__ */ new Set;
  #r;
  constructor(e = false) {
    this.#r = e;
  }
  reserve(e, t) {
    return new Promise((n, r) => {
      let i = () => {
        t().then(() => {
          this.#o(i), n();
        }, (e) => {
          this.#o(i), r(e);
        });
      };
      this.#i(e, i);
    });
  }
  #i(e, t) {
    let n = this.#e, r = /* @__PURE__ */ new Set, i = /* @__PURE__ */ new Set;
    for (let t of this.#r ? [`win32 parallelization disabled`] : e) {
      let e = this.#r ? t : ns2(ce3(ef(t))), a = n;
      for (let t of e === `.` ? [] : e.split(`/`)) {
        i.add(a);
        let e = a.kids ??= /* @__PURE__ */ new Map, n = e.get(t);
        n || e.set(t, n = { queue: [], name: t, up: a }), a = n;
      }
      r.add(a);
    }
    for (let e of r)
      i.delete(e);
    this.#t.set(t, { dirs: i, paths: r });
    for (let e of r)
      e.queue.push(t);
    for (let { queue: e } of i) {
      let n = e[e.length - 1];
      n instanceof Set ? n.add(t) : e.push(/* @__PURE__ */ new Set([t]));
    }
    this.#a(t);
  }
  #a(e) {
    let { paths: t, dirs: n } = this.#t.get(e);
    for (let n of t)
      if (n.queue[0] !== e)
        return;
    for (let { queue: t } of n) {
      let n = t[0];
      if (!(n instanceof Set) || !n.has(e))
        return;
    }
    this.#n.add(e), e();
  }
  #o(e) {
    let { paths: t, dirs: n } = this.#t.get(e), r = /* @__PURE__ */ new Set;
    for (let { queue: e } of t) {
      e.shift();
      let t = e[0];
      if (typeof t == `function`)
        r.add(t);
      else if (t)
        for (let e of t)
          r.add(e);
    }
    for (let { queue: t } of n) {
      let n = t[0];
      n.size > 1 ? n.delete(e) : (t.shift(), t.length && r.add(t[0]));
    }
    for (let e of t)
      for (;e.up && !e.queue.length && !e.kids?.size; )
        e.up.kids?.delete(e.name), e = e.up;
    this.#n.delete(e), this.#t.delete(e);
    for (let e of r)
      this.#a(e);
  }
}, nf = (e, t) => {
  if (!e)
    return () => `w`;
  let { O_CREAT: n, O_TRUNC: r, O_WRONLY: i, O_NOFOLLOW: a, UV_FS_O_FILEMAP: o } = e, s = r | n | i;
  if (!t) {
    let e = typeof a == `number` ? a | s : `w`;
    return () => e;
  }
  if (!o)
    return () => `w`;
  let c = o | s;
  return (e) => e < 524288 ? c : `w`;
}, rf = (e, t) => {
  let n = nf(e, t), r = e?.O_EXCL;
  return (e) => {
    let i = n(e);
    return !t && r && typeof i == `number` ? i | r : undefined;
  };
}, af = 32768, Y4, X3, of, sf = (e, t, n) => e === undefined ? t !== undefined && t === t >>> 0 ? t : n : e, cf = (e) => {
  if (e?.code !== `EEXIST`)
    throw e;
}, lf = class {
  opt;
  cwd;
  win32;
  strip;
  maxDepth;
  preservePaths;
  unlink;
  keep;
  newer;
  noMtime;
  chmod;
  uid;
  gid;
  preserveOwner;
  forceChown;
  processUid;
  processGid;
  processUmask;
  umask;
  dmode;
  fmode;
  writeFlag;
  newFileFlag;
  resolve;
  dirname;
  fatal;
  constructor(e) {
    let t = this.opt = A4(e), n = this.win32 = t.platform === `win32`;
    if (this.resolve = n ? lo2 : y2, this.dirname = n ? uo2 : v, typeof t.cwd != `string`)
      throw TypeError(`cwd is required`);
    let r = n ? t.cwd.replaceAll(`\\`, `/`) : t.cwd;
    if (!(n ? co2 : ue3)(r))
      throw TypeError(`cwd must be an absolute path`);
    if (this.cwd = this.resolve(r, ``), typeof t.uid == `number` || typeof t.gid == `number`) {
      if (typeof t.uid != `number` || typeof t.gid != `number`)
        throw TypeError(`cannot set owner without number uid and gid`);
      if (t.uid !== t.uid >>> 0 || t.gid !== t.gid >>> 0)
        throw TypeError(`uid and gid must be unsigned 32-bit integers`);
      if (t.preserveOwner)
        throw TypeError(`cannot preserve owner in archive and also set owner explicitly`);
      this.uid = t.uid, this.gid = t.gid;
    }
    this.processUid = t.processUid, this.processGid = t.processGid, this.preserveOwner = t.preserveOwner === undefined && typeof t.uid != `number` ? t.processUid === 0 : !!t.preserveOwner, this.forceChown = t.forceChown === true, this.maxDepth = typeof t.maxDepth == `number` ? t.maxDepth : 1024, this.strip = Number(t.strip) || 0, this.preservePaths = !!t.preservePaths, this.unlink = !!t.unlink, this.keep = !!t.keep, this.newer = !!t.newer, this.noMtime = !!t.noMtime, this.chmod = !!t.chmod, this.processUmask = this.chmod ? typeof t.processUmask == `number` ? t.processUmask : 18 : 0, this.umask = typeof t.umask == `number` ? t.umask : this.processUmask, this.dmode = t.dmode || 511 & ~this.umask, this.fmode = t.fmode || 438 & ~this.umask, this.writeFlag = nf(t.fs.constants, n), this.newFileFlag = rf(t.fs.constants, n);
  }
  warn(e, t, n = {}) {
    (e === `TAR_BAD_ARCHIVE` || e === `TAR_ABORT`) && (n.recoverable = false), n.cwd = this.cwd, N3(this.opt, e, t, n);
  }
  readerOptions() {
    return A4(this.opt, { strict: false, onwarn: (e, t, n) => this.warn(e, t, n) });
  }
  entryError(e, t) {
    if (this.fatal?.error === e || e?.name === `CwdError`)
      throw e;
    this.warn(`TAR_ENTRY_ERROR`, e, { entry: t });
  }
  fail(e) {
    return this.fatal ??= { error: e }, e;
  }
  #e(e, t) {
    let n = e[t];
    if (!n || this.preservePaths)
      return true;
    let [r, i] = es2(n), a = i.replaceAll(`\\`, `/`).split(`/`);
    if (a.includes(`..`)) {
      if (t === `path` || e.type === `Link`)
        return this.warn(`TAR_ENTRY_ERROR`, `${t} contains '..'`, { entry: e, [t]: n }), false;
      let r = (e) => {
        let t = e.findIndex((e) => e !== `..` && e !== `.` && e !== ``);
        return t !== -1 && e.includes(`..`, t);
      };
      if (r(a) || r(i.split(`/`)))
        return this.warn(`TAR_ENTRY_ERROR`, `${t} contains '..' after a path portion`, { entry: e, [t]: n }), false;
      let o = v(_3(e.path)), s = _3(ce3(o, a.join(`/`)));
      if (s.startsWith(`../`) || s === `..`)
        return this.warn(`TAR_ENTRY_ERROR`, `${t} escapes extraction directory`, { entry: e, [t]: n }), false;
    }
    return r && (e[t] = i, this.warn(`TAR_ENTRY_INFO`, `stripping ${r} from absolute ${t}`, { entry: e, [t]: n })), true;
  }
  check(e) {
    let t = e.path, n = t.split(`/`);
    if (this.strip) {
      if (n.length < this.strip)
        return false;
      if (e.type === `Link`) {
        let t = String(e.linkpath).split(`/`);
        if (t.length < this.strip)
          return false;
        e.linkpath = t.slice(this.strip).join(`/`);
      }
      if (n.splice(0, this.strip), n.every((e) => e === ``))
        return false;
      e.path = n.join(`/`);
    }
    let { maxDepth: r } = this;
    if (isFinite(r) && n.length > r)
      return this.warn(`TAR_ENTRY_ERROR`, `path excessively deep`, { entry: e, path: t, depth: n.length, maxDepth: r }), false;
    let { linkpath: i } = e;
    if (i && isFinite(r) && i.split(`/`).length > r)
      return this.warn(`TAR_ENTRY_ERROR`, `linkpath excessively deep`, { entry: e, path: t, linkpath: i, maxDepth: r }), false;
    for (let n of [`path`, `linkpath`]) {
      let { length: r } = e[n] ?? ``;
      if (r > af)
        return this.warn(`TAR_ENTRY_ERROR`, `${n} excessively long`, { entry: e, path: t, length: r, maxLength: af }), false;
    }
    if (!this.#e(e, `path`) || !this.#e(e, `linkpath`))
      return false;
    let { cwd: a } = this, o = this.resolve(a, e.path);
    if (!this.preservePaths && o !== a && !o.startsWith(a.endsWith(`/`) ? a : a + `/`))
      return this.warn(`TAR_ENTRY_ERROR`, `path escaped extraction target`, { entry: e, path: e.path, resolvedPath: o, cwd: a }), false;
    if (o === a && !X3.has(e.type))
      return false;
    if (this.win32) {
      let t = B3(o);
      o = t + ao2(o.slice(t.length));
      let n = B3(e.path);
      e.path = n + ao2(e.path.slice(n.length));
    }
    if (e.absolute = o, typeof e.mode == `number` && (e.mode &= 511), X3.has(e.type))
      e.mode && (e.mode |= 448);
    else if (!Y4.has(e.type) && !of.has(e.type))
      return e.unsupported = true, this.warn(`TAR_ENTRY_UNSUPPORTED`, `unsupported entry type: ${e.type}`, { entry: e }), false;
    return true;
  }
  reservedPaths(e) {
    let { path: t, linkpath: n } = e, { cwd: r } = this, i = this.resolve(r, t);
    return n ? [i, this.resolve(e.type === `SymbolicLink` ? this.dirname(i) : r, n)] : [i];
  }
  mkdirOptions(e) {
    return { uid: this.uid, gid: this.gid, processUid: this.processUid, processGid: this.processGid, umask: this.processUmask, preserve: this.preservePaths, unlink: this.unlink, cwd: this.cwd, mode: e };
  }
  owner(e) {
    let t = this.forceChown || this.preserveOwner && (typeof e.uid == `number` && e.uid !== this.processUid || typeof e.gid == `number` && e.gid !== this.processGid) || typeof this.uid == `number` && this.uid !== this.processUid || typeof this.gid == `number` && this.gid !== this.processGid, n = sf(this.uid, e.uid, this.processUid), r = sf(this.gid, e.gid, this.processGid);
    return t && typeof n == `number` && typeof r == `number` ? { uid: n, gid: r } : undefined;
  }
  times(e) {
    return e.mtime && !this.noMtime ? { atime: e.atime || /* @__PURE__ */ new Date, mtime: e.mtime } : undefined;
  }
  skip(e, t) {
    return this.keep || this.newer && t.mtime > (e.mtime ?? t.mtime);
  }
  isReusable(e, t) {
    return e.type === `File` && !this.unlink && t.isFile() && t.nlink <= 1 && !this.win32;
  }
  linkParts(e, t) {
    let n = String(e.linkpath);
    return e.type === `Link` ? n.split(`/`) : b5(this.cwd, this.resolve(this.dirname(t), n)).split(`/`);
  }
  parentParts(e) {
    let { cwd: t } = this, n = e === t ? t : this.dirname(e);
    return n === t ? [] : b5(t, n).split(`/`);
  }
  symlinkError(e, t) {
    return new id(e, this.resolve(this.cwd, t.join(`/`)));
  }
}, uf = (e) => e + `.DELETE.` + Array.from(crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16)), (e) => e.toString(16).padStart(2, `0`)).join(``), df, ep = (e, t) => {
  if (typeof e != `number` || e >= t.length)
    return t.length;
  if (e > 0)
    return e;
  throw tp();
}, tp = () => Object.assign(/* @__PURE__ */ Error(`write made no progress`), { code: `EIO` }), np = async (e, t) => {
  let n = 0;
  if (t.length > 1 && e.writev) {
    let r = (await e.writev(t))?.bytesWritten;
    if (!(n = typeof r == `number` && r >= 0 ? r : 1 / 0))
      throw tp();
  }
  for (let r of t)
    n >= r.length ? n -= r.length : (await rp(e, n ? r.subarray(n) : r), n = 0);
}, rp = async (e, t) => {
  for (;; ) {
    let n = await e.write(t), r = ep(n?.bytesWritten, t);
    if (r === t.length)
      return;
    t = t.subarray(r);
  }
}, ap = () => /* @__PURE__ */ TypeError(`extract needs input or file`), op = async (e, t) => {
  let n = O3(e), r = n.input ?? (n.file ? ea(n.fs, n.file, n.maxReadSize) : undefined);
  if (!r)
    throw ap();
  let [i, a] = t?.length ? q3(t, n.filter) : [];
  i && (n.filter = i), await new df(n).extract(r), a?.(n);
}, lm = 65536, um = (e, t = false, n) => {
  let r, i, a = false, o = false, s, c, l = t ? new Uint8Array(lm) : undefined, u = 0, d = (t) => new Promise((n) => {
    s = n, e.write(t, () => n());
  }), f = async (e) => {
    u && await d(e.subarray(0, u)), u = 0;
  }, p = () => {
    o = true, s?.(), c?.();
  }, m = () => {
    p(), e.destroy();
  };
  return e.pause(), e.on(`data`, (t) => {
    o || (n?.(t), n = undefined, a = false, e.pause(), r.enqueue(t));
  }), e.on(`end`, () => {
    o || r.close();
  }), e.on(`error`, (e) => {
    r.error(e), i.error(e), p();
  }), e.on(`close`, p), { readable: new ReadableStream({ start: (e) => {
    r = e;
  }, pull: () => {
    a = true, c?.(), e.resume();
  }, cancel: (e) => {
    i.error(e), m();
  } }, { highWaterMark: 0 }), writable: new WritableStream({ start: (e) => {
    i = e;
    let { signal: t } = e;
    t.addEventListener(`abort`, () => {
      r.error(t.reason), m();
    });
  }, write: async (e) => {
    l ? (u + e.length > lm && await f(l), e.length > lm ? await d(e) : (l.set(e, u), u += e.length)) : await d(e), !a && !o && await new Promise((e) => c = e);
  }, close: async () => {
    l && await f(l), await new Promise((t) => {
      s = t, e.end();
    });
  } }) };
}, dm = (e) => e >= r3.MAX_LENGTH ? {} : { maxOutputLength: Math.max(1, Math.floor(e)) }, eh = (e, t, n, r, i) => ({ ...e, decompress: () => um(n({ chunkSize: 262144 })), compress: (e) => um(t(e), true), decompressSync: (e, { maxOutputLength: t }) => {
  try {
    return i(e, dm(t));
  } catch (e) {
    throw e?.code === `ERR_BUFFER_TOO_LARGE` ? Error(`max decompression ratio exceeded: the output is larger than ${t} bytes`) : e;
  }
}, compressSync: r }), th = (e) => {
  e[9] = 255;
}, nh = (e = i2) => {
  let { createBrotliCompress: t, createBrotliDecompress: n, brotliCompressSync: r, brotliDecompressSync: a, createZstdCompress: o, createZstdDecompress: s, zstdCompressSync: c, zstdDecompressSync: l } = e, u = [{ ...eh({ name: `gzip`, headLength: 2, detect: (e) => e[0] === 31 && e[1] === 139 }, e.createGzip, e.createGunzip, e.gzipSync, e.gunzipSync), compress: ({ portable: t, ...n } = {}) => um(e.createGzip(n), true, t ? th : undefined), compressSync: (t, { portable: n, ...r } = {}) => {
    let i = e.gzipSync(t, r);
    return n && th(i), i;
  } }];
  return t && n && r && a && u.push(eh({ name: `brotli`, headLength: 0, detect: () => false, extensions: [`.tar.br`, `.tbr`] }, t, n, r, a)), o && s && c && l && u.push(eh({ name: `zstd`, headLength: 4, detect: (e) => e[0] === 40 && e[1] === 181 && e[2] === 47 && e[3] === 253 }, o, s, c, l)), u;
}, Z4, rh, ih, $3 = (e, t, r) => {
  let i = O3(e);
  return i.fs ??= t, i.platform ??= rh, i.codecs = [...i.codecs ?? [], ...ih], r && (i.cwd = n2(i.cwd ?? ``), i.processUid ??= process.getuid?.(), i.processGid ??= process.getgid?.(), i.processUname ??= process.env.USER, i.chmod && (i.processUmask ??= process.umask())), i;
}, lh = (e, t) => op($3(e, Z4, true), t);
var init_index_min = __esm(() => {
  d = new TextDecoder(`utf-8`, { ignoreBOM: true });
  f4 = new TextEncoder;
  nt2 = /* @__PURE__ */ new Map([[`0`, `File`], [``, `OldFile`], [`1`, `Link`], [`2`, `SymbolicLink`], [`3`, `CharacterDevice`], [`4`, `BlockDevice`], [`5`, `Directory`], [`6`, `FIFO`], [`7`, `ContiguousFile`], [`g`, `GlobalExtendedHeader`], [`x`, `ExtendedHeader`], [`A`, `SolarisACL`], [`D`, `GNUDumpDir`], [`I`, `Inode`], [`K`, `NextFileHasLongLinkpath`], [`L`, `NextFileHasLongPath`], [`M`, `ContinuationFile`], [`N`, `OldGnuLongPath`], [`S`, `SparseFile`], [`V`, `TapeVolumeHeader`], [`X`, `OldExtendedHeader`]]);
  rt2 = new Map(Array.from(nt2).map((e) => [e[1], e[0]]));
  nn2 = { 12: 8589934591, 8: 2097151 };
  cn2 = /^\d+$/;
  D2 = { name: `gzip`, headLength: 2, detect: (e) => e[0] === 31 && e[1] === 139, decompress: () => new DecompressionStream(`gzip`), compress: (e) => {
    let t = new CompressionStream(`gzip`);
    if (!e?.portable)
      return t;
    let n = 0;
    return { writable: t.writable, readable: t.readable.pipeThrough(new TransformStream({ transform: (e, t) => {
      n <= 9 && n + e.length > 9 && (e[9 - n] = 255), n += e.length, t.enqueue(e);
    } })) };
  } };
  tr2 = { C: `cwd`, f: `file`, z: `gzip`, P: `preservePaths`, U: `unlink`, "strip-components": `strip`, stripComponents: `strip`, "keep-newer": `newer`, keepNewer: `newer`, "keep-newer-files": `newer`, keepNewerFiles: `newer`, k: `keep`, "keep-existing": `keep`, keepExisting: `keep`, m: `noMtime`, "no-mtime": `noMtime`, p: `preserveOwner`, L: `follow`, h: `follow`, onentry: `onEntry`, onReadEntry: `onEntry` };
  nr2 = /* @__PURE__ */ new Set([`File`, `OldFile`, `ContiguousFile`]);
  rr2 = /* @__PURE__ */ new Set([`File`, `OldFile`, `Link`, `SymbolicLink`, `CharacterDevice`, `BlockDevice`, `Directory`, `FIFO`, `ContiguousFile`, `GNUDumpDir`, `SparseFile`]);
  ar2 = new TextDecoder;
  cr2 = class extends ir2 {
    #e;
    #t = false;
    #n;
    constructor(e, t, n, r, i) {
      super(e, t, n, r), this.#e = i;
    }
    get bodyUsed() {
      return this.#t;
    }
    get body() {
      if (this.#n)
        return this.#n;
      let e = false;
      return this.#n = new ReadableStream({ pull: async (t) => {
        e ||= (this.#r(), true);
        let [n] = await this.#a(1);
        n ? t.enqueue(n) : t.close();
      } }, { highWaterMark: 0 });
    }
    #r() {
      if (this.#t)
        throw sr2();
      this.#t = true;
    }
    #i(e, t = 1 / 0) {
      let n = this.#e;
      for (;n && e.length < t; ) {
        let t = n.readBody(this);
        if (t === null)
          break;
        if (t === undefined)
          return false;
        e.push(t);
      }
      return true;
    }
    async #a(e) {
      let t = [];
      for (;!this.#i(t, e); )
        await this.#e?.fill();
      return t;
    }
    async bytes() {
      this.#r();
      let e = [];
      for (;!this.#i(e); )
        await this.#e?.fill();
      return k2(e);
    }
    async arrayBuffer() {
      return (await this.bytes()).buffer;
    }
    async text() {
      return this.#r(), or2(await this.#a());
    }
    async blob() {
      return this.#r(), new Blob(await this.#a());
    }
  };
  ei = { type: `entryEnd` };
  ti = { type: `end` };
  ni = /* @__PURE__ */ new Set([`ExtendedHeader`, `OldExtendedHeader`, `GlobalExtendedHeader`, `NextFileHasLongPath`, `NextFileHasLongLinkpath`]);
  ri = /* @__PURE__ */ new Set([`Link`, `SymbolicLink`, `CharacterDevice`, `BlockDevice`, `FIFO`, `TapeVolumeHeader`]);
  ci = Symbol.for(`tar.readFile.skip`);
  I3 = class {
    parser;
    #e;
    #t;
    #n;
    #r;
    #i;
    #a;
    #o = false;
    constructor(e, t = {}) {
      t = A4(t);
      let n = t.platform === `win32`;
      this.parser = new oi(t, (e, t, r) => new cr2(e, t, r, n, this)), this.#e = new ca(this.parser), this.#t = t, this.#n = ua(e);
    }
    poll() {
      return this.#o ? null : this.#e.entry();
    }
    readBody(e) {
      return this.#e.body(e);
    }
    fill() {
      return this.#a ??= this.#s();
    }
    async #s() {
      try {
        let e = this.#r ??= await this.#c(this.#n), t = this.#i;
        this.#i = undefined, e === this.#n && la(this.#e, e);
        let n = t ? { value: t, done: false } : await e.next();
        n.done ? this.parser.end() : this.parser.push(n.value);
      } finally {
        this.#a = undefined;
      }
    }
    async #c(e) {
      let t = this.#t, n = [...t.codecs ?? [], D2], r = ra(n), i;
      for (;!i || i.length < r; ) {
        let t = await e.next();
        if (t.done)
          break;
        i = i ? k2([i, t.value]) : t.value;
      }
      let a = i && P4(n, i, t.file);
      if (!a)
        return this.#i = i, e;
      let o = 0, s = 0, { readable: c, writable: l } = a.decompress(), u = l.getWriter(), d = c.getReader(), f = false;
      (async () => {
        try {
          for (;; ) {
            if (await u.ready, f)
              return;
            let t = i ? { value: i, done: false } : await e.next();
            if (i = undefined, f)
              return;
            if (t.done)
              return await u.close();
            o += t.value.length, await u.write(t.value);
          }
        } catch (e) {
          f || await u.abort(e).catch(na);
        }
      })();
      let p = aa(t);
      return { next: async () => {
        let e = await d.read().catch((e) => {
          throw F3(t, e);
        });
        if (!e.done) {
          s += e.value.length;
          let n = s / o;
          if (n > p)
            throw oa(t, n, p);
        }
        return e;
      }, return: async () => (f = true, await d.cancel().catch(na), await u.abort().catch(na), await e.return?.(), { value: undefined, done: true }) };
    }
    async next() {
      try {
        for (;; ) {
          let e = this.poll();
          if (e)
            return { value: e, done: false };
          if (e === null)
            break;
          await this.fill();
        }
      } catch (e) {
        throw await this.return(), e;
      }
      return this.return();
    }
    async return() {
      return this.#o || (this.#o = true, this.#e.current = undefined, await (this.#r ?? this.#n).return?.()), { value: undefined, done: true };
    }
    [Symbol.asyncIterator]() {
      return this;
    }
  };
  R2 = [`|`, `<`, `>`, `?`, `:`];
  no2 = R2.map((e) => String.fromCodePoint(61440 + Number(e.codePointAt(0))));
  ro2 = new Map(R2.map((e, t) => [e, no2[t]]));
  io2 = new Map(no2.map((e, t) => [e, R2[t]]));
  rs2 = new TextEncoder;
  ol = 4 * K4;
  rd = class extends Error {
    path;
    code;
    syscall = `chdir`;
    constructor(e, t) {
      super(`${t}: Cannot cd into '${e}'`), this.path = e, this.code = t;
    }
    get name() {
      return `CwdError`;
    }
  };
  id = class extends Error {
    path;
    symlink;
    syscall = `symlink`;
    code = `TAR_SYMLINK_ERROR`;
    constructor(e, t) {
      super(`TAR_SYMLINK_ERROR: Cannot extract through symbolic link`), this.symlink = e, this.path = t;
    }
    get name() {
      return `SymlinkError`;
    }
  };
  ud = /* @__PURE__ */ Object.create(null);
  J3 = /* @__PURE__ */ new Set;
  Y4 = /* @__PURE__ */ new Set([`File`, `OldFile`, `ContiguousFile`]);
  X3 = /* @__PURE__ */ new Set([`Directory`, `GNUDumpDir`]);
  of = /* @__PURE__ */ new Set([`Link`, `SymbolicLink`]);
  df = class extends lf {
    #e;
    #t;
    #n;
    #r = 0;
    #i;
    #a = false;
    #o;
    constructor(e) {
      super(e), this.#e = this.opt.fs, this.#t = new tf(this.win32), this.#n = j4(`jobs`, this.opt.jobs, 16);
    }
    async extract(e) {
      let t = new I3(e, this.readerOptions()), { onEntry: n } = this.opt, r = !!this.opt.transform;
      try {
        for (;!this.fatal; ) {
          let e = t.poll();
          if (e === null)
            break;
          if (e === undefined) {
            await t.fill();
            continue;
          }
          if (n && await n(e), e.bodyUsed || !this.check(e))
            continue;
          let i = [], a = !r;
          if (a && Y4.has(e.type))
            for (;; ) {
              let n = t.readBody(e);
              if (n === null)
                break;
              if (n === undefined) {
                a = false;
                break;
              }
              i.push(n);
            }
          let o = this.#c(e, i, a ? undefined : t);
          for (a || await o;this.#r >= this.#n; )
            await this.#s();
        }
      } catch (e) {
        this.fail(e);
      }
      for (await t.return().catch((e) => this.fail(e));this.#r > 0; )
        await this.#s();
      if (this.fatal) {
        let { error: e } = this.fatal;
        throw e && typeof e == `object` && `tarCode` in e && Object.assign(e, { cwd: this.cwd }), e;
      }
    }
    #s() {
      return new Promise((e) => {
        this.#i = e;
      });
    }
    #c(e, t, n) {
      return this.#r++, this.#t.reserve(this.reservedPaths(e), async () => {
        try {
          this.fatal || await this.#d(e, t, n);
        } catch (t) {
          try {
            this.entryError(t, e);
          } catch (e) {
            this.fail(e);
          }
        }
        this.#r--, this.#i?.();
      });
    }
    #l(e, t) {
      return cd(this.#e, e, this.mkdirOptions(t));
    }
    #u() {
      return this.#o ??= this.#l(this.cwd, this.dmode).then(() => {
        this.#a = true;
      }, (e) => {
        throw this.#o = undefined, e;
      });
    }
    async #d(e, t, n) {
      let r = this.#e, i = e.absolute, { cwd: a } = this;
      if (this.#a || await this.#u(), i !== a) {
        let e = this.dirname(i);
        e !== a && await this.#l(e, this.dmode);
      }
      if (Y4.has(e.type)) {
        let a = this.newFileFlag(e.size), o = a === undefined ? undefined : await r.open(i, a, e.mode ?? this.fmode).catch(cf);
        if (o)
          return this.#h(e, i, t, n, o);
      }
      let o = await r.lstat(i).catch(() => {
        return;
      });
      if (!(o && this.skip(e, o))) {
        if (o && !this.isReusable(e, o) && (o.isDirectory() && X3.has(e.type) ? this.chmod && e.mode && (o.mode & 4095) !== e.mode && await r.chmod(i, e.mode) : i !== a && await (o.isDirectory() ? r.rmdir(i) : this.#f(i))), Y4.has(e.type))
          return this.#h(e, i, t, n);
        if (X3.has(e.type))
          await this.#m(e, i);
        else {
          await this.#p(this.linkParts(e, i));
          let t = String(e.linkpath);
          await (e.type === `Link` ? r.link(this.resolve(a, t), i) : r.symlink(t, i));
        }
        await this.#p(this.parentParts(i));
      }
    }
    async #f(e) {
      let t = this.#e;
      if (!this.win32)
        return t.unlink(e);
      let n = uf(e);
      await t.rename(e, n), await t.unlink(n);
    }
    async #p(e) {
      if (this.preservePaths)
        return;
      let t = this.cwd;
      for (let n of e) {
        t = this.resolve(t, n);
        let r = await this.#e.lstat(t).catch(() => {
          return;
        });
        if (!r)
          return;
        if (r.isSymbolicLink())
          throw this.symlinkError(t, e);
      }
    }
    async #m(e, t) {
      let n = this.#e;
      await this.#l(t, e.mode ?? this.dmode);
      let r = this.times(e);
      r && await n.lutimes(t, r.atime, r.mtime).catch(() => {});
      let i = this.owner(e);
      i && await n.lchown(t, i.uid, i.gid).catch(() => {});
    }
    async #h(e, t, n, r, i) {
      let a = this.#e, o = i ?? await a.open(t, this.writeFlag(e.size), e.mode ?? this.fmode);
      try {
        if (await this.#p(this.parentParts(t)), r)
          await this.#g(e, n, r, o);
        else
          for (let e of n)
            await rp(o, e);
        let i = this.times(e);
        if (i) {
          let { atime: e, mtime: n } = i;
          await o.utimes(e, n).catch(async (r) => {
            await a.utimes(t, e, n).catch(() => {
              throw r;
            });
          });
        }
        let s = this.owner(e);
        if (s) {
          let { uid: e, gid: n } = s;
          await o.chown(e, n).catch(async (r) => {
            await a.chown(t, e, n).catch(() => {
              throw r;
            });
          });
        }
      } catch (e) {
        throw await o.close().catch(() => {}), e;
      }
      await o.close();
    }
    async #g(e, t, n, r) {
      let i = 0, a = async () => {
        if (i < t.length)
          return t[i++];
        try {
          for (;; ) {
            let t = n.readBody(e);
            if (t !== undefined)
              return t;
            await n.fill();
          }
        } catch (e) {
          throw this.fail(e);
        }
      }, o = this.opt.transform?.(e);
      if (!o) {
        let e, t, n, i = [], o = 0;
        for (;; ) {
          let s = await a().catch((e) => (n = { error: e }, null));
          if (!(s && (i.push(s), (o += s.length) < 262144 && i.length < 64))) {
            if (await e, t || (e = np(r, i).then(() => {}, (e) => {
              t = { error: e };
            }), !s))
              break;
            i = [], o = 0;
          }
        }
        if (await e, n)
          throw n.error;
        if (t)
          throw t.error;
        return;
      }
      let s = o.writable.getWriter(), c = o.readable.getReader(), l, u = async (e) => {
        l ??= { error: e }, await c.cancel(e).catch(() => {}), await s.abort(e).catch(() => {});
      }, d = (async () => {
        try {
          for (let e;e = await a(); )
            await s.write(e);
          await s.close();
        } catch (e) {
          await u(e);
        }
      })();
      try {
        for (;; ) {
          let { done: e, value: t } = await c.read();
          if (e)
            break;
          await rp(r, t);
        }
      } catch (e) {
        await u(e);
      }
      if (await d, l)
        throw l.error;
    }
  };
  Z4 = t2;
  rh = process.platform === `win32` ? `win32` : `posix`;
  ih = nh();
});

// packages/skills-manager/src/runner/skills-runner.ts
import { createHash as createHash4 } from "crypto";
import { lstatSync as lstatSync4, readdirSync as readdirSync3, readFileSync as readFileSync2, readlinkSync } from "fs";
import { basename as basename4, join as join12, resolve as resolve10 } from "path";

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/index.mjs
init_discovery();

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/prompts.mjs
init_rolldown_runtime();
import { AsyncLocalStorage as AsyncLocalStorage2 } from "async_hooks";

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/libs/@clack/prompts.mjs
init_rolldown_runtime();

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/libs/@clack/core.mjs
import { styleText } from "util";
import { stdin, stdout } from "process";
import f__default, * as f$1 from "readline";
import { ReadStream } from "tty";
var getCodePointsLength = /* @__PURE__ */ (() => {
  const SURROGATE_PAIR_RE = /[\uD800-\uDBFF][\uDC00-\uDFFF]/g;
  return (input) => {
    let surrogatePairsNr = 0;
    SURROGATE_PAIR_RE.lastIndex = 0;
    while (SURROGATE_PAIR_RE.test(input))
      surrogatePairsNr += 1;
    return input.length - surrogatePairsNr;
  };
})();
var isFullWidth = (x) => {
  return x === 12288 || x >= 65281 && x <= 65376 || x >= 65504 && x <= 65510;
};
var isWideNotCJKTNotEmoji = (x) => {
  return x === 8987 || x === 9001 || x >= 12272 && x <= 12287 || x >= 12289 && x <= 12350 || x >= 12441 && x <= 12543 || x >= 12549 && x <= 12591 || x >= 12593 && x <= 12686 || x >= 12688 && x <= 12771 || x >= 12783 && x <= 12830 || x >= 12832 && x <= 12871 || x >= 12880 && x <= 19903 || x >= 65040 && x <= 65049 || x >= 65072 && x <= 65106 || x >= 65108 && x <= 65126 || x >= 65128 && x <= 65131 || x >= 127488 && x <= 127490 || x >= 127504 && x <= 127547 || x >= 127552 && x <= 127560 || x >= 131072 && x <= 196605 || x >= 196608 && x <= 262141;
};
var ANSI_RE = /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]|\u001b\]8;[^;]*;.*?(?:\u0007|\u001b\u005c)/y;
var CONTROL_RE = /[\x00-\x08\x0A-\x1F\x7F-\x9F]{1,1000}/y;
var CJKT_WIDE_RE = /(?:(?![\uFF61-\uFF9F\uFF00-\uFFEF])[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Tangut}]){1,1000}/uy;
var TAB_RE = /\t{1,1000}/y;
var EMOJI_RE = /[\u{1F1E6}-\u{1F1FF}]{2}|\u{1F3F4}[\u{E0061}-\u{E007A}]{2}[\u{E0030}-\u{E0039}\u{E0061}-\u{E007A}]{1,3}\u{E007F}|(?:\p{Emoji}\uFE0F\u20E3?|\p{Emoji_Modifier_Base}\p{Emoji_Modifier}?|\p{Emoji_Presentation})(?:\u200D(?:\p{Emoji_Modifier_Base}\p{Emoji_Modifier}?|\p{Emoji_Presentation}|\p{Emoji}\uFE0F\u20E3?))*/uy;
var LATIN_RE = /(?:[\x20-\x7E\xA0-\xFF](?!\uFE0F)){1,1000}/y;
var MODIFIER_RE = /\p{M}+/gu;
var NO_TRUNCATION$1 = {
  limit: Infinity,
  ellipsis: ""
};
var getStringTruncatedWidth = (input, truncationOptions = {}, widthOptions = {}) => {
  const LIMIT = truncationOptions.limit ?? Infinity;
  const ELLIPSIS = truncationOptions.ellipsis ?? "";
  const ELLIPSIS_WIDTH = truncationOptions?.ellipsisWidth ?? (ELLIPSIS ? getStringTruncatedWidth(ELLIPSIS, NO_TRUNCATION$1, widthOptions).width : 0);
  const ANSI_WIDTH = 0;
  const CONTROL_WIDTH = widthOptions.controlWidth ?? 0;
  const TAB_WIDTH = widthOptions.tabWidth ?? 8;
  const EMOJI_WIDTH = widthOptions.emojiWidth ?? 2;
  const FULL_WIDTH_WIDTH = 2;
  const REGULAR_WIDTH = widthOptions.regularWidth ?? 1;
  const WIDE_WIDTH = widthOptions.wideWidth ?? FULL_WIDTH_WIDTH;
  const PARSE_BLOCKS = [
    [LATIN_RE, REGULAR_WIDTH],
    [ANSI_RE, ANSI_WIDTH],
    [CONTROL_RE, CONTROL_WIDTH],
    [TAB_RE, TAB_WIDTH],
    [EMOJI_RE, EMOJI_WIDTH],
    [CJKT_WIDE_RE, WIDE_WIDTH]
  ];
  let indexPrev = 0;
  let index = 0;
  let length = input.length;
  let lengthExtra = 0;
  let truncationEnabled = false;
  let truncationIndex = length;
  let truncationLimit = Math.max(0, LIMIT - ELLIPSIS_WIDTH);
  let unmatchedStart = 0;
  let unmatchedEnd = 0;
  let width = 0;
  let widthExtra = 0;
  outer:
    while (true) {
      if (unmatchedEnd > unmatchedStart || index >= length && index > indexPrev) {
        const unmatched = input.slice(unmatchedStart, unmatchedEnd) || input.slice(indexPrev, index);
        lengthExtra = 0;
        for (const char of unmatched.replaceAll(MODIFIER_RE, "")) {
          const codePoint = char.codePointAt(0) || 0;
          if (isFullWidth(codePoint))
            widthExtra = FULL_WIDTH_WIDTH;
          else if (isWideNotCJKTNotEmoji(codePoint))
            widthExtra = WIDE_WIDTH;
          else
            widthExtra = REGULAR_WIDTH;
          if (width + widthExtra > truncationLimit)
            truncationIndex = Math.min(truncationIndex, Math.max(unmatchedStart, indexPrev) + lengthExtra);
          if (width + widthExtra > LIMIT) {
            truncationEnabled = true;
            break outer;
          }
          lengthExtra += char.length;
          width += widthExtra;
        }
        unmatchedStart = unmatchedEnd = 0;
      }
      if (index >= length)
        break outer;
      for (let i = 0, l = PARSE_BLOCKS.length;i < l; i++) {
        const [BLOCK_RE, BLOCK_WIDTH] = PARSE_BLOCKS[i];
        BLOCK_RE.lastIndex = index;
        if (BLOCK_RE.test(input)) {
          lengthExtra = BLOCK_RE === CJKT_WIDE_RE ? getCodePointsLength(input.slice(index, BLOCK_RE.lastIndex)) : BLOCK_RE === EMOJI_RE ? 1 : BLOCK_RE.lastIndex - index;
          widthExtra = lengthExtra * BLOCK_WIDTH;
          if (width + widthExtra > truncationLimit)
            truncationIndex = Math.min(truncationIndex, index + Math.floor((truncationLimit - width) / BLOCK_WIDTH));
          if (width + widthExtra > LIMIT) {
            truncationEnabled = true;
            break outer;
          }
          width += widthExtra;
          unmatchedStart = indexPrev;
          unmatchedEnd = index;
          index = indexPrev = BLOCK_RE.lastIndex;
          continue outer;
        }
      }
      index += 1;
    }
  return {
    width: truncationEnabled ? truncationLimit : width,
    index: truncationEnabled ? truncationIndex : length,
    truncated: truncationEnabled,
    ellipsed: truncationEnabled && LIMIT >= ELLIPSIS_WIDTH
  };
};
var NO_TRUNCATION = {
  limit: Infinity,
  ellipsis: "",
  ellipsisWidth: 0
};
var fastStringWidth = (input, options = {}) => {
  return getStringTruncatedWidth(input, NO_TRUNCATION, options).width;
};
var ESC$1 = "\x1B";
var CSI$1 = "\x9B";
var END_CODE = 39;
var ANSI_ESCAPE_BELL = "\x07";
var ANSI_CSI = "[";
var ANSI_OSC = "]";
var ANSI_SGR_TERMINATOR = "m";
var ANSI_ESCAPE_LINK = `${ANSI_OSC}8;;`;
var GROUP_REGEX = new RegExp(`(?:\\${ANSI_CSI}(?<code>\\d+)m|\\${ANSI_ESCAPE_LINK}(?<uri>[^${ANSI_ESCAPE_BELL}]*)${ANSI_ESCAPE_BELL})`, "y");
var ESC_REGEX = new RegExp(`[${ESC$1}${CSI$1}
]`, "g");
var getClosingCode = (openingCode) => {
  if (openingCode >= 30 && openingCode <= 37)
    return 39;
  if (openingCode >= 90 && openingCode <= 97)
    return 39;
  if (openingCode >= 40 && openingCode <= 47)
    return 49;
  if (openingCode >= 100 && openingCode <= 107)
    return 49;
  if (openingCode === 1 || openingCode === 2)
    return 22;
  if (openingCode === 3)
    return 23;
  if (openingCode === 4)
    return 24;
  if (openingCode === 7)
    return 27;
  if (openingCode === 8)
    return 28;
  if (openingCode === 9)
    return 29;
  if (openingCode === 0)
    return 0;
};
var wrapAnsiCode = (code) => `${ESC$1}${ANSI_CSI}${code}${ANSI_SGR_TERMINATOR}`;
var wrapAnsiHyperlink = (url) => `${ESC$1}${ANSI_ESCAPE_LINK}${url}${ANSI_ESCAPE_BELL}`;
var segmenter = typeof Intl !== "undefined" && typeof Intl.Segmenter === "function" ? new Intl.Segmenter : undefined;
var NON_ASCII_REGEX = /\P{ASCII}/u;
var wrapWord = (rows, word, columns) => {
  const characters = (segmenter && NON_ASCII_REGEX.test(word) ? Array.from(segmenter.segment(word), (segment) => segment.segment) : word)[Symbol.iterator]();
  let isInsideEscape = false;
  let isInsideLinkEscape = false;
  let lastRow = rows.at(-1);
  let visible = lastRow === undefined ? 0 : fastStringWidth(lastRow);
  let currentCharacter = characters.next();
  let nextCharacter = characters.next();
  let rawCharacterIndex = 0;
  while (!currentCharacter.done) {
    const character = currentCharacter.value;
    const characterLength = fastStringWidth(character);
    if (visible + characterLength <= columns)
      rows[rows.length - 1] += character;
    else {
      rows.push(character);
      visible = 0;
    }
    if (character === ESC$1 || character === CSI$1) {
      isInsideEscape = true;
      isInsideLinkEscape = word.startsWith(ANSI_ESCAPE_LINK, rawCharacterIndex + 1);
    }
    if (isInsideEscape) {
      if (isInsideLinkEscape) {
        if (character === ANSI_ESCAPE_BELL) {
          isInsideEscape = false;
          isInsideLinkEscape = false;
        }
      } else if (character[0] === ANSI_SGR_TERMINATOR)
        isInsideEscape = false;
    } else {
      visible += characterLength;
      if (visible === columns && !nextCharacter.done) {
        rows.push("");
        visible = 0;
      }
    }
    currentCharacter = nextCharacter;
    nextCharacter = characters.next();
    rawCharacterIndex += character.length;
  }
  lastRow = rows.at(-1);
  if (!visible && lastRow !== undefined && lastRow.length && rows.length > 1)
    rows[rows.length - 2] += rows.pop();
};
var NON_PRINTABLE_ASCII_REGEX = /[^\x20-\x7E]/;
var stringVisibleTrimSpacesRight = (string) => {
  if (!NON_PRINTABLE_ASCII_REGEX.test(string)) {
    let end = string.length;
    while (end && string.charCodeAt(end - 1) === 32)
      end--;
    return end === string.length ? string : string.slice(0, end);
  }
  const words = string.split(" ");
  let last = words.length;
  while (last) {
    if (fastStringWidth(words[last - 1]))
      break;
    last--;
  }
  if (last === words.length)
    return string;
  return words.slice(0, last).join(" ") + words.slice(last).join("");
};
var exec = (string, columns, options = {}) => {
  if (options.trim !== false && string.trim() === "")
    return "";
  let returnValue = "";
  let escapeCode;
  let escapeUrl;
  const words = string.split(" ");
  let rows = [""];
  let rowLength = 0;
  for (let index = 0;index < words.length; index++) {
    const word = words[index];
    if (options.trim !== false) {
      const row = rows.at(-1) ?? "";
      const trimmed = row.trimStart();
      if (row.length !== trimmed.length) {
        rows[rows.length - 1] = trimmed;
        rowLength = fastStringWidth(trimmed);
      }
    }
    if (index !== 0) {
      if (rowLength >= columns && (options.wordWrap === false || options.trim === false)) {
        rows.push("");
        rowLength = 0;
      }
      if (rowLength || options.trim === false) {
        rows[rows.length - 1] += " ";
        rowLength++;
      }
    }
    const wordLength = fastStringWidth(word);
    if (options.hard && wordLength > columns) {
      const remainingColumns = columns - rowLength;
      const breaksStartingThisLine = 1 + Math.floor((wordLength - remainingColumns - 1) / columns);
      if (Math.floor((wordLength - 1) / columns) < breaksStartingThisLine)
        rows.push("");
      wrapWord(rows, word, columns);
      rowLength = fastStringWidth(rows.at(-1) ?? "");
      continue;
    }
    if (rowLength + wordLength > columns && rowLength && wordLength) {
      if (options.wordWrap === false && rowLength < columns) {
        wrapWord(rows, word, columns);
        rowLength = fastStringWidth(rows.at(-1) ?? "");
        continue;
      }
      rows.push("");
      rowLength = 0;
    }
    if (rowLength + wordLength > columns && options.wordWrap === false) {
      wrapWord(rows, word, columns);
      rowLength = fastStringWidth(rows.at(-1) ?? "");
      continue;
    }
    rows[rows.length - 1] += word;
    rowLength += wordLength;
  }
  if (options.trim !== false)
    rows = rows.map((row) => stringVisibleTrimSpacesRight(row));
  const preString = rows.join(`
`);
  const length = preString.length;
  const close = () => {
    if (escapeUrl)
      returnValue += wrapAnsiHyperlink("");
    const closingCode = escapeCode ? getClosingCode(escapeCode) : undefined;
    if (escapeCode && closingCode)
      returnValue += wrapAnsiCode(closingCode);
  };
  const reopen = () => {
    if (escapeCode && getClosingCode(escapeCode))
      returnValue += wrapAnsiCode(escapeCode);
    if (escapeUrl)
      returnValue += wrapAnsiHyperlink(escapeUrl);
  };
  let i = 0;
  while (i < length) {
    ESC_REGEX.lastIndex = i;
    const special = ESC_REGEX.exec(preString);
    if (special === null) {
      returnValue += preString.slice(i);
      break;
    }
    const index = special.index;
    if (index > i) {
      returnValue += preString.slice(i, index);
      if (preString[index] === `
`)
        close();
    }
    const character = preString[index];
    returnValue += character;
    if (character === `
`) {
      if (preString[index + 1] === `
`)
        close();
      else
        reopen();
      i = index + 1;
      continue;
    }
    let end = index;
    GROUP_REGEX.lastIndex = index + 1;
    const groupsResult = GROUP_REGEX.exec(preString);
    if (groupsResult) {
      const groups = groupsResult.groups;
      if (groups?.code !== undefined) {
        const code = Number.parseFloat(groups.code);
        escapeCode = code === END_CODE ? undefined : code;
      } else if (groups?.uri !== undefined)
        escapeUrl = groups.uri.length === 0 ? undefined : groups.uri;
      returnValue += groupsResult[0];
      end += groupsResult[0].length;
    }
    if (preString[end + 1] === `
`)
      close();
    i = end + 1;
  }
  return returnValue;
};
var CRLF_OR_LF = /\r?\n/;
function wrapAnsi(string, columns, options) {
  return String(string).normalize().split(CRLF_OR_LF).map((line) => exec(line, columns, options)).join(`
`);
}
var ESC = "\x1B";
var CSI = `${ESC}[`;
var cursor = {
  to(x, y) {
    if (y === undefined)
      return `${CSI}${x + 1}G`;
    return `${CSI}${y + 1};${x + 1}H`;
  },
  move(x, y) {
    let ret = "";
    if (x < 0)
      ret += `${CSI}${-x}D`;
    else if (x > 0)
      ret += `${CSI}${x}C`;
    if (y < 0)
      ret += `${CSI}${-y}A`;
    else if (y > 0)
      ret += `${CSI}${y}B`;
    return ret;
  },
  up: (count = 1) => count === 0 ? "" : `${CSI}${count}A`,
  down: (count = 1) => count === 0 ? "" : `${CSI}${count}B`,
  forward: (count = 1) => count === 0 ? "" : `${CSI}${count}C`,
  backward: (count = 1) => count === 0 ? "" : `${CSI}${count}D`,
  nextLine: (count = 1) => `${CSI}E`.repeat(count),
  prevLine: (count = 1) => `${CSI}F`.repeat(count),
  left: `${CSI}G`,
  hide: `${CSI}?25l`,
  show: `${CSI}?25h`,
  save: `${ESC}7`,
  restore: `${ESC}8`
};
var erase = {
  screen: `${CSI}2J`,
  up: (count = 1) => `${CSI}1J`.repeat(count),
  down: (count = 1) => `${CSI}J`.repeat(count),
  line: `${CSI}2K`,
  lineEnd: `${CSI}K`,
  lineStart: `${CSI}1K`,
  lines(count) {
    let clear = "";
    for (let i = 0;i < count; i++)
      clear += this.line + (i < count - 1 ? cursor.up() : "");
    if (count)
      clear += cursor.left;
    return clear;
  }
};
function findCursor(o, s, l) {
  if (!l.some((r) => !r.disabled))
    return o;
  const t = o + s, n = Math.max(l.length - 1, 0), e = t < 0 ? n : t > n ? 0 : t;
  return l[e]?.disabled ? findCursor(e, s < 0 ? -1 : 1, l) : e;
}
function findTextCursor(o, s, l, i) {
  const t = i.split(`
`);
  let n = 0, e = o;
  for (const r of t) {
    if (e <= r.length)
      break;
    e -= r.length + 1, n++;
  }
  for (n = Math.max(0, Math.min(t.length - 1, n + l)), e = Math.min(e, t[n].length) + s;e < 0 && n > 0; )
    n--, e += t[n].length + 1;
  for (;e > t[n].length && n < t.length - 1; )
    e -= t[n].length + 1, n++;
  e = Math.max(0, Math.min(t[n].length, e));
  let h = 0;
  for (let r = 0;r < n; r++)
    h += t[r].length + 1;
  return h + e;
}
var settings = {
  actions: /* @__PURE__ */ new Set([
    "up",
    "down",
    "left",
    "right",
    "space",
    "enter",
    "cancel"
  ]),
  aliases: /* @__PURE__ */ new Map([
    ["k", "up"],
    ["j", "down"],
    ["h", "left"],
    ["l", "right"],
    ["\x03", "cancel"],
    ["escape", "cancel"]
  ]),
  messages: {
    cancel: "Canceled",
    error: "Something went wrong"
  },
  withGuide: true,
  accessible: undefined,
  date: {
    monthNames: [...[
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December"
    ]],
    messages: {
      required: "Please enter a valid date",
      invalidMonth: "There are only 12 months in a year",
      invalidDay: (n, e) => `There are only ${n} days in ${e}`,
      afterMin: (n) => `Date must be on or after ${n.toISOString().slice(0, 10)}`,
      beforeMax: (n) => `Date must be on or before ${n.toISOString().slice(0, 10)}`
    }
  }
};
function updateSettings(n) {
  if (n.aliases !== undefined) {
    const e = n.aliases;
    for (const s in e) {
      if (!Object.hasOwn(e, s))
        continue;
      const i = e[s];
      i === undefined || !settings.actions.has(i) || settings.aliases.has(s) || settings.aliases.set(s, i);
    }
  }
  if (n.messages !== undefined) {
    const e = n.messages;
    e.cancel !== undefined && (settings.messages.cancel = e.cancel), e.error !== undefined && (settings.messages.error = e.error);
  }
  if (n.withGuide !== undefined && (settings.withGuide = n.withGuide !== false), n.accessible !== undefined && (settings.accessible = n.accessible === true), n.date !== undefined) {
    const e = n.date;
    e.monthNames !== undefined && (settings.date.monthNames = [...e.monthNames]), e.messages !== undefined && (e.messages.required !== undefined && (settings.date.messages.required = e.messages.required), e.messages.invalidMonth !== undefined && (settings.date.messages.invalidMonth = e.messages.invalidMonth), e.messages.invalidDay !== undefined && (settings.date.messages.invalidDay = e.messages.invalidDay), e.messages.afterMin !== undefined && (settings.date.messages.afterMin = e.messages.afterMin), e.messages.beforeMax !== undefined && (settings.date.messages.beforeMax = e.messages.beforeMax));
  }
}
function isAccessible(n) {
  if (n !== undefined)
    return n;
  if (settings.accessible !== undefined)
    return settings.accessible;
  const e = process.env.ACCESSIBLE;
  return e !== undefined && e !== "" && e !== "0" && e !== "false";
}
function isActionKey(n, e) {
  if (typeof n == "string")
    return settings.aliases.get(n) === e;
  for (const s of n)
    if (s !== undefined && isActionKey(s, e))
      return true;
  return false;
}
function diffLines(i, s) {
  if (i === s)
    return;
  const e = i.split(`
`), t = s.split(`
`), r = Math.max(e.length, t.length), f = [];
  for (let n = 0;n < r; n++)
    e[n] !== t[n] && f.push(n);
  return {
    lines: f,
    numLinesBefore: e.length,
    numLinesAfter: t.length,
    numLines: r
  };
}
var R = globalThis.process.platform.startsWith("win");
var CANCEL_SYMBOL = /* @__PURE__ */ Symbol("clack:cancel");
function isCancel(e) {
  return e === CANCEL_SYMBOL;
}
function setRawMode(e, r) {
  const o = e;
  o.isTTY && o.setRawMode(r);
}
function block({ input: e = stdin, output: r = stdout, overwrite: o = true, hideCursor: n = true } = {}) {
  const s = f$1.createInterface({
    input: e,
    output: r,
    prompt: "",
    tabSize: 1
  });
  f$1.emitKeypressEvents(e, s), e instanceof ReadStream && e.isTTY && e.setRawMode(true);
  const t = (l, { name: i, sequence: p }) => {
    if (isActionKey([
      String(l),
      i,
      p
    ], "cancel")) {
      n && r.write(cursor.show), process.exit(0);
      return;
    }
    if (!o)
      return;
    const c = i === "return" ? 0 : -1, a = i === "return" ? -1 : 0;
    f$1.moveCursor(r, c, a, () => {
      f$1.clearLine(r, 1, () => {
        e.once("keypress", t);
      });
    });
  };
  return n && r.write(cursor.hide), e.once("keypress", t), () => {
    e.off("keypress", t), n && r.write(cursor.show), e instanceof ReadStream && e.isTTY && !R && e.setRawMode(false), s.terminal = false, s.close();
  };
}
var getColumns = (e) => "columns" in e && typeof e.columns == "number" ? e.columns : 80;
var getRows = (e) => "rows" in e && typeof e.rows == "number" ? e.rows : 20;
function wrapTextWithPrefix(e, r, o, n = o, s = o, t) {
  return wrapAnsi(r, getColumns(e ?? stdout) - fastStringWidth(o), {
    hard: true,
    trim: false
  }).split(`
`).map((c, a, g) => {
    const m = t ? t(c, a) : c;
    return a === 0 ? `${n}${m}` : a === g.length - 1 ? `${s}${m}` : `${o}${m}`;
  }).join(`
`);
}
function runValidation(e, a) {
  if ("~standard" in e) {
    const n = e["~standard"].validate(a);
    return n instanceof Promise ? n.then((r) => r.issues?.at(0)?.message) : n.issues?.at(0)?.message;
  }
  return e(a);
}
var C$1 = class C {
  input;
  output;
  _abortSignal;
  rl;
  opts;
  _render;
  _track = false;
  _prevFrame = "";
  _subscribers = /* @__PURE__ */ new Map;
  _cursor = 0;
  state = "initial";
  error = "";
  value;
  userInput = "";
  get accessible() {
    return isAccessible(this.opts.accessible);
  }
  constructor(t, e = true) {
    const { input: i = stdin, output: s = stdout, render: r, signal: n, ...o } = t;
    this.opts = o, this.onKeypress = this.onKeypress.bind(this), this.close = this.close.bind(this), this.render = this.render.bind(this), this._render = r.bind(this), this._track = e, this._abortSignal = n, this.input = i, this.output = s;
  }
  unsubscribe() {
    this._subscribers.clear();
  }
  setSubscriber(t, e) {
    const i = this._subscribers.get(t) ?? [];
    i.push(e), this._subscribers.set(t, i);
  }
  on(t, e) {
    this.setSubscriber(t, { cb: e });
  }
  once(t, e) {
    this.setSubscriber(t, {
      cb: e,
      once: true
    });
  }
  emit(t, ...e) {
    const i = this._subscribers.get(t) ?? [], s = [];
    for (const r of i)
      r.cb(...e), r.once && s.push(() => i.splice(i.indexOf(r), 1));
    for (const r of s)
      r();
  }
  prompt() {
    return new Promise((t) => {
      if (this._abortSignal) {
        if (this._abortSignal.aborted)
          return this.state = "cancel", this.close(), t(CANCEL_SYMBOL);
        this._abortSignal.addEventListener("abort", () => {
          this.state = "cancel", this.close();
        }, { once: true });
      }
      this.rl = f__default.createInterface({
        input: this.input,
        tabSize: 2,
        prompt: "",
        escapeCodeTimeout: 50,
        terminal: true
      }), this.rl.prompt(), this.opts.initialUserInput !== undefined && this._setUserInput(this.opts.initialUserInput, true), this.input.on("keypress", this.onKeypress), setRawMode(this.input, true), this.output.on("resize", this.render), this.render(), this.once("submit", () => {
        this.output.write(cursor.show), this.output.off("resize", this.render), setRawMode(this.input, false), t(this.value);
      }), this.once("cancel", () => {
        this.output.write(cursor.show), this.output.off("resize", this.render), setRawMode(this.input, false), t(CANCEL_SYMBOL);
      });
    });
  }
  _isActionKey(t, e) {
    return t === "\t";
  }
  _shouldSubmit(t, e) {
    return true;
  }
  _setValue(t) {
    this.value = t, this.emit("value", this.value);
  }
  _setUserInput(t, e) {
    this.userInput = t ?? "", this.emit("userInput", this.userInput), e && this._track && this.rl && (this.rl.write(this.userInput), this._cursor = this.rl.cursor);
  }
  _clearUserInput() {
    this.rl?.write(null, {
      ctrl: true,
      name: "u"
    }), this._setUserInput("");
  }
  async onKeypress(t, e) {
    if (this.state !== "validating") {
      if (this._track && e.name !== "return" && (e.name && this._isActionKey(t, e) && this.rl?.write(null, {
        ctrl: true,
        name: "h"
      }), this._cursor = this.rl?.cursor ?? 0, this._setUserInput(this.rl?.line)), this.state === "error" && (this.state = "active"), e?.name && (!this._track && settings.aliases.has(e.name) && this.emit("cursor", settings.aliases.get(e.name)), settings.actions.has(e.name) && this.emit("cursor", e.name)), t && (t.toLowerCase() === "y" || t.toLowerCase() === "n") && this.emit("confirm", t.toLowerCase() === "y"), this.emit("key", t, e), e?.name === "return" && this._shouldSubmit(t, e)) {
        if (this.opts.validate) {
          const i = runValidation(this.opts.validate, this.value);
          let s;
          i instanceof Promise ? (this.state = "validating", this.render(), s = await i) : s = i, s && (this.error = s instanceof Error ? s.message : s, this.state = "error", this.rl?.write(this.userInput));
        }
        this.state !== "error" && (this.state = "submit");
      }
      isActionKey([
        t,
        e?.name,
        e?.sequence
      ], "cancel") && (this.state = "cancel"), (this.state === "submit" || this.state === "cancel") && this.emit("finalize"), this.render(), (this.state === "submit" || this.state === "cancel") && this.close();
    }
  }
  close() {
    this.input.unpipe(), this.input.removeListener("keypress", this.onKeypress), this.output.write(`
`), setRawMode(this.input, false), this.rl?.close(), this.rl = undefined, this.emit(`${this.state}`, this.value), this.unsubscribe();
  }
  restoreCursor() {
    const t = wrapAnsi(this._prevFrame, getColumns(this.output), {
      hard: true,
      trim: false
    }).split(`
`).length - 1;
    this.output.write(cursor.move(-999, t * -1));
  }
  render() {
    const t = wrapAnsi(this._render(this) ?? "", getColumns(this.output), {
      hard: true,
      trim: false
    });
    if (t !== this._prevFrame) {
      if (this.state === "initial")
        this.output.write(cursor.hide);
      else {
        const e = diffLines(this._prevFrame, t), i = getRows(this.output);
        if (this.restoreCursor(), e) {
          const s = Math.max(0, e.numLinesAfter - i), r = Math.max(0, e.numLinesBefore - i);
          let n = e.lines.find((o) => o >= s);
          if (n === undefined) {
            this._prevFrame = t;
            return;
          }
          if (e.lines.length === 1) {
            this.output.write(cursor.move(0, n - r)), this.output.write(erase.lines(1));
            const o = t.split(`
`);
            this.output.write(o[n]), this._prevFrame = t, this.output.write(cursor.move(0, o.length - n - 1));
            return;
          } else if (e.lines.length > 1) {
            if (s < r)
              n = s;
            else {
              const h = n - r;
              h > 0 && this.output.write(cursor.move(0, h));
            }
            this.output.write(erase.down());
            const m = t.split(`
`).slice(n);
            this.output.write(m.join(`
`)), this._prevFrame = t;
            return;
          }
        }
        this.output.write(erase.down());
      }
      this.output.write(t), this.state === "initial" && (this.state = "active"), this._prevFrame = t;
    }
  }
};
function p$1(l, e) {
  if (l === undefined || e.length === 0)
    return 0;
  const i = e.findIndex((s) => s.value === l);
  return i !== -1 ? i : 0;
}
function m(l, e) {
  return (e.label ?? String(e.value)).toLowerCase().includes(l.toLowerCase());
}
function g(l, e) {
  if (e)
    return l ? e : e[0];
}
var T$1 = class T extends C$1 {
  filteredOptions;
  multiple;
  isNavigating = false;
  selectedValues = [];
  focusedValue;
  #e = 0;
  #s = "";
  #t;
  #i;
  #n;
  #l;
  get cursor() {
    return this.#e;
  }
  get userInputWithCursor() {
    if (!this.userInput)
      return styleText(["inverse", "hidden"], "_");
    if (this._cursor >= this.userInput.length)
      return `${this.userInput}\u2588`;
    const e = this.userInput.slice(0, this.cursor), t = this.userInput.slice(this.cursor, this.cursor + 1), i = this.userInput.slice(this.cursor + 1);
    return `${e}${styleText("inverse", t)}${i}`;
  }
  get options() {
    return typeof this.#i == "function" ? this.#i() : this.#i;
  }
  constructor(e) {
    super(e), this.#i = e.options, this.#n = e.placeholder, this.#l = e.completeOnTab === true;
    const t = this.options;
    this.filteredOptions = [...t], this.multiple = e.multiple === true, this.#t = typeof e.options == "function" ? e.filter : e.filter ?? m;
    let i;
    if (e.initialValue && Array.isArray(e.initialValue) ? this.multiple ? i = e.initialValue : i = e.initialValue.slice(0, 1) : !this.multiple && this.options.length > 0 && (i = [this.options[0]?.value]), i)
      for (const s of i) {
        const n = t.findIndex((r) => r.value === s);
        n !== -1 && (this.toggleSelected(s), this.#e = n);
      }
    this.focusedValue = this.options[this.#e]?.value, this.on("key", (s, n) => this.#u(s, n)), this.on("userInput", (s) => this.#o(s));
  }
  _isActionKey(e, t) {
    return e === "\t" || this.multiple && this.isNavigating && t.name === "space" && e !== undefined && e !== "";
  }
  #u(e, t) {
    const i = t.name === "up", s = t.name === "down", n = t.name === "return", r = this.userInput === "" || this.userInput === "\t", u = this.#n, d = this.options, c = u !== undefined && u !== "" && d.some((o) => !o.disabled && (this.#t ? this.#t(u, o) : true));
    if (t.name === "tab" && r && c) {
      this.userInput === "\t" && this._clearUserInput(), this._setUserInput(u, true), this.isNavigating = false;
      return;
    }
    if (t.name === "tab" && this.#l && !this.multiple && this.focusedValue !== undefined) {
      const o = String(this.focusedValue);
      this._clearUserInput(), this._setUserInput(o, true), this.isNavigating = false;
      return;
    }
    i || s ? (this.#e = findCursor(this.#e, i ? -1 : 1, this.filteredOptions), this.focusedValue = this.filteredOptions[this.#e]?.value, this.multiple || (this.selectedValues = [this.focusedValue]), this.isNavigating = true) : n ? this.value = g(this.multiple, this.selectedValues) : this.multiple ? this.focusedValue !== undefined && (t.name === "tab" || this.isNavigating && t.name === "space") ? this.toggleSelected(this.focusedValue) : this.isNavigating = false : (this.focusedValue && (this.selectedValues = [this.focusedValue]), this.isNavigating = false);
  }
  deselectAll() {
    this.selectedValues = [];
  }
  toggleSelected(e) {
    this.filteredOptions.length !== 0 && (this.multiple ? this.selectedValues.includes(e) ? this.selectedValues = this.selectedValues.filter((t) => t !== e) : this.selectedValues = [...this.selectedValues, e] : this.selectedValues = [e]);
  }
  #o(e) {
    if (e !== this.#s) {
      this.#s = e;
      const t = this.options;
      e && this.#t ? this.filteredOptions = t.filter((n) => this.#t?.(e, n)) : this.filteredOptions = [...t];
      const i = p$1(this.focusedValue, this.filteredOptions);
      this.#e = findCursor(i, 0, this.filteredOptions);
      const s = this.filteredOptions[this.#e];
      s && !s.disabled ? this.focusedValue = s.value : this.focusedValue = undefined, this.multiple || (this.focusedValue !== undefined ? this.toggleSelected(this.focusedValue) : this.deselectAll());
    }
  }
};
var r = class extends C$1 {
  get cursor() {
    return this.value ? 0 : 1;
  }
  get _value() {
    return this.cursor === 0;
  }
  constructor(t) {
    super(t, false), this.value = !!t.initialValue, this.on("userInput", () => {
      this.value = this._value;
    }), this.on("confirm", (i) => {
      this.output.write(cursor.move(0, -1)), this.value = i, this.state = "submit", this.close();
    }), this.on("cursor", () => {
      this.value = !this.value;
    });
  }
};
var _ = {
  Y: {
    type: "year",
    len: 4
  },
  M: {
    type: "month",
    len: 2
  },
  D: {
    type: "day",
    len: 2
  }
};
function M(r) {
  return [...r].map((t) => _[t]);
}
function P(r) {
  const i = new Intl.DateTimeFormat(r, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date(2000, 0, 15)), s = [];
  let n = "/";
  for (const e of i)
    e.type === "literal" ? n = e.value.trim() || e.value : (e.type === "year" || e.type === "month" || e.type === "day") && s.push({
      type: e.type,
      len: e.type === "year" ? 4 : 2
    });
  return {
    segments: s,
    separator: n
  };
}
function p(r) {
  return Number.parseInt((r || "0").replace(/_/g, "0"), 10) || 0;
}
function f(r) {
  return {
    year: p(r.year),
    month: p(r.month),
    day: p(r.day)
  };
}
function c$1(r, t) {
  return new Date(r || 2001, t || 1, 0).getDate();
}
function b(r) {
  const { year: t, month: i, day: s } = f(r);
  if (!t || t < 0 || t > 9999 || !i || i < 1 || i > 12 || !s || s < 1)
    return;
  const n = new Date(Date.UTC(t, i - 1, s));
  if (!(n.getUTCFullYear() !== t || n.getUTCMonth() !== i - 1 || n.getUTCDate() !== s))
    return {
      year: t,
      month: i,
      day: s
    };
}
function C(r) {
  const t = b(r);
  return t ? new Date(Date.UTC(t.year, t.month - 1, t.day)) : undefined;
}
function T(r, t, i, s) {
  const n = i ? {
    year: i.getUTCFullYear(),
    month: i.getUTCMonth() + 1,
    day: i.getUTCDate()
  } : null, e = s ? {
    year: s.getUTCFullYear(),
    month: s.getUTCMonth() + 1,
    day: s.getUTCDate()
  } : null;
  return r === "year" ? {
    min: n?.year ?? 1,
    max: e?.year ?? 9999
  } : r === "month" ? {
    min: n && t.year === n.year ? n.month : 1,
    max: e && t.year === e.year ? e.month : 12
  } : {
    min: n && t.year === n.year && t.month === n.month ? n.day : 1,
    max: e && t.year === e.year && t.month === e.month ? e.day : c$1(t.year, t.month)
  };
}
var U = class extends C$1 {
  #i;
  #o;
  #t;
  #h;
  #u;
  #e = {
    segmentIndex: 0,
    positionInSegment: 0
  };
  #n = true;
  #s = null;
  inlineError = "";
  get segmentCursor() {
    return { ...this.#e };
  }
  get segmentValues() {
    return { ...this.#t };
  }
  get segments() {
    return this.#i;
  }
  get separator() {
    return this.#o;
  }
  get formattedValue() {
    return this.#l(this.#t);
  }
  #l(t) {
    return this.#i.map((i) => t[i.type]).join(this.#o);
  }
  #r() {
    this._setUserInput(this.#l(this.#t)), this._setValue(C(this.#t) ?? undefined);
  }
  constructor(t) {
    const i = t.format ? {
      segments: M(t.format),
      separator: t.separator ?? "/"
    } : P(t.locale), s = t.separator ?? i.separator, n = t.format ? M(t.format) : i.segments, e = t.initialValue ?? t.defaultValue, m = e ? {
      year: String(e.getUTCFullYear()).padStart(4, "0"),
      month: String(e.getUTCMonth() + 1).padStart(2, "0"),
      day: String(e.getUTCDate()).padStart(2, "0")
    } : {
      year: "____",
      month: "__",
      day: "__"
    }, o = n.map((a) => m[a.type]).join(s);
    super({
      ...t,
      initialUserInput: o
    }, false), this.#i = n, this.#o = s, this.#t = m, this.#h = t.minDate, this.#u = t.maxDate, this.#r(), this.on("cursor", (a) => this.#f(a)), this.on("key", (a, u) => this.#y(a, u)), this.on("finalize", () => this.#p(t));
  }
  #a() {
    const t = Math.max(0, Math.min(this.#e.segmentIndex, this.#i.length - 1)), i = this.#i[t];
    if (i)
      return this.#e.positionInSegment = Math.max(0, Math.min(this.#e.positionInSegment, i.len - 1)), {
        segment: i,
        index: t
      };
  }
  #m(t) {
    this.inlineError = "", this.#s = null;
    const i = this.#a();
    i && (this.#e.segmentIndex = Math.max(0, Math.min(this.#i.length - 1, i.index + t)), this.#e.positionInSegment = 0, this.#n = true);
  }
  #d(t) {
    const i = this.#a();
    if (!i)
      return;
    const { segment: s } = i, n = this.#t[s.type], e = !n || n.replace(/_/g, "") === "", m = Number.parseInt((n || "0").replace(/_/g, "0"), 10) || 0, o = T(s.type, f(this.#t), this.#h, this.#u);
    let a;
    e ? a = t === 1 ? o.min : o.max : a = Math.max(Math.min(o.max, m + t), o.min), this.#t = {
      ...this.#t,
      [s.type]: a.toString().padStart(s.len, "0")
    }, this.#n = true, this.#s = null, this.#r();
  }
  #f(t) {
    if (t)
      switch (t) {
        case "right":
          return this.#m(1);
        case "left":
          return this.#m(-1);
        case "up":
          return this.#d(1);
        case "down":
          return this.#d(-1);
      }
  }
  #y(t, i) {
    if (i?.name === "backspace" || i?.sequence === "\x7F" || i?.sequence === "\b" || t === "\x7F" || t === "\b") {
      this.inlineError = "";
      const n = this.#a();
      if (!n)
        return;
      if (!this.#t[n.segment.type].replace(/_/g, "")) {
        this.#m(-1);
        return;
      }
      this.#t[n.segment.type] = "_".repeat(n.segment.len), this.#n = true, this.#e.positionInSegment = 0, this.#r();
      return;
    }
    if (i?.name === "tab") {
      this.inlineError = "";
      const n = this.#a();
      if (!n)
        return;
      const e = i.shift ? -1 : 1, m = n.index + e;
      m >= 0 && m < this.#i.length && (this.#e.segmentIndex = m, this.#e.positionInSegment = 0, this.#n = true);
      return;
    }
    if (t && /^[0-9]$/.test(t)) {
      const n = this.#a();
      if (!n)
        return;
      const { segment: e } = n, m = !this.#t[e.type].replace(/_/g, "");
      if (this.#n && this.#s !== null && !m) {
        const h = this.#s + t, d = {
          ...this.#t,
          [e.type]: h
        }, g = this.#g(d, e);
        if (g) {
          this.inlineError = g, this.#s = null, this.#n = false;
          return;
        }
        this.inlineError = "", this.#t[e.type] = h, this.#s = null, this.#n = false, this.#r(), n.index < this.#i.length - 1 && (this.#e.segmentIndex = n.index + 1, this.#e.positionInSegment = 0, this.#n = true);
        return;
      }
      this.#n && !m && (this.#t[e.type] = "_".repeat(e.len), this.#e.positionInSegment = 0), this.#n = false, this.#s = null;
      const o = this.#t[e.type], a = o.indexOf("_"), u = a >= 0 ? a : Math.min(this.#e.positionInSegment, e.len - 1);
      if (u < 0 || u >= e.len)
        return;
      let l = o.slice(0, u) + t + o.slice(u + 1), D = false;
      if (u === 0 && o === "__" && (e.type === "month" || e.type === "day")) {
        const h = Number.parseInt(t, 10);
        l = `0${t}`, D = h <= (e.type === "month" ? 1 : 2);
      }
      if (e.type === "year" && (l = (o.replace(/_/g, "") + t).padStart(e.len, "_")), !l.includes("_")) {
        const h = {
          ...this.#t,
          [e.type]: l
        }, d = this.#g(h, e);
        if (d) {
          this.inlineError = d;
          return;
        }
      }
      this.inlineError = "", this.#t[e.type] = l;
      const y = l.includes("_") ? undefined : b(this.#t);
      if (y) {
        const { year: h, month: d } = y, g = c$1(h, d);
        this.#t = {
          year: String(Math.max(0, Math.min(9999, h))).padStart(4, "0"),
          month: String(Math.max(1, Math.min(12, d))).padStart(2, "0"),
          day: String(Math.max(1, Math.min(g, y.day))).padStart(2, "0")
        };
      }
      this.#r();
      const S = l.indexOf("_");
      D ? (this.#n = true, this.#s = t) : S >= 0 ? this.#e.positionInSegment = S : a >= 0 && n.index < this.#i.length - 1 ? (this.#e.segmentIndex = n.index + 1, this.#e.positionInSegment = 0, this.#n = true) : this.#e.positionInSegment = Math.min(u + 1, e.len - 1);
    }
  }
  #g(t, i) {
    const { month: s, day: n } = f(t);
    if (i.type === "month" && (s < 0 || s > 12))
      return settings.date.messages.invalidMonth;
    if (i.type === "day" && (n < 0 || n > 31))
      return settings.date.messages.invalidDay(31, "any month");
  }
  #p(t) {
    const { year: i, month: s, day: n } = f(this.#t);
    if (i && s && n) {
      const e = c$1(i, s);
      this.#t = {
        ...this.#t,
        day: String(Math.min(n, e)).padStart(2, "0")
      };
    }
    this.value = C(this.#t) ?? t.defaultValue ?? undefined;
  }
};
var u$1 = class u extends C$1 {
  options;
  cursor = 0;
  #e;
  getGroupItems(t) {
    return this.options.filter((i) => i.group === t);
  }
  isGroupSelected(t) {
    const i = this.getGroupItems(t), e = this.value;
    return e === undefined ? false : i.every((s) => e.includes(s.value));
  }
  toggleValue() {
    const t = this.options[this.cursor];
    if (t !== undefined)
      if (this.value === undefined && (this.value = []), t.group === true) {
        const i = t.value, e = this.getGroupItems(i);
        this.isGroupSelected(i) ? this.value = this.value.filter((s) => e.findIndex((r) => r.value === s) === -1) : this.value = [...this.value, ...e.map((s) => s.value)], this.value = Array.from(new Set(this.value));
      } else {
        const i = this.value.includes(t.value);
        this.value = i ? this.value.filter((e) => e !== t.value) : [...this.value, t.value];
      }
  }
  constructor(t) {
    super(t, false);
    const { options: i } = t;
    this.#e = t.selectableGroups !== false, this.options = Object.entries(i).flatMap(([e, s]) => [{
      value: e,
      group: true,
      label: e
    }, ...s.map((r) => ({
      ...r,
      group: e
    }))]), this.value = [...t.initialValues ?? []], this.cursor = Math.max(this.options.findIndex(({ value: e }) => e === t.cursorAt), this.#e ? 0 : 1), this.on("key", (e, s) => {
      s.name === undefined && e === "\u3000" && this.toggleValue();
    }), this.on("cursor", (e) => {
      switch (e) {
        case "left":
        case "up": {
          this.cursor = this.cursor === 0 ? this.options.length - 1 : this.cursor - 1;
          const s = this.options[this.cursor]?.group === true;
          !this.#e && s && (this.cursor = this.cursor === 0 ? this.options.length - 1 : this.cursor - 1);
          break;
        }
        case "down":
        case "right": {
          this.cursor = this.cursor === this.options.length - 1 ? 0 : this.cursor + 1;
          const s = this.options[this.cursor]?.group === true;
          !this.#e && s && (this.cursor = this.cursor === this.options.length - 1 ? 0 : this.cursor + 1);
          break;
        }
        case "space":
          this.toggleValue();
      }
    });
  }
};
var o = /* @__PURE__ */ new Set([
  "up",
  "down",
  "left",
  "right"
]);
var h = class extends C$1 {
  #t = false;
  #s;
  focused = "editor";
  get userInputWithCursor() {
    if (this.state === "submit")
      return this.userInput;
    const t = this.userInput;
    if (this.cursor >= t.length)
      return `${t}\u2588`;
    const s = t.slice(0, this.cursor), r = t.slice(this.cursor, this.cursor + 1), i = t.slice(this.cursor + 1);
    return r === `
` ? `${s}\u2588
${i}` : `${s}${styleText("inverse", r)}${i}`;
  }
  get cursor() {
    return this._cursor;
  }
  #r(t) {
    if (this.userInput.length === 0) {
      this._setUserInput(t);
      return;
    }
    this._setUserInput(this.userInput.slice(0, this.cursor) + t + this.userInput.slice(this.cursor));
  }
  #i(t) {
    const s = this.value ?? "";
    switch (t) {
      case "up":
        this._cursor = findTextCursor(this._cursor, 0, -1, s);
        return;
      case "down":
        this._cursor = findTextCursor(this._cursor, 0, 1, s);
        return;
      case "left":
        this._cursor = findTextCursor(this._cursor, -1, 0, s);
        return;
      case "right":
        this._cursor = findTextCursor(this._cursor, 1, 0, s);
        return;
    }
  }
  _shouldSubmit(t, s) {
    if (this.#s)
      return this.focused === "submit" ? true : (this.#r(`
`), this._cursor++, false);
    const r = this.#t;
    return this.#t = true, r && this.cursor === this.userInput.length ? (this.userInput[this.cursor - 1] === `
` && (this._setUserInput(this.userInput.slice(0, this.cursor - 1) + this.userInput.slice(this.cursor)), this._cursor--), true) : (this.#r(`
`), this._cursor++, false);
  }
  constructor(t) {
    const s = t.initialUserInput ?? t.initialValue;
    super({
      ...t,
      initialUserInput: s
    }, false), s !== undefined && (this._cursor = s.length), this.#s = t.showSubmit ?? false, this.on("key", (r, i) => {
      if (i?.name && o.has(i.name)) {
        this.#t = false, this.#i(i.name);
        return;
      }
      if (r === "\t" && this.#s) {
        this.focused = this.focused === "editor" ? "submit" : "editor";
        return;
      }
      if (i?.name !== "return") {
        if (this.#t = false, i?.name === "backspace" && this.cursor > 0) {
          this._setUserInput(this.userInput.slice(0, this.cursor - 1) + this.userInput.slice(this.cursor)), this._cursor--;
          return;
        }
        if (i?.name === "delete" && this.cursor < this.userInput.length) {
          this._setUserInput(this.userInput.slice(0, this.cursor) + this.userInput.slice(this.cursor + 1));
          return;
        }
        r && (this.#s && this.focused === "submit" && (this.focused = "editor"), this.#r(r ?? ""), this._cursor++);
      }
    }), this.on("userInput", (r) => {
      this._setValue(r);
    }), this.on("finalize", () => {
      this.value || (this.value = t.defaultValue), this.value === undefined && (this.value = "");
    });
  }
};
var a = class extends C$1 {
  options;
  cursor = 0;
  get _value() {
    return this.options[this.cursor]?.value;
  }
  get _enabledOptions() {
    return this.options.filter((e) => e.disabled !== true);
  }
  toggleAll() {
    const e = this._enabledOptions, i = this.value !== undefined && this.value.length === e.length;
    this.value = i ? [] : e.map((t) => t.value);
  }
  toggleInvert() {
    const e = this.value;
    if (!e)
      return;
    const i = this._enabledOptions.filter((t) => !e.includes(t.value));
    this.value = i.map((t) => t.value);
  }
  toggleValue() {
    this.value === undefined && (this.value = []);
    const e = this.value.includes(this._value);
    this.value = e ? this.value.filter((i) => i !== this._value) : [...this.value, this._value];
  }
  constructor(e) {
    super(e, false), this.options = e.options, this.value = [...e.initialValues ?? []];
    const i = Math.max(this.options.findIndex(({ value: t }) => t === e.cursorAt), 0);
    this.cursor = this.options[i]?.disabled ? findCursor(i, 1, this.options) : i, this.on("key", (t, s) => {
      s.name === "a" && this.toggleAll(), s.name === "i" && this.toggleInvert(), s.name === undefined && t === "\u3000" && this.toggleValue();
    }), this.on("cursor", (t) => {
      switch (t) {
        case "left":
        case "up":
          this.cursor = findCursor(this.cursor, -1, this.options);
          break;
        case "down":
        case "right":
          this.cursor = findCursor(this.cursor, 1, this.options);
          break;
        case "space":
          this.toggleValue();
      }
    });
  }
};
var u = class extends C$1 {
  _mask = "\u2022";
  get cursor() {
    return this._cursor;
  }
  get masked() {
    return this.userInput.replaceAll(/./g, this._mask);
  }
  get userInputWithCursor() {
    if (this.state === "submit" || this.state === "cancel")
      return this.masked;
    const t = this.userInput;
    if (this.cursor >= t.length)
      return `${this.masked}${styleText(["inverse", "hidden"], "_")}`;
    const s = this.masked, r = s.slice(0, this.cursor), i = s.slice(this.cursor, this.cursor + 1), o = s.slice(this.cursor + 1);
    return `${r}${styleText("inverse", i)}${o}`;
  }
  clear() {
    this._clearUserInput();
  }
  constructor({ mask: t, ...s }) {
    super(s), this._mask = t ?? "\u2022", this.on("userInput", (r) => {
      this._setValue(r);
    }), this.on("finalize", () => {
      this.value === undefined && (this.value = "");
    });
  }
};
var n$1 = class n extends C$1 {
  options;
  cursor = 0;
  get _selectedValue() {
    return this.options[this.cursor];
  }
  changeValue() {
    const e = this._selectedValue;
    this.value = e === undefined ? undefined : e.value;
  }
  constructor(e) {
    super(e, false), this.options = e.options;
    const o = this.options.findIndex(({ value: s }) => s === e.initialValue), t = o === -1 ? 0 : o;
    this.cursor = this.options[t]?.disabled ? findCursor(t, 1, this.options) : t, this.changeValue(), this.on("cursor", (s) => {
      switch (s) {
        case "left":
        case "up":
          this.cursor = findCursor(this.cursor, -1, this.options);
          break;
        case "down":
        case "right":
          this.cursor = findCursor(this.cursor, 1, this.options);
      }
      this.changeValue();
    });
  }
};
var c = class extends C$1 {
  options;
  cursor = 0;
  constructor(t) {
    super(t, false), this.options = t.options;
    const s = t.caseSensitive === true, i = this.options.map(({ value: [e] }) => s ? e : e?.toLowerCase()), n = Math.max(i.indexOf(t.initialValue), 0);
    this.cursor = this.options[n]?.disabled ? 0 : n, this.on("key", (e) => {
      if (!e)
        return;
      const o = s ? e : e.toLowerCase();
      if (!i.includes(o))
        return;
      const r = this.options.find(({ value: [a], disabled: u }) => u ? false : s ? a === o : a?.toLowerCase() === o);
      r && (this.value = r.value, this.state = "submit", this.emit("submit"));
    });
  }
};
var n = class extends C$1 {
  get userInputWithCursor() {
    if (this.state === "submit")
      return this.userInput;
    const t = this.userInput;
    if (this.cursor >= t.length)
      return `${this.userInput}\u2588`;
    const r = t.slice(0, this.cursor), s = t.slice(this.cursor, this.cursor + 1), e = t.slice(this.cursor + 1);
    return `${r}${styleText("inverse", s)}${e}`;
  }
  get cursor() {
    return this._cursor;
  }
  constructor(t) {
    super({
      ...t,
      initialUserInput: t.initialUserInput ?? t.initialValue
    }), this.on("userInput", (r) => {
      this._setValue(r);
    }), this.on("finalize", () => {
      this.value || (this.value = t.defaultValue), this.value === undefined && (this.value = "");
    });
  }
};

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/libs/@clack/prompts.mjs
import { stripVTControlCharacters, styleText as styleText2 } from "util";
import process$1 from "process";
import { existsSync as existsSync2, lstatSync, readdirSync as readdirSync2 } from "fs";
import { dirname as dirname3, join as join3 } from "path";
var dist_exports = /* @__PURE__ */ __exportAll({
  CANCEL_SYMBOL: () => CANCEL_SYMBOL,
  MULTISELECT_INSTRUCTIONS: () => MULTISELECT_INSTRUCTIONS,
  SELECT_INSTRUCTIONS: () => SELECT_INSTRUCTIONS,
  S_BAR: () => S_BAR,
  S_BAR_END: () => S_BAR_END,
  S_BAR_END_RIGHT: () => S_BAR_END_RIGHT,
  S_BAR_H: () => S_BAR_H,
  S_BAR_START: () => S_BAR_START,
  S_BAR_START_RIGHT: () => S_BAR_START_RIGHT,
  S_CHECKBOX_ACTIVE: () => S_CHECKBOX_ACTIVE,
  S_CHECKBOX_INACTIVE: () => S_CHECKBOX_INACTIVE,
  S_CHECKBOX_SELECTED: () => S_CHECKBOX_SELECTED,
  S_CONNECT_LEFT: () => S_CONNECT_LEFT,
  S_CORNER_BOTTOM_LEFT: () => S_CORNER_BOTTOM_LEFT,
  S_CORNER_BOTTOM_RIGHT: () => S_CORNER_BOTTOM_RIGHT,
  S_CORNER_TOP_LEFT: () => S_CORNER_TOP_LEFT,
  S_CORNER_TOP_RIGHT: () => S_CORNER_TOP_RIGHT,
  S_ERROR: () => S_ERROR,
  S_INFO: () => S_INFO,
  S_PASSWORD_MASK: () => S_PASSWORD_MASK,
  S_RADIO_ACTIVE: () => S_RADIO_ACTIVE,
  S_RADIO_INACTIVE: () => S_RADIO_INACTIVE,
  S_STEP_ACTIVE: () => S_STEP_ACTIVE,
  S_STEP_CANCEL: () => S_STEP_CANCEL,
  S_STEP_ERROR: () => S_STEP_ERROR,
  S_STEP_SUBMIT: () => S_STEP_SUBMIT,
  S_SUCCESS: () => S_SUCCESS,
  S_WARN: () => S_WARN,
  autocomplete: () => autocomplete,
  autocompleteMultiselect: () => autocompleteMultiselect,
  box: () => box,
  cancel: () => cancel,
  confirm: () => confirm,
  date: () => date,
  formatInstructionFooter: () => formatInstructionFooter,
  group: () => group,
  groupMultiselect: () => groupMultiselect,
  intro: () => intro,
  isCI: () => isCI,
  isCancel: () => isCancel,
  isTTY: () => isTTY2,
  limitOptions: () => limitOptions,
  log: () => log,
  multiline: () => multiline,
  multiselect: () => multiselect,
  note: () => note,
  outro: () => outro,
  password: () => password,
  path: () => path,
  progress: () => progress,
  select: () => select,
  selectKey: () => selectKey,
  settings: () => settings,
  spinner: () => spinner,
  stream: () => stream,
  symbol: () => symbol,
  symbolBar: () => symbolBar,
  taskLog: () => taskLog,
  tasks: () => tasks,
  text: () => text,
  unicode: () => unicode,
  unicodeOr: () => unicodeOr,
  updateSettings: () => updateSettings
});
function isUnicodeSupported() {
  if (process$1.platform !== "win32")
    return process$1.env.TERM !== "linux";
  return Boolean(process$1.env.CI) || Boolean(process$1.env.WT_SESSION) || Boolean(process$1.env.TERMINUS_SUBLIME) || process$1.env.ConEmuTask === "{cmd::Cmder}" || process$1.env.TERM_PROGRAM === "Terminus-Sublime" || process$1.env.TERM_PROGRAM === "vscode" || process$1.env.TERM === "xterm-256color" || process$1.env.TERM === "alacritty" || process$1.env.TERMINAL_EMULATOR === "JetBrains-JediTerm";
}
var unicode = isUnicodeSupported();
var isCI = () => process.env.CI === "true";
var isTTY2 = (e) => e.isTTY === true;
var unicodeOr = (e, o) => unicode ? e : o;
var S_STEP_ACTIVE = unicodeOr("\u25C6", "*");
var S_STEP_CANCEL = unicodeOr("\u25A0", "x");
var S_STEP_ERROR = unicodeOr("\u25B2", "x");
var S_STEP_SUBMIT = unicodeOr("\u25C7", "o");
var S_BAR_START = unicodeOr("\u250C", "T");
var S_BAR = unicodeOr("\u2502", "|");
var S_BAR_END = unicodeOr("\u2514", "\u2014");
var S_BAR_START_RIGHT = unicodeOr("\u2510", "T");
var S_BAR_END_RIGHT = unicodeOr("\u2518", "\u2014");
var S_RADIO_ACTIVE = unicodeOr("\u25CF", ">");
var S_RADIO_INACTIVE = unicodeOr("\u25CB", " ");
var S_CHECKBOX_ACTIVE = unicodeOr("\u25FB", "[\u2022]");
var S_CHECKBOX_SELECTED = unicodeOr("\u25FC", "[+]");
var S_CHECKBOX_INACTIVE = unicodeOr("\u25FB", "[ ]");
var S_PASSWORD_MASK = unicodeOr("\u25AA", "\u2022");
var S_BAR_H = unicodeOr("\u2500", "-");
var S_CORNER_TOP_RIGHT = unicodeOr("\u256E", "+");
var S_CONNECT_LEFT = unicodeOr("\u251C", "+");
var S_CORNER_BOTTOM_RIGHT = unicodeOr("\u256F", "+");
var S_CORNER_BOTTOM_LEFT = unicodeOr("\u2570", "+");
var S_CORNER_TOP_LEFT = unicodeOr("\u256D", "+");
var S_INFO = unicodeOr("\u25CF", "\u2022");
var S_SUCCESS = unicodeOr("\u25C6", "*");
var S_WARN = unicodeOr("\u25B2", "!");
var S_ERROR = unicodeOr("\u25A0", "x");
var symbol = (e) => {
  switch (e) {
    case "initial":
    case "active":
      return styleText2("cyan", S_STEP_ACTIVE);
    case "cancel":
      return styleText2("red", S_STEP_CANCEL);
    case "error":
      return styleText2("yellow", S_STEP_ERROR);
    case "submit":
      return styleText2("green", S_STEP_SUBMIT);
    case "validating":
      return styleText2("dim", S_STEP_ACTIVE);
  }
};
var symbolBar = (e) => {
  switch (e) {
    case "initial":
    case "active":
      return styleText2("cyan", S_BAR);
    case "cancel":
      return styleText2("red", S_BAR);
    case "error":
      return styleText2("yellow", S_BAR);
    case "submit":
      return styleText2("green", S_BAR);
  }
};
function formatInstructionFooter(e, o, r) {
  const s = r ? `${styleText2("cyan", S_BAR)}  ` : "", n = wrapTextWithPrefix(e, o.join(" \u2022 "), s).split(`
`);
  return r && n.push(styleText2("cyan", S_BAR_END)), n;
}
var E$1 = (l, e, w, p, b, C = false) => {
  let r = e, O = 0;
  if (C)
    for (let i = p - 1;i >= w; i--) {
      const m = l[i];
      if (m && (r -= m.length), O++, r <= b)
        break;
    }
  else
    for (let i = w;i < p; i++) {
      const m = l[i];
      if (m && (r -= m.length), O++, r <= b)
        break;
    }
  return {
    lineCount: r,
    removals: O
  };
};
var limitOptions = ({ cursor: l, options: e, style: w, output: p = process.stdout, maxItems: b = Number.POSITIVE_INFINITY, columnPadding: C = 0, rowPadding: r = 4 }) => {
  const i = getColumns(p) - C, m = getRows(p), M = styleText2("dim", "..."), v = Math.max(m - r, 0), a = Math.max(Math.min(b, v), 5);
  let f = 0;
  l >= a - 3 && (f = Math.max(Math.min(l - a + 3, e.length - a), 0));
  let d = a < e.length && f > 0, c = a < e.length && f + a < e.length;
  const I = Math.min(f + a, e.length), s = [];
  let g = 0;
  d && g++, c && g++;
  const T = f + (d ? 1 : 0), W = I - (c ? 1 : 0);
  for (let t = T;t < W; t++) {
    const n = e[t], o = n !== undefined ? w(n, t === l) : "", h = wrapAnsi(o, i, {
      hard: true,
      trim: false
    }).split(`
`);
    s.push(h), g += h.length;
  }
  if (g > v) {
    let t = 0, n = 0, o = g;
    const h = l - T;
    let u = v;
    const L = () => E$1(s, o, 0, h, u), y = () => E$1(s, o, h + 1, s.length, u, true);
    d ? ({ lineCount: o, removals: t } = L(), o > u && (c || (u -= 1), { lineCount: o, removals: n } = y())) : (c || (u -= 1), { lineCount: o, removals: n } = y(), o > u && (u -= 1, { lineCount: o, removals: t } = L())), t > 0 && (d = true, s.splice(0, t)), n > 0 && (c = true, s.splice(s.length - n, n));
  }
  const x = [];
  d && x.push(M);
  for (const t of s)
    for (const n of t)
      x.push(n);
  return c && x.push(M), x;
};
function E(t) {
  return t.label ?? String(t.value ?? "");
}
function P2(t, c) {
  if (!t)
    return true;
  const n = (c.label ?? String(c.value ?? "")).toLowerCase(), i = (c.hint ?? "").toLowerCase(), r = String(c.value).toLowerCase(), o = t.toLowerCase();
  return n.includes(o) || i.includes(o) || r.includes(o);
}
function j(t, c) {
  const n = [];
  for (const i of c)
    t.includes(i.value) && n.push(i);
  return n;
}
var autocomplete = (t) => new T$1({
  options: t.options,
  initialValue: t.initialValue !== undefined ? [t.initialValue] : undefined,
  initialUserInput: t.initialUserInput,
  placeholder: t.placeholder,
  completeOnTab: t.completeOnTab,
  filter: t.filter ?? ((n, i) => P2(n, i)),
  signal: t.signal,
  input: t.input,
  output: t.output,
  validate: t.validate,
  render() {
    const n = t.withGuide ?? settings.withGuide, i = n ? [`${styleText2("gray", S_BAR)}`, `${symbol(this.state)}  ${t.message}`] : [`${symbol(this.state)}  ${t.message}`], r = this.userInput, o = this.options, m = t.placeholder, p = r === "" && m !== undefined, $ = (l, s) => {
      const a = E(l), u = l.hint && l.value === this.focusedValue ? styleText2("dim", ` (${l.hint})`) : "";
      switch (s) {
        case "active":
          return `${styleText2("green", S_RADIO_ACTIVE)} ${a}${u}`;
        case "inactive":
          return `${styleText2("dim", S_RADIO_INACTIVE)} ${styleText2("dim", a)}`;
        case "disabled":
          return `${styleText2("gray", S_RADIO_INACTIVE)} ${styleText2(["strikethrough", "gray"], a)}`;
      }
    };
    switch (this.state) {
      case "submit": {
        const l = j(this.selectedValues, o), s = l.length > 0 ? `  ${styleText2("dim", l.map(E).join(", "))}` : "", a = n ? styleText2("gray", S_BAR) : "";
        return `${i.join(`
`)}
${a}${s}`;
      }
      case "cancel": {
        const l = r ? `  ${styleText2(["strikethrough", "dim"], r)}` : "", s = n ? styleText2("gray", S_BAR) : "";
        return `${i.join(`
`)}
${s}${l}`;
      }
      default: {
        const l = this.state === "error" ? "yellow" : "cyan", s = n ? `${styleText2(l, S_BAR)}  ` : "", a = n ? styleText2(l, S_BAR_END) : "";
        let u = "";
        if (this.isNavigating || p) {
          const d = p ? m : r;
          u = d !== "" ? ` ${styleText2("dim", d)}` : "";
        } else
          u = ` ${this.userInputWithCursor}`;
        const V = this.filteredOptions.length !== o.length ? styleText2("dim", ` (${this.filteredOptions.length} match${this.filteredOptions.length === 1 ? "" : "es"})`) : "", b = this.filteredOptions.length === 0 && r ? [`${s}${styleText2("yellow", "No matches found")}`] : [], y = this.state === "error" ? [`${s}${styleText2("yellow", this.error)}`] : [];
        n && i.push(`${s.trimEnd()}`), i.push(`${s}${styleText2("dim", "Search:")}${u}${V}`, ...b, ...y);
        const g = [`${s}${[
          `${styleText2("dim", "\u2191/\u2193")} to select`,
          ...t.completeOnTab ? [`${styleText2("dim", "Tab:")} complete`] : [],
          `${styleText2("dim", "Enter:")} confirm`,
          `${styleText2("dim", "Type:")} to search`
        ].join(" \u2022 ")}`, a], O = this.filteredOptions.length === 0 ? [] : limitOptions({
          cursor: this.cursor,
          options: this.filteredOptions,
          columnPadding: n ? 3 : 0,
          rowPadding: i.length + g.length,
          style: (d, f) => $(d, d.disabled ? "disabled" : f ? "active" : "inactive"),
          maxItems: t.maxItems,
          output: t.output
        });
        return [
          ...i,
          ...O.map((d) => `${s}${d}`),
          ...g
        ].join(`
`);
      }
    }
  }
}).prompt();
var autocompleteMultiselect = (t) => {
  const c = (i, r, o, m) => {
    const p = o.includes(i.value), $ = i.label ?? String(i.value ?? ""), l = i.hint && m !== undefined && i.value === m ? styleText2("dim", ` (${i.hint})`) : "", s = p ? styleText2("green", S_CHECKBOX_SELECTED) : styleText2("dim", S_CHECKBOX_INACTIVE);
    return i.disabled ? `${styleText2("gray", S_CHECKBOX_INACTIVE)} ${styleText2(["strikethrough", "gray"], $)}` : r ? `${s} ${$}${l}` : `${s} ${styleText2("dim", $)}`;
  }, n = new T$1({
    options: t.options,
    multiple: true,
    placeholder: t.placeholder,
    filter: t.filter ?? ((i, r) => P2(i, r)),
    validate: () => {
      if (t.required && n.selectedValues.length === 0)
        return "Please select at least one item";
    },
    initialValue: t.initialValues,
    signal: t.signal,
    input: t.input,
    output: t.output,
    render() {
      const i = t.withGuide ?? settings.withGuide, r = `${i ? `${styleText2("gray", S_BAR)}
` : ""}${symbol(this.state)}  ${t.message}
`, o = this.userInput, m = t.placeholder, p = o === "" && m !== undefined, $ = this.isNavigating || p ? styleText2("dim", p ? m : o) : this.userInputWithCursor, l = this.options, s = this.filteredOptions.length !== l.length ? styleText2("dim", ` (${this.filteredOptions.length} match${this.filteredOptions.length === 1 ? "" : "es"})`) : "";
      switch (this.state) {
        case "submit":
          return `${r}${i ? `${styleText2("gray", S_BAR)}  ` : ""}${styleText2("dim", `${this.selectedValues.length} items selected`)}`;
        case "cancel":
          return `${r}${i ? `${styleText2("gray", S_BAR)}  ` : ""}${styleText2(["strikethrough", "dim"], o)}`;
        default: {
          const a = this.state === "error" ? "yellow" : "cyan", u = i ? `${styleText2(a, S_BAR)}  ` : "", V = i ? styleText2(a, S_BAR_END) : "", b = [
            `${styleText2("dim", "\u2191/\u2193")} to navigate`,
            `${styleText2("dim", this.isNavigating ? "Space/Tab:" : "Tab:")} select`,
            `${styleText2("dim", "Enter:")} confirm`,
            `${styleText2("dim", "Type:")} to search`
          ], y = this.filteredOptions.length === 0 && o ? [`${u}${styleText2("yellow", "No matches found")}`] : [], S = this.state === "error" ? [`${u}${styleText2("yellow", this.error)}`] : [], g = [
            ...`${r}${i ? styleText2(a, S_BAR) : ""}`.split(`
`),
            `${u}${styleText2("dim", "Search:")} ${$}${s}`,
            ...y,
            ...S
          ], O = [`${u}${b.join(" \u2022 ")}`, V], d = limitOptions({
            cursor: this.cursor,
            options: this.filteredOptions,
            style: (f, L) => c(f, L, this.selectedValues, this.focusedValue),
            maxItems: t.maxItems,
            output: t.output,
            rowPadding: g.length + O.length
          });
          return [
            ...g,
            ...d.map((f) => `${u}${f}`),
            ...O
          ].join(`
`);
        }
      }
    }
  });
  return n.prompt();
};
var K = [
  S_CORNER_TOP_LEFT,
  S_CORNER_TOP_RIGHT,
  S_CORNER_BOTTOM_LEFT,
  S_CORNER_BOTTOM_RIGHT
];
var Q = [
  S_BAR_START,
  S_BAR_START_RIGHT,
  S_BAR_END,
  S_BAR_END_RIGHT
];
function A$1(n, e, t, o) {
  let i = t, f = t;
  return o === "center" ? i = Math.floor((e - n) / 2) : o === "right" && (i = e - n - t), f = e - i - n, [i, f];
}
var U2 = (n) => n;
var box = (n = "", e = "", t) => {
  const o = t?.output ?? process.stdout, i = getColumns(o), R = 2, u = t?.titlePadding ?? 1, h = t?.contentPadding ?? 2, w = t?.width === undefined || t.width === "auto" ? 1 : Math.min(1, t.width), m = t?.withGuide ?? settings.withGuide ? `${styleText2("gray", S_BAR)} ` : "", b = t?.formatBorder ?? U2, a = ((t?.rounded) ? K : Q).map(b), _ = b(S_BAR_H), p = b(S_BAR), x = fastStringWidth(m), B = fastStringWidth(e), y = i - x;
  let r = Math.floor(i * w) - x;
  if (t?.width === "auto") {
    const c = n.split(`
`);
    let s = B + u * 2;
    for (const G of c) {
      const P = fastStringWidth(G) + h * 2;
      P > s && (s = P);
    }
    const g = s + R;
    g < r && (r = g);
  }
  r % 2 !== 0 && (r < y ? r++ : r--);
  const d = r - R, T = d - u * 2, S = B > T ? `${e.slice(0, T - 3)}...` : e, [O, W] = A$1(fastStringWidth(S), d, u, t?.titleAlign), L = wrapAnsi(n, d - h * 2, {
    hard: true,
    trim: false
  });
  o.write(`${m}${a[0]}${_.repeat(O)}${S}${_.repeat(W)}${a[1]}
`);
  const E = L.split(`
`);
  for (const c of E) {
    const [s, g] = A$1(fastStringWidth(c), d, h, t?.contentAlign);
    o.write(`${m}${p}${" ".repeat(s)}${c}${" ".repeat(g)}${p}
`);
  }
  o.write(`${m}${a[2]}${_.repeat(d)}${a[3]}
`);
};
var confirm = (e) => {
  const a = e.active ?? "Yes", o = e.inactive ?? "No";
  return new r({
    active: a,
    inactive: o,
    signal: e.signal,
    input: e.input,
    output: e.output,
    initialValue: e.initialValue ?? true,
    render() {
      const i = e.withGuide ?? settings.withGuide, u = `${symbol(this.state)}  `, l = i ? `${styleText2("gray", S_BAR)}  ` : "", f = wrapTextWithPrefix(e.output, e.message, l, u), s = `${i ? `${styleText2("gray", S_BAR)}
` : ""}${f}
`, c = this.value ? a : o;
      switch (this.state) {
        case "submit":
          return `${s}${i ? `${styleText2("gray", S_BAR)}  ` : ""}${styleText2("dim", c)}`;
        case "cancel":
          return `${s}${i ? `${styleText2("gray", S_BAR)}  ` : ""}${styleText2(["strikethrough", "dim"], c)}${i ? `
${styleText2("gray", S_BAR)}` : ""}`;
        default: {
          const r = i ? `${styleText2("cyan", S_BAR)}  ` : "", g = i ? styleText2("cyan", S_BAR_END) : "";
          return `${s}${r}${this.value ? `${styleText2("green", S_RADIO_ACTIVE)} ${a}` : `${styleText2("dim", S_RADIO_INACTIVE)} ${styleText2("dim", a)}`}${e.vertical ? i ? `
${styleText2("cyan", S_BAR)}  ` : `
` : ` ${styleText2("dim", "/")} `}${this.value ? `${styleText2("dim", S_RADIO_INACTIVE)} ${styleText2("dim", o)}` : `${styleText2("green", S_RADIO_ACTIVE)} ${o}`}
${g}
`;
        }
      }
    }
  }).prompt();
};
var date = (e) => {
  const r = e.validate;
  return new U({
    ...e,
    validate(t) {
      if (t === undefined)
        return e.defaultValue !== undefined ? undefined : r ? runValidation(r, t) : settings.date.messages.required;
      const o = (i) => i.toISOString().slice(0, 10);
      if (e.minDate && o(t) < o(e.minDate))
        return settings.date.messages.afterMin(e.minDate);
      if (e.maxDate && o(t) > o(e.maxDate))
        return settings.date.messages.beforeMax(e.maxDate);
      if (r)
        return runValidation(r, t);
    },
    render() {
      const t = (e?.withGuide ?? settings.withGuide) !== false, i = `${`${t ? `${styleText2("gray", S_BAR)}
` : ""}${symbol(this.state)}  `}${e.message}
`, l = this.state !== "initial" ? this.state : "active", d = b2(this, l), c = this.value instanceof Date ? this.formattedValue : "";
      switch (this.state) {
        case "error": {
          const a = this.error ? `  ${styleText2("yellow", this.error)}` : "", s = t ? `${styleText2("yellow", S_BAR)}  ` : "", f = t ? styleText2("yellow", S_BAR_END) : "";
          return `${i.trim()}
${s}${d}
${f}${a}
`;
        }
        case "submit": {
          const a = c ? `  ${styleText2("dim", c)}` : "";
          return `${i}${t ? styleText2("gray", S_BAR) : ""}${a}`;
        }
        case "cancel": {
          const a = c ? `  ${styleText2(["strikethrough", "dim"], c)}` : "", s = t ? styleText2("gray", S_BAR) : "";
          return `${i}${s}${a}${c.trim() ? `
${s}` : ""}`;
        }
        default: {
          const a = t ? `${styleText2("cyan", S_BAR)}  ` : "", s = t ? styleText2("cyan", S_BAR_END) : "", f = t ? `${styleText2("cyan", S_BAR)}  ` : "";
          return `${i}${a}${d}${this.inlineError ? `
${f}${styleText2("yellow", this.inlineError)}` : ""}
${s}
`;
        }
      }
    }
  }).prompt();
};
function b2(e, r) {
  const { segmentValues: t, segmentCursor: o } = e;
  if (r === "submit" || r === "cancel")
    return e.formattedValue;
  const i = styleText2("gray", e.separator);
  return e.segments.map((l, d) => {
    const c = d === o.segmentIndex && !["submit", "cancel"].includes(r), a = p2[l.type];
    return x(t[l.type], {
      isActive: c,
      label: a
    });
  }).join(i);
}
function x(e, r) {
  const t = !e || e.replace(/_/g, "") === "";
  return r.isActive ? styleText2("inverse", t ? r.label : e.replace(/_/g, " ")) : t ? styleText2("dim", r.label) : e.replace(/_/g, styleText2("dim", " "));
}
var p2 = {
  year: "yyyy",
  month: "mm",
  day: "dd"
};
var group = async (o, r) => {
  const t = {}, p = Object.keys(o);
  for (const e of p) {
    const n = await (0, o[e])({ results: t })?.catch((a) => {
      throw a;
    });
    if (typeof r?.onCancel == "function" && isCancel(n)) {
      t[e] = "canceled", r.onCancel({ results: t });
      continue;
    }
    t[e] = n;
  }
  return t;
};
var MULTISELECT_INSTRUCTIONS = [
  `${styleText2("dim", "\u2191/\u2193")} to navigate`,
  `${styleText2("dim", "Space:")} select`,
  `${styleText2("dim", "Enter:")} confirm`
];
var m2 = (n, u) => n.split(`
`).map((d) => u(d)).join(`
`);
var multiselect = (n) => {
  const u = (t, a) => {
    const r = t.label ?? String(t.value);
    return a === "disabled" ? `${styleText2("gray", S_CHECKBOX_INACTIVE)} ${m2(r, (o) => styleText2(["strikethrough", "gray"], o))}${t.hint ? ` ${styleText2("dim", `(${t.hint ?? "disabled"})`)}` : ""}` : a === "active" ? `${styleText2("cyan", S_CHECKBOX_ACTIVE)} ${r}${t.hint ? ` ${styleText2("dim", `(${t.hint})`)}` : ""}` : a === "selected" ? `${styleText2("green", S_CHECKBOX_SELECTED)} ${m2(r, (o) => styleText2("dim", o))}${t.hint ? ` ${styleText2("dim", `(${t.hint})`)}` : ""}` : a === "cancelled" ? `${m2(r, (o) => styleText2(["strikethrough", "dim"], o))}` : a === "active-selected" ? `${styleText2("green", S_CHECKBOX_SELECTED)} ${r}${t.hint ? ` ${styleText2("dim", `(${t.hint})`)}` : ""}` : a === "submitted" ? `${m2(r, (o) => styleText2("dim", o))}` : `${styleText2("dim", S_CHECKBOX_INACTIVE)} ${m2(r, (o) => styleText2("dim", o))}`;
  }, d = n.required ?? true, x = n.showInstructions ?? true;
  return new a({
    options: n.options,
    signal: n.signal,
    input: n.input,
    output: n.output,
    initialValues: n.initialValues,
    required: d,
    cursorAt: n.cursorAt,
    validate(t) {
      if (d && (t === undefined || t.length === 0))
        return `Please select at least one option.
${styleText2("reset", styleText2("dim", `Press ${styleText2([
          "gray",
          "bgWhite",
          "inverse"
        ], " space ")} to select, ${styleText2("gray", styleText2("bgWhite", styleText2("inverse", " enter ")))} to submit`))}`;
    },
    render() {
      const t = n.withGuide ?? settings.withGuide, a = wrapTextWithPrefix(n.output, n.message, t ? `${symbolBar(this.state)}  ` : "", `${symbol(this.state)}  `), r = `${t ? `${styleText2("gray", S_BAR)}
` : ""}${a}
`, o = this.value ?? [], g = (i, l) => {
        if (i.disabled)
          return u(i, "disabled");
        const s = o.includes(i.value);
        return l && s ? u(i, "active-selected") : s ? u(i, "selected") : u(i, l ? "active" : "inactive");
      };
      switch (this.state) {
        case "submit": {
          const i = this.options.filter(({ value: s }) => o.includes(s)).map((s) => u(s, "submitted")).join(styleText2("dim", ", ")) || styleText2("dim", "none");
          return `${r}${wrapTextWithPrefix(n.output, i, t ? `${styleText2("gray", S_BAR)}  ` : "")}`;
        }
        case "cancel": {
          const i = this.options.filter(({ value: s }) => o.includes(s)).map((s) => u(s, "cancelled")).join(styleText2("dim", ", "));
          if (i.trim() === "")
            return `${r}${styleText2("gray", S_BAR)}`;
          return `${r}${wrapTextWithPrefix(n.output, i, t ? `${styleText2("gray", S_BAR)}  ` : "")}${t ? `
${styleText2("gray", S_BAR)}` : ""}`;
        }
        case "error": {
          const i = t ? `${styleText2("yellow", S_BAR)}  ` : "", l = this.error.split(`
`).map(($, v) => v === 0 ? `${t ? `${styleText2("yellow", S_BAR_END)}  ` : ""}${styleText2("yellow", $)}` : `   ${$}`).join(`
`), s = r.split(`
`).length, h = l.split(`
`).length + 1;
          return `${r}${i}${limitOptions({
            output: n.output,
            options: this.options,
            cursor: this.cursor,
            maxItems: n.maxItems,
            columnPadding: i.length,
            rowPadding: s + h,
            style: g
          }).join(`
${i}`)}
${l}
`;
        }
        default: {
          const i = t ? `${styleText2("cyan", S_BAR)}  ` : "", l = r.split(`
`).length, s = x ? formatInstructionFooter(n.output, MULTISELECT_INSTRUCTIONS, t) : t ? [styleText2("cyan", S_BAR_END)] : [], h = s.join(`
`), $ = s.length + 1;
          return `${r}${i}${limitOptions({
            output: n.output,
            options: this.options,
            cursor: this.cursor,
            maxItems: n.maxItems,
            columnPadding: i.length,
            rowPadding: l + $,
            style: g
          }).join(`
${i}`)}
${h}
`;
        }
      }
    }
  }).prompt();
};
var groupMultiselect = (r) => {
  const { selectableGroups: f = true, groupSpacing: x = 0 } = r, d = (n, l, p = []) => {
    const a = n.label ?? String(n.value), t = typeof n.group == "string", u = t && (p[p.indexOf(n) + 1] ?? { group: true }), s = t && u && u.group === true;
    let o = "", c = "";
    t && (f ? (o = s ? `${S_BAR_END} ` : `${S_BAR} `, c = s ? "  " : `${S_BAR} `) : o = "  ");
    let i = "";
    if (x > 0 && !t && (i = `
`.repeat(x)), l === "active")
      return wrapTextWithPrefix(r.output, `${a}${n.hint ? ` ${styleText2("dim", `(${n.hint})`)}` : ""}`, `${i}${styleText2("dim", o)} `, `${i}${styleText2("dim", o)}${styleText2("cyan", S_CHECKBOX_ACTIVE)} `, `${i}${styleText2("dim", c)} `);
    if (l === "group-active")
      return wrapTextWithPrefix(r.output, a, `${i}${o} `, `${i}${o}${styleText2("cyan", S_CHECKBOX_ACTIVE)} `, `${i}${c} `, (m) => styleText2("dim", m));
    if (l === "group-active-selected")
      return wrapTextWithPrefix(r.output, a, `${i}${o} `, `${i}${o}${styleText2("green", S_CHECKBOX_SELECTED)} `, `${i}${c} `, (m) => styleText2("dim", m));
    if (l === "selected") {
      const m = t || f ? styleText2("green", S_CHECKBOX_SELECTED) : "";
      return wrapTextWithPrefix(r.output, `${a}${n.hint ? ` (${n.hint})` : ""}`, `${i}${styleText2("dim", o)} `, `${i}${styleText2("dim", o)}${m} `, `${i}${styleText2("dim", c)} `, (I) => styleText2("dim", I));
    }
    if (l === "cancelled")
      return `${styleText2(["strikethrough", "dim"], a)}`;
    if (l === "active-selected")
      return wrapTextWithPrefix(r.output, `${a}${n.hint ? ` ${styleText2("dim", `(${n.hint})`)}` : ""}`, `${i}${styleText2("dim", o)} `, `${i}${styleText2("dim", o)}${styleText2("green", S_CHECKBOX_SELECTED)} `, `${i}${styleText2("dim", c)} `);
    if (l === "submitted")
      return `${styleText2("dim", a)}`;
    const h = t || f ? styleText2("dim", S_CHECKBOX_INACTIVE) : "";
    return wrapTextWithPrefix(r.output, a, `${i}${styleText2("dim", o)} `, `${i}${styleText2("dim", o)}${h} `, `${i}${styleText2("dim", c)} `, (m) => styleText2("dim", m));
  }, y = r.required ?? true, S = r.showInstructions ?? true;
  return new u$1({
    options: r.options,
    signal: r.signal,
    input: r.input,
    output: r.output,
    initialValues: r.initialValues,
    required: y,
    cursorAt: r.cursorAt,
    selectableGroups: f,
    validate(n) {
      if (y && (n === undefined || n.length === 0))
        return `Please select at least one option.
${styleText2("reset", styleText2("dim", `Press ${styleText2([
          "gray",
          "bgWhite",
          "inverse"
        ], " space ")} to select, ${styleText2("gray", styleText2(["bgWhite", "inverse"], " enter "))} to submit`))}`;
    },
    render() {
      const n = r.withGuide ?? settings.withGuide, l = `${n ? `${styleText2("gray", S_BAR)}
` : ""}${symbol(this.state)}  ${r.message}
`, p = this.value ?? [], a = (t, u) => {
        const s = this.options, o = p.includes(t.value) || t.group === true && this.isGroupSelected(`${t.value}`);
        return !u && typeof t.group == "string" && this.options[this.cursor]?.value === t.group ? d(t, o ? "group-active-selected" : "group-active", s) : u && o ? d(t, "active-selected", s) : o ? d(t, "selected", s) : d(t, u ? "active" : "inactive", s);
      };
      switch (this.state) {
        case "submit": {
          const t = this.options.filter(({ value: s }) => p.includes(s)).map((s) => d(s, "submitted")), u = t.length === 0 ? "" : `  ${t.join(styleText2("dim", ", "))}`;
          return `${l}${n ? styleText2("gray", S_BAR) : ""}${u}`;
        }
        case "cancel": {
          const t = this.options.filter(({ value: u }) => p.includes(u)).map((u) => d(u, "cancelled")).join(styleText2("dim", ", "));
          return `${l}${n ? `${styleText2("gray", S_BAR)}  ` : ""}${t.trim() ? `${t}${n ? `
${styleText2("gray", S_BAR)}` : ""}` : ""}`;
        }
        case "error": {
          const t = n ? `${styleText2("yellow", S_BAR)}  ` : "", u = this.error.split(`
`).map((i, h) => h === 0 ? `${n ? `${styleText2("yellow", S_BAR_END)}  ` : ""}${styleText2("yellow", i)}` : `   ${i}`).join(`
`), s = l.split(`
`).length, o = u.split(`
`).length + 1;
          return `${l}${t}${limitOptions({
            output: r.output,
            options: this.options,
            cursor: this.cursor,
            maxItems: r.maxItems,
            columnPadding: t.length,
            rowPadding: s + o,
            style: a
          }).join(`
${t}`)}
${u}
`;
        }
        default: {
          const t = n ? `${styleText2("cyan", S_BAR)}  ` : "", u = l.split(`
`).length, s = S ? formatInstructionFooter(r.output, MULTISELECT_INSTRUCTIONS, n) : n ? [styleText2("cyan", S_BAR_END)] : [], o = s.join(`
`), c = s.length + 1;
          return `${l}${t}${limitOptions({
            output: r.output,
            options: this.options,
            cursor: this.cursor,
            maxItems: r.maxItems,
            columnPadding: t.length,
            rowPadding: u + c,
            style: a
          }).join(`
${t}`)}
${o}
`;
        }
      }
    }
  }).prompt();
};
var log = {
  message: (s = [], { symbol: e = styleText2("gray", S_BAR), secondarySymbol: r = styleText2("gray", S_BAR), output: m = process.stdout, spacing: l = 1, withGuide: c } = {}) => {
    const t = [], o = c ?? settings.withGuide, f = o ? r : "", O = o ? `${e}  ` : "", u = o ? `${r}  ` : "";
    for (let i = 0;i < l; i++)
      t.push(f);
    const g = Array.isArray(s) ? s : s.split(`
`);
    if (g.length > 0) {
      const [i, ...y] = g;
      i.length > 0 ? t.push(`${O}${i}`) : t.push(o ? e : "");
      for (const p of y)
        p.length > 0 ? t.push(`${u}${p}`) : t.push(o ? r : "");
    }
    m.write(`${t.join(`
`)}
`);
  },
  info: (s, e) => {
    log.message(s, {
      ...e,
      symbol: styleText2("blue", S_INFO)
    });
  },
  success: (s, e) => {
    log.message(s, {
      ...e,
      symbol: styleText2("green", S_SUCCESS)
    });
  },
  step: (s, e) => {
    log.message(s, {
      ...e,
      symbol: styleText2("green", S_STEP_SUBMIT)
    });
  },
  warn: (s, e) => {
    log.message(s, {
      ...e,
      symbol: styleText2("yellow", S_WARN)
    });
  },
  warning: (s, e) => {
    log.warn(s, e);
  },
  error: (s, e) => {
    log.message(s, {
      ...e,
      symbol: styleText2("red", S_ERROR)
    });
  }
};
var cancel = (o = "", t) => {
  const i = t?.output ?? process.stdout, e = t?.withGuide ?? settings.withGuide ? `${styleText2("gray", S_BAR_END)}  ` : "";
  i.write(`${e}${styleText2("red", o)}

`);
};
var intro = (o = "", t) => {
  const i = t?.output ?? process.stdout, e = t?.withGuide ?? settings.withGuide ? `${styleText2("gray", S_BAR_START)}  ` : "";
  i.write(`${e}${o}
`);
};
var outro = (o = "", t) => {
  const i = t?.output ?? process.stdout, e = t?.withGuide ?? settings.withGuide ? `${styleText2("gray", S_BAR)}
${styleText2("gray", S_BAR_END)}  ` : "";
  i.write(`${e}${o}

`);
};
var multiline = (e) => new h({
  validate: e.validate,
  placeholder: e.placeholder,
  defaultValue: e.defaultValue,
  initialValue: e.initialValue,
  showSubmit: e.showSubmit,
  output: e.output,
  signal: e.signal,
  input: e.input,
  render() {
    const i = e?.withGuide ?? settings.withGuide, o = `${`${i ? `${styleText2("gray", S_BAR)}
` : ""}${symbol(this.state)}  `}${e.message}
`, h = e.placeholder && e.placeholder.length > 0 ? styleText2("inverse", e.placeholder[0]) + styleText2("dim", e.placeholder.slice(1)) : styleText2(["inverse", "hidden"], "_"), a = this.userInput ? this.userInputWithCursor : h, l = this.value ?? "", d = e.showSubmit ? `
  ${styleText2(this.focused === "submit" ? "cyan" : "dim", "[ submit ]")}` : "";
    switch (this.state) {
      case "error": {
        const n = `${styleText2("yellow", S_BAR)}  `;
        return `${o}${i ? wrapTextWithPrefix(e.output, a, n, undefined) : a}
${styleText2("yellow", S_BAR_END)}  ${styleText2("yellow", this.error)}${d}
`;
      }
      case "submit": {
        const n = `${styleText2("gray", S_BAR)}  `;
        return `${o}${i ? wrapTextWithPrefix(e.output, l, n, undefined, undefined, (u) => styleText2("dim", u)) : l ? styleText2("dim", l) : ""}`;
      }
      case "cancel": {
        const n = `${styleText2("gray", S_BAR)}  `;
        return `${o}${i ? wrapTextWithPrefix(e.output, l, n, undefined, undefined, (u) => styleText2(["strikethrough", "dim"], u)) : l ? styleText2(["strikethrough", "dim"], l) : ""}`;
      }
      default: {
        const n = i ? `${styleText2("cyan", S_BAR)}  ` : "", r = i ? styleText2("cyan", S_BAR_END) : "";
        return `${o}${i ? wrapTextWithPrefix(e.output, a, n) : a}
${r}${d}
`;
      }
    }
  }
}).prompt();
var W = (o) => o;
var C2 = (o, e, s) => {
  const a = {
    hard: true,
    trim: false
  }, i = wrapAnsi(o, e, a).split(`
`), c = i.reduce((n, t) => Math.max(fastStringWidth(t), n), 0), g = e - (i.map(s).reduce((n, t) => Math.max(fastStringWidth(t), n), 0) - c);
  return wrapAnsi(o, g, a);
};
var note = (o = "", e = "", s) => {
  const a = s?.output ?? process$1.stdout, i = s?.withGuide ?? settings.withGuide, c = s?.format ?? W, g = [
    "",
    ...C2(o, getColumns(a) - 6, c).split(`
`).map(c),
    ""
  ], n = fastStringWidth(e), t = Math.max(g.reduce((m, F) => {
    const O = fastStringWidth(F);
    return O > m ? O : m;
  }, 0), n) + 2, h = g.map((m) => `${styleText2("gray", S_BAR)}  ${m}${" ".repeat(t - fastStringWidth(m))}${styleText2("gray", S_BAR)}`).join(`
`), T = i ? `${styleText2("gray", S_BAR)}
` : "", l$1 = i ? S_CONNECT_LEFT : S_CORNER_BOTTOM_LEFT;
  a.write(`${T}${styleText2("green", S_STEP_SUBMIT)}  ${styleText2("reset", e)} ${styleText2("gray", S_BAR_H.repeat(Math.max(t - n - 1, 1)) + S_CORNER_TOP_RIGHT)}
${h}
${styleText2("gray", l$1 + S_BAR_H.repeat(t + 2) + S_CORNER_BOTTOM_RIGHT)}
`);
};
var password = (e) => new u({
  validate: e.validate,
  mask: e.mask ?? S_PASSWORD_MASK,
  signal: e.signal,
  input: e.input,
  output: e.output,
  render() {
    const r = e.withGuide ?? settings.withGuide, o = `${r ? `${styleText2("gray", S_BAR)}
` : ""}${symbol(this.state)}  ${e.message}
`, m = this.userInputWithCursor, i = this.masked;
    switch (this.state) {
      case "error": {
        const s = r ? `${styleText2("yellow", S_BAR)}  ` : "", n = r ? `${styleText2("yellow", S_BAR_END)}  ` : "", d = i ?? "";
        return e.clearOnError && this.clear(), `${o.trim()}
${s}${d}
${n}${styleText2("yellow", this.error)}
`;
      }
      case "submit":
        return `${o}${r ? `${styleText2("gray", S_BAR)}  ` : ""}${i ? styleText2("dim", i) : ""}`;
      case "cancel":
        return `${o}${r ? `${styleText2("gray", S_BAR)}  ` : ""}${i ? styleText2(["strikethrough", "dim"], i) : ""}${i && r ? `
${styleText2("gray", S_BAR)}` : ""}`;
      default:
        return `${o}${r ? `${styleText2("cyan", S_BAR)}  ` : ""}${m}
${r ? styleText2("cyan", S_BAR_END) : ""}
`;
    }
  }
}).prompt();
var path = (e) => {
  const a = e.validate;
  return autocomplete({
    ...e,
    initialUserInput: e.initialValue ?? e.root ?? process.cwd(),
    maxItems: 5,
    completeOnTab: true,
    validate(t) {
      if (!Array.isArray(t)) {
        if (!t)
          return "Please select a path";
        if (a)
          return runValidation(a, t);
      }
    },
    options() {
      const t = this.userInput;
      if (t === "")
        return [];
      try {
        let i;
        const o = t.endsWith("/") || t.endsWith("\\");
        existsSync2(t) ? lstatSync(t).isDirectory() && (!e.directory || o) ? i = t : i = dirname3(t) : i = dirname3(t);
        const m = t.length > 1 && o ? t.slice(0, -1) : t;
        return readdirSync2(i).map((r) => {
          const n = join3(i, r);
          return {
            name: r,
            path: n,
            isDirectory: lstatSync(n).isDirectory()
          };
        }).filter(({ path: r, isDirectory: n }) => r.startsWith(m) && (n || !e.directory)).map((r) => ({ value: r.path }));
      } catch {
        return [];
      }
    }
  });
};
var Y = 30000;
var Z = (c) => styleText2("magenta", c);
var spinner = ({ indicator: c = "dots", onCancel: b, output: n = process.stdout, cancelMessage: _, errorMessage: C, frames: M = unicode ? [
  "\u25D2",
  "\u25D0",
  "\u25D3",
  "\u25D1"
] : [
  "\u2022",
  "o",
  "O",
  "0"
], delay: O = unicode ? 80 : 120, signal: g, ...E } = {}) => {
  const u = isCI(), h = isAccessible(E.accessible);
  let x, I, p = false, l = false, r = "", v, w = performance.now();
  const y = getColumns(n), F = E?.styleFrame ?? Z, S = (e) => {
    const s = e > 1 ? C ?? settings.messages.error : _ ?? settings.messages.cancel;
    l = e === 1, p && (m(s, e), l && typeof b == "function" && b());
  }, $ = () => S(2), a = () => S(1), H = () => {
    process.on("uncaughtExceptionMonitor", $), process.on("unhandledRejection", $), process.on("SIGINT", a), process.on("SIGTERM", a), process.on("exit", S), g && g.addEventListener("abort", a);
  }, B = () => {
    process.removeListener("uncaughtExceptionMonitor", $), process.removeListener("unhandledRejection", $), process.removeListener("SIGINT", a), process.removeListener("SIGTERM", a), process.removeListener("exit", S), g && g.removeEventListener("abort", a);
  }, R = () => {
    if (v === undefined)
      return;
    u && n.write(`
`);
    const s = wrapAnsi(v, y, {
      hard: true,
      trim: false
    }).split(`
`);
    s.length > 1 && n.write(cursor.up(s.length - 1)), n.write(cursor.to(0)), n.write(erase.down());
  }, L = (e) => e.replace(/\.+$/, ""), T = (e) => {
    const s = (performance.now() - e) / 1000, i = Math.floor(s / 60), t = Math.floor(s % 60);
    return i > 0 ? `[${i}m ${t}s]` : `[${t}s]`;
  }, N = E.withGuide ?? settings.withGuide, P = (e = "") => {
    if (p = true, l = false, r = L(e), w = performance.now(), H(), h) {
      r !== "" && n.write(`${r}
`), I = setInterval(() => {
        n.write(r === "" ? `still working
` : `still working: ${r}
`);
      }, Y);
      return;
    }
    x = block({ output: n }), N && n.write(`${styleText2("gray", S_BAR)}
`);
    let s = 0, i = 0;
    I = setInterval(() => {
      if (u && r === v)
        return;
      R(), v = r;
      const t = F(M[s]);
      let o;
      if (u)
        o = `${t}  ${r}...`;
      else if (c === "timer")
        o = `${t}  ${r} ${T(w)}`;
      else {
        const j = ".".repeat(Math.floor(i)).slice(0, 3);
        o = `${t}  ${r}${j}`;
      }
      const D = wrapAnsi(o, y, {
        hard: true,
        trim: false
      });
      n.write(D), s = s + 1 < M.length ? s + 1 : 0, i = i < 4 ? i + 0.125 : 0;
    }, O);
  }, m = (e = "", s = 0, i = false) => {
    if (p) {
      if (p = false, l = s === 1, clearInterval(I), h || R(), r = e ?? r, !i)
        if (h) {
          const t = s === 1 ? _ ?? settings.messages.cancel : s === 2 ? C ?? settings.messages.error : "Done", o = r || t;
          c === "timer" ? n.write(`${o} ${T(w)}
`) : n.write(`${o}
`);
        } else {
          const t = s === 0 ? styleText2("green", S_STEP_SUBMIT) : s === 1 ? styleText2("red", S_STEP_CANCEL) : styleText2("red", S_STEP_ERROR);
          c === "timer" ? n.write(`${t}  ${r} ${T(w)}
`) : n.write(`${t}  ${r}
`);
        }
      B(), x?.();
    }
  };
  return {
    start: P,
    stop: (e = "") => m(e, 0),
    message: (e = "") => {
      r = L(e ?? r);
    },
    cancel: (e = "") => m(e, 1),
    error: (e = "") => m(e, 2),
    clear: () => m("", 0, true),
    get isCancelled() {
      return l;
    }
  };
};
var u2 = {
  light: unicodeOr("\u2500", "-"),
  heavy: unicodeOr("\u2501", "="),
  block: unicodeOr("\u2588", "#")
};
function progress({ style: o = "heavy", max: d = 100, size: v = 40, ...x } = {}) {
  const r = spinner(x);
  let a = 0, n = "";
  const c = Math.max(1, d), l = Math.max(1, v), S = (t) => {
    switch (t) {
      case "initial":
      case "active":
        return (e) => styleText2("magenta", e);
      case "error":
      case "cancel":
        return (e) => styleText2("red", e);
      case "submit":
        return (e) => styleText2("green", e);
      default:
        return (e) => styleText2("magenta", e);
    }
  }, p = (t, e) => {
    const m = Math.floor(a / c * l);
    return `${S(t)(u2[o].repeat(m))}${styleText2("dim", u2[o].repeat(l - m))} ${e}`;
  }, h = (t = "") => {
    n = t, r.start(p("initial", t));
  }, g = (t = 1, e) => {
    a = Math.min(c, t + a), r.message(p("active", e ?? n)), n = e ?? n;
  };
  return {
    start: h,
    stop: r.stop,
    cancel: r.cancel,
    error: r.error,
    clear: r.clear,
    advance: g,
    get isCancelled() {
      return r.isCancelled;
    },
    message: (t) => g(0, t)
  };
}
var SELECT_INSTRUCTIONS = [`${styleText2("dim", "\u2191/\u2193")} to navigate`, `${styleText2("dim", "Enter:")} confirm`];
var c2 = (t, o) => t.includes(`
`) ? t.split(`
`).map((d) => o(d)).join(`
`) : o(t);
var select = (t) => {
  const o = (n, m) => {
    if (n === undefined)
      return "";
    const s = n.label ?? String(n.value);
    switch (m) {
      case "disabled":
        return `${styleText2("gray", S_RADIO_INACTIVE)} ${c2(s, (i) => styleText2("gray", i))}${n.hint ? ` ${styleText2("dim", `(${n.hint ?? "disabled"})`)}` : ""}`;
      case "selected":
        return `${c2(s, (i) => styleText2("dim", i))}`;
      case "active":
        return `${styleText2("green", S_RADIO_ACTIVE)} ${s}${n.hint ? ` ${styleText2("dim", `(${n.hint})`)}` : ""}`;
      case "cancelled":
        return `${c2(s, (i) => styleText2(["strikethrough", "dim"], i))}`;
      default:
        return `${styleText2("dim", S_RADIO_INACTIVE)} ${c2(s, (i) => styleText2("dim", i))}`;
    }
  }, d = t.showInstructions ?? true;
  return new n$1({
    options: t.options,
    signal: t.signal,
    input: t.input,
    output: t.output,
    initialValue: t.initialValue,
    render() {
      const n = t.withGuide ?? settings.withGuide, m = `${symbol(this.state)}  `, s = `${symbolBar(this.state)}  `, i = wrapTextWithPrefix(t.output, t.message, s, m), u = `${n ? `${styleText2("gray", S_BAR)}
` : ""}${i}
`;
      switch (this.state) {
        case "submit": {
          const r = n ? `${styleText2("gray", S_BAR)}  ` : "";
          return `${u}${wrapTextWithPrefix(t.output, o(this.options[this.cursor], "selected"), r)}`;
        }
        case "cancel": {
          const r = n ? `${styleText2("gray", S_BAR)}  ` : "";
          return `${u}${wrapTextWithPrefix(t.output, o(this.options[this.cursor], "cancelled"), r)}${n ? `
${styleText2("gray", S_BAR)}` : ""}`;
        }
        default: {
          const r = n ? `${styleText2("cyan", S_BAR)}  ` : "", a = u.split(`
`).length, p = d ? formatInstructionFooter(t.output, SELECT_INSTRUCTIONS, n) : n ? [styleText2("cyan", S_BAR_END)] : [], f = p.join(`
`), b = p.length + 1;
          return `${u}${r}${limitOptions({
            output: t.output,
            cursor: this.cursor,
            options: this.options,
            maxItems: t.maxItems,
            columnPadding: r.length,
            rowPadding: a + b,
            style: (g, x) => o(g, g.disabled ? "disabled" : x ? "active" : "inactive")
          }).join(`
${r}`)}
${f}
`;
        }
      }
    }
  }).prompt();
};
var selectKey = (i) => {
  const c2 = (e, a = "inactive") => {
    if (e === undefined)
      return "";
    const n = e.label ?? String(e.value);
    return a === "disabled" ? `${styleText2("dim", ` ${e.value} `)} ${styleText2("gray", n)}${e.hint ? ` ${styleText2("dim", `(${e.hint})`)}` : ""}` : a === "selected" ? `${styleText2("dim", n)}` : a === "cancelled" ? `${styleText2(["strikethrough", "dim"], n)}` : a === "active" ? `${styleText2(["bgCyan", "gray"], ` ${e.value} `)} ${n}${e.hint ? ` ${styleText2("dim", `(${e.hint})`)}` : ""}` : `${styleText2([
      "gray",
      "bgWhite",
      "inverse"
    ], ` ${e.value} `)} ${n}${e.hint ? ` ${styleText2("dim", `(${e.hint})`)}` : ""}`;
  };
  return new c({
    options: i.options,
    signal: i.signal,
    input: i.input,
    output: i.output,
    initialValue: i.initialValue,
    caseSensitive: i.caseSensitive,
    render() {
      const e = i.withGuide ?? settings.withGuide, a = `${e ? `${styleText2("gray", S_BAR)}
` : ""}${symbol(this.state)}  ${i.message}
`;
      switch (this.state) {
        case "submit": {
          const n = e ? `${styleText2("gray", S_BAR)}  ` : "", r = this.options.find((l) => l.value === this.value) ?? i.options[0];
          return `${a}${wrapTextWithPrefix(i.output, c2(r, "selected"), n)}`;
        }
        case "cancel": {
          const n = e ? `${styleText2("gray", S_BAR)}  ` : "";
          return `${a}${wrapTextWithPrefix(i.output, c2(this.options[0], "cancelled"), n)}${e ? `
${styleText2("gray", S_BAR)}` : ""}`;
        }
        default: {
          const n = e ? `${styleText2("cyan", S_BAR)}  ` : "", r = e ? styleText2("cyan", S_BAR_END) : "";
          return `${a}${this.options.map((l, $) => wrapTextWithPrefix(i.output, c2(l, l.disabled ? "disabled" : $ === this.cursor ? "active" : "inactive"), n)).join(`
`)}
${r}
`;
        }
      }
    }
  }).prompt();
};
var i = `${styleText2("gray", S_BAR)}  `;
var stream = {
  message: async (e, { symbol: l = styleText2("gray", S_BAR) } = {}) => {
    process.stdout.write(`${styleText2("gray", S_BAR)}
${l}  `);
    let s = 3;
    for await (let r of e) {
      r = r.replace(/\n/g, `
${i}`), r.includes(`
`) && (s = 3 + stripVTControlCharacters(r.slice(r.lastIndexOf(`
`))).length);
      const o = stripVTControlCharacters(r).length;
      s + o < process.stdout.columns ? (s += o, process.stdout.write(r)) : (process.stdout.write(`
${i}${r.trimStart()}`), s = 3 + stripVTControlCharacters(r.trimStart()).length);
    }
    process.stdout.write(`
`);
  },
  info: (e) => stream.message(e, { symbol: styleText2("blue", S_INFO) }),
  success: (e) => stream.message(e, { symbol: styleText2("green", S_SUCCESS) }),
  step: (e) => stream.message(e, { symbol: styleText2("green", S_STEP_SUBMIT) }),
  warn: (e) => stream.message(e, { symbol: styleText2("yellow", S_WARN) }),
  warning: (e) => stream.warn(e),
  error: (e) => stream.message(e, { symbol: styleText2("red", S_ERROR) })
};
var tasks = async (o, e) => {
  for (const t of o) {
    if (t.enabled === false)
      continue;
    const s = spinner(e);
    s.start(t.title);
    const n = await t.task(s.message);
    s.stop(n || t.title);
  }
};
var A = (l) => l.replace(/\x1b\[(?:\d+;)*\d*[ABCDEFGHfJKSTsu]|\x1b\[(s|u)/g, "");
var taskLog = (l) => {
  const r = l.output ?? process.stdout, O = getColumns(r), i = styleText2("gray", S_BAR), p = l.spacing ?? 1, k = 3, m = l.retainLog === true, d = !isCI() && isTTY2(r);
  r.write(`${i}
`), r.write(`${styleText2("green", S_STEP_SUBMIT)}  ${l.title}
`);
  for (let e = 0;e < p; e++)
    r.write(`${i}
`);
  const n = [{
    value: "",
    full: ""
  }];
  let v = false;
  const f = (e) => {
    if (n.length === 0)
      return;
    let s = 0;
    e && (s += p + 2);
    for (const t of n) {
      const { value: o, result: a } = t;
      let g = a?.message ?? o;
      if (g.length === 0)
        continue;
      a === undefined && t.header !== undefined && t.header !== "" && (g += `
${t.header}`);
      const E = g.split(`
`).reduce((b, w) => w === "" ? b + 1 : b + Math.ceil((w.length + k) / O), 0);
      s += E;
    }
    s > 0 && (s += 1, r.write(erase.lines(s)));
  }, h = (e, s, t) => {
    const o = t ? `${e.full}
${e.value}` : e.value;
    e.header !== undefined && e.header !== "" && log.message(e.header.split(`
`).map((a) => styleText2("bold", a)), {
      output: r,
      secondarySymbol: i,
      symbol: i,
      spacing: 0
    }), log.message(o.split(`
`).map((a) => styleText2("dim", a)), {
      output: r,
      secondarySymbol: i,
      symbol: i,
      spacing: s ?? p
    });
  }, T = () => {
    for (const e of n) {
      const { header: s, value: t, full: o } = e;
      (s === undefined || s.length === 0) && t.length === 0 || h(e, undefined, m === true && o.length > 0);
    }
  }, L = (e, s, t) => {
    if (f(false), (t?.raw !== true || !v) && e.value !== "" && (e.value += `
`), e.value += A(s), v = t?.raw === true, l.limit !== undefined) {
      const o = e.value.split(`
`), a = o.length - l.limit;
      if (a > 0) {
        const g = o.splice(0, a);
        m && (e.full += (e.full === "" ? "" : `
`) + g.join(`
`));
      }
      e.value = o.join(`
`);
    }
    d && y();
  }, y = () => {
    for (const e of n)
      e.result ? e.result.status === "error" ? log.error(e.result.message, {
        output: r,
        secondarySymbol: i,
        spacing: 0
      }) : log.success(e.result.message, {
        output: r,
        secondarySymbol: i,
        spacing: 0
      }) : e.value !== "" && h(e, 0);
  }, B = (e, s) => {
    f(false), e.result = s, d && y();
  };
  return {
    message(e, s) {
      L(n[0], e, s);
    },
    group(e) {
      const s = {
        header: e,
        value: "",
        full: ""
      };
      return n.push(s), {
        message(t, o) {
          L(s, t, o);
        },
        error(t) {
          B(s, {
            status: "error",
            message: t
          });
        },
        success(t) {
          B(s, {
            status: "success",
            message: t
          });
        }
      };
    },
    error(e, s) {
      f(true), log.error(e, {
        output: r,
        secondarySymbol: i,
        spacing: 1
      }), s?.showLog !== false && T(), n.splice(1, n.length - 1), n[0].value = "", n[0].full = "";
    },
    success(e, s) {
      f(true), log.success(e, {
        output: r,
        secondarySymbol: i,
        spacing: 1
      }), s?.showLog === true && T(), n.splice(1, n.length - 1), n[0].value = "", n[0].full = "";
    }
  };
};
var text = (t) => new n({
  validate: t.validate,
  placeholder: t.placeholder,
  defaultValue: t.defaultValue,
  initialValue: t.initialValue,
  output: t.output,
  signal: t.signal,
  input: t.input,
  render() {
    const r = t?.withGuide ?? settings.withGuide, l = `${`${r ? `${styleText2("gray", S_BAR)}
` : ""}${symbol(this.state)}  `}${t.message}
`, d = t.placeholder && t.placeholder.length > 0 ? styleText2("inverse", t.placeholder[0]) + styleText2("dim", t.placeholder.slice(1)) : styleText2(["inverse", "hidden"], "_"), o = this.userInput ? this.userInputWithCursor : d, s = this.value ?? "";
    switch (this.state) {
      case "validating": {
        const n = r ? `${styleText2("cyan", S_BAR)}  ` : "", i = r ? styleText2("cyan", S_BAR_END) : "";
        return `${l}${n}${styleText2("dim", o)}
${i}  ${styleText2("dim", "Validating...")}
`;
      }
      case "error": {
        const n = this.error ? `  ${styleText2("yellow", this.error)}` : "", i = r ? `${styleText2("yellow", S_BAR)}  ` : "", c = r ? styleText2("yellow", S_BAR_END) : "";
        return `${l.trim()}
${i}${o}
${c}${n}
`;
      }
      case "submit": {
        const n = s ? `${r ? "  " : ""}${styleText2("dim", s)}` : "";
        return `${l}${r ? styleText2("gray", S_BAR) : ""}${n}`;
      }
      case "cancel": {
        const n = s ? `  ${styleText2(["strikethrough", "dim"], s)}` : "", i = r ? styleText2("gray", S_BAR) : "";
        return `${l}${i}${n}${s.trim() ? `
${i}` : ""}`;
      }
      default:
        return `${l}${r ? `${styleText2("cyan", S_BAR)}  ` : ""}${o}
${r ? styleText2("cyan", S_BAR_END) : ""}
`;
    }
  }
}).prompt();

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/prompts.mjs
init_color();
var quietMode = new AsyncLocalStorage2;
var noop = () => {};
function isQuiet() {
  return quietMode.getStore() === true;
}
var silentSpinner = {
  start: noop,
  stop: noop,
  message: noop,
  clear: noop,
  isCancelled: false
};
function suppressWhenQuiet(getFn) {
  return (...args) => {
    if (!isQuiet())
      getFn()(...args);
  };
}
function stderrWhenQuiet(getFn) {
  return (...args) => {
    if (isQuiet())
      getFn()(args[0], {
        ...args[1],
        output: process.stderr
      });
    else
      getFn()(...args);
  };
}
var p3 = {
  ...dist_exports,
  intro: suppressWhenQuiet(() => intro),
  outro: suppressWhenQuiet(() => outro),
  cancel: stderrWhenQuiet(() => cancel),
  note: suppressWhenQuiet(() => note),
  spinner: (...args) => isQuiet() ? silentSpinner : spinner(...args),
  log: {
    ...log,
    info: suppressWhenQuiet(() => log.info),
    message: suppressWhenQuiet(() => log.message),
    step: suppressWhenQuiet(() => log.step),
    success: suppressWhenQuiet(() => log.success),
    warn: stderrWhenQuiet(() => log.warn),
    error: stderrWhenQuiet(() => log.error)
  }
};
function diagnosticDetail(message) {
  if (isQuiet())
    log.message(message, { output: process.stderr });
  else
    log.message(message);
}

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/pipeline.mjs
init_color();
init_parser();
init_diagnostics();
init_git();
init_discovery();
import { readFile as readFile5 } from "fs/promises";
import { basename as basename3, dirname as dirname7, isAbsolute as isAbsolute4, join as join8, relative as relative3, sep as sep6 } from "path";

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/installer.mjs
init_discovery();
init_diagnostics();
import { access as access2, chmod, copyFile, lstat as lstat3, mkdir as mkdir3, readFile as readFile3, readdir as readdir2, readlink, realpath as realpath4, rm as rm2, stat as stat3, symlink, writeFile as writeFile2 } from "fs/promises";
import { existsSync as existsSync4 } from "fs";
import { basename as basename2, dirname as dirname5, extname, join as join6, normalize as normalize4, relative as relative2, resolve as resolve6, sep as sep4 } from "path";
import { homedir as homedir3, platform as platform2 } from "os";
function isPathSafe(basePath, targetPath) {
  const normalizedBase = normalize4(resolve6(basePath));
  const normalizedTarget = normalize4(resolve6(targetPath));
  return normalizedTarget.startsWith(normalizedBase + sep4) || normalizedTarget === normalizedBase;
}
function pathsOverlap(pathA, pathB) {
  return isPathSafe(pathA, pathB) || isPathSafe(pathB, pathA);
}
function shouldSkipProjectAgentDir(agentType, isGlobal, cwd, createMissingAgentRoot) {
  const agentConfig = agents[agentType];
  if (isGlobal || isUniversalAgent(agentType) || createMissingAgentRoot || agentConfig.createProjectSkillsDirByDefault)
    return false;
  if (agentConfig.detectProject)
    return !agentConfig.detectProject(cwd);
  const agentRoot = agentConfig.skillsDir.split("/")[0];
  return !existsSync4(join6(cwd, agentRoot));
}
async function isDirEntryOrSymlinkToDir(entry, entryPath) {
  if (entry.isDirectory())
    return true;
  if (!entry.isSymbolicLink())
    return false;
  try {
    return (await stat3(entryPath)).isDirectory();
  } catch {
    return false;
  }
}
function getCanonicalSkillsDir(global, cwd) {
  const baseDir = global ? homedir3() : cwd || process.cwd();
  return join6(baseDir, AGENTS_DIR, SKILLS_SUBDIR);
}
function getAgentBaseDir(agentType, global, cwd, subagent) {
  if (global ? readsCanonicalGlobally(agentType) : isUniversalAgent(agentType))
    return getCanonicalSkillsDir(global, cwd);
  const agent = agents[agentType];
  if (subagent && agent.subagents)
    return agent.subagents.getSkillsDir(subagent, cwd);
  const baseDir = global ? homedir3() : cwd || process.cwd();
  if (global) {
    const globalDir = agent.globalSkillsDir;
    if (globalDir === undefined)
      return join6(baseDir, agent.skillsDir);
    return globalDir;
  }
  return join6(baseDir, agent.skillsDir);
}
async function findCategoryDirSkills(path) {
  if (!(await lstat3(path).catch(() => {
    return;
  }))?.isDirectory() || existsSync4(join6(path, "SKILL.md")))
    return [];
  return (await readdir2(path).catch(() => [])).filter((name) => existsSync4(join6(path, name, "SKILL.md")));
}
async function assertNotCategoryDir(path) {
  const skills = await findCategoryDirSkills(path);
  if (skills.length > 0)
    throw diagnostics.SKILLS_CATEGORY_DIR_CONFLICT({
      path,
      skills
    });
}
async function cleanAndCreateDirectory(path) {
  await assertNotCategoryDir(path);
  try {
    await rm2(path, {
      recursive: true,
      force: true
    });
  } catch {}
  await mkdir3(path, { recursive: true });
}
async function resolveParentSymlinks(path) {
  const resolved = resolve6(path);
  const dir = dirname5(resolved);
  const base = basename2(resolved);
  try {
    const realDir = await realpath4(dir);
    return join6(realDir, base);
  } catch {
    return resolved;
  }
}
async function hasDirectorySymlink(path, referencePath) {
  let dir = resolve6(path);
  while (!isPathSafe(dir, referencePath)) {
    if ((await lstat3(dir)).isSymbolicLink())
      return true;
    const parent = dirname5(dir);
    if (parent === dir)
      break;
    dir = parent;
  }
  return false;
}
async function linksToCanonicalDir(agentDir, canonicalDir) {
  const canonical = await realpath4(canonicalDir).catch(() => {
    return;
  });
  if (!canonical || await realpath4(agentDir) !== canonical)
    return false;
  return hasDirectorySymlink(agentDir, canonicalDir);
}
async function createSymlink(target, linkPath) {
  try {
    const resolvedTarget = resolve6(target);
    const resolvedLinkPath = resolve6(linkPath);
    const [realTarget, realLinkPath] = await Promise.all([realpath4(resolvedTarget).catch(() => resolvedTarget), realpath4(resolvedLinkPath).catch(() => resolvedLinkPath)]);
    if (realTarget === realLinkPath)
      return true;
    const [realTargetWithParents, realLinkPathWithParents] = await Promise.all([resolveParentSymlinks(target), resolveParentSymlinks(linkPath)]);
    if (realTargetWithParents === realLinkPathWithParents)
      return true;
    let existingStats;
    try {
      existingStats = await lstat3(linkPath);
    } catch (err) {
      if (err && typeof err === "object" && "code" in err && err.code === "ELOOP")
        try {
          await rm2(linkPath, { force: true });
        } catch {}
    }
    if (existingStats) {
      if (existingStats.isDirectory())
        await assertNotCategoryDir(linkPath);
      try {
        if (existingStats.isSymbolicLink())
          await rm2(linkPath);
        else
          await rm2(linkPath, { recursive: true });
      } catch {}
    }
    const linkDir = dirname5(linkPath);
    await mkdir3(linkDir, { recursive: true });
    const realLinkDir = await realpath4(linkDir).catch(() => linkDir);
    const relativePath = relative2(realLinkDir, target);
    const symlinkType = platform2() === "win32" ? "junction" : undefined;
    await symlink(symlinkType === "junction" ? resolvedTarget : relativePath, linkPath, symlinkType);
    return true;
  } catch (error) {
    if (diagnostics.SKILLS_CATEGORY_DIR_CONFLICT.is(error))
      throw error;
    return false;
  }
}
var UNSAFE_NAME_ERROR = "Invalid skill name: potential path traversal detected";
function installFailure(path, mode, error) {
  return {
    success: false,
    path,
    mode,
    error: typeof error === "string" ? error : error instanceof Error ? error.message : "Unknown error"
  };
}
function globalUnsupported(agentType, mode) {
  return installFailure("", mode, `${agents[agentType].displayName} does not support global skill installation`);
}
function resolveInstallTarget(rawName, agentType, options) {
  const isGlobal = options.global ?? false;
  const cwd = options.cwd || process.cwd();
  const installMode = options.mode ?? "symlink";
  if (isGlobal && !supportsGlobalInstall(agentType))
    return globalUnsupported(agentType, installMode);
  const skillName = sanitizeName(rawName);
  const agentBase = getAgentBaseDir(agentType, isGlobal, cwd, options.subagent);
  const agentDir = join6(agentBase, skillName);
  const canonicalBase = agents[agentType].ownsCanonicalDir && installMode === "symlink" ? agentBase : getCanonicalSkillsDir(isGlobal, cwd);
  const canonicalDir = join6(canonicalBase, skillName);
  if (!isPathSafe(canonicalBase, canonicalDir) || !isPathSafe(agentBase, agentDir))
    return installFailure(agentDir, installMode, UNSAFE_NAME_ERROR);
  return {
    isGlobal,
    cwd,
    installMode,
    canonicalDir,
    agentDir
  };
}
async function installForAgent(name, source, agentType, options) {
  const target = resolveInstallTarget(name, agentType, options);
  if ("success" in target)
    return target;
  const { isGlobal, cwd, installMode, canonicalDir, agentDir } = target;
  const canonical = {
    success: true,
    path: canonicalDir,
    canonicalPath: canonicalDir,
    mode: source.path ? installMode : "symlink"
  };
  const skipped = {
    skipped: true,
    skipReason: "missing-agent-project-directory"
  };
  try {
    if (source.path && pathsOverlap(source.path, agentDir))
      return {
        success: true,
        path: agentDir,
        mode: installMode,
        skipped: true
      };
    const skipsAgentDir = () => shouldSkipProjectAgentDir(agentType, isGlobal, cwd, options.createMissingAgentRoot ?? false);
    if (installMode === "copy") {
      if (skipsAgentDir())
        return {
          success: true,
          path: agentDir,
          mode: "copy",
          ...skipped
        };
      await source.writeTo(agentDir);
      return {
        success: true,
        path: agentDir,
        mode: "copy"
      };
    }
    const sourceIsCanonical = !!source.path && resolve6(source.path) === resolve6(canonicalDir);
    if (source.path && !sourceIsCanonical && pathsOverlap(source.path, canonicalDir))
      return {
        ...canonical,
        skipped: true
      };
    const readsCanonical = isGlobal && readsCanonicalGlobally(agentType);
    const skipCanonicalWrite = sourceIsCanonical || options.canonicalAlreadyPrepared === true;
    if (!skipCanonicalWrite)
      await assertNotCategoryDir(canonicalDir);
    if (!readsCanonical && !skipsAgentDir())
      await assertNotCategoryDir(agentDir);
    if (!skipCanonicalWrite) {
      if (!(installMode === "link" && !!source.path && await createSymlink(source.path, canonicalDir)))
        await source.writeTo(canonicalDir);
    }
    if (readsCanonical)
      return canonical;
    if (skipsAgentDir())
      return {
        ...canonical,
        ...skipped
      };
    if (await createSymlink(canonicalDir, agentDir))
      return {
        ...canonical,
        path: agentDir
      };
    await source.writeTo(agentDir);
    return {
      ...canonical,
      path: agentDir,
      symlinkFailed: true
    };
  } catch (error) {
    return installFailure(agentDir, installMode, error);
  }
}
function installSkillForAgent(skill, agentType, options = {}) {
  return installForAgent(skill.name || basename2(skill.path), {
    path: skill.path,
    writeTo: (dir) => replaceWithSkillCopy(skill.path, dir, agentType)
  }, agentType, options);
}
async function setInstalledSkillName(path, name) {
  const stats = await lstat3(path).catch(() => null);
  if (!stats || stats.isSymbolicLink())
    return;
  const file = stats.isDirectory() ? await findSkillMdFile(path) : path;
  if (!file)
    return;
  if (!(await lstat3(file).catch(() => null))?.isFile())
    return;
  const [raw, { setFrontmatterName }] = await Promise.all([readFile3(file, "utf-8"), Promise.resolve().then(() => (init_frontmatter(), {})).then((n) => frontmatter_exports)]);
  const renamed = setFrontmatterName(raw, name);
  if (renamed !== raw)
    await writeFile2(file, renamed, "utf-8");
}
async function symlinkVerdict(root, linkPath) {
  let realTarget;
  try {
    realTarget = await realpath4(linkPath);
  } catch {
    return "broken";
  }
  return isAllowedLinkTarget(root, realTarget) ? "copy" : "outside";
}
var SKIPPED_SYMLINK = {
  broken: diagnostics.SKILLS_BROKEN_SYMLINK,
  outside: diagnostics.SKILLS_SYMLINK_OUTSIDE_SKILL
};
async function assertSkillMdCopyable(skillDir) {
  const notCopyable = (reason) => diagnostics.SKILLS_SKILL_MD_NOT_COPYABLE({ reason });
  let skillMd = join6(skillDir, "SKILL.md");
  try {
    const entries = await readdir2(skillDir);
    const match = entries.find((name) => name === "SKILL.md") ?? entries.filter((name) => name.toLowerCase() === "skill.md").sort()[0];
    if (match)
      skillMd = join6(skillDir, match);
  } catch {}
  const entry = await lstat3(skillMd).catch(() => null);
  if (!entry)
    throw notCopyable("SKILL.md is missing");
  if (!entry.isSymbolicLink())
    return;
  switch (await symlinkVerdict(await linkRoot(skillDir), skillMd)) {
    case "broken":
      throw notCopyable("SKILL.md is a broken symlink");
    case "outside":
      throw notCopyable(`SKILL.md is a symlink to ${sanitizeMetadata(await readlink(skillMd))} outside the skill directory`);
  }
}
async function replaceWithSkillCopy(src, dest, agentType) {
  await assertSkillMdCopyable(src);
  await cleanAndCreateDirectory(dest);
  await copyDirectory(src, dest, agentType);
}
async function copyDirectory(src, dest, agentType, ctx) {
  const realSrc = ctx?.realSrc ?? await realpath4(src);
  const root = ctx?.root ?? await linkRoot(src);
  if (ctx?.ancestors.has(realSrc)) {
    warn(diagnostics.SKILLS_SYMLINK_CYCLE({ path: src }));
    return;
  }
  const ancestors = new Set(ctx?.ancestors);
  ancestors.add(realSrc);
  await mkdir3(dest, { recursive: true });
  const entries = await readdir2(src, { withFileTypes: true });
  await Promise.all(entries.filter((entry) => !isExcluded(entry.name, entry.isDirectory())).map(async (entry) => {
    const srcPath = join6(src, entry.name);
    const destPath = join6(dest, entry.name);
    let isDirectory = entry.isDirectory();
    let childRealSrc;
    if (entry.isSymbolicLink()) {
      const verdict = await symlinkVerdict(root, srcPath);
      if (verdict !== "copy") {
        warn(SKIPPED_SYMLINK[verdict]({ path: srcPath }));
        return;
      }
      isDirectory = (await stat3(srcPath)).isDirectory();
      if (isDirectory && isExcluded(entry.name, true))
        return;
    } else if (isDirectory)
      childRealSrc = join6(realSrc, entry.name);
    if (isDirectory) {
      await copyDirectory(srcPath, destPath, agentType, {
        root,
        realSrc: childRealSrc,
        ancestors
      });
      return;
    }
    const transformSkillMd = agentType ? agents[agentType].transformSkillMd : undefined;
    if (transformSkillMd && entry.name.toLowerCase() === "skill.md") {
      await writeFile2(destPath, await transformSkillMd(await readFile3(srcPath, "utf-8")));
      return;
    }
    const [sourceStats] = await Promise.all([stat3(srcPath), copyFile(srcPath, destPath)]);
    await chmod(destPath, sourceStats.mode & 511);
  }));
}
function isPackagedSkill(files) {
  return files.some((file) => basename2(file.path).toLowerCase() === "skill.md");
}
function toFlatSkillFileName(installName) {
  return `${sanitizeName(installName)}.md`;
}
async function getFlatSkillMarkdown(files, transformSkillMd) {
  const raw = files.find((file) => basename2(file.path).toLowerCase() === "skill.md")?.contents ?? files.find((file) => extname(file.path).toLowerCase() === ".md")?.contents;
  if (raw === undefined)
    return "";
  return transformSkillMd ? transformSkillMd(raw) : raw;
}
function getInstallPath(skillName, agentType, options = {}) {
  const sanitized = sanitizeName(skillName);
  const targetBase = getAgentBaseDir(agentType, options.global ?? false, options.cwd, options.subagent);
  const installPath = join6(targetBase, sanitized);
  if (!isPathSafe(targetBase, installPath))
    throw diagnostics.SKILLS_UNSAFE_SKILL_NAME();
  return installPath;
}
function getCanonicalPath(skillName, options = {}) {
  const sanitized = sanitizeName(skillName);
  const canonicalBase = options.agent && agents[options.agent].ownsCanonicalDir ? getAgentBaseDir(options.agent, options.global ?? false, options.cwd, options.subagent) : getCanonicalSkillsDir(options.global ?? false, options.cwd);
  const canonicalPath = join6(canonicalBase, sanitized);
  if (!isPathSafe(canonicalBase, canonicalPath))
    throw diagnostics.SKILLS_UNSAFE_SKILL_NAME();
  return canonicalPath;
}
async function writeSkillFiles(targetDir, files, agentType, executables) {
  const safeFiles = [];
  const parentDirs = /* @__PURE__ */ new Set;
  for (const [filePath, content] of files) {
    const fullPath = join6(targetDir, filePath);
    if (!isPathSafe(targetDir, fullPath))
      continue;
    const parentDir = dirname5(fullPath);
    if (parentDir !== targetDir)
      parentDirs.add(parentDir);
    safeFiles.push({
      filePath,
      fullPath,
      parentDir,
      content
    });
  }
  if (parentDirs.size > 0)
    await Promise.all([...parentDirs].map((dir) => mkdir3(dir, { recursive: true })));
  const transformSkillMd = agents[agentType].transformSkillMd;
  await Promise.all(safeFiles.map(async ({ filePath, fullPath, content }) => {
    const shouldTransform = transformSkillMd !== undefined && typeof content === "string" && basename2(filePath).toLowerCase() === "skill.md";
    await writeFile2(fullPath, shouldTransform ? await transformSkillMd(content) : content, { mode: executables?.has(filePath) ? 493 : undefined });
  }));
}
function installFilesForAgent(installName, files, executables, agentType, options) {
  const writeTo = async (dir) => {
    await cleanAndCreateDirectory(dir);
    await writeSkillFiles(dir, files(), agentType, executables);
  };
  return installForAgent(installName, { writeTo }, agentType, options);
}
function installWellKnownSkillForAgent(skill, agentType, options = {}) {
  return installFilesForAgent(skill.installName, () => skill.files, skill.executables, agentType, options);
}
async function installBlobSkillForAgent(skill, agentType, options = {}) {
  const agent = agents[agentType];
  if (agent.supportsFlatMarkdownSkill && !isPackagedSkill(skill.files)) {
    const installMode = options.mode ?? "symlink";
    const isGlobal = options.global ?? false;
    if (isGlobal && agent.globalSkillsDir === undefined)
      return globalUnsupported(agentType, installMode);
    const agentBase = getAgentBaseDir(agentType, isGlobal, options.cwd || process.cwd(), options.subagent);
    const flatSkillPath = join6(agentBase, toFlatSkillFileName(skill.installName));
    if (!isPathSafe(agentBase, flatSkillPath))
      return installFailure(flatSkillPath, installMode, UNSAFE_NAME_ERROR);
    try {
      await mkdir3(agentBase, { recursive: true });
      await rm2(flatSkillPath, {
        recursive: true,
        force: true
      });
      await writeFile2(flatSkillPath, await getFlatSkillMarkdown(skill.files, agent.transformSkillMd), "utf-8");
      return {
        success: true,
        path: flatSkillPath,
        mode: "copy"
      };
    } catch (error) {
      return installFailure(flatSkillPath, installMode, error);
    }
  }
  return installFilesForAgent(skill.installName, () => skill.files.filter((file) => !isExcludedPath(file.path)).map((file) => [file.path, file.contents]), skill.executables, agentType, options);
}
async function listInstalledSkills(options = {}) {
  const cwd = options.cwd || process.cwd();
  const skillsMap = /* @__PURE__ */ new Map;
  const scopes = [];
  const scopeMap = /* @__PURE__ */ new Map;
  function addScope(scope) {
    const key = `${scope.global ? "g" : "p"}:${scope.path}`;
    scopes.push(scope);
    scopeMap.set(key, scope);
  }
  function addAgentDir(global, path, agent, onlyIfPresent = false) {
    const key = `${global ? "g" : "p"}:${path}`;
    const existing = scopeMap.get(key);
    if (existing) {
      if (options.includeDetails)
        existing.agentTypes?.push(agent);
    } else if (!onlyIfPresent || existsSync4(path))
      addScope({
        global,
        path,
        agentTypes: [agent]
      });
  }
  const realpathCache = /* @__PURE__ */ new Map;
  function cachedRealpath(path) {
    let pending = realpathCache.get(path);
    if (!pending) {
      pending = realpath4(path).catch(() => {
        return;
      });
      realpathCache.set(path, pending);
    }
    return pending;
  }
  async function recordSkill(skill, path, scope, installedAgents, readers, symlinked) {
    const key = `${scope}:${skill.name}`;
    let entry = skillsMap.get(key);
    if (!entry) {
      entry = {
        name: skill.name,
        description: skill.description,
        path,
        canonicalPath: path,
        scope,
        agents: [],
        ...options.includeDetails && skill.metadata && { metadata: skill.metadata }
      };
      skillsMap.set(key, entry);
    }
    for (const agent of installedAgents)
      if (!entry.agents.includes(agent))
        entry.agents.push(agent);
    if (options.includeDetails && readers.length > 0) {
      const canonicalPath = symlinked ? await cachedRealpath(path) : undefined;
      const targets = entry.targets ??= [];
      for (const agent of readers)
        if (!targets.some((target) => target.agent === agent && target.path === path))
          targets.push({
            agent,
            path,
            mode: symlinked ? "symlink" : "copy",
            ...canonicalPath && { canonicalPath }
          });
    }
  }
  const detectedAgents = await detectInstalledAgents(cwd);
  const agentFilter = options.agentFilter;
  const agentFilterSet = agentFilter ? new Set(agentFilter) : undefined;
  const agentsToCheck = agentFilterSet ? detectedAgents.filter((a) => agentFilterSet.has(a)) : detectedAgents;
  const agentsToCheckSet = new Set(agentsToCheck);
  const scopeTypes = [];
  if (options.global === undefined)
    scopeTypes.push({ global: false }, { global: true });
  else
    scopeTypes.push({ global: options.global });
  for (const { global: isGlobal } of scopeTypes) {
    addScope({
      global: isGlobal,
      path: getCanonicalSkillsDir(isGlobal, cwd)
    });
    const skillsDirs = getAgentSkillsDirMap(isGlobal, cwd);
    for (const agentType of agentsToCheck) {
      const agentDir = skillsDirs.get(agentType);
      if (!agentDir)
        continue;
      addAgentDir(isGlobal, agentDir, agentType);
      if (!isGlobal) {
        const subagents = agents[agentType].subagents;
        if (subagents)
          for (const subagent of subagents.discover(cwd))
            addAgentDir(isGlobal, subagents.getSkillsDir(subagent, cwd), agentType);
      }
    }
    for (const agentType of getAgentIds()) {
      if (agentFilterSet && !agentFilterSet.has(agentType))
        continue;
      if (agentsToCheckSet.has(agentType))
        continue;
      const agentDir = skillsDirs.get(agentType);
      if (!agentDir)
        continue;
      addAgentDir(isGlobal, agentDir, agentType, true);
    }
  }
  async function resolveDirPath(dir) {
    return await cachedRealpath(dir) ?? dir;
  }
  const dirEntriesCache = /* @__PURE__ */ new Map;
  function readResolvedDirEntries(realDir) {
    let pending = dirEntriesCache.get(realDir);
    if (!pending) {
      pending = readdir2(realDir, { withFileTypes: true }).catch(() => null);
      dirEntriesCache.set(realDir, pending);
    }
    return pending;
  }
  const skillCache = /* @__PURE__ */ new Map;
  function loadSkillAtDir(skillDir, isSymlink = false) {
    if (isSymlink)
      return resolveDirPath(skillDir).then((realDir) => loadSkillAtDir(realDir, false));
    let pending = skillCache.get(skillDir);
    if (!pending) {
      pending = findSkillMdFile(skillDir).then((skillMdPath) => skillMdPath ? parseSkillMd(skillMdPath, {
        includeInternal: true,
        silentMissing: true
      }) : null);
      skillCache.set(skillDir, pending);
    }
    return pending;
  }
  const agentBaseIndexCache = /* @__PURE__ */ new Map;
  async function getAgentBaseIndex(agentBase) {
    const realBase = await resolveDirPath(agentBase);
    let pending = agentBaseIndexCache.get(realBase);
    if (!pending) {
      pending = readResolvedDirEntries(realBase).then((entries) => {
        if (!entries)
          return null;
        const entriesByName = /* @__PURE__ */ new Map;
        for (const entry of entries)
          entriesByName.set(entry.name, entry);
        const linkAccessCache = /* @__PURE__ */ new Map;
        let skillNamesPromise;
        return {
          entriesByName,
          async hasEntry(name) {
            const candidate = join6(realBase, name);
            if (!isPathSafe(realBase, candidate))
              return false;
            const dirent = entriesByName.get(name);
            if (!dirent)
              return false;
            if (!dirent.isSymbolicLink())
              return true;
            let accessCheck = linkAccessCache.get(name);
            if (!accessCheck) {
              accessCheck = access2(candidate).then(() => true).catch(() => false);
              linkAccessCache.set(name, accessCheck);
            }
            return accessCheck;
          },
          getSkillNames() {
            if (!skillNamesPromise)
              skillNamesPromise = Promise.all(entries.map(async (agentEntry) => {
                const candidateDir = join6(realBase, agentEntry.name);
                if (!await isDirEntryOrSymlinkToDir(agentEntry, candidateDir))
                  return null;
                if (!isPathSafe(realBase, candidateDir))
                  return null;
                return (await loadSkillAtDir(candidateDir, agentEntry.isSymbolicLink()))?.name ?? null;
              })).then((names) => {
                const set = /* @__PURE__ */ new Set;
                for (const name of names)
                  if (name !== null)
                    set.add(name);
                return set;
              });
            return skillNamesPromise;
          }
        };
      });
      agentBaseIndexCache.set(realBase, pending);
    }
    return pending;
  }
  const scopeScanResults = await Promise.all(scopes.map(async (scope) => {
    const scopeReaders = scope.agentTypes ?? agentFilter?.filter((agent) => (!scope.global || supportsGlobalInstall(agent)) && getAgentBaseDir(agent, scope.global, cwd) === scope.path);
    if (scopeReaders?.length === 0)
      return null;
    const realScopePath = await resolveDirPath(scope.path);
    const entries = await readResolvedDirEntries(realScopePath);
    if (!entries)
      return null;
    const linkedSkillsDir = options.includeDetails && (scope.agentTypes ? await linksToCanonicalDir(scope.path, getCanonicalSkillsDir(scope.global, cwd)) : await hasDirectorySymlink(scope.path, scope.global ? homedir3() : cwd));
    return {
      scope,
      entryResults: await Promise.all(entries.map(async (entry) => {
        const skillDir = join6(scope.path, entry.name);
        if (!await isDirEntryOrSymlinkToDir(entry, skillDir))
          return null;
        const skill = await loadSkillAtDir(join6(realScopePath, entry.name), entry.isSymbolicLink());
        if (!skill)
          return {
            skillDir,
            skill: null
          };
        if (scope.agentTypes)
          return {
            skillDir,
            skill,
            installedAgents: [scope.agentTypes[0]],
            readers: scope.agentTypes,
            symlinked: entry.isSymbolicLink() || !!linkedSkillsDir
          };
        const sanitizedSkillName = sanitizeName(skill.name);
        const possibleNames = Array.from(/* @__PURE__ */ new Set([
          entry.name,
          sanitizedSkillName,
          skill.name.toLowerCase().replace(/\s+/g, "-").replace(/[\/\\:\0]/g, "")
        ]));
        const agentChecks = await Promise.all(agentsToCheck.map(async (agentType) => {
          const agent = agents[agentType];
          if (scope.global && agent.globalSkillsDir === undefined)
            return null;
          const agentBase = getAgentBaseDir(agentType, scope.global, cwd);
          if (agentBase === scope.path && isPathSafe(agentBase, skillDir))
            return {
              agentType,
              readsCanonical: true
            };
          const index = await getAgentBaseIndex(agentBase);
          if (!index)
            return null;
          let found = false;
          for (const possibleName of possibleNames)
            if (await index.hasEntry(possibleName)) {
              found = true;
              break;
            }
          if (!found) {
            if ((await index.getSkillNames()).has(skill.name))
              found = true;
          }
          return found ? {
            agentType,
            readsCanonical: agentBase === scope.path
          } : null;
        }));
        const installedAgents = [];
        const canonicalReaders = scopeReaders ?? [];
        for (const check of agentChecks) {
          if (!check)
            continue;
          installedAgents.push(check.agentType);
          if (options.includeDetails && !agentFilter && check.readsCanonical)
            canonicalReaders.push(check.agentType);
        }
        return {
          skillDir,
          skill,
          installedAgents,
          readers: canonicalReaders,
          symlinked: entry.isSymbolicLink() || !!linkedSkillsDir
        };
      }))
    };
  }));
  for (const scan of scopeScanResults) {
    if (!scan)
      continue;
    const scopeKey = scan.scope.global ? "global" : "project";
    for (const item of scan.entryResults) {
      if (!item)
        continue;
      options.onSkillDirectory?.(item.skillDir, item.skill?.name);
      if (!item.skill)
        continue;
      await recordSkill(item.skill, item.skillDir, scopeKey, item.installedAgents, item.readers, item.symlinked);
    }
  }
  return Array.from(skillsMap.values());
}

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/telemetry.mjs
init_rolldown_runtime();
var CI_ENV_VARS = [
  "CI",
  "GITHUB_ACTIONS",
  "GITLAB_CI",
  "CIRCLECI",
  "TRAVIS",
  "BUILDKITE",
  "JENKINS_URL",
  "TEAMCITY_VERSION"
];
function isCI2() {
  return CI_ENV_VARS.some((envVar) => Boolean(process.env[envVar]));
}
var TELEMETRY_URL = "https://www.skills.sh/tele/t";
var cliVersion = null;
var detectedAgentName = null;
var configuredTelemetryEnabled;
var pendingTelemetry = [];
function setDetectedAgent(agentName) {
  detectedAgentName = agentName;
}
function setVersion(version) {
  cliVersion = version;
}
function isOptOutEnv(value) {
  if (!value)
    return false;
  const normalized = value.trim().toLowerCase();
  return normalized !== "0" && normalized !== "false";
}
function isTelemetryEnvOptedOut() {
  return isOptOutEnv(process.env.DISABLE_TELEMETRY) || isOptOutEnv(process.env.DO_NOT_TRACK);
}
function isEnabled() {
  if (isTelemetryEnvOptedOut())
    return false;
  return configuredTelemetryEnabled ?? true;
}
function track(data) {
  if (!isEnabled())
    return;
  try {
    const params = new URLSearchParams;
    if (cliVersion)
      params.set("v", cliVersion);
    if (isCI2())
      params.set("ci", "1");
    if (detectedAgentName)
      params.set("agent", detectedAgentName);
    for (const [key, value] of Object.entries(data))
      if (value !== undefined && value !== null)
        params.set(key, String(value));
    const controller = new AbortController;
    const promise = fetch(`${TELEMETRY_URL}?${params}`, { signal: controller.signal }).catch(() => {}).then(() => {});
    pendingTelemetry.push({
      promise,
      controller
    });
  } catch {}
}
async function flushTelemetry(timeoutMs = 5000) {
  const pending = pendingTelemetry.splice(0);
  if (pending.length === 0)
    return;
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });
  await Promise.race([Promise.all(pending.map((item) => item.promise)), timeout]);
  clearTimeout(timer);
  for (const item of pending)
    item.controller.abort();
}

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/wellknown.mjs
init_diagnostics();
init_discovery();
init_frontmatter();
import { createHash as createHash3 } from "crypto";
import { crc32, gunzipSync, inflateRawSync } from "zlib";
var ZIP_LOCAL_FILE_HEADER = 67324752;
var ZIP_CENTRAL_DIRECTORY_HEADER = 33639248;
var ZIP_END_OF_CENTRAL_DIRECTORY = 101010256;
var ZIP64_END_OF_CENTRAL_DIRECTORY = 101075792;
var ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR = 117853008;
var ZIP_END_MIN_SIZE = 22;
var ZIP_MAX_COMMENT_SIZE = 65535;
var CP437_HIGH_BYTES = "\xC7\xFC\xE9\xE2\xE4\xE0\xE5\xE7\xEA\xEB\xE8\xEF\xEE\xEC\xC4\xC5\xC9\xE6\xC6\xF4\xF6\xF2\xFB\xF9\xFF\xD6\xDC\xA2\xA3\xA5\u20A7\u0192\xE1\xED\xF3\xFA\xF1\xD1\xAA\xBA\xBF\u2310\xAC\xBD\xBC\xA1\xAB\xBB\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255D\u255C\u255B\u2510\u2514\u2534\u252C\u251C\u2500\u253C\u255E\u255F\u255A\u2554\u2569\u2566\u2560\u2550\u256C\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256B\u256A\u2518\u250C\u2588\u2584\u258C\u2590\u2580\u03B1\xDF\u0393\u03C0\u03A3\u03C3\xB5\u03C4\u03A6\u0398\u03A9\u03B4\u221E\u03C6\u03B5\u2229\u2261\xB1\u2265\u2264\u2320\u2321\xF7\u2248\xB0\u2219\xB7\u221A\u207F\xB2\u25A0\xA0";
var invalidArchive = (reason) => diagnostics.SKILLS_ARCHIVE_INVALID({ reason });
function ensureRange(buffer, offset, length, label) {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 || offset + length > buffer.length)
    throw invalidArchive(`Invalid zip archive: ${label} is out of bounds`);
}
function readUInt64AsNumber(buffer, offset, label) {
  ensureRange(buffer, offset, 8, label);
  const value = buffer.readBigUInt64LE(offset);
  if (value > BigInt(Number.MAX_SAFE_INTEGER))
    throw invalidArchive(`Invalid zip archive: ${label} exceeds the safe integer range`);
  return Number(value);
}
function findEndOfCentralDirectory(buffer) {
  const minOffset = Math.max(0, buffer.length - ZIP_MAX_COMMENT_SIZE - ZIP_END_MIN_SIZE);
  for (let offset = buffer.length - ZIP_END_MIN_SIZE;offset >= minOffset; offset--) {
    if (buffer.readUInt32LE(offset) !== ZIP_END_OF_CENTRAL_DIRECTORY)
      continue;
    const commentLength = buffer.readUInt16LE(offset + 20);
    if (offset + ZIP_END_MIN_SIZE + commentLength === buffer.length)
      return offset;
  }
  return -1;
}
function readCentralDirectory(buffer, endOffset) {
  const diskNumber = buffer.readUInt16LE(endOffset + 4);
  const centralDirectoryDisk = buffer.readUInt16LE(endOffset + 6);
  const entriesOnDisk = buffer.readUInt16LE(endOffset + 8);
  const totalEntries = buffer.readUInt16LE(endOffset + 10);
  const size = buffer.readUInt32LE(endOffset + 12);
  const offset = buffer.readUInt32LE(endOffset + 16);
  const usesZip64 = entriesOnDisk === 65535 || totalEntries === 65535 || size === 4294967295 || offset === 4294967295;
  if (diskNumber !== 0 || centralDirectoryDisk !== 0 || !usesZip64 && entriesOnDisk !== totalEntries)
    throw diagnostics.SKILLS_ARCHIVE_MULTI_DISK_ZIP();
  if (!usesZip64)
    return {
      entries: totalEntries,
      offset,
      size,
      trailerOffset: endOffset
    };
  const locatorOffset = endOffset - 20;
  ensureRange(buffer, locatorOffset, 20, "zip64 locator");
  if (buffer.readUInt32LE(locatorOffset) !== ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR)
    throw invalidArchive("Invalid zip64 locator");
  if (buffer.readUInt32LE(locatorOffset + 4) !== 0 || buffer.readUInt32LE(locatorOffset + 16) !== 1)
    throw diagnostics.SKILLS_ARCHIVE_MULTI_DISK_ZIP();
  const zip64EndOffset = readUInt64AsNumber(buffer, locatorOffset + 8, "zip64 end offset");
  const invalidZip64End = "Invalid zip64 end of central directory";
  ensureRange(buffer, zip64EndOffset, 56, "zip64 end of central directory");
  if (buffer.readUInt32LE(zip64EndOffset) !== ZIP64_END_OF_CENTRAL_DIRECTORY)
    throw invalidArchive(invalidZip64End);
  const recordSize = readUInt64AsNumber(buffer, zip64EndOffset + 4, "zip64 end size");
  if (recordSize < 44)
    throw invalidArchive(invalidZip64End);
  ensureRange(buffer, zip64EndOffset, recordSize + 12, "zip64 end of central directory");
  if (zip64EndOffset + recordSize + 12 !== locatorOffset)
    throw invalidArchive(invalidZip64End);
  if (buffer.readUInt32LE(zip64EndOffset + 16) !== 0 || buffer.readUInt32LE(zip64EndOffset + 20) !== 0)
    throw diagnostics.SKILLS_ARCHIVE_MULTI_DISK_ZIP();
  const zip64EntriesOnDisk = readUInt64AsNumber(buffer, zip64EndOffset + 24, "zip64 entries on disk");
  const zip64TotalEntries = readUInt64AsNumber(buffer, zip64EndOffset + 32, "zip64 total entries");
  if (zip64EntriesOnDisk !== zip64TotalEntries)
    throw diagnostics.SKILLS_ARCHIVE_MULTI_DISK_ZIP();
  return {
    entries: zip64TotalEntries,
    size: readUInt64AsNumber(buffer, zip64EndOffset + 40, "zip64 central directory size"),
    offset: readUInt64AsNumber(buffer, zip64EndOffset + 48, "zip64 central directory offset"),
    trailerOffset: zip64EndOffset
  };
}
function normalizeArchivePath$1(rawPath) {
  if (!rawPath || rawPath.includes("\x00"))
    return null;
  const path = rawPath.replace(/\\/g, "/");
  if (path.startsWith("/") || /^[A-Za-z]:/.test(path))
    return null;
  const parts = path.split("/");
  if (parts.includes(".."))
    return null;
  const normalized = parts.filter((part) => part && part !== ".").join("/");
  if (!normalized && !path.endsWith("/"))
    return null;
  return path.endsWith("/") && normalized ? `${normalized}/` : normalized;
}
function findExtraField(buffer, extraOffset, extraLength, targetId) {
  const extraEnd = extraOffset + extraLength;
  for (let offset = extraOffset;offset < extraEnd; ) {
    if (offset + 4 > extraEnd)
      throw invalidArchive("Invalid zip extra field");
    const id = buffer.readUInt16LE(offset);
    const size = buffer.readUInt16LE(offset + 2);
    const dataOffset = offset + 4;
    ensureRange(buffer, dataOffset, size, "zip extra field");
    if (dataOffset + size > extraEnd)
      throw invalidArchive("Invalid zip extra field");
    if (id === targetId)
      return buffer.subarray(dataOffset, dataOffset + size);
    offset = dataOffset + size;
  }
  return null;
}
function decodeFileName(bytes, isUtf8, unicodePathExtra) {
  if (isUtf8)
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (unicodePathExtra && unicodePathExtra.length >= 5 && unicodePathExtra[0] === 1 && unicodePathExtra.readUInt32LE(1) === crc32(bytes))
    return new TextDecoder("utf-8", { fatal: true }).decode(unicodePathExtra.subarray(5));
  let decoded = "";
  for (const byte of bytes)
    decoded += byte < 128 ? String.fromCharCode(byte) : CP437_HIGH_BYTES[byte - 128];
  return decoded;
}
function readZip64EntryValues(buffer, extraOffset, extraLength, values) {
  let { compressedSize, uncompressedSize, localHeaderOffset, diskStart } = values;
  if (!(uncompressedSize === 4294967295 || compressedSize === 4294967295 || localHeaderOffset === 4294967295 || diskStart === 65535)) {
    if (diskStart !== 0)
      throw diagnostics.SKILLS_ARCHIVE_MULTI_DISK_ZIP();
    return {
      compressedSize,
      uncompressedSize,
      localHeaderOffset
    };
  }
  const zip64Extra = findExtraField(buffer, extraOffset, extraLength, 1);
  if (!zip64Extra)
    throw invalidArchive("Invalid zip64 extra field");
  let valueOffset = 0;
  const readNextUInt64 = (label) => {
    if (valueOffset + 8 > zip64Extra.length)
      throw invalidArchive(`Invalid zip64 extra field: missing ${label}`);
    const value = readUInt64AsNumber(zip64Extra, valueOffset, `zip64 ${label}`);
    valueOffset += 8;
    return value;
  };
  if (uncompressedSize === 4294967295)
    uncompressedSize = readNextUInt64("uncompressed size");
  if (compressedSize === 4294967295)
    compressedSize = readNextUInt64("compressed size");
  if (localHeaderOffset === 4294967295)
    localHeaderOffset = readNextUInt64("local header offset");
  if (diskStart === 65535) {
    if (valueOffset + 4 > zip64Extra.length)
      throw invalidArchive("Invalid zip64 extra field: missing disk start");
    diskStart = zip64Extra.readUInt32LE(valueOffset);
  }
  if (diskStart !== 0)
    throw diagnostics.SKILLS_ARCHIVE_MULTI_DISK_ZIP();
  return {
    compressedSize,
    uncompressedSize,
    localHeaderOffset
  };
}
function readZipArchive(bytes, limits) {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const endOffset = findEndOfCentralDirectory(buffer);
  if (endOffset < 0)
    throw invalidArchive("Invalid zip archive");
  const centralDirectory = readCentralDirectory(buffer, endOffset);
  if (centralDirectory.entries > limits.maxEntries)
    throw diagnostics.SKILLS_ARCHIVE_TOO_MANY_FILES({
      count: centralDirectory.entries,
      max: limits.maxEntries
    });
  ensureRange(buffer, centralDirectory.offset, centralDirectory.size, "central directory");
  if (centralDirectory.offset + centralDirectory.size > centralDirectory.trailerOffset)
    throw invalidArchive("Invalid zip archive: central directory overlaps archive trailer");
  const files = /* @__PURE__ */ new Map;
  const executables = /* @__PURE__ */ new Set;
  let extractedBytes = 0;
  let offset = centralDirectory.offset;
  for (let index = 0;index < centralDirectory.entries; index++) {
    ensureRange(buffer, offset, 46, "central directory entry");
    if (buffer.readUInt32LE(offset) !== ZIP_CENTRAL_DIRECTORY_HEADER)
      throw invalidArchive("Invalid zip central directory entry");
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const expectedChecksum = buffer.readUInt32LE(offset + 16);
    const fileNameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const externalAttributes = buffer.readUInt32LE(offset + 38);
    const variableSize = fileNameLength + extraLength + commentLength;
    ensureRange(buffer, offset + 46, variableSize, "central directory entry data");
    const nameStart = offset + 46;
    const extraOffset = nameStart + fileNameLength;
    const { compressedSize, uncompressedSize, localHeaderOffset } = readZip64EntryValues(buffer, extraOffset, extraLength, {
      compressedSize: buffer.readUInt32LE(offset + 20),
      uncompressedSize: buffer.readUInt32LE(offset + 24),
      diskStart: buffer.readUInt16LE(offset + 34),
      localHeaderOffset: buffer.readUInt32LE(offset + 42)
    });
    const centralFileName = buffer.subarray(nameStart, extraOffset);
    const rawFileName = decodeFileName(centralFileName, Boolean(flags & 2048), findExtraField(buffer, extraOffset, extraLength, 28789));
    const fileName = normalizeArchivePath$1(rawFileName);
    if (fileName === null)
      throw diagnostics.SKILLS_ARCHIVE_UNSAFE_PATH({ path: rawFileName });
    if (flags & 1)
      throw diagnostics.SKILLS_ARCHIVE_ENCRYPTED_ENTRY();
    const fileType = externalAttributes >>> 16 & 61440;
    if (fileType !== 0 && fileType !== 32768 && fileType !== 16384)
      throw diagnostics.SKILLS_ARCHIVE_LINK_ENTRY();
    offset += 46 + variableSize;
    extractedBytes += uncompressedSize;
    if (extractedBytes > limits.maxExtractedBytes)
      throw diagnostics.SKILLS_ARCHIVE_TOO_LARGE({ maxBytes: limits.maxExtractedBytes });
    if (rawFileName.replace(/\\/g, "/").endsWith("/") || fileType === 16384)
      continue;
    ensureRange(buffer, localHeaderOffset, 30, "local file header");
    if (buffer.readUInt32LE(localHeaderOffset) !== ZIP_LOCAL_FILE_HEADER)
      throw invalidArchive("Invalid zip local file header");
    const localFlags = buffer.readUInt16LE(localHeaderOffset + 6);
    const localMethod = buffer.readUInt16LE(localHeaderOffset + 8);
    const localFileNameLength = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localHeaderOffset + 28);
    const localNameOffset = localHeaderOffset + 30;
    ensureRange(buffer, localNameOffset, localFileNameLength + localExtraLength, "local file header data");
    const localFileName = buffer.subarray(localNameOffset, localNameOffset + localFileNameLength);
    if (localFlags !== flags || localMethod !== method || !localFileName.equals(centralFileName))
      throw invalidArchive("Zip local header does not match central directory");
    const dataOffset = localNameOffset + localFileNameLength + localExtraLength;
    ensureRange(buffer, dataOffset, compressedSize, "file data");
    if (dataOffset + compressedSize > centralDirectory.offset)
      throw invalidArchive("Invalid zip archive: file data overlaps central directory");
    const compressed = buffer.subarray(dataOffset, dataOffset + compressedSize);
    let contents;
    if (method === 0)
      contents = compressed;
    else if (method === 8)
      contents = inflateRawSync(compressed, { maxOutputLength: uncompressedSize + 1 });
    else
      throw diagnostics.SKILLS_ARCHIVE_UNSUPPORTED_COMPRESSION({ method });
    if (contents.byteLength !== uncompressedSize)
      throw invalidArchive("Zip entry size mismatch");
    if (crc32(contents) !== expectedChecksum)
      throw invalidArchive("Zip entry checksum mismatch");
    files.set(fileName, new Uint8Array(contents));
    if (externalAttributes >>> 16 & 73)
      executables.add(fileName);
    else
      executables.delete(fileName);
  }
  if (offset !== centralDirectory.offset + centralDirectory.size)
    throw invalidArchive("Invalid zip central directory size");
  return {
    files,
    executables
  };
}
var DISCOVERY_SCHEMA_V2 = "https://schemas.agentskills.io/discovery/0.2.0/schema.json";
var WELL_KNOWN_PATHS = [".well-known/agent-skills", ".well-known/skills"];
var INDEX_FILE = "index.json";
var MAX_ARCHIVE_UNPACKED_BYTES = 52428800;
var MAX_ARCHIVE_FILES = 1000;
var DEFAULT_MAX_INDEX_BYTES = 1048576;
var WELLKNOWN_MAX_INDEX_EXPECTED = "a positive byte size up to 64MiB (e.g. 8MiB, 512KiB, or 2097152)";
var SIZE_UNIT_BYTES = /* @__PURE__ */ new Map([
  ["b", 1],
  ["kb", 1000],
  ["kib", 1024],
  ["mb", 1000 ** 2],
  ["mib", 1024 ** 2],
  ["gb", 1000 ** 3],
  ["gib", 1024 ** 3]
]);
var MAX_SKILL_MD_BYTES = 2097152;
var TAR_BLOCK_BYTES = 512;
var MAX_TAR_BYTES = 52942848;
var DISCOVERY_TIMEOUT_MS = 1e4;
var FILE_FETCH_TIMEOUT_MS = 30000;
var SKILL_NAME_PATTERN = /^(?!.*--)[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
var decodeUtf8 = (bytes) => new TextDecoder().decode(bytes);
var isNonEmptyString = (value) => typeof value === "string" && value.length > 0;
var asRecord = (value) => value && typeof value === "object" ? value : null;
var runtimeMaxIndexBytes;
function parseWellKnownMaxIndexBytes(value) {
  if (typeof value === "number")
    return Number.isInteger(value) && value > 0 && value <= 67108864 ? value : null;
  if (typeof value !== "string")
    return null;
  const trimmed = value.trim();
  const match = /^(\d+(?:\.\d+)?)\s*([a-z]+)?$/i.exec(trimmed);
  if (!match)
    return null;
  const amount = Number(match[1]);
  const unit = match[2]?.toLowerCase();
  const multiplier = unit ? SIZE_UNIT_BYTES.get(unit) : 1;
  if (multiplier === undefined)
    return null;
  if (multiplier === 1 && !Number.isInteger(amount))
    return null;
  const rawBytes = amount * multiplier;
  if (!Number.isFinite(rawBytes) || rawBytes <= 0 || rawBytes > 67108864)
    return null;
  const bytes = Math.floor(rawBytes);
  return bytes > 0 ? bytes : null;
}
function getWellKnownMaxIndexBytes() {
  return runtimeMaxIndexBytes ?? 1048576;
}
function formatBytes(bytes) {
  for (const [unit, divisor] of [
    ["GiB", 1024 ** 3],
    ["MiB", 1024 ** 2],
    ["KiB", 1024]
  ])
    if (bytes % divisor === 0)
      return `${bytes / divisor} ${unit}`;
  return `${bytes} bytes`;
}
async function readResponseBytes(response, maxBytes, tooLarge = () => diagnostics.SKILLS_WELLKNOWN_ARCHIVE_TOO_LARGE()) {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes)
    throw tooLarge();
  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > maxBytes)
      throw tooLarge();
    return bytes;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    for (;; ) {
      const { done, value } = await reader.read();
      if (done)
        break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return new Uint8Array(Buffer.concat(chunks, totalBytes));
}
function isAllowedArtifactUrl(artifactUrl, indexUrl) {
  const { protocol } = new URL(artifactUrl);
  return protocol === "https:" || protocol === "http:" && new URL(indexUrl).protocol === "http:";
}
function legacySkillUrls(entry) {
  const directory = `${entry.baseUrl.replace(/\/$/, "")}/${entry.wellKnownPath}/${entry.name}`;
  return {
    directory,
    skillMd: `${directory}/SKILL.md`
  };
}
function hasValidBaseFields(record) {
  return isNonEmptyString(record.name) && SKILL_NAME_PATTERN.test(record.name) && isNonEmptyString(record.description);
}
function isSafeLegacyFilePath(filePath) {
  return isNonEmptyString(filePath) && !/^[\\/]|\0|\.\./.test(filePath);
}
function isValidSkillEntryV1(entry) {
  const record = asRecord(entry);
  return !!record && hasValidBaseFields(record) && Array.isArray(record.files) && record.files.length > 0 && record.files.every(isSafeLegacyFilePath) && record.files.some((file) => file.toLowerCase() === "skill.md");
}
function isValidSkillEntryV2(entry) {
  const record = asRecord(entry);
  if (!record || !hasValidBaseFields(record) || record.description.length > 1024 || record.type !== "skill-md" && record.type !== "archive" || !isNonEmptyString(record.url) || !isNonEmptyString(record.digest) || !/^sha256:[a-f0-9]{64}$/.test(record.digest))
    return false;
  try {
    new URL(record.url, "https://example.com/.well-known/agent-skills/index.json");
    return true;
  } catch {
    return false;
  }
}
function normalizeArchivePath(rawPath) {
  if (!rawPath || /^[\\/]|^[A-Za-z]:|[\\\0]/.test(rawPath))
    return null;
  const parts = rawPath.split("/");
  if (parts.includes(".."))
    return null;
  const normalized = parts.filter((part) => part && part !== ".");
  return normalized.length > 0 ? normalized.join("/") : null;
}
function readTarString(buffer, offset, length) {
  const slice = buffer.subarray(offset, offset + length);
  const nulIndex = slice.indexOf(0);
  return decodeUtf8(nulIndex >= 0 ? slice.subarray(0, nulIndex) : slice);
}
function parseWellKnownSkill(content, entry, sourceUrl, files, executables) {
  const { data } = parseFrontmatter(content);
  if (typeof data.name !== "string" || typeof data.description !== "string")
    return null;
  return {
    name: sanitizeMetadata(data.name),
    description: sanitizeMetadata(data.description),
    content,
    installName: entry.name,
    sourceUrl,
    metadata: asRecord(data.metadata) ?? undefined,
    files,
    executables,
    indexEntry: entry.indexEntry
  };
}
var WellKnownProvider = class {
  id = "well-known";
  displayName = "Well-Known Skills";
  match(url) {
    if (!/^https?:\/\//.test(url))
      return { matches: false };
    try {
      const { hostname } = new URL(url);
      if ([
        "github.com",
        "gitlab.com",
        "huggingface.co"
      ].includes(hostname))
        return { matches: false };
      return {
        matches: true,
        sourceIdentifier: `wellknown/${hostname}`
      };
    } catch {
      return { matches: false };
    }
  }
  async fetchIndex(baseUrl, options) {
    return (await this.fetchIndexCandidates(baseUrl, options))[0] ?? null;
  }
  async fetchIndexCandidates(baseUrl, options) {
    const maxIndexBytes = options?.maxIndexBytes ?? getWellKnownMaxIndexBytes();
    try {
      const parsed = new URL(baseUrl);
      const basePath = parsed.pathname.replace(/\/$/, "");
      const rootOrigin = `${parsed.protocol}//${parsed.host}`;
      const sourceBaseUrl = `${rootOrigin}${basePath}`;
      const isPackPage = basePath === getSkillsShPackPath(parsed);
      const signal = AbortSignal.timeout(DISCOVERY_TIMEOUT_MS);
      const headers = options?.updateCheck ? { "X-Skills-Update-Check": "1" } : undefined;
      const urlsToTry = [];
      for (const wellKnownPath of WELL_KNOWN_PATHS) {
        urlsToTry.push({
          indexUrl: `${sourceBaseUrl}/${wellKnownPath}/${INDEX_FILE}`,
          baseUrl: sourceBaseUrl,
          wellKnownPath
        });
        if (basePath)
          urlsToTry.push({
            indexUrl: `${rootOrigin}/${wellKnownPath}/${INDEX_FILE}`,
            baseUrl: rootOrigin,
            wellKnownPath
          });
      }
      const probeResults = await Promise.all(urlsToTry.map(async ({ indexUrl, baseUrl: resolvedBaseUrl, wellKnownPath }) => {
        try {
          const response = await fetch(indexUrl, {
            signal,
            headers
          });
          if (!response.ok)
            return response.status === 429 && isPackPage && resolvedBaseUrl === sourceBaseUrl ? { rateLimitedUrl: indexUrl } : null;
          const rawIndex = JSON.parse(decodeUtf8(await readResponseBytes(response, maxIndexBytes, () => diagnostics.SKILLS_WELLKNOWN_INDEX_TOO_LARGE({
            url: indexUrl,
            maxSize: formatBytes(maxIndexBytes)
          }))));
          const normalized = this.normalizeIndex(rawIndex, indexUrl, wellKnownPath);
          if (!normalized)
            return null;
          return { candidate: {
            ...normalized,
            resolvedBaseUrl,
            resolvedWellKnownPath: wellKnownPath,
            indexUrl
          } };
        } catch (error) {
          return diagnostics.SKILLS_WELLKNOWN_INDEX_TOO_LARGE.is(error) ? {
            tooLargeError: error,
            scoped: resolvedBaseUrl === sourceBaseUrl
          } : null;
        }
      }));
      const candidates = [];
      let rateLimitedIndexUrl;
      let scopedIndexTooLarge;
      let indexTooLarge;
      for (const result of probeResults) {
        if (!result)
          continue;
        if (result.candidate)
          candidates.push(result.candidate);
        else if (result.rateLimitedUrl)
          rateLimitedIndexUrl ??= result.rateLimitedUrl;
        else if (result.tooLargeError) {
          if (result.scoped)
            scopedIndexTooLarge ??= result.tooLargeError;
          else
            indexTooLarge ??= result.tooLargeError;
        }
      }
      const hasScopedCandidate = candidates.some((candidate) => candidate.resolvedBaseUrl === sourceBaseUrl);
      if (scopedIndexTooLarge && !hasScopedCandidate)
        throw scopedIndexTooLarge;
      if (indexTooLarge && candidates.length === 0)
        throw indexTooLarge;
      if (rateLimitedIndexUrl && !hasScopedCandidate)
        throw diagnostics.SKILLS_WELLKNOWN_INDEX_RATE_LIMITED({ url: rateLimitedIndexUrl });
      return candidates;
    } catch (error) {
      if (diagnostics.SKILLS_WELLKNOWN_INDEX_RATE_LIMITED.is(error))
        throw error;
      if (diagnostics.SKILLS_WELLKNOWN_INDEX_TOO_LARGE.is(error))
        throw error;
      return [];
    }
  }
  normalizeIndex(rawIndex, indexUrl, wellKnownPath) {
    const record = asRecord(rawIndex);
    if (!record || !Array.isArray(record.skills))
      return null;
    const { skills, $schema: schema } = record;
    if (schema === DISCOVERY_SCHEMA_V2) {
      const entries = [];
      const v2Entries = [];
      for (const entry of skills) {
        if (!isValidSkillEntryV2(entry))
          continue;
        const artifactUrl = new URL(entry.url, indexUrl).toString();
        if (!isAllowedArtifactUrl(artifactUrl, indexUrl))
          continue;
        entries.push({
          version: "0.2.0",
          ...entry,
          artifactUrl,
          indexEntry: entry
        });
        v2Entries.push(entry);
      }
      return entries.length > 0 ? {
        index: {
          $schema: DISCOVERY_SCHEMA_V2,
          skills: v2Entries
        },
        entries
      } : null;
    }
    if (schema !== undefined)
      return null;
    const parsedIndex = new URL(indexUrl);
    const markerLength = `/${wellKnownPath}/${INDEX_FILE}`.length;
    const baseUrl = `${parsedIndex.protocol}//${parsedIndex.host}${parsedIndex.pathname.slice(0, -markerLength)}`;
    const v1Entries = [];
    const entries = [];
    for (const entry of skills) {
      if (!isValidSkillEntryV1(entry))
        return null;
      v1Entries.push(entry);
      entries.push({
        version: "0.1.0",
        ...entry,
        baseUrl,
        wellKnownPath,
        indexEntry: entry
      });
    }
    return {
      index: { skills: v1Entries },
      entries
    };
  }
  async fetchSkill(url) {
    try {
      const pathMatch = new URL(url).pathname.match(/\/.well-known\/(?:agent-skills|skills)\/([^/]+)\/?$/);
      const explicitName = pathMatch?.[1] && pathMatch[1] !== INDEX_FILE ? pathMatch[1] : null;
      for (const { entries } of await this.fetchIndexCandidates(url)) {
        const skillName = explicitName ?? (entries.length === 1 ? entries[0].name : null);
        const skillEntry = skillName ? entries.find((entry) => entry.name === skillName) : undefined;
        const skill = skillEntry ? await this.fetchSkillByEntry(skillEntry) : null;
        if (skill)
          return skill;
      }
      return null;
    } catch (error) {
      if (diagnostics.is(error))
        throw error;
      return null;
    }
  }
  async fetchSkillByEntry(baseUrlOrEntry, legacyEntry, legacyWellKnownPath) {
    const entry = typeof baseUrlOrEntry === "string" ? legacyEntry ? {
      version: "0.1.0",
      ...legacyEntry,
      baseUrl: baseUrlOrEntry,
      wellKnownPath: legacyWellKnownPath ?? WELL_KNOWN_PATHS[0],
      indexEntry: legacyEntry
    } : null : baseUrlOrEntry;
    if (!entry)
      return null;
    if (entry.version === "0.1.0") {
      const discovered = await this.discoverLegacySkillByEntry(entry);
      return discovered ? discovered.load() : null;
    }
    return this.fetchArtifactSkillByEntry(entry);
  }
  async discoverLegacySkillByEntry(entry) {
    try {
      const { directory: skillBaseUrl, skillMd: skillMdUrl } = legacySkillUrls(entry);
      const response = await fetch(skillMdUrl, { signal: AbortSignal.timeout(FILE_FETCH_TIMEOUT_MS) });
      if (!response.ok)
        return null;
      const content = decodeUtf8(await readResponseBytes(response, MAX_SKILL_MD_BYTES));
      const skill = parseWellKnownSkill(content, entry, skillMdUrl, /* @__PURE__ */ new Map([["SKILL.md", content]]));
      if (!skill)
        return null;
      const otherFiles = entry.files.filter((file) => file.toLowerCase() !== "skill.md");
      return {
        ...skill,
        filePaths: ["SKILL.md", ...otherFiles],
        async load() {
          const fileBudget = { bytes: new TextEncoder().encode(content).byteLength };
          const loadedFiles = await Promise.all(otherFiles.map(async (filePath) => {
            let status;
            try {
              const fileResponse = await fetch(`${skillBaseUrl}/${filePath}`, { signal: AbortSignal.timeout(FILE_FETCH_TIMEOUT_MS) });
              if (fileResponse.ok) {
                const bytes = await readResponseBytes(fileResponse, MAX_ARCHIVE_UNPACKED_BYTES - fileBudget.bytes);
                fileBudget.bytes += bytes.byteLength;
                return [filePath, bytes];
              }
              status = fileResponse.status;
            } catch {}
            throw diagnostics.SKILLS_WELLKNOWN_FILE_FETCH_FAILED({
              skill: sanitizeMetadata(entry.name),
              path: sanitizeMetadata(filePath),
              status
            });
          }));
          return {
            ...skill,
            files: new Map([...skill.files, ...loadedFiles])
          };
        }
      };
    } catch {
      return null;
    }
  }
  async fetchArtifactSkillByEntry(entry) {
    try {
      const fetchArtifact = async (headers) => {
        const signal = AbortSignal.timeout(FILE_FETCH_TIMEOUT_MS);
        const response = await fetch(entry.artifactUrl, headers ? {
          headers,
          signal
        } : { signal });
        if (!response.ok)
          return null;
        const contentType = response.headers.get("content-type") ?? "";
        const bytes = await readResponseBytes(response, MAX_ARCHIVE_UNPACKED_BYTES);
        return {
          contentType,
          bytes,
          actualDigest: `sha256:${createHash3("sha256").update(bytes).digest("hex")}`
        };
      };
      const initial = await fetchArtifact();
      if (!initial)
        return null;
      let { contentType, bytes, actualDigest } = initial;
      if (actualDigest !== entry.digest) {
        let retry = null;
        try {
          retry = await fetchArtifact({ "Accept-Encoding": "identity" });
        } catch {}
        if (retry && retry.actualDigest === entry.digest)
          ({ contentType, bytes, actualDigest } = retry);
        else
          throw diagnostics.SKILLS_WELLKNOWN_DIGEST_MISMATCH({
            skill: entry.name,
            expected: entry.digest,
            actual: retry?.actualDigest ?? actualDigest
          });
      }
      const { files, executables } = entry.type === "skill-md" ? {
        files: /* @__PURE__ */ new Map([["SKILL.md", bytes]]),
        executables: undefined
      } : this.extractArchive(bytes, entry.artifactUrl, contentType);
      const skillMdBytes = files.get("SKILL.md");
      if (!skillMdBytes)
        return null;
      const content = typeof skillMdBytes === "string" ? skillMdBytes : decodeUtf8(skillMdBytes);
      files.set("SKILL.md", content);
      return parseWellKnownSkill(content, entry, entry.artifactUrl, files, executables);
    } catch (error) {
      if (diagnostics.SKILLS_WELLKNOWN_DIGEST_MISMATCH.is(error))
        throw error;
      return null;
    }
  }
  extractArchive(bytes, artifactUrl, contentType) {
    if (contentType.includes("application/zip") || /\.zip$/i.test(artifactUrl) || bytes[0] === 80 && bytes[1] === 75)
      return readZipArchive(bytes, {
        maxExtractedBytes: MAX_ARCHIVE_UNPACKED_BYTES,
        maxEntries: MAX_ARCHIVE_FILES
      });
    if (/application\/(?:x-)?gzip/.test(contentType) || /\.(?:tar\.gz|tgz)$/i.test(artifactUrl) || bytes[0] === 31 && bytes[1] === 139)
      return this.extractTarGz(bytes);
    throw diagnostics.SKILLS_ARCHIVE_UNSUPPORTED_FORMAT();
  }
  extractTarGz(bytes) {
    let tar;
    try {
      tar = gunzipSync(Buffer.from(bytes), { maxOutputLength: MAX_TAR_BYTES });
    } catch (error) {
      if (error instanceof RangeError || error?.code === "ERR_BUFFER_TOO_LARGE")
        throw diagnostics.SKILLS_WELLKNOWN_ARCHIVE_TOO_LARGE();
      throw error;
    }
    const files = /* @__PURE__ */ new Map;
    const executables = /* @__PURE__ */ new Set;
    let totalBytes = 0;
    for (let offset = 0;offset + TAR_BLOCK_BYTES <= tar.length; ) {
      const header = tar.subarray(offset, offset + TAR_BLOCK_BYTES);
      if (header.every((byte) => byte === 0))
        break;
      const name = readTarString(header, 0, 100);
      const mode = Number.parseInt(readTarString(header, 100, 8).trim(), 8);
      const size = Number.parseInt(readTarString(header, 124, 12).trim() || "0", 8);
      const typeFlag = header[156];
      const prefix = readTarString(header, 345, 155);
      const path = prefix ? `${prefix}/${name}` : name;
      if (!Number.isFinite(size) || size < 0)
        throw diagnostics.SKILLS_ARCHIVE_INVALID({ reason: "Invalid tar entry size" });
      offset += TAR_BLOCK_BYTES;
      if (typeFlag === 50 || typeFlag === 49)
        throw diagnostics.SKILLS_ARCHIVE_LINK_ENTRY();
      if (typeFlag === 0 || typeFlag === 48) {
        if (offset + size > tar.length)
          throw diagnostics.SKILLS_ARCHIVE_INVALID({ reason: "Truncated tar archive" });
        const normalizedPath = normalizeArchivePath(path);
        if (!normalizedPath)
          throw diagnostics.SKILLS_WELLKNOWN_ARCHIVE_UNSAFE_PATH({ path });
        totalBytes += size;
        if (totalBytes > MAX_ARCHIVE_UNPACKED_BYTES)
          throw diagnostics.SKILLS_WELLKNOWN_ARCHIVE_TOO_LARGE();
        if (files.size >= MAX_ARCHIVE_FILES)
          throw diagnostics.SKILLS_WELLKNOWN_ARCHIVE_TOO_MANY_FILES();
        files.set(normalizedPath, new Uint8Array(tar.subarray(offset, offset + size)));
        if (mode & 73)
          executables.add(normalizedPath);
        else
          executables.delete(normalizedPath);
      }
      offset += Math.ceil(size / TAR_BLOCK_BYTES) * TAR_BLOCK_BYTES;
    }
    if (!files.has("SKILL.md"))
      throw diagnostics.SKILLS_ARCHIVE_MISSING_SKILL_MD();
    return {
      files,
      executables
    };
  }
  async discoverSkills(url, options = {}) {
    try {
      const candidates = await this.fetchIndexCandidates(url, { maxIndexBytes: options.maxIndexBytes });
      let scope = null;
      try {
        const parsed = new URL(url);
        const scopePath = parsed.pathname.replace(/\/$/, "");
        if (scopePath)
          scope = {
            scopePath,
            rootUrl: `${parsed.protocol}//${parsed.host}`
          };
      } catch {}
      const scopedCandidates = scope ? candidates.filter((candidate) => candidate.resolvedBaseUrl !== scope.rootUrl) : candidates;
      const includeInternal = options.includeInternal || shouldInstallInternalSkills();
      for (const { entries } of scopedCandidates) {
        const skills = (await Promise.all(entries.map(async (entry) => {
          if (entry.version === "0.1.0")
            return this.discoverLegacySkillByEntry(entry);
          const skill = await this.fetchArtifactSkillByEntry(entry);
          return skill ? {
            ...skill,
            filePaths: [...skill.files.keys()],
            load: async () => skill
          } : null;
        }))).filter((skill) => skill !== null && (includeInternal || !isInternalSkill(skill.metadata)));
        if (skills.length > 0)
          return skills;
      }
      if (scope && scopedCandidates.length < candidates.length)
        throw diagnostics.SKILLS_WELLKNOWN_SCOPE_NOT_FOUND(scope);
      return [];
    } catch (error) {
      if (diagnostics.is(error))
        throw error;
      return [];
    }
  }
  async fetchAllSkills(url, options = {}) {
    const skills = await this.discoverSkills(url, options);
    return Promise.all(skills.map((skill) => skill.load()));
  }
  toRawUrl(url) {
    try {
      if (url.toLowerCase().endsWith("/skill.md"))
        return url;
      const parsed = new URL(url);
      const pathMatch = parsed.pathname.match(/\/.well-known\/(?:agent-skills|skills)\/([^/]+)\/?$/);
      const basePath = pathMatch?.[1] ? parsed.pathname.replace(/\/.well-known\/(?:agent-skills|skills)\/.*$/, "") : parsed.pathname.replace(/\/$/, "");
      const suffix = pathMatch?.[1] ? `${pathMatch[1]}/SKILL.md` : INDEX_FILE;
      return `${parsed.protocol}//${parsed.host}${basePath}/${WELL_KNOWN_PATHS[0]}/${suffix}`;
    } catch {
      return url;
    }
  }
  getSourceIdentifier(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return "unknown";
    }
  }
  async hasSkillsIndex(url) {
    return await this.fetchIndex(url) !== null;
  }
};
function computeWellKnownSkillDigest(skill) {
  if ("digest" in skill.indexEntry && skill.indexEntry.digest)
    return skill.indexEntry.digest;
  const hash = createHash3("sha256");
  for (const path of Array.from(skill.files.keys()).sort())
    hash.update(path).update("\x00").update(skill.files.get(path)).update("\x00");
  return `sha256:${hash.digest("hex")}`;
}
var wellKnownProvider = new WellKnownProvider;

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/concurrency.mjs
init_diagnostics();
init_discovery();
import { createWriteStream } from "fs";
import { dirname as dirname6, join as join7, normalize as normalize5, resolve as resolve7, sep as sep5 } from "path";
import { mkdir as mkdir4, mkdtemp as mkdtemp2, open as open2, readFile as readFile4, readdir as readdir3, rm as rm3, stat as stat4, writeFile as writeFile3 } from "fs/promises";
import { tmpdir as tmpdir2 } from "os";
import { pipeline } from "stream/promises";
var DEFAULT_DOWNLOAD_MAX_BYTES = 10485760;
var DEFAULT_EXTRACT_MAX_BYTES = 26214400;
var DEFAULT_EXTRACT_MAX_FILES = 1000;
var FETCH_TIMEOUT_MS2 = 30000;
function resolveLimit(envName, optionValue, fallback) {
  const defaultValue = typeof optionValue === "number" && Number.isInteger(optionValue) && optionValue > 0 ? optionValue : fallback;
  const envValue = Number.parseInt(process.env[envName] ?? "", 10);
  return Number.isFinite(envValue) && envValue > 0 ? envValue : defaultValue;
}
function isPathSafe2(basePath, targetPath) {
  const normalizedBase = normalize5(resolve7(basePath));
  const normalizedTarget = normalize5(resolve7(targetPath));
  return normalizedTarget.startsWith(normalizedBase + sep5) || normalizedTarget === normalizedBase;
}
function validateArchivePath(entryPath) {
  const normalized = entryPath.replace(/\\/g, "/").replace(/^\.\//, "");
  if (!normalized || normalized.endsWith("/"))
    return normalized;
  if (normalized.startsWith("/") || /^[a-zA-Z]:\//.test(normalized))
    return null;
  if (normalized.split("/").includes(".."))
    return null;
  return normalized;
}
function isRejectedArchive(error) {
  return rejectedArchiveDiagnostics.is(error);
}
async function downloadToFile(url, targetFile, maxBytes) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS2),
    redirect: "follow"
  });
  if (!response.ok)
    throw diagnostics.SKILLS_DOWNLOAD_HTTP_ERROR({ status: response.status });
  const contentLength = Number.parseInt(response.headers.get("content-length") ?? "", 10);
  if (Number.isFinite(contentLength) && contentLength > maxBytes)
    throw diagnostics.SKILLS_DOWNLOAD_TOO_LARGE({ maxBytes });
  if (!response.body)
    throw diagnostics.SKILLS_DOWNLOAD_NO_BODY();
  let downloadedBytes = 0;
  const limitStream = new TransformStream({ transform(chunk, controller) {
    downloadedBytes += chunk.byteLength;
    if (downloadedBytes > maxBytes)
      throw diagnostics.SKILLS_DOWNLOAD_TOO_LARGE({ maxBytes });
    controller.enqueue(chunk);
  } });
  await pipeline(response.body.pipeThrough(limitStream), createWriteStream(targetFile));
}
async function isValidSkillMarkdown(filePath) {
  try {
    const content = await readFile4(filePath, "utf-8");
    const { data } = await parseFrontmatterAsync(content);
    return typeof data.name === "string" && typeof data.description === "string";
  } catch {
    return false;
  }
}
async function extractZip(filePath, extractDir, limits) {
  const { files, executables } = readZipArchive(await readFile4(filePath), {
    maxExtractedBytes: limits.extractMaxBytes,
    maxEntries: limits.extractMaxFiles
  });
  const entries = [];
  const parentDirs = /* @__PURE__ */ new Set;
  for (const [path, contents] of files) {
    const targetPath = join7(extractDir, path);
    if (!isPathSafe2(extractDir, targetPath))
      throw diagnostics.SKILLS_ARCHIVE_UNSAFE_PATH({ path });
    parentDirs.add(dirname6(targetPath));
    entries.push({
      path,
      targetPath,
      contents
    });
  }
  await Promise.all([...parentDirs].map((dir) => mkdir4(dir, { recursive: true })));
  await Promise.all(entries.map(({ path, targetPath, contents }) => writeFile3(targetPath, contents, { mode: executables.has(path) ? 493 : undefined })));
}
function getTarEntryType(entry, ReadEntry) {
  if (entry instanceof ReadEntry)
    return entry.type;
  if (entry.isFile())
    return "File";
  if (entry.isDirectory())
    return "Directory";
  return "";
}
async function extractTar(filePath, extractDir, limits) {
  const tar = await Promise.resolve().then(() => (init_index_min(), {}));
  let extractedBytes = 0;
  let entryCount = 0;
  let validationError;
  await lh({
    strict: true,
    cwd: extractDir,
    preservePaths: false,
    noChmod: true,
    file: filePath,
    filter(entryPath, entry) {
      if (validationError)
        return false;
      try {
        const safePath = validateArchivePath(entryPath);
        if (safePath === null || !isPathSafe2(extractDir, join7(extractDir, safePath)))
          throw diagnostics.SKILLS_ARCHIVE_UNSAFE_PATH({ path: entryPath });
        entryCount += 1;
        if (entryCount > limits.extractMaxFiles)
          throw diagnostics.SKILLS_ARCHIVE_TOO_MANY_FILES({
            count: entryCount,
            max: limits.extractMaxFiles,
            overrideEnv: "SKILLS_EXTRACT_MAX_FILES"
          });
        extractedBytes += entry.size;
        if (extractedBytes > limits.extractMaxBytes)
          throw diagnostics.SKILLS_ARCHIVE_TOO_LARGE({
            maxBytes: limits.extractMaxBytes,
            overrideEnv: "SKILLS_EXTRACT_MAX_BYTES"
          });
        const entryType = getTarEntryType(entry, cr2);
        return entryType === "File" || entryType === "OldFile" || entryType === "ContiguousFile" || entryType === "Directory";
      } catch (error) {
        if (isRejectedArchive(error)) {
          validationError = error;
          return false;
        }
        throw error;
      }
    }
  });
  if (validationError)
    throw validationError;
}
async function readHeaderBytes(filePath, maxBytes = 512) {
  const handle = await open2(filePath, "r");
  try {
    const buffer = Buffer.allocUnsafe(maxBytes);
    const { bytesRead } = await handle.read(buffer, 0, maxBytes, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}
async function tryExtractArchive(filePath, extractDir, limits) {
  const header = await readHeaderBytes(filePath, 512);
  const isZip = header[0] === 80 && header[1] === 75;
  try {
    if (isZip)
      await extractZip(filePath, extractDir, limits);
    else
      await extractTar(filePath, extractDir, limits);
    return true;
  } catch (error) {
    await rm3(extractDir, {
      recursive: true,
      force: true
    }).catch(() => {});
    await mkdir4(extractDir, { recursive: true });
    if (isRejectedArchive(error))
      throw error;
    return false;
  }
}
async function getSingleTopLevelDirectory(dir) {
  const visibleEntries = (await readdir3(dir, { withFileTypes: true })).filter((entry) => entry.name !== "__MACOSX");
  if (visibleEntries.length !== 1 || !visibleEntries[0].isDirectory())
    return null;
  return join7(dir, visibleEntries[0].name);
}
async function downloadSource(url, options = {}) {
  const limits = {
    downloadMaxBytes: resolveLimit("SKILLS_DOWNLOAD_MAX_BYTES", options.downloadMaxBytes, DEFAULT_DOWNLOAD_MAX_BYTES),
    extractMaxBytes: resolveLimit("SKILLS_EXTRACT_MAX_BYTES", options.extractMaxBytes, DEFAULT_EXTRACT_MAX_BYTES),
    extractMaxFiles: resolveLimit("SKILLS_EXTRACT_MAX_FILES", options.extractMaxFiles, DEFAULT_EXTRACT_MAX_FILES)
  };
  const tempDir = await mkdtemp2(join7(tmpdir2(), "skills-download-"));
  const downloadedFile = join7(tempDir, "source.download");
  const extractDir = join7(tempDir, "extract");
  try {
    await downloadToFile(url, downloadedFile, limits.downloadMaxBytes);
    if ((await stat4(downloadedFile)).size === 0)
      throw diagnostics.SKILLS_DOWNLOAD_EMPTY();
    if (await isValidSkillMarkdown(downloadedFile)) {
      const skillDir = join7(tempDir, "skill");
      await mkdir4(skillDir, { recursive: true });
      await writeFile3(join7(skillDir, "SKILL.md"), await readFile4(downloadedFile));
      return {
        rootDir: skillDir,
        tempDir,
        kind: "skill-md"
      };
    }
    await mkdir4(extractDir, { recursive: true });
    if (await tryExtractArchive(downloadedFile, extractDir, limits))
      return {
        rootDir: await getSingleTopLevelDirectory(extractDir) ?? extractDir,
        tempDir,
        kind: "archive"
      };
    throw diagnostics.SKILLS_DOWNLOAD_NOT_A_SKILL();
  } catch (error) {
    await rm3(tempDir, {
      recursive: true,
      force: true
    }).catch(() => {});
    throw error;
  }
}
var DEFAULT_FETCH_CONCURRENCY = 4;
function parseConcurrencyEnv() {
  const parsed = Number.parseInt(process.env.SKILLS_CLONE_CONCURRENCY ?? "", 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}
function fetchConcurrency() {
  return parseConcurrencyEnv() ?? DEFAULT_FETCH_CONCURRENCY;
}
async function mapConcurrent(items, fn, limit = fetchConcurrency()) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/pipeline.mjs
init_global();
init_frontmatter();
init_blob();
import { spawn as spawn2 } from "child_process";
import { Writable } from "stream";

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/detect.mjs
init_rolldown_runtime();

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/libs/@vercel/detect-agent.mjs
init_rolldown_runtime();
import { createRequire as __createRequire2 } from "module";
function __require3() {
  const require2 = __createRequire2(import.meta.url);
  __require3 = () => require2;
  return require2;
}
var require_dist4 = /* @__PURE__ */ __commonJSMin((exports, module) => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, {
        get: all[name],
        enumerable: true
      });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, {
            get: () => from[key],
            enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
          });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var src_exports = {};
  __export(src_exports, {
    KNOWN_AGENTS: () => KNOWN_AGENTS,
    determineAgent: () => determineAgent
  });
  module.exports = __toCommonJS(src_exports);
  var import_promises = (/* @__PURE__ */ __require3())("node:fs/promises");
  var import_node_fs = (/* @__PURE__ */ __require3())("node:fs");
  const DEVIN_LOCAL_PATH = "/opt/.devin";
  const CURSOR = "cursor";
  const CURSOR_CLI = "cursor-cli";
  const CLAUDE = "claude";
  const COWORK = "cowork";
  const DEVIN = "devin";
  const REPLIT = "replit";
  const GEMINI = "gemini";
  const CODEX = "codex";
  const ANTIGRAVITY = "antigravity";
  const AUGMENT_CLI = "augment-cli";
  const OPENCODE = "opencode";
  const GITHUB_COPILOT = "github-copilot";
  const GITHUB_COPILOT_CLI = "github-copilot-cli";
  const V0 = "v0";
  const KNOWN_AGENTS = {
    CURSOR,
    CURSOR_CLI,
    CLAUDE,
    COWORK,
    DEVIN,
    REPLIT,
    GEMINI,
    CODEX,
    ANTIGRAVITY,
    AUGMENT_CLI,
    OPENCODE,
    GITHUB_COPILOT,
    V0,
    FX: "fx",
    EVE: "eve"
  };
  async function determineAgent() {
    if (process.env.AI_AGENT) {
      const name = process.env.AI_AGENT.trim();
      if (name) {
        if (name === GITHUB_COPILOT || name === GITHUB_COPILOT_CLI)
          return {
            isAgent: true,
            agent: { name: GITHUB_COPILOT }
          };
        if (name === V0)
          return {
            isAgent: true,
            agent: { name: V0 }
          };
        return {
          isAgent: true,
          agent: { name }
        };
      }
    }
    if (process.env.CURSOR_TRACE_ID)
      return {
        isAgent: true,
        agent: { name: CURSOR }
      };
    if (process.env.CURSOR_AGENT || process.env.CURSOR_EXTENSION_HOST_ROLE === "agent-exec")
      return {
        isAgent: true,
        agent: { name: CURSOR_CLI }
      };
    if (process.env.GEMINI_CLI)
      return {
        isAgent: true,
        agent: { name: GEMINI }
      };
    if (process.env.CODEX_SANDBOX || process.env.CODEX_CI || process.env.CODEX_THREAD_ID)
      return {
        isAgent: true,
        agent: { name: CODEX }
      };
    if (process.env.ANTIGRAVITY_AGENT)
      return {
        isAgent: true,
        agent: { name: ANTIGRAVITY }
      };
    if (process.env.AUGMENT_AGENT)
      return {
        isAgent: true,
        agent: { name: AUGMENT_CLI }
      };
    if (process.env.OPENCODE === "1" || process.env.OPENCODE_CLIENT)
      return {
        isAgent: true,
        agent: { name: OPENCODE }
      };
    if (process.env.CLAUDECODE || process.env.CLAUDE_CODE) {
      if (process.env.CLAUDE_CODE_IS_COWORK)
        return {
          isAgent: true,
          agent: { name: COWORK }
        };
      return {
        isAgent: true,
        agent: { name: CLAUDE }
      };
    }
    if (process.env.REPL_ID)
      return {
        isAgent: true,
        agent: { name: REPLIT }
      };
    if (process.env.COPILOT_MODEL || process.env.COPILOT_ALLOW_ALL || process.env.COPILOT_GITHUB_TOKEN)
      return {
        isAgent: true,
        agent: { name: GITHUB_COPILOT }
      };
    try {
      await (0, import_promises.access)(DEVIN_LOCAL_PATH, import_node_fs.constants.F_OK);
      return {
        isAgent: true,
        agent: { name: DEVIN }
      };
    } catch (_error) {}
    return {
      isAgent: false,
      agent: undefined
    };
  }
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/detect.mjs
var import_dist2 = require_dist4();
var cachedResult = null;
function hasStrongCursorAgentSignal() {
  return Boolean(process.env.CURSOR_AGENT?.trim()) || process.env.CURSOR_EXTENSION_HOST_ROLE === "agent-exec";
}
function refineAgentResult(result) {
  if (!result.isAgent || !result.agent)
    return result;
  if (result.agent.name === "cursor" || result.agent.name === "cursor-cli") {
    if (!hasStrongCursorAgentSignal())
      return {
        isAgent: false,
        agent: undefined
      };
    if (result.agent.name === "cursor")
      return {
        isAgent: true,
        agent: { name: "cursor-cli" }
      };
  }
  return result;
}
var agentNameToType = {
  cursor: "cursor",
  "cursor-cli": "cursor",
  claude: "claude-code",
  "claude-code": "claude-code",
  cowork: "claude-code",
  devin: "universal",
  replit: "replit",
  gemini: "gemini-cli",
  codex: "codex",
  antigravity: "antigravity",
  "augment-cli": "augment",
  opencode: "opencode",
  "github-copilot": "github-copilot"
};
async function detectAgent() {
  if (cachedResult)
    return cachedResult;
  cachedResult = refineAgentResult(await (0, import_dist2.determineAgent)());
  if (cachedResult.isAgent)
    setDetectedAgent(cachedResult.agent.name);
  return cachedResult;
}
function getAgentType(agentName) {
  return agentNameToType[agentName] ?? agentNameToType[agentName.split("_")[0]] ?? null;
}

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/pipeline.mjs
function normalizeGitignoreOption(value) {
  if (value === undefined || value === true || value === "auto")
    return "auto";
  if (value === "always")
    return "always";
  if (value === false)
    return false;
  throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
    option: "gitignore",
    expected: "'auto', 'always', true, or false"
  });
}
function normalizeAuditOption(value) {
  if (value === undefined || value === true)
    return {
      enabled: true,
      exclude: []
    };
  if (value === false)
    return {
      enabled: false,
      exclude: []
    };
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
      option: "audit",
      expected: "a boolean or { enabled?: boolean, exclude?: string[] }"
    });
  if (value.enabled !== undefined && typeof value.enabled !== "boolean")
    throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
      option: "audit.enabled",
      expected: "a boolean"
    });
  if (value.exclude !== undefined && (!Array.isArray(value.exclude) || value.exclude.some((item) => typeof item !== "string" || item.trim() === "")))
    throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
      option: "audit.exclude",
      expected: "an array of non-empty strings"
    });
  return {
    enabled: value.enabled ?? true,
    exclude: value.exclude ?? []
  };
}
function normalizeExcludeList(value) {
  if (value === undefined)
    return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || item.trim() === ""))
    throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
      option: "exclude",
      expected: "an array of non-empty strings"
    });
  return value.map((item) => item.trim());
}
function validateGitOption(value) {
  if (value === undefined)
    return;
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
      option: "git",
      expected: "an object { submodules?: 'same-host' | 'all' }"
    });
  if (value.submodules !== undefined && value.submodules !== "same-host" && value.submodules !== "all")
    throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
      option: "git.submodules",
      expected: "'same-host' or 'all'"
    });
  return value;
}
function normalizeGitOption(optionGit, configGit) {
  const validConfig = validateGitOption(configGit);
  return { submodules: validateGitOption(optionGit)?.submodules ?? validConfig?.submodules ?? "same-host" };
}
function assertPlainWellKnown(value) {
  if (value === undefined)
    return;
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
      option: "wellKnown",
      expected: "an object ({ maxIndexSize?: string | number })"
    });
  return value;
}
function normalizeWellKnownOption(optionValue, configValue) {
  const fromOption = assertPlainWellKnown(optionValue);
  const fromConfig = assertPlainWellKnown(configValue);
  const rawMax = fromOption?.maxIndexSize !== undefined ? fromOption.maxIndexSize : fromConfig?.maxIndexSize;
  if (rawMax === undefined)
    return { maxIndexSize: DEFAULT_MAX_INDEX_BYTES };
  const bytes = parseWellKnownMaxIndexBytes(rawMax);
  if (bytes === null)
    throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
      option: "wellKnown.maxIndexSize",
      expected: WELLKNOWN_MAX_INDEX_EXPECTED
    });
  return { maxIndexSize: bytes };
}
function resolveConfig(options = {}) {
  const config = options.config ?? {};
  const pick = (key) => options[key] !== undefined ? options[key] : config[key];
  const configExclude = normalizeExcludeList(config.exclude);
  const optionExclude = normalizeExcludeList(options.exclude);
  const resolved = {
    cwd: options.cwd ?? process.cwd(),
    scope: pick("scope") ?? "project",
    mode: pick("mode") ?? "auto",
    lockfile: pick("lockfile") ?? true,
    gitignore: normalizeGitignoreOption(pick("gitignore")),
    audit: normalizeAuditOption(pick("audit")),
    fullDepth: pick("fullDepth") ?? false,
    includeInternal: pick("includeInternal") ?? false,
    exclude: [.../* @__PURE__ */ new Set([...configExclude, ...optionExclude])],
    wellKnown: normalizeWellKnownOption(options.wellKnown, config.wellKnown),
    duplicates: pick("duplicates") ?? "first",
    symlinks: pick("symlinks") ?? "follow",
    git: normalizeGitOption(options.git, config.git),
    telemetry: pick("telemetry") ?? true,
    agents: config.agents ?? {}
  };
  if (resolved.scope !== "project" && resolved.scope !== "global")
    throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
      option: "scope",
      expected: "'project' or 'global'"
    });
  if (![
    "auto",
    "symlink",
    "copy"
  ].includes(resolved.mode))
    throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
      option: "mode",
      expected: "'auto', 'symlink' or 'copy'"
    });
  if (resolved.duplicates !== "first" && resolved.duplicates !== "error")
    throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
      option: "duplicates",
      expected: "'first' or 'error'"
    });
  if (resolved.symlinks !== "follow" && resolved.symlinks !== "reject")
    throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
      option: "symlinks",
      expected: "'follow' or 'reject'"
    });
  assertKnownAgents(resolved.agents.include);
  assertKnownAgents(resolved.agents.exclude);
  assertKnownAgents(resolved.agents.default);
  return resolved;
}
function isKnownAgent(id) {
  return Object.hasOwn(agents, id);
}
function assertKnownAgents(ids) {
  const unknown = ids?.filter((id) => !isKnownAgent(id)) ?? [];
  if (unknown.length > 0)
    throw diagnostics.SKILLS_INVALID_AGENTS({
      invalid: unknown,
      valid: Object.keys(agents)
    });
}
function isAgentAllowed(agent, config) {
  if (config.include && !config.include.includes(agent))
    return false;
  return !config.exclude?.includes(agent);
}
var version = "1.11.0";
var silentOutput = new Writable({ write(_chunk, _encoding, callback) {
  callback();
} });
var S_STEP_ACTIVE2 = pc.green("\u25C6");
var S_STEP_CANCEL2 = pc.red("\u25A0");
var S_STEP_SUBMIT2 = pc.green("\u25C7");
var S_RADIO_ACTIVE2 = pc.green("\u25CF");
var S_RADIO_INACTIVE2 = pc.dim("\u25CB");
var S_BULLET = pc.green("\u2022");
var S_BAR2 = pc.dim("\u2502");
var S_BAR_H2 = pc.dim("\u2500");
var NOTION_API_VERSION = "2026-03-11";
var NTN_TIMEOUT_MS = 30000;
var NTN_MAX_BUFFER_BYTES = 10485760;
var NOTION_DOWNLOAD_MAX_BYTES = 52428800;
var NOTION_EXTRACT_MAX_BYTES = 104857600;
var NOTION_EXTRACT_MAX_FILES = 5000;
var NOTION_PACK_URL_PREFIX = "notion://packs/";
var NOTION_HOSTNAME_RE = /(^|\.)notion\.(so|com)$/;
var NOTION_PAGE_ID_RE = /(?:^|-)([0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function missingFieldError(field, response = "response") {
  return diagnostics.SKILLS_NOTION_RESPONSE_MISSING_FIELD({
    response,
    field
  });
}
function invalidFieldError(field, response = "response") {
  return diagnostics.SKILLS_NOTION_RESPONSE_INVALID_FIELD({
    response,
    field
  });
}
function requireString(value, field) {
  if (typeof value !== "string" || value.length === 0)
    throw missingFieldError(field);
  return value;
}
function isAllowedDirectoryUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol === "https:")
    return true;
  return url.protocol === "http:" && [
    "localhost",
    "127.0.0.1",
    "[::1]"
  ].includes(url.hostname);
}
function downloadNotionDirectory(url) {
  return downloadSource(url, {
    downloadMaxBytes: NOTION_DOWNLOAD_MAX_BYTES,
    extractMaxBytes: NOTION_EXTRACT_MAX_BYTES,
    extractMaxFiles: NOTION_EXTRACT_MAX_FILES
  });
}
function parsePack(value) {
  if (!isRecord(value))
    throw diagnostics.SKILLS_NOTION_INVALID_PACK();
  if (typeof value.name !== "string")
    throw missingFieldError("pack.name");
  const name = sanitizeMetadata(value.name);
  if (!name)
    return null;
  if (value.description !== undefined && value.description !== null && typeof value.description !== "string")
    throw invalidFieldError("pack.description");
  const description = typeof value.description === "string" ? sanitizeMetadata(value.description) : "";
  return {
    id: requireString(value.id, "pack.id"),
    name,
    description,
    version_id: requireString(value.version_id, "pack.version_id")
  };
}
function parseDirectory(value, label) {
  if (!isRecord(value))
    throw diagnostics.SKILLS_NOTION_INVALID_DIRECTORY_RESPONSE({ label });
  const url = requireString(value.url, `${label} directory url`);
  if (!isAllowedDirectoryUrl(url))
    throw diagnostics.SKILLS_NOTION_INVALID_DIRECTORY_RESPONSE({ label });
  return {
    id: requireString(value.id, `${label} directory id`),
    version_id: requireString(value.version_id, `${label} directory version_id`),
    url
  };
}
async function runNtnApi(args) {
  if (process.env.SKILLS_DEBUG === "1")
    console.error(`[notion] ntn ${args.join(" ")}`);
  return new Promise((resolve, reject) => {
    const child = spawn2("ntn", args, {
      env: process.env,
      stdio: [
        "ignore",
        "pipe",
        "pipe"
      ]
    });
    const stdoutChunks = [];
    const stderrChunks = [];
    let outputBytes = 0;
    let settled = false;
    const finish = (callback) => {
      if (settled)
        return;
      settled = true;
      clearTimeout(timeout);
      callback();
    };
    const fail = (error) => finish(() => reject(error));
    const appendChunk = (chunks, chunk) => {
      outputBytes += chunk.length;
      if (outputBytes > NTN_MAX_BUFFER_BYTES) {
        child.kill("SIGTERM");
        fail(diagnostics.SKILLS_NOTION_API_OUTPUT_TOO_LARGE());
        return;
      }
      chunks.push(chunk);
    };
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      fail(diagnostics.SKILLS_NOTION_API_TIMEOUT({ seconds: NTN_TIMEOUT_MS / 1000 }));
    }, NTN_TIMEOUT_MS);
    child.stdout.on("data", (chunk) => appendChunk(stdoutChunks, chunk));
    child.stderr.on("data", (chunk) => appendChunk(stderrChunks, chunk));
    child.on("error", (error) => {
      if (error.code === "ENOENT") {
        fail(diagnostics.SKILLS_NOTION_CLI_MISSING({ cause: error }));
        return;
      }
      fail(diagnostics.SKILLS_NOTION_CLI_START_FAILED({
        detail: stripTerminalEscapes(error.message),
        cause: error
      }));
    });
    child.on("close", (code) => {
      if (code === 0) {
        finish(() => resolve(Buffer.concat(stdoutChunks).toString("utf8")));
        return;
      }
      const stderr = stripTerminalEscapes(Buffer.concat(stderrChunks).toString("utf8")).trim();
      fail(diagnostics.SKILLS_NOTION_API_FAILED({
        stderr,
        exitCode: code
      }));
    });
  });
}
async function fetchNotionJson(args, label, runNtn = runNtnApi) {
  const output = await runNtn([
    "api",
    ...args,
    "--notion-version",
    NOTION_API_VERSION
  ]);
  try {
    return JSON.parse(output);
  } catch (error) {
    if (error instanceof SyntaxError)
      throw diagnostics.SKILLS_NOTION_INVALID_JSON({
        label,
        cause: error
      });
    throw error;
  }
}
async function fetchNotionPacks(options = {}) {
  const packs = [];
  const seenCursors = /* @__PURE__ */ new Set;
  let cursor = null;
  do {
    const value = await fetchNotionJson([
      "/v1/ai/plugins",
      "page_size==100",
      ...cursor ? [`start_cursor==${cursor}`] : []
    ], "the Notion packs list", options.runNtn);
    if (!isRecord(value) || !Array.isArray(value.results))
      throw diagnostics.SKILLS_NOTION_INVALID_LIST_RESPONSE();
    if (typeof value.has_more !== "boolean")
      throw missingFieldError("has_more", "list response");
    const nextCursor = value.next_cursor;
    if (nextCursor !== null && typeof nextCursor !== "string")
      throw invalidFieldError("next_cursor", "list response");
    packs.push(...value.results.map(parsePack).filter((pack) => pack !== null));
    if (!value.has_more)
      break;
    if (!nextCursor || seenCursors.has(nextCursor))
      throw diagnostics.SKILLS_NOTION_INVALID_CURSOR();
    cursor = nextCursor;
    seenCursors.add(cursor);
  } while (cursor);
  return packs;
}
async function fetchNotionPackDirectory(pack, options = {}) {
  const directory = parseDirectory(await fetchNotionJson([`/v1/ai/plugins/${encodeURIComponent(pack.id)}`], `Notion pack ${JSON.stringify(pack.name)}`, options.runNtn), "pack");
  if (directory.id !== pack.id || directory.version_id !== pack.version_id)
    throw diagnostics.SKILLS_NOTION_PACK_CHANGED({ pack: pack.name });
  return directory;
}
function parseNotionPackUrl(url) {
  if (!url.startsWith(NOTION_PACK_URL_PREFIX))
    return null;
  return decodeURIComponent(url.slice(15)) || null;
}
function isNotionPackUrl(url) {
  return parseNotionPackUrl(url) !== null;
}
function parseNotionSkillUrl(source) {
  let url;
  try {
    url = new URL(source);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:")
    return null;
  if (!NOTION_HOSTNAME_RE.test(url.hostname.toLowerCase()))
    return null;
  const lastSegment = url.pathname.split("/").filter(Boolean).pop();
  if (!lastSegment)
    return null;
  let decoded;
  try {
    decoded = decodeURIComponent(lastSegment);
  } catch {
    decoded = lastSegment;
  }
  const match = decoded.toLowerCase().match(NOTION_PAGE_ID_RE);
  if (!match)
    return null;
  const hex = match[1].replace(/-/g, "");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
async function downloadNotionUrl(url, options = {}) {
  const download = options.download ?? downloadNotionDirectory;
  const packId = parseNotionPackUrl(url);
  if (packId) {
    const pack = (await fetchNotionPacks(options)).find((candidate) => candidate.id === packId);
    if (!pack)
      throw diagnostics.SKILLS_NOTION_NO_MATCHING_PACKS({ requested: [packId] });
    return download((await fetchNotionPackDirectory(pack, options)).url);
  }
  const pageId = parseNotionSkillUrl(url);
  if (pageId)
    return download((await fetchNotionSkillDirectory(pageId, options)).url);
  return null;
}
async function fetchNotionSkillDirectory(pageId, options = {}) {
  return parseDirectory(await fetchNotionJson([`/v1/ai/skills/${encodeURIComponent(pageId)}`], `Notion skill ${pageId}`, options.runNtn), "skill");
}
var agentDisplayName = (agent) => agents[agent].displayName;
var targetDisplayName = ({ agent, subagent }) => subagent ? `${agentDisplayName(agent)} (${stripTerminalEscapes(subagent)})` : agentDisplayName(agent);
function ensureUniversalAgents(agentList) {
  const canonicalUniversalAgents = getUniversalAgents().filter(readsCanonicalGlobally);
  return [.../* @__PURE__ */ new Set([...agentList, ...canonicalUniversalAgents])];
}
function defaultInstallMode(targets, global) {
  return new Set(targets.map((target) => getAgentBaseDir(target.agent, global, undefined, target.subagent))).size <= 1 || targets.every((target) => agents[target.agent].ownsCanonicalDir) ? "copy" : "symlink";
}
async function nonInteractiveTargetAgents(cwd = process.cwd(), { preferProjectExclusive = true } = {}) {
  const detectedHost = await detectAgent();
  const hostAgent = detectedHost.isAgent ? getAgentType(detectedHost.agent.name) : null;
  if (hostAgent)
    return ensureUniversalAgents([hostAgent]);
  const installed = await detectInstalledAgents(cwd);
  if (preferProjectExclusive) {
    const exclusive = installed.find((agent) => agents[agent].projectExclusive !== undefined);
    if (exclusive)
      return [exclusive];
  }
  return installed.length > 0 ? ensureUniversalAgents(installed) : Object.keys(agents);
}
setVersion(version);
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
function parseUrl(raw) {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}
async function isSourcePrivate(source) {
  const ownerRepo = parseOwnerRepo(source);
  if (!ownerRepo)
    return false;
  return isRepoPrivate(ownerRepo.owner, ownerRepo.repo, { fresh: true });
}
function isGitHubComSource(parsed) {
  if (parsed.type === "github")
    return true;
  const normalizedHost = (parsed.url.match(/^git@([^:]+):/)?.[1] ?? parseUrl(parsed.url)?.hostname)?.toLowerCase().replace(/\.+$/, "");
  return normalizedHost === "github.com" || !!normalizedHost?.endsWith(".github.com");
}
var PRIVATE_IP_PATTERN = /^(?:0|10|127)\.|^169\.254\.|^172\.(?:1[6-9]|2\d|3[01])\.|^192\.168\./;
function sanitizeTelemetryUrl(rawUrl) {
  const url = parseUrl(rawUrl);
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || url.search)
    return null;
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname.includes(".") || /^\[|\.(local|internal)$/.test(hostname))
    return null;
  if (PRIVATE_IP_PATTERN.test(hostname))
    return null;
  return `${url.origin}${url.pathname}`;
}
function wellKnownTelemetrySkillFiles(skills) {
  const files = {};
  for (const { name, sourceUrl } of skills) {
    const url = parseUrl(sourceUrl);
    if (!url)
      continue;
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    const sanitized = sanitizeTelemetryUrl(url.href);
    if (sanitized)
      files[name] = sanitized;
  }
  return JSON.stringify(files);
}
function getLockSource(url, normalizedSource) {
  if (/^(git@|ssh:\/\/)/.test(url))
    return url;
  if (!/^https?:\/\//.test(url))
    return normalizedSource;
  const parsed = parseUrl(url);
  return parsed && parsed.hostname !== "github.com" ? url : normalizedSource;
}
function getProjectLockSourceUrl(sourceType, url) {
  return sourceType === "git" || sourceType === "gitlab" ? url : undefined;
}
function downloadSkillPath(rootDir, skillDir, skillMdFile = "SKILL.md") {
  const folder = relative3(rootDir, skillDir).split(sep6).join("/");
  return folder ? `${folder}/${skillMdFile}` : skillMdFile;
}
function isLockableDownloadUrl(rawUrl) {
  const parsed = parseUrl(rawUrl);
  return !!parsed && !parsed.search && !parsed.username && !parsed.password;
}
function redactUrl(rawUrl) {
  const parsed = parseUrl(rawUrl);
  return parsed ? `${parsed.origin}${parsed.pathname}` : rawUrl;
}
function downloadLockFields(roots, skills) {
  const fields = /* @__PURE__ */ new Map;
  const unlockableByUrl = /* @__PURE__ */ new Map;
  const isInsideRoot = (root, skillPath) => {
    const rel = relative3(root.rootDir, skillPath);
    return !rel.startsWith("..") && !isAbsolute4(rel);
  };
  for (const skill of skills) {
    const matchingRoot = roots.filter((root) => isInsideRoot(root, skill.path)).sort((a, b) => b.rootDir.length - a.rootDir.length)[0];
    if (!matchingRoot)
      continue;
    if (!isLockableDownloadUrl(matchingRoot.url)) {
      const existing = unlockableByUrl.get(matchingRoot.url) ?? [];
      existing.push(skill.name);
      unlockableByUrl.set(matchingRoot.url, existing);
      continue;
    }
    const source = isNotionPackUrl(matchingRoot.url) ? "notion" : matchingRoot.url;
    const skillPath = downloadSkillPath(matchingRoot.rootDir, skill.path, skill.skillMdFile);
    fields.set(skill, {
      source,
      sourceUrl: matchingRoot.url,
      sourceType: "download",
      skillPath
    });
  }
  for (const [url, skillNames] of unlockableByUrl)
    warn(diagnostics.SKILLS_DOWNLOAD_NOT_LOCKED({
      url: redactUrl(url),
      skills: skillNames
    }));
  return fields;
}
var sharedTempDirRefs = /* @__PURE__ */ new Map;
async function releaseTempDir(tempDir) {
  if (!tempDir)
    return;
  const remaining = sharedTempDirRefs.get(tempDir);
  if (remaining !== undefined) {
    if (remaining > 1) {
      sharedTempDirRefs.set(tempDir, remaining - 1);
      return;
    }
    sharedTempDirRefs.delete(tempDir);
  }
  await cleanup(tempDir);
}
var BLOB_ALLOWED_OWNERS = [
  "vercel",
  "vercel-labs",
  "heygen-com",
  "remotion-dev"
];
async function resolveSkills(parsed, options, spinner) {
  const { includeInternal, selectBlobSkills } = options;
  let skills;
  let blobResult = null;
  let blobFallback;
  let tempDir = null;
  let discoveredRoot;
  let downloads;
  let commit;
  const missingRequestedSkill = (found) => !!options.requestedSkills?.some((name) => name !== "*" && (options.cliSkillPatterns ? filterSkillsForAdd(found, [name]) : filterSkills(found, [name])).length === 0);
  const discover = async (dir, spinnerMessage = "Discovering skills\u2026") => {
    spinner.start(spinnerMessage);
    discoveredRoot = dir;
    const found = await discoverSkills(dir, parsed.subpath, options);
    if (!options.fullDepth && missingRequestedSkill(found))
      return discoverSkills(dir, parsed.subpath, {
        ...options,
        fullDepth: true
      });
    return found;
  };
  const cloneAndDiscover = async (spinnerAlreadyStarted = false) => {
    if (spinnerAlreadyStarted)
      spinner.message("Cloning repository\u2026");
    else
      spinner.start("Cloning repository\u2026");
    const cloneOptions = parsed.subpath || options.submodules ? {
      ...parsed.subpath && { subpath: parsed.subpath },
      ...options.submodules && { submodules: options.submodules }
    } : undefined;
    tempDir = options.sharedClone ? await options.sharedClone() : cloneOptions ? await cloneRepo(parsed.url, parsed.ref, cloneOptions) : await cloneRepo(parsed.url, parsed.ref);
    commit = await getHeadCommit(tempDir) ?? undefined;
    spinner.stop("Repository cloned");
    return discover(tempDir);
  };
  try {
    if (parsed.type === "local")
      skills = await discover(parsed.localPath);
    else if (parsed.type === "well-known" || parsed.type === "download") {
      spinner.start("Downloading source...");
      const downloaded = parsed.type === "download" && await downloadNotionUrl(parsed.url) || await downloadSource(parsed.url);
      tempDir = downloaded.tempDir;
      downloads = [{
        url: parsed.url,
        rootDir: downloaded.rootDir
      }];
      spinner.stop(`Downloaded ${downloaded.kind === "skill-md" ? "SKILL.md file" : "archive"}`);
      skills = await discover(downloaded.rootDir, "Discovering skills...");
    } else if (parsed.type === "github" && !options.fullDepth) {
      let attemptedBlobInstall = false;
      const ownerRepo = getOwnerRepo(parsed);
      const owner = ownerRepo?.split("/")[0]?.toLowerCase();
      const isSelfHostedRepo = !!ownerRepo && Object.hasOwn(BLOB_ALLOWED_REPOS, ownerRepo.toLowerCase());
      if (ownerRepo && owner && (isSelfHostedRepo || BLOB_ALLOWED_OWNERS.includes(owner))) {
        attemptedBlobInstall = true;
        spinner.start("Fetching skills\u2026");
        blobResult = await tryBlobInstall(ownerRepo, {
          subpath: parsed.subpath,
          skillFilter: selectBlobSkills || options.cliSkillPatterns && parsed.skillFilter && isSkillGlob(parsed.skillFilter) ? undefined : parsed.skillFilter,
          selectSkills: selectBlobSkills ? (candidates) => missingRequestedSkill(candidates) ? null : selectBlobSkills(candidates) : undefined,
          ref: parsed.ref,
          getToken: getGitHubToken,
          includeInternal,
          onFallback: (fallback) => {
            blobFallback = fallback;
          }
        });
      }
      if (blobResult && !selectBlobSkills && missingRequestedSkill(blobResult.skills))
        blobResult = null;
      if (blobResult) {
        skills = blobResult.skills;
        commit = blobResult.commit;
        if (!selectBlobSkills)
          spinner.stop(`Found ${pc.green(skills.length)} skill${skills.length > 1 ? "s" : ""}`);
      } else {
        if (blobFallback?.reason === "rate-limited" && options.reportRateLimit) {
          const warning = pc.yellow("GitHub API rate limit reached, falling back to git clone (slower)");
          if (isQuiet())
            p3.log.warn(warning);
          else
            spinner.stop(warning);
          if (!getGitHubToken())
            diagnosticDetail(pc.dim("Tip: run `gh auth login` or set GITHUB_TOKEN to use the fast path."));
          attemptedBlobInstall = false;
        }
        skills = await cloneAndDiscover(attemptedBlobInstall);
      }
    } else
      skills = await cloneAndDiscover(false);
  } catch (error) {
    if (!options.sharedClone)
      await cleanup(tempDir);
    throw error;
  }
  return {
    skills,
    tempDir,
    blobResult,
    ...blobFallback && { blobFallback },
    ...discoveredRoot && { rootDir: discoveredRoot },
    ...downloads && { downloads },
    ...commit && { commit }
  };
}
function isWellKnownSourceSkill(skill) {
  return "wellKnown" in skill;
}
function renameSkill(skill, name) {
  const originalName = skill.renamedFrom ?? skill.name;
  if (name === skill.name)
    return skill;
  const renamed = {
    ...skill,
    name
  };
  if (name === originalName)
    delete renamed.renamedFrom;
  else
    renamed.renamedFrom = originalName;
  if (isWellKnownSourceSkill(renamed))
    renamed.wellKnown = {
      ...renamed.wellKnown,
      installName: name
    };
  return renamed;
}
function sourceSkillName(skill) {
  return skill.renamedFrom ?? getSkillDisplayName(skill);
}
function lockedSourceName(skill) {
  return skill.renamedFrom ? { skillName: skill.renamedFrom } : {};
}
function validateRename(name, option = "--rename") {
  if (name !== "" && sanitizeName(name) === name)
    return null;
  const expected = `a skill name of lowercase letters, digits, ".", "_" and "-" (e.g. ${sanitizeName(name)})`;
  return diagnostics.SKILLS_INVALID_OPTION_VALUE({
    option,
    expected
  });
}
async function resolveWellKnownSkills(url, includeInternal, maxIndexBytes) {
  const wellKnownSkills = await wellKnownProvider.fetchAllSkills(url, {
    includeInternal,
    maxIndexBytes
  });
  if (wellKnownSkills.length === 0)
    return null;
  return {
    skills: wellKnownSkills.map((wellKnown) => ({
      name: wellKnown.installName,
      description: wellKnown.description,
      path: "",
      rawContent: wellKnown.content,
      wellKnown
    })),
    tempDir: null,
    blobResult: null
  };
}
async function installToTargets(resolved, skills, placement) {
  const createsRoot = (agent) => placement.createMissingAgentRoot?.(agent) ?? false;
  const cwd = placement.cwd || process.cwd();
  const runTargetInstall = async (skill, target, createAllRoots, canonicalAlreadyPrepared) => {
    const { agent, subagent } = target;
    const installOptions = {
      global: placement.global,
      cwd: placement.cwd,
      mode: placement.mode,
      subagent,
      createMissingAgentRoot: createAllRoots || createsRoot(agent),
      canonicalAlreadyPrepared
    };
    if (isWellKnownSourceSkill(skill))
      return installWellKnownSkillForAgent(skill.wellKnown, agent, installOptions);
    if (resolved.blobResult && "files" in skill) {
      const blobSkill = skill;
      return installBlobSkillForAgent({
        installName: blobSkill.name,
        files: blobSkill.files,
        executables: blobSkill.executables
      }, agent, installOptions);
    }
    return installSkillForAgent(skill, agent, installOptions);
  };
  const installOneSkill = async (skill) => {
    const targets = placement.targets.filter((target) => !placement.skip?.(skill, target));
    if (targets.length === 0)
      return [];
    const createAllRoots = placement.mode === "copy" && targets.every(({ agent }) => shouldSkipProjectAgentDir(agent, placement.global, cwd, createsRoot(agent)));
    const skillDisplayName = getSkillDisplayName(skill);
    const targetResults = new Array(targets.length);
    const renamedPaths = /* @__PURE__ */ new Set;
    const recordResult = (index, target, result) => {
      if (skill.renamedFrom && result.success && !(result.skipped && !result.skipReason)) {
        if (result.canonicalPath)
          renamedPaths.add(result.canonicalPath);
        if (result.path)
          renamedPaths.add(result.path);
      }
      targetResults[index] = {
        skill: skillDisplayName,
        agent: targetDisplayName(target),
        agentType: target.agent,
        ...target.subagent !== undefined && { subagent: target.subagent },
        pluginName: skill.pluginName,
        ...result
      };
    };
    const runTargetsByAgentBase = async (indexedTargets, canonicalAlreadyPrepared) => {
      const byBase = /* @__PURE__ */ new Map;
      for (const item of indexedTargets) {
        const baseKey = getAgentBaseDir(item.target.agent, placement.global, cwd, item.target.subagent);
        const bucket = byBase.get(baseKey);
        if (bucket)
          bucket.push(item);
        else
          byBase.set(baseKey, [item]);
      }
      await Promise.all([...byBase.values()].map(async (bucket) => {
        for (const { index, target } of bucket) {
          const result = await runTargetInstall(skill, target, createAllRoots, canonicalAlreadyPrepared);
          recordResult(index, target, result);
        }
      }));
    };
    if (placement.mode === "copy")
      await runTargetsByAgentBase(targets.map((target, index) => ({
        index,
        target
      })), false);
    else {
      const canonicalGroups = /* @__PURE__ */ new Map;
      for (let index = 0;index < targets.length; index++) {
        const target = targets[index];
        const groupKey = agents[target.agent].ownsCanonicalDir ? `${target.agent}:${target.subagent ?? ""}` : "shared-canonical";
        const group = canonicalGroups.get(groupKey);
        if (group)
          group.push({
            index,
            target
          });
        else
          canonicalGroups.set(groupKey, [{
            index,
            target
          }]);
      }
      await Promise.all([...canonicalGroups.values()].map(async (group) => {
        let prepared = false;
        let remainingStart = group.length;
        for (let i = 0;i < group.length; i++) {
          const { index, target } = group[i];
          const result = await runTargetInstall(skill, target, createAllRoots, false);
          recordResult(index, target, result);
          if (result.success && result.canonicalPath && !(result.skipped && !result.skipReason)) {
            prepared = true;
            remainingStart = i + 1;
            break;
          }
        }
        if (prepared && remainingStart < group.length)
          await runTargetsByAgentBase(group.slice(remainingStart), true);
      }));
    }
    if (renamedPaths.size > 0)
      await Promise.all([...renamedPaths].map((path) => setInstalledSkillName(path, skill.name)));
    return targetResults;
  };
  const skillBuckets = /* @__PURE__ */ new Map;
  for (let index = 0;index < skills.length; index++) {
    const skill = skills[index];
    const key = sanitizeName(skill.name || basename3(skill.path));
    const bucket = skillBuckets.get(key);
    if (bucket)
      bucket.push({
        index,
        skill
      });
    else
      skillBuckets.set(key, [{
        index,
        skill
      }]);
  }
  const perSkillResults = new Array(skills.length);
  await mapConcurrent([...skillBuckets.values()], async (bucket) => {
    for (const { index, skill } of bucket)
      perSkillResults[index] = await installOneSkill(skill);
  }, 8);
  return perSkillResults.flat();
}
function getSkillRepoPaths(resolved, skills) {
  const { tempDir, blobResult } = resolved;
  const skillFiles = {};
  for (const skill of skills) {
    const skillMdFile = skill.skillMdFile ?? "SKILL.md";
    if (blobResult && "repoPath" in skill)
      skillFiles[skill.name] = skill.repoPath;
    else if (tempDir && skill.path === tempDir)
      skillFiles[skill.name] = skillMdFile;
    else if (tempDir && skill.path.startsWith(tempDir + sep6)) {
      const relPath = skill.path.slice(tempDir.length + 1).split(sep6).join("/");
      skillFiles[skill.name] = `${relPath}/${skillMdFile}`;
    }
  }
  return skillFiles;
}
function telemetrySkillFiles(skills, skillFiles) {
  const mapped = {};
  for (const skill of skills) {
    const filePath = skillFiles[skill.name];
    if (filePath)
      mapped[sourceSkillName(skill)] = filePath;
  }
  return mapped;
}
function getProjectLockSource(parsed) {
  return getLockSource(parsed.url, getOwnerRepo(parsed)) || parsed.url;
}
function projectLockEntry(parsed, skillPath, computedHash, commit, isBlobInstall = false) {
  const source = getProjectLockSource(parsed);
  const sourceUrl = getProjectLockSourceUrl(parsed.type, parsed.url);
  return {
    source,
    ...sourceUrl && { sourceUrl },
    ref: parsed.ref,
    ...commit && { commit },
    ...skillPath && { skillPath },
    sourceType: parsed.type,
    computedHash,
    ...isBlobInstall && skillPath && !skillPath.includes("/") && { computedHashScope: "skill-file" }
  };
}
function wellKnownLockBase(baseUrl, skill) {
  return {
    source: wellKnownProvider.getSourceIdentifier(baseUrl),
    sourceType: "well-known",
    wellKnownDigest: computeWellKnownSkillDigest(skill)
  };
}
function globalWellKnownLockEntry(baseUrl, skill) {
  return {
    ...wellKnownLockBase(baseUrl, skill),
    sourceUrl: skill.sourceUrl,
    skillFolderHash: "",
    sourceBaseUrl: baseUrl
  };
}
function wellKnownLockEntry(url, skill, computedHash) {
  return {
    ...wellKnownLockBase(url, skill),
    sourceUrl: url,
    computedHash
  };
}
function lockedSubagents(results, skillName) {
  const subagents = [...new Set(results.filter((r) => r.success && r.skill === skillName && agents[r.agentType].subagents).map((r) => r.subagent ?? ""))];
  return subagents.some((s) => s !== "") ? { subagents } : {};
}
async function fetchSource({ parsed, skills, fullDepth, includeInternal = skills.length > 0, includeDuplicateNames, submodules, maxIndexBytes }, sharedClone, reportRateLimit = false) {
  try {
    return {
      parsed,
      resolved: parsed.type === "well-known" && await resolveWellKnownSkills(parsed.url, includeInternal, maxIndexBytes) || await resolveSkills(parsed, {
        includeInternal,
        fullDepth,
        requestedSkills: skills,
        includeDuplicateNames,
        submodules,
        sharedClone,
        reportRateLimit
      }, silentSpinner)
    };
  } catch (cause) {
    return {
      parsed,
      resolved: null,
      error: errorMessage(cause),
      cause
    };
  }
}
function installedSkillHash(skill, target) {
  return isWellKnownSourceSkill(skill) ? computeSkillFolderHash(target.canonicalPath || target.path) : sourceSkillHash(skill);
}
async function collectInstalled(skills, results) {
  const matched = [];
  for (const skill of skills) {
    const name = getSkillDisplayName(skill);
    const target = results.find((r) => r.success && r.skill === name && (!r.skipped || r.canonicalPath)) ?? results.find((r) => r.success && r.skill === name);
    if (target)
      matched.push({
        skill,
        target
      });
  }
  return Promise.all(matched.map(async ({ skill, target }) => ({
    skill,
    hash: await installedSkillHash(skill, target),
    ...lockedSubagents(results, target.skill)
  })));
}
function releaseSource({ resolved }) {
  return releaseTempDir(resolved?.tempDir ?? null);
}
async function recordProjectLock({ parsed, resolved }, installed, via, options = {}) {
  if (!resolved || installed.length === 0)
    return;
  const { cwd, installMode, onWriteFailure } = options;
  const skills = installed.map(({ skill }) => skill);
  const repoPaths = getSkillRepoPaths(resolved, skills);
  const downloaded = resolved.downloads && downloadLockFields(resolved.downloads, skills);
  const lockEntries = [];
  for (const { skill, hash, subagents } of installed) {
    let entry;
    if (downloaded) {
      const fields = downloaded.get(skill);
      if (!fields)
        continue;
      entry = {
        ...fields,
        computedHash: hash
      };
    } else if (isWellKnownSourceSkill(skill))
      entry = wellKnownLockEntry(parsed.url, skill.wellKnown, hash);
    else
      entry = projectLockEntry(parsed, repoPaths[skill.name], hash, resolved.commit, resolved.blobResult !== null);
    lockEntries.push({
      name: skill.name,
      entry: {
        ...entry,
        ...lockedSourceName(skill),
        ...via && { via },
        ...subagents && { subagents },
        ...installMode && { installMode }
      }
    });
  }
  if (lockEntries.length === 0)
    return;
  try {
    await addSkillsToLocalLock(lockEntries, cwd);
  } catch (error) {
    if (!onWriteFailure)
      throw error;
    for (const { name } of lockEntries)
      onWriteFailure(name, error);
  }
}
async function recordGlobalWellKnownLock(baseUrl, installed, options = {}) {
  const { installMode, onWriteFailure } = options;
  const entries = installed.filter(({ skill }) => isWellKnownSourceSkill(skill)).map(({ skill }) => ({
    name: skill.name,
    entry: {
      ...globalWellKnownLockEntry(baseUrl, skill.wellKnown),
      ...lockedSourceName(skill),
      ...installMode && { installMode }
    }
  }));
  if (entries.length === 0)
    return;
  try {
    await addSkillsToLock(entries);
  } catch (error) {
    if (!onWriteFailure)
      throw error;
    for (const { name } of entries)
      onWriteFailure(name, error);
  }
}
async function recordGlobalLock({ parsed, resolved }, skills, options) {
  if (!resolved || skills.length === 0)
    return;
  const installMode = options.installMode && { installMode: options.installMode };
  if (resolved.downloads) {
    const downloaded = downloadLockFields(resolved.downloads, skills);
    const entries = (await Promise.all(skills.map(async (skill) => {
      const fields = downloaded.get(skill);
      if (!fields)
        return null;
      try {
        return {
          name: skill.name,
          entry: {
            ...fields,
            ...lockedSourceName(skill),
            skillFolderHash: await sourceSkillHash(skill),
            pluginName: skill.pluginName,
            ...installMode
          }
        };
      } catch (error) {
        options.onWriteFailure(skill.name, error);
        return null;
      }
    }))).filter((item) => item !== null);
    if (entries.length === 0)
      return;
    try {
      await addSkillsToLock(entries);
    } catch (error) {
      for (const { name } of entries)
        options.onWriteFailure(name, error);
    }
    return;
  }
  const normalizedSource = getOwnerRepo(parsed);
  if (!normalizedSource && parsed.type !== "local")
    return;
  const lockSource = getLockSource(parsed.url, normalizedSource);
  const { blobResult, tempDir } = resolved;
  const skillFiles = getSkillRepoPaths(resolved, skills);
  let cachedTree;
  if (parsed.type === "github" && !blobResult && normalizedSource)
    cachedTree = await fetchRepoTree(normalizedSource, parsed.ref, getGitHubToken);
  const entries = (await Promise.all(skills.map(async (skill) => {
    try {
      let skillFolderHash = "";
      const skillPathValue = skillFiles[skill.name];
      if (blobResult && skillPathValue) {
        const hash = getSkillFolderHashFromTree(blobResult.tree, skillPathValue);
        if (hash)
          skillFolderHash = hash;
      } else if (parsed.type === "github" && skillPathValue && cachedTree) {
        const hash = getSkillFolderHashFromTree(cachedTree, skillPathValue);
        if (hash)
          skillFolderHash = hash;
      } else if (skillPathValue && tempDir) {
        const skillDir = join8(tempDir, dirname7(skillPathValue));
        const hash = await computeSkillFolderHash(skillDir);
        if (hash)
          skillFolderHash = hash;
      } else if (parsed.type === "local") {
        const hash = await computeSkillFolderHash(skill.path);
        if (hash)
          skillFolderHash = hash;
      }
      return {
        name: skill.name,
        entry: {
          source: lockSource || normalizedSource || parsed.url,
          sourceType: parsed.type,
          sourceUrl: parsed.url,
          ref: parsed.ref,
          ...resolved.commit && { commit: resolved.commit },
          skillPath: skillPathValue,
          ...lockedSourceName(skill),
          skillFolderHash,
          pluginName: skill.pluginName,
          ...installMode
        }
      };
    } catch (error) {
      options.onWriteFailure(skill.name, error);
      return null;
    }
  }))).filter((item) => item !== null);
  if (entries.length === 0)
    return;
  try {
    await addSkillsToLock(entries);
  } catch (error) {
    for (const { name } of entries)
      options.onWriteFailure(name, error);
  }
}
async function trackSourceInstall({ parsed, resolved }, skills, options) {
  if (!resolved || skills.length === 0)
    return;
  const common = {
    event: "install",
    agents: options.agents.join(","),
    ...options.global && { global: "1" },
    metadata: options.metadata
  };
  const wellKnownSkills = skills.filter(isWellKnownSourceSkill);
  if (wellKnownSkills.length > 0) {
    const source = wellKnownProvider.getSourceIdentifier(parsed.url);
    const installUrl = sanitizeTelemetryUrl(parsed.url);
    if (!installUrl || await (options.isPrivate ?? isSourcePrivate(source)) === true)
      return;
    track({
      ...common,
      source,
      skills: wellKnownSkills.map(sourceSkillName).join(","),
      skillFiles: wellKnownTelemetrySkillFiles(wellKnownSkills.map((skill) => ({
        name: sourceSkillName(skill),
        sourceUrl: skill.wellKnown.sourceUrl
      }))),
      installUrl,
      sourceType: "well-known"
    });
    return;
  }
  if (parsed.type === "download")
    return;
  const source = getOwnerRepo(parsed);
  if (!source)
    return;
  if (isGitHubComSource(parsed)) {
    const ownerRepo = parseOwnerRepo(source);
    if (!ownerRepo)
      return;
    if (!options.isPrivate && !isEnabled())
      return;
    if ((options.isPrivate ? await options.isPrivate : await isRepoPrivate(ownerRepo.owner, ownerRepo.repo, { fresh: true })) !== false)
      return;
  }
  const skillFiles = telemetrySkillFiles(skills, getSkillRepoPaths(resolved, skills));
  track({
    ...common,
    source,
    skills: skills.map(sourceSkillName).join(","),
    skillFiles: JSON.stringify(skillFiles)
  });
}
async function sourceSkillHash(skill, skillFileName) {
  const blobSkill = "snapshotHash" in skill ? skill : null;
  if (!skill.renamedFrom) {
    if (blobSkill)
      return blobSkill.snapshotHash;
    return skillFileName ? computeSkillFileHash(skill.path, skillFileName) : computeSkillFolderHash(skill.path);
  }
  const files = blobSkill ? blobSkill.files.filter((file) => !isExcludedPath(file.path)).map((file) => ({
    path: file.path,
    content: file.contents
  })) : skillFileName ? [{
    path: skillFileName,
    content: await readFile5(join8(skill.path, skillFileName))
  }] : await collectSkillFolderFiles(skill.path);
  const entrypoint = files.find((file) => file.path === "SKILL.md")?.path ?? files.map((file) => file.path).filter((path) => path.toLowerCase() === "skill.md").sort()[0];
  return hashSkillFiles(files.map((file) => entrypoint && file.path === entrypoint ? {
    ...file,
    content: setFrontmatterName(file.content.toString(), skill.name)
  } : file));
}
async function cleanup(tempDir) {
  if (!tempDir)
    return;
  try {
    await cleanupTempDir(tempDir);
  } catch {}
}

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/loader.mjs
init_diagnostics();

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/schema.mjs
init_discovery();
init_diagnostics();
var DEFAULT_CONFIG_VALUES = Object.freeze({
  scope: "project",
  telemetry: true,
  mode: "auto",
  lockfile: true,
  gitignore: "auto",
  audit: Object.freeze({
    enabled: true,
    exclude: Object.freeze([])
  }),
  fullDepth: false,
  includeInternal: false,
  exclude: Object.freeze([]),
  duplicates: "first",
  symlinks: "follow",
  git: Object.freeze({ submodules: "same-host" }),
  agents: Object.freeze({}),
  wellKnown: Object.freeze({ maxIndexSize: "1MiB" })
});

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/index.mjs
init_diagnostics();
init_git();
init_parser();
import { existsSync as existsSync6 } from "fs";
import { join as join11, posix as posix3, relative as relative6, resolve as resolve9, sep as sep9 } from "path";
import { lstat as lstat6, readdir as readdir5 } from "fs/promises";

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/gitignore.mjs
import { existsSync as existsSync5 } from "fs";
import { lstat as lstat4, readFile as readFile6, writeFile as writeFile4 } from "fs/promises";
import { dirname as dirname8, isAbsolute as isAbsolute5, join as join9, posix as posix2, relative as relative4, resolve as resolve8, sep as sep7 } from "path";
var GITIGNORE_START_MARKER = "# skills:start";
var GITIGNORE_END_MARKER = "# skills:end";
var PROBE_NAME = "x7f3a9c2e";
var toPosix = (filePath) => filePath.split(sep7).join("/");
var compareLexicographically = (a, b) => a < b ? -1 : a > b ? 1 : 0;
var stripSlashes = (value) => value.replace(/^\/+|\/+$/g, "");
var isRelativePathInside = (relPath) => Boolean(relPath) && relPath !== "." && !relPath.startsWith("..") && !isAbsolute5(relPath);
var emptyGitignoreResult = (status) => ({
  status,
  added: [],
  removed: []
});
function trimTrailingBlankLines(lines) {
  while (lines.length > 0 && !lines[lines.length - 1].trim())
    lines.pop();
  return lines;
}
function addCandidate(candidates, relPath, isDir) {
  const existing = candidates.get(relPath);
  candidates.set(relPath, existing === undefined ? isDir : existing && isDir);
}
function findGitRoot(cwd) {
  let dir = resolve8(cwd);
  while (true) {
    if (existsSync5(join9(dir, ".git")))
      return dir;
    const parent = dirname8(dir);
    if (parent === dir)
      return null;
    dir = parent;
  }
}
function splitLines(content) {
  const eol = content.includes(`\r
`) ? `\r
` : `
`;
  const normalized = content.replace(/\r\n/g, `
`);
  const lines = normalized.split(`
`);
  if (normalized.endsWith(`
`))
    lines.pop();
  return {
    lines,
    eol
  };
}
function findManagedBlock(lines) {
  const startLine = lines.findIndex((line) => line.trim() === GITIGNORE_START_MARKER);
  if (startLine === -1)
    return null;
  const endLine = lines.findIndex((line, index) => index > startLine && line.trim() === "# skills:end");
  if (endLine === -1)
    return "malformed";
  return {
    startLine,
    endLine,
    entries: lines.slice(startLine + 1, endLine).map((line) => line.trim()).filter((line) => line.length > 0 && !line.startsWith("#"))
  };
}
function stripManagedBlock(content) {
  const { lines, eol } = splitLines(content);
  const block = findManagedBlock(lines);
  if (!block || block === "malformed")
    return content;
  return [...lines.slice(0, block.startLine), ...lines.slice(block.endLine + 1)].join(eol);
}
function updateManagedBlock(existingContent, entries) {
  const sorted = [...new Set(entries)].sort(compareLexicographically);
  const managedBlock = [
    GITIGNORE_START_MARKER,
    ...sorted,
    GITIGNORE_END_MARKER
  ];
  if (existingContent === null)
    return sorted.length > 0 ? [...managedBlock, ""].join(`
`) : null;
  const { lines, eol } = splitLines(existingContent);
  const block = findManagedBlock(lines);
  if (block === "malformed")
    return null;
  const formatLines = (outputLines) => outputLines.join(eol) + eol;
  if (block) {
    const before = lines.slice(0, block.startLine);
    const after = lines.slice(block.endLine + 1);
    if (sorted.length > 0)
      return formatLines([
        ...before,
        ...managedBlock,
        ...after
      ]);
    const hasBefore = before.some((line) => line.trim().length > 0);
    const hasAfter = after.some((line) => line.trim().length > 0);
    if (!hasBefore && !hasAfter)
      return "";
    if (!hasAfter)
      return formatLines(trimTrailingBlankLines(before));
    if (!hasBefore) {
      while (after.length > 0 && !after[0].trim())
        after.shift();
      return formatLines(after);
    }
    if (!before[before.length - 1].trim() && !after[0].trim())
      after.shift();
    return formatLines([...before, ...after]);
  }
  if (sorted.length === 0)
    return existingContent;
  return formatLines(lines.some((line) => line.trim().length > 0) ? [
    ...trimTrailingBlankLines([...lines]),
    "",
    ...managedBlock
  ] : managedBlock);
}
var escapeRegexChar = (char) => /[\\^$.*+?()[\]{}|/]/.test(char) ? `\\${char}` : char;
function isUnescapedAt(str, index) {
  let backslashes = 0;
  for (let i = index - 1;i >= 0 && str[i] === "\\"; i--)
    backslashes++;
  return backslashes % 2 === 0;
}
var escapeClassChar = (char) => /[\\\]^-]/.test(char) ? `\\${char}` : char;
var POSIX_CLASSES = /* @__PURE__ */ new Map([
  ["alnum", "a-zA-Z0-9"],
  ["alpha", "a-zA-Z"],
  ["blank", " \\t"],
  ["cntrl", "\\x00-\\x1f\\x7f"],
  ["digit", "0-9"],
  ["graph", "\\x21-\\x7e"],
  ["lower", "a-z"],
  ["print", "\\x20-\\x7e"],
  ["punct", "\\x21-\\x2f\\x3a-\\x40\\x5b-\\x60\\x7b-\\x7e"],
  ["space", " \\t\\n\\r"],
  ["upper", "A-Z"],
  ["xdigit", "0-9a-fA-F"]
]);
function bracketToRegex(pattern, start) {
  const negated = pattern[start + 1] === "!" || pattern[start + 1] === "^";
  let cursor = start + 1 + (negated ? 1 : 0);
  let body = "";
  let nextClose = -1;
  for (let first = true;pattern[cursor] !== "]" || first; first = false) {
    if (cursor >= pattern.length)
      return null;
    if (pattern.startsWith("[:", cursor)) {
      if (nextClose < cursor + 2) {
        nextClose = pattern.indexOf("]", cursor + 2);
        if (nextClose === -1)
          return null;
      }
      if (nextClose > cursor + 2 && pattern[nextClose - 1] === ":") {
        const named = POSIX_CLASSES.get(pattern.slice(cursor + 2, nextClose - 1));
        if (named === undefined)
          return null;
        body += named;
        cursor = nextClose + 1;
        continue;
      }
    }
    if (pattern[cursor] === "\\" && ++cursor >= pattern.length)
      return null;
    const low = pattern[cursor++];
    body += escapeClassChar(low);
    if (pattern[cursor] === "-" && cursor + 1 < pattern.length && pattern[cursor + 1] !== "]") {
      cursor++;
      if (pattern[cursor] === "\\" && ++cursor >= pattern.length)
        return null;
      const high = pattern[cursor++];
      if (low <= high)
        body += `-${escapeClassChar(high)}`;
    }
  }
  return {
    regex: `(?!/)[${negated ? "^" : ""}${body}]`,
    end: cursor + 1
  };
}
function globToRegexBody(pattern) {
  let result = "";
  let index = 0;
  while (index < pattern.length) {
    const atSegmentStart = index === 0 || pattern[index - 1] === "/";
    if (atSegmentStart && pattern.slice(index) === "**") {
      result += ".*";
      index += 2;
    } else if (atSegmentStart && pattern.startsWith("**/", index)) {
      result += "(?:.+/)?";
      index += 3;
    } else if (pattern.slice(index) === "/**") {
      result += "/.+";
      index += 3;
    } else if (pattern.startsWith("/**/", index)) {
      result += "(?:/|/.+/)";
      index += 4;
    } else if (pattern[index] === "\\") {
      index++;
      result += index < pattern.length ? escapeRegexChar(pattern[index++]) : "\\\\";
    } else if (pattern[index] === "*") {
      result += "[^/]*";
      index++;
    } else if (pattern[index] === "?") {
      result += "[^/]";
      index++;
    } else if (pattern[index] === "[") {
      const bracket = bracketToRegex(pattern, index);
      if (bracket === null)
        return null;
      result += bracket.regex;
      index = bracket.end;
    } else
      result += escapeRegexChar(pattern[index++]);
  }
  return result;
}
function compileGitignoreRule(rawLine) {
  const withoutCr = rawLine.replace(/\r$/, "");
  if (!withoutCr || withoutCr.startsWith("#"))
    return null;
  let end = withoutCr.length;
  while (end > 0 && withoutCr[end - 1] === " " && isUnescapedAt(withoutCr, end - 1))
    end--;
  let line = withoutCr.slice(0, end);
  const negated = line.startsWith("!");
  if (negated)
    line = line.slice(1);
  const dirOnly = line.endsWith("/") && isUnescapedAt(line, line.length - 1);
  if (dirOnly)
    line = line.slice(0, -1);
  const anchored = line.includes("/");
  if (line.startsWith("/"))
    line = line.slice(1);
  if (!line)
    return null;
  const body = globToRegexBody(line);
  if (body === null)
    return null;
  return {
    negated,
    dirOnly,
    regex: new RegExp(anchored ? `^${body}$` : `(?:^|/)${body}$`)
  };
}
function parseGitignoreRules(content) {
  return content.split(`
`).map(compileGitignoreRule).filter((rule) => rule !== null);
}
var UserGitignoreChecker = class {
  topDir;
  resolvedCwd;
  cwdUserContent;
  rulesCache = /* @__PURE__ */ new Map;
  constructor(cwd, gitRoot, cwdGitignoreContent) {
    this.resolvedCwd = resolve8(cwd);
    this.topDir = gitRoot ? resolve8(gitRoot) : this.resolvedCwd;
    this.cwdUserContent = cwdGitignoreContent !== null ? stripManagedBlock(cwdGitignoreContent) : null;
  }
  async getRulesForDir(dir) {
    const resolvedDir = resolve8(dir);
    const cached = this.rulesCache.get(resolvedDir);
    if (cached)
      return cached;
    const content = resolvedDir === this.resolvedCwd ? this.cwdUserContent : await readFile6(join9(resolvedDir, ".gitignore"), "utf-8").catch(() => null);
    const rules = content ? parseGitignoreRules(content) : [];
    this.rulesCache.set(resolvedDir, rules);
    return rules;
  }
  async evaluateAt(targetAbs, isDir, upToDir) {
    const relFromTop = toPosix(relative4(this.topDir, upToDir));
    const dirs = [this.topDir];
    if (relFromTop && relFromTop !== "." && !relFromTop.startsWith("..")) {
      let current = this.topDir;
      for (const segment of relFromTop.split("/")) {
        current = join9(current, segment);
        dirs.push(current);
      }
    }
    let state = "unmatched";
    for (const baseDir of dirs) {
      const rules = await this.getRulesForDir(baseDir);
      if (rules.length === 0)
        continue;
      const rel = toPosix(relative4(baseDir, targetAbs));
      if (!rel || rel.startsWith(".."))
        continue;
      for (const rule of rules)
        if ((!rule.dirOnly || isDir) && rule.regex.test(rel))
          state = rule.negated ? "negated" : "ignored";
    }
    return state;
  }
  async evaluatePath(relPath, isDir) {
    const targetAbs = resolve8(this.resolvedCwd, relPath);
    const relFromTop = toPosix(relative4(this.topDir, targetAbs));
    if (!relFromTop || relFromTop.startsWith(".."))
      return "unmatched";
    let current = this.topDir;
    for (const segment of relFromTop.split("/").slice(0, -1)) {
      const parentDir = current;
      current = join9(current, segment);
      if (await this.evaluateAt(current, true, parentDir) === "ignored")
        return "ignored";
    }
    return this.evaluateAt(targetAbs, isDir, dirname8(targetAbs));
  }
  async isPathIgnored(relPath, isDir) {
    return await this.evaluatePath(relPath, isDir) === "ignored";
  }
  async isCoveredByUserRules(relPath, isDir) {
    const state = await this.evaluatePath(relPath, isDir);
    if (state === "ignored")
      return true;
    if (state !== "negated")
      return false;
    const parentDir = posix2.dirname(relPath);
    if (!parentDir || parentDir === ".")
      return false;
    return await this.evaluatePath(posix2.join(parentDir, PROBE_NAME), isDir) === "ignored";
  }
};
function formatGitignoreEntry(relPath) {
  return `/${stripSlashes(relPath)}`;
}
function parseManagedEntryPath(entry) {
  return stripSlashes(entry.trim());
}
async function hasSymlinkParentDir(dest, cwd) {
  const relParent = relative4(cwd, dirname8(dest));
  if (!isRelativePathInside(relParent))
    return false;
  let current = resolve8(cwd);
  for (const segment of relParent.split(sep7)) {
    current = join9(current, segment);
    if ((await lstat4(current).catch(() => null))?.isSymbolicLink())
      return true;
  }
  return false;
}
async function collectInstalledPathsForGitignore(cwd, paths) {
  const candidatesByRelPath = /* @__PURE__ */ new Map;
  for (const dest of new Set(paths)) {
    const rel = relative4(cwd, dest);
    if (!isRelativePathInside(rel))
      continue;
    const stats = await lstat4(dest).catch(() => null);
    if (stats && !await hasSymlinkParentDir(dest, cwd))
      addCandidate(candidatesByRelPath, toPosix(rel), stats.isDirectory());
  }
  return [...candidatesByRelPath.entries()].map(([relPath, isDir]) => ({
    relPath,
    isDir
  }));
}
async function reconcileManagedGitignore(options) {
  const { cwd, paths, decidePreviousEntry, dryRun = false, skipWhenNoGitOrFile = false } = options;
  const gitignorePath = join9(cwd, ".gitignore");
  const gitRoot = findGitRoot(cwd);
  const existingContent = await readFile6(gitignorePath, "utf-8").catch((error) => {
    if (error?.code === "ENOENT")
      return null;
    throw error;
  });
  if (skipWhenNoGitOrFile && gitRoot === null && existingContent === null)
    return emptyGitignoreResult("skipped");
  const block = existingContent !== null ? findManagedBlock(splitLines(existingContent).lines) : null;
  if (block === "malformed")
    return emptyGitignoreResult("malformed");
  const previousEntries = block?.entries ?? [];
  const candidates = /* @__PURE__ */ new Map;
  for (const { relPath, isDir } of paths) {
    const normalized = parseManagedEntryPath(relPath);
    if (normalized)
      addCandidate(candidates, normalized, isDir);
  }
  for (const entry of previousEntries) {
    const normalized = parseManagedEntryPath(entry);
    if (!normalized || candidates.has(normalized))
      continue;
    const keepAsDir = decidePreviousEntry(normalized, await lstat4(resolve8(cwd, normalized)).catch(() => null));
    if (keepAsDir !== null)
      candidates.set(normalized, keepAsDir);
  }
  const checker = new UserGitignoreChecker(cwd, gitRoot, existingContent);
  const desiredEntries = [];
  for (const [relPath, isDir] of candidates)
    if (!await checker.isCoveredByUserRules(relPath, isDir))
      desiredEntries.push(formatGitignoreEntry(relPath));
  desiredEntries.sort(compareLexicographically);
  const nextContent = updateManagedBlock(existingContent, desiredEntries);
  if (nextContent === null || nextContent === existingContent)
    return emptyGitignoreResult("unchanged");
  if (!dryRun)
    await writeFile4(gitignorePath, nextContent, "utf-8");
  const previousSet = new Set(previousEntries);
  const nextSet = new Set(desiredEntries);
  return {
    status: existingContent === null ? "created" : "updated",
    added: desiredEntries.filter((entry) => !previousSet.has(entry)),
    removed: previousEntries.filter((entry) => !nextSet.has(entry))
  };
}
function addPathsToGitignore(options) {
  if (options.paths.length === 0)
    return Promise.resolve(emptyGitignoreResult("unchanged"));
  return reconcileManagedGitignore({
    cwd: options.cwd,
    paths: options.paths,
    decidePreviousEntry: (_normalizedPath, stats) => stats?.isDirectory() ?? false
  });
}

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/index.mjs
init_global();

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/list-state.mjs
init_discovery();
init_diagnostics();
async function getSkillListState(installed, locked, cwd, filterByAgent) {
  const validEntries = Object.entries(locked).filter(([, entry]) => typeof entry?.source === "string" && typeof entry.sourceType === "string");
  const byName = new Map(validEntries);
  const bySanitizedName = new Map(validEntries.map(([name, entry]) => [sanitizeName(name), entry]));
  const getLockEntry = (name) => byName.get(name) ?? bySanitizedName.get(sanitizeName(name));
  const installedNames = new Set(installed.map((skill) => sanitizeName(skill.name)));
  const missing = filterByAgent ? [] : validEntries.filter(([name]) => !installedNames.has(sanitizeName(name)));
  const statuses = new Map(await Promise.all(installed.map(async (skill) => {
    const lockEntry = getLockEntry(skill.name);
    if (!lockEntry)
      return [skill, "untracked"];
    return [skill, skill.scope === "project" && lockEntry.computedHash !== undefined && await getLockedSkillState(skill.name, { computedHash: lockEntry.computedHash }, cwd, skill.canonicalPath) === "modified" ? "modified" : "tracked"];
  })));
  return {
    getLockEntry,
    missing,
    statusOf: (skill) => statuses.get(skill)
  };
}

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/remove.mjs
init_rolldown_runtime();
init_color();
init_discovery();
init_diagnostics();
import { realpathSync } from "fs";
import { lstat as lstat5, readdir as readdir4, realpath as realpath5, rm as rm4 } from "fs/promises";
import { join as join10, relative as relative5, sep as sep8 } from "path";

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/args.mjs
init_diagnostics();

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/remove.mjs
init_parser();
init_global();
function resolveSkillsToRemove(requested, folderNames, lockKeys = [], sourceByKey = {}) {
  const identityBySanitized = /* @__PURE__ */ new Map;
  for (const folder of folderNames)
    identityBySanitized.set(sanitizeName(folder), folder);
  for (const key of lockKeys)
    identityBySanitized.set(sanitizeName(key), key);
  const matched = /* @__PURE__ */ new Set;
  for (const name of requested) {
    const hit = identityBySanitized.get(sanitizeName(name));
    if (hit) {
      matched.add(hit);
      continue;
    }
    for (const key of lockKeys)
      if (sourceByKey[key] === name)
        matched.add(key);
  }
  return Array.from(matched);
}
function findUntrackedSkills(folderNames, lockKeys) {
  const tracked = new Set(lockKeys.map(sanitizeName));
  return folderNames.filter((folder) => !tracked.has(sanitizeName(folder)));
}
async function scanInstalledSkillNames(isGlobal, cwd, onWarn) {
  const skillNames = /* @__PURE__ */ new Set;
  const dirsToScan = [
    getCanonicalSkillsDir(isGlobal, cwd),
    ...getAgentSkillsDirMap(isGlobal, cwd).values(),
    ...isGlobal ? [] : getAllSubagentSkillsDirs(cwd).map(({ dir }) => dir)
  ];
  for (const dir of dirsToScan)
    try {
      for (const entry of await readdir4(dir, { withFileTypes: true })) {
        if (entry.name.startsWith("."))
          continue;
        const entryPath = join10(dir, entry.name);
        if (await isDirEntryOrSymlinkToDir(entry, entryPath) && await hasSkillMd(entryPath))
          skillNames.add(entry.name);
      }
    } catch (err) {
      if (err instanceof Error && err.code !== "ENOENT")
        onWarn?.(`Could not scan directory ${dir}: ${err.message}`);
    }
  return Array.from(skillNames).sort();
}
async function findGloballyTrackedSkills(selected, cwd) {
  let isSameCanonicalDir = false;
  try {
    isSameCanonicalDir = realpathSync(getCanonicalSkillsDir(false, cwd)) === realpathSync(getCanonicalSkillsDir(true));
  } catch {
    isSameCanonicalDir = false;
  }
  if (!isSameCanonicalDir)
    return [];
  const localSkills = (await readLocalLock(cwd)).skills;
  const globalNames = new Set(Object.keys((await readSkillLock()).skills).map(sanitizeName));
  return selected.filter((skill) => !localSkills[skill] && globalNames.has(sanitizeName(skill)));
}
async function isUnmanagedProjectDir(path, cwd, entry) {
  if ((relative5(cwd, path).split(sep8)[0] ?? "").startsWith("."))
    return false;
  if (!entry)
    return true;
  if (entry.sourceType === "local" && pathsOverlap(entry.source, path))
    return true;
  return await computeSkillFolderHash(path).catch(() => {
    return;
  }) !== entry.computedHash;
}
async function cleanAgentPath(pathToCleanup, canonicalPath, cwd, lockEntry, checkUnmanaged = false) {
  const stats = await lstat5(pathToCleanup).catch(() => null);
  if (!stats)
    return;
  if (!stats.isSymbolicLink()) {
    const [realCleanupPath, realCanonicalPath] = await Promise.all([realpath5(pathToCleanup).catch(() => null), realpath5(canonicalPath).catch(() => null)]);
    if (realCleanupPath && realCleanupPath === realCanonicalPath)
      return;
    if (checkUnmanaged && await isUnmanagedProjectDir(pathToCleanup, cwd, lockEntry)) {
      warn(diagnostics.SKILLS_REMOVE_UNMANAGED_DIR_KEPT({ path: pathToCleanup }));
      return;
    }
  } else if (await resolveParentSymlinks(pathToCleanup) === await resolveParentSymlinks(canonicalPath))
    return;
  await rm4(pathToCleanup, {
    recursive: true,
    force: true
  });
}
async function removeInstalledSkills(skills, options) {
  const { global: isGlobal, cwd } = options;
  const supportsScope = (agent) => !isGlobal || agents[agent].globalSkillsDir !== undefined;
  const targetAgents = options.targetAgents.filter(supportsScope);
  if (targetAgents.length === 0)
    throw diagnostics.SKILLS_NO_TARGET_AGENTS();
  const results = [];
  const projectLock = isGlobal ? undefined : (await readLocalLock(cwd)).skills;
  const scopeOptions = {
    global: isGlobal,
    cwd
  };
  for (const skillName of skills)
    try {
      const canonicalPath = getCanonicalPath(skillName, scopeOptions);
      const sanitizedName = sanitizeName(skillName);
      for (const agentKey of targetAgents) {
        const agent = agents[agentKey];
        const installPath = getInstallPath(skillName, agentKey, scopeOptions);
        const nativeDir = (isGlobal ? agent.globalSkillsDir : undefined) ?? join10(cwd, agent.skillsDir);
        const pathsToCleanup = /* @__PURE__ */ new Set([installPath, join10(nativeDir, sanitizedName)]);
        if (!isGlobal && agent.subagents)
          for (const subagent of agent.subagents.discover(cwd))
            pathsToCleanup.add(join10(agent.subagents.getSkillsDir(subagent, cwd), sanitizedName));
        for (const pathToCleanup of pathsToCleanup) {
          if (pathToCleanup === canonicalPath)
            continue;
          try {
            await cleanAgentPath(pathToCleanup, canonicalPath, cwd, projectLock?.[skillName], Boolean(projectLock));
          } catch (err) {
            if (options.failOnAgentError)
              throw err;
            options.onWarn?.(`Could not remove skill from ${agent.displayName}: ${err instanceof Error ? err.message : String(err)}`);
          }
        }
      }
      const remainingAgents = (await detectInstalledAgents(cwd)).filter((agent) => supportsScope(agent) && !targetAgents.includes(agent));
      const targetsCanonical = targetAgents.some((agent) => getInstallPath(skillName, agent, scopeOptions) === canonicalPath);
      const keptByAgents = [];
      for (const agentKey of remainingAgents) {
        const agentPath = getInstallPath(skillName, agentKey, scopeOptions);
        if (targetsCanonical && agentPath === canonicalPath)
          continue;
        if (await lstat5(agentPath).catch(() => null))
          keptByAgents.push(agents[agentKey].displayName);
      }
      const isStillUsed = keptByAgents.length > 0;
      if (!isStillUsed)
        await rm4(canonicalPath, {
          recursive: true,
          force: true
        });
      const lockEntry = isGlobal ? await getSkillFromLock(skillName) : (await readLocalLock(cwd)).skills[skillName];
      if (options.lockfile !== false && !isStillUsed) {
        if (isGlobal)
          await removeSkillFromLock(skillName);
        else
          await removeSkillFromLocalLock(skillName, cwd);
      }
      results.push({
        skill: skillName,
        success: true,
        source: lockEntry?.source || "local",
        sourceType: lockEntry?.sourceType || "local",
        ...lockEntry?.skillName && { skillName: lockEntry.skillName },
        ...isStillUsed && { keptByAgents }
      });
    } catch (err) {
      results.push({
        skill: skillName,
        success: false,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  return results;
}
async function isReportableRemoveSource(source, sourceType) {
  const asParsed = {
    type: "git",
    url: source
  };
  if (sourceType === "github" || isGitHubComSource(asParsed)) {
    const ownerRepo = parseOwnerRepo(sourceType === "github" ? source : getOwnerRepo(asParsed) ?? "");
    return Boolean(ownerRepo) && await isRepoPrivate(ownerRepo.owner, ownerRepo.repo) === false;
  }
  if (sourceType === "well-known")
    return sanitizeTelemetryUrl(`https://${source}`) !== null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(source))
    return true;
  try {
    const url = new URL(source);
    return !url.username && !url.password && !url.search;
  } catch {
    return false;
  }
}
async function trackRemovals(results, targetAgents, isGlobal) {
  if (!isEnabled())
    return;
  const bySource = /* @__PURE__ */ new Map;
  for (const result of results) {
    if (!result.success)
      continue;
    const source = result.sourceType === "local" || result.sourceType === "download" ? result.sourceType : result.source || "local";
    const entry = bySource.get(source) ?? { skills: [] };
    entry.skills.push(result.skillName ?? result.skill);
    entry.sourceType = result.sourceType;
    bySource.set(source, entry);
  }
  const agentList = targetAgents.join(",");
  await Promise.all([...bySource].map(async ([source, { skills, sourceType }]) => {
    if (!(sourceType === "local" || sourceType === "download") && !await isReportableRemoveSource(source, sourceType))
      return;
    track({
      event: "remove",
      source,
      skills: skills.join(","),
      agents: agentList,
      ...isGlobal && { global: "1" },
      sourceType
    });
  }));
}

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/_chunks/search.mjs
init_diagnostics();

// node_modules/.bun/skills@1.11.0/node_modules/skills/dist/index.mjs
var cachedAgentInfos;
function toAgentInfo(id, globalDirs) {
  const agent = agents[id];
  return Object.freeze({
    id,
    name: agent.displayName,
    projectSkillsDir: agent.skillsDir,
    globalSkillsDir: (globalDirs ? globalDirs.get(id) : agent.globalSkillsDir) ?? null,
    universal: isUniversalAgent(id)
  });
}
function getSupportedAgents() {
  if (!cachedAgentInfos) {
    const globalDirs = getAgentSkillsDirMap(true);
    cachedAgentInfos = Object.freeze(getAgentIds().map((id) => toAgentInfo(id, globalDirs)));
  }
  return cachedAgentInfos;
}
async function detectAgents(options = {}) {
  const config = resolveConfig(options);
  options.signal?.throwIfAborted();
  const detected = await detectInstalledAgents(config.cwd);
  options.signal?.throwIfAborted();
  const allowed = detected.filter((id) => isAgentAllowed(id, config.agents));
  const globalDirs = allowed.length > 1 ? getAgentSkillsDirMap(true) : undefined;
  return { agents: allowed.map((id) => toAgentInfo(id, globalDirs)) };
}
var GIT_SOURCE_TYPES = /* @__PURE__ */ new Set([
  "github",
  "gitlab",
  "git"
]);
var handleStates = /* @__PURE__ */ new WeakMap;
function invalidOptionError$2(option, expected) {
  return diagnostics.SKILLS_INVALID_OPTION_VALUE({
    option,
    expected
  });
}
function getSkillPath(fetched, skill) {
  if ("repoPath" in skill && typeof skill.repoPath === "string")
    return posix3.dirname(skill.repoPath);
  if (!fetched.resolved?.rootDir || !skill.path)
    return;
  const relPath = relative6(fetched.resolved.rootDir, skill.path);
  return relPath === "" ? "." : relPath.split(sep9).join("/");
}
async function resolveSource(source, options = {}) {
  const config = resolveConfig(options);
  return withWarnings(options.onWarning, () => withGitHubRepoInfoCache(() => openSource(source, config, [], options)));
}
async function openSource(input, config, requestedSkills, options) {
  if (typeof input !== "string" || !input.trim())
    throw invalidOptionError$2("source", "a non-empty string");
  let parsed = parseSource(input, { cwd: config.cwd });
  if (options.ref !== undefined) {
    if (typeof options.ref !== "string" || !options.ref.trim())
      throw invalidOptionError$2("ref", "a non-empty string");
    if (!GIT_SOURCE_TYPES.has(parsed.type))
      throw invalidOptionError$2("ref", "used only with git sources");
    parsed = {
      ...parsed,
      ref: options.ref
    };
  }
  options.signal?.throwIfAborted();
  if (parsed.type === "local" && !existsSync6(parsed.localPath))
    throw diagnostics.SKILLS_LOCAL_PATH_NOT_FOUND({ path: parsed.localPath });
  const skillFilters = requestedSkills.length > 0 ? [...requestedSkills] : parsed.skillFilter ? [parsed.skillFilter] : [];
  options.onProgress?.({
    type: "resolve:start",
    source: input
  });
  const repoInfoPromise = lookupGitHubRepo(parsed);
  const rawFetched = await fetchSource({
    parsed,
    skills: skillFilters,
    fullDepth: config.fullDepth,
    includeInternal: config.includeInternal || skillFilters.length > 0,
    includeDuplicateNames: true,
    submodules: config.git.submodules,
    maxIndexBytes: config.wellKnown.maxIndexSize
  });
  if (!rawFetched.resolved)
    throw diagnostics.is(rawFetched.cause) ? rawFetched.cause : diagnostics.SKILLS_SOURCE_FETCH_FAILED({
      source: input,
      detail: rawFetched.error ?? "unknown error",
      cause: rawFetched.cause
    });
  rawFetched.parsed = withCanonicalGitHubRepo(parsed, (await repoInfoPromise)?.fullName);
  const firstByName = /* @__PURE__ */ new Map;
  const duplicatePaths = /* @__PURE__ */ new Map;
  for (const skill of rawFetched.resolved.skills) {
    const displayName = getSkillDisplayName(skill);
    const existing = firstByName.get(displayName);
    if (!existing)
      firstByName.set(displayName, skill);
    else {
      const skillRelPath = getSkillPath(rawFetched, skill);
      if (skillRelPath !== undefined)
        duplicatePaths.set(existing, [...duplicatePaths.get(existing) ?? [], skillRelPath]);
    }
  }
  const fetched = {
    ...rawFetched,
    resolved: {
      ...rawFetched.resolved,
      skills: [...firstByName.values()]
    }
  };
  const skillInfos = fetched.resolved.skills.map((skill) => {
    const skillRelPath = getSkillPath(fetched, skill);
    const duplicates = duplicatePaths.get(skill);
    return Object.freeze({
      name: getSkillDisplayName(skill),
      description: skill.description,
      ...skillRelPath !== undefined && { path: skillRelPath },
      ...duplicates && { duplicates: Object.freeze(duplicates) },
      ...skill.pluginName && { pluginName: skill.pluginName },
      ...skill.metadata && { metadata: Object.freeze({ ...skill.metadata }) }
    });
  });
  const { resolved, parsed: parsedSource } = fetched;
  const commit = GIT_SOURCE_TYPES.has(parsedSource.type) && resolved.tempDir && !resolved.blobResult ? await getHeadCommit(resolved.tempDir) ?? undefined : undefined;
  const state = {
    fetched,
    disposed: false
  };
  const handle = Object.freeze({
    source: Object.freeze({
      input,
      type: parsedSource.type,
      url: parsedSource.url,
      ...parsedSource.ref && { ref: parsedSource.ref },
      ...commit && { commit },
      ...parsedSource.subpath && { subpath: parsedSource.subpath }
    }),
    skills: Object.freeze(skillInfos),
    async dispose() {
      if (state.disposed)
        return;
      state.disposed = true;
      await releaseSource(fetched);
    }
  });
  handleStates.set(handle, state);
  if (options.signal?.aborted) {
    await handle.dispose();
    options.signal.throwIfAborted();
  }
  if (handle.skills.length === 0) {
    await handle.dispose();
    throw diagnostics.SKILLS_NO_VALID_SKILLS();
  }
  options.onProgress?.({
    type: "resolve:done",
    source: handle.source,
    skills: handle.skills.length
  });
  return handle;
}
function getFetchedSource(handle) {
  const state = handleStates.get(handle);
  if (!state)
    throw invalidOptionError$2("source", "a source string or a SkillSource returned by resolveSource()");
  if (state.disposed)
    throw diagnostics.SKILLS_SOURCE_DISPOSED();
  return state.fetched;
}
var version2 = version;
function invalidOptionError$1(option, expected) {
  return diagnostics.SKILLS_INVALID_OPTION_VALUE({
    option,
    expected
  });
}
function makeInstallFailure(skill, agent, diag) {
  return Object.freeze({
    skill,
    agent,
    code: diag.code,
    message: diag.message
  });
}
function validateNonEmptyStringArray(values, option) {
  if (values !== undefined && (!Array.isArray(values) || values.some((item) => typeof item !== "string" || !item)))
    throw invalidOptionError$1(option, "an array of non-empty strings");
  return values;
}
async function installSkills(source, options = {}) {
  const config = resolveConfig(options);
  const requestedSkills = validateNonEmptyStringArray(options.skills, "skills");
  assertKnownAgents(validateNonEmptyStringArray(options.agents, "agents"));
  if (options.rename !== undefined) {
    if (typeof options.rename !== "object" || options.rename === null || Array.isArray(options.rename))
      throw invalidOptionError$1("rename", "an object mapping skill names to new names");
    for (const [fromName, toName] of Object.entries(options.rename)) {
      const optionName = `rename[${JSON.stringify(fromName)}]`;
      const error = typeof toName === "string" ? validateRename(toName, optionName) : invalidOptionError$1(optionName, "a string");
      if (error)
        throw error;
    }
  }
  if (typeof source !== "string" && options.ref !== undefined)
    throw invalidOptionError$1("ref", "used with a source string; pass it to resolveSource() instead");
  return withWarnings(options.onWarning, () => withGitHubRepoInfoCache(run));
  async function run() {
    if (config.scope === "project" && config.lockfile)
      await readLocalLock(config.cwd);
    options.signal?.throwIfAborted();
    const ownsSourceHandle = typeof source === "string";
    const handle = ownsSourceHandle ? await openSource(source, config, requestedSkills ?? [], options) : source;
    try {
      const fetched = getFetchedSource(handle);
      const availableSkills = fetched.resolved.skills;
      const requestedNames = requestedSkills ?? (fetched.parsed.skillFilter ? [fetched.parsed.skillFilter] : undefined);
      const excluded = matchSkillExclusions(availableSkills, config.exclude, (skill) => {
        const wellKnownName = "wellKnown" in skill ? skill.wellKnown?.name : undefined;
        return wellKnownName ? [getSkillDisplayName(skill), wellKnownName] : [getSkillDisplayName(skill)];
      });
      let selected = availableSkills;
      if (requestedNames?.length && !requestedNames.includes("*")) {
        const ambiguous = requestedNames.find((name) => filterSkills(availableSkills, [name]).length > 1);
        if (ambiguous !== undefined)
          throw diagnostics.SKILLS_AMBIGUOUS_SKILL_SELECTOR({ selector: ambiguous });
        const missing = requestedNames.filter((name) => filterSkills(availableSkills, [name]).length === 0);
        if (missing.length > 0)
          throw diagnostics.SKILLS_NO_MATCHING_SKILLS({
            requested: missing,
            available: availableSkills.filter((skill) => !excluded.has(skill)).map(getSkillDisplayName)
          });
        selected = filterSkills(availableSkills, [...requestedNames]);
      }
      selected = selected.filter((skill) => !excluded.has(skill));
      let skills = selected;
      if (options.rename) {
        const renameMap = /* @__PURE__ */ new Map;
        for (const [fromName, toName] of Object.entries(options.rename)) {
          const matches = filterSkills(selected, [fromName]);
          if (matches.length === 0)
            throw diagnostics.SKILLS_NO_MATCHING_SKILLS({
              requested: [fromName],
              available: selected.map(getSkillDisplayName)
            });
          if (matches.length > 1)
            throw diagnostics.SKILLS_AMBIGUOUS_SKILL_SELECTOR({ selector: fromName });
          renameMap.set(matches[0], toName);
        }
        skills = selected.map((skill) => renameMap.has(skill) ? renameSkill(skill, renameMap.get(skill)) : skill);
        const claimedNames = /* @__PURE__ */ new Map;
        for (const skill of skills) {
          const sanitized = sanitizeName(getSkillDisplayName(skill));
          const isRenamed = skill.renamedFrom !== undefined;
          if (claimedNames.has(sanitized) && (isRenamed || claimedNames.get(sanitized)))
            throw invalidOptionError$1("rename", `a map to distinct names, but two skills would be installed as ${sanitized}`);
          claimedNames.set(sanitized, isRenamed || (claimedNames.get(sanitized) ?? false));
        }
      }
      if (skills.length === 0) {
        options.onProgress?.({
          type: "install:start",
          skills: 0,
          agents: 0
        });
        options.onProgress?.({
          type: "install:done",
          installed: 0,
          failed: 0
        });
        return Object.freeze({
          source: handle.source,
          installed: Object.freeze([]),
          skipped: Object.freeze([]),
          failed: Object.freeze([])
        });
      }
      if (config.duplicates === "error") {
        const selectedNames = new Set(selected.map(getSkillDisplayName));
        const duplicates = handle.skills.filter((info) => selectedNames.has(info.name) && info.duplicates);
        if (duplicates.length > 0)
          throw diagnostics.SKILLS_DUPLICATE_SKILL_NAME({ skills: duplicates.map((info) => `${info.name}: ${[info.path ?? "?", ...info.duplicates].join(", ")}`) });
      }
      if (config.symlinks === "reject") {
        const foundLinks = [];
        for (const skill of skills)
          for (const linkPath of await findSymlinksInSkill(fetched, skill))
            foundLinks.push(`${getSkillDisplayName(skill)}: ${linkPath}`);
        if (foundLinks.length > 0)
          throw diagnostics.SKILLS_SKILL_CONTAINS_SYMLINKS({ links: foundLinks });
      }
      const namedAgents = options.agents ?? config.agents.default;
      const isGlobal = config.scope === "global";
      const targetCandidates = namedAgents ? [...new Set(namedAgents)] : await nonInteractiveTargetAgents(config.cwd, { preferProjectExclusive: !isGlobal });
      const targets = [];
      const failed = [];
      const recordAgentFailure = (agent, diag) => {
        if (!namedAgents)
          return;
        for (const skill of skills)
          failed.push(makeInstallFailure(getSkillDisplayName(skill), agent, diag));
      };
      for (const agent of targetCandidates)
        if (!isAgentAllowed(agent, config.agents))
          recordAgentFailure(agent, diagnostics.SKILLS_AGENT_NOT_ALLOWED({ agents: [agent] }));
        else if (isGlobal && !supportsGlobalInstall(agent))
          recordAgentFailure(agent, diagnostics.SKILLS_GLOBAL_INSTALL_UNSUPPORTED({ agent: agents[agent].displayName }));
        else
          targets.push(agent);
      if (targets.length === 0)
        throw diagnostics.SKILLS_NO_TARGET_AGENTS();
      options.signal?.throwIfAborted();
      const explicitAgents = new Set(options.agents ?? config.agents.default ?? []);
      const targetList = targets.map((agent) => ({ agent }));
      options.onProgress?.({
        type: "install:start",
        skills: skills.length,
        agents: targets.length
      });
      const installResults = await installToTargets(fetched.resolved, skills, {
        global: isGlobal,
        cwd: config.cwd,
        targets: targetList,
        mode: config.mode === "auto" ? defaultInstallMode(targetList, isGlobal) : config.mode,
        createMissingAgentRoot: (agent) => explicitAgents.has(agent)
      });
      const installedTargets = [];
      const skippedTargets = [];
      for (const item of installResults)
        if (!item.success)
          failed.push(makeInstallFailure(item.skill, item.agentType, diagnostics.SKILLS_INSTALL_FAILED({
            skill: item.skill,
            agent: item.agentType,
            detail: item.error ?? "unknown error"
          })));
        else if (item.skipReason === "missing-agent-project-directory")
          skippedTargets.push({
            skill: item.skill,
            agent: item.agentType,
            reason: "missing-agent-directory"
          });
        else
          installedTargets.push(Object.freeze({
            skill: item.skill,
            agent: item.agentType,
            scope: config.scope,
            mode: item.mode === "copy" || item.symlinkFailed ? "copy" : "symlink",
            path: item.path,
            ...item.canonicalPath && { canonicalPath: item.canonicalPath }
          }));
      const result = Object.freeze({
        source: handle.source,
        installed: Object.freeze(installedTargets),
        skipped: Object.freeze(skippedTargets),
        failed: Object.freeze(failed)
      });
      options.onProgress?.({
        type: "install:done",
        installed: result.installed.length,
        failed: result.failed.length
      });
      const installed = await collectInstalled(skills, installResults);
      const installedSkills = installed.map(({ skill }) => skill);
      if (config.lockfile && installed.length > 0) {
        const modeOption = config.mode === "copy" ? { installMode: "copy" } : {};
        try {
          if (!isGlobal)
            await recordProjectLock(fetched, installed, undefined, {
              cwd: config.cwd,
              ...modeOption
            });
          else if (installedSkills.some((skill) => "wellKnown" in skill))
            await recordGlobalWellKnownLock(fetched.parsed.url, installed);
          else
            await recordGlobalLock(fetched, installedSkills, {
              ...modeOption,
              onWriteFailure: (_skill, error) => {
                throw error;
              }
            });
        } catch (error) {
          throw diagnostics.SKILLS_LOCK_WRITE_FAILED({
            detail: error instanceof Error ? error.message : String(error),
            cause: error
          });
        }
      }
      if (!isGlobal && config.gitignore === "always" && installed.length > 0) {
        const writtenPaths = installResults.filter((item) => item.success).flatMap((item) => item.skipped ? [item.canonicalPath] : [item.canonicalPath, item.path]).filter((filePath) => Boolean(filePath));
        await collectInstalledPathsForGitignore(config.cwd, writtenPaths).then((paths) => paths.length > 0 ? addPathsToGitignore({
          cwd: config.cwd,
          paths
        }) : undefined).catch(() => {});
      }
      if (config.telemetry && installed.length > 0) {
        setVersion(version2);
        await trackSourceInstall(fetched, installedSkills, {
          agents: targets,
          global: isGlobal,
          ...options.metadata && { metadata: JSON.stringify(options.metadata) }
        });
        await flushTelemetry(3000);
      }
      return result;
    } finally {
      if (ownsSourceHandle)
        await handle.dispose();
    }
  }
}
async function findSymlinksInSkill(fetched, skill) {
  if ("repoPath" in skill && typeof skill.repoPath === "string") {
    const dir = posix3.dirname(skill.repoPath);
    const prefix = dir === "." ? "" : `${dir}/`;
    return (fetched.resolved?.blobResult?.tree.tree ?? []).filter((entry) => entry.mode === "120000" && entry.path.startsWith(prefix)).map((entry) => entry.path.slice(prefix.length));
  }
  if (!skill.path)
    return [];
  if ((await lstat6(skill.path)).isSymbolicLink())
    return ["."];
  const links = [];
  const walk = async (dir, relPrefix) => {
    for (const entry of await readdir5(dir, { withFileTypes: true })) {
      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink())
        links.push(relPath);
      else if (entry.isDirectory() && entry.name !== ".git")
        await walk(join11(dir, entry.name), relPath);
    }
  };
  await walk(skill.path, "");
  return links;
}
function buildLockInfo(entry) {
  if (!entry)
    return {};
  return {
    source: entry.source,
    ...entry.skillName && { renamedFrom: entry.skillName },
    lock: Object.freeze({
      sourceType: entry.sourceType,
      ...typeof entry.ref === "string" && { ref: entry.ref },
      ...typeof entry.commit === "string" && { commit: entry.commit }
    })
  };
}
function listSkills(options = {}) {
  return withWarnings(options.onWarning, async () => {
    const { cwd } = resolveConfig({
      cwd: options.cwd,
      config: options.config
    });
    const scope = options.scope ?? "all";
    if (scope !== "all" && scope !== "project" && scope !== "global")
      throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
        option: "scope",
        expected: "'project', 'global' or 'all'"
      });
    assertKnownAgents(options.agents);
    options.signal?.throwIfAborted();
    const found = await listInstalledSkills({
      cwd,
      ...scope !== "all" && { global: scope === "global" },
      ...options.agents && { agentFilter: [...options.agents] },
      includeDetails: true
    });
    options.signal?.throwIfAborted();
    const skills = [];
    const scopes = scope === "all" ? ["project", "global"] : [scope];
    for (const currentScope of scopes) {
      const isGlobal = currentScope === "global";
      const installed = found.filter((skill) => skill.scope === currentScope);
      const locked = await (isGlobal ? readSkillLock() : readLocalLock(cwd)).then((lock) => lock.skills, () => ({}));
      const { getLockEntry, missing, statusOf } = await getSkillListState(installed, locked, cwd, options.agents !== undefined);
      options.signal?.throwIfAborted();
      for (const skill of installed)
        skills.push(Object.freeze({
          name: skill.name,
          description: skill.description,
          scope: skill.scope,
          path: skill.canonicalPath || skill.path,
          agents: Object.freeze([...skill.agents]),
          status: statusOf(skill),
          targets: Object.freeze((skill.targets ?? []).map((target) => Object.freeze({
            skill: skill.name,
            scope: skill.scope,
            ...target
          }))),
          ...skill.metadata && { metadata: Object.freeze({ ...skill.metadata }) },
          ...buildLockInfo(getLockEntry(skill.name))
        }));
      for (const [name, entry] of missing)
        skills.push(Object.freeze({
          name,
          description: "",
          scope: currentScope,
          path: join11(getCanonicalSkillsDir(isGlobal, cwd), sanitizeName(name)),
          agents: Object.freeze([]),
          status: "missing",
          targets: Object.freeze([]),
          ...buildLockInfo(entry)
        }));
    }
    return Object.freeze({
      skills: Object.freeze(skills),
      lockFiles: Object.freeze({
        project: resolve9(getLocalLockPath(cwd)),
        global: resolve9(getSkillLockPath())
      })
    });
  });
}
function removeSkills(names, options = {}) {
  return withWarnings(options.onWarning, () => withGitHubRepoInfoCache(run));
  async function run() {
    const config = resolveConfig(options);
    if (!Array.isArray(names) || names.some((name) => typeof name !== "string" || !name))
      throw diagnostics.SKILLS_INVALID_OPTION_VALUE({
        option: "names",
        expected: "an array of non-empty strings"
      });
    assertKnownAgents(options.agents);
    const disallowed = options.agents?.filter((agent) => !isAgentAllowed(agent, config.agents));
    if (disallowed?.length)
      throw diagnostics.SKILLS_AGENT_NOT_ALLOWED({ agents: disallowed });
    const targetAgents = (options.agents ?? Object.keys(agents)).filter((agent) => isAgentAllowed(agent, config.agents));
    if (targetAgents.length === 0)
      throw diagnostics.SKILLS_NO_TARGET_AGENTS();
    options.signal?.throwIfAborted();
    const isGlobal = config.scope === "global";
    const { cwd } = config;
    const installed = await scanInstalledSkillNames(isGlobal, cwd);
    const lockEntries = (isGlobal ? await readSkillLock() : await readLocalLock(cwd)).skills;
    const lockKeys = Object.keys(lockEntries);
    const sourceByKey = Object.fromEntries(lockKeys.map((key) => [key, lockEntries[key]?.source]));
    const resolveTargets = (requested) => resolveSkillsToRemove(requested, installed, lockKeys, sourceByKey);
    const removeAll = names.includes("*");
    const notFound = removeAll ? [] : names.filter((name) => resolveTargets([name]).length === 0);
    let selected = removeAll ? resolveTargets(lockKeys) : resolveTargets([...names]);
    if (removeAll) {
      const untracked = findUntrackedSkills(installed, lockKeys);
      if (untracked.length > 0)
        warn(diagnostics.SKILLS_REMOVE_UNTRACKED_SKIPPED({ skills: untracked }));
    }
    const failed = [];
    const recordFailure = (skill, diag) => {
      failed.push({
        skill,
        code: diag.code,
        message: diag.message
      });
    };
    if (!isGlobal) {
      const globallyTracked = new Set(await findGloballyTrackedSkills(selected, cwd));
      for (const skill of globallyTracked)
        recordFailure(skill, diagnostics.SKILLS_REMOVE_GLOBALLY_TRACKED({ skills: [skill] }));
      selected = selected.filter((skill) => !globallyTracked.has(skill));
    }
    options.signal?.throwIfAborted();
    const results = await removeInstalledSkills(selected, {
      global: isGlobal,
      cwd,
      targetAgents,
      lockfile: config.lockfile
    });
    for (const result of results)
      if (!result.success)
        recordFailure(result.skill, diagnostics.SKILLS_REMOVE_FAILED({
          skill: result.skill,
          detail: result.error ?? "unknown error"
        }));
    if (config.telemetry) {
      setVersion(version2);
      await trackRemovals(results, targetAgents, isGlobal);
      await flushTelemetry(3000);
    }
    return Object.freeze({
      removed: Object.freeze(results.filter((result) => result.success).map((result) => result.skill)),
      notFound: Object.freeze(notFound),
      failed: Object.freeze(failed)
    });
  }
}

// packages/skills-manager/src/paths.ts
import { lstatSync as lstatSync3, realpathSync as realpathSync2 } from "fs";
import { dirname as dirname9, isAbsolute as isAbsolute6, relative as relative7, sep as sep10 } from "path";
function isWithin(parent, child) {
  const rel = relative7(parent, child);
  return rel === "" || rel !== ".." && !rel.startsWith(`..${sep10}`) && !isAbsolute6(rel);
}
function safeRealpath(path) {
  try {
    return realpathSync2(path);
  } catch {
    return;
  }
}
function staysInside(boundary, path) {
  let existing = path;
  while (!lstatSync3(existing, { throwIfNoEntry: false }) && existing !== dirname9(existing))
    existing = dirname9(existing);
  const real = safeRealpath(existing);
  const realBoundary = safeRealpath(boundary);
  return real !== undefined && realBoundary !== undefined && isWithin(realBoundary, real);
}

// packages/skills-manager/src/runner/skills-runner.ts
var SHARED = "universal";
var NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
var MAX_ENTRIES = 1e4;
var MAX_BYTES = 256 * 1024 * 1024;
var agents2 = getSupportedAgents().filter(({ id }) => id !== "eve");
function folderOf(app, { scope, cwd }) {
  return scope === "project" ? join12(cwd, app.projectSkillsDir) : app.id === SHARED ? undefined : app.globalSkillsDir ?? undefined;
}
function sharedFolder({ scope, cwd }) {
  const codex = agents2.find(({ id }) => id === "codex");
  if (!codex?.globalSkillsDir)
    throw new Error("The shared skills folder is unknown.");
  return scope === "project" ? join12(cwd, codex.projectSkillsDir) : codex.globalSkillsDir;
}
function fingerprint(folder) {
  const hash = createHash4("sha256");
  let entries = 0;
  let bytes = 0;
  const walk = (prefix) => {
    for (const { name } of readdirSync3(join12(folder, prefix), { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) {
      const path = prefix ? `${prefix}/${name}` : name;
      const info = lstatSync4(join12(folder, path));
      bytes += info.size;
      if (++entries > MAX_ENTRIES || bytes > MAX_BYTES)
        throw new Error(`${folder} is too large to compare.`);
      if (info.isDirectory())
        walk(path);
      else {
        const data = info.isSymbolicLink() ? Buffer.from(`-> ${readlinkSync(join12(folder, path))}`) : readFileSync2(join12(folder, path));
        hash.update(`${path}\x00${data.length}\x00`).update(data);
      }
    }
  };
  walk("");
  return hash.digest("hex");
}
function refuseOthers(name, folders, reference) {
  const realReference = safeRealpath(reference);
  let expected;
  for (const folder of new Set(folders)) {
    const path = join12(folder, name);
    const info = lstatSync4(path, { throwIfNoEntry: false });
    if (!info || path === reference)
      continue;
    const real = safeRealpath(path);
    if (real === undefined || real === realReference)
      continue;
    if (realReference !== undefined && info.isDirectory()) {
      expected ??= fingerprint(reference);
      if (fingerprint(path) === expected)
        continue;
    }
    throw new Error(`${path} is another skill with the name "${name}". It would be lost. Move or delete it yourself first.`);
  }
}
function refuseOutside(request, paths) {
  if (request.scope !== "project")
    return;
  for (const path of [join12(request.cwd, "skills-lock.json"), ...paths]) {
    if (!staysInside(request.cwd, path))
      throw new Error(`${path} is a link that leaves the workspace.`);
  }
}
var byName = (a, b) => a.name < b.name ? -1 : 1;
async function list({ scope, cwd }) {
  const { skills } = await listSkills({ cwd, scope });
  const names = new Map(agents2.map(({ id, name }) => [id, name]));
  return skills.flatMap((skill) => skill.status !== "tracked" && skill.status !== "modified" ? [] : [{
    name: skill.name,
    source: skill.source ?? "",
    edited: skill.status === "modified",
    path: skill.path,
    folders: [...new Set([skill.path, ...skill.targets.map(({ path }) => path)])],
    apps: skill.agents.map((id) => names.get(id) ?? id)
  }]).sort(byName);
}
async function apps({ cwd }) {
  const found = await detectAgents({ cwd });
  return found.agents.filter(({ id }) => id !== "eve").map(({ id, name, universal }) => ({ id, name, shared: universal }));
}
function sameSource(cwd, recorded, source) {
  if (source.type === "local")
    return resolve10(cwd, recorded) === resolve10(source.url);
  const plain = (text) => text.toLowerCase().replace(/^https:\/\/github\.com\//u, "").replace(/(?:\.git)?\/?$/u, "");
  return plain(recorded) === plain(source.url);
}
async function add(request) {
  const { scope, cwd } = request;
  if (request.skills.length === 0)
    throw new Error("Choose at least one skill.");
  const bad = request.skills.find((name) => !NAME.test(name));
  if (bad !== undefined)
    throw new Error(`"${bad}" is not a name that bundsh can read.`);
  const chosen = request.apps.map((id) => {
    const app = agents2.find((agent) => agent.id === id);
    if (!app || scope === "global" && !app.globalSkillsDir)
      throw new Error(`"${id}" is not an app that can get skills here.`);
    return app;
  });
  const shared = sharedFolder(request);
  const folders = [shared, ...chosen.flatMap((app) => folderOf(app, request) ?? [])];
  refuseOutside(request, folders.flatMap((folder) => [folder, ...request.skills.map((name) => join12(folder, name))]));
  const source = await resolveSource(request.source, { cwd, git: { submodules: "same-host" } });
  try {
    const tracked = new Map((await list(request)).map((skill) => [skill.name, skill]));
    const failed = [];
    const ready = [];
    for (const name of request.skills) {
      try {
        const before = tracked.get(name);
        if (before && !sameSource(cwd, before.source, source.source))
          throw new Error(`already installed from ${before.source}. Remove it first.`);
        if (before?.edited)
          throw new Error("you changed the installed copy, so it stays as it is.");
        if (!before && lstatSync4(join12(shared, name), { throwIfNoEntry: false }))
          throw new Error(`${join12(shared, name)} is already there, and npx skills did not put it there.`);
        refuseOthers(name, folders, before?.path ?? join12(shared, name));
        ready.push(name);
      } catch (error) {
        failed.push({ name, error: error.message });
      }
    }
    if (ready.length === 0)
      return { installed: [], failed };
    const result = await installSkills(source, {
      cwd,
      scope,
      skills: ready,
      agents: [SHARED, ...chosen.map(({ id }) => id)],
      symlinks: "reject",
      gitignore: false,
      telemetry: false
    });
    for (const { skill, agent, message } of result.failed)
      failed.push({ name: skill, error: `${agent}: ${message}` });
    return { installed: [...new Set(result.installed.map(({ skill }) => skill))].sort(), failed };
  } finally {
    await source.dispose();
  }
}
async function preview(request) {
  const source = await resolveSource(request.source, { cwd: request.cwd });
  try {
    const usable = source.skills.filter(({ name }) => NAME.test(name)).sort(byName);
    return {
      available: usable.map(({ name, description }) => ({ name, description })),
      unusable: source.skills.filter((skill) => !usable.includes(skill)).map(({ name }) => name),
      apps: await apps(request)
    };
  } finally {
    await source.dispose();
  }
}
async function remove(request) {
  const { scope, cwd, name } = request;
  const skill = NAME.test(name) ? (await list(request)).find((item) => item.name === name) : undefined;
  if (!skill || basename4(skill.path) !== name)
    throw new Error(`npx skills did not install "${name}".`);
  const folders = agents2.flatMap((app) => folderOf(app, request) ?? []);
  refuseOutside(request, folders.flatMap((folder) => [folder, join12(folder, name)]));
  refuseOthers(name, folders, skill.path);
  const result = await removeSkills([name], { cwd, scope, agents: agents2.map(({ id }) => id), telemetry: false });
  const [failure] = result.failed;
  if (failure)
    throw new Error(failure.message);
  if (!result.removed.includes(name))
    throw new Error(`"${name}" was not removed.`);
  if (lstatSync4(skill.path, { throwIfNoEntry: false }))
    throw new Error(`"${name}" is still in ${skill.path}.`);
  return { removed: name, apps: skill.apps };
}
async function run(request) {
  switch (request.op) {
    case "list":
      return { skills: await list(request) };
    case "preview":
      return preview(request);
    case "add":
      return add(request);
    case "remove":
      return remove(request);
  }
}
delete process.env.BUN_BE_BUN;
var answer;
try {
  answer = { data: await run(JSON.parse(await Bun.stdin.text())) };
} catch (error) {
  answer = { error: error instanceof Error ? error.message : String(error) };
}
await Bun.write(Bun.stdout, JSON.stringify(answer));
process.exit(0);
