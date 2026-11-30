import type { IdentitySections } from "./identity-section-types.ts";
import type { SealingDatabase } from "./sealed-secrets.ts";
import { sqlAdminsAwaitingLoginLinks } from "./moving-over.ts";
import { sqlAgentKeys } from "./agent-keys-sql.ts";
import { sqlIdentities } from "./identities.ts";
import { sqlLineage } from "./credential-lineage-sql.ts";
import { sqlLoginLinks } from "./links-sql.ts";
import { sqlLoginRequests } from "./login-requests-sqlite.ts";
import { sqlOfflineAlerts } from "./offline-alerts-sql.ts";
import { sqlReach } from "./reach-sections.ts";

function sqlIdentitySections(sealing: SealingDatabase): IdentitySections {
  const { db } = sealing;
  return {
    ...sqlIdentities(db),
    ...sqlAdminsAwaitingLoginLinks(db),
    ...sqlLoginRequests(db),
    ...sqlLoginLinks(db),
    ...sqlReach(sealing),
    ...sqlOfflineAlerts(db),
    ...sqlLineage(db),
    ...sqlAgentKeys(db),
  };
}

export { sqlIdentitySections };
