# DeadlineDesk OS 3.0

**Offline-first academic workspace with an optional local Ollama AI assistant.**

**Local development:** http://127.0.0.1:8123/  
**Existing live MVP:** https://deadlinedesk-psi.vercel.app  
**Production:** DeadlineDesk OS is deployed at the live URL above. Your Mac-local Ollama cannot power public visitors automatically.

## OS 3.0 highlights

- **DeskPilot AI:** Ollama local Llama 3.2 3B integration with streaming, context and four modes (Ask, Study, Planner, Workspace); optional cloud backend requires separate credentials and billing. User confirmation is required before saving AI-proposed workspace actions.
- **Smart assignment capture:** Paste classroom/WhatsApp/LMS announcements, receive a local field extraction, review the draft in the normal assignment form, and supply ambiguous dates manually. Optional AI-help button prepares an editable DeskPilot prompt.
- **Command palette:** `Command + K` (Mac) or `Ctrl + K` (Windows/Linux), with keyboard search for pages, features and saved assignments.
- **Interactive demo sandbox:** Fictional example assignments, timetable, attendance and notes, clearly labelled, swapped only into memory. Refresh/Exit to restore actual records. Never overwrites real local storage.
- **Academic insights:** Progress counts, next deadlines, and seven-day completed-assignment / finished-focus-session graph. Newly completed tasks get a completion timestamp; older items without timestamps aren't backdated.
- **Backup and restore:** Export academic data to JSON, preview validated imports, merge or replace only after user confirmation. Chat transcripts are deliberately omitted.
- **Optional guided tour:** Step-by-step introduction to important screens, launched from the Tools panel.
- **Installable PWA shell:** Manifest, app icons and service worker cache static files only. AI requests, private browser records and API responses are never cached.
- **Existing experience preserved:** Responsive Arctic Blue/Coral dashboard, CSS 3D work, 3D Deadline Universe, class timetable, attendance tracker, notes, calendar and focus timer.

## Run on your Mac

1. Keep the Ollama app open. Check `ollama list` for `llama3.2:3b`.
2. Extract this ZIP in a **new folder**, leaving your previous project untouched.
3. Double-click `START_DEADLINEDESK.command` on macOS, or in Terminal `cd` into the folder containing `package.json` and run `npm start`.
4. Open http://127.0.0.1:8123/ and test DeskPilot AI.
5. If port 8123 is occupied, stop the **existing** DeadlineDesk server in its own Terminal with `Control + C`; don't blindly terminate unrelated processes.
6. If DeskPilot can't connect, run `npm run doctor`.

No `npm install` is needed for the current dependency-free Node server.

**Automated checks:** `npm test` (JavaScript syntax, smart capture/backup/demo checks, and mock Ollama streaming).

## Important limitations

- Local Ollama answers run on your Mac, **not** on Vercel. Public conversational AI needs a hosted model/backend and appropriate access controls.
- The 3B model can give incorrect or outdated responses. Check code, facts and deadlines.
- No authorized API connection exists to MSOT's private Hub records. Local timetable and attendance are personal entries.
- Browser localStorage is device-specific; JSON backups are recommended.
- Current source is maintained in this GitHub repository and deployed to the existing Vercel website; no ZIP is needed for ongoing use.
- Desktop and mobile Chromium inline-document UI tests passed for the new tools. Direct localhost browser navigation was blocked in this environment, so confirm real Mac/browser behavior and PWA installation before production deployment.

---

## Earlier development notes

# DeadlineDesk

**A calmer way to manage college assignment deadlines.**

**Live MVP:** https://deadlinedesk-psi.vercel.app

DeadlineDesk is a lightweight, browser-based student productivity MVP that keeps assignment titles, subjects, due dates, original sources, and instructions together. Its focus is a core task: **capture an assignment and find its deadline later without searching through messages or learning platforms**.

## Features

- Create assignments with a title, subject, due date, original source, and optional notes.
- View pending assignments sorted by the nearest due date.
- View full details and edit existing assignments.
- Mark an assignment complete; restore it from the Completed tab.
- Dashboard counts for pending, due in the next seven days, and completed.
- **Ask Desk**, an offline rule-based assistant that answers common questions about assignments saved in the browser.
- Responsive dashboard with gentle CSS-based 3D-style animation and reduced-motion support.

## Example questions for Ask Desk

- "When is my Python assignment due?"
- "What's due this week?"
- "What's overdue?"
- "What's my next deadline?"
- "What are the instructions for my project?"
- "Where was the assignment posted?"

Ask Desk uses keyword and title matching over local assignment data. **It is not a generative AI model** and cannot reliably answer arbitrary questions.

## Run locally

No installation, build command, backend, API key, or account is necessary.

1. Clone or download this repository.
2. Open `index.html` in a modern browser.
3. Add an assignment and use the **Ask Desk** button to ask about it.

