import type { IdentityName, ListedAgentSession, Refusal } from "../../sdk/index.ts";
import { agentSessions, sameSnapshot, selectedStore } from "../../board/index.ts";
import type { IdentityList } from "./identity-list.ts";
import { listenersOf } from "./listeners.ts";
import { refusalOf } from "../../sdk/index.ts";

type IdentityAction = "deactivate" | "delete" | "feed" | "reactivate" | "revoke" | "transfer" | "unfeed";

type ActionState =
  | { readonly status: "idle" }
  | { readonly status: "sending"; readonly action: IdentityAction }
  | (Refusal & { readonly status: "failed"; readonly action: IdentityAction });

type MessageCount = number | "loading" | "unknown";

type LoginLinkState =
  | { readonly status: "none" | "sending" }
  | { readonly status: "shown"; readonly link: string; readonly expiresAt: string }
  | (Refusal & { readonly status: "failed" });

interface IdentityActionsSnapshot {
  readonly action: ActionState;
  readonly confirming: IdentityAction | null;
  readonly loginLink: LoginLinkState;
  readonly messages: MessageCount;
  readonly sessions: readonly ListedAgentSession[] | null;
  readonly transferTo: string;
}

interface IdentityActions {
  readonly subscribe: (listener: () => void) => () => void;
  readonly snapshot: () => IdentityActionsSnapshot;
  readonly subscribeToSessions: (listener: () => void) => () => void;
  readonly subscribeToMessages: (listener: () => void) => () => void;
  readonly ask: Readonly<Record<IdentityAction, () => void>>;
  readonly cancel: () => void;
  readonly confirm: () => void;
  readonly editTransfer: (text: string) => void;
  readonly sendLoginLink: () => void;
  readonly copyLoginLink: () => void;
  readonly forgetLoginLink: () => void;
}

interface IdentityActionsOptions {
  readonly list: IdentityList;
  readonly name: IdentityName;
}

type Held = Omit<IdentityActionsSnapshot, "sessions">;

type Sent = Partial<Omit<Held, "action">>;

type Sends = Readonly<Record<IdentityAction, () => Promise<Sent>>>;

const IDLE = { status: "idle" } as const;

const NO_LINK: LoginLinkState = { status: "none" };

const START: Held = {
  action: IDLE,
  confirming: null,
  loginLink: NO_LINK,
  messages: "loading",
  transferTo: "",
};

function answering<Args extends readonly unknown[]>(
  sent: Sent,
  call: (...args: Args) => Promise<void>,
  ...args: Args
): () => Promise<Sent> {
  return async () => {
    await call(...args);
    return sent;
  };
}

function sendsFor({ list, name }: IdentityActionsOptions, transferTo: () => string): Sends {
  const { calls } = list;
  return {
    deactivate: answering({}, calls.deactivate, name),
    delete: answering({}, calls.delete, name),
    feed: answering({}, calls.setFeeder, name, true),
    reactivate: answering({}, calls.reactivate, name),
    revoke: answering({}, calls.revokeSession, name),
    transfer: async () => {
      await calls.transfer(name, transferTo().trim());
      return { transferTo: "" };
    },
    unfeed: answering({}, calls.setFeeder, name, false),
  };
}

type Publish = (next: Partial<Held>) => void;

function transferEditOf(publish: Publish): IdentityActions["editTransfer"] {
  return (transferTo) => {
    publish({ transferTo });
  };
}

function asksOf(publish: Publish): IdentityActions["ask"] {
  function askTo(action: IdentityAction): () => void {
    return () => {
      publish({ action: IDLE, confirming: action });
    };
  }
  return {
    deactivate: askTo("deactivate"),
    delete: askTo("delete"),
    feed: askTo("feed"),
    reactivate: askTo("reactivate"),
    revoke: askTo("revoke"),
    transfer: askTo("transfer"),
    unfeed: askTo("unfeed"),
  };
}

function cancelOf(publish: Publish, snapshot: () => Held): () => void {
  return () => {
    if (snapshot().action.status !== "sending") {
      publish({ confirming: null });
    }
  };
}

async function copyAfter(previous: Promise<void>, text: string | null): Promise<void> {
  await previous;
  if (text !== null) {
    await globalThis.navigator.clipboard.writeText(text);
  }
}

function linkOf(state: LoginLinkState): string | null {
  return (state.status === "shown" && state.link) || null;
}

