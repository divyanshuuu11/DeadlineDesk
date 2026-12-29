# Build log — actual implementation history

This log is a retrospective record of the DeadlineDesk work described in the project conversation. The prompts below are short excerpts/paraphrases of actual requests, not invented GitHub activity.

| Stage | User prompt or goal | Work performed | Problem / decision / result |
| --- | --- | --- | --- |
| MVP | Build DeadlineDesk as a working website for a college product-development assignment. | Built a browser-only assignment tracker and deployed directly to Vercel. | Chose a small, testable MVP instead of adding login, backend, integrations or notifications. |
| Initial launch | Deliver a live website rather than a ZIP or source code alone. | Created a Vercel project and production URL. | Vercel project authorization was needed; after authorization, deployment succeeded. Public production access settings were adjusted. |
| UI revision | “change the UI and make it look more attractive by adding 3d animation and also change ui ux” | Produced a darker glass-style prototype with animated decorative elements. | CSS transforms were used instead of a heavy 3D renderer. |
| Design feedback | “change the colur dont make it look like peak AI ... UI ux should look clean” | Changed to off-white, green and warm orange, with restrained 3D-style floating-paper animation. | Reduced visual clutter while retaining motion. |
| Assistant choice | “add ai agent in this website so user can directly ask when is the last date ... anything about the assignments” | Compared a hosted model solution with an offline rule-based assistant. | A real hosted AI model would need a provider/API and possible usage charges. |
| Offline assistant | “Add the free offline assignment assistant to my live DeadlineDesk website.” | Added Ask Desk for questions about local saved assignments. Deployed on Vercel. | Implemented deterministic intent and keyword matching, not generative AI. |
| Submission prep | “GitHub repository link with regular commits” | User created the public GitHub repo and requested help uploading source. | The initial deployments predate this repository. Do not backdate or fabricate commits. |
| GitHub source upload | User supplied the new repo link. | Added a reconstructed source implementation and project documentation as genuine new commits. | Vercel deployment-file retrieval returned truncated source; repository files are therefore not claimed to be byte-identical to the live deployment. |

## Source and deployment traceability

- Vercel production link: https://deadlinedesk-psi.vercel.app
- GitHub repository: https://github.com/divyanshuuu18/DeadlineDesk
- The Vercel site was originally created with direct API deployments; GitHub was connected later for assignment submission documentation and source control.
- GitHub is **not automatically connected** to Vercel at this stage.
- The offline assistant and assignment data are local to each student's browser.

## Prompts and practical changes

1. Initial goal: publish a usable MVP. Implementation: assignments, due dates, source, notes, details, editing, completion and storage.
2. Request: more visual appeal and 3D motion. Problem: design looked too generically futuristic. Fix: changed the design to calmer green, cream and orange, retaining subtle dimensional animation.
3. Request: conversational access to due dates. Problem: hosted AI integration could require billing and account setup. Fix: ship a free browser-based assistant for supported intents, and clearly label its limitations.
4. Request: source code and regular commits. Problem: earlier Vercel code had not been maintained in the new GitHub repository. Fix: document the original timeline and commit source/documents now, without misrepresenting earlier Git activity.

## Testing still required

- Test add, detail, edit, complete, restore and due-date sorting in the browser.
- Test Ask Desk with an exact assignment name, multiple assignments in the same subject, upcoming and overdue dates.
- Test a narrow mobile viewport, keyboard access and reduced-motion settings.
- Confirm any future repo-to-Vercel deployment setup works before claiming automatic sync.

## Known limitations

- localStorage is device-specific and not backed up to a server.
- Different browsers or classmates won't see the same saved assignments.
- The assistant cannot answer truly arbitrary questions and may misidentify ambiguous assignments.
- No reminder notifications or automatic importing of assignments.

## Design and campus toolkit expansion — 27 November 2026

**User request:** “make it crazy,with 3d animation and all and add ... https://www.hub.msot.org/, all items which is there in this website to my website”

**Investigation:** The public Mirai Hub page loads as a JavaScript application; its student-only content and full navigation could not be inspected with the available public retrieval tools. It would be inaccurate to claim a complete copy or direct integration.

**Implementation:** Redesigned the dashboard with a rotating CSS 3D cube, orbital rings, motion effects, mouse parallax, and responsive layouts; added an assignment calendar, self-entered timetable, personal attendance log, study-link bookmarks, note board, and official external resource links. Preserved the existing assignment storage key and offline Ask Desk.

**Decision:** Display clear local-only labels for personal data, without claiming that official campus systems synchronize into DeadlineDesk. No student account credentials or private MSOT records were used.

**Verification:** JavaScript syntax and unique HTML element identifiers were checked. A Vercel preview deployment reached READY; HTML, CSS and JavaScript returned HTTP 200. End-to-end interactive browser testing remains recommended.
