
window.__ModuleLoader__.load({id:`@bundsh/genui`,factory:require=>{var module={exports:{}};var exports=module.exports;Object.defineProperty(exports,Symbol.toStringTag,{value:`Module`});let react=require("react");let _deepseek_ai_dsh_client_ui_primitives_client=require("@deepseek-ai/dsh-client-ui-primitives/client");let react_jsx_runtime=require("react/jsx-runtime");var _bundsh_worker_default=`(function() {

//#region src/vendor/types.ts
	function isComponent(v) {
		return typeof v === "object" && v !== null && !Array.isArray(v) && typeof v.type === "string" && typeof v.props === "object" && v.props !== null && !Array.isArray(v.props);
	}

//#endregion
//#region src/vendor/index.ts
/** Must equal GENUI_ABI_VERSION in genui.h. */
	const ABI_VERSION = 2;
	const ErrorCode = {
		invalidArgument: 1,
		json: 2,
		library: 3,
		limit: 4,
		panic: 5
	};
	/** A non-zero return from the module. \`code\` is one of \`ErrorCode\`. */
	var GenuiError = class extends Error {
		code;
		constructor(code, message) {
			super(message);
			this.name = "GenuiError";
			this.code = code;
		}
	};
	const encoder = new TextEncoder();
	const decoder = new TextDecoder("utf-8", { fatal: true });
	/** Instantiates the module. Each call gives an independent instance with its own memory. */
	async function loadGenui(source) {
		const module = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(source);
		const instance = await WebAssembly.instantiate(module, {});
		return new Genui(instance.exports);
	}
	/** Calls into one module instance. Not thread-safe; each Worker loads its own. */
	var Core = class {
		x;
		dead = false;
		constructor(x) {
			this.x = x;
		}
		bytes() {
			return new Uint8Array(this.x.memory.buffer);
		}
		run(body) {
			if (this.dead) throw new GenuiError(ErrorCode.panic, "genui: the module trapped earlier; load a new one");
			const temps = [];
			try {
				return body(temps);
			} catch (e) {
				if (e instanceof WebAssembly.RuntimeError) {
					this.dead = true;
					throw new GenuiError(ErrorCode.panic, \`genui: internal error (please report): \${e.message}\`);
				}
				throw e;
			} finally {
				if (!this.dead) for (const [ptr, len] of temps) this.x.genui_dealloc(ptr, len);
			}
		}
		alloc(temps, len) {
			const ptr = this.x.genui_alloc(len) >>> 0;
			if (ptr === 0) throw new GenuiError(ErrorCode.limit, "genui: out of memory");
			temps.push([ptr, len]);
			return ptr;
		}
		/** A NUL-terminated copy of \`s\`. A NUL inside it would cut the string short in C, so it
		* is refused instead. */
		cstr(temps, s, name) {
			if (s.includes("\\0")) throw new GenuiError(ErrorCode.invalidArgument, \`\${name} must not contain a NUL character\`);
			const b = encoder.encode(s);
			const ptr = this.alloc(temps, b.length + 1);
			const mem = this.bytes();
			mem.set(b, ptr);
			mem[ptr + b.length] = 0;
			return ptr;
		}
		buffer(temps, b) {
			const ptr = this.alloc(temps, b.length);
			this.bytes().set(b, ptr);
			return ptr;
		}
		/** A pointer-sized slot for an out parameter, zeroed. */
		slot(temps) {
			const ptr = this.alloc(temps, 4);
			new DataView(this.x.memory.buffer).setUint32(ptr, 0, true);
			return ptr;
		}
		readSlot(slot) {
			return new DataView(this.x.memory.buffer).getUint32(slot, true);
		}
		check(rc) {
			if (rc === 0) return;
			const len = this.x.genui_last_error(0, 0) >>> 0;
			let message = \`genui error \${rc}\`;
			if (len > 0) {
				const buf = this.x.genui_alloc(len + 1) >>> 0;
				if (buf !== 0) {
					this.x.genui_last_error(buf, len + 1);
					message = decoder.decode(this.bytes().slice(buf, buf + len));
					this.x.genui_dealloc(buf, len + 1);
				}
			}
			throw new GenuiError(rc, message);
		}
		/** Reads a string the module returned through \`slot\`, then frees it. */
		takeString(slot) {
			const ptr = this.readSlot(slot);
			const mem = this.bytes();
			let end = ptr;
			while (mem[end] !== 0) end++;
			const s = decoder.decode(mem.slice(ptr, end));
			this.x.genui_string_free(ptr);
			return s;
		}
	};
	/** One loaded module: libraries, streams, merge and validation. */
	var Genui = class {
		#core;
		constructor(exports) {
			this.#core = new Core(exports);
			const v = exports.genui_abi_version();
			if (v !== 2) throw new GenuiError(ErrorCode.invalidArgument, \`genui: module ABI \${v}, this binding expects \${2}\`);
		}
		abiVersion() {
			return this.#core.x.genui_abi_version();
		}
		/** A library from OpenUI's library spec (object or JSON text). Free it when done. */
		library(spec) {
			const json = typeof spec === "string" ? spec : JSON.stringify(spec);
			const core = this.#core;
			const handle = core.run((t) => {
				const out = core.slot(t);
				core.check(core.x.genui_library_new(core.cstr(t, json, "spec"), out));
				return core.readSlot(out);
			});
			return new Library(core, handle);
		}
		/** Edit mode: applies a patch program to the current one and returns the merged text. */
		merge(current, patch) {
			const core = this.#core;
			return core.run((t) => {
				const out = core.slot(t);
				core.check(core.x.genui_merge(core.cstr(t, current, "current"), core.cstr(t, patch, "patch"), out));
				return core.takeString(out);
			});
		}
		/** Checks a field value against validation rules such as \`{ required: true }\`. */
		validate(value, rules) {
			const core = this.#core;
			return core.run((t) => {
				const out = core.slot(t);
				core.check(core.x.genui_validate(core.cstr(t, JSON.stringify(value), "value"), core.cstr(t, JSON.stringify(rules), "rules"), out));
				return JSON.parse(core.takeString(out));
			});
		}
	};
	/** Base for objects that own a handle in the module. */
	var Handle = class {
		core;
		#handle;
		constructor(core, handle) {
			this.core = core;
			this.#handle = handle;
		}
		get handle() {
			if (this.#handle === 0) throw new GenuiError(ErrorCode.invalidArgument, \`genui: \${this.constructor.name} was freed\`);
			return this.#handle;
		}
		/** Frees the handle. Safe to call twice. */
		free() {
			if (this.#handle !== 0 && !this.core.dead) this.release(this.#handle);
			this.#handle = 0;
		}
		[Symbol.dispose]() {
			this.free();
		}
	};
	var Library = class extends Handle {
		release(h) {
			this.core.x.genui_library_free(h);
		}
		/** The system prompt for this library, byte-identical to OpenUI lang-core's without \`fence\` or \`builtinActions\`. */
		prompt(options) {
			const core = this.core;
			return core.run((t) => {
				const out = core.slot(t);
				const opts = options === void 0 ? 0 : core.cstr(t, JSON.stringify(options), "options");
				core.check(core.x.genui_prompt(this.handle, opts, out));
				return core.takeString(out);
			});
		}
		/** The next user message for a model whose finished reply has problems, or null when there
		* is nothing to repair. Apply the answer with \`genui.merge\`; when the message asks for the
		* whole program, the answer replaces \`text\`. */
		repairPrompt(text) {
			const core = this.core;
			return core.run((t) => {
				const out = core.slot(t);
				core.check(core.x.genui_repair_prompt(this.handle, core.cstr(t, text, "text"), out));
				return core.takeString(out) || null;
			});
		}
		/** Renders a whole reply. \`isFinal\` false: the reply is still streaming, so an
		* unfinished last statement is not an error. */
		render(text, isFinal = true) {
			const core = this.core;
			return core.run((t) => {
				const out = core.slot(t);
				core.check(core.x.genui_render(this.handle, core.cstr(t, text, "text"), isFinal ? 1 : 0, out));
				return JSON.parse(core.takeString(out));
			});
		}
		/** A stream for one reply. It keeps the library alive, so freeing the library first is
		* safe. Free the stream when done. */
		stream() {
			const core = this.core;
			const handle = core.run((t) => {
				const out = core.slot(t);
				core.check(core.x.genui_stream_new(this.handle, out));
				return core.readSlot(out);
			});
			return new Stream(core, handle);
		}
	};
	var Stream = class extends Handle {
		release(h) {
			this.core.x.genui_stream_free(h);
		}
		/** Appends text or raw UTF-8 bytes (a multi-byte character may be split across pushes). */
		push(chunk) {
			const bytes = typeof chunk === "string" ? encoder.encode(chunk) : chunk;
			if (bytes.length === 0) return;
			const core = this.core;
			core.run((t) => {
				core.check(core.x.genui_stream_push(this.handle, core.buffer(t, bytes), bytes.length));
			});
		}
		/** Renders what has been pushed so far. */
		render() {
			return this.#emit((h, out) => this.core.x.genui_stream_render(h, out));
		}
		/** Ends the reply and renders it final. A push after this starts a new reply. */
		finish() {
			return this.#emit((h, out) => this.core.x.genui_stream_finish(h, out));
		}
		/** User input: \`name\` with its \`$\` ("$sel"). Later defaults never overwrite it. */
		setState(name, value) {
			const core = this.core;
			core.run((t) => {
				core.check(core.x.genui_stream_set_state(this.handle, core.cstr(t, name, "name"), core.cstr(t, JSON.stringify(value), "value")));
			});
		}
		/** The clock, time zone and random seed the built-in functions (\`@Today\`, \`@FormatDate\`,
		* \`@Random\`, ...) need; \`localEnv()\` makes one. Replaces the last one; the next render uses
		* it. */
		setEnv(env) {
			const core = this.core;
			core.run((t) => {
				core.check(core.x.genui_stream_set_env(this.handle, core.cstr(t, JSON.stringify(env), "env")));
			});
		}
		/** After \`finish\`: the queries due now, each returned once, and every query's fetch
		* state. Make each call, then answer it with \`toolResult\` or \`toolError\`. */
		toolCalls() {
			return this.#json((h, out) => this.core.x.genui_stream_tool_calls(h, out));
		}
		/** The result of tool call \`id\`. A query result replaces its defaults in later renders; a
		* mutation's resumes the action that ran it. Returns that action's events and the calls
		* now due. */
		toolResult(id, result) {
			return this.#answer(id, JSON.stringify(result), null);
		}
		/** Tool call \`id\` failed. A message starting \`tool-not-found:\` reports that code (the host
		* has no such tool). A failed mutation stops the action that ran it. */
		toolError(id, message) {
			return this.#answer(id, null, message);
		}
		/** A click. \`pointer\` is the JSON pointer of an action value in the last render's \`root\`
		* (\`/props/children/0/props/action\`), or null for a component with no action, which sends
		* \`continue_conversation\` with \`label\`. \`form\` is the nearest form's name. */
		dispatch(pointer, options = {}) {
			const core = this.core;
			return core.run((t) => {
				const out = core.slot(t);
				const opt = (s, name) => s === void 0 ? 0 : core.cstr(t, s, name);
				core.check(core.x.genui_stream_dispatch(this.handle, pointer === null ? 0 : core.cstr(t, pointer, "pointer"), opt(options.form, "form"), opt(options.label, "label"), out));
				return JSON.parse(core.takeString(out));
			});
		}
		/** Fetch query \`statement\` again on the next \`toolCalls\` (a refresh timer, a retry). */
		invalidate(statement) {
			const core = this.core;
			core.run((t) => {
				core.check(core.x.genui_stream_invalidate(this.handle, core.cstr(t, statement, "statement")));
			});
		}
		/** A form field the user changed: \`form\` is the nearest form's name, or null for a
		* page-level field. It reaches the host in each event's \`formState\`. */
		setField(form, name, value, componentType) {
			const core = this.core;
			core.run((t) => {
				core.check(core.x.genui_stream_set_field(this.handle, form === null ? 0 : core.cstr(t, form, "form"), core.cstr(t, name, "name"), core.cstr(t, JSON.stringify(value), "value"), componentType === void 0 ? 0 : core.cstr(t, componentType, "componentType")));
			});
		}
		#answer(id, result, error) {
			if (!Number.isSafeInteger(id) || id < 0) throw new GenuiError(ErrorCode.invalidArgument, "id must be a tool call's id");
			const core = this.core;
			return core.run((t) => {
				const out = core.slot(t);
				core.check(core.x.genui_stream_tool_result(this.handle, BigInt(id), result === null ? 0 : core.cstr(t, result, "result"), error === null ? 0 : core.cstr(t, error, "error"), out));
				return JSON.parse(core.takeString(out));
			});
		}
		#json(call) {
			const core = this.core;
			return core.run((t) => {
				const out = core.slot(t);
				core.check(call(this.handle, out));
				return JSON.parse(core.takeString(out));
			});
		}
		#emit(call) {
			const core = this.core;
			return core.run((t) => {
				const out = core.slot(t);
				core.check(call(this.handle, out));
				return JSON.parse(core.takeString(out));
			});
		}
	};

//#endregion
//#region src/vendor/library.json
	var library_default = {
		root: "Col",
		components: {
			"Col": {
				"signature": "Col(children: Node[], gap?: number, align?: \\"start\\" | \\"center\\" | \\"end\\" | \\"stretch\\")",
				"description": "Vertical layout. Without gap it spaces blocks like an article."
			},
			"Row": {
				"signature": "Row(children: Node[], gap?: number, align?: \\"start\\" | \\"center\\" | \\"end\\" | \\"stretch\\", justify?: \\"start\\" | \\"center\\" | \\"end\\" | \\"between\\", wrap?: boolean)",
				"description": "Horizontal layout; items are vertically centered."
			},
			"Grid": {
				"signature": "Grid(children: Node[], columns?: number, minChildWidth?: number, gap?: number)",
				"description": "Equal columns, 1 to 12 (default 2). With minChildWidth (px), columns drop on narrow screens."
			},
			"Card": {
				"signature": "Card(children: Node[], variant?: \\"outline\\" | \\"soft\\", gap?: number, padding?: number)",
				"description": "Panel with a border; soft is a filled panel for summaries."
			},
			"Divider": {
				"signature": "Divider()",
				"description": "A thin horizontal rule between blocks."
			},
			"Title": {
				"signature": "Title(text: string, size?: \\"sm\\" | \\"md\\" | \\"lg\\" | \\"xl\\" | \\"2xl\\" | \\"3xl\\", color?: Color)",
				"description": "Heading; md for a card title, lg for a section, 2xl for a big number."
			},
			"Text": {
				"signature": "Text(text: string | Node[], size?: \\"xs\\" | \\"sm\\" | \\"md\\" | \\"lg\\", color?: Color, weight?: \\"normal\\" | \\"medium\\" | \\"semibold\\", italic?: boolean, lineThrough?: boolean, tabularNums?: boolean, maxLines?: number)",
				"description": "Paragraph; supports **bold**, *italic*, \`code\` and [links](https://…). text may be a list mixing strings and inline components: [Icon(\\"clock\\", \\"sm\\"), \\" 25 min · \\", Badge(\\"Easy\\")]."
			},
			"Caption": {
				"signature": "Caption(text: string, color?: Color)",
				"description": "Small secondary text."
			},
			"Badge": {
				"signature": "Badge(text: string, color?: \\"neutral\\" | \\"info\\" | \\"success\\" | \\"warning\\" | \\"danger\\" | \\"purple\\" | \\"pink\\", icon?: string)",
				"description": "Pill tag; icon is an optional leading lucide name."
			},
			"Link": {
				"signature": "Link(text: string, url: string)",
				"description": "Opens an http(s) URL in a new tab."
			},
			"List": {
				"signature": "List(items: (string | ListItem)[], marker?: \\"bullet\\" | \\"number\\" | \\"none\\", timeline?: boolean)",
				"description": "timeline joins the markers with a line."
			},
			"Button": {
				"signature": "Button(label: string, action?: ActionExpression, variant?: \\"solid\\" | \\"outline\\" | \\"soft\\" | \\"ghost\\", color?: \\"primary\\" | \\"danger\\" | \\"success\\", size?: \\"sm\\" | \\"md\\" | \\"lg\\", icon?: string, disabled?: boolean, block?: boolean)",
				"description": "icon is a lucide name. Without an action it sends its label to the assistant."
			},
			"Input": {
				"signature": "Input(value: $binding<string | number>, label?: string, type?: \\"text\\" | \\"number\\", placeholder?: string, rules?: Rules)",
				"description": "Text or number field; a number field stores numbers, and null when emptied."
			},
			"Select": {
				"signature": "Select(value: $binding<string>, options: (string | {value: string, label: string})[], label?: string, placeholder?: string, rules?: Rules)",
				"description": "Dropdown, for long option lists."
			},
			"SegmentedControl": {
				"signature": "SegmentedControl(value: $binding<string>, options: (string | {value: string, label: string})[], block?: boolean)",
				"description": "2 to 4 short choices in a row."
			},
			"Slider": {
				"signature": "Slider(value: $binding<number>, min: number, max: number, step?: number, label?: string, unit?: string, marks?: {value: number, label: string}[])",
				"description": "Shows label and value; unit like \\"%\\" or \\"$\\" formats the value."
			},
			"Checkbox": {
				"signature": "Checkbox(checked: $binding<boolean>, label: string, lineThrough?: boolean, rules?: Rules)",
				"description": "lineThrough strikes the label when checked, for to-do lists. rules takes only required."
			},
			"Table": {
				"signature": "Table(columns: string[], rows: any[][])",
				"description": "Each row lists its cells in column order; a cell may be a component. Number columns align right."
			},
			"Chart": {
				"signature": "Chart(type: \\"bar\\" | \\"line\\" | \\"area\\" | \\"pie\\" | \\"donut\\" | \\"scatter\\", data: Record<string, string | number>[], x?: string, series?: string[], format?: \\"number\\" | \\"percent\\", stacked?: boolean, height?: number)",
				"description": "Rows of data; x is the category key (a number key for scatter), series the value keys (default: every number key). format applies to pie and donut only: \\"percent\\" shows each slice as a share of the total, \\"number\\" its value. stacked stacks bar and area series. height sets the plot height in px; pie and donut ignore it and size themselves."
			}
		},
		functions: {
			"Pow": {
				"signature": "Pow(base: number, exponent: number) → number",
				"description": "base raised to exponent"
			},
			"Payment": {
				"signature": "Payment(principal: number, rate: number, periods: number) → number",
				"description": "Payment per period that repays principal over periods at rate percent per period, e.g. a 30-year loan at 6% a year: @Payment(300000, 6 / 12, 360)"
			},
			"Format": {
				"signature": "Format(value: number, kind?: \\"number\\" | \\"currency\\" | \\"percent\\" | \\"compact\\", decimals?: number, currency?: string) → string",
				"description": "Number as text: \\"number\\" 12,345.6, \\"currency\\" $12,345.68 (currency is a code like \\"EUR\\"), \\"percent\\" 45 -> 45%, \\"compact\\" 1.2M ($1.2M with a currency)"
			}
		},
		schema: {
			"properties": {
				"Col": { "$ref": "#/$defs/Col" },
				"Row": { "$ref": "#/$defs/Row" },
				"Grid": { "$ref": "#/$defs/Grid" },
				"Card": { "$ref": "#/$defs/Card" },
				"Divider": { "$ref": "#/$defs/Divider" },
				"Title": { "$ref": "#/$defs/Title" },
				"Text": { "$ref": "#/$defs/Text" },
				"Caption": { "$ref": "#/$defs/Caption" },
				"Badge": { "$ref": "#/$defs/Badge" },
				"Link": { "$ref": "#/$defs/Link" },
				"List": { "$ref": "#/$defs/List" },
				"Button": { "$ref": "#/$defs/Button" },
				"Input": { "$ref": "#/$defs/Input" },
				"Select": { "$ref": "#/$defs/Select" },
				"SegmentedControl": { "$ref": "#/$defs/SegmentedControl" },
				"Slider": { "$ref": "#/$defs/Slider" },
				"Checkbox": { "$ref": "#/$defs/Checkbox" },
				"Table": { "$ref": "#/$defs/Table" },
				"Chart": { "$ref": "#/$defs/Chart" }
			},
			"functions": {
				"Pow": {
					"description": "base raised to exponent",
					"params": {
						"type": "object",
						"properties": {
							"base": { "type": "number" },
							"exponent": { "type": "number" }
						},
						"required": ["base", "exponent"],
						"additionalProperties": false
					},
					"returns": { "type": "number" }
				},
				"Payment": {
					"description": "Payment per period that repays principal over periods at rate percent per period, e.g. a 30-year loan at 6% a year: @Payment(300000, 6 / 12, 360)",
					"params": {
						"type": "object",
						"properties": {
							"principal": { "type": "number" },
							"rate": { "type": "number" },
							"periods": { "type": "number" }
						},
						"required": [
							"principal",
							"rate",
							"periods"
						],
						"additionalProperties": false
					},
					"returns": { "type": "number" }
				},
				"Format": {
					"description": "Number as text: \\"number\\" 12,345.6, \\"currency\\" $12,345.68 (currency is a code like \\"EUR\\"), \\"percent\\" 45 -> 45%, \\"compact\\" 1.2M ($1.2M with a currency)",
					"params": {
						"type": "object",
						"properties": {
							"value": { "type": "number" },
							"kind": {
								"type": "string",
								"enum": [
									"number",
									"currency",
									"percent",
									"compact"
								]
							},
							"decimals": { "type": "number" },
							"currency": { "type": "string" }
						},
						"required": ["value"],
						"additionalProperties": false
					},
					"returns": { "type": "string" }
				}
			},
			"$defs": {
				"Col": {
					"type": "object",
					"properties": {
						"children": {
							"type": "array",
							"items": { "$ref": "#/$defs/Node" }
						},
						"gap": { "type": "number" },
						"align": {
							"type": "string",
							"enum": [
								"start",
								"center",
								"end",
								"stretch"
							]
						}
					},
					"required": ["children"],
					"additionalProperties": false,
					"description": "Vertical layout. Without gap it spaces blocks like an article."
				},
				"Node": {},
				"Row": {
					"type": "object",
					"properties": {
						"children": {
							"type": "array",
							"items": { "$ref": "#/$defs/Node" }
						},
						"gap": { "type": "number" },
						"align": {
							"type": "string",
							"enum": [
								"start",
								"center",
								"end",
								"stretch"
							]
						},
						"justify": {
							"type": "string",
							"enum": [
								"start",
								"center",
								"end",
								"between"
							]
						},
						"wrap": { "type": "boolean" }
					},
					"required": ["children"],
					"additionalProperties": false,
					"description": "Horizontal layout; items are vertically centered."
				},
				"Color": { "type": "string" },
				"Grid": {
					"type": "object",
					"properties": {
						"children": {
							"type": "array",
							"items": { "$ref": "#/$defs/Node" }
						},
						"columns": { "type": "number" },
						"minChildWidth": { "type": "number" },
						"gap": { "type": "number" }
					},
					"required": ["children"],
					"additionalProperties": false,
					"description": "Equal columns, 1 to 12 (default 2). With minChildWidth (px), columns drop on narrow screens."
				},
				"Card": {
					"type": "object",
					"properties": {
						"children": {
							"type": "array",
							"items": { "$ref": "#/$defs/Node" }
						},
						"variant": {
							"type": "string",
							"enum": ["outline", "soft"]
						},
						"gap": { "type": "number" },
						"padding": { "type": "number" }
					},
					"required": ["children"],
					"additionalProperties": false,
					"description": "Panel with a border; soft is a filled panel for summaries."
				},
				"Divider": {
					"type": "object",
					"properties": {},
					"additionalProperties": false,
					"description": "A thin horizontal rule between blocks."
				},
				"Title": {
					"type": "object",
					"properties": {
						"text": { "anyOf": [{ "type": "string" }, { "type": "number" }] },
						"size": {
							"type": "string",
							"enum": [
								"sm",
								"md",
								"lg",
								"xl",
								"2xl",
								"3xl"
							]
						},
						"color": { "$ref": "#/$defs/Color" }
					},
					"required": ["text"],
					"additionalProperties": false,
					"description": "Heading; md for a card title, lg for a section, 2xl for a big number."
				},
				"Text": {
					"type": "object",
					"properties": {
						"text": { "anyOf": [
							{ "type": "string" },
							{
								"type": "array",
								"items": { "$ref": "#/$defs/Node" }
							},
							{ "type": "number" }
						] },
						"size": {
							"type": "string",
							"enum": [
								"xs",
								"sm",
								"md",
								"lg"
							]
						},
						"color": { "$ref": "#/$defs/Color" },
						"weight": {
							"type": "string",
							"enum": [
								"normal",
								"medium",
								"semibold"
							]
						},
						"italic": { "type": "boolean" },
						"lineThrough": { "type": "boolean" },
						"tabularNums": { "type": "boolean" },
						"maxLines": { "type": "number" }
					},
					"required": ["text"],
					"additionalProperties": false,
					"description": "Paragraph; supports **bold**, *italic*, \`code\` and [links](https://…). text may be a list mixing strings and inline components: [Icon(\\"clock\\", \\"sm\\"), \\" 25 min · \\", Badge(\\"Easy\\")]."
				},
				"Caption": {
					"type": "object",
					"properties": {
						"text": { "anyOf": [{ "type": "string" }, { "type": "number" }] },
						"color": { "$ref": "#/$defs/Color" }
					},
					"required": ["text"],
					"additionalProperties": false,
					"description": "Small secondary text."
				},
				"Badge": {
					"type": "object",
					"properties": {
						"text": { "anyOf": [{ "type": "string" }, { "type": "number" }] },
						"color": {
							"type": "string",
							"enum": [
								"neutral",
								"info",
								"success",
								"warning",
								"danger",
								"purple",
								"pink"
							]
						},
						"icon": { "type": "string" }
					},
					"required": ["text"],
					"additionalProperties": false,
					"description": "Pill tag; icon is an optional leading lucide name."
				},
				"Link": {
					"type": "object",
					"properties": {
						"text": { "type": "string" },
						"url": { "type": "string" }
					},
					"required": ["text", "url"],
					"additionalProperties": false,
					"description": "Opens an http(s) URL in a new tab."
				},
				"List": {
					"type": "object",
					"properties": {
						"items": {
							"type": "array",
							"items": { "anyOf": [{ "type": "string" }] }
						},
						"marker": {
							"type": "string",
							"enum": [
								"bullet",
								"number",
								"none"
							]
						},
						"timeline": { "type": "boolean" }
					},
					"required": ["items"],
					"additionalProperties": false,
					"description": "timeline joins the markers with a line."
				},
				"Button": {
					"type": "object",
					"properties": {
						"label": { "type": "string" },
						"action": { "$ref": "#/$defs/ActionExpression" },
						"variant": {
							"type": "string",
							"enum": [
								"solid",
								"outline",
								"soft",
								"ghost"
							]
						},
						"color": {
							"type": "string",
							"enum": [
								"primary",
								"danger",
								"success"
							]
						},
						"size": {
							"type": "string",
							"enum": [
								"sm",
								"md",
								"lg"
							]
						},
						"icon": { "type": "string" },
						"disabled": { "type": "boolean" },
						"block": { "type": "boolean" }
					},
					"required": ["label"],
					"additionalProperties": false,
					"description": "icon is a lucide name. Without an action it sends its label to the assistant."
				},
				"ActionExpression": { "anyOf": [
					{
						"type": "object",
						"properties": {
							"type": {
								"type": "string",
								"const": "open_url"
							},
							"url": { "type": "string" }
						},
						"required": ["type", "url"],
						"additionalProperties": false
					},
					{
						"type": "object",
						"properties": {
							"type": {
								"type": "string",
								"const": "continue_conversation"
							},
							"context": { "type": "string" }
						},
						"required": ["type"],
						"additionalProperties": false
					},
					{
						"type": "object",
						"properties": {
							"type": { "type": "string" },
							"params": {
								"type": "object",
								"propertyNames": { "type": "string" },
								"additionalProperties": {}
							}
						},
						"required": ["type"],
						"additionalProperties": false
					}
				] },
				"Input": {
					"type": "object",
					"properties": {
						"value": { "anyOf": [{ "type": "string" }, { "type": "number" }] },
						"label": { "type": "string" },
						"type": {
							"type": "string",
							"enum": ["text", "number"]
						},
						"placeholder": { "type": "string" },
						"rules": { "$ref": "#/$defs/Rules" }
					},
					"required": ["value"],
					"additionalProperties": false,
					"description": "Text or number field; a number field stores numbers, and null when emptied."
				},
				"Rules": {
					"type": "object",
					"properties": {
						"required": { "type": "boolean" },
						"email": { "type": "boolean" },
						"url": { "type": "boolean" },
						"numeric": { "type": "boolean" },
						"min": { "type": "number" },
						"max": { "type": "number" },
						"minLength": { "type": "number" },
						"maxLength": { "type": "number" },
						"pattern": { "type": "string" }
					},
					"additionalProperties": false
				},
				"Select": {
					"type": "object",
					"properties": {
						"value": { "type": "string" },
						"options": {
							"type": "array",
							"items": { "anyOf": [{ "type": "string" }, {
								"type": "object",
								"properties": {
									"value": { "type": "string" },
									"label": { "type": "string" }
								},
								"required": ["value", "label"],
								"additionalProperties": false
							}] }
						},
						"label": { "type": "string" },
						"placeholder": { "type": "string" },
						"rules": { "$ref": "#/$defs/Rules" }
					},
					"required": ["value", "options"],
					"additionalProperties": false,
					"description": "Dropdown, for long option lists."
				},
				"SegmentedControl": {
					"type": "object",
					"properties": {
						"value": { "type": "string" },
						"options": {
							"type": "array",
							"items": { "anyOf": [{ "type": "string" }, {
								"type": "object",
								"properties": {
									"value": { "type": "string" },
									"label": { "type": "string" }
								},
								"required": ["value", "label"],
								"additionalProperties": false
							}] }
						},
						"block": { "type": "boolean" }
					},
					"required": ["value", "options"],
					"additionalProperties": false,
					"description": "2 to 4 short choices in a row."
				},
				"Slider": {
					"type": "object",
					"properties": {
						"value": { "type": "number" },
						"min": { "type": "number" },
						"max": { "type": "number" },
						"step": { "type": "number" },
						"label": { "type": "string" },
						"unit": { "type": "string" },
						"marks": {
							"type": "array",
							"items": {
								"type": "object",
								"properties": {
									"value": { "type": "number" },
									"label": { "type": "string" }
								},
								"required": ["value", "label"],
								"additionalProperties": false
							}
						}
					},
					"required": [
						"value",
						"min",
						"max"
					],
					"additionalProperties": false,
					"description": "Shows label and value; unit like \\"%\\" or \\"$\\" formats the value."
				},
				"Checkbox": {
					"type": "object",
					"properties": {
						"checked": { "type": "boolean" },
						"label": { "type": "string" },
						"lineThrough": { "type": "boolean" },
						"rules": { "$ref": "#/$defs/Rules" }
					},
					"required": ["checked", "label"],
					"additionalProperties": false,
					"description": "lineThrough strikes the label when checked, for to-do lists. rules takes only required."
				},
				"Table": {
					"type": "object",
					"properties": {
						"columns": {
							"type": "array",
							"items": { "type": "string" }
						},
						"rows": {
							"type": "array",
							"items": {
								"type": "array",
								"items": {}
							}
						}
					},
					"required": ["columns", "rows"],
					"additionalProperties": false,
					"description": "Each row lists its cells in column order; a cell may be a component. Number columns align right."
				},
				"Chart": {
					"type": "object",
					"properties": {
						"type": {
							"type": "string",
							"enum": [
								"bar",
								"line",
								"area",
								"pie",
								"donut",
								"scatter"
							]
						},
						"data": {
							"type": "array",
							"items": {
								"type": "object",
								"propertyNames": { "type": "string" },
								"additionalProperties": { "anyOf": [{ "type": "string" }, { "type": "number" }] }
							}
						},
						"x": { "type": "string" },
						"series": {
							"type": "array",
							"items": { "type": "string" }
						},
						"format": {
							"type": "string",
							"enum": [
								"number",
								"percent",
								"currency"
							]
						},
						"stacked": { "type": "boolean" },
						"height": { "type": "number" }
					},
					"required": ["type", "data"],
					"additionalProperties": false,
					"description": "Rows of data; x is the category key (a number key for scatter), series the value keys (default: every number key). format applies to pie and donut only: \\"percent\\" shows each slice as a share of the total, \\"number\\" its value. stacked stacks bar and area series. height sets the plot height in px; pie and donut ignore it and size themselves."
				}
			}
		}
	};

//#endregion
//#region src/client/evaluate.ts
/** Turns the source of a card into what to draw. Runs in the worker, and in the tests without one. */
	const MAX_SOURCE = 32768;
	const MAX_NODES = 600;
	const MAX_DEPTH = 24;
	const MAX_RESULT = 4e5;
	/** genui limits the work of a program, but a result within its limits can still be too much for a page. */
	function fits(root) {
		if (JSON.stringify(root).length > MAX_RESULT) return false;
		let nodes = 0;
		const walk = (value, depth) => {
			if (value === null || typeof value !== "object") return true;
			if (isComponent(value) && (++nodes > MAX_NODES || depth > MAX_DEPTH)) return false;
			return Object.values(value).every((item) => walk(item, isComponent(value) ? depth + 1 : depth));
		};
		return walk(root, 0);
	}
	/**
	* Models write \`$total\` for a value that they defined as \`total\`. To genui that is state without a value, not a mistake,
	* so the card would show nothing in its place and not say so.
	*/
	function mixedUp(source, orphans) {
		const read = new Set(source.match(/\\$\\w+/gu));
		const names = orphans.filter((name) => read.has(\`$\${name}\`)).slice(0, 20);
		if (names.length === 0) return void 0;
		return \`The card uses \${names.map((name) => \`$\${name}\`).join(", ")}, but defines \${names.join(", ")} without the $. Only state that an input or @Set changes has a $.\`;
	}
	const openLibrary = (genui) => genui.library(JSON.stringify(library_default));
	function evaluate(library, { source, final, state, click }) {
		const nothing = {
			root: null,
			state: {}
		};
		if (source.length > 32768) return nothing;
		const stream = library.stream();
		try {
			stream.push(source);
			for (const [name, value] of Object.entries(state)) stream.setState(name, value);
			let result = final ? stream.finish() : stream.render();
			const says = [];
			const opens = [];
			if (final && click !== void 0) {
				for (const { type, params, humanFriendlyMessage } of stream.dispatch(click.pointer, { label: click.label }).events) {
					if (type === "continue_conversation") says.push(humanFriendlyMessage);
					if (type === "open_url" && typeof params.url === "string") opens.push(params.url);
				}
				result = stream.finish();
			}
			if (!fits(result.root)) return nothing;
			const found = final && (result.root === null || result.incomplete || result.unresolved.length > 0 || result.errors.some((error) => error.severity !== "warning") || result.diagnostics.some(({ severity }) => severity === "error")) ? library.repairPrompt(source) : null;
			const problem = found === null ? final ? mixedUp(source, result.orphans) : void 0 : found.slice(0, found.lastIndexOf("\\n\\n"));
			return {
				root: result.root,
				state: result.state,
				...problem === void 0 ? {} : { repair: \`\${problem}\\n\\nWrite the whole card again in one \\\`\\\`\\\`ui block.\` },
				...says.length > 0 ? { says } : {},
				...opens.length > 0 ? { opens } : {}
			};
		} finally {
			stream.free();
		}
	}

//#endregion
//#region src/client/worker.ts
/** Runs genui away from the page, which must stay usable whatever a card computes. */
	const scope = globalThis;
	let library;
	scope.onmessage = async ({ data }) => {
		try {
			if (library === void 0) {
				library = openLibrary(await loadGenui(data));
				scope.postMessage({ reply: null });
			} else scope.postMessage({ reply: evaluate(library, data) });
		} catch (error) {
			scope.postMessage({ error: error instanceof Error ? error.message : String(error) });
		}
	};

//#endregion
})();`;const WASM_ROUTE=`/api/bundsh-genui/genui.wasm`;var Card_module_css_default={"axis":`bundsh-genui-Card_axis`,"badge":`bundsh-genui-Card_badge`,"bar":`bundsh-genui-Card_bar`,"body":`bundsh-genui-Card_body`,"caption":`bundsh-genui-Card_caption`,"card":`bundsh-genui-Card_card`,"chart":`bundsh-genui-Card_chart`,"code":`bundsh-genui-Card_code`,"col":`bundsh-genui-Card_col`,"data":`bundsh-genui-Card_data`,"divider":`bundsh-genui-Card_divider`,"dot":`bundsh-genui-Card_dot`,"field":`bundsh-genui-Card_field`,"fieldLabel":`bundsh-genui-Card_fieldLabel`,"grid":`bundsh-genui-Card_grid`,"gridline":`bundsh-genui-Card_gridline`,"hidden":`bundsh-genui-Card_hidden`,"key":`bundsh-genui-Card_key`,"legend":`bundsh-genui-Card_legend`,"link":`bundsh-genui-Card_link`,"list":`bundsh-genui-Card_list`,"number":`bundsh-genui-Card_number`,"panel":`bundsh-genui-Card_panel`,"parts":`bundsh-genui-Card_parts`,"pie":`bundsh-genui-Card_pie`,"plot":`bundsh-genui-Card_plot`,"problem":`bundsh-genui-Card_problem`,"row":`bundsh-genui-Card_row`,"scroll":`bundsh-genui-Card_scroll`,"segment":`bundsh-genui-Card_segment`,"segments":`bundsh-genui-Card_segments`,"select":`bundsh-genui-Card_select`,"sign":`bundsh-genui-Card_sign`,"slider":`bundsh-genui-Card_slider`,"soft":`bundsh-genui-Card_soft`,"source":`bundsh-genui-Card_source`,"table":`bundsh-genui-Card_table`,"target":`bundsh-genui-Card_target`,"text-lg":`bundsh-genui-Card_text-lg`,"text-md":`bundsh-genui-Card_text-md`,"text-sm":`bundsh-genui-Card_text-sm`,"text-xs":`bundsh-genui-Card_text-xs`,"tip":`bundsh-genui-Card_tip`,"title-2xl":`bundsh-genui-Card_title-2xl`,"title-3xl":`bundsh-genui-Card_title-3xl`,"title-lg":`bundsh-genui-Card_title-lg`,"title-md":`bundsh-genui-Card_title-md`,"title-sm":`bundsh-genui-Card_title-sm`,"title-xl":`bundsh-genui-Card_title-xl`,"tone-danger":`bundsh-genui-Card_tone-danger`,"tone-faint":`bundsh-genui-Card_tone-faint`,"tone-info":`bundsh-genui-Card_tone-info`,"tone-ink":`bundsh-genui-Card_tone-ink`,"tone-muted":`bundsh-genui-Card_tone-muted`,"tone-neutral":`bundsh-genui-Card_tone-neutral`,"tone-success":`bundsh-genui-Card_tone-success`,"tone-warning":`bundsh-genui-Card_tone-warning`};function isComponent(v){return typeof v===`object`&&v!==null&&!Array.isArray(v)&&typeof v.type===`string`&&typeof v.props===`object`&&v.props!==null&&!Array.isArray(v.props)}function isAction(v){return typeof v===`object`&&v!==null&&!Array.isArray(v)&&Array.isArray(v.actions)}function isBinding(v){return typeof v===`object`&&v!==null&&!Array.isArray(v)&&typeof v.$binding===`string`}const encoder=new TextEncoder;const decoder=new TextDecoder(`utf-8`,{fatal:true});const MAX_SOURCE=32768;const NS=`bundsh-genui`;const zh={cardLabel:`模型生成的卡片`,source:`源码`,hideSource:`隐藏源码`,drawing:`正在绘制卡片…`,notDrawn:`此卡片无法绘制。`,partsMissing:`此卡片有部分内容缺失。`,askRepair:`请求修复`,busyMessageBox:`输入框正被占用。等它空闲后再试。`,valueLabel:`数值`,choose:`请选择…`,moreRows:`还有 {count} 行未显示。`,chartEmpty:`此图表没有数据。`,cutRows:`还有 {count} 行未显示。`,cutSeries:`还有 {count} 个系列未显示。`,cutBoth:`还有 {rows} 行、{series} 个系列未显示。`,barChartAria:`条形图：{series}，按 {x}`,scatterChartAria:`散点图：{series}，按 {x}`,areaChartAria:`面积图：{series}，按 {x}`,lineChartAria:`折线图：{series}，按 {x}`,donutChartAria:`环形图：{series}，按 {x}`,pieChartAria:`饼图：{series}，按 {x}`,otherSlices:`其他（{count}）`,yes:`是`,no:`否`,showData:`显示数据`,hideData:`隐藏数据`};const en={cardLabel:`Card made by the model`,source:`Source`,hideSource:`Hide source`,drawing:`Drawing a card…`,notDrawn:`This card could not be drawn.`,partsMissing:`Parts of this card are missing.`,askRepair:`Ask for a repair`,busyMessageBox:`The message box is busy. Try again when it is free.`,valueLabel:`Value`,choose:`Choose…`,moreRows:`{count} more rows are not shown.`,chartEmpty:`This chart has no data.`,cutRows:`{count} more rows are not shown.`,cutSeries:`{count} more series are not shown.`,cutBoth:`{rows} more rows and {series} more series are not shown.`,barChartAria:`Bar chart of {series} by {x}`,scatterChartAria:`Scatter chart of {series} by {x}`,areaChartAria:`Area chart of {series} by {x}`,lineChartAria:`Line chart of {series} by {x}`,donutChartAria:`Donut chart of {series} by {x}`,pieChartAria:`Pie chart of {series} by {x}`,otherSlices:`Other ({count})`,yes:`Yes`,no:`No`,showData:`Show data`,hideData:`Hide data`};const ja={cardLabel:`モデルが作成したカード`,source:`ソース`,hideSource:`ソースを非表示`,drawing:`カードを描画中…`,notDrawn:`このカードは描画できませんでした。`,partsMissing:`このカードの一部が欠けています。`,askRepair:`修復を依頼`,busyMessageBox:`メッセージの入力欄が使用中です。空いてからもう一度お試しください。`,valueLabel:`値`,choose:`選択してください…`,moreRows:`他 {count} 行が表示されていません。`,chartEmpty:`このグラフにはデータがありません。`,cutRows:`他 {count} 行が表示されていません。`,cutSeries:`他 {count} 個の系列が表示されていません。`,cutBoth:`他 {rows} 行、{series} 個の系列が表示されていません。`,barChartAria:`{x} ごとの {series} の棒グラフ`,scatterChartAria:`{x} ごとの {series} の散布図`,areaChartAria:`{x} ごとの {series} の面グラフ`,lineChartAria:`{x} ごとの {series} の折れ線グラフ`,donutChartAria:`{x} ごとの {series} のドーナツグラフ`,pieChartAria:`{x} ごとの {series} の円グラフ`,otherSlices:`その他（{count}）`,yes:`はい`,no:`いいえ`,showData:`データを表示`,hideData:`データを隠す`};const es={cardLabel:`Tarjeta creada por el modelo`,source:`Fuente`,hideSource:`Ocultar la fuente`,drawing:`Dibujando una tarjeta…`,notDrawn:`No se pudo dibujar esta tarjeta.`,partsMissing:`Faltan partes de esta tarjeta.`,askRepair:`Pedir una reparación`,busyMessageBox:`El cuadro de mensaje está ocupado. Inténtalo de nuevo cuando esté libre.`,valueLabel:`Valor`,choose:`Elegir…`,moreRows:`Filas que no se muestran: {count}.`,chartEmpty:`Este gráfico no tiene datos.`,cutRows:`Filas que no se muestran: {count}.`,cutSeries:`Series que no se muestran: {count}.`,cutBoth:`No se muestran todas las filas ni series. Faltan filas: {rows}; series: {series}.`,barChartAria:`Gráfico de barras de {series} por {x}`,scatterChartAria:`Gráfico de dispersión de {series} por {x}`,areaChartAria:`Gráfico de área de {series} por {x}`,lineChartAria:`Gráfico de líneas de {series} por {x}`,donutChartAria:`Gráfico de dona de {series} por {x}`,pieChartAria:`Gráfico circular de {series} por {x}`,otherSlices:`Otros ({count})`,yes:`Sí`,no:`No`,showData:`Mostrar datos`,hideData:`Ocultar datos`};const fr={cardLabel:`Carte créée par le modèle`,source:`Source`,hideSource:`Masquer la source`,drawing:`Dessin de la carte…`,notDrawn:`Cette carte n’a pas pu être dessinée.`,partsMissing:`Des parties de cette carte manquent.`,askRepair:`Demander une réparation`,busyMessageBox:`La zone de saisie est occupée. Réessayez quand elle sera libre.`,valueLabel:`Valeur`,choose:`Choisir…`,moreRows:`Lignes non affichées : {count}.`,chartEmpty:`Ce graphique n’a pas de données.`,cutRows:`Lignes non affichées : {count}.`,cutSeries:`Séries non affichées : {count}.`,cutBoth:`Non affichées : lignes {rows}, séries {series}.`,barChartAria:`Graphique en barres de {series} par {x}`,scatterChartAria:`Nuage de points de {series} par {x}`,areaChartAria:`Graphique en aires de {series} par {x}`,lineChartAria:`Graphique en courbes de {series} par {x}`,donutChartAria:`Graphique en anneau de {series} par {x}`,pieChartAria:`Graphique circulaire de {series} par {x}`,otherSlices:`Autres ({count})`,yes:`Oui`,no:`Non`,showData:`Afficher les données`,hideData:`Masquer les données`};const de={cardLabel:`Karte vom Modell erstellt`,source:`Quelle`,hideSource:`Quelle ausblenden`,drawing:`Karte wird gezeichnet…`,notDrawn:`Diese Karte ließ sich nicht zeichnen.`,partsMissing:`Teile dieser Karte fehlen.`,askRepair:`Reparatur anfordern`,busyMessageBox:`Das Nachrichtenfeld ist belegt. Versuche es erneut, wenn es frei ist.`,valueLabel:`Wert`,choose:`Auswählen…`,moreRows:`{count} weitere Zeilen werden nicht angezeigt.`,chartEmpty:`Dieses Diagramm hat keine Daten.`,cutRows:`{count} weitere Zeilen werden nicht angezeigt.`,cutSeries:`{count} weitere Datenreihen werden nicht angezeigt.`,cutBoth:`{rows} weitere Zeilen und {series} weitere Datenreihen werden nicht angezeigt.`,barChartAria:`Balkendiagramm von {series} nach {x}`,scatterChartAria:`Streudiagramm von {series} nach {x}`,areaChartAria:`Flächendiagramm von {series} nach {x}`,lineChartAria:`Liniendiagramm von {series} nach {x}`,donutChartAria:`Donutdiagramm von {series} nach {x}`,pieChartAria:`Kreisdiagramm von {series} nach {x}`,otherSlices:`Sonstige ({count})`,yes:`Ja`,no:`Nein`,showData:`Daten anzeigen`,hideData:`Daten ausblenden`};const ru={cardLabel:`Карточка, созданная моделью`,source:`Исходный код`,hideSource:`Скрыть исходный код`,drawing:`Карточка рисуется…`,notDrawn:`Эту карточку не удалось нарисовать.`,partsMissing:`Части этой карточки отсутствуют.`,askRepair:`Попросить исправить`,busyMessageBox:`Поле сообщения занято. Повторите попытку, когда оно освободится.`,valueLabel:`Значение`,choose:`Выберите…`,moreRows:`Не показано строк: {count}.`,chartEmpty:`У этого графика нет данных.`,cutRows:`Не показано строк: {count}.`,cutSeries:`Не показано рядов данных: {count}.`,cutBoth:`Не показано строк: {rows}, рядов данных: {series}.`,barChartAria:`Столбчатый график: {series} по {x}`,scatterChartAria:`Точечный график: {series} по {x}`,areaChartAria:`График с областями: {series} по {x}`,lineChartAria:`Линейный график: {series} по {x}`,donutChartAria:`Кольцевой график: {series} по {x}`,pieChartAria:`Круговой график: {series} по {x}`,otherSlices:`Другие ({count})`,yes:`Да`,no:`Нет`,showData:`Показать данные`,hideData:`Скрыть данные`};const pt={cardLabel:`Cartão criado pelo modelo`,source:`Fonte`,hideSource:`Ocultar a fonte`,drawing:`Desenhando um cartão…`,notDrawn:`Não foi possível desenhar este cartão.`,partsMissing:`Faltam partes deste cartão.`,askRepair:`Pedir um reparo`,busyMessageBox:`A caixa de mensagem está ocupada. Tente novamente quando estiver livre.`,valueLabel:`Valor`,choose:`Escolher…`,moreRows:`Linhas não mostradas: {count}.`,chartEmpty:`Este gráfico não tem dados.`,cutRows:`Linhas não mostradas: {count}.`,cutSeries:`Séries não mostradas: {count}.`,cutBoth:`Linhas não mostradas: {rows}. Séries não mostradas: {series}.`,barChartAria:`Gráfico de barras de {series} por {x}`,scatterChartAria:`Gráfico de dispersão de {series} por {x}`,areaChartAria:`Gráfico de área de {series} por {x}`,lineChartAria:`Gráfico de linhas de {series} por {x}`,donutChartAria:`Gráfico de rosca de {series} por {x}`,pieChartAria:`Gráfico de pizza de {series} por {x}`,otherSlices:`Outros ({count})`,yes:`Sim`,no:`Não`,showData:`Mostrar dados`,hideData:`Ocultar dados`};function fill(text,params={}){return text.replace(/\{(\w+)\}/gu,(whole,name)=>Object.hasOwn(params,name)?String(params[name]):whole)}function activeLanguage(){return((typeof navigator!==`undefined`?navigator.language:void 0)??`en`).toLowerCase()}const DICTS={zh,ja,es,fr,de,ru,pt,en};function fallback(key,params){const base=activeLanguage().split(`-`)[0]??`en`;return fill((DICTS[base]??en)[key]??key,params)}let active=fallback;const say=(key,params)=>active(key,params);function localeOf(ctx){const service=ctx.locale;if(service===void 0)return fallback;ctx.effect?.(()=>service.register(NS,DICTS),`${NS}: locale`);active=service.bind(NS);return active}const MAX_TEXT=4e3;const list=value=>Array.isArray(value)?value:[];const num=value=>typeof value===`number`&&Number.isFinite(value)?value:void 0;const str=value=>typeof value===`string`?value.slice(0,MAX_TEXT):typeof value===`number`?String(value):``;const plain=new Intl.NumberFormat(`en-US`,{maximumFractionDigits:6,useGrouping:`min2`});const short=new Intl.NumberFormat(`en-US`,{notation:`compact`,maximumFractionDigits:1});const compact=value=>Math.abs(value)>=1e4?short.format(value):plain.format(value);function shown(value,grouped=true){if(typeof value===`number`)return grouped&&Number.isFinite(value)?plain.format(value):String(value);if(typeof value===`boolean`)return say(value?`yes`:`no`);return str(value)}const MAX_SERIES=8;const WIDTH=560;const[LEFT,RIGHT,TOP,BOTTOM]=[48,12,12,26];const color=index=>`var(--bundsh-genui-${index%MAX_SERIES+1})`;function unit(format,text){if(format===`percent`)return`${text}%`;if(format===`currency`)return text.startsWith(`-`)?`-$${text.slice(1)}`:`$${text}`;return text}const clip=(text,length)=>text.length>length?`${text.slice(0,length-1)}…`:text;function read(props){const all=list(props.data).filter(row=>row!==null&&typeof row===`object`&&!Array.isArray(row));const rows=all.slice(0,200);const keys=[...new Set(rows.flatMap(row=>Object.keys(row)))];const x=str(props.x)||(keys.find(key=>rows.some(row=>typeof row[key]===`string`))??keys[0]??``);const named=list(props.series).map(str).filter(key=>keys.includes(key));const series=[...new Set(named.length>0?named:keys.filter(key=>key!==x&&rows.some(row=>num(row[key])!==void 0)))];return{rows,x,series:series.slice(0,MAX_SERIES),cut:{...all.length>rows.length?{rows:all.length-rows.length}:{},...series.length>MAX_SERIES?{series:series.length-MAX_SERIES}:{}}}}function ticks(low,high){if(!(high>low))return[low,low+1];const rough=(high-low)/4;const power=10**Math.floor(Math.log10(rough));const step=[1,2,2.5,5,10].map(factor=>factor*power).find(size=>size>=rough);const first=Math.floor(low/step);const last=Math.ceil(high/step);return Array.from({length:last-first+1},(_,index)=>Number(((first+index)*step).toPrecision(12)))}function Chart({props,t}){const data=read(props);const[tip,setTip]=(0,react.useState)(null);const[table,setTable]=(0,react.useState)(false);const frame=(0,react.useRef)(null);const[width,setWidth]=(0,react.useState)(WIDTH);(0,react.useEffect)(()=>{if(frame.current===null||typeof ResizeObserver===`undefined`)return;const observer=new ResizeObserver(([entry])=>{setWidth(Math.max(Math.round(entry.contentRect.width),160))});observer.observe(frame.current);return()=>{observer.disconnect()}},[]);const type=str(props.type);const format=str(props.format);const round=type===`pie`||type===`donut`;const height=Math.min(Math.max(num(props.height)??220,120),400);if(data.rows.length===0||data.series.length===0)return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{ref:frame,className:Card_module_css_default.caption,children:t(`chartEmpty`)});return/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`div`,{ref:frame,className:Card_module_css_default.chart,onPointerLeave:()=>{setTip(null)},children:[round?/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Pie,{data,donut:type===`donut`,format,t}):/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment,{children:[data.series.length>1&&/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Legend,{names:data.series,type}),/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`div`,{className:Card_module_css_default.plot,children:[/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Plot,{type,data,format,stacked:props.stacked===true,width,height,onTip:setTip,t}),tip!==null&&/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`div`,{className:Card_module_css_default.tip,style:{left:`${tip.x/width*100}%`,top:`${tip.y/height*100}%`,transform:`translate(${tip.x>width/2?`-100%`:`0`}, -50%)`},children:[/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`strong`,{children:tip.title}),tip.lines.map((line,index)=>/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`span`,{children:[/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`i`,{className:Card_module_css_default.key,style:{background:line.color}}),line.text]},index))]})]})]}),(data.cut.rows!==void 0||data.cut.series!==void 0)&&/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{className:Card_module_css_default.caption,children:data.cut.rows!==void 0&&data.cut.series!==void 0?t(`cutBoth`,{rows:data.cut.rows,series:data.cut.series}):data.cut.rows!==void 0?t(`cutRows`,{count:data.cut.rows}):t(`cutSeries`,{count:data.cut.series??0})}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`button`,{type:`button`,className:`${Card_module_css_default.source} ${Card_module_css_default.data}`,"aria-expanded":table,onClick:()=>{setTable(!table)},children:t(table?`hideData`:`showData`)}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{className:table?Card_module_css_default.scroll:Card_module_css_default.hidden,children:/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`table`,{className:Card_module_css_default.table,children:[/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`thead`,{children:/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`tr`,{children:[data.x,...data.series].map(name=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`th`,{scope:`col`,children:name},name))})}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`tbody`,{children:data.rows.map((row,index)=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`tr`,{children:[data.x,...data.series].map(name=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`td`,{children:shown(row[name])},name))},index))})]})})]})}const DASHES=[void 0,`7 4`,`2 4`,`10 4 2 4`];const dash=index=>DASHES[index%DASHES.length];function Legend({names,type}){const lines=type===`line`||type===`area`;return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{className:Card_module_css_default.legend,children:names.map((name,index)=>/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`span`,{children:[lines||type===`scatter`?/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`svg`,{className:Card_module_css_default.sign,viewBox:`0 0 28 12`,width:28,height:12,"aria-hidden":`true`,children:[lines&&/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`line`,{x1:0,x2:28,y1:6,y2:6,stroke:color(index),strokeWidth:2,strokeDasharray:dash(index)}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`path`,{d:shape(index,14,6),fill:color(index),className:Card_module_css_default.dot})]}):/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`i`,{className:Card_module_css_default.key,style:{background:color(index)}}),clip(name,40)]},name))})}function Plot({type,data:{rows,x,series},format,stacked:wanted,width:total,height,onTip,t}){const inner=total-LEFT-RIGHT;const scatter=type===`scatter`;const bars=type!==`line`&&type!==`area`&&!scatter;const stacked=wanted&&(bars||type===`area`)&&series.length>1;const value=(row,name)=>num(row[name]);const parts=rows.map(row=>{let[up,down]=[0,0];return series.map(name=>{const size=value(row,name);if(size===void 0)return void 0;if(!stacked)return[0,size];if(size<0)return[down,down+=size];return[up,up+=size]})});const ends=parts.flat().flatMap(part=>part===void 0?[]:[part[1]]);const base=bars||type===`area`?[0]:[];const scale=ticks(Math.min(...ends,...base),Math.max(...ends,...base));const[low,high]=[scale[0],scale.at(-1)];const bottom=height-BOTTOM;const y=at=>bottom-(at-low)/(high-low||1)*(bottom-TOP);const xs=scatter?rows.map(row=>num(row[x])):[];const xScale=scatter&&xs.some(at=>at!==void 0)?ticks(Math.min(...xs.filter(at=>at!==void 0)),Math.max(...xs.filter(at=>at!==void 0))):void 0;const band=inner/rows.length;const middle=index=>{if(xScale===void 0)return LEFT+band*(index+.5);const[from,to]=[xScale[0],xScale.at(-1)];return LEFT+((xs[index]??from)-from)/(to-from||1)*inner};const tipOf=index=>({x:middle(index)+(middle(index)>total/2?-10:10),y:height/2,title:clip(`${xScale===void 0?``:`${x} `}${shown(rows[index][x])}`,60),lines:series.flatMap((name,at)=>value(rows[index],name)===void 0?[]:[{color:color(at),text:`${clip(name,40)}: ${unit(format,shown(rows[index][name]))}`}])});const every=Math.ceil(rows.length/Math.max(1,Math.floor(inner/Math.min(90,14+7*Math.max(...rows.map(row=>shown(row[x]).length))))));const slot=Math.min(24,(band*.7-(stacked?0:2*(series.length-1)))/(stacked?1:series.length));return/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`svg`,{viewBox:`0 0 ${total} ${height}`,role:`img`,"aria-label":t(bars?`barChartAria`:scatter?`scatterChartAria`:type===`area`?`areaChartAria`:`lineChartAria`,{series:clip(series.join(`, `),120),x:clip(x,60)}),children:[scale.map(at=>/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`g`,{children:[/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`line`,{x1:LEFT,x2:total-RIGHT,y1:y(at),y2:y(at),className:at===0?Card_module_css_default.axis:Card_module_css_default.gridline}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`text`,{x:LEFT-6,y:y(at),dy:`0.32em`,textAnchor:`end`,children:unit(format,compact(at))})]},at)),xScale!==void 0?xScale.map(at=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`text`,{x:LEFT+(at-xScale[0])/(xScale.at(-1)-xScale[0])*inner,y:height-8,textAnchor:`middle`,children:compact(at)},at)):rows.map((row,index)=>index%every===0&&/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`text`,{x:middle(index),y:height-8,textAnchor:`middle`,children:clip(shown(row[x]),12)},index)),bars&&parts.map((row,index)=>row.map((part,at)=>{if(part===void 0||part[0]===part[1])return null;const width=Math.max(slot,1);const left=stacked?middle(index)-width/2:middle(index)-(series.length*(width+2)-2)/2+at*(width+2);const last=!stacked||!row.some((other,next)=>next>at&&other!==void 0&&other[1]!==other[0]&&other[1]<0===part[1]<0);return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`path`,{d:bar(left,y(part[0]),y(part[1]),width,last?4:0,stacked&&!last?2:0),fill:color(at)},`${index} ${at}`)})),(type===`line`||type===`area`)&&series.map((name,at)=>{const points=parts.flatMap((row,index)=>row[at]===void 0?[]:[{x:middle(index),from:y(row[at][0]),to:y(row[at][1])}]);const line=points.map(point=>`${point.x.toFixed(1)},${point.to.toFixed(1)}`);return/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`g`,{children:[type===`area`&&points.length>0&&/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`path`,{d:`M${line.join(`L`)}L${points.toReversed().map(point=>`${point.x.toFixed(1)},${point.from.toFixed(1)}`).join(`L`)}Z`,fill:color(at),opacity:.14}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`polyline`,{points:line.join(` `),fill:`none`,stroke:color(at),strokeWidth:2,strokeDasharray:dash(at),strokeLinejoin:`round`}),(points.length<=12?points:points.slice(-1)).map(point=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`path`,{d:shape(at,point.x,point.to),fill:color(at),className:Card_module_css_default.dot},point.x))]},name)}),scatter&&parts.map((row,index)=>row.map((part,at)=>part!==void 0&&/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`path`,{d:shape(at,middle(index),y(part[1])),fill:color(at),className:Card_module_css_default.dot},`${index} ${at}`))),rows.map((_,index)=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`rect`,{x:xScale===void 0?LEFT+band*index:middle(index)-8,y:TOP,width:xScale===void 0?band:16,height:bottom-TOP,className:Card_module_css_default.target,onPointerEnter:()=>{onTip(tipOf(index))},onPointerDown:()=>{onTip(tipOf(index))}},index))]})}function bar(left,from,to,width,corner,gap){const down=to>from;const end=to+(down?-gap:gap);const size=Math.abs(from-end);const r=Math.min(corner,size,width/2);const turn=down?-r:r;return`M${left},${from}V${end+turn}Q${left},${end} ${left+r},${end}H${left+width-r}Q${left+width},${end} ${left+width},${end+turn}V${from}Z`}function shape(series,x,y){if(series%4===1)return`M${x-4.5},${y-4.5}h9v9h-9Z`;if(series%4===2)return`M${x},${y-5.5}l5.5,10h-11Z`;if(series%4===3)return`M${x},${y-6}l6,6l-6,6l-6,-6Z`;return`M${x-5},${y}a5,5 0 1,0 10,0a5,5 0 1,0 -10,0Z`}function Pie({data:{rows,x,series},donut,format,t}){const all=rows.flatMap(row=>{const size=num(row[series[0]]);return size!==void 0&&size>0?[{name:shown(row[x]),size}]:[]});const parts=all.length<=MAX_SERIES?all:[...all.slice(0,7),{name:t(`otherSlices`,{count:all.length-MAX_SERIES+1}),size:all.slice(7).reduce((sum,part)=>sum+part.size,0)}];const total=parts.reduce((sum,part)=>sum+part.size,0);if(total===0)return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{className:Card_module_css_default.caption,children:t(`chartEmpty`)});const share=size=>`${(size/total*100).toFixed(size/total<.1?1:0)}%`;const[radius,width]=donut?[38,20]:[25,50];const around=2*Math.PI*radius;let start=0;return/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`div`,{className:Card_module_css_default.pie,children:[/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`svg`,{viewBox:`0 0 100 100`,role:`img`,"aria-label":t(donut?`donutChartAria`:`pieChartAria`,{series:clip(series[0],60),x:clip(x,60)}),children:parts.map((part,index)=>{const length=part.size/total*around;const gap=parts.length>1?Math.min(1,length/2):0;const offset=-start;start+=length;return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`circle`,{cx:50,cy:50,r:radius,fill:`none`,stroke:color(index),strokeWidth:width,strokeDasharray:`${length-gap} ${around}`,strokeDashoffset:offset,transform:`rotate(-90 50 50)`,children:/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`title`,{children:`${part.name}: ${shown(part.size)} (${share(part.size)})`})},index)})}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{className:Card_module_css_default.parts,children:parts.map((part,index)=>/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`span`,{children:[/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`i`,{className:Card_module_css_default.key,style:{background:color(index)}}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`span`,{children:clip(part.name,40)}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`b`,{children:format===`percent`?share(part.size):unit(format,shown(part.size))})]},index))})]})}function webAddress(value){if(typeof value!==`string`)return void 0;try{const url=new URL(value);return url.protocol===`https:`||url.protocol===`http:`?url.href:void 0}catch{return}}const one=(value,names,fallback)=>typeof value===`string`&&names.includes(value)?value:fallback;const gapOf=(value,fallback)=>Math.min(Math.max(num(value)??fallback,0),12)*4;const ALIGN={start:`flex-start`,center:`center`,end:`flex-end`,stretch:`stretch`,between:`space-between`};const alignOf=(value,fallback)=>ALIGN[one(value,Object.keys(ALIGN),fallback)];const TONES=[`ink`,`muted`,`faint`,`info`,`success`,`warning`,`danger`,`neutral`];const toneOf=(value,fallback)=>Card_module_css_default[`tone-${one(value,TONES,fallback)}`];function rich(text){return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/u).map((part,index)=>{if(part.length>4&&part.startsWith(`**`)&&part.endsWith(`**`))return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`strong`,{children:part.slice(2,-2)},index);if(part.length>2&&part.startsWith("`")&&part.endsWith("`"))return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`code`,{className:Card_module_css_default.code,children:part.slice(1,-1)},index);return part})}function Item({value,path,card}){if(value===void 0||value===null)return null;if(isBinding(value))return shown(card.state[value.$binding]);if(!isComponent(value))return typeof value===`object`?null:rich(shown(value));const View=Object.hasOwn(VIEWS,value.type)?VIEWS[value.type]:void 0;return View===void 0?null:/* @__PURE__ */ (0,react_jsx_runtime.jsx)(View,{props:value.props,path:`${path}/props`,card})}function Children({props,path,card}){return list(props.children).map((child,index)=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Item,{value:child,path:`${path}/children/${index}`,card},index))}function useBound(value,card){if(value===void 0||!isBinding(value))return[value,void 0];const name=value.$binding;return[card.state[name],card.waiting?void 0:next=>{card.set(name,next)}]}function Slider({props,card}){const id=(0,react.useId)();const[value,change]=useBound(props.value,card);const min=num(props.min)??0;const max=Math.max(num(props.max)??100,min);const step=num(props.step);const now=Math.min(Math.max(num(value)??min,min),max);const unit=str(props.unit);const text=/^[$€£¥]$/u.test(unit)?`${unit}${shown(now)}`:`${shown(now)}${unit===``||unit===`%`?unit:` ${unit}`}`;return/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`div`,{className:Card_module_css_default.field,children:[/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`label`,{className:Card_module_css_default.fieldLabel,htmlFor:id,children:[/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`span`,{children:str(props.label)}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`output`,{className:Card_module_css_default.number,children:text})]}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`input`,{id,className:Card_module_css_default.slider,type:`range`,min,max,step:step!==void 0&&step>0?step:`any`,value:now,disabled:change===void 0,"aria-label":str(props.label)||card.t(`valueLabel`),"aria-valuetext":text,onChange:event=>{change?.(Number(event.target.value))}})]})}function optionsOf(value){const options=list(value).slice(0,200).flatMap(item=>{if(typeof item===`string`||typeof item===`number`)return[{value:String(item),label:String(item)}];if(item===null||typeof item!==`object`||Array.isArray(item))return[];const chosen=str(item.value);return chosen===``?[]:[{value:chosen,label:str(item.label)||chosen}]});return[...new Map(options.map(option=>[option.value,option])).values()]}function SegmentedControl({props,card}){const name=(0,react.useId)();const[value,change]=useBound(props.value,card);return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{className:Card_module_css_default.segments,role:`radiogroup`,children:optionsOf(props.options).map(option=>/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`label`,{className:Card_module_css_default.segment,children:[/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`input`,{type:`radio`,name,checked:str(value)===option.value,disabled:change===void 0,onChange:()=>{change?.(option.value)}}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`span`,{children:option.label})]},option.value))})}function Select({props,card}){const id=(0,react.useId)();const[value,change]=useBound(props.value,card);const options=optionsOf(props.options);const now=str(value);return/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`div`,{className:Card_module_css_default.field,children:[str(props.label)!==``&&/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`label`,{className:Card_module_css_default.fieldLabel,htmlFor:id,children:str(props.label)}),/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`select`,{id,className:Card_module_css_default.select,value:now,disabled:change===void 0,onChange:event=>{change?.(event.target.value)},children:[!options.some(option=>option.value===now)&&/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`option`,{value:now,disabled:true,children:str(props.placeholder)||card.t(`choose`)}),options.map(option=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`option`,{value:option.value,children:option.label},option.value))]})]})}function InputView({props,card}){const id=(0,react.useId)();const[value,change]=useBound(props.value,card);const numeric=props.type===`number`;const outside=shown(value,false);const[typed,setTyped]=(0,react.useState)(outside);(0,react.useEffect)(()=>{setTyped(last=>numeric&&last!==``&&Number(last)===Number(outside)?last:outside)},[outside,numeric]);return/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`div`,{className:Card_module_css_default.field,children:[str(props.label)!==``&&/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`label`,{className:Card_module_css_default.fieldLabel,htmlFor:id,children:str(props.label)}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Input,{id,value:typed,inputMode:numeric?`decimal`:`text`,placeholder:str(props.placeholder),disabled:change===void 0,maxLength:1e3,onChange:event=>{const text=event.target.value;setTyped(text);if(!numeric)change?.(text);else if(text.trim()!==``&&Number.isFinite(Number(text)))change?.(Number(text))}})]})}function CheckboxView({props,card}){const[value,change]=useBound(props.checked,card);return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Checkbox,{checked:value===true,label:str(props.label),disabled:change===void 0,onChange:next=>{change?.(next)}})}function ButtonView({props,path,card}){const label=str(props.label);const action=props.action!==void 0&&isAction(props.action)?props.action:void 0;const leads=(action?.actions.flatMap(step=>step!==null&&typeof step===`object`&&!Array.isArray(step)&&step.action===`OpenUrl`?webAddress(list(step.args)[0])??[]:[]))?.join(`
`)??``;return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Tooltip,{label:leads,disabled:leads===``,side:`top`,portal:true,children:/* @__PURE__ */ (0,react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Button,{size:`sm`,variant:one(props.variant,[`solid`,`outline`,`soft`,`ghost`],`outline`)===`solid`?`primary`:`outline`,disabled:card.waiting||props.disabled===true||label===``,"aria-description":leads||void 0,onClick:()=>{card.click(action===void 0?null:`${path}/action`,label)},children:label})})}function Table({props,path,card}){const columns=list(props.columns).slice(0,20);const rows=list(props.rows);const drawn=rows.slice(0,200).map(row=>list(row).slice(0,columns.length));const numeric=columns.map((_,column)=>drawn.length>0&&drawn.every(row=>row[column]===null||row[column]===void 0||typeof row[column]===`number`));return/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`div`,{className:Card_module_css_default.scroll,children:[/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`table`,{className:Card_module_css_default.table,children:[/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`thead`,{children:/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`tr`,{children:columns.map((column,index)=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`th`,{scope:`col`,className:numeric[index]?Card_module_css_default.number:void 0,children:shown(column)},index))})}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`tbody`,{children:drawn.map((row,index)=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`tr`,{children:columns.map((_,column)=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`td`,{className:numeric[column]?Card_module_css_default.number:void 0,children:/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Item,{value:row[column],path:`${path}/rows/${index}/${column}`,card})},column))},index))})]}),rows.length>drawn.length&&/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`p`,{className:Card_module_css_default.caption,children:card.t(`moreRows`,{count:rows.length-drawn.length})})]})}function Link({props,card}){const url=webAddress(props.url);const text=str(props.text);if(url===void 0)return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`span`,{children:text});return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.Tooltip,{label:url,side:`top`,portal:true,children:/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`a`,{className:Card_module_css_default.link,href:url,"aria-description":url,target:`_blank`,rel:`noopener noreferrer`,onClick:event=>{event.preventDefault();card.open(url)},children:text||url})})}const VIEWS={Col:view=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{className:Card_module_css_default.col,style:{gap:gapOf(view.props.gap,3),alignItems:alignOf(view.props.align,`stretch`)},children:/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Children,{...view})}),Row:view=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{className:Card_module_css_default.row,style:{gap:gapOf(view.props.gap,2),alignItems:alignOf(view.props.align,`center`),justifyContent:alignOf(view.props.justify,`start`)},children:/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Children,{...view})}),Grid:view=>{const columns=Math.min(Math.max(Math.round(num(view.props.columns)??2),1),12);return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{className:Card_module_css_default.grid,style:{"gap":gapOf(view.props.gap,3),"--bundsh-genui-columns":columns},children:/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Children,{...view})})},Card:view=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{className:view.props.variant===`soft`?Card_module_css_default.soft:Card_module_css_default.panel,style:{gap:gapOf(view.props.gap,3)},children:/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Children,{...view})}),Divider:()=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`hr`,{className:Card_module_css_default.divider}),Title:({props})=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{role:`heading`,"aria-level":4,className:`${Card_module_css_default[`title-${one(props.size,[`sm`,`md`,`lg`,`xl`,`2xl`,`3xl`],`md`)}`]} ${toneOf(props.color,`ink`)}`,children:rich(shown(props.text))}),Text:({props,path,card})=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{className:`${Card_module_css_default[`text-${one(props.size,[`xs`,`sm`,`md`,`lg`],`md`)}`]} ${toneOf(props.color,`ink`)}`,style:{fontWeight:{medium:500,semibold:600}[one(props.weight,[`medium`,`semibold`],``)],fontStyle:props.italic===true?`italic`:void 0,textDecoration:props.lineThrough===true?`line-through`:void 0},children:Array.isArray(props.text)?props.text.map((item,index)=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Item,{value:item,path:`${path}/text/${index}`,card},index)):rich(shown(props.text))}),Caption:({props})=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{className:`${Card_module_css_default.caption} ${toneOf(props.color,`muted`)}`,children:rich(shown(props.text))}),Badge:({props})=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`span`,{className:`${Card_module_css_default.badge} ${toneOf(props.color,`neutral`)}`,children:shown(props.text)}),List:({props})=>{const items=list(props.items).slice(0,200).map((item,index)=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`li`,{children:rich(shown(item))},index));if(props.marker===`number`)return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`ol`,{className:Card_module_css_default.list,children:items});return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`ul`,{className:Card_module_css_default.list,style:props.marker===`none`?{listStyle:`none`,paddingInlineStart:0}:void 0,children:items})},Link,Table,Chart:view=>/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Chart,{props:view.props,t:view.card.t}),Slider,SegmentedControl,Select,Checkbox:CheckboxView,Input:InputView,Button:ButtonView};function Draw({root,card}){return/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Item,{value:root,path:``,card})}const remembered=/* @__PURE__ */ new Map;const MAX_REMEMBERED=200;function remember(key,state){remembered.delete(key);remembered.set(key,state);if(remembered.size>MAX_REMEMBERED)remembered.delete(remembered.keys().next().value)}function CardFence({code,streaming,children,sessionId,evaluator,draft,t}){const{openExternalLink}=(0,_deepseek_ai_dsh_client_ui_primitives_client.useMarkdownDelegate)();const tr=(0,react.useMemo)(()=>t??((key,params)=>{let text=en[key]??key;if(params!==void 0)for(const[name,value]of Object.entries(params))text=text.replaceAll(`{${name}}`,()=>String(value));return text}),[t]);const key=`${sessionId}\n${code}`;const[reply,setReply]=(0,react.useState)(null);const[failed,setFailed]=(0,react.useState)(false);const[showSource,setShowSource]=(0,react.useState)(false);const[notice,setNotice]=(0,react.useState)(``);const[state,setState]=(0,react.useState)(()=>remembered.get(key)??{});const latest=(0,react.useRef)({code,streaming,state});latest.current={code,streaming,state};const mounted=(0,react.useRef)(true);const busy=(0,react.useRef)(false);const again=(0,react.useRef)(false);const pendingClicks=(0,react.useRef)([]);const ask=async click=>{if(latest.current.code.length>32768)return;if(busy.current){if(click!==void 0)pendingClicks.current.push(click);else again.current=true;return}busy.current=true;const{code:source,streaming:more,state:changed}=latest.current;try{const next=await evaluator.evaluate({source,final:!more,state:changed,...click===void 0?{}:{click}});if(!mounted.current)return;setReply(last=>next.root===null&&more?last:next);setFailed(false);if(click!==void 0){latest.current.state=next.state;setState(next.state);remember(`${sessionId}\n${source}`,next.state);for(const address of next.opens??[])open(address);if(next.says!==void 0)setNotice(draft(next.says)?``:tr(`busyMessageBox`))}}catch(error){if(!mounted.current)return;console.warn(`bundsh-genui: cannot draw a card`,error);if(!more)setFailed(true)}finally{busy.current=false;if(mounted.current){const nextClick=pendingClicks.current.shift();if(nextClick!==void 0)ask(nextClick);else if(again.current){again.current=false;ask()}}}};const open=address=>{const url=webAddress(address);if(url===void 0)return;if(openExternalLink===void 0)window.open(url,`_blank`,`noopener,noreferrer`);else openExternalLink(url)};(0,react.useEffect)(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);(0,react.useEffect)(()=>{ask()},[code,streaming]);const set=(name,value)=>{const next={...latest.current.state,[name]:value};latest.current.state=next;setState(next);remember(key,next);ask()};const root=reply?.root??null;if(failed||code.length>32768||!streaming&&reply!==null&&root===null)return/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment,{children:[children,/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Problem,{text:tr(`notDrawn`),repair:reply?.repair,draft,t:tr})]});return/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`figure`,{className:Card_module_css_default.card,"aria-label":tr(`cardLabel`),children:[/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`figcaption`,{className:Card_module_css_default.bar,children:[/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`span`,{children:tr(`cardLabel`)}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`button`,{type:`button`,className:Card_module_css_default.source,"aria-expanded":showSource,onClick:()=>{setShowSource(!showSource)},children:showSource?tr(`hideSource`):tr(`source`)})]}),/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`div`,{className:Card_module_css_default.body,children:root===null?/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`span`,{className:Card_module_css_default.caption,children:tr(`drawing`)}):/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Draw,{root,card:{state:{...reply.state,...state},waiting:streaming,set,open,click:(pointer,label)=>{setNotice(``);ask({pointer,label})},t:tr}})}),notice!==``&&/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`p`,{role:`status`,className:Card_module_css_default.problem,children:notice}),!streaming&&reply?.repair!==void 0&&/* @__PURE__ */ (0,react_jsx_runtime.jsx)(Problem,{text:tr(`partsMissing`),repair:reply.repair,draft,t:tr}),showSource&&children]})}function Problem({text,repair,draft,t}){return/* @__PURE__ */ (0,react_jsx_runtime.jsxs)(`p`,{className:Card_module_css_default.problem,children:[text,repair!==void 0&&/* @__PURE__ */ (0,react_jsx_runtime.jsx)(`button`,{type:`button`,className:Card_module_css_default.source,onClick:()=>{draft([repair])},children:t(`askRepair`)})]})}const TIMEOUT_MS=1e3;const START_TIMEOUT_MS=2e4;var Evaluator=class{#worker;#module;#queue=Promise.resolve();#stopped=false;#abortInFlight;#load;#create;#timeout;constructor(load,create,timeout=TIMEOUT_MS){this.#load=load;this.#create=create;this.#timeout=timeout}evaluate(request){const result=this.#queue.then(async()=>{if(this.#stopped)throw new Error(`The plugin is off.`);const starting=this.#worker??=this.#start();let worker;try{worker=await starting}catch(error){this.#worker=void 0;throw error}if(this.#stopped){worker.terminate();this.#worker=void 0;throw new Error(`The plugin is off.`)}try{return await this.#send(worker,request,this.#timeout)}catch(error){worker.terminate();this.#worker=void 0;throw error}});this.#queue=result.catch(()=>{});return result}stop(){this.#stopped=true;this.#abortInFlight?.(/* @__PURE__ */ new Error(`The plugin is off.`));this.#abortInFlight=void 0;this.#worker?.then(worker=>{worker.terminate()},()=>{});this.#worker=void 0}async#start(){this.#module??=this.#load();let module;try{module=await this.#module}catch(error){this.#module=void 0;throw error}if(this.#stopped)throw new Error(`The plugin is off.`);const worker=this.#create();try{await this.#send(worker,module,START_TIMEOUT_MS)}catch(error){worker.terminate();throw error}return worker}#send(worker,message,timeout){return new Promise((resolve,reject)=>{let settled=false;const cleanup=()=>{clearTimeout(timer);worker.onmessage=null;worker.onerror=null;if(`onmessageerror`in worker)worker.onmessageerror=null;if(this.#abortInFlight===fail)this.#abortInFlight=void 0};const fail=error=>{if(settled)return;settled=true;cleanup();reject(error)};const timer=setTimeout(()=>{fail(/* @__PURE__ */ new Error(`The card took too long.`))},timeout);this.#abortInFlight=fail;worker.onmessage=({data})=>{if(settled)return;settled=true;cleanup();if(data.error===void 0)resolve(data.reply);else reject(new Error(data.error))};worker.onerror=event=>{fail(new Error(event.message))};worker.onmessageerror=()=>{fail(/* @__PURE__ */ new Error(`The card returned an unreadable reply.`))};try{worker.postMessage(message)}catch(error){fail(error instanceof Error?error:new Error(String(error)))}})}};const JOINING=String.raw`\p{scx=Arab}\p{scx=Syrc}\p{scx=Deva}\p{scx=Beng}\p{scx=Guru}\p{scx=Gujr}\p{scx=Orya}\p{scx=Taml}\p{scx=Telu}\p{scx=Knda}\p{scx=Mlym}\p{scx=Sinh}`;const PICTURE=String.raw`\p{Extended_Pictographic}(?:[\uFE0E\uFE0F]|\p{Emoji_Modifier})?`;const NEEDED=[...[`gbeng`,`gbsct`,`gbwls`].map(name=>`\u{1F3F4}${[...name].map(letter=>String.fromCodePoint(917504+letter.charCodeAt(0))).join(``)}\u{E007F}`),String.raw`${PICTURE}(?:\u200D${PICTURE})*`,String.raw`[0-9#*]\uFE0F\u20E3`,String.raw`(?=[\p{L}\p{M}])[${JOINING}]\u200C(?=\p{L})(?=[${JOINING}])`,String.raw`(?=\p{M})[${JOINING}]\u200D(?=\p{L})(?=[${JOINING}])`].join(`|`);const HIDDEN=new RegExp(String.raw`(${NEEDED})|(?![\n\t])[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]`,`gu`);const visible=text=>text.replace(/\r\n?|[\u0085\u2028\u2029]/gu,`
`).replace(HIDDEN,(_match,needed)=>needed??``);const inject=[`slots`,`sessions`,`locale`];function apply(ctx){const t=localeOf(ctx);const evaluator=new Evaluator(async()=>{const response=await fetch(WASM_ROUTE,{credentials:`same-origin`});if(!response.ok)throw new Error(`${WASM_ROUTE} answered ${response.status}`);return WebAssembly.compile(await response.arrayBuffer())},()=>{const url=URL.createObjectURL(new Blob([_bundsh_worker_default],{type:`text/javascript`}));const worker=new Worker(url);setTimeout(()=>{URL.revokeObjectURL(url)},1e4);return worker});ctx.effect(()=>()=>{evaluator.stop()},`bundsh-genui: worker`);ctx.slots.inject(`conversation.chat.markdown.fence`,()=>ctx.slots.register({name:`conversation.chat.markdown.fence`,key:`ui`,id:`bundsh-genui`,locale:NS,inject:sessionId=>({sessionId,evaluator,t,draft:messages=>{const text=messages.map(visible).filter(message=>message.trim()!==``).join(`

`);if(text===``)return true;const scope=ctx.sessions.scope(sessionId);const binding=ctx.sessions.binding(sessionId);const conversation=scope?.get(`conversation`);if(scope===void 0||binding===void 0||conversation===void 0)return false;if(conversation.input.requestDraftInitialization(binding,{prompt:text,whenDraftExists:`append`})!==`applied`)return false;conversation.input.for(scope).focus();return true}})},CardFence))}exports.apply=apply;exports.inject=inject;return module.exports},meta:()=>({stylesheets:{"src/client/Card.module.css":{text:context=>`.bundsh-genui-Card_card{--bundsh-genui-1:#257de0;--bundsh-genui-2:#f47230;--bundsh-genui-3:#00b894;--bundsh-genui-4:#f2a600;--bundsh-genui-5:#ee7fac;--bundsh-genui-6:#008a17;--bundsh-genui-7:#6a4ce2;--bundsh-genui-8:#ec4647;contain:content;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:12px;margin:12px 0;font-size:14px;line-height:1.5;position:relative;overflow:hidden}body[data-ds-dark-theme] .bundsh-genui-Card_card{--bundsh-genui-1:#338ced;--bundsh-genui-2:#e76624;--bundsh-genui-3:#00a888;--bundsh-genui-4:#d28e05;--bundsh-genui-5:#e24d8b;--bundsh-genui-6:#0aac23;--bundsh-genui-7:#9887ef;--bundsh-genui-8:#eb6263}.bundsh-genui-Card_bar{border-bottom:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-tertiary);justify-content:space-between;gap:12px;padding:6px 14px;font-size:12px;display:flex}.bundsh-genui-Card_source{color:var(--dsw-alias-link);font:inherit;cursor:pointer;background:0 0;border:0;padding:0}.bundsh-genui-Card_source:hover{text-decoration:underline}.bundsh-genui-Card_source:focus-visible,.bundsh-genui-Card_link:focus-visible,.bundsh-genui-Card_select:focus-visible,.bundsh-genui-Card_slider:focus-visible{outline:2px solid var(--dsw-alias-link);outline-offset:2px;border-radius:4px}.bundsh-genui-Card_body{overflow-wrap:anywhere;padding:14px;overflow-x:auto}.bundsh-genui-Card_problem{color:var(--dsw-alias-label-secondary);flex-wrap:wrap;gap:8px;margin:0;padding:8px 14px;font-size:12px;display:flex}.bundsh-genui-Card_col{flex-direction:column;min-width:0;display:flex}.bundsh-genui-Card_row{flex-wrap:wrap;min-width:0;display:flex}.bundsh-genui-Card_grid{grid-template-columns:repeat(var(--bundsh-genui-columns), minmax(0, 1fr));display:grid}.bundsh-genui-Card_panel,.bundsh-genui-Card_soft{border-radius:10px;flex-direction:column;min-width:0;padding:14px;display:flex}.bundsh-genui-Card_panel{border:1px solid var(--dsw-alias-border-l2)}.bundsh-genui-Card_soft{background:var(--dsw-alias-bg-module-platform)}.bundsh-genui-Card_body>.bundsh-genui-Card_col>.bundsh-genui-Card_panel:only-child,.bundsh-genui-Card_body>.bundsh-genui-Card_panel{border:0;padding:0}.bundsh-genui-Card_card .bundsh-genui-Card_divider{border:0;border-top:1px solid var(--dsw-alias-border-l2);width:100%;height:0;margin:0}@media (width<=560px){.bundsh-genui-Card_grid{grid-template-columns:repeat(min(var(--bundsh-genui-columns), 2), minmax(0, 1fr))}}.bundsh-genui-Card_title-sm{font-size:14px;font-weight:600}.bundsh-genui-Card_title-md{font-size:16px;font-weight:600}.bundsh-genui-Card_title-lg{font-size:18px;font-weight:600}.bundsh-genui-Card_title-xl{font-size:22px;font-weight:600;line-height:1.3}.bundsh-genui-Card_title-2xl{font-size:28px;font-weight:600;line-height:1.2}.bundsh-genui-Card_title-3xl{font-size:36px;font-weight:600;line-height:1.15}.bundsh-genui-Card_text-xs{font-size:12px}.bundsh-genui-Card_text-sm{font-size:13px}.bundsh-genui-Card_text-md{font-size:14px}.bundsh-genui-Card_text-lg{font-size:16px}.bundsh-genui-Card_caption{color:var(--dsw-alias-label-secondary);font-size:12px}.bundsh-genui-Card_code{background:var(--dsw-alias-markdown-inline-code);border-radius:4px;padding:1px 4px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.9em}.bundsh-genui-Card_link{color:var(--dsw-alias-link)}.bundsh-genui-Card_list{margin:0;padding-inline-start:20px}.bundsh-genui-Card_tone-ink{color:var(--dsw-alias-label-primary)}.bundsh-genui-Card_tone-muted,.bundsh-genui-Card_tone-neutral{color:var(--dsw-alias-label-secondary)}.bundsh-genui-Card_tone-faint{color:var(--dsw-alias-label-tertiary)}.bundsh-genui-Card_tone-info{color:var(--dsw-alias-link)}.bundsh-genui-Card_tone-success{color:color-mix(in srgb, var(--dsw-alias-state-success-primary) 60%, var(--dsw-alias-label-primary))}.bundsh-genui-Card_tone-warning{color:color-mix(in srgb, var(--dsw-alias-state-warn-label) 70%, var(--dsw-alias-label-primary))}.bundsh-genui-Card_tone-danger{color:var(--dsw-alias-state-error-primary)}.bundsh-genui-Card_badge{background:color-mix(in srgb, currentColor 12%, transparent);white-space:nowrap;border-radius:999px;padding:1px 8px;font-size:12px;font-weight:500;display:inline-block}.bundsh-genui-Card_field{flex-direction:column;gap:4px;min-width:0;display:flex}.bundsh-genui-Card_row>.bundsh-genui-Card_field{flex:160px}.bundsh-genui-Card_fieldLabel{color:var(--dsw-alias-label-secondary);justify-content:space-between;gap:12px;font-size:13px;display:flex}.bundsh-genui-Card_slider{width:100%;accent-color:var(--bundsh-genui-1);margin:4px 0}.bundsh-genui-Card_select{border:1px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1);height:36px;color:inherit;font:inherit;border-radius:10px;padding:0 10px}.bundsh-genui-Card_segments{background:var(--dsw-alias-interactive-bg-hover);border-radius:9px;flex-wrap:wrap;gap:2px;padding:2px;display:inline-flex}.bundsh-genui-Card_col>.bundsh-genui-Card_segments,.bundsh-genui-Card_panel>.bundsh-genui-Card_segments,.bundsh-genui-Card_soft>.bundsh-genui-Card_segments,.bundsh-genui-Card_col>button,.bundsh-genui-Card_panel>button,.bundsh-genui-Card_soft>button,.bundsh-genui-Card_col>.bundsh-genui-Card_badge,.bundsh-genui-Card_panel>.bundsh-genui-Card_badge,.bundsh-genui-Card_soft>.bundsh-genui-Card_badge{align-self:flex-start}.bundsh-genui-Card_segment{cursor:pointer;position:relative}.bundsh-genui-Card_segment input{opacity:0;cursor:inherit;margin:0;position:absolute;inset:0}.bundsh-genui-Card_segment span{color:var(--dsw-alias-label-secondary);border-radius:7px;padding:4px 12px;font-size:13px;display:block}.bundsh-genui-Card_segment input:checked+span{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 0 0 1px var(--dsw-alias-border-l4);font-weight:500}.bundsh-genui-Card_segment input:focus-visible+span{outline:2px solid var(--dsw-alias-link)}.bundsh-genui-Card_scroll{overflow-x:auto}.bundsh-genui-Card_table{border-collapse:collapse;width:100%;font-size:13px}.bundsh-genui-Card_table th,.bundsh-genui-Card_table td{border-bottom:1px solid var(--dsw-alias-border-l1);text-align:start;vertical-align:top;padding:7px 10px}.bundsh-genui-Card_table th{color:var(--dsw-alias-label-secondary);font-weight:500}.bundsh-genui-Card_table tr:last-child td{border-bottom:0}.bundsh-genui-Card_table .bundsh-genui-Card_number{text-align:end}.bundsh-genui-Card_number{font-variant-numeric:tabular-nums}.bundsh-genui-Card_chart{width:100%;max-width:680px}.bundsh-genui-Card_plot{position:relative}.bundsh-genui-Card_plot svg{width:100%;height:auto;display:block}.bundsh-genui-Card_chart text{fill:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;font-size:11px}.bundsh-genui-Card_gridline{stroke:var(--dsw-alias-border-l1);stroke-width:1px}.bundsh-genui-Card_axis{stroke:var(--dsw-alias-border-l4);stroke-width:1px}.bundsh-genui-Card_dot{stroke:var(--dsw-alias-bg-layer-1);stroke-width:2px}.bundsh-genui-Card_target{fill:#0000}.bundsh-genui-Card_target:hover{fill:var(--dsw-alias-interactive-bg-hover)}.bundsh-genui-Card_legend{color:var(--dsw-alias-label-secondary);flex-wrap:wrap;gap:4px 14px;margin-bottom:8px;font-size:12px;display:flex}.bundsh-genui-Card_key{border-radius:2px;width:9px;height:9px;margin-inline-end:6px;display:inline-block}.bundsh-genui-Card_sign{vertical-align:-2px;margin-inline-end:6px}.bundsh-genui-Card_data{min-height:24px;margin-top:4px;font-size:12px}.bundsh-genui-Card_tip{background:var(--dsw-alias-tooltip-bg);max-width:220px;color:var(--dsw-alias-tooltip-label);pointer-events:none;border-radius:8px;flex-direction:column;padding:6px 10px;font-size:12px;display:flex;position:absolute}.bundsh-genui-Card_pie{flex-wrap:wrap;align-items:center;gap:20px;display:flex}.bundsh-genui-Card_pie svg{width:150px}.bundsh-genui-Card_parts{flex-direction:column;flex:180px;gap:4px;font-size:13px;display:flex}.bundsh-genui-Card_parts>span{align-items:baseline;gap:2px;display:flex}.bundsh-genui-Card_parts b{font-variant-numeric:tabular-nums;margin-inline-start:auto;padding-inline-start:12px;font-weight:500}.bundsh-genui-Card_hidden{clip-path:inset(50%);white-space:nowrap;width:1px;height:1px;position:absolute;overflow:hidden}@media (forced-colors:active){.bundsh-genui-Card_key{forced-color-adjust:none}.bundsh-genui-Card_segment input:checked+span{outline:2px solid highlight}}`}}})});