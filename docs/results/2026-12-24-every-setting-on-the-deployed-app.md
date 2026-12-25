# Every setting on the deployed app

PILOT-106 (every setting looks right and does what it says), run on 2026-12-24 against `app.parfocal.eu` v0.126.4 with the agents' own test accounts (researcher, reviewer-a, viewer). Every changed value was restored and compared after each script.

Pass means the value saves, survives a reload, reaches a second browser when the row is personal, and its effect was seen where it is used or the row has no effect to see. "Saved" alone means the effect was not checked here. Fixed means it failed on v0.126.4 and is fixed in the same change, with a test that failed first. The first ten fixes went live in v0.127.0. A second pass the same day checked the effects on v0.127.0 and removed or repaired the settings that did nothing (PILOT-109). Those later changes are marked "not deployed".

## Faults that reach every setting

| Fault | Result |
|---|---|
| The first change of a row sends the value and the "hint seen" mark at once, and the server merged each into the old document, so one overwrote the other. Density, Lengths, Panel while moving, Outline display, Confidence wording and Outline model tier were lost this way | fail, fixed |
| A save that fails leaves the new value shown and says nothing | fail, fixed |

## Previews

| Preview | Seen against the real thing | Result |
|---|---|---|
| Tools drawing (Left rail, Bottom dock) | the viewer puts the tools where the drawing does | pass |
| Confidence wording example | it showed "probably Tumor" and "right about 8 in 10 times", which no review ever says. It now prints the review sentence | fail, fixed (not deployed) |
| Camera "Try it" | one wheel notch zooms 1.25 times in the preview and 1.23 in the viewer, at speed 200 it is 1.41 and 1.38. Coasting and jumps were not compared | pass |

## Personal settings

