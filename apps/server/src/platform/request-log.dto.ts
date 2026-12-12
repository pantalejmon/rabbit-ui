/** Who a broker call is made for: a user's request, or named background work. */
export interface CallOrigin {
  by?: string;
  background?: string;
}

/** What the fetch wrapper observes about one call. */
export interface ObservedCall {
  at: string;
  method: string;
  url: string;
  status?: number;
  ms: number;
  error?: string;
}

export interface RequestViewer {
  name: string;
  brokerUser?: string | undefined;
  /** Admins of every connection see every call. */
  seesAll: boolean;
}
