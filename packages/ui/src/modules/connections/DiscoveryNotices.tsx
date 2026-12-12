import { useQuery } from '@tanstack/react-query';
import { connectionsApi } from '@platform/connections/connections.api';
import { Notice } from '@platform/ui/Notice';
import type { JSX } from 'react';

/** The server looks again every minute or so (docs/kubernetes.md#discovery). */
const DISCOVERY_REFETCH_MS = 30_000;

/** What went wrong finding RabbitMQ clusters in Kubernetes, when discovery is on. */
export function DiscoveryNotices(): JSX.Element | null {
  const status = useQuery({
    queryKey: ['kubernetes-discovery'],
    queryFn: connectionsApi.kubernetesDiscovery,
    refetchInterval: DISCOVERY_REFETCH_MS,
  });
  const discovery = status.data;
  if (!discovery?.enabled) {
    return null;
  }
  return (
    <>
      {discovery.error && (
        <Notice tone="err" title="Kubernetes discovery failed">
          <p>{discovery.error}</p>
          <p>The clusters found before stay listed.</p>
        </Notice>
      )}
      {discovery.notes.length > 0 && (
        <Notice tone="warn" title="Some RabbitMQ clusters in Kubernetes are left out">
          <ul>
            {discovery.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </Notice>
      )}
    </>
  );
}
