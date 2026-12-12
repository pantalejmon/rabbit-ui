import { useConnections } from '@platform/connections/useConnections';

/** Whether the stream reader and the live tail can run: both need the connection's AMQP URL. */
export function useAmqpAccess(connId: string): { available: boolean; reason?: string } {
  const conn = useConnections().data?.find((connection) => connection.id === connId);
  if (!conn) {
    return { available: false, reason: 'Loading…' };
  }
  return conn.amqpUrl
    ? { available: true }
    : {
        available: false,
        reason: 'This connection has no AMQP URL. Add one under Connections to use this tool.',
      };
}
