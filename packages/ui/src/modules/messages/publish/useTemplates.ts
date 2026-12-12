import { useCallback } from 'react';
import type { MessageTemplate } from '@rabbit-ui/core/messages/templates.dto';
import { useLocalStorage } from '@platform/storage/useLocalStorage';

/**
 * Publish templates of one connection, kept in this browser. Teams share them
 * by exporting a file (docs/messages.md).
 */
export function useTemplates(connId: string): {
  templates: MessageTemplate[];
  save: (incoming: readonly MessageTemplate[]) => void;
  remove: (name: string) => void;
} {
  const [templates, setTemplates] = useLocalStorage<MessageTemplate[]>(
    `rabbit-ui.messages.templates.${connId}`,
    [],
  );

  /** Adds or replaces (by name) and keeps the list sorted. */
  const save = useCallback(
    (incoming: readonly MessageTemplate[]) => {
      const byName = new Map(templates.map((template) => [template.name, template]));
      for (const messageTemplate of incoming) {
        byName.set(messageTemplate.name, messageTemplate);
      }
      setTemplates(
        [...byName.values()].sort((leftMessageTemplate, rightMessageTemplate) =>
          leftMessageTemplate.name.localeCompare(rightMessageTemplate.name),
        ),
      );
    },
    [templates, setTemplates],
  );

  const remove = useCallback(
    (name: string) => setTemplates(templates.filter((template) => template.name !== name)),
    [templates, setTemplates],
  );

  return { templates, save, remove };
}
