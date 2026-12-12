import type { Capabilities, Feature } from '@rabbit-ui/core/capabilities/capabilities.dto';
import { Skeleton } from '@platform/ui/Skeleton';
import { StatusDot } from '@platform/ui/StatusDot';
import type { Tone } from '@platform/ui/tone.dto';
import type { JSX } from 'react';

const STATUS_TONE: Record<Feature['status'], Tone> = {
  available: 'ok',
  unavailable: 'err',
  unknown: 'warn',
};
const STATUS_LABEL: Record<Feature['status'], string> = {
  available: 'Available',
  unavailable: 'Unavailable',
  unknown: 'Unknown',
};

/** What rabbit-ui can do on this broker, with the reason when a feature is missing. */
export function CapabilityList({ caps }: { caps: Capabilities | undefined }): JSX.Element {
  if (!caps) {
    return (
      <div className="capability-list">
        <Skeleton width="60%" />
      </div>
    );
  }
  return (
    <ul className="capability-list">
      {Object.values(caps.features).map((feature) => (
        <li key={feature.id}>
          <StatusDot tone={STATUS_TONE[feature.status]} label={STATUS_LABEL[feature.status]} />
          <span className="capability-list__name">{feature.label}</span>
          {feature.status !== 'available' && (
            <span className="capability-list__status">{STATUS_LABEL[feature.status]}</span>
          )}
          {feature.note && <span className="capability-list__note">{feature.note}</span>}
        </li>
      ))}
    </ul>
  );
}
