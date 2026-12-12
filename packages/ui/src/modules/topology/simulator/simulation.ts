import type { Topology } from '@rabbit-ui/core/topology/model.dto';
import { simulateRoute } from '@rabbit-ui/core/topology/routing.logic';
import type { HeaderValue, RouteResult } from '@rabbit-ui/core/topology/routing.dto';

export interface SimulationInput {
  exchangeId: string;
  routingKey: string;
  /** `key=value` per line. */
  headers: string;
  /** CC / BCC routing keys separated by commas or spaces. */
  cc: string;
}

const HEADER_LINE = /^\s*([^=:\s]+)\s*[=:]\s*(.*?)\s*$/;

function headerValue(text: string): HeaderValue {
  if (text === 'true') {
    return true;
  }
  if (text === 'false') {
    return false;
  }
  return text !== '' && !Number.isNaN(Number(text)) ? Number(text) : text;
}

/** `key=value` (or `key: value`) per line; numbers and booleans are typed. */
export function parseHeaders(text: string): Record<string, HeaderValue> {
  const headers: Record<string, HeaderValue> = {};
  for (const line of text.split('\n')) {
    const match = HEADER_LINE.exec(line);
    if (match?.[1] !== undefined) {
      headers[match[1]] = headerValue(match[2] ?? '');
    }
  }
  return headers;
}

export function runSimulation(topology: Topology, input: SimulationInput): RouteResult | undefined {
  if (!input.exchangeId) {
    return undefined;
  }
  const cc = input.cc
    .split(/[,\s]+/)
    .map((key) => key.trim())
    .filter(Boolean);
  return simulateRoute(topology, {
    exchangeId: input.exchangeId,
    routingKey: input.routingKey,
    headers: parseHeaders(input.headers),
    cc,
  });
}
