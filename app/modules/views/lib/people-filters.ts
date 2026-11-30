import type { Identity, IdentityName } from "../../sdk/index.ts";
import type { KindChoice } from "../../layout/index.ts";

const PAGE_SIZE = 25;
const FIRST_PAGE = 1;

interface Narrowing {
  readonly listed: readonly Identity[];
  readonly me: IdentityName;
}

interface Choosing extends Narrowing {
  readonly kind: KindChoice;
}

interface Paging {
  readonly shown: readonly Identity[];
  readonly asked: number;
}

interface Activity {
  readonly listed: readonly Identity[];
  readonly showDeactivated: boolean;
}

interface Naming {
  readonly listed: readonly Identity[];
  readonly filter: string;
}

interface PeoplePage {
  readonly rows: readonly Identity[];
  readonly page: number;
  readonly pages: number;
  readonly range: string;
}

function isChosen(identity: Identity, { kind, me }: Omit<Choosing, "listed">): boolean {
  if (kind === "all") {
    return true;
  }
  if (kind === "mine") {
    return identity.kind === "agent" && identity.owner === me;
  }
  return identity.kind === kind;
}

export function active({ listed, showDeactivated }: Activity): readonly Identity[] {
  return listed.filter((identity) => showDeactivated || identity.deactivated !== true);
}

export function named({ filter, listed }: Naming): readonly Identity[] {
  const text = filter.trim().toLowerCase();
  return listed.filter((identity) =>
    [identity.name, identity.displayName ?? ""].some((each) => each.toLowerCase().includes(text)),
  );
}

export function ofKind(choosing: Choosing): readonly Identity[] {
  return choosing.listed.filter((identity) => isChosen(identity, choosing));
}

export function countsOf({ listed, me }: Narrowing): Readonly<Record<KindChoice, number>> {
  return {
    agent: ofKind({ kind: "agent", listed, me }).length,
    all: listed.length,
    human: ofKind({ kind: "human", listed, me }).length,
    mine: ofKind({ kind: "mine", listed, me }).length,
  };
}

export function pageOf({ asked, shown }: Paging): PeoplePage {
  const pages = Math.max(FIRST_PAGE, Math.ceil(shown.length / PAGE_SIZE));
  const page = Math.min(Math.max(FIRST_PAGE, asked), pages);
  const first = (page - FIRST_PAGE) * PAGE_SIZE;
  const rows = shown.slice(first, first + PAGE_SIZE);
  const range = `${String(first + FIRST_PAGE)}–${String(first + rows.length)} of ${String(shown.length)}`;
  return { page, pages, range, rows };
}

export type { PeoplePage };
