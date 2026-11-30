export function focused(): boolean {
  return globalThis.document.visibilityState === "visible" && globalThis.document.hasFocus();
}