| Setting | Changed to | Seen | Result |
|---|---|---|---|
| Theme | Light | page theme light, kept on reload, stays on this computer | pass |
| Slide brightness | 110 and 60 | slide dimmed and the bar says 60% | pass |
| Density | Compact | viewer dense, kept after the first fix | pass |
| Motion | Reduced | page motion reduced | pass |
| Text size | Large | root font 16 px to 18.4 px | pass |
| Class colors | Color-blind safe | slide colors and the Display tab change | pass |
| Object opacity | 30 | slide and the Display tab slider change | pass |
| Confidence shown as | Hidden, Word, Color | Hidden left scores on several screens and Word and Color changed nothing in the Review list. One rule now serves every screen: Color draws the certainty bar of ADR 0456 (hue means the type, amber means low certainty), Word reads as a number for an uncalibrated model and the row says so (`settings-hidden-scores.spec.ts`) | fail, fixed (not deployed) |
| Heatmap opacity | 40 | the layer starts with it (`settings-display-rows.spec.ts`, fake API, no slide with a heatmap on the deployed app) | pass |
| Heatmap colors | Turbo | the same | pass |
| Lengths | Always µm | a ruler of 12.60 mm reads in µm | pass |
| Magnification label | µm per pixel | bar shows µm per pixel | pass |
| Language | none | only English can be picked, as intended | pass |
| Show all hints again | pressed | the seen list emptied, then restored | pass |
| Preset keys | removed | it could only ever list "Task default" | removed (not deployed) |
| Your presets | button | closes Settings and opens the Display tab of the task | pass |
| Signature block | removed | nothing read it | removed (not deployed) |
| Home | Review, Research, Side by side | the home shows a different first block for each | pass |
| Tools | Bottom dock | dock at the bottom | pass |
| Side panel width | Wide | panel 340 px to 420 px | pass |
| Hide the side panel | on | panel gone, one tab left | pass |
| Panel while moving | Hides while panning | panel hides during a drag and returns, stays put on the default | pass |
| Minimap | Always and Never | shown and hidden | pass |
| Pinned slide strip | on | no strip anywhere in the live viewer, it existed only on the fake one. Now under the top bar of a task's review | fail, fixed (not deployed) |
| Outline display | Bands | each mode draws its own way (`outline-modes.spec.ts`, fake API) | pass |
| Confidence wording | all five | Hidden and Color drop the percentage from the sentence. Words and Frequency read as numbers because no model here is calibrated. Hidden left the score in the Review list and region tag, fixed (not deployed) | fail, fixed (not deployed) |
| Default display preset | none | listed only "Task default" and nothing read it. It now lists your own presets and the review opens with the chosen one | fail, fixed (not deployed) |
| Decision cutoff | locked | lock and "Set by your lab for everyone" | pass |
| Outline model tier | Best, Good, Fast | Smart select started on Good whichever of the three was saved. Outlines now start on the saved tier, and the default is Good because Best starts a paid GPU | fail, fixed |
| Model warnings | off | the block leaves the task (`settings-blocks.spec.ts`, fake API) | pass |
| Track record block | off | no fixture and no deployed slide has a track record to hide | not checked |
| Calibration details block | off | the block leaves the task (`settings-blocks.spec.ts`, fake API) | pass |
| Main input device | all five | the Display tab shows that device's controls. The row says "on the slide" | pass |
| Mouse wheel | Pan | wheel moves the slide, magnification unchanged | pass |
| Double-click | Last two magnifications | 0.6, 1.19, 0.6, 1.19 against 0.6, 1.19, 2.4, 4.8 on the default | pass |
| Pan and zoom speed | 200 | one notch zooms 0.6 to 0.83 against 0.74 | pass |
| Dead zone | 15 | a scripted stick at 0.12 moves the slide at 10 and not at 15 | pass |
| Invert zoom direction | on | wheel up zooms out | pass |
| SpaceMouse rotation | on | written now, no SpaceMouse to twist | not checked |
| Camera feel | Instant | different frame after one notch | pass |
| Coasting | off | a scripted drag shows no glide on the default either, and this Mac script cannot fling fast enough to compare | not checked |
| Animated jumps | off | Fit passes through nine magnifications on, one jump off | pass |
| Zoom anchor | View centre | a different view after the same notch | pass |
| Objective detents | on | the readout stops on 5 instead of passing it | pass |
| Show (shortcut list) | Conflicts | a view filter | pass |
| Single-letter shortcuts | off | L no longer picks Measure | pass |
| Match keys by position | off | the key in L's place typing another letter no longer picks Measure | pass |
| Whole slide key | Tap toggles | Z keeps the whole slide open, on hold it closes on release | pass |
| Shortcut preset | QuPath | M picks Select instead of nothing | pass |
| Rebinding | ruler on Y | Y picks Measure | pass |
| Reset all, Import, Export | a rebound key | export held it, reset cleared it, import brought it back, then restored | pass |
| A task, a mention, a reply, a run, a due date | Quiet | the server routes by the saved channels (`test_notifications.py`, `test_scheduled_sweeps.py`, local database, no mail sent) | pass |
| A STAT task is given to me | Bell, Quiet | Email did the same as Bell, the choice is gone | fail, fixed (not deployed) |
| Sound for STAT tasks | off | the chime gate is covered by its unit tests, no STAT task was sent to a person | pass |
| A reviewer submits a slide of my task | removed | no such notification exists | removed (not deployed) |
| Initials while sharing | removed | nothing read it | removed (not deployed) |
| Share usage statistics | off | saved on the server and in the second browser | pass |
| Lock after | locked | 240 min with "Set by your lab" | pass |
| Passkeys | not touched | the rules of this walk forbid changing passkeys on the deployed app, `passkeys.spec.ts` covers the fake API | not checked |
| Other devices | Sign out | signs the others out on the fake API (`settings.spec.ts`), pressing it on the deployed app would end other runs | pass |
| Name | name plus "check" | kept on reload, then restored | pass |
| Email, Role, Workspace | read only | locked with the reason | pass |

## The dialog

