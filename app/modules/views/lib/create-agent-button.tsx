import type { AgentCreation } from "../../composer/index.ts";
import { Button } from "../../design-system/controls.tsx";
import { CreateAgentDialog } from "./create-agent-dialog.tsx";
import type { ReactNode } from "react";

const TEXT = { create: "Create an agent" } as const;

interface CreateAgentButtonProps {
  readonly creation: AgentCreation;
}

export function CreateAgentButton(props: CreateAgentButtonProps): ReactNode {
  const { creation } = props;
  const handleOpen = creation.open;
  return (
    <>
      <Button onClick={handleOpen}>{TEXT.create}</Button>
      <CreateAgentDialog creation={creation} />
    </>
  );
}
