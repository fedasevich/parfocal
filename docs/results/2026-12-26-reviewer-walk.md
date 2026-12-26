# Result: the reviewer's walk found a decision nobody made and an AI class shown to a blind reader

- Date: 2026-12-26
- Backlog: PILOT-139 (a reviewer, an annotator and an adjudicator find nothing confusing between their inbox and a submitted slide)
- Kind: walkthrough
- Commit: ff1e59a1, plus the fixes of this task
- Environment: the web app on the fake API, headless Google Chrome through a script, 1440 by 900 and 1024 by 768. The API parts against local Postgres
- Data: fake scenario data. No PHI

Each screen was read as text: the accessibility tree before and after every step, titles and labels, the focused element, and the boxes of cut-off words.

## Steps

| Step | What was unclear | Now |
|---|---|---|
| Sign-in | Nothing | |
| My work | At 1024 pixels the task text was 49 pixels wide and the card 327 pixels tall, and the progress read "7...". The "Continue where you left off" card cut off its title and button | Fixed, the tags go under the text and the picture is narrower on narrow windows |
| Guided review, first open | Nothing. The four numbered hints, the reason on the disabled Submit and the key names read well | |
| Shape edit before an answer | After Done the card said "Your decision: Disagree. You disagree with the AI on T5". Nobody had decided, the object still counted as open, and K, X and U did nothing | Fixed, the question stays open |
| A decision that fails to save | The banner said the decision "is back as it was" while the card went on showing Disagree | Fixed, the question comes back |
| Disagree, reasons, note | Nothing | |
| Change the type | Escape did nothing. After a pick, only a message of four seconds said which type was saved | Fixed, Escape cancels and the card lists the edit history |
| Outline, split, brush | Nothing | |
| Merge | Escape did nothing, and the button read "Merge 1 regions" | Fixed |
| Two tabs, outline against class | An outline saved in one tab cleared a class that a "wrong class" decision had set in another | Fixed, see below |
| Two tabs, conflict banner | "New outline saved" stayed for up to four seconds beside the banner that asks which one to keep | Fixed, the message goes when the banner comes |
| Review mode list | The filter said "Unsure", every other place says "Not sure" | Fixed |
| Task that hides the AI's class | The object list named the class and the score, the Display tab counted objects per AI class, and outlines had the colour of the AI's class | Fixed, see below |
| Submit and the next slide | Behind the "Slide 8 submitted" window the panel still said "Slide 8 is ready to submit" | Fixed |
| First read without the AI | The bar said "Nothing to decide" above a required question, and the mode was called "Full viewer" where the next screen says "Review" | Fixed |
| Annotate task, guided check | It ended with "Every AI object is checked" beside "1 left", because a task may ask about only some objects | Fixed, it now says how many others are not checked |
| Annotate task, check and sign-off | Nothing | |
| Disagreements | At 1024 pixels the slide name had 7 to 17 pixels and the last filter ran out of its box. A reviewer who opened the address was told "could not load, try again", which never helps | Fixed, both |
| Adjudication | Skip and Previous had no keys, while the same buttons in a review have J and Shift+J | Fixed, the same keys work and show |
| Study participant | Nothing. The goal bar survives a reload | |
| Windows key names | No Mac key sign left on My work, Guided, Review, the cells and Annotate | |
| Touch at 1024 pixels | No target under 24 pixels in the review panel | |

## The class of a "wrong class" decision

Such a decision writes its class into the reviewer's edit without counting a version. Counting it would make the same tab conflict with its own decision, because the tab does not learn the number. Instead an outline save now says `keep_class`, and the server leaves the class as it is. Taking an outline back does the same. A class picked in this tab and still waiting behind a conflict or a failed save is carried into the outline that follows it, so it is not lost either.

"Keep mine" on an outline conflict therefore keeps the outline of this tab and the class saved last.

## A task that hides the AI's class

The style "Pick the class blind" ([ADR 0131](../adr/0131-decision-styles-raw-answers-and-submit-gating.md), decision styles) hides the claim only in the web app. The card, the cells grid, the hover card and the object table did. The list in Review mode, the class switches and the outline colours did not. They do now, for the yes or no style too, which hides the claim in the same places.

The API still sends the class to the browser in such a task, so a reader who opens the developer tools can see it.

## What stays, and why

- In a blind class task the marks still say agree or disagree after an answer, which tells the reader what the AI said while the answer can still be changed. It is a question for the owner in [decisions.md](../decisions.md).
- An adjudicator has no Undo message. Previous opens the object again and the decision can be changed.
- Saving a note leaves the Comments tab open. The note lives there, and the answer keys go on working.
- The full comments page and the first read keep their own older top bar. Moving them is a redesign.
- The deployed app and real screen readers were not part of this walk.

## The parts left out at first (PILOT-142, the parts the two walks left)

Walked later the same day on 5a4883bd. The tests are in `apps/web/e2e/rest-of-the-walks.spec.ts`.

| Step | What was unclear | Now |
|---|---|---|
| Reopen my review | Nothing said that a reopened slide has to be submitted again | Fixed, the banner says it |
| Reopen fails | The error message stays for up to ten seconds, also after a second press worked | Stays, every error message in the app does this |
| Study task, last goal to the end | "Start the next participant" was offered to a person who came by a link. It starts a run under a new code that nobody prepared | Fixed, only the moderator's browser shows it |
| Annotate mode in a blind task | Nothing in the object list and card, which hide the class as Review does | Stays, see below |
| Empty My work | Nothing | |
| My work while loading or after a failed load | "0 tasks to review" and two zeros on the tabs | Fixed, no counts until they are known |

In a blind class task the Display tab still offers other AI result sets of the slide, such as the cells of PathoSAM + HoVer-NeXt, and the set under review is not among them. Whether switching one on shows its classes was not checked. This is a finding for the task that hides the AI's class on the server.

The study walk started at the first goal and then jumped to the tenth, so the goals between were not walked here.
