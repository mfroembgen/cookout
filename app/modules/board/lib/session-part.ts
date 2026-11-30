import type { CookoutClient, Identity, Refusal } from "../../sdk/index.ts";
import type { Identities } from "./identities-slice.ts";
import { refusalOf } from "../../sdk/index.ts";

type SessionState =
  | { readonly status: "checking" }
  | { readonly status: "logged-out"; readonly refusal: Refusal | null }
  | { readonly status: "logged-in"; readonly identity: Identity };

type SessionClient = Pick<CookoutClient, "whoami" | "logout">;

interface SessionPart {
  readonly show: () => void;
  readonly hide: () => void;
  readonly back: () => void;
  readonly loggedIn: (identity: Identity) => void;
  readonly logOut: () => void;
  readonly shown: (identities: Identities) => SessionState;
}

interface SessionPartOptions {
  readonly client: SessionClient;
  readonly changed: () => void;
}

interface Answers {
  readonly check: () => Promise<void>;
  readonly logOut: () => Promise<void>;
}

interface Held {
  readonly state: () => SessionState;
  readonly put: (next: SessionState) => void;
  readonly logins: () => number;
}

interface Seen {
  readonly session: SessionState;
  readonly held: Identity | null;
  readonly shown: SessionState;
}

const NONE = 0;
const ONE = 1;
const NOT_LOGGED_IN = "token_missing";
const UNREACHABLE = "unreachable";
const CHECKING: SessionState = { status: "checking" };
const LOGGED_OUT: SessionState = { refusal: null, status: "logged-out" };

function shownRefusal(refusal: Refusal): Refusal | null {
  if (refusal.code === NOT_LOGGED_IN) {
    return null;
  }
  return refusal;
}

async function after(previous: Promise<void> | null, step: () => Promise<void>): Promise<void> {
  await previous;
  await step();
}

function checkOf(held: Held, client: SessionClient): () => Promise<void> {
  return async () => {
    const logins = held.logins();
    function putUnlessLoggedInSince(next: SessionState): void {
      if (held.logins() === logins) {
        held.put(next);
      }
    }
    try {
      const { identity } = await client.whoami();
      putUnlessLoggedInSince({ identity, status: "logged-in" });
    } catch (error: unknown) {
      const refusal = refusalOf(error);
      if (held.state().status !== "logged-in" || refusal.code !== UNREACHABLE) {
        putUnlessLoggedInSince({ refusal: shownRefusal(refusal), status: "logged-out" });
      }
    }
  };
}

function answersOf(held: Held, client: SessionClient): Answers {
  const check = checkOf(held, client);
  return {
    check,
    logOut: async () => {
      try {
        await client.logout();
        held.put(LOGGED_OUT);
      } catch {
        await check();
      }
    },
  };
}

function heldFor(session: SessionState, identities: Identities): Identity | null {
  if (session.status !== "logged-in") {
    return null;
  }
  return identities.listed.find((identity) => identity.name === session.identity.name) ?? null;
}

function shownOf(session: SessionState, held: Identity | null): SessionState {
  if (held === null) {
    return session;
  }
  return { identity: held, status: "logged-in" };
}

function loggedInOf(state: () => SessionState): (identities: Identities) => SessionState {
  let seen: Seen = { held: null, session: state(), shown: state() };
  return (identities) => {
    const session = state();
    const held = heldFor(session, identities);
    if (seen.session !== session || seen.held !== held) {
      seen = { held, session, shown: shownOf(session, held) };
    }
    return seen.shown;
  };
}

function createSessionPart(options: SessionPartOptions): SessionPart {
  let current = CHECKING;
  let logins = NONE;
  let readers = NONE;
  let queue: Promise<void> | null = null;
  const held: Held = {
    logins: () => logins,
    put: (next) => {
      current = next;
      options.changed();
    },
    state: () => current,
  };
  const { check, logOut } = answersOf(held, options.client);
  return {
    back: () => {
      if (readers > NONE) {
        queue = after(queue, check);
      }
    },
    hide: () => {
      readers -= ONE;
    },
    logOut: () => {
      queue = after(queue, logOut);
    },
    loggedIn: (identity) => {
      logins += ONE;
      held.put({ identity, status: "logged-in" });
    },
    show: () => {
      readers += ONE;
      queue ??= check();
    },
    shown: loggedInOf(held.state),
  };
}

export { type SessionClient, type SessionPart, type SessionState, createSessionPart };
