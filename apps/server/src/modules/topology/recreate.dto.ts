import type { ExchangeDraft, QueueDraft } from './object-edit.dto.js';

export interface QueueEdit {
  name: string;
  draft: QueueDraft;
}

export interface ExchangeEdit {
  name: string;
  draft: ExchangeDraft;
}
