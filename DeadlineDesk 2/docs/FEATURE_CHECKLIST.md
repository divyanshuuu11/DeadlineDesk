# Feature checklist — DeadlineDesk MVP

Status definitions:
- **Done:** implemented in the current repository source; functional browser testing is still recommended.
- **Partial:** implemented incompletely or with limitations.
- **Cut:** deliberately excluded from this MVP.

| Requirement | Status | Reason / evidence |
| --- | --- | --- |
| Add an assignment (title, subject, due date, original source, optional notes) | **Done** | Form validates required fields and persists assignment data in browser localStorage. |
| See pending assignments by nearest due date | **Done** | Pending list is ordered by the due-date field. |
| View full assignment details | **Done** | Details dialog shows subject, date, original source and instructions. |
| Edit a saved assignment | **Done** | Edit button loads existing fields and updates the same record. |
| Mark an assignment complete | **Done** | Completion flag moves the assignment out of Pending. |
| View completed work and restore it | **Done** | Completed tab lists finished assignments; detail dialog can mark them pending again. |
| Summary counts | **Done** | Counts pending, due within seven days and completed assignments. |
| Clean responsive UI with lightweight motion | **Done** | Green/cream design, floating-paper CSS animation and reduced-motion styling. |
| Ask Desk offline assignment queries | **Partial** | Answers predefined categories of questions using keyword matching. Not a generative AI model; ambiguous matches can be wrong. |
| Cross-device synchronization | **Cut** | Requires cloud database/accounts; outside original MVP. |
| Automatic WhatsApp/LMS import | **Cut** | Requires external provider integrations, credentials and permissions. |
| Push/email reminders | **Cut** | Requires notification scheduling or backend functionality. |
| Generative AI agent | **Cut** | User selected the free offline question-answering option instead of a paid AI gateway integration. |

## Validation required before presentation

- [ ] Add an assignment using required fields
- [ ] Confirm due-date sorting with at least three assignments
- [ ] Open details and verify the original source and notes
- [ ] Edit an assignment, refresh and confirm the changes persist
- [ ] Mark it completed, check Completed tab, then restore it
- [ ] Ask Desk for a named assignment's date and instructions
- [ ] Verify today's, overdue, and upcoming deadline queries
- [ ] Check mobile layout and keyboard navigation

**Caveat:** This checklist describes the repository implementation. The live Vercel deployment was published separately before the GitHub repository existed; its source is not yet tied to GitHub commits.

## Campus toolkit expansion (27 November 2026)

| Added feature | Implementation status | Evidence / important limitation |
| --- | --- | --- |
| Assignment calendar | **Done in source** | Renders assignment dates and lets users select a day; browser QA recommended. |
| Animated 3D hero | **Done in source** | CSS cube, orbital motion, depth/parallax and reduced-motion support. |
| Personal weekly timetable | **Done in source** | Local-only class entries with weekday, time and optional room. |
| Personal attendance tracker | **Done in source** | Self-reported counts, not official MSOT attendance. |
| Saved study resources | **Done in source** | User bookmarks validated http/https URLs. |
| Personal notices | **Done in source** | Local note board, not official campus announcements. |
| Mirai Hub access | **Partial** | Official external link available; no authenticated data access or sync. |
| Full replication of Mirai Hub items | **Not implemented** | Internal site menus/data could not be inspected publicly; would require authorized specifications and integration access. |

These are enhancements beyond the original six assignment-management MVP requirements; they should not be mistaken for official college-system records.
