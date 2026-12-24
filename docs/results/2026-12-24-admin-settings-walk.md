# The workspace settings under Admin

PILOT-111 (the workspace settings under Admin are walked with an admin test account), run on 2026-12-24 against `app.parfocal.eu` with `agent-walk@parfocal.eu`, which has admin rights, in the workspace `cvut-ml`. Effects were also checked with the role accounts (researcher, reviewer-a, viewer). It covers the 12 rows that PILOT-106 (every setting looks right and does what it says) left unchecked. Every value was put back and compared with the value read before the first change.

Pass means the value saves, survives a reload and its effect was seen where the screen says it applies. "Live" is the deployed app. "Local" is the API tests on the local database, which ran `test_second_factor.py`, `test_settings.py`, `test_retention.py`, `test_announcements.py`, `test_model_tiers.py`, `test_security_contact.py`, `test_sso.py`, `test_sso_domains.py` (105 passed) and `test_workspace_access.py` (39 passed). No slide or project was created, no model was run and no mail was sent.

## Rows

| Setting | Changed to | Seen | How | Result |
|---|---|---|---|---|
| Logo letters and logo color | PW, teal | saved and kept, the API gives a member the new values, but the top bar still showed "ML" on its own color, before and after | live | fail |
| Email domain | parfocal.eu | a public domain disables Apply, a foreign domain is refused with the reason, the own domain saves and survives a reload. Who then finds the workspace was not tried with a new account | live, local | pass |
| People from the domain | Ask an admin first | saved, kept, restored. The join rules themselves run in `test_workspace_access.py` | live, local | pass |
| Lock after inactivity | 30 and 5 minutes | kept on reload and the Security page shows the same value. At 5 minutes an idle viewer was warned at 180 s and locked at 300 s | live | pass |
| Sign-in lasts | 4 hours | a new sign-in of the viewer got a cookie of 4.00 hours against 11.97 before | live | pass |
| Security contact | a test address | saved and kept, a researcher gets 403 on reading it, restored. Nothing sends to it from the app | live | pass |
| Classes of new projects | PanNuke | saved, kept, the Projects section shows the same. The New project drawer still opens with Sentinel node chosen | live | fail |
| Study template of new tasks | each template | saved and kept. The wizard showed "Cell typing study" whatever was chosen, because the template that fits the result set wins. So the effect of the choice was not seen. The rule that a project without its own template takes the lab's has a case in `new-task-model.test.ts`, which was read and not run | live, code | not checked |
| Decision cutoff | 70% | a reviewer gets 70 and sees "Set by your lab for everyone" in Settings | live | pass |
| Tumor share cutoff | 40% | saved and kept. Nothing in the app reads it | live, code | fail |
| Tumor share on cell slides | Hidden | saved and kept. Nothing in the app reads it | live, code | fail |
| Tumor share on sentinel nodes | Shown | saved and kept. Nothing in the app reads it | live, code | fail |
| Usage statistics | Off for everyone | a researcher's Settings shows Off and "Set by your lab for everyone" | live | pass |
| Model tiers | Cell outlines, Fast to HoVer-Net | saved and kept, a researcher gets HoVer-Net from the API, back to Parfocal's choice. No run was started, `model_runs.py` reads the choice | live, code | pass |
| Announcements | a test note | researcher and reviewer see it on Home, End takes it away. The ended note stays in the database | live | pass |
| Remove deleted items after | 1 year | saved, kept, restored. Nothing on the app was old enough to remove. The sweep runs in `test_retention.py` | live, local | pass |
| Keep audit events for | 10 years | the same | live, local | pass |
| Two factors for everyone | not touched | the switch is there, off and editable. The gate runs in `test_second_factor.py`, turning it on would lock accounts out | local | pass |
| Single sign-on | not editable | the row reads "Not connected" and is locked. The sign-in runs in `test_sso.py` and `test_sso_domains.py` | live, local | pass |

## Faults

| Severity | Fault | How to repeat |
|---|---|---|
| Medium | The workspace logo letters and color do not show in the app. `optionOf` in `apps/web/src/shell/workspace-switcher.tsx` builds the mark from the workspace name and the color from the list position, although `GET /api/me` carries `logo` and `logo_colour` | Admin, Workspace settings, type other letters, pick a color, Apply, open Home |
| Medium | "Classes of new projects" (and "Class lists" under Admin, Projects) does nothing. No code reads `default_classes`, and the New project drawer takes its class list from the analysis template (`defaultTaxonomyFor` in `packages/ui/src/components/new-forms.tsx`) | Choose PanNuke, then open `/projects/new` |
| Medium | The whole "Tumor share result" block does nothing. No screen or API route reads `tumor_share_cutoff`, `tumor_share_result_pannuke` or `tumor_share_result_sentinel_node`, and `tumorShareResultForSlide` in `packages/ui/src/lib/tumor-share.ts` has no caller in the app | Search `apps/web/src` for the three keys, only the admin screen has them |
| Low | The default logo letters drop accented letters, so "ČVUT · Machine Learning Lab" gets "VM" while the top bar shows "ML" (`logo_mark_of` in `apps/api/src/parfocal_api/users.py`). It needs deciding together with the first fault, or every seeded workspace changes to "VM" | Open the logo row of a workspace that never saved one |

Nothing was fixed here, because none of the four is a one line change that is safe on its own.

## Restored values

Read again after the last change. No email domain, Join at once, default logo and color, lock after 240 minutes, sign-in 12 hours, security contact `security@showcase.invalid`, no lab values and no locks, both retention periods "Keep everything", no model tier set by the lab, no current announcement. The active workspace of the agent account and of the three role accounts is `cvut-biomedical` again.
