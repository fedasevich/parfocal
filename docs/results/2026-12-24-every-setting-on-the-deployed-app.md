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
| Confidence shown as | Hidden, Word | Hidden left scores in a task's Review list and on the region tag, fixed (not deployed). Word and Color change nothing in that list | fail, partly fixed |
| Heatmap opacity | 30 | the Display tab follows, no slide with a heatmap | not checked |
| Heatmap colors | Turbo | the Display tab follows, no slide with a heatmap | not checked |
| Lengths | Always µm | ruler read 12.60 mm on the default, the µm run measured under 1 mm (`display-settings.spec.ts` covers the format) | not checked |
| Magnification label | µm per pixel | bar shows µm per pixel | pass |
| Language | none | only English can be picked, as intended | pass |
| Show all hints again | pressed | the seen list emptied, then restored | pass |
| Preset keys | removed | it could only ever list "Task default" | removed (not deployed) |
| Your presets | not pressed | needs an open task | not checked |
| Signature block | removed | nothing read it | removed (not deployed) |
| Home | Review, Research, Side by side | the home shows a different first block for each | pass |
| Tools | Bottom dock | dock at the bottom | pass |
| Side panel width | Wide | panel 340 px to 420 px | pass |
| Hide the side panel | on | panel gone, one tab left | pass |
| Panel while moving | Hides while panning | panel hides during a drag and returns, stays put on the default | pass |
| Minimap | Always and Never | shown and hidden | pass |
| Pinned slide strip | on | no strip anywhere in the live viewer, it existed only on the fake one. Now under the top bar of a task's review | fail, fixed (not deployed) |
| Outline display | Bands | saved, no run on screen with unsure outlines | not checked |
| Confidence wording | all five | Hidden and Color drop the percentage from the sentence. Words and Frequency read as numbers because no model here is calibrated. Hidden left the score in the Review list and region tag, fixed (not deployed) | fail, fixed (not deployed) |
| Default display preset | none | listed only "Task default" and nothing read it. It now lists your own presets and the review opens with the chosen one | fail, fixed (not deployed) |
| Decision cutoff | locked | lock and "Set by your lab for everyone" | pass |
| Outline model tier | Fast | saved, smart select not run | not checked |
| Model warnings | off | no slide with a warning (`viewer-model-warnings.spec.ts`) | not checked |
| Track record block | off | no track record for the typer on screen (`settings-ai.spec.ts`) | not checked |
| Calibration details block | off | no calibration record on screen | not checked |
| Main input device | all five | the Display tab shows that device's controls. The row says "on the slide" | pass |
| Mouse wheel | Pan | wheel moves the slide, magnification unchanged | pass |
| Double-click | Last two magnifications | 0.6, 1.19, 0.6, 1.19 against 0.6, 1.19, 2.4, 4.8 on the default | pass |
| Pan and zoom speed | 200 | one notch zooms 0.6 to 0.83 against 0.74 | pass |
| Dead zone | 15 | a scripted stick at 0.12 moves the slide at 10 and not at 15 | pass |
| Invert zoom direction | on | wheel up zooms out | pass |
| SpaceMouse rotation | on | written now, no SpaceMouse to twist | not checked |
| Camera feel | Instant | different frame after one notch | pass |
| Coasting | off | a scripted fling showed no glide on the default either, so nothing can be compared | not checked |
| Animated jumps | off | Fit passes through nine magnifications on, one jump off | pass |
| Zoom anchor | View centre | a different view after the same notch | pass |
| Objective detents | on | the readout stops on 5 instead of passing it | pass |
| Show (shortcut list) | Conflicts | a view filter | pass |
| Single-letter shortcuts | off | L no longer picks Measure | pass |
| Match keys by position | off | the key in L's place typing another letter no longer picks Measure | pass |
| Whole slide key | Tap toggles | Z keeps the whole slide open, on hold it closes on release | pass |
| Shortcut preset | QuPath | M picks Select instead of nothing | pass |
| Rebinding | ruler on Y | Y picks Measure | pass |
| Reset all, Import, Export | not pressed | fake API specs only | not checked |
| A task, a mention, a reply, a run, a due date | Quiet | the server routes by the saved channels (`test_notifications.py`, `test_scheduled_sweeps.py`, local database, no mail sent) | pass |
| A STAT task is given to me | Bell, Quiet | Email did the same as Bell, the choice is gone | fail, fixed (not deployed) |
| Sound for STAT tasks | off | no STAT task sent, the gate has unit tests | not checked |
| A reviewer submits a slide of my task | removed | no such notification exists | removed (not deployed) |
| Initials while sharing | removed | nothing read it | removed (not deployed) |
| Share usage statistics | off | saved on the server and in the second browser | pass |
| Lock after | locked | 240 min with "Set by your lab" | pass |
| Passkeys | not touched | never changed on the deployed app (`passkeys.spec.ts`) | not checked |
| Other devices | not pressed | it would end other runs' sessions | not checked |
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
| Protocol | not saved | empty, `project-settings.spec.ts` covers it | not checked |
| Blind review | off | saved, the new task flow was not walked to the step that reads it | not checked |
| Hide the AI for a first read | on | saved, the same | not checked |
| Study template | another template | saved on the server, the same | not checked |
| Regions overlap and cell distance | 0.55 and 4.5 | saved on the server, needs a new result import | not checked |
| Add a class | "Pilot check" | the toast says it is a class, no request is sent and it is gone after reload | fail |
| Opinion form, Invite people | followed the link | a researcher without admin rights lands on "You do not have admin rights" | fail |
| Automatic imports, last arrival | read | raw text "today 2026-12-23T21:01:30.882205+00:00" | fail, fixed |
| Delete project | not pressed | shown to the owner only | not checked |
| Viewer and reviewer | Blind review pressed as viewer | the server refuses with 403, the message said "Try again" | fail, fixed (message) |
| Viewer and reviewer | the tab opens | every control except delete and protocol looks editable | fail |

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