For a local HTTP server, you may run `python -m http.server 8000` in the repository directory and open http://localhost:8000.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Dashboard, forms, details, and chat interface |
| `styles.css` | Responsive visual design and CSS animation |
| `app.js` | Browser storage, assignment management, and offline question matching |
| `docs/PRODUCT_BRIEF.md` | Product brief and implementation plan |
| `docs/BUILD_LOG.md` | Development log and known limitations |
| `docs/FEATURE_CHECKLIST.md` | Must-have feature status |

## Data and privacy

Assignments are stored in the browser's `localStorage` using key `deadlinedesk-assignments-v1`. This is **device/browser-specific storage**, not a database or cross-device sync. Ask Desk processes local saved assignments in JavaScript; it does not call an AI API or send the questions to a model provider.

Browser storage can be cleared by the user and is not a durable backup. For a classroom demo, add example assignments on the machine being used to present the project.

## Repository and deployment note

This repository was created **after** initial website prototypes had already been deployed directly through the Vercel API. The GitHub code is a **reconstructed source version of the MVP** containing the same core functionality and visual direction, not a byte-for-byte export from the current Vercel deployment. **Vercel is not currently linked to this GitHub repository.** GitHub changes here do not automatically change the live URL until a Git-connected deployment workflow is set up. Commit history begins when files were genuinely uploaded here; earlier deployments are documented in the build log, not represented as historical Git commits.

## Known limitations

- No login, cloud sync, automated import from WhatsApp/LMS, reminders, or push notifications.
- Offline chat uses rules and approximate text matching and may misunderstand ambiguous titles.
- Browser-level cross-device and accessibility QA remains to be completed.

## Student deliverables

The submission includes the live MVP URL and GitHub repository. The project documentation in `docs/` can be used alongside a separately recorded two-minute end-to-end screen demo.

## Expanded campus toolkit (27 November 2026)

DeadlineDesk now also includes a **Calendar**, **Campus Hub**, and **Resources** page, alongside the original assignment workflow:

