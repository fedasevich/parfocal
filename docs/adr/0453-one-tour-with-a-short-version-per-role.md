# 0453. One tour, with a short version that follows the person's role

- Date: 2026-12-23
- Status: Accepted
- Deciders: agent, under the owner's request of 2026-12-23
- Backlog: PILOT-107 (take the tour works from start to end for every role). Replaces [ADR 0277](0277-guided-tour-and-help.md) (the guided tour is ten fixed steps), except its Help dialog and the `tour_progress` setting.

## Context

The owner reported that the Take the tour button is broken. On the deployed app the ten fixed steps were the same for everyone. Step 1 stayed on Home with a small card in the corner, seven steps rang nothing, reviewers were sent to pages that refuse them, and at the sign-off step the page's modal window hid the tour card from the keyboard and screen readers, so Enter and Escape acted on that window. The app also had a second tour (PILOT-013, a guided tour over the real app) that rings real controls.

## Decision

- "Take the tour" on Home and in Help plays a short tour on the engine of "Tour of the app". The old card and its steps are removed.
- When it starts, the app looks up what the person can open and plans 4 to 10 steps from that. A step whose page or control is not there for them is left out. The plan holds plain routes and never switches accounts.
- `tour_progress` keeps its range from 0 to 10. It holds the step the person stopped at, and 10 means finished or declined.
- The short tour never opens a page that is a modal window. In the full tour the sign-off and settings windows are not modal while a tour runs.

## Consequences

- A new step needs an entry in `short-tour-steps.ts` and a condition in `short-tour-plan.ts`.
- Starting asks the API for projects, tasks and adjudications, which took 0.8 to 4.4 seconds on the deployed API. The button shows a spinner meanwhile.
- If someone's work changes between stopping and resuming, the plan changes too and the tour resumes at the same step number.
