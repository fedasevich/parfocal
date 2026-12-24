# Every setting on the deployed app

PILOT-106 (every setting looks right and does what it says), run on 2026-12-24 against `app.parfocal.eu` v0.126.4 with the agents' own test accounts (researcher, reviewer-a, viewer). Every changed value was restored and compared after each script.

Pass means the value saves, survives a reload, reaches a second browser when the row is personal, and its effect was seen where it is used or the row has no effect to see. "Saved" alone means the effect was not checked here. Fixed means it failed on v0.126.4 and is fixed in the same change, with a test that failed first. The fix is not deployed.

## Faults that reach every setting

| Fault | Result |
|---|---|
| The first change of a row sends the value and the "hint seen" mark at once, and the server merged each into the old document, so one overwrote the other. Density, Lengths, Panel while moving, Outline display, Confidence wording and Outline model tier were lost this way | fail, fixed |
| A save that fails leaves the new value shown and says nothing | fail, fixed |

## Personal settings

| Setting | Changed to | Seen | Result |
|---|---|---|---|
| Theme | Light | page theme light, kept on reload, stays on this computer | pass |
| Slide brightness | 110 and 60 | kept on reload, slide dimmed at 60 and the bar says 60% | pass |
| Density | Compact | viewer dense, but lost on reload | fail, fixed (lost save) |
| Motion | Reduced | page motion reduced, kept on reload | pass |
| Text size | Large | root font 16 px to 18.4 px, kept on reload | pass |
| Class colors | Color-blind safe | saved, slide colors not checked here (`settings-display-rows.spec.ts`) | saved |
| Object opacity | 90 | saved, effect not checked here (`display-without-task.spec.ts`) | saved |
| Confidence shown as | Hidden | saved, effect not checked here | saved |
| Heatmap opacity | 80 | saved, no heatmap opened | saved |
| Heatmap colors | Turbo | saved, no heatmap opened | saved |
| Lengths | Always µm | lost on reload, and no length over 1 mm on screen to compare | fail, fixed (lost save) |
| Magnification label | µm per pixel | bar shows µm per pixel, kept on reload and in a second browser | pass |
| Language | none | only English can be picked, as intended | pass |
| Show all hints again | not pressed | would reset another run's account state | not checked |
| Preset keys | read only | only "Task default" listed, no own preset on the account | not checked |
| Your presets | not pressed | needs an open review task | not checked |
| Signature block (Review and Account) | off and on | saves, but nothing in the web app or the API reads it | fail |
| Home | Side by side, Review, Research | saves, the home of this account shows the getting started page in each | saved |
| Tools | Bottom dock | dock at the bottom, kept in a second browser | pass |
| Side panel width | Wide | panel 340 px to 420 px | pass |
| Hide the side panel | on | panel gone, one tab left to reopen it | pass |
| Panel while moving | Hides while panning | lost on reload, panning not tried (`panel-while-moving.spec.ts`) | fail, fixed (lost save) |
| Minimap | Always and Never | shown and hidden on the slide | pass |
| Pinned slide strip | on | kept, not shown in the full viewer outside a task or in guided review, and the row does not say where it shows | saved |
| Outline display | Bands | lost on reload | fail, fixed (lost save) |
| Confidence wording | Hidden | guided card drops "100% sure". The first save was lost on reload | fail, fixed (lost save) |
| Default display preset | none | only one choice without own presets, and nothing outside this screen reads the value | fail |
| Decision cutoff | locked | shows the value with a lock and "Set by your lab for everyone" | pass |
| Outline model tier | Fast | lost on reload | fail, fixed (lost save) |
| Model warnings | off | kept on reload, no slide with a warning opened (`viewer-model-warnings.spec.ts`) | saved |
| Track record block | off | kept on reload, block not checked (`settings-ai.spec.ts`) | saved |
| Calibration details block | off | lost on reload, block not checked | fail, fixed (lost save) |
| Main input device | Pen | kept on reload, stays on this computer | saved |
| Mouse wheel | Pan | kept on reload | saved |
| Double-click | Last two magnifications | kept in a second browser, no spec covers the effect | saved |
| Pan and zoom speed | 70 | kept per device | saved |
| Dead zone | 15 | kept per device, no stick attached | saved |
| Invert zoom direction | on | kept on reload | saved |
| SpaceMouse rotation | on | off again after reload, never written, so the device reader never saw it | fail, fixed |
| Camera feel | Instant | kept on reload | saved |
| Coasting | on | kept, follows Camera feel | saved |
| Animated jumps | on | kept, follows Camera feel | saved |
| Zoom anchor | View centre | kept on reload | saved |
| Objective detents | on | kept on reload | saved |
| Try it | not tried | covered by `settings-feel-preview.spec.ts` | not checked |
| Show (shortcut list) | Conflicts | a view filter, back to All after reload | pass |
| Single-letter shortcuts | off | kept on reload, keys not pressed | saved |
| Match keys by position | off | kept on reload | saved |
| Whole slide key | Tap toggles | kept on reload | saved |
| Shortcut preset, rebinding, Reset all, Import, Export | not changed | fake API specs only | not checked |
| A task is given to me | Quiet | saved on the server, kept in a second browser, no notice sent | saved |
| Someone mentions me | Quiet | the same | saved |
| Someone replies to me | Quiet | the same | saved |
| A STAT task is given to me | Quiet | this computer only. Email and Bell do the same thing, and the email follows "A task is given to me" whatever is picked here | fail |
| Sound for STAT tasks | off | kept on this computer, no STAT task sent | saved |
| A reviewer submits a slide of my task | Quiet | saves, but no such notification kind exists | fail |
| A model run finishes | Quiet | saved on the server, the server reads it for the run notice | saved |
| A reminder before a due date | Quiet | saved on the server, the sweep sends by the task's reminder days, not always "two days before" | saved |
| Initials while sharing | off | saves, but nothing reads it | fail |
| Share usage statistics | off | saved on the server and in the second browser | pass |
| Lock after | locked | 240 min with "Set by your lab" | pass |
| Passkeys | not touched | never changed on the deployed app (`passkeys.spec.ts`) | not checked |
| Other devices | not pressed | it would end other runs' sessions | not checked |
| Name | name plus "check" | kept on reload, then restored | pass |
| Email, Role, Workspace | read only | shown as locked with the reason | pass |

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
| Blind review | off | saved, shown after reload, effect on a new task not checked | saved |
| Hide the AI for a first read | on | saved, shown after reload | saved |
| Study template | another template | saved on the server | saved |
| Regions overlap and cell distance | 0.55 and 4.5 | saved on the server | saved |
| Add a class | "Pilot check" | the toast says it is a class, no request is sent and it is gone after reload | fail |
| Opinion form, Invite people | followed the link | a researcher without admin rights lands on "You do not have admin rights" | fail |
| Automatic imports, last arrival | read | raw text "today 2026-12-23T21:01:30.882205+00:00" | fail, fixed |
| Delete project | not pressed | shown to the owner only | not checked |
| Viewer and reviewer | Blind review pressed as viewer | the server refuses with 403, the message said "Try again" | fail, fixed (message) |
| Viewer and reviewer | the tab opens | every control except delete and protocol looks editable | fail |

## Workspace settings and security under Admin

No test account has admin rights, so nothing was changed on the deployed app. Researcher, reviewer and viewer see a page that says admin rights are needed, which passes. The rows below ran only on the fake API (`admin-*.spec.ts`, `settings*.spec.ts`, 179 tests passed together with theme, lock, passkey and notification specs) or in the API database tests.

| Setting | Result |
|---|---|
| Logo, logo color, email domain, join policy | not checked on deployed |
| Lock after inactivity, Sign-in lasts | not checked on deployed |
| Security contact | not checked on deployed |
| Classes of new projects, Study template of new tasks | not checked on deployed |
| Decision cutoff | not checked on deployed |
| Tumor share cutoff, Cell slides, Sentinel nodes | not checked on deployed |
| Usage statistics | not checked on deployed |
| Model tiers | not checked on deployed, no browser spec names it |
| Announcements | not checked on deployed |
| Retention | not checked on deployed |
| Two factors for everyone, Single sign-on | not checked on deployed |

## Rows no browser spec names

Signature block, Preset keys, Double-click, A reviewer submits a slide, Tumor share result, Sign-in lasts and Model tiers.
