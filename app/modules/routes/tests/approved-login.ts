import { fireEvent, screen } from "@testing-library/react";
import type { CookoutClient } from "../../sdk/index.ts";
import { inPane } from "./regions.ts";

export const APPROVE = "💻 Approve from another device";

export const POLLED = { timeout: 5000 };

export async function approvedFromAnotherDevice(approver: CookoutClient): Promise<void> {
  fireEvent.click(await inPane().findByRole("button", { name: APPROVE }));
  const code = await screen.findByLabelText("Code");
  await approver.approveLogin(code.textContent);
}
