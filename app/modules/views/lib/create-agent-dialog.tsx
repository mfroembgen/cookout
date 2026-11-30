import { FormDialog, InputField } from "../../design-system/controls.tsx";
import { useCallback, useContext, useSyncExternalStore } from "react";
import type { AgentCreation } from "../../composer/index.ts";
import { Alert } from "../../design-system/content.tsx";
import type { IdentityName } from "../../sdk/index.ts";
import { LandingContext } from "../../landing/index.ts";
import type { ReactNode } from "react";
import { hrefOf } from "../../paths/index.ts";

const TEXT = {
  busy: "Creating…",
  button: "Create",
  description:
    "Its harness joins with cookout join --as <its name>, which you approve; for CI or a service, use Make key on its profile.",
  displayName: "Its display name",
  displayNameHelp: "The name shown beside its @name, such as 'Triage bot'. A new agent needs one.",
  field: "New agent's name",
  title: "Create an agent",
} as const;

function isOpener(button: unknown): boolean {
  return button instanceof Element && button.textContent === TEXT.title;
}

function opener(): Element | null {
  return [...globalThis.document.querySelectorAll("header button")].find((button: unknown) => isOpener(button)) ?? null;
}

interface CreateAgentDialogProps {
  readonly creation: AgentCreation;
}

interface Handlers {
  readonly handleCancel: () => void;
  readonly handleSubmit: () => void;
}

function useCreateAgentHandlers(creation: AgentCreation): Handlers {
  const { ask: land, watch } = useContext(LandingContext);
  const handleCancel = useCallback(() => {
    watch(opener);
    creation.close();
  }, [creation, watch]);
  const handleSubmit = useCallback(() => {
    creation.create((identity: IdentityName) => {
      globalThis.location.hash = hrefOf({ identity, name: "profile" });
      land();
    });
  }, [creation, land]);
  return { handleCancel, handleSubmit };
}

export function CreateAgentDialog(props: CreateAgentDialogProps): ReactNode {
  const { creation } = props;
  const state = useSyncExternalStore(creation.subscribe, creation.snapshot);
  const { handleCancel, handleSubmit } = useCreateAgentHandlers(creation);
  const handleEdit = creation.edit;
  const handleEditDisplayName = creation.editDisplayName;
  const { create } = state;
  return (
    <FormDialog
      busy={create.status === "creating"}
      busyButton={TEXT.busy}
      button={TEXT.button}
      description={TEXT.description}
      disabled={false}
      onCancel={handleCancel}
      onSubmit={handleSubmit}
      open={state.open}
      title={TEXT.title}
    >
      <InputField
        error={null}
        help={null}
        kind="text"
        label={TEXT.field}
        onEdit={handleEdit}
        required
        value={state.text}
      />
      <InputField
        error={null}
        help={TEXT.displayNameHelp}
        kind="text"
        label={TEXT.displayName}
        onEdit={handleEditDisplayName}
        required
        value={state.displayName}
      />
      {create.status === "failed" && <Alert>{`Couldn't create the agent (${create.code}): ${create.message}`}</Alert>}
    </FormDialog>
  );
}