- Calendar view of assignment due dates with date-specific details.
- A **personal** weekly class timetable.
- A **personal** attendance tracker with attended/total counters and present/missed actions.
- Saved study-resource links and personal announcement notes.
- Shortcuts to the official [Mirai Hub](https://www.hub.msot.org/), [Mirai School of Technology](https://www.miraisot.com/), [Mirai community](https://www.miraisot.com/community), and [Mirai Android app](https://play.google.com/store/apps/details?id=com.msot.app).
- Animated CSS 3D cube, orbital effects, parallax depth and reduced-motion support.

**Important:** The official Mirai Hub's internal menus and private student records were not accessible publicly. DeadlineDesk has **not** reproduced every Hub feature and has **no live integration** with official attendance, classroom data, or announcements. Personal tools store their entries locally in the browser. These enhancements do not change the original assignment-storage key.

As before, the live Vercel site is deployed separately from the GitHub repository; commits do not automatically deploy unless Git integration is configured.


## Free local DeskPilot AI on your Mac (Ollama)

The updated copy in this package supports **real local conversations** with an Ollama model such as `llama3.2:3b` — no cloud API key or billed AI provider is required. It keeps the existing DeadlineDesk OS interface and data keys. **These changes have not been deployed to Vercel.**

### Installation and startup

1. Keep the Ollama Mac app open. In Terminal, confirm the model is downloaded:
   ```bash
   ollama list
   ```
   If `llama3.2:3b` is missing, run `ollama pull llama3.2:3b`.
2. **Stop your previous DeadlineDesk server** in the Terminal where it is running with `Ctrl + C`. Port `8123` can only be occupied by one server at a time; do not delete your original folder.
3. Unzip this new project into a separate folder and open Terminal inside that extracted **DeadlineDesk** folder. Run:
   ```bash
   npm start
   ```
4. Visit `http://127.0.0.1:8123/`. Open DeskPilot. The status should show **Ollama · llama3.2:3b**.
5. Leave **Basic lookup only** unchecked to use the real model. Switch to **Study** and ask “Explain binary search in C++.” Then ask “Explain it more simply.”

Troubleshooting from the extracted project directory:

```bash
npm run doctor
```

This displays whether Ollama and DeadlineDesk are listening and which model DeskPilot detects. No keys are needed, no secrets should be shared, and the diagnostic does not stop other processes.

### Privacy and limitations

- The model is only accessible locally on the Mac running Ollama; visitors to the public Vercel site **cannot** access it.
- The student must opt in using **Share workspace context** to send saved records to the local model. Otherwise, assignment details are not included in model prompts.
- **Basic lookup only** uses the original rule-based offline assistant instead of the model.
- Model-generated responses can make mistakes; review deadlines and code before relying on them.
- The Vercel website and GitHub repository may not contain the same Antigravity source. Keep a backup of the original folder.

### Tests

```bash
npm run check
npm run test:ollama
```

The integration test runs a temporary **simulated** Ollama endpoint to verify HTTP streaming, conversation history, provider detection and static file serving. It does **not** prove that the real model is working on your own Mac; use `npm run doctor` there for that final check.

## Assignment PDF attachments

Students can upload PDF files of up to 10 MB while adding or editing an assignment. The dashboard has an **Upload PDF** shortcut. Details has Open/Download actions, and students can replace or remove the attachment. Actual PDF files are saved to browser IndexedDB rather than localStorage.

**Privacy/limits:** This is individual browser storage, not a public shared repository. Files are *not* uploaded to Vercel, are not available from another device, and can be lost if browser site data is cleared. Download important files separately; the JSON backup feature does **not** include PDFs. Shared file storage would require authentication, protected object storage, and additional privacy controls.

## Google sign-in with Supabase Auth (optional)

DeadlineDesk supports real **Google sign-in via Supabase Auth**, while keeping Guest mode. To activate it, the project owner must configure Supabase's Google provider and the two public Vercel environment variables. See [Supabase Google login setup](docs/GOOGLE_LOGIN_SETUP.md).

**Privacy limitation:** Signing in identifies the Google account, but assignments remain in this browser's localStorage and PDFs remain in IndexedDB. Google login does **not** synchronize files or protect local data from other users of the same device. Guest mode continues to work.

## Personalized Campus Hub (Mirai · Stride · Jagannath University)

After Google sign-in, first-time users are asked **Where do you study?**, with options Mirai School of Technology, Stride School of Business, and Jagannath University. Students can change their college at any time in Campus Hub.

- **Mirai**: only Mirai Hub and Mirai-specific links.
- **Stride**: only the user-provided Stride Student Hub (https://hub.strideschool.ai/); the school link's availability must be confirmed by Stride.
- **Jagannath University**: a personal WhatsApp assignment-group shortcut form, with no Mirai or Stride links.
- **All three**: optional personal WhatsApp group invitation shortcut (https://chat.whatsapp.com/...), never auto-reads messages.
- Existing timetable, attendance, assignment tracking, PDF attachments, and AI remain unchanged.

Campus preferences and invitation links are saved **in browser localStorage, keyed by the signed-in Supabase user ID**, and are not synced to Supabase, accessible across devices, or included in academic JSON backups. Switching colleges never carries a previously saved WhatsApp group link. Guest mode remains available; no college is assumed for unsigned users.

WhatsApp group invite links can enable someone to request or obtain access to private class groups. Students should only save legitimate, authorized links and never publish those links for everyone to see.

## Mobile performance optimizations

- On touch phones and tablets (up to 1024px), the hero keeps its 3D perspective but stops continuously animating orbit rings, floating notebook and cards. Expensive live backdrop blur on sticky UI surfaces is disabled for easier scrolling.
- Desktop retains the existing animated presentation.
- On those mobile devices, the interactive Deadline Universe uses a canvas orbital projection, capped at approximately 30 FPS and a 1× pixel ratio, instead of downloading and running Three.js WebGL. Desktop still uses WebGL when available.
- Universe rendering pauses when the visualization is offscreen or the tab is backgrounded and resumes when visible. Canvas planets remain tappable.
- Mobile section changes scroll instantly instead of triggering long smooth-scroll animations.
- Updated PWA cache version ensures old animation styles aren't served indefinitely.
- Run `npm run test:mobile` to verify the mobile renderer lifecycle, frame budget, and DOM/CSS optimization hooks.

Performance improvements are design-based and unit-tested; actual FPS and responsiveness depend on the device and browser, and were not measured on physical phones.

## Mobile Universe touch fix

The mobile-friendly orbital Universe now supports one-finger drag, two-finger pinch-to-zoom and reliable single-tap assignment selection. The canvas captures pointer events and opts out of normal page scrolling **within the viewport only**; the rest of DeadlineDesk scrolls normally. The renderer stays lightweight (~30 FPS) for mobile performance.

When no assignments are saved locally on a phone, the Universe explicitly explains that Google login does not yet sync assignments between devices, and offers a button to add an assignment. If there are no pending assignments, users can choose **All tasks** to see their completed work.

Automated tests cover mobile planet tapping, drag vs tap differentiation, pinch zoom, offscreen pause, and the presence of the empty state. Run `npm run test:universe-touch`.

## Preferred display name (local personalization)

Signed-in students can open **Account → Preferred display name**, enter a name (2–40 characters), then choose **Save name**. The name updates the top-right account label and profile avatar immediately. **Use Google name** restores the original Google profile display.

- This feature only changes a **personal display label** in the current browser, scoped to the signed-in Supabase user ID. The Google account email remains visible in the account dialog and cannot be edited here.
- It does not modify Supabase authentication, create new user accounts, or prove the identity or number of real usability-test participants.
- For legitimate usability sessions, each student should complete tasks independently; changing the label on one account is not evidence of multiple participants.
- Browser-local assignment and PDF data are unchanged. No cross-device synchronization is implied.
- Run `npm run test:display-name` to verify save, reset, account isolation, and sign-out.
