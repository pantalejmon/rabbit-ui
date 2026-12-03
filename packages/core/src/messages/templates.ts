import { emptyDraft, type HeaderRow, type MessageDraft, type PayloadFormat } from './draft.js';

/** A saved publisher form. Custom variables fill `{{name}}` placeholders. */
export interface MessageTemplate {
  name: string;
  draft: MessageDraft;
  variables: Record<string, string>;
}

/** Shape of an exported template file; `version` changes when the shape does. */
export interface TemplateFile {
  version: typeof TEMPLATE_FILE_VERSION;
  templates: MessageTemplate[];
}

export const TEMPLATE_FILE_VERSION = 1;

/** Variables every template can use without defining them. */
export const BUILTIN_VARIABLES = ['uuid', 'now', 'seq'] as const;

/** Values for one rendered message. `uuid` is a function so every use gets a new id. */
export interface RenderContext {
  /** 1-based position of the message in a batch. */
  seq: number;
  now: Date;
  uuid: () => string;
  variables: Readonly<Record<string, string>>;
}

const PLACEHOLDER = /\{\{\s*([A-Za-z_][\w.-]*)\s*\}\}/g;

/** Names used as `{{name}}` in the text, in order of first use. */
export function placeholders(text: string): string[] {
  return [...new Set(Array.from(text.matchAll(PLACEHOLDER), (m) => m[1]!))];
}

function builtin(name: string, ctx: RenderContext): string | undefined {
  switch (name) {
    case 'uuid':
      return ctx.uuid();
    case 'now':
      return ctx.now.toISOString();
    case 'seq':
      return String(ctx.seq);
    default:
      return undefined;
  }
}

/** Replaces placeholders; custom variables win over built-ins, unknown ones stay as written. */
export function renderText(text: string, ctx: RenderContext): string {
  return text.replace(
    PLACEHOLDER,
    (whole, name: string) => ctx.variables[name] ?? builtin(name, ctx) ?? whole,
  );
}

/** The fields placeholders are allowed in. */
function templatedTexts(draft: MessageDraft): string[] {
  const p = draft.properties;
  return [
    draft.routingKey,
    draft.payload,
    p.messageId,
    p.correlationId,
    p.type,
    ...draft.headers.map((h) => h.value),
  ];
}

/** Placeholders that are neither built in nor defined – publishing would send them literally. */
export function unknownPlaceholders(
  draft: MessageDraft,
  variables: Record<string, string>,
): string[] {
  const known = new Set<string>([...BUILTIN_VARIABLES, ...Object.keys(variables)]);
  return [...new Set(templatedTexts(draft).flatMap(placeholders))].filter((n) => !known.has(n));
}

/** The draft with every placeholder filled for one message. */
export function renderDraft(draft: MessageDraft, ctx: RenderContext): MessageDraft {
  const r = (text: string) => renderText(text, ctx);
  return {
    ...draft,
    routingKey: r(draft.routingKey),
    payload: r(draft.payload),
    properties: {
      ...draft.properties,
      messageId: r(draft.properties.messageId),
      correlationId: r(draft.properties.correlationId),
      type: r(draft.properties.type),
    },
    headers: draft.headers.map((h) => ({ ...h, value: r(h.value) })),
  };
}

// ------------------------------------------------------------------ file import

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
const PAYLOAD_FORMATS: readonly PayloadFormat[] = ['json', 'text', 'base64'];
const HEADER_TYPES: readonly HeaderRow['type'][] = ['string', 'number', 'boolean'];

function parseHeaders(value: unknown): HeaderRow[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(isRecord).map((h) => ({
    key: str(h.key, ''),
    type: HEADER_TYPES.find((t) => t === h.type) ?? 'string',
    value: str(h.value, ''),
  }));
}

/** Reads one draft from untrusted JSON; missing or mistyped fields fall back to the defaults. */
function parseDraft(value: Record<string, unknown>): MessageDraft {
  const base = emptyDraft();
  const props = isRecord(value.properties) ? value.properties : {};
  const text = (key: keyof typeof base.properties) => str(props[key], String(base.properties[key]));
  return {
    exchange: str(value.exchange, base.exchange),
    routingKey: str(value.routingKey, base.routingKey),
    properties: {
      contentType: text('contentType'),
      contentEncoding: text('contentEncoding'),
      persistent: typeof props.persistent === 'boolean' ? props.persistent : true,
      priority: text('priority'),
      correlationId: text('correlationId'),
      replyTo: text('replyTo'),
      expiration: text('expiration'),
      messageId: text('messageId'),
      type: text('type'),
      appId: text('appId'),
      userId: text('userId'),
      timestamp: props.timestamp === true,
    },
    headers: parseHeaders(value.headers),
    payload: str(value.payload, base.payload),
    payloadFormat: PAYLOAD_FORMATS.find((f) => f === value.payloadFormat) ?? base.payloadFormat,
  };
}

/** Templates from an exported file. Entries without a name or draft are reported, not imported. */
export function parseTemplateFile(json: unknown): {
  templates: MessageTemplate[];
  errors: string[];
} {
  if (!isRecord(json) || !Array.isArray(json.templates)) {
    return { templates: [], errors: ['Not a rabbit-ui template file (no "templates" list)'] };
  }
  if (json.version !== TEMPLATE_FILE_VERSION) {
    return {
      templates: [],
      errors: [`Unsupported template file version ${String(json.version)}`],
    };
  }
  const templates: MessageTemplate[] = [];
  const errors: string[] = [];
  json.templates.forEach((t: unknown, i: number) => {
    if (!isRecord(t) || typeof t.name !== 'string' || !t.name.trim() || !isRecord(t.draft)) {
      errors.push(`Entry ${i + 1} has no name or no message`);
      return;
    }
    const variables = isRecord(t.variables)
      ? Object.fromEntries(
          Object.entries(t.variables).filter(
            (e): e is [string, string] => typeof e[1] === 'string',
          ),
        )
      : {};
    templates.push({ name: t.name.trim(), draft: parseDraft(t.draft), variables });
  });
  return { templates, errors };
}

export function templateFile(templates: readonly MessageTemplate[]): TemplateFile {
  return { version: TEMPLATE_FILE_VERSION, templates: [...templates] };
}

export interface BatchOptions {
  count: number;
  variables: Readonly<Record<string, string>>;
  now: Date;
  uuid: () => string;
}

/** `count` rendered copies of the draft, `{{seq}}` running from 1. */
export function renderBatch(draft: MessageDraft, options: BatchOptions): MessageDraft[] {
  return Array.from({ length: options.count }, (_, i) =>
    renderDraft(draft, {
      seq: i + 1,
      now: options.now,
      uuid: options.uuid,
      variables: options.variables,
    }),
  );
}
