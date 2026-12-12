import { useRef, useState } from 'react';
import { Download, Save, Trash2, Upload } from 'lucide-react';
import { parseTemplateFile, templateFile } from '@rabbit-ui/core/messages/templates.logic';
import type { MessageTemplate } from '@rabbit-ui/core/messages/templates.dto';
import { downloadJson } from '@platform/files/download.util';
import { ConfirmDialog } from '@platform/ui/ConfirmDialog';
import { Notice } from '@platform/ui/Notice';
import { useTemplates } from './useTemplates';
import type { JSX } from 'react';

/** Load, save, delete, import and export publish templates. */
export function TemplatesBar({
  connId,
  current,
  onLoad,
}: {
  connId: string;
  /** The form as it is now, for saving. */
  current: Omit<MessageTemplate, 'name'>;
  onLoad: (template: MessageTemplate) => void;
}): JSX.Element {
  const { templates, save, remove } = useTemplates(connId);
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const [importReport, setImportReport] = useState<{ count: number; errors: string[] } | null>(
    null,
  );
  const fileInput = useRef<HTMLInputElement>(null);

  const importFile = async (file: File) => {
    let json: unknown;
    try {
      json = JSON.parse(await file.text());
    } catch {
      setImportReport({ count: 0, errors: [`${file.name} is not JSON`] });
      return;
    }
    const parsed = parseTemplateFile(json);
    save(parsed.templates);
    setImportReport({ count: parsed.templates.length, errors: parsed.errors });
  };

  return (
    <div className="templates-bar">
      <select
        className="input"
        aria-label="Template"
        value={selected}
        onChange={(event) => {
          const template = templates.find((template) => template.name === event.target.value);
          setSelected(event.target.value);
          if (template) {
            setName(template.name);
            onLoad(template);
          }
        }}
      >
        <option value="">{templates.length ? 'Load a template…' : 'No templates'}</option>
        {templates.map((template) => (
          <option key={template.name} value={template.name}>
            {template.name}
          </option>
        ))}
      </select>
      <input
        className="input"
        aria-label="Template name"
        placeholder="Template name"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <button
        className="btn btn--sm"
        disabled={!name.trim()}
        onClick={() => {
          save([{ ...current, name: name.trim() }]);
          setSelected(name.trim());
        }}
      >
        <Save /> Save
      </button>
      <button
        className="btn btn--ghost btn--icon btn--sm"
        aria-label="Delete the selected template"
        title="Delete the selected template"
        disabled={!selected}
        onClick={() => setDeleting(selected)}
      >
        <Trash2 />
      </button>
      <span className="templates-bar__spacer" />
      <input
        ref={fileInput}
        type="file"
        accept="application/json"
        hidden
        onChange={(event) => {
          const picked = event.target.files?.[0];
          if (picked) {
            void importFile(picked);
          }
          event.target.value = '';
        }}
      />
      <button className="btn btn--ghost btn--sm" onClick={() => fileInput.current?.click()}>
        <Upload /> Import
      </button>
      <button
        className="btn btn--ghost btn--sm"
        disabled={templates.length === 0}
        onClick={() => downloadJson(`message-templates-${connId}.json`, templateFile(templates))}
      >
        <Download /> Export
      </button>

      {importReport && (
        <div className="templates-bar__report">
          <Notice
            tone={importReport.errors.length ? 'warn' : 'ok'}
            title={`Imported ${importReport.count} template${importReport.count === 1 ? '' : 's'}`}
          >
            {importReport.errors.length > 0 && (
              <ul>
                {importReport.errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            )}
          </Notice>
        </div>
      )}
      {deleting && (
        <ConfirmDialog
          options={{
            title: `Delete template ${deleting}?`,
            body: <p>It is removed from this browser. Exported copies are not affected.</p>,
            confirmLabel: 'Delete template',
            danger: true,
          }}
          onConfirm={() => {
            remove(deleting);
            setDeleting(null);
            setSelected('');
          }}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
