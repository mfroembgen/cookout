import type { SettingsSection } from "../../paths/index.ts";
import { hrefOf } from "../../paths/index.ts";
import { useEffect } from "react";

export function useSettingsLink(section: SettingsSection | null): void {
  useEffect(() => {
    const wanted = hrefOf({ name: "settings", section });
    const [path = "", ...query] = globalThis.location.hash.split("?");
    if (path === wanted) {
      return;
    }
    globalThis.location.replace([wanted, ...query].join("?"));
  }, [section]);
}
