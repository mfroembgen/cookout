import { Effect, Option, Predicate, Schema } from "effect";
import type { HumanIdentity, Identity, IdentityName, TokenHash } from "../../../identities/index.ts";
import { IDENTITY_COLUMNS, IdentityRow, insertIdentity, toIdentity } from "./identity-row.ts";
import type { Fails } from "./errors.ts";
import type { SqlDatabase } from "./adapters/sql-database.ts";
import { tokenHash } from "../../../identities/index.ts";
import { unreadable } from "./errors.ts";

interface OidcSubject {
  readonly issuer: string;
  readonly subject: string;
}

interface OidcLink extends OidcSubject {
  readonly linkId: TokenHash;
}

interface NewOidcHuman extends OidcLink {
  readonly email: string;
  readonly human: HumanIdentity;
}

interface LinkedHuman {
  readonly identity: Identity;
  readonly link: OidcLink;
}

interface OidcLinksSection {
  readonly findOidcHuman: (subject: OidcSubject) => Fails<LinkedHuman | undefined>;
  readonly createOidcHuman: (created: NewOidcHuman) => Fails<"created" | "name_taken" | "subject_taken">;
}

const OIDC_LINKS_MIGRATION = `CREATE TABLE IF NOT EXISTS oidc_links (
    issuer TEXT NOT NULL,
    subject TEXT NOT NULL,
    identity_name TEXT NOT NULL REFERENCES identities (name) ON DELETE CASCADE,
    link_id TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    email TEXT NOT NULL,
    PRIMARY KEY (issuer, subject)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS oidc_links_by_identity ON oidc_links (issuer, identity_name);`;

const POSTGRES_OIDC_LINKS_MIGRATION: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS oidc_links (
    issuer text COLLATE "C" NOT NULL,
    subject text COLLATE "C" NOT NULL,
    identity_name text COLLATE "C" NOT NULL REFERENCES identities (name) ON DELETE CASCADE,
    link_id text COLLATE "C" NOT NULL UNIQUE,
    created_at text COLLATE "C" NOT NULL,
    email text COLLATE "C" NOT NULL,
    PRIMARY KEY (issuer, subject)
  )`,
  "CREATE UNIQUE INDEX IF NOT EXISTS oidc_links_by_identity ON oidc_links (issuer, identity_name)",
];

const LINK = "SELECT link_id, identity_name FROM oidc_links WHERE issuer = ? AND subject = ?";
const LINKED_IDENTITY = `SELECT ${IDENTITY_COLUMNS}, link_id FROM identities
  JOIN (${LINK}) AS link ON link.identity_name = identities.name`;
const LinkRow = Schema.Struct({ link_id: Schema.String });

function linkedHuman(row: unknown, key: OidcSubject): Fails<LinkedHuman | undefined> {
  if (Predicate.isUndefined(row)) {
    return Effect.undefined;
  }
  return Effect.gen(function* decodeLinkedHuman() {
    const identity = yield* Schema.decodeUnknownEffect(IdentityRow)(row);
    const { link_id: linkId } = yield* Schema.decodeUnknownEffect(LinkRow)(row);
    return { identity: toIdentity(identity), link: { ...key, linkId: tokenHash(linkId) } };
  }).pipe(Effect.mapError(unreadable));
}

function sqlOidcLinks(db: SqlDatabase): OidcLinksSection {
  return {
    createOidcHuman: ({ email, human, issuer, linkId, subject }) =>
      db.transaction(
        Effect.gen(function* createLinkedHuman() {
          const linked = yield* db.get(LINK, issuer, subject);
          if (Predicate.isNotUndefined(linked)) {
            return "subject_taken" as const;
          }
          const sameName = yield* db.get("SELECT name FROM identities WHERE name = ?", human.name);
          if (Predicate.isNotUndefined(sameName)) {
            return "name_taken" as const;
          }

          yield* insertIdentity(db)(human);
          yield* db.run(
            `INSERT INTO oidc_links (issuer, subject, identity_name, link_id, created_at, email)
             VALUES (?, ?, ?, ?, ?, ?)`,
            issuer,
            subject,
            human.name,
            linkId,
            human.createdAt,
            email,
          );
          return "created" as const;
        }),
      ),
    findOidcHuman: (key) =>
      Effect.flatMap(db.get(LINKED_IDENTITY, key.issuer, key.subject), (row) => linkedHuman(row, key)),
  };
}

interface StoredOidcLink extends OidcLink {
  readonly name: IdentityName;
}

function oidcSubjectKey({ issuer, subject }: OidcSubject): string {
  return `${String(issuer.length)}:${issuer}${subject}`;
}

interface MemoryOidcLinks {
  readonly add: (link: StoredOidcLink) => void;
  readonly find: (subject: OidcSubject) => Option.Option<StoredOidcLink>;
  readonly drop: (name: IdentityName) => void;
  readonly permits: (link: OidcLink | undefined, found: Identity) => boolean;
}

function memoryOidcLinks(): MemoryOidcLinks {
  const links = new Map<string, StoredOidcLink>();
  function find(subject: OidcSubject): Option.Option<StoredOidcLink> {
    return Option.fromUndefinedOr(links.get(oidcSubjectKey(subject)));
  }
  return {
    add: (link) => {
      links.set(oidcSubjectKey(link), link);
    },
    drop: (name) => {
      for (const [key, link] of links) {
        if (link.name === name) {
          links.delete(key);
        }
      }
    },
    find,
    permits: (link, found) => {
      if (Predicate.isUndefined(link)) {
        return true;
      }
      if (found.kind !== "human" || found.deactivated === true) {
        return false;
      }
      return Option.exists(find(link), (held) => held.linkId === link.linkId && held.name === found.name);
    },
  };
}

export {
  type LinkedHuman,
  type MemoryOidcLinks,
  type OidcLink,
  type OidcLinksSection,
  type OidcSubject,
  OIDC_LINKS_MIGRATION,
  POSTGRES_OIDC_LINKS_MIGRATION,
  memoryOidcLinks,
  sqlOidcLinks,
};
