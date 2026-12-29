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

Second round, after v0.150.9: setup steps two to five, a shared report that opens, the study task window and the replay, and a keyboard pass in the dark theme for every screen of this walk.

Not reached: the sign-in passkey and lock flows on a real identity provider. Loading and error states were checked through the failed-loads browser tests and code, not by eye. Nothing was walked on the real API or the deployed app.

What still says "(mock)" in `apps/web/src` is reachable only with the prototype tools: the two lock scene messages in the sign-in screen, the CSV template button of the formats drawer in the draft upload flow (the real upload wizard does not show it), the error report button of the draft check step and the draft "add a result set" flow. The draft flows have no server action behind them.

## Results

Severity is high (a person is blocked or misled), medium (slower or confusing) or low (polish).

| # | Screen | What is wrong | Severity | State |
|---|--------|---------------|----------|-------|
| 1 | Invitation, account step | Name, password and specialty fields were saved nowhere, and the password was prefilled with a made-up value next to a fixed "Strong" meter | high | fixed |
| 2 | Invitation | A refused join showed no message beside the button, and a new person lost the invitation on the way through sign-in and sign-up | high | fixed, the return address now travels through both and the email code, and only the invitation-for-someone-else code asks for another address |
| 3 | Invitation and sign-up | The terms box started ticked and did not hold back the invitation join | high | fixed, both start unticked and say so beside the box |
| 4 | Invitation, landing | Decline only showed a "(mock)" notice that claimed the inviter was told | high | fixed by removing it |
| 5 | Invitation, account step | A second link named one hospital's single sign-on and did the same as the main button | medium | fixed by removing it |
| 6 | Setup at 1280 by 720 | The right column was wider than the window, so the Next button, the third role card and the hint were cut off | high | fixed in the shared auth layout |
| 7 | Sign-in | An empty or half filled form answered "The email or password is wrong" | medium | fixed |
| 8 | Sign-up | What is wrong showed in one banner at the bottom instead of beside the field | medium | fixed, the shared auth field takes an error |
| 9 | Comments page of a task | A mock on a real address: fixed AI set name, a made-up pin over a still picture, a close button that did nothing. The annotate More menu "Ask for a second opinion" led to it | high | fixed, the menu item and the mock are gone and the address opens the slide with its Comments tab |
| 10 | Admin API, tokens | Revoke acted on one click with no confirm, and focus fell to the page body afterwards | medium | fixed, it asks once inside the button and focus goes to New token |
| 11 | Connect a model, template editor | No `main` landmark | medium | fixed |
| 12 | Setup, shared report refusal | No `h1` | medium | fixed |
| 13 | Study join | The tab title was only "Parfocal" | low | fixed |
| 14 | Admin projects, storage, API and Team timing | Card titles jumped from `h1` to `h3` | low | fixed in the shared table card and zone title |
| 15 | Two annotate wizards | The wizard behind "Annotate these slides" after an upload differs from the main new task wizard | medium | open, product choice |
| 16 | Admin AI models, Test on a lab model | It only showed a "(mock)" message with made-up cell numbers | high | fixed, it calls the server's test and says what came back |
| 17 | Pages with action columns | Table columns that hold buttons had an empty header | low | fixed in the shared table head |
| 18 | Every page inside the app shell | The `main` landmark sat inside the "Page content" region | low | fixed, the scroll area is a named group. The axe best-practice rule "region" now names that focusable group instead |
| 19 | Admin API and projects, study console, Home behind Settings | Layout shifted while loading (0.11, 0.04, 0.10 and 0.05 cumulative) | low | fixed, now at most 0.03 |
| 20 | Settings | The dialog has an `h2` title and no `main` of its own, which is usual for a modal. The search field shows focus through its border, which the script did not count | low | no change |
| 21 | Invitation landing | "Accept and create my account" opened the join step even for a signed out person | medium | fixed, a signed out person goes to sign-up |
| 22 | Sign-in lock scenes | Draft scenes with "(mock)" texts were reachable by typing the address | low | fixed, only the prototype tools reach them now |
| 23 | Shared report that opens, 1280 by 720 | The numbers table was wider than the page column and cut its last value | medium | fixed, the column is wider |
| 24 | Shared report that opens | Card titles jumped from `h1` to `h3` | low | fixed |
| 25 | Study replay | The keyboard went into the recorded picture of the screen | medium | fixed, the picture is inert |
| 26 | Study console, participant replay | Focus was lost on opening and closing a replay | medium | fixed |
| 27 | Home | The side column jumped while activity and project members loaded | low | fixed. The app tour offer was fixed by PILOT-202 (the last small faults of the walk), see 30 |
| 28 | Study console | Two sections share the name "Uploaded results" | low | fixed, the two tables are named Results per task and Results per participant and only the whole section keeps Uploaded results |
| 29 | Slide viewer after the old comments address, side panel | The canvas and the resize handle show no focus ring to the script | low | fixed, both show an inside accent outline for the keyboard only |
| 30 | Home | The app tour offer arrives late and moves the content | low | fixed, Home draws the offer itself in the same frame as the rest. Home with the offer shifted 0.041 before and under 0.02 now, without it 0.005 |
| 31 | Admin AI models, 1280 by 720 | The hint in the cost per slide box was cut to "$ per sli" | low | fixed |

## Interpretation

The worst faults sat in onboarding, which no earlier walk had opened. Escape and focus return worked for the new token, new project and settings dialogs, and no settings dialog opened by the shortcut let focus out.

## Follow-ups

- TODO owner choice for finding 15, the two wizards. (a) Point "Annotate these slides" and the tour at the main wizard with Annotate chosen and remove the second one, recommended. (b) Keep both and give them the same steps and names.
- TODO owner choice for finding 1. Accepting an invitation now asks only for consent. (a) Keep that step, recommended. (b) Drop it and join from the landing page.
