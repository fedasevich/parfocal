# Which features stay, reviewed against the thesis (PILOT-143)

The lead compared 33 features with the thesis assignment and with their use on the deployed app on 2026-12-26. The owner decided the same day that every one of them stays. Nothing was removed.

| Group | Decision | Reason |
| --- | --- | --- |
| Viewing, annotating, guided review, blind tasks, disagreements, compare, datasets, reports, imports, exports, model runs, API access, usability study, WebGPU renderers | Keep | They answer the assignment directly |
| Devices, voice, lab models, model tiers, track record, similar regions, models in the browser | Keep | Owner: the app should be cool and make a good thesis |
| Flow map and experiment pages | Keep | Owner: one can always see what is supposed to happen there |
| Watched cloud folders, connected sources, reading in place, folder rules, company sign-in | Keep | Owner: needed |
| Events out, project webhooks, legal holds, access requests, notification rules and digests, maintenance mode, template offers, staging and tumor count cards | Keep | Owner: they feel needed. The lead had proposed them as cuts because most had no rows in the live database |

Do not propose cutting these again unless the owner asks. The review looked at the code size, the live row counts and the thesis text, and did not walk each feature on screen. Gemini 4 Carbon was asked for a second opinion, and the owner decided before an answer arrived.
