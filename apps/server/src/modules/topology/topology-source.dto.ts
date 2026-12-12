import type {
  Binding,
  Exchange,
  FederationLink,
  Policy,
  Queue,
  RuntimeParameter,
  ShovelStatus,
} from '@rabbit-ui/core/management/resources.dto';
import type { ShovelValue } from '@rabbit-ui/core/shovels/form.dto';

export interface RawTopology {
  exchanges: Exchange[];
  queues: Queue[];
  bindings: Binding[];
  policies: Policy[];
  operatorPolicies: Policy[];
  shovelDefs: Array<RuntimeParameter<ShovelValue>> | undefined;
  shovelStatus: ShovelStatus[] | undefined;
  federationLinks: FederationLink[] | undefined;
}
