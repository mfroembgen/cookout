import type { DisplayToggles, Layout } from "../../layout/index.ts";
import { DisplayToggleList } from "./display-toggle-list.tsx";
import type { ReactNode } from "react";
import { ThemeChoice } from "./theme-choice.tsx";

interface AppearanceSectionProps {
  readonly displayToggles: DisplayToggles;
  readonly layout: Layout;
}

export function AppearanceSection(props: AppearanceSectionProps): ReactNode {
  return (
    <>
      <ThemeChoice layout={props.layout} />
      <DisplayToggleList displayToggles={props.displayToggles} />
    </>
  );
}
