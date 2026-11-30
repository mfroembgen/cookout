import { createDisplayToggles, displayToggles } from "../../layout/index.ts";
import { expect, it } from "vitest";
import { memoryStorage, recordPublishes } from "../../testing/web.ts";
import type { DisplayToggles } from "../../layout/index.ts";
import type { MemoryStorage } from "../../testing/web.ts";

const NONE = 0;
const ONE = 1;

interface Marked {
  readonly attributes: () => ReadonlyMap<string, string>;
  readonly root: Pick<HTMLElement, "removeAttribute" | "setAttribute">;
}

function markedRoot(): Marked {
  const attributes = new Map<string, string>();
  return {
    attributes: () => new Map(attributes),
    root: {
      removeAttribute: (name) => {
        attributes.delete(name);
      },
      setAttribute: (name, value) => {
        attributes.set(name, value);
      },
    },
  };
}

function togglesOn(storage: MemoryStorage, marked: Marked = markedRoot()): DisplayToggles {
  return createDisplayToggles({ root: marked.root, storage });
}

it("the display toggles list Wrap code, with its hint, and starts with it off", { timeout: 5000 }, () => {
  expect.hasAssertions();

  const toggles = togglesOn(memoryStorage());

  expect([displayToggles, toggles.snapshot()]).toStrictEqual([
    [{ hint: "Wrap long lines in code blocks instead of scrolling sideways", label: "Wrap code", name: "wrapCode" }],
    { wrapCode: false },
  ]);
});

it("turning Wrap code on marks the page at once, and turning it off unmarks it", { timeout: 5000 }, () => {
  expect.hasAssertions();

  const marked = markedRoot();
  const toggles = togglesOn(memoryStorage(), marked);
  const before = marked.attributes();
  toggles.turn("wrapCode", true);
  const on = [toggles.snapshot(), marked.attributes()];
  toggles.turn("wrapCode", false);

  expect([before, on, [toggles.snapshot(), marked.attributes()]]).toStrictEqual([
    new Map(),
    [{ wrapCode: true }, new Map([["data-wrap-code", ""]])],
    [{ wrapCode: false }, new Map()],
  ]);
});

it("is kept in this browser, so the next page starts with it on and marked", { timeout: 5000 }, () => {
  expect.hasAssertions();

  const storage = memoryStorage();
  togglesOn(storage).turn("wrapCode", true);
  const marked = markedRoot();
  const next = togglesOn(storage, marked);

  expect([next.snapshot(), marked.attributes()]).toStrictEqual([{ wrapCode: true }, new Map([["data-wrap-code", ""]])]);
});

it("turned off again, keeps nothing in this browser", { timeout: 5000 }, () => {
  expect.hasAssertions();

  const storage = memoryStorage();
  const toggles = togglesOn(storage);
  toggles.turn("wrapCode", true);
  toggles.turn("wrapCode", false);

  expect([storage.kept(), togglesOn(storage).snapshot()]).toStrictEqual([new Map(), { wrapCode: false }]);
});

it("reads anything else kept under a toggle's key as off", { timeout: 5000 }, () => {
  expect.hasAssertions();

  const storage = memoryStorage();
  togglesOn(storage).turn("wrapCode", true);
  const [key = ""] = storage.kept().keys();
  storage.setItem(key, "yes");

  expect(togglesOn(storage).snapshot()).toStrictEqual({ wrapCode: false });
});

it("publishes each change once, and nothing for a state it already holds", { timeout: 5000 }, () => {
  expect.hasAssertions();

  const toggles = togglesOn(memoryStorage());
  const publishes = recordPublishes(toggles);
  toggles.turn("wrapCode", false);
  const unchanged = publishes.count();
  toggles.turn("wrapCode", true);
  toggles.turn("wrapCode", true);

  expect([unchanged, publishes.count()]).toStrictEqual([NONE, ONE]);
});
