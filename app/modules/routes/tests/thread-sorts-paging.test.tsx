import { expect, it } from "vitest";
import { feedShows, olderRepliedIn, sortOpened, sortedBy } from "./thread-sorting.ts";
import { alertSaying } from "./alerts.ts";
import { fireEvent } from "@testing-library/react";
import { inPane } from "./regions.ts";
import { openAt } from "./render.tsx";
import { postedIn } from "./feed.ts";
import { revocableView } from "./identities.ts";

it("the Load older messages button under Recently active loads the next less active threads", {
  timeout: 10_000,
}, async () => {
  expect.hasAssertions();

  const texts = ["Older.", "Newer."];
  const posted = await olderRepliedIn({ channel: "web-sort-older", texts });
  const close = await sortOpened({ ...posted, pageSize: 1 });
  await sortedBy("Recently active");
  await feedShows({ shown: ["Older."], texts });
  fireEvent.click(await inPane().findByRole("button", { name: "Load older messages" }));

  await feedShows({ shown: ["Newer.", "Older."], texts });

  close();
});

it("a refused sorted page says the messages couldn't load", { timeout: 10_000 }, async () => {
  expect.hasAssertions();

  await postedIn({ channel: "web-sort-refused", closed: [], texts: ["One."] });
  const viewer = await revocableView({
    methods: ["listMessages"],
    revoked: "web-sort-rotated",
    viewer: "web-sort-viewer",
  });
  const close = await sortOpened({ channel: "web-sort-refused", reader: viewer.client });
  await viewer.revokeCredential();
  await sortedBy("Recently active");

  await expect(alertSaying("Couldn't load the messages")).resolves.toHaveProperty(
    "textContent",
    expect.stringMatching(/^Couldn't load the messages \(token_unknown\)/u),
  );

  close();
});

it("with no browser storage the chosen sort still holds while the channel is open", { timeout: 10_000 }, async () => {
  expect.hasAssertions();

  const texts = ["Older.", "Newer."];
  const posted = await olderRepliedIn({ channel: "web-sort-unkept", texts });
  const close = openAt({ client: posted.reader, hash: `#/channels/${posted.channel}` });
  await sortedBy("Recently active");

  await feedShows({ shown: ["Newer.", "Older."], texts });

  close();
});
