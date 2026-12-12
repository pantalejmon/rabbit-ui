import type { OidcFailure } from '@rabbit-ui/core/platform/auth-contract.dto';
import type { Principal } from './session-store.dto.js';

export type OidcResult =
  | { ok: true; principal: Principal; returnTo: string }
  | { ok: false; failure: OidcFailure; detail: string };
