import { useMemo, useRef } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex="0"]';
const FIRST = 0;
const LAST = -1;

interface ReturnFocus {
  readonly onOpen: () => void;
  readonly onClose: (event: Readonly<Event>) => void;
}

interface Returning {
  readonly around: readonly unknown[];
  readonly opener: unknown;
  readonly returnTo: string | null;
}

function ancestorsOf(element: unknown): readonly unknown[] {
  if (!(element instanceof Element) || element.parentElement === null) {
    return [];
  }
  return [element.parentElement, ...ancestorsOf(element.parentElement)];
}

function connectedOf(around: readonly unknown[]): readonly Element[] {
  return around.filter((ancestor): ancestor is Element => ancestor instanceof Element && ancestor.isConnected);
}

function follows(part: unknown, control: unknown): boolean {
  return (
    part instanceof Node &&
    control instanceof Node &&
    part.compareDocumentPosition(control) === Node.DOCUMENT_POSITION_FOLLOWING
  );
}

function nextControl(part: unknown, holder: unknown): unknown {
  if (!(holder instanceof Element)) {
    return null;
  }
  const controls = [...holder.querySelectorAll(FOCUSABLE)];
  for (const control of controls) {
    if (follows(part, control)) {
      return control;
    }
  }
  return controls.at(LAST) ?? null;
}

function holderOf(connected: readonly unknown[]): Element | null {
  for (const ancestor of connected) {
    if (ancestor instanceof Element && ancestor.querySelector(FOCUSABLE) !== null) {
      return ancestor;
    }
  }
  return null;
}

function nearestLeft(around: readonly unknown[]): unknown {
  const connected = connectedOf(around);
  const part = connected.at(FIRST) ?? globalThis.document.documentElement;
  return part.querySelector(FOCUSABLE) ?? nextControl(part, holderOf(connected));
}

function returnedTo({ around, opener, returnTo }: Returning): unknown {
  if (opener instanceof HTMLElement && opener.isConnected) {
    return opener;
  }
  if (returnTo === null) {
    return nearestLeft(around);
  }
  return globalThis.document.querySelector(returnTo);
}

function focusReturned(returning: Returning): void {
  const element = returnedTo(returning);
  const claimed = globalThis.document.activeElement;
  if (claimed !== null && claimed !== globalThis.document.body) {
    return;
  }
  if (element instanceof HTMLElement) {
    element.focus();
  }
}

interface Returns {
  readonly returnTo: string | null;
  readonly onFocused?: (() => void) | undefined;
}

function useReturnFocus({ onFocused, returnTo }: Returns): ReturnFocus {
  const opener = useRef<unknown>(null);
  const around = useRef<readonly unknown[]>([]);
  return useMemo(
    () => ({
      onClose: (event: Readonly<Event>) => {
        event.preventDefault();
        focusReturned({ around: around.current, opener: opener.current, returnTo });
        if (typeof onFocused === "function") {
          onFocused();
        }
      },
      onOpen: () => {
        opener.current = globalThis.document.activeElement;
        around.current = ancestorsOf(opener.current);
      },
    }),
    [onFocused, returnTo],
  );
}

export { useReturnFocus };
