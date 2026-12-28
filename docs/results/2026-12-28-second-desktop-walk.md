# Result: the second desktop walk of the screens nobody had walked

- Date: 2026-12-28
- Backlog: PILOT-198
- Kind: user study
- Commit: the branch that merged batch-7 (dfb63ffa) plus this task's fixes
- Environment: macOS, headless Chrome through Playwright 1440 by 900 and 1280 by 720, light and dark, the app on the fake API
- Data: the fake API only

## Question

What is confusing, broken or ugly on the screens that the walk of PILOT-182 (the desktop walk fixes) left out?

## Method

A script opened each address at both sizes and both themes and measured landmarks, headings, sideways scrolling, clipped text, layout shift, console errors and axe findings. It pressed Tab 30 times at 1440 by 900 light. A second script opened dialogs by keyboard, pressed Escape and submitted empty forms. A few final screenshots were looked at by eye.

Walked: sign-in (every scene), sign-up, invitation (landing, account, unknown and missing token), setup step one, study home, study join, study console, Team timing (the KPI page), a shared report link that does not exist, Admin projects, storage and API access, all nine settings sections, the comments page of a task.

Not reached or only partly reached: a shared report that does open was not walked by script (the report-links browser test covers it). Setup steps two to five, the study task window and replay, the sign-in passkey and lock flows on a real identity provider, and the dark theme keyboard pass were not walked by hand. Loading and error states were checked through the existing failed-loads browser tests and code, not by eye. Nothing was walked on the real API or the deployed app.

## Results

Severity is high (a person is blocked or misled), medium (slower or confusing) or low (polish).

| # | Screen | What is wrong | Severity | State |
|---|--------|---------------|----------|-------|
| 1 | Invitation, account step | Name, password and specialty fields were saved nowhere, and the password was prefilled with a made-up value next to a fixed "Strong" meter | high | fixed |
| 2 | Invitation, account step | A refused join showed no message beside the button, and a signed out person had no way to sign in and come back | high | fixed |
| 3 | Invitation, account step | Unticking the terms box did not hold back the join | high | fixed |
| 4 | Invitation, landing | Decline only showed a "(mock)" notice that claimed the inviter was told | high | fixed by removing it |
| 5 | Invitation, account step | A second link named one hospital's single sign-on and did the same as the main button | medium | fixed by removing it |
| 6 | Setup at 1280 by 720 | The right column was wider than the window, so the Next button, the third role card and the hint were cut off | high | fixed in the shared auth layout |
| 7 | Sign-in | An empty or half filled form answered "The email or password is wrong" | medium | fixed |
| 8 | Sign-up | What is wrong showed in one banner at the bottom instead of beside the field | medium | fixed, the shared auth field takes an error |
| 9 | Comments page of a task | A mock on a real address: fixed AI set name, a made-up pin over a still picture, a close button that does nothing. The annotate More menu "Ask for a second opinion" leads to it | high | open, product choice |
| 10 | Admin API, tokens | Revoke acts on one click with no confirm, and focus falls to the page body afterwards | medium | open, product choice |
| 11 | Connect a model, template editor | No `main` landmark | medium | fixed |
| 12 | Setup, shared report refusal | No `h1` | medium | fixed |
| 13 | Study join | The tab title was only "Parfocal" | low | fixed |
| 14 | Admin projects, storage, API and Team timing | Card titles jumped from `h1` to `h3` | low | fixed in the shared table card and zone title |
| 15 | Two annotate wizards | The wizard behind "Annotate these slides" after an upload differs from the main new task wizard | medium | open, product choice |
| 16 | Admin AI models, upload error report, formats drawer, viewer flow | Messages that end in "(mock)" are still in the code of these real screens, seen in code and not walked here | medium | open, outside this walk |
| 17 | Admin pages with actions | Table columns that hold buttons have an empty header | low | open |
| 18 | Every page inside the app shell | The `main` landmark sits inside the "Page content" region | low | open |
| 19 | Admin API, study console, settings | Small layout shifts while loading (0.11, 0.10 and 0.05 cumulative) | low | open |
| 20 | Settings | The dialog has an `h2` title and no `main` of its own, which is usual for a modal over an inert page. Its search field showed no ring to the script | low | open |
| 21 | Invitation, account step | The terms box starts ticked | low | open, kept as it was |
| 22 | Sign-in lock, expired and no access scenes | Draft scenes with "(mock)" texts, reachable only by typing the address. The real lock is a separate part | low | open |

## Interpretation

The worst faults sat in onboarding, which no earlier walk had opened. Escape and focus return worked for the new token, new project and settings dialogs, and no settings dialog opened by the shortcut let focus out.

## Follow-ups

- TODO owner choice for finding 9, the comments page. (a) Remove "Ask for a second opinion" and send the old address to the viewer's Comments tab, recommended because [ADR 0060](../adr/0060-no-sign-out-permissions-or-guest-scope.md) (no sign out permissions or guest scope) removed second opinions. (b) Build a real comments page. (c) Leave it.
- TODO owner choice for finding 15, the two wizards. (a) Point "Annotate these slides" and the tour at the main wizard with Annotate chosen and remove the second one, recommended. (b) Keep both and give them the same steps and names.
- TODO owner choice for finding 10. (a) Ask "Yes, revoke" inside the button, as Team nudge all does, recommended. (b) Keep one click.
- TODO owner choice for finding 1. Accepting an invitation now asks only for consent. Building a real account step on the invite page would need the identity provider.
