import type { ManagementClient } from '@rabbit-ui/core/management/management.client';
import type { ShovelCheckResult, ShovelCheckStep } from '@rabbit-ui/core/shovels/contract.dto';
import { shovelFormFromValue } from '@rabbit-ui/core/shovels/form.logic';
import type { ShovelEndpointForm, ShovelValue } from '@rabbit-ui/core/shovels/form.dto';
import { ShovelEndpointCheck } from './shovel-endpoint.check.js';

const REMOTE_NOTE =
  'Remote endpoints were tested from the rabbit-ui server. The shovel connects from the broker node – DNS, firewalls and TLS certificates may differ there.';

/**
 * Pre-flight checks for a shovel definition, source then destination (docs/shovels.md). Remote
 * checks run from rabbit-ui's network, not from the broker node – DNS, firewalls and TLS trust can
 * differ; the result says so.
 */
export class ShovelConnectivityCheck {
  constructor(
    private readonly client: ManagementClient,
    private readonly vhost: string,
    /** URIs whose `***` password could not be restored – connecting would only test the mask. */
    private readonly unresolved: readonly string[] = [],
  ) {}

  async run(value: ShovelValue): Promise<ShovelCheckResult> {
    const form = shovelFormFromValue('check', this.vhost, value);
    const [source, destination] = await Promise.all([
      this.checkEndpoint('source', form.src),
      this.checkEndpoint('destination', form.dest),
    ]);
    return { steps: [...source, ...destination], note: REMOTE_NOTE };
  }

  private async checkEndpoint(
    endpoint: ShovelCheckStep['endpoint'],
    form: ShovelEndpointForm,
  ): Promise<ShovelCheckStep[]> {
    const first = form.uris.find((uri) => uri.trim()) ?? '';
    if (this.unresolved.includes(first)) {
      return [
        {
          endpoint,
          uri: first,
          check: 'connect',
          status: 'skip',
          message: 'Password unknown – the URI still contains ***',
          hint: 'Type the password: it is only kept for URIs with the same host, port and user as the saved definition or a saved connection.',
        },
      ];
    }
    return new ShovelEndpointCheck(this.client, endpoint, form).run();
  }
}
