import { useCallback } from 'react';
import type { MessageTemplate } from '@rabbit-ui/core/messages/templates.dto';
import { useLocalStorage } from '@platform/storage/useLocalStorage';

/**
 * Publish templates of one connection, kept in this browser. Teams share them
 * by exporting a file (docs/messages.md).
 */
export function useTemplates(connId: string) {
  const [templates, setTemplates] = useLocalStorage<MessageTemplate[]>(
    `rabbit-ui.messages.templates.${connId}`,
    [],
  );

  /** Adds or replaces (by name) and keeps the list sorted. */
  const save = useCallback(
    (incoming: readonly MessageTemplate[]) => {
      const byName = new Map(templates.map((t) => [t.name, t]));
      for (const t of incoming) {
        byName.set(t.name, t);
      }
      setTemplates([...byName.values()].sort((a, b) => a.name.localeCompare(b.name)));
    },
    [templates, setTemplates],
  );

  const remove = useCallback(
    (name: string) => setTemplates(templates.filter((t) => t.name !== name)),
    [templates, setTemplates],
  );

  return { templates, save, remove };
}
