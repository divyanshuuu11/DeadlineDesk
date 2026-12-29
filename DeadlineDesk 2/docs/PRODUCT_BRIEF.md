# Product brief and agent implementation plan

## Product name
**DeadlineDesk** — a browser-based assignment tracker for college students.

## Problem
Assignment deadlines can be scattered across chat groups, class announcements and learning management systems. Students often have to search multiple places to remember the due date, submission instructions and original source.

## Target users
College students tracking several courses and assignments simultaneously.

## Core job to be done
**When an assignment is announced, I want to capture its deadline, source and instructions in one place, so I can quickly find what to do and when to submit it.**

## MVP solution
A single-page dashboard for adding assignments, viewing upcoming deadlines, editing details and marking work complete. A small offline question-answer panel gives direct answers from the assignments saved in the browser.

## Must-haves
1. Add an assignment with title, subject, due date, original source and optional instructions.
2. Show pending assignments ordered by due date.
3. Open the original source and instructions in a details view.
4. Edit saved assignment information.
5. Mark assignments complete and restore them.
6. Show a completed list.

## Enhancements within the prototype
- Status counts (pending, due in seven days, completed).
- Clean responsive styling with CSS-based floating 3D-style paper animation.
- Offline Ask Desk chat widget answering common saved-assignment questions.

## Out of scope
Authentication, cloud synchronization, real AI model integration, email/WhatsApp/LMS imports, push notifications, multiuser collaboration and a teacher-facing dashboard.

## Success criteria
A student can add an assignment with its essential details, see it in due-date order, open and edit it, answer a common date question through Ask Desk, and mark the task complete — all on a single device without an account.

## Agent implementation plan
1. **Structure the app:** Create the dashboard, list, details dialog and assignment form.
2. **Store data:** Use a stable localStorage key and validate required fields.
3. **Implement task flows:** Add, view, edit, complete and restore assignments; sort pending items.
4. **Polish UI:** Move from the first prototype toward a warm green-and-cream responsive design with subtle CSS 3D-style animation.
5. **Add offline assistant:** Implement intent detection for date, overdue, upcoming, instruction, source and status questions; search local assignment data.
6. **Document and publish:** Deploy the MVP on Vercel; create a public GitHub repository and a transparent development log.
7. **Validate:** Test on a mobile viewport and run a two-minute end-to-end demo including an empty state, add, edit, chat and completion.

## Technology and design decisions
- **HTML/CSS/JavaScript:** Fast browser-native MVP with no build dependencies.
- **localStorage:** Good for early testing, but assignments are not shared across devices.
- **Rule-based assistant:** Zero model/API billing and immediate local responses, with more limited language understanding than generative AI.
- **CSS animations:** Lightweight 3D-inspired visual depth rather than a full 3D rendering engine.
- **Vercel:** Hosts the live URL; currently deployed separately from GitHub.

## Verification status
The prototype has been deployed to production on Vercel, but detailed browser-level test evidence is still needed. The repository source is a reconstructed implementation and is not yet automatically connected to the existing Vercel project.
