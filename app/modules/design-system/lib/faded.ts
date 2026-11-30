const FADED = "opacity-45";

function fadedWhen(closed: boolean): string {
  if (closed) {
    return FADED;
  }
  return "";
}

export { fadedWhen };
