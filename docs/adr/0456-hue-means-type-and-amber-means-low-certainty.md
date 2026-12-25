# 0456. Hue means the type, and amber means low certainty

- Date: 2026-12-24
- Status: Accepted
- Deciders: owner, who approved the proposal on 2026-12-24
- Changed on 2026-12-25 by PILOT-116 (the AI's answer without the bar): certainty has no bar any more, the rules on colour stay
- Backlog: PILOT-097 (the AI's sentence shows the type as a coloured badge and the certainty at a glance)

## Context

The type had to be read from the AI's sentence, and the colour setting for confidence used a scale from green to red. Red is already the tumor class and the Disagree colour, and a green 100% pushes people to agree.

## Decision

- A cell or region type always has its project class colour, on the outline, the strip circle and the badge. `typeColour` in `apps/web/src/screens/review/current-type.ts` is the one place that picks it.
- Certainty is neutral text, or a neutral disc when the setting is colour. Only the bands unsure and doubtful, below 55%, turn amber and carry a warning mark. This holds for every confidence setting, the colour one included.
- Colour never stands alone. The type name and the number or word stay in the text.
- `TypeBadge`, `Certainty`, `CertaintyMark` and `AiAnswer` in `packages/ui/src/components/ai-call.tsx` are the only components that draw this.

## Consequences

- The green to red band colours are gone from the web app. The viewer engine still exports its own, which nothing in the app uses.
- A new screen that names an AI type uses `TypeBadge` and does not style its own.
