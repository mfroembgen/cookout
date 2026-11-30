import type { IdentityName, Refusal } from "../../sdk/index.ts";
import type { IdentityList } from "./identity-list.ts";
import { listenersOf } from "./listeners.ts";
import { refusalOf } from "../../sdk/index.ts";
import { sameSnapshot } from "../../board/index.ts";

type CreateState =
  | { readonly status: "idle" }
  | { readonly status: "creating" }
  | (Refusal & { readonly status: "failed" });

interface AgentCreationSnapshot {
  readonly open: boolean;
  readonly text: string;
  readonly displayName: string;
  readonly create: CreateState;
}

interface AgentCreation {
  readonly subscribe: (listener: () => void) => () => void;
  readonly snapshot: () => AgentCreationSnapshot;
  readonly open: () => void;
  readonly close: () => void;
  readonly edit: (text: string) => void;
  readonly editDisplayName: (displayName: string) => void;
  readonly create: (created: (name: IdentityName) => void) => void;
}

interface AgentCreationOptions {
  readonly list: IdentityList;
}

interface Sending {
  readonly previous: Promise<void>;
  readonly asked: AgentCreationSnapshot;
  readonly created: (name: IdentityName) => void;
}

function createAgentCreation(options: AgentCreationOptions): AgentCreation {
  const listeners = listenersOf(options.list.show);
  const empty: AgentCreationSnapshot = { create: { status: "idle" }, displayName: "", open: false, text: "" };
  let current = empty;
  let queue = Promise.resolve();

  function publish(next: AgentCreationSnapshot): void {
    if (sameSnapshot({ after: next, before: current })) {
      return;
    }
    current = next;
    listeners.notify();
  }

  async function sendAfter(sending: Sending): Promise<void> {
    await sending.previous;
    const { displayName, text } = sending.asked;
    try {
      const agent = { displayName: displayName.trim(), name: text.trim() };
      const name = await options.list.calls.createAgent(agent);
      publish(empty);
      sending.created(name);
    } catch (error: unknown) {
      publish({ ...sending.asked, create: { ...refusalOf(error), status: "failed" } });
    }
  }

  return {
    close: () => {
      publish(empty);
    },
    create: (created) => {
      const asked = current;
      publish({ ...asked, create: { status: "creating" } });
      queue = sendAfter({ asked, created, previous: queue });
    },
    edit: (text) => {
      publish({ ...current, text });
    },
    editDisplayName: (displayName) => {
      publish({ ...current, displayName });
    },
    open: () => {
      publish({ ...current, open: true });
    },
    snapshot: () => current,
    subscribe: listeners.add,
  };
}

export { type AgentCreation, createAgentCreation };
