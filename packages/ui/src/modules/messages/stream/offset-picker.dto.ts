import type { StreamOffset } from '@rabbit-ui/core/messages/stream.dto';

export interface OffsetInput {
  kind: OffsetKind;
  /** Offset number as typed. */
  offset: string;
  /** `datetime-local` value, in the viewer's time zone. */
  time: string;
}

/** Where a stream read starts: first, last, an offset or a timestamp. */
export type OffsetKind = StreamOffset['kind'];