| Check | Seen | Result |
|---|---|---|
| Filter "zoom" and a word with no match | sections narrow with counts, then "Nothing matches" with a clear button | pass |
| Esc | clears the filter first, then closes | pass |
| Tab and arrows | focus stays in the dialog, arrows move a radio group and apply it | pass |
| 1440 and 820 px wide, all nine sections | no cut text and no sideways scroll by measurement | pass |
| Light and dark | light only was measured here, dark is covered by `theme.spec.ts` | not checked |
| Long names and loading | not checked | not checked |
| Reset to default | only Shortcuts has a reset, other rows are put back by picking the default | not checked |

## Project Settings tab (Scanner format comparison)

| Setting | Changed to | Seen | Result |
|---|---|---|---|
| Name | name plus "x" | saved, shown after reload | pass |
| Color | the next color | saved on the server | pass |
| Protocol | a test line | saved, shown after reload, restored | pass |
| Blind review | off | saved. Its effect needs a new review task, which would notify real members | not checked |
| Hide the AI for a first read | on | the same reason | not checked |
| Study template | another template | the same reason | not checked |
| Regions overlap and cell distance | 0.55 and 4.5 | saved. Its effect needs a new result set imported into a real project | not checked |
| Add a class | "Pilot check" | the toast said it is a class, no request was sent and it was gone after reload. It is now saved on the server (`project-add-class.spec.ts`) | fail, fixed |
| Edit the form, Invite people, Manage | followed the links | a researcher without admin rights landed on "You do not have admin rights". The links now show only to workspace admins and open the study templates, the invite dialog and the API section (`viewer-entry-points.spec.ts`) | fail, fixed |
| Automatic imports, last arrival | read | raw text "today 2026-12-23T21:01:30.882205+00:00" | fail, fixed |
| Delete project | not pressed | the walk deletes nothing | not checked |
| Viewer and reviewer | Blind review pressed as viewer | the server refuses with 403, the message said "Try again" | fail, fixed (message) |
| Viewer and reviewer | the tab opens | every control except delete and protocol looked editable. The page now says who can change the settings and offers no controls (`project-read-only.spec.ts`) | fail, fixed |

## Workspace settings and security under Admin

No agents' admin test account exists, so nothing was changed on the deployed app (PILOT-111, the Admin settings walk). Researcher, reviewer and viewer see a page that says admin rights are needed, which passes. In local dev the rows ran on the fake API (`admin-*.spec.ts`) and on the local database (`test_settings.py`, `test_retention.py`, `test_announcements.py`, `test_model_tiers.py`, `test_security_contact.py`, all passed). That is not a walk of each row, so they count as not checked.

| Setting | Result |
|---|---|
| Logo, logo color, email domain, join policy | not checked |
| Lock after inactivity, Sign-in lasts | not checked |
| Security contact | not checked |
| Classes of new projects, Study template of new tasks | not checked |
| Decision cutoff | not checked |
| Tumor share cutoff, Cell slides, Sentinel nodes | not checked |
| Usage statistics | not checked |
| Model tiers | not checked |
| Announcements | not checked |
| Retention | not checked |
| Two factors for everyone, Single sign-on | not checked |

## Checked again on v0.138.0 and v0.139.0

2026-12-25 and 2026-12-26, in the live viewer on the deployed app, for the rows that only the old screens or the fake API had passed (PILOT-127, every review choice works in the live viewer).

| Setting | What was seen | Result |
|---|---|---|
| Model warnings | the warning leaves the review panel and comes back | pass |
| Calibration details block | leaves and comes back | pass |
| Track record block | no reviewed slide there has a track record, the browser test covers it | not checked live |
| Order | Largest first, Random and AI order give three sequences. Least sure first equals AI order on Cell typing tour, because that order already starts with the least sure cell | pass |
| Answer buttons | move under the slide and back into the card | pass |
| Confidence shown as | each choice saves. Hidden takes the calibration block away, but the zones list kept the average certainty, fixed in v0.139.0 | fail, fixed |
| Pinned slide strip | appears with the three slides of the task and goes away | pass |
