import { useEffect } from 'react';
import { useSearchParams } from 'wouter';
import { useVhosts } from '@platform/connections/queries';
import { useCurrent } from './useCurrent';

/**
 * For pages that work on one vhost: when "All virtual hosts" is selected, picks
 * one, preferring an application vhost over "/". Returns the selected vhost.
 */
export function useRequiredVhost(connId: string): string | undefined {
  const { vhost } = useCurrent();
  const [, setSearch] = useSearchParams();
  const vhosts = useVhosts(connId);

  useEffect(() => {
    const preferred = vhosts.data?.find((v) => v.name !== '/') ?? vhosts.data?.[0];
    if (vhost || !preferred) {
      return;
    }
    setSearch(
      (params) => {
        params.set('vhost', preferred.name);
        return params;
      },
      { replace: true },
    );
  }, [vhost, vhosts.data, setSearch]);

  return vhost;
}
