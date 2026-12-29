"use strict";

/**
 * DeskPilot AI — Client Controller
 * Handles conversation memory, 4 academic study modes, SSE streaming,
 * Markdown + syntax-highlighted code rendering, consent-gated workspace context,
 * confirmation-gated workspace mutations, and offline fallback.
 */
(function () {
  const CHATS_KEY = "deadlinedesk-chats-v1";
  const PREFS_KEY = "deadlinedesk-ai-prefs-v1";
  const $ = id => document.getElementById(id);

  const MODE_SUGGESTIONS = {
    ask: [
      { label: "Due this week?", q: "What assignments are due this week?" },
      { label: "What should I do first?", q: "Which assignment should I complete first?" },
      { label: "Explain simply", q: "Explain this topic in simple words." },
      { label: "Understand a PDF", q: "Help me understand this PDF." }
    ],
    study: [
      { label: "Explain simply", q: "Explain this topic in simple words." },
      { label: "Understand a PDF", q: "Help me understand this PDF." },
      { label: "Quiz me", q: "Give me 2 short practice questions on arrays and stacks." },
      { label: "Prep for next deadline", q: "Help me study step by step for my nearest upcoming assignment." }
    ],
    planner: [
      { label: "Help me plan", q: "Help me plan my studies." },
      { label: "What to do first?", q: "Which assignment should I complete first?" },
      { label: "Due this week?", q: "What assignments are due this week?" },
      { label: "2-hour sprint", q: "Plan a focused 2-hour study session for today." }
    ],
    workspace: [
      { label: "Pending assignments", q: "Show my pending assignments." },
      { label: "Due this week?", q: "What assignments are due this week?" },
      { label: "What to do first?", q: "Which assignment should I complete first?" },
      { label: "Overdue check", q: "What assignments are overdue?" }
    ]
  };

  function bridge() {
    return window.DeadlineDeskBridge;
  }

  function genId() {
    return globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function loadJson(key, fallback) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || "null");
      return raw ?? fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* Ignore storage quota errors */
    }
  }

  let prefs = Object.assign({ consentWorkspace: false, forceOffline: false }, loadJson(PREFS_KEY, {}));
  let threads = loadJson(CHATS_KEY, []);
  if (!Array.isArray(threads) || !threads.length) {
    threads = [createThreadObject("ask")];
  }
  let activeThreadId = threads[0].id;
  let serverStatus = { checked: false, configured: false, provider: null, model: null };
  let activeAbort = null;
  let userScrolledUp = false;
  let pendingAttachment = null;

  function createThreadObject(mode = "ask") {
    return {
      id: genId(),
      title: "New study chat",
      mode,
      updatedAt: Date.now(),
      messages: [
        {
          id: genId(),
          role: "assistant",
          badgeType: "offline",
          content: "Hi! I'm **DeskPilot AI**. Choose **Ask**, **Study**, **Planner**, or **Workspace** above.\n\n- Ask about your upcoming deadlines, study plans, or which assignment to tackle first.\n- Use **Workspace** mode anytime for instant answers from your saved assignments.\n- Toggle **Share workspace context** only when you want AI responses to include your assignment list."
        }
      ]
    };
  }

  function getActiveThread() {
    let t = threads.find(item => item.id === activeThreadId);
    if (!t) {
      t = threads[0] || createThreadObject("ask");
      if (!threads.length) threads.push(t);
      activeThreadId = t.id;
    }
    return t;
  }

  function persistThreads() {
    saveJson(CHATS_KEY, threads.slice(0, 25));
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function highlightCode(code, lang) {
    let escaped = escapeHtml(code);
    const l = (lang || "").toLowerCase();
    // Comments first (single line // or # and /* */)
    escaped = escaped.replace(/(\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*)/g, '<span class="tok-com">$1</span>');
    // Strings
    escaped = escaped.replace(/(&quot;(?:\\.|[^&])*?&quot;|'(?:\\.|[^'])*?')/g, '<span class="tok-str">$1</span>');
    // Numbers
    escaped = escaped.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>');
    // Keywords (JS/C++/Python/SQL common keywords)
    const kwRe = /\b(const|let|var|function|return|if|else|for|while|switch|case|break|continue|class|struct|public|private|void|int|long|double|float|bool|char|auto|vector|include|using|namespace|std|def|import|from|as|try|catch|except|async|await|new|true|false|null|None|SELECT|FROM|WHERE|INSERT|UPDATE|DELETE)\b/g;
    if (l !== "text" && l !== "plain") {
      escaped = escaped.replace(kwRe, '<span class="tok-kw">$1</span>');
    }
    return escaped;
  }

  function extractActionBlock(rawText) {
    const match = rawText.match(/```deskpilot-action\s*\n([\s\S]*?)```/);
    if (!match) return { cleanText: rawText, action: null };
    let action = null;
    try {
      const parsed = JSON.parse(match[1].trim());
      if (parsed && typeof parsed.type === "string" && parsed.payload && typeof parsed.payload === "object") {
        action = parsed;
      }
    } catch {
      action = null;
    }
    const cleanText = rawText.replace(match[0], "").trim();
    return { cleanText, action };
  }

  function inlineMarkdown(text) {
    let s = escapeHtml(text);
    s = s.replace(/`([^`]+)`/g, '<code class="dp-inline-code">$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    return s;
  }

  function renderMarkdown(container, rawText) {
    container.replaceChildren();
    const segments = String(rawText || "").split(/(```[\w-]*\n[\s\S]*?```)/g);

    segments.forEach(seg => {
      if (!seg) return;
      const codeMatch = seg.match(/^```([\w-]*)\n([\s\S]*?)```$/);
      if (codeMatch) {
        const lang = codeMatch[1] || "code";
        const code = codeMatch[2].replace(/\n$/, "");
        const wrap = document.createElement("div");
        wrap.className = "dp-code-block";

        const head = document.createElement("div");
        head.className = "dp-code-head";
        const langEl = document.createElement("span");
        langEl.textContent = lang;
        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "dp-copy-btn";
        copyBtn.textContent = "Copy";
        copyBtn.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(code);
            copyBtn.textContent = "Copied!";
            setTimeout(() => { copyBtn.textContent = "Copy"; }, 1400);
          } catch {
            copyBtn.textContent = "Copy failed";
          }
        });
        head.append(langEl, copyBtn);

        const pre = document.createElement("pre");
        const codeEl = document.createElement("code");
        codeEl.innerHTML = highlightCode(code, lang);
        pre.append(codeEl);
        wrap.append(head, pre);
        container.append(wrap);
        return;
      }

      const prose = document.createElement("div");
      prose.className = "dp-markdown";
      const lines = seg.split(/\r?\n/);
      let i = 0;

      while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();
        if (!trimmed) { i++; continue; }

        // Headings
        const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
        if (hMatch) {
          const tag = hMatch[1].length === 1 ? "h2" : hMatch[1].length === 2 ? "h3" : "h4";
          const h = document.createElement(tag);
          h.innerHTML = inlineMarkdown(hMatch[2]);
          prose.append(h);
          i++;
          continue;
        }

        // Blockquote
        if (trimmed.startsWith("> ")) {
          const bq = document.createElement("blockquote");
          const parts = [];
          while (i < lines.length && lines[i].trim().startsWith("> ")) {
            parts.push(inlineMarkdown(lines[i].trim().slice(2)));
            i++;
          }
          bq.innerHTML = parts.join("<br>");
          prose.append(bq);
          continue;
        }

        // Table
        if (trimmed.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|/.test(lines[i + 1])) {
          const tableWrap = document.createElement("div");
          tableWrap.className = "dp-table-wrap";
          const table = document.createElement("table");
          const headers = trimmed.replace(/^\|+|\|+$/g, "").split("|").map(c => c.trim());
          const thead = document.createElement("thead");
          const tr = document.createElement("tr");
          headers.forEach(h => {
            const th = document.createElement("th");
            th.innerHTML = inlineMarkdown(h);
            tr.append(th);
          });
          thead.append(tr);
          table.append(thead);
          i += 2;
          const tbody = document.createElement("tbody");
          while (i < lines.length && lines[i].trim().includes("|")) {
            const cells = lines[i].trim().replace(/^\|+|\|+$/g, "").split("|").map(c => c.trim());
            const r = document.createElement("tr");
            cells.forEach(c => {
              const td = document.createElement("td");
              td.innerHTML = inlineMarkdown(c);
              r.append(td);
            });
            tbody.append(r);
            i++;
          }
          table.append(tbody);
          tableWrap.append(table);
          prose.append(tableWrap);
          continue;
        }

        // Unordered list
        if (/^[-*•]\s+/.test(trimmed)) {
          const ul = document.createElement("ul");
          while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
            const li = document.createElement("li");
            li.innerHTML = inlineMarkdown(lines[i].trim().replace(/^[-*•]\s+/, ""));
            ul.append(li);
            i++;
          }
          prose.append(ul);
          continue;
        }

        // Ordered list
        if (/^\d+\.\s+/.test(trimmed)) {
          const ol = document.createElement("ol");
          while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
            const li = document.createElement("li");
            li.innerHTML = inlineMarkdown(lines[i].trim().replace(/^\d+\.\s+/, ""));
            ol.append(li);
            i++;
          }
          prose.append(ol);
          continue;
        }

        // Paragraph
        const paraLines = [];
        while (
          i < lines.length &&
          lines[i].trim() &&
          !/^(#{1,3}\s+|>\s+|[-*•]\s+|\d+\.\s+)/.test(lines[i].trim())
        ) {
          paraLines.push(inlineMarkdown(lines[i].trim()));
          i++;
        }
        const p = document.createElement("p");
        p.innerHTML = paraLines.join("<br>");
        prose.append(p);
      }

      if (prose.childNodes.length) container.append(prose);
    });
  }

  function buildMinimalContext(mode) {
    const b = bridge();
    if (!b || !prefs.consentWorkspace || prefs.forceOffline) return null;
    const state = b.getState();
    const orderedAssignments = b.ordered(state.assignments).slice(0, 25).map(a => ({
      id: a.id,
      title: a.title,
      subject: a.subject,
      due: a.due,
      done: Boolean(a.done),
      source: a.source,
      notes: (a.notes || "").slice(0, 240)
    }));
    const ctx = {
      assignments: orderedAssignments,
      classes: state.classes.slice(0, 20),
      attendance: state.attendance.slice(0, 15)
    };
    if (mode === "workspace" || mode === "planner") {
      ctx.notices = state.notices.slice(-10).map(n => ({ title: n.title, text: (n.text || "").slice(0, 180) }));
      ctx.resources = state.resources.slice(0, 12).map(r => ({ title: r.title, category: r.category, url: r.url }));
    }
    return ctx;
  }

  function isWorkspaceIntent(question, mode, thread) {
    const b = bridge();
    const q = b ? b.normalize(question) : String(question || "").toLowerCase();
    const explicitWorkspace = /\b(assignment|assignments|due|deadline|deadlines|overdue|tomorrow|this week|today|pending|completed|timetable|attendance|bookmark|notice|announcement|workload|next assignment|next deadline|my classes|my notes|my resources|my schedule)\b/.test(q) ||
      /^(add|create|mark|complete|update|delete|remove)\b.*\b(assignment|task|class|note|notice|resource)\b/i.test(question);
    if (explicitWorkspace) return true;

    if (b) {
      const state = b.getState();
      const matchedSaved = state.assignments.some(a => {
        const t = b.normalize(a.title);
        const s = b.normalize(a.subject);
        return (t && q.includes(t)) || (s && s.length > 2 && q.includes(s));
      });
      if (matchedSaved) return true;
    }

    if (mode === "workspace") {
      const generalTutoring = /^(explain|what is|how does|write|code|implement|debug|solve|prove|define|teach|give me)\b/i.test(question.trim()) &&
        !/\b(assignment|deadline|due|saved|my|workspace|class|attendance|resource|notice)\b/i.test(question);
      if (!generalTutoring) return true;
    }

    const lastBot = [...(thread?.messages || [])].reverse().find(m => m.role === "assistant");
    if (lastBot && lastBot.badgeType === "verified" && /\b(days left|how long|prepare|study plan|due|notes|instructions|mark it|complete it)\b/i.test(question)) {
      return true;
    }
    return false;
  }

  function findFollowUpAssignment(thread, question) {
    const b = bridge();
    if (!b) return null;
    const state = b.getState();
    const q = b.normalize(question);
    const direct = state.assignments.find(a => q.includes(b.normalize(a.title)));
    if (direct) return direct;

    const lastBot = [...(thread?.messages || [])].reverse().find(m => m.role === "assistant");
    if (lastBot && lastBot.badgeType === "verified" && /\b(it|that|this|same|days left|how long|prepare|plan|complete|done)\b/.test(q)) {
      for (let i = thread.messages.length - 1; i >= Math.max(0, thread.messages.length - 4); i--) {
        const m = thread.messages[i];
        if (m.items && m.items.length) {
          const found = state.assignments.find(a => a.id === m.items[0].id);
          if (found) return found;
        }
        const mNorm = b.normalize(m.content || "");
        const byTitle = state.assignments.find(a => a.title && mNorm.includes(b.normalize(a.title)));
        if (byTitle) return byTitle;
      }
    }
    return null;
  }

  function runOfflineAssistant(question, mode, thread) {
    const b = bridge();
    const state = b.getState();
    const q = b.normalize(question);

    // Guard: Never route general educational/coding questions into assignment lookup!
    if (!isWorkspaceIntent(question, mode, thread)) {
      if (/\bpdf\b/i.test(question)) {
        return {
          badgeType: "offline",
          content: "**Working with Assignment PDFs**\n\n- You can open or download any attached PDF from an assignment's details card.\n- To discuss specific sections in chat, paste the key text or attach a `.txt` / `.md` / code excerpt using the **Attach** button.\n- Switch to **Workspace** mode to check which assignments have upcoming deadlines.",
          items: []
        };
      }
      if (prefs.forceOffline) {
        return {
          badgeType: "offline",
          content: "**Basic lookup only is enabled.**\n\nThis mode answers questions about your saved assignments, deadlines, and timetable. Uncheck **Basic lookup only** to ask general study questions, or switch to **Workspace** for deadline lookup.",
          items: []
        };
      }
      return {
        badgeType: "offline",
        content: "**Conversational AI is currently unavailable.**\n\nYour assignment and deadline tools still work normally:\n- Switch to **Workspace** mode to ask *\"What assignments are due this week?\"*, *\"Which assignment should I complete first?\"*, or *\"Show my pending assignments.\"*",
        items: []
      };
    }

    // Propose confirmed assignment completion offline
    const markMatch = question.match(/mark\s+["']?(.+?)["']?\s+(?:as\s+)?(complete|completed|done|pending)/i);
    if (markMatch) {
      const targetQuery = b.normalize(markMatch[1]);
      const wantDone = /complete|done/i.test(markMatch[2]);
      const found = state.assignments.find(a => b.normalize(a.title).includes(targetQuery)) ||
        findFollowUpAssignment(thread, question);
      if (found) {
        return {
          badgeType: "verified",
          content: "Please confirm updating **" + found.title + "** below:",
          items: [found],
          action: {
            type: "toggle_assignment",
            summary: (wantDone ? "Mark complete: " : "Mark pending: ") + found.title,
            payload: { id: found.id, title: found.title, done: wantDone }
          }
        };
      }
    }

    // Propose confirmed assignment creation offline
    const addMatch = question.match(/add(?:\s+an?)?\s+assignment[:\s]+(.+?)\s+due\s+(\d{4}-\d{2}-\d{2})(?:\s+from\s+(.+))?/i);
    if (addMatch) {
      const title = addMatch[1].trim();
      const due = addMatch[2].trim();
      const source = (addMatch[3] || "DeskPilot").trim();
      return {
        badgeType: "verified",
        content: "I prepared this new assignment. Click **Confirm & Save** to add it to your local browser list:",
        items: [],
        action: {
          type: "create_assignment",
          summary: "Create \"" + title + "\" · Due " + b.prettyDate(due) + " · Source: " + source,
          payload: { title, subject: "General", due, source, notes: "" }
        }
      };
    }

    // Attendance offline
    if (/attendance|present|absent|75/.test(q)) {
      if (!state.attendance.length) {
        return { badgeType: "verified", content: "You haven't logged any personal attendance courses yet in **Campus Hub**.", items: [] };
      }
      const lines = state.attendance.map(item => {
        const pct = item.total ? Math.round((item.present / item.total) * 100) : 0;
        return "- **" + item.course + "**: " + item.present + "/" + item.total + " classes (`" + pct + "%`)";
      });
      return { badgeType: "verified", content: "**Personal attendance entries:**\n" + lines.join("\n"), items: [] };
    }

    // Timetable / classes offline
    if (/timetable|class|classes/.test(q) && !/assignment/.test(q)) {
      if (!state.classes.length) {
        return { badgeType: "verified", content: "No personal classes are saved yet in **Campus Hub**.", items: [] };
      }
      const lines = state.classes.map(c => "- **" + c.subject + "** — " + c.day + " at `" + c.time + "`" + (c.room ? " (" + c.room + ")" : ""));
      return { badgeType: "verified", content: "**Your saved weekly classes:**\n" + lines.join("\n"), items: [] };
    }

    // Resources / notices offline
    if (/resource|bookmark|link|notice|announcement/.test(q)) {
      const parts = [];
      if (state.resources.length) {
        parts.push("**Saved study links:**\n" + state.resources.slice(0, 6).map(r => "- " + r.title + " (" + r.category + ")").join("\n"));
      }
      if (state.notices.length) {
        parts.push("**Saved announcements:**\n" + state.notices.slice(-5).map(n => "- **" + n.title + "**: " + n.text).join("\n"));
      }
      if (parts.length) return { badgeType: "verified", content: parts.join("\n\n"), items: [] };
      return { badgeType: "verified", content: "No saved study links or announcements found yet in **Resources**.", items: [] };
    }

    // Study plan for next assignment offline (grounded in real saved records)
    if (/study plan|schedule|prepare|prep|checklist/.test(q) && /assignment|next|deadline/.test(q)) {
      const pending = b.ordered(state.assignments.filter(a => !a.done));
      if (!pending.length) {
        return { badgeType: "verified", content: "You have no pending saved assignments right now. Add an assignment first so I can build a deadline-grounded study plan.", items: [] };
      }
      const target = findFollowUpAssignment(thread, question) || pending[0];
      const diff = b.dayDifference(target.due);
      const timing = diff < 0 ? Math.abs(diff) + " day(s) overdue" : diff === 0 ? "Due today" : diff + " day(s) left";
      return {
        badgeType: "verified",
        content: "**Grounded Study Plan for " + target.title + "** (" + target.subject + " · " + timing + ")\n1. **Clarify requirements** — Source: *" + target.source + "*; Notes: *" + (target.notes || "None saved") + "*\n2. **Deep work block (25–50m)** — Select `" + target.title + "` in the Focus Study Timer on your dashboard.\n3. **Review & submit** — Final check before **" + b.prettyDate(target.due) + "**.",
        items: [target]
      };
    }

    // Contextual follow-up on previous verified assignment
    const followUp = findFollowUpAssignment(thread, question);
    if (followUp && /days left|how long|prepare|study plan|plan|when|due|note|instruction/.test(q)) {
      const diff = b.dayDifference(followUp.due);
      const timing = followUp.done ? "Completed" : diff < 0 ? Math.abs(diff) + " day(s) overdue" : diff === 0 ? "Due today" : diff + " day(s) left";
      return {
        badgeType: "verified",
        content: "**" + followUp.title + "** (" + followUp.subject + ")\n- Due: **" + b.prettyDate(followUp.due) + "** (" + timing + ")\n- Source: " + followUp.source + "\n- Notes: " + (followUp.notes || "None saved"),
        items: [followUp]
      };
    }

    // Standard offline assignment matcher (only reached for workspace queries)
    const reply = b.buildOfflineReply(question);
    const isFallbackMiss = reply.text.includes("offline rule-based assistant");
    if (isFallbackMiss) {
      return {
        badgeType: "verified",
        content: "I didn't find a matching saved record in your workspace. Try asking:\n- *\"What assignments are due tomorrow?\"*\n- *\"What's overdue?\"*\n- *\"Create a study plan for my next assignment.\"*",
        items: []
      };
    }

    return {
      badgeType: "verified",
      content: reply.text,
      items: reply.items || []
    };
  }

  function renderThreadsList() {
    const list = $("dpThreadList");
    if (!list) return;
    list.replaceChildren();
    threads.forEach(thread => {
      const row = document.createElement("div");
      row.className = "dp-thread-item" + (thread.id === activeThreadId ? " active" : "");

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dp-thread-title";
      btn.style.border = "0";
      btn.style.background = "transparent";
      btn.style.textAlign = "left";
      btn.textContent = thread.title;
      btn.addEventListener("click", () => {
        activeThreadId = thread.id;
        renderMessages();
        renderThreadsList();
        renderModeBar();
        renderSuggestions();
      });

      const del = document.createElement("button");
      del.type = "button";
      del.className = "dp-thread-del";
      del.setAttribute("aria-label", "Delete chat");
      del.textContent = "×";
      del.addEventListener("click", e => {
        e.stopPropagation();
        threads = threads.filter(t => t.id !== thread.id);
        if (!threads.length) threads.push(createThreadObject("ask"));
        if (activeThreadId === thread.id) activeThreadId = threads[0].id;
        persistThreads();
        renderThreadsList();
        renderMessages();
        renderModeBar();
        renderSuggestions();
      });

      row.append(btn, del);
      list.append(row);
    });
  }

  function renderModeBar() {
    const t = getActiveThread();
    document.querySelectorAll("#dpModeBar .dp-mode-btn").forEach(btn => {
      const active = btn.dataset.mode === t.mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });
  }

  function renderSuggestions() {
    const sug = $("chatSuggestions");
    if (!sug) return;
    const mode = getActiveThread().mode || "ask";
    const list = MODE_SUGGESTIONS[mode] || MODE_SUGGESTIONS.ask;
    sug.replaceChildren();
    list.forEach(item => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = item.label;
      b.addEventListener("click", () => sendMessage(item.q));
      sug.append(b);
    });
  }

  function createActionCard(msg) {
    const action = msg.action;
    const card = document.createElement("div");
    card.className = "dp-action-card";

    const head = document.createElement("div");
    head.className = "dp-action-head";
    head.textContent = "Proposed Workspace Change · Confirmation Required";

    const summary = document.createElement("div");
    summary.className = "dp-action-summary";
    summary.textContent = action.summary || action.type;

    card.append(head, summary);

    if (msg.actionState === "confirmed") {
      const done = document.createElement("div");
      done.className = "dp-action-done";
      done.textContent = "✓ Saved: " + (msg.actionResult || "Applied to local workspace.");
      card.append(done);
      return card;
    }

    if (msg.actionState === "cancelled") {
      const cancelled = document.createElement("div");
      cancelled.className = "dp-action-done";
      cancelled.textContent = "Cancelled — no data was changed.";
      card.append(cancelled);
      return card;
    }

    const btns = document.createElement("div");
    btns.className = "dp-action-btns";

    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.className = "dp-confirm-btn";
    confirmBtn.textContent = "Confirm & Save";
    confirmBtn.addEventListener("click", () => {
      const res = bridge().applyWorkspaceAction(action);
      msg.actionState = res.ok ? "confirmed" : "pending";
      msg.actionResult = res.message;
      if (!res.ok) alert(res.message);
      persistThreads();
      renderMessages();
    });

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "dp-cancel-btn";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", () => {
      msg.actionState = "cancelled";
      persistThreads();
      renderMessages();
    });

    btns.append(confirmBtn, cancelBtn);
    card.append(btns);
    return card;
  }

  function appendMessageElement(msg) {
    const box = document.createElement("div");
    box.className = "message " + (msg.role === "user" ? "user" : "bot");
    box.dataset.msgid = msg.id;

    if (msg.role === "user") {
      box.textContent = msg.content;
      return box;
    }

    const head = document.createElement("div");
    head.className = "dp-msg-head";
    const badge = document.createElement("span");
    const bType = msg.badgeType || "ai";
    badge.className = "dp-msg-badge " + bType;
    badge.textContent = bType === "verified" ? "Verified workspace data" : bType === "offline" ? "On-device lookup" : "DeskPilot AI";
    const copyMsgBtn = document.createElement("button");
    copyMsgBtn.type = "button";
    copyMsgBtn.className = "dp-msg-copy";
    copyMsgBtn.textContent = "Copy";
    copyMsgBtn.setAttribute("aria-label", "Copy response");
    copyMsgBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(msg.content || "");
        copyMsgBtn.textContent = "Copied!";
        setTimeout(() => { copyMsgBtn.textContent = "Copy"; }, 1400);
      } catch {
        copyMsgBtn.textContent = "Copy failed";
      }
    });
    head.append(badge, copyMsgBtn);
    box.append(head);

    const body = document.createElement("div");
    body.className = "dp-msg-body";
    renderMarkdown(body, msg.content || "");
    box.append(body);

    if (msg.items && msg.items.length) {
      const cards = document.createElement("div");
      cards.className = "chat-cards";
      msg.items.forEach(item => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "chat-card";
        const left = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = item.title;
        const small = document.createElement("small");
        small.textContent = item.subject + " · " + bridge().prettyDate(item.due);
        left.append(strong, small);
        const diff = bridge().dayDifference(item.due);
        const pill = document.createElement("span");
        pill.className = "chat-card-pill" + (!item.done && diff < 0 ? " overdue" : "");
        pill.textContent = item.done ? "Done" : bridge().dueLabel(diff);
        btn.append(left, pill);
        btn.addEventListener("click", () => bridge().openDetails(item.id));
        cards.append(btn);
      });
      box.append(cards);
    }

    if (msg.action) {
      box.append(createActionCard(msg));
    }

    return box;
  }

  function scrollMessagesToBottom(force = false) {
    const root = $("messages");
    if (!root) return;
    if (force || !userScrolledUp) {
      root.scrollTop = root.scrollHeight;
    }
  }

  function renderMessages() {
    const root = $("messages");
    if (!root) return;
    root.replaceChildren();
    const thread = getActiveThread();
    thread.messages.forEach(msg => root.append(appendMessageElement(msg)));
    updateStreamControls();
    scrollMessagesToBottom(true);
  }

  function updateStreamControls() {
    const wrap = $("dpStreamControls");
    const stopBtn = $("dpStopBtn");
    const regenBtn = $("dpRegenerateBtn");
    if (!wrap || !stopBtn || !regenBtn) return;
    const streaming = Boolean(activeAbort);
    const thread = getActiveThread();
    const hasAssistantReply = thread.messages.some(m => m.role === "assistant") && thread.messages.some(m => m.role === "user");
    stopBtn.hidden = !streaming;
    regenBtn.hidden = streaming || !hasAssistantReply;
    wrap.hidden = stopBtn.hidden && regenBtn.hidden;
  }

  function updateStatusUI() {
    const badge = $("dpEngineBadge");
    const badgeText = badge ? badge.querySelector("span") || badge : null;
    const sub = $("chatIndexStatus");
    const footer = $("dpFooterNote");
    const banner = $("dpConfigBanner");
    const modePill = $("dpActiveModePill");
    const b = bridge();
    const count = b ? b.getState().assignments.length : 0;
    const mode = getActiveThread().mode || "ask";
    const modeLabel = mode.charAt(0).toUpperCase() + mode.slice(1);

    if (prefs.forceOffline) {
      if (badge) badge.classList.remove("is-cloud");
      if (badgeText) badgeText.textContent = "Quick Lookup";
      if (banner) banner.hidden = true;
      if (modePill) modePill.textContent = modeLabel + " · Quick Lookup";
      if (sub) sub.textContent = "On-device lookup · " + count + " assignments";
      if (footer) footer.textContent = "Quick lookup active · Your data stays on this device";
    } else if (serverStatus.configured) {
      if (badge) badge.classList.add("is-cloud");
      if (badgeText) badgeText.textContent = "AI · Ready";
      if (banner) banner.hidden = true;
      if (modePill) modePill.textContent = modeLabel + " · AI Ready";
      if (sub) sub.textContent = (prefs.consentWorkspace ? "Workspace context shared" : "General AI (workspace private)") + " · " + count + " saved";
      if (footer) footer.textContent = prefs.consentWorkspace
        ? "Workspace summary shared by consent · Edits always ask for confirmation"
        : "Workspace stays private unless 'Share workspace context' is enabled";
    } else {
      if (badge) badge.classList.remove("is-cloud");
      if (badgeText) badgeText.textContent = "Workspace Mode";
      if (banner) banner.hidden = !serverStatus.checked;
      if (modePill) modePill.textContent = modeLabel + " · Workspace";
      if (sub) sub.textContent = "Assignment lookup ready · " + count + " saved";
      if (footer) footer.textContent = "Private by default · Workspace mode works offline on this device";
    }
  }

  async function checkServerStatus() {
    try {
      const res = await fetch("/api/desk-pilot", { method: "GET" });
      if (!res.ok) throw new Error("status");
      const data = await res.json();
      serverStatus = {
        checked: true,
        configured: Boolean(data.configured),
        provider: data.provider || null,
        model: data.model || null
      };
    } catch {
      serverStatus = { checked: true, configured: false, provider: null, model: null };
    }
    updateStatusUI();
  }

  function clearAttachment() {
    pendingAttachment = null;
    const chip = $("dpAttachedChip");
    const fileInput = $("dpAttachInput");
    if (chip) chip.hidden = true;
    if (fileInput) fileInput.value = "";
  }

  async function sendMessage(rawText, isRegenerate = false) {
    let text = String(rawText || "").trim();
    if (!text && !pendingAttachment) return;
    if (activeAbort) return;

    if (!isRegenerate && pendingAttachment) {
      const attBlock = "\n\nAttached file `" + pendingAttachment.name + "`:\n```" + pendingAttachment.ext + "\n" + pendingAttachment.content + "\n```";
      text = (text || "Please inspect this attached file:") + attBlock;
      clearAttachment();
    }

    const thread = getActiveThread();
    if (!isRegenerate) {
      if (thread.title === "New study chat") {
        const cleanTitle = text.replace(/Attached file[\s\S]*$/, "").trim() || "Attached study file";
        thread.title = cleanTitle.slice(0, 36) + (cleanTitle.length > 36 ? "…" : "");
      }
      thread.messages.push({ id: genId(), role: "user", content: text });
      thread.updatedAt = Date.now();
      persistThreads();
      renderThreadsList();
      renderMessages();
    }

    const useModel = !prefs.forceOffline && serverStatus.configured;
    if (!useModel) {
      const reply = runOfflineAssistant(text, thread.mode, thread);
      thread.messages.push({
        id: genId(),
        role: "assistant",
        badgeType: reply.badgeType,
        content: reply.content,
        items: reply.items || [],
        action: reply.action || null,
        actionState: reply.action ? "pending" : undefined
      });
      thread.updatedAt = Date.now();
      persistThreads();
      renderMessages();
      return;
    }

    // Keep saved workspace records private unless the user explicitly shares them with the model.
    if (isWorkspaceIntent(text, thread.mode, thread) && !prefs.consentWorkspace) {
      const offlinePreview = runOfflineAssistant(text, thread.mode, thread);
      thread.messages.push({
        id: genId(),
        role: "assistant",
        badgeType: "verified",
        content: offlinePreview.content + "\n\n*(Answered from saved records without sending them to an AI model. Toggle **Share workspace context** to let the selected model use these records.)*",
        items: offlinePreview.items || [],
        action: offlinePreview.action || null,
        actionState: offlinePreview.action ? "pending" : undefined
      });
      thread.updatedAt = Date.now();
      persistThreads();
      renderMessages();
      return;
    }

    // Stream from /api/desk-pilot
    const assistantMsg = {
      id: genId(),
      role: "assistant",
      badgeType: prefs.consentWorkspace ? "verified" : "ai",
      content: "",
      items: [],
      action: null
    };
    thread.messages.push(assistantMsg);
    renderMessages();

    const bubbleBody = document.querySelector('[data-msgid="' + assistantMsg.id + '"] .dp-msg-body');
    if (bubbleBody) {
      const dots = document.createElement("div");
      dots.className = "typing-dots";
      dots.append(document.createElement("span"), document.createElement("span"), document.createElement("span"));
      bubbleBody.replaceChildren(dots);
    }

    activeAbort = new AbortController();
    updateStreamControls();

    try {
      const historyPayload = thread.messages
        .slice(0, -1)
        .filter(m => m.role === "user" || m.role === "assistant")
        .slice(-14)
        .map(m => ({ role: m.role, content: m.content }));

      const res = await fetch("/api/desk-pilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: thread.mode,
          messages: historyPayload,
          workspaceContext: buildMinimalContext(thread.mode)
        }),
        signal: activeAbort.signal
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        if (res.status === 503 && errData.code === "NO_PROVIDER_CONFIGURED") {
          serverStatus.configured = false;
          updateStatusUI();
          thread.messages.pop();
          const fallback = runOfflineAssistant(text, thread.mode, thread);
          thread.messages.push({
            id: genId(),
            role: "assistant",
            badgeType: fallback.badgeType,
            content: fallback.content,
            items: fallback.items || [],
            action: fallback.action || null,
            actionState: fallback.action ? "pending" : undefined
          });
          persistThreads();
          return;
        }
        throw new Error(errData.error || "Request failed (" + res.status + ")");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop() || "";

        for (const frame of frames) {
          const line = frame.trim();
          if (!line.startsWith("data:")) continue;
          try {
            const evt = JSON.parse(line.slice(5).trim());
            if (evt.type === "delta" && evt.delta) {
              assistantMsg.content += evt.delta;
              if (bubbleBody) {
                const { cleanText } = extractActionBlock(assistantMsg.content);
                renderMarkdown(bubbleBody, cleanText);
                scrollMessagesToBottom(false);
              }
            } else if (evt.type === "error") {
              assistantMsg.content += (assistantMsg.content ? "\n\n" : "") + "⚠️ " + (evt.error || "Stream interrupted.");
            }
          } catch {
            /* Ignore malformed SSE chunk */
          }
        }
      }

      const parsed = extractActionBlock(assistantMsg.content);
      assistantMsg.content = parsed.cleanText || assistantMsg.content;
      if (parsed.action) {
        assistantMsg.action = parsed.action;
        assistantMsg.actionState = "pending";
      }
      thread.updatedAt = Date.now();
      persistThreads();
    } catch (err) {
      if (err.name === "AbortError") {
        assistantMsg.content = (assistantMsg.content || "") + (assistantMsg.content ? "\n\n*(Stopped)*" : "*(Generation stopped)*");
        persistThreads();
      } else {
        assistantMsg.badgeType = "offline";
        assistantMsg.content = "⚠️ " + (err.message || "Could not reach DeskPilot AI.");
        persistThreads();
      }
    } finally {
      activeAbort = null;
      renderMessages();
      updateStreamControls();
    }
  }

  function startNewChat() {
    const mode = getActiveThread().mode || "ask";
    const fresh = createThreadObject(mode);
    threads.unshift(fresh);
    activeThreadId = fresh.id;
    persistThreads();
    renderThreadsList();
    renderMessages();
    renderModeBar();
    renderSuggestions();
    $("chatInput")?.focus();
  }

  function init() {
    const panel = $("chatPanel");
    const launch = $("chatLaunch");
    const input = $("chatInput");
    const consentToggle = $("dpConsentToggle");
    const offlineToggle = $("dpOfflineToggle");
    const messagesEl = $("messages");

    if (!panel || !launch || !input) return;

    if (consentToggle) {
      consentToggle.checked = Boolean(prefs.consentWorkspace);
      consentToggle.addEventListener("change", () => {
        prefs.consentWorkspace = consentToggle.checked;
        saveJson(PREFS_KEY, prefs);
        updateStatusUI();
      });
    }

    if (offlineToggle) {
      offlineToggle.checked = Boolean(prefs.forceOffline);
      offlineToggle.addEventListener("change", () => {
        prefs.forceOffline = offlineToggle.checked;
        saveJson(PREFS_KEY, prefs);
        updateStatusUI();
      });
    }

    messagesEl?.addEventListener("scroll", () => {
      const gap = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight;
      userScrolledUp = gap > 60;
    });

    launch.addEventListener("click", () => {
      const open = !panel.hidden;
      panel.hidden = open;
      launch.setAttribute("aria-expanded", String(!open));
      if (!open) {
        checkServerStatus();
        input.focus();
      }
    });

    function setFullscreen(open) {
      panel.classList.toggle("is-fullscreen", open);
      const backdrop = $("dpBackdrop");
      if (backdrop) backdrop.hidden = !open;
      const hist = $("dpHistoryPane");
      if (hist && open && window.innerWidth > 820) hist.hidden = false;
      if (!open && hist && window.innerWidth <= 820) hist.hidden = true;
    }

    $("chatClose")?.addEventListener("click", () => {
      panel.hidden = true;
      setFullscreen(false);
      launch.setAttribute("aria-expanded", "false");
    });

    $("dpBackdrop")?.addEventListener("click", () => {
      setFullscreen(false);
    });

    $("dpExpandBtn")?.addEventListener("click", () => {
      setFullscreen(!panel.classList.contains("is-fullscreen"));
      input.focus();
    });

    $("dpSwitchWorkspaceBtn")?.addEventListener("click", () => {
      const thread = getActiveThread();
      thread.mode = "workspace";
      persistThreads();
      renderModeBar();
      renderSuggestions();
      updateStatusUI();
      input.focus();
    });

    $("dpAttachBtn")?.addEventListener("click", () => {
      $("dpAttachInput")?.click();
    });

    $("dpAttachInput")?.addEventListener("change", () => {
      const file = $("dpAttachInput")?.files?.[0];
      if (!file) return;
      if (file.size > 64 * 1024) {
        alert("Please attach a text or code file under 64 KB.");
        $("dpAttachInput").value = "";
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const content = String(reader.result || "").slice(0, 12000);
        const ext = (file.name.split(".").pop() || "txt").toLowerCase();
        pendingAttachment = { name: file.name, ext, content };
        const chip = $("dpAttachedChip");
        const nameEl = $("dpAttachedName");
        if (nameEl) nameEl.textContent = "📎 " + file.name;
        if (chip) chip.hidden = false;
        input.focus();
      };
      reader.readAsText(file);
    });

    $("dpAttachedRemove")?.addEventListener("click", clearAttachment);

    $("dpHistoryToggle")?.addEventListener("click", () => {
      const hist = $("dpHistoryPane");
      if (hist) hist.hidden = !hist.hidden;
    });
    $("dpHistoryClose")?.addEventListener("click", () => {
      const hist = $("dpHistoryPane");
      if (hist) hist.hidden = true;
    });

    $("dpNewChatBtn")?.addEventListener("click", startNewChat);
    $("dpNewChatSide")?.addEventListener("click", startNewChat);

    $("dpStopBtn")?.addEventListener("click", () => {
      if (activeAbort) activeAbort.abort();
    });

    $("dpRegenerateBtn")?.addEventListener("click", () => {
      if (activeAbort) return;
      const thread = getActiveThread();
      while (thread.messages.length && thread.messages[thread.messages.length - 1].role === "assistant") {
        thread.messages.pop();
      }
      const lastUser = [...thread.messages].reverse().find(m => m.role === "user");
      if (lastUser) sendMessage(lastUser.content, true);
    });

    document.querySelectorAll("#dpModeBar .dp-mode-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const thread = getActiveThread();
        thread.mode = btn.dataset.mode || "ask";
        persistThreads();
        renderModeBar();
        renderSuggestions();
        updateStatusUI();
      });
    });

    $("chatForm")?.addEventListener("submit", e => {
      e.preventDefault();
      const val = input.value;
      if (!val.trim() && !pendingAttachment) return;
      input.value = "";
      input.style.height = "auto";
      sendMessage(val);
    });

    input.addEventListener("input", () => {
      input.style.height = "auto";
      input.style.height = Math.min(120, input.scrollHeight) + "px";
    });

    input.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        $("chatForm")?.requestSubmit();
      }
    });

    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && !panel.hidden) {
        if (panel.classList.contains("is-fullscreen")) {
          setFullscreen(false);
        } else {
          panel.hidden = true;
          launch.setAttribute("aria-expanded", "false");
          launch.focus();
        }
      }
    });

    renderThreadsList();
    renderModeBar();
    renderSuggestions();
    renderMessages();
    updateStatusUI();
  }

  window.DeskPilot = {
    refreshMeta: updateStatusUI
  };

  init();
})();
