const NONE = 0;

interface ThreadReaders {
  readonly add: (listener: () => void) => void;
  readonly remove: (listener: () => void) => void;
  readonly any: () => boolean;
}

function createThreadReaders(): ThreadReaders {
  const listeners = new Set<() => void>();
  return {
    add: (listener) => {
      listeners.add(listener);
    },
    any: () => listeners.size > NONE,
    remove: (listener) => {
      listeners.delete(listener);
    },
  };
}

export { createThreadReaders };