async function linkSent(options: IdentityActionsOptions, publish: Publish): Promise<void> {
  publish({ loginLink: { status: "sending" } });
  try {
    const { expiresAt, link } = await options.list.calls.sendLoginLink(options.name);
    publish({ loginLink: { expiresAt, link, status: "shown" } });
  } catch (error: unknown) {
    publish({ loginLink: { ...refusalOf(error), status: "failed" } });
  }
}

async function sentAfter(previous: Promise<void>, options: IdentityActionsOptions, publish: Publish): Promise<void> {
  await previous;
  await linkSent(options, publish);
}

type LinkCalls = Pick<IdentityActions, "copyLoginLink" | "forgetLoginLink" | "sendLoginLink">;

function linkCallsOf(options: IdentityActionsOptions, publish: Publish, held: () => Held): LinkCalls {
  let copying = Promise.resolve();
  let sending = Promise.resolve();
  return {
    copyLoginLink: () => {
      copying = copyAfter(copying, linkOf(held().loginLink));
    },
    forgetLoginLink: () => {
      publish({ loginLink: NO_LINK });
    },
    sendLoginLink: () => {
      if (held().loginLink.status !== "sending") {
        sending = sentAfter(sending, options, publish);
      }
    },
  };
}

async function messagesOf(options: IdentityActionsOptions, publish: Publish): Promise<void> {
  try {
    publish({ messages: await options.list.calls.countMessages(options.name) });
  } catch {
    publish({ messages: "unknown" });
  }
}

type Subscribe = (listener: () => void) => () => void;

interface Loading {
  readonly add: Subscribe;
  readonly options: IdentityActionsOptions;
  readonly publish: Publish;
}

function loadingOnFirst(load: typeof messagesOf, { add, options, publish }: Loading): Subscribe {
  let loading: Promise<void> | null = null;
  return (listener) => {
    loading ??= load(options, publish);
    return add(listener);
  };
}

interface Shown {
  readonly held: Held;
  readonly sessions: IdentityActionsSnapshot["sessions"];
  readonly snapshot: IdentityActionsSnapshot;
}

function shownOf({ list, name }: IdentityActionsOptions, held: () => Held): () => IdentityActionsSnapshot {
  const sessionsIn = agentSessions(name);
  let shown: Shown | null = null;
  return () => {
    const sessions = sessionsIn(list.store.snapshot());
    if (shown === null || shown.held !== held() || shown.sessions !== sessions) {
      shown = { held: held(), sessions, snapshot: { ...held(), sessions } };
    }
    return shown.snapshot;
  };
}

function joined(first: Subscribe, second: Subscribe): Subscribe {
  return (listener) => {
    const stopFirst = first(listener);
    const stopSecond = second(listener);
    return () => {
      stopFirst();
      stopSecond();
    };
  };
}

function sessionsOf({ list, name }: IdentityActionsOptions, add: Subscribe): Subscribe {
  return joined(list.store.subscribeShowingSessions(name), add);
}

function createIdentityActions(options: IdentityActionsOptions): IdentityActions {
  const listeners = listenersOf(options.list.show);
  let current = START;
  let queue = Promise.resolve();
  const sends = sendsFor(options, () => current.transferTo);

  function publish(next: Partial<Held>): void {
    const changed = { ...current, ...next };
    if (sameSnapshot({ after: changed, before: current })) {
      return;
    }
    current = changed;
    listeners.notify();
  }

  async function runAfter(previous: Promise<void>, action: IdentityAction): Promise<void> {
    await previous;
    publish({ action: { action, status: "sending" } });
    try {
      publish({ ...(await sends[action]()), action: IDLE, confirming: null });
    } catch (error: unknown) {
      publish({ action: { ...refusalOf(error), action, status: "failed" } });
    }
  }

  const snapshot = shownOf(options, () => current);
  const add = selectedStore({ snapshot, subscribe: joined(options.list.store.subscribe, listeners.add) }).subscribe;

  return {
    ...linkCallsOf(options, publish, () => current),
    ask: asksOf(publish),
    cancel: cancelOf(publish, () => current),
    confirm: () => {
      const action = current.confirming;
      if (action !== null) {
        queue = runAfter(queue, action);
      }
    },
    editTransfer: transferEditOf(publish),
    snapshot,
    subscribe: add,
    subscribeToMessages: loadingOnFirst(messagesOf, { add, options, publish }),
    subscribeToSessions: selectedStore({ snapshot, subscribe: sessionsOf(options, listeners.add) }).subscribe,
  };
}

export { type IdentityAction, type IdentityActions, type MessageCount, createIdentityActions };
