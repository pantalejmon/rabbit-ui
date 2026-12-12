/** Most messages one publish request may carry. */
export const MAX_PUBLISH_BATCH = 1000;
/** Most messages one peek may fetch. */
export const MAX_PEEK_COUNT = 100;
/** Payload bytes returned per peeked message unless the caller asks for fewer. */
export const DEFAULT_PEEK_TRUNCATE_BYTES = 50_000;
/** Most messages one stream read returns. */
export const MAX_STREAM_READ_COUNT = 100;
/** Most messages one stream read looks at while filtering, so a filter never scans forever. */
export const MAX_STREAM_SCAN = 10_000;
