# @bundsh/notify

Tells you through your system when a session finishes, fails or needs you, while you look at something else.

The plugin is on by default, but it stays silent until you switch it on: open **Settings > General**, find **Notifications**, and turn on **System notifications**. Your browser then asks for its permission, and a first notification shows that it works. To remove the switches as well, run `bundsh plugin disable notify` and restart `bundsh`.

## What it tells you

| Notification | When |
| --- | --- |
| **Finished** | The agent ended its work |
| **Failed** | The work stopped with an error |
| **Needs your approval** | A tool call waits for you |
| **Has a question** | The agent asked you something |
| **Has a plan to review** | A plan waits for your answer |

Below that is the title of the session. A click opens it. The notification goes away when you read the session or answer.

- You hear nothing about the session that you are looking at.
- It waits for one to one and a half seconds first. A request that Auto mode answers in that time stays silent.
- Child agents report only when they need an answer. Their end is a matter for the session that started them.
- With several tabs open, one of them notifies.

**Notification sound** turns off the sound. Your system may have rules of its own, such as a focus mode.

## Limits

- **A page must be open.** It can be in the background or minimized, but with no page there is nobody to notify. Browsers slow down pages in the background, so a notification can come late.
- **The choice belongs to one browser and one address.** Another browser, or another port, starts switched off.
- Browsers allow notifications only on `localhost` or over HTTPS, and Chrome on Android does not let a page show them.
- **It is not tested in the window of `bundsh desktop`.** Where a window has no notifications, the switch says so and stays off.
- A session that you mark as unread by hand is not reported.

## Privacy

Makes no network requests. A notification can appear on a lock screen, and your system may keep a list of them or show them on your other devices. That is why it holds only the title of the session and the reason, never a message, a command or a question. The title often comes from your first message.

A click opens the session and nothing else. Approvals and questions are answered on the page.

The two choices are saved in the browser, not in your profile.

## For developers

`src/watcher.ts` decides when, and knows nothing about the browser. `src/client` reads the engine's `uiSession.sessionStatus`, and registers in the slot `settings.general.group.notifications.item`. The key of a pending request counts per tab, so tabs tell each other session ids over a `BroadcastChannel`, not keys.

The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src`, run `bun scripts/build-notify.ts`.

## Origin

Written for bundsh.
