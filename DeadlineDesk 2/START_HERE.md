# DeadlineDesk OS 3.0 — Start Here

**This ZIP includes the original Antigravity design plus your new OS features.**

1. Extract the ZIP somewhere safe.
2. On a Mac, you can **double-click `START_DEADLINEDESK.command`** to start the website (right-click → Open if macOS asks for confirmation). Or open Terminal inside the extracted `DeadlineDesk` folder (the one containing `package.json`).
3. Run `ollama list` and confirm `llama3.2:3b` exists. Keep Ollama running.
4. If using Terminal instead of the one-click launcher, run `npm start` and leave that Terminal open.
5. Open `http://127.0.0.1:8123/`.
6. Click **✦ Tools** in the top bar or press `⌘K`.
7. Try **Smart capture**, **Insights**, **Backup**, **Demo mode**, and **Install**.
8. Click **DeskPilot AI** for Ask / Study / Planner / Workspace.

If the server prints that port 8123 is already in use, find and stop the old DeadlineDesk server before starting this copy. Run `npm run doctor` to test local Ollama connectivity.

Run `npm test` for automated integration checks.

**Keep your old DeadlineDesk folder as a backup.** This update does not automatically change the Vercel website or GitHub repository.

---

# DeadlineDesk OS — Get DeskPilot talking to Ollama on your Mac

**What changed:** Fixed a too-short Ollama detection timeout, a premature stream cancellation, and added native Ollama streaming. Your existing 3D design, assignment data keys, classes, calendar, and other app features were left intact. The project does not require an OpenAI API key for local AI.

## Do this (about five small steps)

1. Download the updated ZIP and extract it somewhere separate from your original DeadlineDesk folder. Keep the original as a backup.
2. Open the **Ollama** app on your Mac. In a Terminal window run:

   ```bash
   ollama list
   ```

   Make sure you see `llama3.2:3b`. If not, run `ollama pull llama3.2:3b`. If Ollama isn't responding, opening the Ollama application usually starts it; otherwise run `ollama serve` in a *separate* Terminal, but don't start a second Ollama service if one is already running.

3. Stop the **OLD** DeadlineDesk server on port **8123**. Find the Terminal window where you previously ran `node server.js` and press **Control + C** there. If you can't find it, first inspect the listener (don't kill random processes):

   ```bash
   lsof -nP -iTCP:8123 -sTCP:LISTEN
   ```

4. From **the extracted updated** `DeadlineDesk` folder, open Terminal at that folder and run:

   ```bash
   npm start
   ```

   Keep this Terminal window open while using the website.

5. Open **http://127.0.0.1:8123/** in your browser, click **DeskPilot AI**, and ensure **Basic lookup only** is **unchecked**. It should say **Ollama · llama3.2:3b**. Try:

   - `Explain binary search in C++ with an example`
   - `Explain it more simply`

## If it still says Offline Fallback

From **the extracted updated** `DeadlineDesk` folder, run in another Terminal:

```bash
npm run doctor
```

The diagnostic checks Ollama on port 11434, the app on port 8123, and which model DeskPilot can see. It doesn't need keys or billing. If you still see the old version, stop the old Node server and start this updated copy instead, then refresh the browser with **Command + Shift + R**.

## Privacy and deployment

- Ollama processes AI prompts on your own Mac. You do **not** need to paste any API keys into the website.
- Your assignment data remains in browser localStorage. Enable **Share workspace context** only if you want the local model to use saved assignment information.
- **Basic lookup only** is the older deterministic offline assistant, not the Ollama model.
- The public Vercel website cannot access Ollama running on your Mac. This update is for the **localhost website**.
- The `npm run test:ollama` test uses a simulated Ollama service to verify streaming; a real response from the model on your Mac is still the final check.
