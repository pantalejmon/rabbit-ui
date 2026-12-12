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
  return [...new Set(Array.from(text.matchAll(PLACEHOLDER), (match) => match[1]!))];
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
  const properties = draft.properties;
  return [
    draft.routingKey,
    draft.payload,
    properties.messageId,
    properties.correlationId,
    properties.type,
    ...draft.headers.map((header) => header.value),
  ];
}

/** Placeholders that are neither built in nor defined – publishing would send them literally. */
export function unknownPlaceholders(
  draft: MessageDraft,
  variables: Record<string, string>,
): string[] {
  const known = new Set<string>([...BUILTIN_VARIABLES, ...Object.keys(variables)]);
  return [...new Set(templatedTexts(draft).flatMap(placeholders))].filter(
    (name) => !known.has(name),
  );
}

/** The draft with every placeholder filled for one message. */
export function renderDraft(draft: MessageDraft, ctx: RenderContext): MessageDraft {
  const render = (text: string) => renderText(text, ctx);
  return {
    ...draft,
    routingKey: render(draft.routingKey),
    payload: render(draft.payload),
    properties: {
      ...draft.properties,
      messageId: render(draft.properties.messageId),
      correlationId: render(draft.properties.correlationId),
      type: render(draft.properties.type),
    },
    headers: draft.headers.map((header) => ({ ...header, value: render(header.value) })),
  };
}

// ------------------------------------------------------------------ file import

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback);
const PAYLOAD_FORMATS: readonly PayloadFormat[] = ['json', 'text', 'base64'];
const HEADER_TYPES: readonly HeaderRow['type'][] = ['string', 'number', 'boolean'];

function parseHeaders(value: unknown): HeaderRow[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(isRecord).map((header) => ({
    key: str(header.key, ''),
    type: HEADER_TYPES.find((headerType) => headerType === header.type) ?? 'string',
    value: str(header.value, ''),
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
    payloadFormat:
      PAYLOAD_FORMATS.find((payloadFormat) => payloadFormat === value.payloadFormat) ??
      base.payloadFormat,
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
  json.templates.forEach((template: unknown, index: number) => {
    if (
      !isRecord(template) ||
      typeof template.name !== 'string' ||
      !template.name.trim() ||
      !isRecord(template.draft)
    ) {
      errors.push(`Entry ${index + 1} has no name or no message`);
      return;
    }
    const variables = isRecord(template.variables)
      ? Object.fromEntries(
          Object.entries(template.variables).filter(
            (variable): variable is [string, string] => typeof variable[1] === 'string',
          ),
        )
      : {};
    templates.push({ name: template.name.trim(), draft: parseDraft(template.draft), variables });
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
  return Array.from({ length: options.count }, (_, index) =>
    renderDraft(draft, {
      seq: index + 1,
      now: options.now,
      uuid: options.uuid,
      variables: options.variables,
    }),
  );
}
