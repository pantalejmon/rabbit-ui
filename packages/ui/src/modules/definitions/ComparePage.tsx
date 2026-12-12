import { problemOf } from '@platform/api/http.util';
import { useCurrent } from '@platform/shell/useCurrent';
import { Notice } from '@platform/ui/Notice';
import { PageHeader } from '@platform/ui/PageHeader';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import type { CompareGraph } from '@rabbit-ui/core/definitions/compare-graph.dto';
import { compareGraph } from '@rabbit-ui/core/definitions/compare-graph.logic';
import type { CompareItem } from '@rabbit-ui/core/definitions/compare.dto';
import { compareTopology } from '@rabbit-ui/core/definitions/compare.logic';
import type { Definitions } from '@rabbit-ui/core/management/resources.dto';
import { useMutation } from '@tanstack/react-query';
import { GitCompare } from 'lucide-react';
import { useState } from 'react';
import { useConnections } from '@platform/connections/useConnections';
import { ALL_VHOSTS, fileDefinitions, sourceName } from './compare-sources.logic';
import './compare.css';
import { CompareResult } from './CompareResult';
import { definitionsApi } from './definitions.api';
import { SourcePicker } from './SourcePicker';
import type { CompareSource } from './compare-sources.dto';
import type { JSX } from 'react';

interface Side {
  definitions: Definitions;
  notes: string[];
}

interface Result {
  items: CompareItem[];
  graph: CompareGraph;
  notes: string[];
  sourceName: string;
  targetName: string;
  fileName: string;
}

async function load(source: CompareSource): Promise<Side> {
  if (source.type === 'file') {
    return { definitions: fileDefinitions(source.definitions), notes: [] };
  }
  return definitionsApi.snapshot(source.connId, source.vhost || undefined);
}

const vhostOf = (compareSource: CompareSource) =>
  compareSource.vhost === ALL_VHOSTS ? undefined : compareSource.vhost;

export function ComparePage({ connId }: { connId: string }): JSX.Element {
  const { vhost } = useCurrent();
  const connections = useConnections();
  const [source, setSource] = useState<CompareSource | undefined>();
  const [target, setTarget] = useState<CompareSource | undefined>({
    type: 'connection',
    connId,
    vhost: vhost ?? ALL_VHOSTS,
  });
  const nameOf = (id: string) =>
    connections.data?.find((connection) => connection.id === id)?.name ?? id;
  const mixedScope =
    source !== undefined &&
    target !== undefined &&
    (vhostOf(source) === undefined) !== (vhostOf(target) === undefined);

  const compare = useMutation({
    mutationFn: async ({ from, to }: { from: CompareSource; to: CompareSource }) => {
      const [sourceSide, targetSide] = await Promise.all([load(from), load(to)]);
      const date = new Date().toISOString().slice(0, 10);
      const scope = { sourceVhost: vhostOf(from), targetVhost: vhostOf(to) };
      return {
        items: compareTopology(sourceSide.definitions, targetSide.definitions, scope),
        graph: compareGraph(sourceSide.definitions, targetSide.definitions, scope),
        notes: [...new Set([...sourceSide.notes, ...targetSide.notes])],
        sourceName: sourceName(from, nameOf),
        targetName: sourceName(to, nameOf),
        fileName: `align-${to.type === 'connection' ? to.connId : 'file'}-${vhostOf(to) ?? 'cluster'}-${date}.json`,
      } satisfies Result;
    },
  });

  return (
    <div className="page">
      <PageHeader
        title="Compare"
        description="Compare the exchanges, queues, bindings, policies and parameters of two virtual hosts, brokers or definitions files, and get a file that aligns the target."
      />

      <section className="panel">
        <div className="compare-sides">
          <SourcePicker
            title="Source"
            hint="How it should be."
            value={source}
            onChange={setSource}
            connections={connections.data ?? []}
          />
          <SourcePicker
            title="Target"
            hint="What to bring in line with the source."
            value={target}
            onChange={setTarget}
            connections={connections.data ?? []}
          />
        </div>
        <div className="panel__footer">
          {mixedScope && (
            <span className="field__error">
              Pick a virtual host on both sides, or all virtual hosts on both.
            </span>
          )}
          <span style={{ flex: 1 }} />
          <button
            className="btn btn--primary"
            disabled={!source || !target || mixedScope || compare.isPending}
            onClick={() => source && target && compare.mutate({ from: source, to: target })}
          >
            <GitCompare /> {compare.isPending ? 'Comparing…' : 'Compare'}
          </button>
        </div>
      </section>

      {compare.isError && (
        <ProblemNotice title="Cannot compare" problem={problemOf(compare.error)} />
      )}
      {compare.data?.notes.map((note) => (
        <Notice key={note} tone="warn" title={note} />
      ))}
      {compare.data && (
        <CompareResult
          items={compare.data.items}
          graph={compare.data.graph}
          sourceName={compare.data.sourceName}
          targetName={compare.data.targetName}
          fileName={compare.data.fileName}
        />
      )}
    </div>
  );
}
