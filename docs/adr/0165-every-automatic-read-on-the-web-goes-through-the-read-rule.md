# Every automatic read on the web goes through the read rule

2026-11-29 (mattpocock/cookout#1024; Matt, board msg 8980: "Threads are marked read only while the page is visible and focused, on every path."). The Inbox already read a thread or channel only through the read rule (`unread`'s `Reading`): its newest message is acked once it has been on screen for 2 s with the page visible and its window focused. The board store acked on its own elsewhere: a channel page acked its newest message when it loaded, read again or heard a top-level message live, and a thread panel acked its latest message when it loaded, read again or heard a reply live. So a thread left open in a window behind another one marked each new reply read as it came. We decided the board store acks nothing by itself. The channel view and the thread panel each read through a reader on the same rule (`useChannelFeedReader`, and `useThreadReader` with the Inbox's key for that thread), calling `channelPages.ack` and `threads.ack`. Explicit actions stay instant: Mark read, the keyboard shortcuts, Mark channel read, Mark all read, and a message of one's own (a reply or a post), which the rule acks at once.

## Consequences

- **Catching up no longer acks.** This replaces the "Catching up reads, so it acks" consequence of `docs/adr/0068-a-page-catches-up-by-reading-again.md`: an open channel or thread reads again on a link back, and what it brings is read once the rule says so.
- **Only `page-focus` reads focus.** The lint rule `web-rules/page-focus-owner` refuses `document.visibilityState` and `document.hasFocus()` outside `app/modules/page-focus`, so no path can check focus its own way.
- **Opening a channel and leaving it within 2 s leaves it unread**, as in the Inbox.
