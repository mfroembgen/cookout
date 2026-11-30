import type { BrowserStorage } from "../../browser-storage/index.ts";
import { displayToggleKeys } from "../../browser-storage/index.ts";

type DisplayToggleName = keyof typeof displayToggleKeys;

interface DisplayToggle {
  readonly name: DisplayToggleName;
  readonly label: string;
  readonly hint: string;
}

type DisplayState = Readonly<Record<DisplayToggleName, boolean>>;

const displayToggles: readonly DisplayToggle[] = [
  { hint: "Wrap long lines in code blocks instead of scrolling sideways", label: "Wrap code", name: "wrapCode" },
];

const attributes: Readonly<Record<DisplayToggleName, string>> = { wrapCode: "data-wrap-code" };

const ON = "on";
const MARK = "";

interface DisplayTogglesOptions {
  readonly storage: BrowserStorage;
  readonly root: Pick<HTMLElement, "removeAttribute" | "setAttribute">;
}

interface DisplayToggles {
  readonly subscribe: (listener: () => void) => () => void;
  readonly snapshot: () => DisplayState;
  readonly turn: (name: DisplayToggleName, on: boolean) => void;
}

function storedState(storage: BrowserStorage): DisplayState {
  return { wrapCode: storage.getItem(displayToggleKeys.wrapCode) === ON };
}

function keep(options: DisplayTogglesOptions, name: DisplayToggleName, on: boolean): void {
  if (on) {
    options.storage.setItem(displayToggleKeys[name], ON);
    options.root.setAttribute(attributes[name], MARK);
    return;
  }
  options.storage.removeItem(displayToggleKeys[name]);
  options.root.removeAttribute(attributes[name]);
}

function createDisplayToggles(options: DisplayTogglesOptions): DisplayToggles {
  const listeners = new Set<() => void>();
  let current = storedState(options.storage);
  for (const toggle of displayToggles) {
    keep(options, toggle.name, current[toggle.name]);
  }
  return {
    snapshot: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    turn: (name, on) => {
      if (current[name] === on) {
        return;
      }
      keep(options, name, on);
      current = { ...current, [name]: on };
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

export { type DisplayToggleName, type DisplayToggles, createDisplayToggles, displayToggles };
