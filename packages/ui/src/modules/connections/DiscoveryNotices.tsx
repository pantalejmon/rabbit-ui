import { useQuery } from '@tanstack/react-query';
import { connectionsApi } from '@platform/connections/connections.api';
import { Notice } from '@platform/ui/Notice';

/** The server looks again every minute or so (docs/kubernetes.md#discovery). */
const DISCOVERY_REFETCH_MS = 30_000;

/** What went wrong finding RabbitMQ clusters in Kubernetes, when discovery is on. */
export function DiscoveryNotices() {
  const status = useQuery({
    queryKey: ['kubernetes-discovery'],
    queryFn: connectionsApi.kubernetesDiscovery,
    refetchInterval: DISCOVERY_REFETCH_MS,
  });
  const s = status.data;
  if (!s?.enabled) {
    return null;
  }
  return (
    <>
      {s.error && (
        <Notice tone="err" title="Kubernetes discovery failed">
          <p>{s.error}</p>
          <p>The clusters found before stay listed.</p>
        </Notice>
      )}
      {s.notes.length > 0 && (
        <Notice tone="warn" title="Some RabbitMQ clusters in Kubernetes are left out">
          <ul>
            {s.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </Notice>
      )}
    </>
  );
}
