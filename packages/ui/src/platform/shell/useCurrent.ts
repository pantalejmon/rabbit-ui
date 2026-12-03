import { useRoute, useSearchParams } from 'wouter';

export interface Current {
  connId: string | undefined;
  section: string | undefined;
  /** Selected virtual host; undefined means all. */
  vhost: string | undefined;
}

/** Current connection, section and vhost from the URL (`/c/:conn/:section?vhost=`). */
export function useCurrent(): Current {
  const [, params] = useRoute<{ conn: string; section: string }>('/c/:conn/:section');
  const [search] = useSearchParams();
  return {
    connId: params?.conn,
    section: params?.section,
    vhost: search.get('vhost') ?? undefined,
  };
}
