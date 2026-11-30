import type { AdminsAwaitingLoginLinksSection } from "./moving-over.ts";
import type { AgentKeysSection } from "./agent-keys.ts";
import type { IdentitiesSection } from "./identities.ts";
import type { LineageSection } from "./credential-lineage.ts";
import type { LoginLinksSection } from "./login-links.ts";
import type { LoginRequestsSection } from "./login-requests.ts";
import type { OfflineAlertsSection } from "./offline-alerts.ts";
import type { PresenceSection } from "./presence.ts";
import type { SetupLinksSection } from "./setup-links.ts";
import type { TriggersSection } from "./triggers.ts";

export type SectionsBesideIdentities = AdminsAwaitingLoginLinksSection &
  AgentKeysSection &
  LoginRequestsSection &
  LoginLinksSection &
  SetupLinksSection &
  LineageSection &
  PresenceSection &
  OfflineAlertsSection &
  TriggersSection;

export type IdentitySections = IdentitiesSection & SectionsBesideIdentities;
