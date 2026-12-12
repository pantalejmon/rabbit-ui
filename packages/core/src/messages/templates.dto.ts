import type { MessageDraft } from './draft.dto.js';
import type { TEMPLATE_FILE_VERSION } from './templates.logic.js';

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

/** Values for one rendered message. `uuid` is a function so every use gets a new id. */
export interface RenderContext {
  /** 1-based position of the message in a batch. */
  seq: number;
  now: Date;
  uuid: () => string;
  variables: Readonly<Record<string, string>>;
}

export interface BatchOptions {
  count: number;
  variables: Readonly<Record<string, string>>;
  now: Date;
  uuid: () => string;
}
