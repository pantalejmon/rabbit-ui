import type { FormIssue } from '../platform/form-issue.js';

/** The set name the broker resolves to every upstream of the vhost; a set of that name is ignored. */
export const ALL_UPSTREAMS = 'all';

/** One entry of a `federation-upstream-set` parameter: an upstream and per-set overrides. */
export interface UpstreamSetMember {
  upstream: string;
  /** Overrides the upstream's exchange or queue for this set; empty = no override. */
  exchange: string;
  queue: string;
  /** Other overrides rabbit-ui does not model – preserved verbatim on save. */
  extra: Record<string, unknown>;
}

export interface UpstreamSetForm {
  name: string;
  vhost: string;
  members: UpstreamSetMember[];
}

export function emptyUpstreamSetForm(vhost = '/'): UpstreamSetForm {
  return { name: '', vhost, members: [{ upstream: '', exchange: '', queue: '', extra: {} }] };
}

function memberFromValue(raw: unknown): UpstreamSetMember {
  const member = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const { upstream, exchange, queue, ...extra } = member;
  return {
    upstream: typeof upstream === 'string' ? upstream : '',
    exchange: typeof exchange === 'string' ? exchange : '',
    queue: typeof queue === 'string' ? queue : '',
    extra,
  };
}

export function upstreamSetFormFromValue(
  name: string,
  vhost: string,
  value: unknown,
): UpstreamSetForm {
  return { name, vhost, members: Array.isArray(value) ? value.map(memberFromValue) : [] };
}

export function upstreamSetValueFromForm(setForm: UpstreamSetForm): Record<string, unknown>[] {
  return setForm.members
    .filter((member) => member.upstream.trim())
    .map((member) => ({
      ...member.extra,
      upstream: member.upstream.trim(),
      ...(member.exchange && { exchange: member.exchange }),
      ...(member.queue && { queue: member.queue }),
    }));
}

/** The upstreams a set names, as the broker resolves it – `all` is every upstream. */
export function setUpstreams(
  setName: string,
  value: unknown,
  allUpstreams: readonly string[],
): string[] {
  if (setName === ALL_UPSTREAMS) {
    return [...allUpstreams];
  }
  return upstreamSetFormFromValue(setName, '', value).members.map((member) => member.upstream);
}

/** Validates a set against the upstreams that exist in its vhost. */
export function validateUpstreamSet(
  setForm: UpstreamSetForm,
  upstreams: readonly string[],
): FormIssue[] {
  const issues: FormIssue[] = [];
  const add = (field: string, severity: FormIssue['severity'], message: string) =>
    issues.push({ field, severity, message });

  if (!setForm.name.trim()) {
    add('name', 'error', 'Name is required');
  } else if (setForm.name.trim() === ALL_UPSTREAMS) {
    add(
      'name',
      'error',
      '"all" is reserved – the broker always resolves it to every upstream and ignores a set of that name',
    );
  }
  if (setForm.members.every((member) => !member.upstream.trim())) {
    add('members', 'error', 'Add at least one upstream');
  }
  const seen = new Set<string>();
  setForm.members.forEach((member, index) => {
    const name = member.upstream.trim();
    if (!name) {
      return;
    }
    if (!upstreams.includes(name)) {
      add(
        `members.${index}.upstream`,
        'warning',
        `No upstream "${name}" in this vhost – the set skips it until one is created`,
      );
    }
    if (seen.has(name)) {
      // RabbitMQ 3.13 opens two connections for it but lists one link.
      add(`members.${index}.upstream`, 'warning', `"${name}" is listed twice – keep one entry`);
    }
    seen.add(name);
  });
  return issues;
}
