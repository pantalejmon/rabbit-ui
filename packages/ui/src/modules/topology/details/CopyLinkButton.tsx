import { useEffect, useState } from 'react';
import { Check, Link2, TriangleAlert } from 'lucide-react';
import type { JSX } from 'react';

/** How long the button says "copied" (or why it could not) before it resets. */
const FEEDBACK_MS = 2000;

const LABEL = {
  idle: 'Copy link to this object',
  copied: 'Link copied',
  // the Clipboard API exists only on secure pages: https or localhost
  failed: 'Could not copy: the browser allows it only on https or localhost pages',
} as const;

/** Copies an absolute link to `href` (an app path) and says whether that worked. */
export function CopyLinkButton({ href }: { href: string }): JSX.Element {
  const [state, setState] = useState<keyof typeof LABEL>('idle');
  useEffect(() => {
    if (state === 'idle') {
      return;
    }
    const timer = setTimeout(() => setState('idle'), FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [state]);

  const copy = () => {
    const url = new URL(href, window.location.href).toString();
    if (!navigator.clipboard) {
      setState('failed');
      return;
    }
    navigator.clipboard.writeText(url).then(
      () => setState('copied'),
      () => setState('failed'),
    );
  };
  return (
    <button
      className="btn btn--ghost btn--icon btn--sm"
      onClick={copy}
      aria-label={LABEL[state]}
      title={LABEL[state]}
    >
      {state === 'copied' ? <Check /> : state === 'failed' ? <TriangleAlert /> : <Link2 />}
    </button>
  );
}
