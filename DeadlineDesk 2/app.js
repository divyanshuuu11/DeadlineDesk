"use strict";

/**
 * DeadlineDesk MVP — browser-only assignment tracker.
 * Storage key matches the currently deployed version so browser data can survive updates.
 * This assistant uses deterministic text matching, not a hosted AI model.
 */
const STORAGE_KEY = "deadlinedesk-assignments-v1";
let demoMode = false; // Temporary in-memory sandbox; never writes real academic data.
const STORE = {
  classes: "deadlinedesk-classes-v1",
  attendance: "deadlinedesk-attendance-v1",
  resources: "deadlinedesk-resources-v1",
  notices: "deadlinedesk-notices-v1",
  timer: "deadlinedesk-timer-v1",
  theme: "deadlinedesk-theme-v1"
};
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const $ = id => document.getElementById(id);
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const safeLoad = key => {
  try {
    const result = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(result) ? result : [];
  } catch {
    return [];
  }
};
const saveModule = (key, data) => {
  if (demoMode) return true;
  try {
    localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    alert("Unable to save. Please check your browser storage.");
    return false;
  }
};
const generateId = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
function isoDate(y, m, d) {
  return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
}
function todayIso() {
  const now = new Date();
  return isoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

let assignments = [];
let classes = safeLoad(STORE.classes);
let attendance = safeLoad(STORE.attendance);
let resources = safeLoad(STORE.resources);
let notices = safeLoad(STORE.notices);
let view = "pending";
let searchQuery = "";
let urgencyFilter = "all";
let sortMode = "due";
let calendarView = "month";
let activeDisplayName = "";
let universeFilter = "pending";
let universePaused = false;
let universeCtrl = null;
let universeScriptPromise = null;
let editingId = null;
let selectedId = null;

const make = (tag, cls = "", txt) => {
  const node = document.createElement(tag);
  node.className = cls;
  if (txt !== undefined) node.textContent = txt;
  return node;
};

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(saved)) throw new Error("Unexpected saved data");
    assignments = saved.filter(a => a && typeof a.title === "string" && typeof a.due === "string");
  } catch {
    assignments = [];
    feedback("Saved assignments could not be read. Your existing browser data was not overwritten.");
  }
}

function feedback(text) {
  $("feedback").textContent = text;
  $("feedback").hidden = false;
}

function persist() {
  if (demoMode) return true;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(assignments));
    $("feedback").hidden = true;
    return true;
  } catch {
    feedback("Browser storage is unavailable. Your change could not be saved.");
    return false;
  }
}

function dayDifference(iso) {
  const [year, month, date] = iso.split("-").map(Number);
  if (![year, month, date].every(Number.isFinite)) return NaN;
  const today = new Date();
  return Math.round((Date.UTC(year, month - 1, date) -
    Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000);
}

function prettyDate(iso) {
  const [year, month, date] = iso.split("-").map(Number);
  const value = new Date(year, month - 1, date);
  return Number.isNaN(value.getTime()) ? iso : value.toLocaleDateString(undefined, {
    year: "numeric", month: "short", day: "numeric"
  });
}

function ordered(items) {
  return [...items].sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title));
}

function dueLabel(diff) {
  if (Number.isNaN(diff)) return "Upcoming";
  if (diff < 0) return Math.abs(diff) + "d overdue";
  if (diff === 0) return "Due today";
  if (diff === 1) return "Due tomorrow";
  return "In " + diff + "d";
}

function renderHeroStage() {
  const now = new Date();
  const calMonth = $("heroCalMonth");
  const calDay = $("heroCalDay");
  const calWeekday = $("heroCalWeekday");
  if (calMonth) calMonth.textContent = now.toLocaleDateString(undefined, { month: "short" }).toUpperCase();
  if (calDay) calDay.textContent = String(now.getDate()).padStart(2, "0");
  if (calWeekday) calWeekday.textContent = now.toLocaleDateString(undefined, { weekday: "short" }).toUpperCase();

  const container = $("heroFloatCards");
  if (!container) return;
  container.replaceChildren();

  const upcoming = ordered(assignments.filter(a => !a.done)).slice(0, 2);
  const cards = upcoming.length
    ? upcoming.map(item => ({
        id: item.id,
        subject: item.subject,
        title: item.title,
        dueText: dueLabel(dayDifference(item.due)),
        urgent: dayDifference(item.due) <= 1,
        hint: "Inspect details →",
        live: true
      }))
    : [
        {
          subject: "Sample · CS",
          title: "Capture your next assignment",
          dueText: "In 3d",
          urgent: false,
          hint: "Click to add →",
          live: false
        },
        {
          subject: "Study Flow",
          title: "Stay ahead of lab & exam deadlines",
          dueText: "Today",
          urgent: true,
          hint: "Try Ask Desk ✦",
          live: false
        }
      ];

  cards.forEach((card, index) => {
    const btn = make("button", "float-card " + (index === 0 ? "card-top" : "card-bottom"));
    btn.type = "button";
    btn.setAttribute("aria-label", card.live ? "View details for " + card.title : "Add a new assignment");

    const top = make("div", "float-card-top");
    top.append(
      make("span", "float-badge" + (card.urgent ? " urgent" : ""), card.subject),
      make("span", "float-due", card.dueText)
    );
    btn.append(top, make("strong", "", card.title), make("small", "", card.hint));
    btn.addEventListener("click", () => {
      if (card.live) openDetails(card.id);
      else openEditor();
    });
    container.append(btn);
  });
}

function animateCount(el, target) {
  if (!el) return;
  const from = Number(el.dataset.val ?? el.textContent) || 0;
  el.dataset.val = String(target);
  if (from === target || prefersReducedMotion()) {
    el.textContent = String(target);
    return;
  }
  const start = performance.now();
  const duration = 300;
  function step(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = String(Math.round(from + (target - from) * eased));
    if (t < 1) requestAnimationFrame(step);
    else el.textContent = String(target);
  }
  requestAnimationFrame(step);
}

function renderBentoKpis(pending, completed) {
  const overdueCount = pending.filter(a => dayDifference(a.due) < 0).length;
  const soonCount = pending.filter(a => {
    const d = dayDifference(a.due);
    return d >= 0 && d <= 7;
  }).length;

  animateCount($("pendingCount"), pending.length);
  animateCount($("soonCount"), soonCount);
  animateCount($("doneCount"), completed.length);

  const pendingSub = $("pendingSub");
  if (pendingSub) {
    pendingSub.textContent = pending.length
      ? (overdueCount ? overdueCount + " overdue · " + (pending.length - overdueCount) + " upcoming" : "All on schedule")
      : "Nothing pending";
  }

  const overdueBar = $("urgencyOverdueBar");
  const upcomingBar = $("urgencyUpcomingBar");
  if (overdueBar && upcomingBar) {
    if (!pending.length) {
      overdueBar.style.width = "0%";
      upcomingBar.style.width = "0%";
    } else {
      const oPct = (overdueCount / pending.length) * 100;
      overdueBar.style.width = oPct.toFixed(1) + "%";
      upcomingBar.style.width = (100 - oPct).toFixed(1) + "%";
    }
  }

  const soonSub = $("soonSub");
  if (soonSub) {
    const todayDue = pending.filter(a => dayDifference(a.due) === 0).length;
    soonSub.textContent = todayDue ? todayDue + " due today" : "Next 7 days";
  }

  const spark = $("weekLoadBars");
  if (spark) {
    spark.replaceChildren();
    const counts = Array.from({ length: 7 }, (_, offset) =>
      pending.filter(a => dayDifference(a.due) === offset).length
    );
    const maxCount = Math.max(1, ...counts);
    const now = new Date();
    counts.forEach((c, offset) => {
      const col = make("div", "spark-col");
      const bar = make("span", "spark-bar" + (c >= 2 ? " is-heavy" : c === 1 ? " has-due" : ""));
      bar.style.height = c === 0 ? "5px" : Math.round(7 + (c / maxCount) * 16) + "px";
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
      const label = offset === 0 ? "T" : d.toLocaleDateString(undefined, { weekday: "narrow" });
      col.append(bar, make("span", "spark-day", label));
      spark.append(col);
    });
  }

  const total = pending.length + completed.length;
  const pct = total ? Math.round((completed.length / total) * 100) : 0;
  const ring = $("completionRingFill");
  const rateText = $("completionRateText");
  if (ring) {
    const circumference = 2 * Math.PI * 26;
    ring.style.strokeDashoffset = (circumference * (1 - pct / 100)).toFixed(2);
  }
  if (rateText) rateText.textContent = pct + "%";
  const doneSub = $("doneSub");
  if (doneSub) {
    doneSub.textContent = total ? completed.length + " of " + total + " total" : "Nice work";
  }
}

function renderPulse(pending) {
  const now = new Date();
  const todayName = now.toLocaleDateString(undefined, { weekday: "long" });
  const badge = $("pulseDayBadge");
  if (badge) badge.textContent = todayName;

  const nextWrap = $("pulseNext");
  if (nextWrap) {
    nextWrap.replaceChildren();
    const sorted = ordered(pending);
    if (!sorted.length) {
      const info = make("div", "pulse-next-info");
      info.append(make("strong", "", "All deadlines clear"), make("small", "", "Add an assignment or start a focus sprint."));
      const btn = make("button", "secondary", "＋ Add");
      btn.type = "button";
      btn.addEventListener("click", () => openEditor());
      nextWrap.append(info, btn);
    } else {
      const next = sorted[0];
      const info = make("div", "pulse-next-info");
      info.append(
        make("strong", "", next.title),
        make("small", "", next.subject + " · " + dueLabel(dayDifference(next.due)))
      );
      const btn = make("button", "secondary", "Inspect →");
      btn.type = "button";
      btn.addEventListener("click", () => openDetails(next.id));
      nextWrap.append(info, btn);
    }
  }

  const classWrap = $("pulseClasses");
  if (classWrap) {
    classWrap.replaceChildren();
    const todayClasses = classes
      .filter(c => c.day === todayName)
      .slice()
      .sort((a, b) => a.time.localeCompare(b.time));
    if (!todayClasses.length) {
      classWrap.append(make("div", "pulse-empty", "No personal classes logged for " + todayName + "."));
    } else {
      todayClasses.slice(0, 3).forEach(item => {
        const row = make("div", "pulse-class-item");
        row.append(
          make("span", "", item.subject + (item.room ? " · " + item.room : "")),
          make("span", "", item.time)
        );
        classWrap.append(row);
      });
    }
  }

  renderSubjectMix(pending);
}

function renderSubjectMix(pending) {
  const wrap = $("subjectMixBars");
  const totalLabel = $("subjectMixTotal");
  if (!wrap) return;
  wrap.replaceChildren();
  const counts = new Map();
  pending.forEach(a => {
    const key = (a.subject || "General").trim();
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (totalLabel) {
    totalLabel.textContent = sorted.length + " subject" + (sorted.length === 1 ? "" : "s");
  }
  if (!sorted.length) {
    wrap.append(make("div", "pulse-empty", "Subject workload appears when assignments are pending."));
    return;
  }
  const max = Math.max(1, sorted[0][1]);
  sorted.slice(0, 3).forEach(([subject, count]) => {
    const row = make("div", "subject-mix-row");
    const meta = make("div", "subject-mix-meta");
    meta.append(make("span", "", subject), make("span", "", String(count)));
    const track = make("div", "subject-mix-track");
    const fill = make("span");
    fill.style.width = Math.round((count / max) * 100) + "%";
    track.append(fill);
    row.append(meta, track);
    wrap.append(row);
  });
}

function renderTimerTaskOptions(pending) {
  const select = $("timerTaskSelect");
  if (!select) return;
  const previous = select.value;
  select.replaceChildren();
  const baseOpt = make("option", "", "General study session");
  baseOpt.value = "";
  select.append(baseOpt);
  ordered(pending).forEach(a => {
    const opt = make("option", "", a.title + " (" + dueLabel(dayDifference(a.due)) + ")");
    opt.value = a.id;
    select.append(opt);
  });
  if (previous && [...select.options].some(o => o.value === previous)) {
    select.value = previous;
  }
}

function makeCheckSvg() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "3");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "m5 12 5 5L20 7");
  svg.append(path);
  return svg;
}

function spawnBurst(anchor) {
  if (!anchor || prefersReducedMotion()) return;
  const rect = anchor.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const colors = ["#4169E1", "#DDE7FF", "#FF9068", "#182B49"];
  for (let i = 0; i < 9; i++) {
    const p = document.createElement("span");
    p.className = "burst-particle";
    const angle = (Math.PI * 2 * i) / 9;
    const dist = 20 + (i % 3) * 10;
    p.style.left = cx + "px";
    p.style.top = cy + "px";
    p.style.background = colors[i % colors.length];
    p.style.setProperty("--tx", Math.round(Math.cos(angle) * dist) + "px");
    p.style.setProperty("--ty", Math.round(Math.sin(angle) * dist) + "px");
    document.body.append(p);
    p.addEventListener("animationend", () => p.remove(), { once: true });
  }
}

function toggleAssignmentDone(id, triggerEl = null, cardEl = null) {
  const target = assignments.find(a => a.id === id);
  if (!target) return false;
  const markingDone = !target.done;
  const before = assignments;
  assignments = assignments.map(a => a.id === id ? { ...a, done: markingDone, completedAt: markingDone ? new Date().toISOString() : null } : a);
  if (!persist()) {
    assignments = before;
    return false;
  }
  if (markingDone && triggerEl && !prefersReducedMotion()) {
    triggerEl.classList.add("is-done", "pop");
    if (cardEl) cardEl.classList.add("is-completing");
    spawnBurst(triggerEl);
    setTimeout(() => render(), 260);
  } else {
    render();
  }
  return true;
}

function sortAssignments(items) {
  const rank = { high: 0, medium: 1, low: 2 };
  return [...items].sort((a, b) => {
    if (sortMode === "priority") {
      const pa = rank[a.priority || "medium"] ?? 1;
      const pb = rank[b.priority || "medium"] ?? 1;
      return pa - pb || a.due.localeCompare(b.due);
    }
    if (sortMode === "subject") {
      return a.subject.localeCompare(b.subject) || a.due.localeCompare(b.due);
    }
    if (sortMode === "title") {
      return a.title.localeCompare(b.title);
    }
    return a.due.localeCompare(b.due) || a.title.localeCompare(b.title);
  });
}

function updateHeroGreeting() {
  const el = $("heroGreeting");
  if (!el) return;
  const hr = new Date().getHours();
  const part = hr < 12 ? "GOOD MORNING" : hr < 17 ? "GOOD AFTERNOON" : "GOOD EVENING";
  el.textContent = activeDisplayName
    ? part + ", " + activeDisplayName.toUpperCase()
    : part + " · DEADLINEDESK OS";
}

function renderNextActionAndTimeline(pending) {
  const nextCard = $("nextActionCard");
  const timeline = $("timelineStrip");
  const badge = $("timelineTotalBadge");
  const sorted = ordered(pending);
  if (badge) badge.textContent = sorted.length + " upcoming";

  if (nextCard) {
    nextCard.replaceChildren();
    const head = make("div", "bento-top");
    const hLeft = make("div");
    hLeft.append(make("span", "micro-label", "NEXT IMPORTANT ACTION"), make("h3", "pulse-title", sorted.length ? sorted[0].title : "All caught up!"));
    const pill = make("span", "mini-badge" + (sorted.length && dayDifference(sorted[0].due) < 0 ? " orange-pill" : ""), sorted.length ? dueLabel(dayDifference(sorted[0].due)) : "Ready");
    head.append(hLeft, pill);
    nextCard.append(head);

    if (!sorted.length) {
      nextCard.append(make("p", "tiny-muted", "No pending assignments right now. Use Quick Add below or click Add assignment to plan your week."));
    } else {
      const top = sorted[0];
      const prio = top.priority || "medium";
      const meta = make("p", "next-action-meta", top.subject + " · Due " + prettyDate(top.due) + " · " + prio.charAt(0).toUpperCase() + prio.slice(1) + " priority");
      const btns = make("div", "next-action-btns");
      const focusBtn = make("button", "primary", "Start focus");
      focusBtn.type = "button";
      focusBtn.addEventListener("click", () => {
        const sel = $("timerTaskSelect");
        if (sel) { sel.value = top.id; sel.dispatchEvent(new Event("change")); }
        $("timerZenBtn")?.click();
      });
      const detBtn = make("button", "secondary", "View details");
      detBtn.type = "button";
      detBtn.addEventListener("click", () => openDetails(top.id));
      btns.append(focusBtn, detBtn);
      nextCard.append(meta, btns);
    }
  }

  if (timeline) {
    timeline.replaceChildren();
    if (!sorted.length) {
      timeline.append(make("p", "tiny-muted", "Your upcoming deadlines will appear here in chronological order."));
      return;
    }
    sorted.slice(0, 4).forEach(item => {
      const diff = dayDifference(item.due);
      const row = make("button", "timeline-item" + (diff < 0 ? " is-overdue" : diff <= 1 ? " is-soon" : ""));
      row.type = "button";
      const dot = make("span", "timeline-dot");
      const text = make("span", "timeline-info");
      text.append(make("strong", "", item.title), make("small", "", item.subject + " · " + prettyDate(item.due)));
      const tag = make("span", "timeline-due", dueLabel(diff));
      row.append(dot, text, tag);
      row.addEventListener("click", () => openDetails(item.id));
      timeline.append(row);
    });
  }
}

function render() {
  const pending = assignments.filter(a => !a.done);
  const completed = assignments.filter(a => a.done);
  updateHeroGreeting();
  renderBentoKpis(pending, completed);
  renderHeroStage();
  renderPulse(pending);
  renderNextActionAndTimeline(pending);
  renderTimerTaskOptions(pending);
  renderChatAssistantMeta();
  syncUniverseView();

  $("pendingTab").classList.toggle("active", view === "pending");
  $("completedTab").classList.toggle("active", view === "completed");
  $("listHeading").textContent = view === "pending" ? "Upcoming assignments" : "Completed assignments";

  const filterGroup = $("filterGroup");
  if (filterGroup) filterGroup.hidden = view !== "pending";

  const q = normalize(searchQuery);
  let current = sortAssignments(view === "pending" ? pending : completed);
  if (view === "pending") {
    if (urgencyFilter === "soon") {
      current = current.filter(a => {
        const d = dayDifference(a.due);
        return d >= 0 && d <= 7;
      });
    } else if (urgencyFilter === "overdue") {
      current = current.filter(a => dayDifference(a.due) < 0);
    }
  }
  if (q) {
    current = current.filter(a =>
      normalize(a.title + " " + a.subject + " " + a.source).includes(q)
    );
  }

  $("listCount").textContent = current.length + " assignment" + (current.length === 1 ? "" : "s");

  const list = $("list");
  list.replaceChildren();
  if (!current.length) {
    const empty = make("div", "empty");
    const hasFilter = Boolean(q || (view === "pending" && urgencyFilter !== "all"));
    empty.append(
      make("b", "", hasFilter
        ? "No matching assignments"
        : view === "pending" ? "All clear for now" : "Nothing completed yet"),
      make("span", "", hasFilter
        ? "Try clearing your search or urgency filter."
        : view === "pending"
          ? "Add your first assignment to get organized."
          : "Finished work will appear here.")
    );
    list.append(empty);
  }

  for (const a of current) {
    const article = make("article", "assignment" + (a.done ? " is-done-card" : ""));
    const main = make("div", "assignment-main");

    const checkBtn = make("button", "check-btn" + (a.done ? " is-done" : ""));
    checkBtn.type = "button";
    checkBtn.setAttribute("aria-label", a.done ? "Mark " + a.title + " pending" : "Mark " + a.title + " complete");
    checkBtn.append(makeCheckSvg());
    checkBtn.addEventListener("click", () => toggleAssignmentDone(a.id, checkBtn, article));

    const info = make("div");
    const prio = a.priority || "medium";
    const prioLabel = prio === "high" ? "High" : prio === "low" ? "Low" : "Medium";
    info.append(make("h3", "", a.title), make("p", "", a.subject + " · Due " + prettyDate(a.due)));
    main.append(checkBtn, info);

    const actions = make("div", "actions");
    if (!a.done) actions.append(make("span", "prio-pill prio-" + prio, prioLabel));
    const diff = dayDifference(a.due);
    const tagCls = a.done ? " done" : diff < 0 ? " overdue" : diff <= 2 ? " soon" : "";
    const tagText = a.done ? "Completed" : diff < 0 ? "Overdue" : diff === 0 ? "Due today" : diff === 1 ? "Tomorrow" : "Pending";
    actions.append(make("span", "tag" + tagCls, tagText));
    const detailButton = make("button", "secondary", "View details →");
    detailButton.type = "button";
    detailButton.addEventListener("click", () => openDetails(a.id));
    actions.append(detailButton);
    article.append(main, actions);
    list.append(article);
  }
}

function openEditor(id = null) {
  editingId = id;
  const item = assignments.find(a => a.id === id);
  $("editorHeading").textContent = item ? "Edit assignment" : "New assignment";
  for (const field of ["title", "subject", "due", "source", "notes"]) {
    $(field).value = item?.[field] || "";
  }
  if ($("priority")) $("priority").value = item?.priority || "medium";
  window.DeadlineDeskPDF?.resetEditor(item?.id || null, demoMode);
  $("editor").showModal();
  $("title").focus();
}

function openDetails(id) {
  const item = assignments.find(a => a.id === id);
  if (!item) return;
  selectedId = id;
  $("detailTitle").textContent = item.title;
  $("detailSubject").textContent = item.subject;
  $("detailDue").textContent = prettyDate(item.due);
  $("detailSource").textContent = item.source;
  $("detailNotes").textContent = item.notes || "No instructions added.";
  window.DeadlineDeskPDF?.showDetails(item.id, demoMode);
  $("toggle").textContent = item.done ? "Mark pending" : "Mark complete";
  $("detail").showModal();
}

$("newBtn").addEventListener("click", () => openEditor());
$("closeEditor").addEventListener("click", () => $("editor").close());
$("cancelEditor").addEventListener("click", () => $("editor").close());
$("closeDetail").addEventListener("click", () => $("detail").close());
$("pendingTab").addEventListener("click", () => { view = "pending"; render(); });
$("completedTab").addEventListener("click", () => { view = "completed"; render(); });
$("pulseOpenHub")?.addEventListener("click", () => navigate("hub"));
$("listSearch")?.addEventListener("input", event => {
  searchQuery = event.target.value;
  render();
});
$("listSort")?.addEventListener("change", event => {
  sortMode = event.target.value || "due";
  render();
});
$("quickAddForm")?.addEventListener("submit", event => {
  event.preventDefault();
  const title = ($("quickTitle")?.value || "").trim();
  const subject = ($("quickSubject")?.value || "").trim();
  const due = ($("quickDue")?.value || "").trim();
  const priority = $("quickPriority")?.value || "medium";
  if (!title || !subject || !due) return;
  const before = assignments;
  assignments = [...assignments, { id: generateId(), title, subject, due, source: "Quick add", notes: "", priority, done: false }];
  if (!persist()) { assignments = before; return; }
  $("quickAddForm").reset();
  if ($("quickPriority")) $("quickPriority").value = "medium";
  render();
});
document.querySelectorAll("#filterGroup .filter-pill").forEach(btn => {
  btn.addEventListener("click", () => {
    urgencyFilter = btn.dataset.filter || "all";
    document.querySelectorAll("#filterGroup .filter-pill").forEach(p =>
      p.classList.toggle("active", p === btn)
    );
    render();
  });
});

$("form").addEventListener("submit", async event => {
  event.preventDefault();
  if (!$("form").reportValidity()) return;
  const fields = {};
  for (const field of ["title", "subject", "due", "source", "notes"]) fields[field] = $(field).value.trim();
  fields.priority = $("priority")?.value || "medium";
  if (!fields.title || !fields.subject || !fields.due || !fields.source) return;
  const button = $("form").querySelector('[type="submit"]');
  if (button.disabled) return;
  button.disabled = true;
  try {
    const pdfAction = await window.DeadlineDeskPDF?.prepareEditorSave(demoMode);
    const original = assignments.find(a => a.id === editingId);
    const id = original?.id || generateId();
    const updated = original
      ? assignments.map(a => a.id === editingId ? { ...a, ...fields } : a)
      : [...assignments, { ...fields, id, done: false }];
    const before = assignments;
    assignments = updated;
    if (!persist()) { assignments = before; return; }
    try {
      if (pdfAction) await window.DeadlineDeskPDF.applyEditorSave(id, pdfAction);
    } catch (error) {
      assignments = before;
      if (!demoMode) persist();
      throw error;
    }
    $("editor").close();
    render();
  } catch (error) {
    window.DeadlineDeskPDF?.showError(error.message || "Could not save this PDF.");
  } finally {
    button.disabled = false;
  }
});

$("toggle").addEventListener("click", () => {
  if (!toggleAssignmentDone(selectedId)) return;
  $("detail").close();
});

$("edit").addEventListener("click", () => {
  $("detail").close();
  openEditor(selectedId);
});

const normalize = input => String(input || "")
  .toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

const ignored = new Set(("when is the last date of my an a assignment assignments task tasks " +
  "for to on in what which show tell me about please give due deadline deadlines details " +
  "status instruction instructions source subject and it this that are do i have upcoming " +
  "next all list completed pending overdue week today tomorrow days seven 7 from teacher " +
  "sir maam can you find with by").split(" "));

function matchAssignments(question) {
  const query = normalize(question);
  const words = query.split(" ").filter(w => w.length > 2 && !ignored.has(w));
  return assignments.map(item => {
    const title = normalize(item.title);
    const subject = normalize(item.subject);
    const source = normalize(item.source);
    let score = 0;
    if (title && query.includes(title)) score += 20;
    if (subject && query.includes(subject)) score += 12;
    for (const word of words) {
      if (title.split(" ").includes(word)) score += 5;
      else if (title.includes(word)) score += 3;
      if (subject.split(" ").includes(word)) score += 3;
      if (source.split(" ").includes(word)) score += 1;
    }
    return { item, score };
  }).filter(result => result.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(result => result.item);
}

function summary(item) {
  const d = dayDifference(item.due);
  const status = item.done ? "completed" : d < 0 ? "overdue" : d === 0 ? "due today" : "pending";
  return item.title + " (" + item.subject + ") — " + prettyDate(item.due) + " · " + status;
}

function buildAssistantReply(question) {
  const query = normalize(question);
  if (!assignments.length) {
    return {
      text: "You haven't added any assignments yet. Choose Add assignment, and I can track deadlines, notes, and study priorities for you.",
      items: []
    };
  }
  const pending = ordered(assignments.filter(a => !a.done));
  const completed = ordered(assignments.filter(a => a.done));
  const matches = matchAssignments(question);

  const askDue = /when|last date|due date|deadline|submit|submission date|date of|how long|days left/.test(query);
  const askNotes = /instruction|note|requirement|what to do|how to|submission detail/.test(query);
  const askSource = /source|where|announced|posted|whatsapp|lms|email/.test(query);
  const askStatus = /status|complete|finished|done|pending/.test(query);
  const askSubject = /subject|course|class/.test(query);

  if (/focus|study|recommend|should i do|start with/.test(query) && !matches.length) {
    if (!pending.length) {
      return { text: "All your saved assignments are complete! Great time for revision or a 25-minute review sprint.", items: [] };
    }
    const top = pending[0];
    const diff = dayDifference(top.due);
    const reason = diff < 0 ? "It's already overdue" : diff === 0 ? "It's due today" : diff === 1 ? "It's due tomorrow" : "It's your nearest upcoming deadline";
    const extra = top.notes ? "\nNotes: " + top.notes : "";
    return {
      text: reason + " — start with \"" + top.title + "\" (" + top.subject + ")." + extra + "\nTip: Select it in the Focus Study Timer on your dashboard.",
      items: pending.slice(0, 3)
    };
  }

  if (/workload|summary|overview|progress|how am i doing/.test(query)) {
    const overdue = pending.filter(a => dayDifference(a.due) < 0);
    const soon = pending.filter(a => { const d = dayDifference(a.due); return d >= 0 && d <= 7; });
    const total = assignments.length;
    const pct = total ? Math.round((completed.length / total) * 100) : 0;
    return {
      text: "Here's your current snapshot:\n• " + pending.length + " pending (" + overdue.length + " overdue, " + soon.length + " due within 7 days)\n• " + completed.length + " completed (" + pct + "% done)",
      items: overdue.length ? overdue.slice(0, 3) : soon.slice(0, 3)
    };
  }

  if (matches.length && (askDue || askNotes || askSource || askStatus || askSubject || /about|detail|tell me/.test(query))) {
    const item = matches[0];
    if (matches.length > 1 && normalize(item.subject) === normalize(matches[1].subject) &&
        !query.includes(normalize(item.title))) {
      return {
        text: "Several assignments matched — tap one below to inspect details:",
        items: matches.slice(0, 4)
      };
    }
    const parts = [item.title + " (" + item.subject + ")"];
    if (askDue) {
      const d = dayDifference(item.due);
      parts.push("Due: " + prettyDate(item.due) + (item.done ? " (completed)" :
        d < 0 ? " (" + Math.abs(d) + " day(s) overdue)" :
        d === 0 ? " (today)" : " (" + d + " day(s) left)"));
    }
    if (askStatus) parts.push("Status: " + (item.done ? "Completed" : "Pending"));
    if (askSource) parts.push("Original source: " + item.source);
    if (askNotes) parts.push("Instructions: " + (item.notes || "No notes saved."));
    if (askSubject) parts.push("Subject: " + item.subject);
    if (parts.length === 1) {
      parts.push("Due: " + prettyDate(item.due), "Source: " + item.source, "Instructions: " + (item.notes || "No notes saved."));
    }
    return { text: parts.join("\n"), items: [item] };
  }

  if (/overdue|late|missed|past due/.test(query)) {
    const result = pending.filter(a => dayDifference(a.due) < 0);
    return {
      text: result.length ? "You have " + result.length + " overdue assignment" + (result.length === 1 ? "" : "s") + ":" : "No overdue pending assignments.",
      items: result.slice(0, 4)
    };
  }
  if (/today/.test(query)) {
    const result = pending.filter(a => dayDifference(a.due) === 0);
    return {
      text: result.length ? "Due today:" : "Nothing is due today.",
      items: result.slice(0, 4)
    };
  }
  if (/tomorrow/.test(query)) {
    const result = pending.filter(a => dayDifference(a.due) === 1);
    return {
      text: result.length ? "Due tomorrow:" : "Nothing is due tomorrow.",
      items: result.slice(0, 4)
    };
  }
  if (/week|7 days|seven days|soon/.test(query)) {
    const result = pending.filter(a => dayDifference(a.due) >= 0 && dayDifference(a.due) <= 7);
    return {
      text: result.length ? "Due within the next 7 days:" : "No pending assignments due in the next 7 days.",
      items: result.slice(0, 4)
    };
  }
  if (/next|nearest|first|priority|prioritize|urgent/.test(query)) {
    const result = pending.filter(a => dayDifference(a.due) >= 0);
    if (result.length) {
      return { text: "Your nearest upcoming deadline:", items: result.slice(0, 2) };
    }
    if (pending.length) {
      return { text: "All pending assignments are overdue. Oldest first:", items: pending.slice(0, 2) };
    }
    return { text: "You have no pending assignments.", items: [] };
  }
  if (/completed|finished|done/.test(query)) {
    return {
      text: completed.length ? "Completed assignments (" + completed.length + "):" : "No completed assignments yet.",
      items: completed.slice(0, 4)
    };
  }
  if (/pending|all|list|assignment|what do i have/.test(query)) {
    return {
      text: pending.length ? "Your pending assignments (" + pending.length + "):" : "You have no pending assignments.",
      items: pending.slice(0, 4)
    };
  }
  if (matches.length) {
    return {
      text: "Here's what matched in your saved assignments:",
      items: matches.slice(0, 4)
    };
  }
  return {
    text: "I can answer questions about your saved assignments — try “What should I focus on first?”, “Summarize my workload”, or “When is my Python assignment due?” I'm an offline rule-based assistant, so I only read your local workspace.",
    items: []
  };
}

function answerQuestion(question) {
  return buildAssistantReply(question).text;
}

function renderChatAssistantMeta() {
  window.DeskPilot?.refreshMeta?.();
}

function applyWorkspaceAction(action) {
  if (!action || typeof action !== "object") {
    return { ok: false, message: "Invalid workspace action." };
  }
  const type = action.type;
  const data = action.payload || {};

  if (type === "create_assignment") {
    const title = String(data.title || "").trim().slice(0, 120);
    const subject = String(data.subject || "General").trim().slice(0, 80);
    const due = String(data.due || todayIso()).trim();
    const source = String(data.source || "DeskPilot AI").trim().slice(0, 300);
    const notes = String(data.notes || "").trim().slice(0, 5000);
    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(due)) {
      return { ok: false, message: "Title and valid YYYY-MM-DD due date are required." };
    }
    const next = [...assignments, { id: generateId(), title, subject, due, source, notes, done: false }];
    const before = assignments;
    assignments = next;
    if (!persist()) {
      assignments = before;
      return { ok: false, message: "Could not save to browser storage." };
    }
    render();
    return { ok: true, message: "Added assignment \"" + title + "\" (due " + prettyDate(due) + ")." };
  }

  if (type === "toggle_assignment") {
    const target = assignments.find(a => a.id === data.id || normalize(a.title) === normalize(data.title));
    if (!target) return { ok: false, message: "Could not find that saved assignment." };
    const nextDone = typeof data.done === "boolean" ? data.done : !target.done;
    const before = assignments;
    assignments = assignments.map(a => a.id === target.id ? { ...a, done: nextDone, completedAt: nextDone ? new Date().toISOString() : null } : a);
    if (!persist()) {
      assignments = before;
      return { ok: false, message: "Could not update browser storage." };
    }
    render();
    return { ok: true, message: "\"" + target.title + "\" marked as " + (nextDone ? "completed" : "pending") + "." };
  }

  if (type === "update_assignment") {
    const target = assignments.find(a => a.id === data.id || normalize(a.title) === normalize(data.title));
    if (!target) return { ok: false, message: "Could not find that saved assignment." };
    const patch = {};
    if (data.newTitle) patch.title = String(data.newTitle).trim().slice(0, 120);
    if (data.subject) patch.subject = String(data.subject).trim().slice(0, 80);
    if (data.due && /^\d{4}-\d{2}-\d{2}$/.test(String(data.due))) patch.due = String(data.due);
    if (data.source) patch.source = String(data.source).trim().slice(0, 300);
    if (typeof data.notes === "string") patch.notes = data.notes.trim().slice(0, 5000);
    const before = assignments;
    assignments = assignments.map(a => a.id === target.id ? { ...a, ...patch } : a);
    if (!persist()) {
      assignments = before;
      return { ok: false, message: "Could not save assignment changes." };
    }
    render();
    return { ok: true, message: "Updated \"" + (patch.title || target.title) + "\"." };
  }

  if (type === "delete_assignment") {
    const target = assignments.find(a => a.id === data.id || normalize(a.title) === normalize(data.title));
    if (!target) return { ok: false, message: "Could not find that saved assignment." };
    const before = assignments;
    assignments = assignments.filter(a => a.id !== target.id);
    if (!persist()) {
      assignments = before;
      return { ok: false, message: "Could not delete from browser storage." };
    }
    render();
    if (!demoMode) window.DeadlineDeskPDF?.remove(target.id).catch(() => {});
    return { ok: true, message: "Deleted assignment \"" + target.title + "\"." };
  }

  if (type === "create_class") {
    const subject = String(data.subject || "").trim().slice(0, 65);
    const day = weekdays.includes(data.day) ? data.day : "Monday";
    const time = /^\d{2}:\d{2}$/.test(String(data.time || "")) ? data.time : "09:00";
    const room = String(data.room || "").trim().slice(0, 65);
    if (!subject) return { ok: false, message: "Class subject is required." };
    const next = [...classes, { id: generateId(), subject, day, time, room }];
    if (!saveModule(STORE.classes, next)) return { ok: false, message: "Could not save class." };
    classes = next;
    renderClasses();
    renderPulse(assignments.filter(a => !a.done));
    return { ok: true, message: "Added class \"" + subject + "\" on " + day + " at " + time + "." };
  }

  if (type === "create_notice") {
    const title = String(data.title || "").trim().slice(0, 100);
    const text = String(data.text || "").trim().slice(0, 1000);
    if (!title || !text) return { ok: false, message: "Notice title and details are required." };
    const next = [...notices, { id: generateId(), title, text }];
    if (!saveModule(STORE.notices, next)) return { ok: false, message: "Could not save note." };
    notices = next;
    renderNotices();
    return { ok: true, message: "Saved announcement note \"" + title + "\"." };
  }

  if (type === "create_resource") {
    const title = String(data.title || "").trim().slice(0, 90);
    const category = String(data.category || "Study").trim().slice(0, 60);
    const url = validatedUrl(String(data.url || "").trim());
    if (!title || !url) return { ok: false, message: "Valid resource title and http(s) URL are required." };
    const next = [...resources, { id: generateId(), title, category, url }];
    if (!saveModule(STORE.resources, next)) return { ok: false, message: "Could not save resource." };
    resources = next;
    renderResources();
    return { ok: true, message: "Saved study resource \"" + title + "\"." };
  }

  return { ok: false, message: "Unsupported action type: " + type };
}

window.DeadlineDeskBridge = {
  getState: () => ({
    assignments: assignments.slice(),
    classes: classes.slice(),
    attendance: attendance.slice(),
    resources: resources.slice(),
    notices: notices.slice()
  }),
  openDetails,
  openEditor,
  dayDifference,
  prettyDate,
  dueLabel,
  ordered,
  normalize,
  todayIso,
  prefersReducedMotion,
  buildOfflineReply: buildAssistantReply,
  applyWorkspaceAction
};

/* Campus companion modules. All student-created information stays in localStorage. */
let activePage = "dashboard";
let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let calendarSelected = null;
const modulePages = {
  dashboard: "dashboardPage",
  universe: "universePage",
  calendar: "calendarPage",
  hub: "hubPage",
  resources: "resourcesPage",
  settings: "settingsPage"
};
const navButtons = ["pendingTab", "universeTab", "calendarTab", "completedTab", "hubTab", "resourcesTab", "settingsTab"];

const pageTitles = {
  dashboard: () => (view === "completed" ? "Completed" : "Overview"),
  universe: () => "Deadline Universe",
  calendar: () => "Calendar",
  hub: () => "Campus Hub",
  resources: () => "Resources",
  settings: () => "Settings"
};

function getUniverseItems() {
  return universeFilter === "all"
    ? ordered(assignments)
    : ordered(assignments.filter(a => !a.done));
}

function renderUniverseQuickList(items) {
  const tray = $("universeQuickList");
  const countBadge = $("universeCountBadge");
  if (countBadge) countBadge.textContent = items.length + " object" + (items.length === 1 ? "" : "s");
  const emptyOverlay = $("universeEmpty");
  const emptyMessage = $("universeEmptyMessage");
  const emptyAction = $("universeEmptyAction");
  if (emptyOverlay) emptyOverlay.hidden = items.length > 0;
  if (!tray) return;
  tray.replaceChildren();
  if (!items.length) {
    const nothingSaved = assignments.length === 0;
    const notice = nothingSaved
      ? "No assignments on this device yet. Google login does not currently sync assignments between devices."
      : universeFilter === "pending"
        ? "No pending assignments. Select All tasks to see completed assignments."
        : "No assignments match this orbit filter.";
    if (emptyMessage) emptyMessage.textContent = notice;
    if (emptyAction) {
      emptyAction.dataset.mode = !nothingSaved && universeFilter === "pending" ? "all" : "add";
      emptyAction.textContent = emptyAction.dataset.mode === "all" ? "See all tasks" : "Add assignment";
    }
    tray.append(make("p", "empty-tool", notice));
    return;
  }
  items.forEach(item => {
    const btn = make("button", "uni-quick-item");
    btn.type = "button";
    const left = make("div");
    left.append(make("strong", "", item.title), make("small", "", item.subject + " · " + prettyDate(item.due)));
    const diff = dayDifference(item.due);
    const pillCls = "tag" + (item.done ? " done" : diff <= 1 ? " overdue" : "");
    btn.append(left, make("span", pillCls, item.done ? "Done" : dueLabel(diff)));
    btn.addEventListener("click", () => openDetails(item.id));
    tray.append(btn);
  });
}

function loadUniverseScript() {
  if (window.DeadlineUniverse) return Promise.resolve(window.DeadlineUniverse);
  if (universeScriptPromise) return universeScriptPromise;
  universeScriptPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "universe3d.js";
    s.async = true;
    s.onload = () => resolve(window.DeadlineUniverse);
    s.onerror = () => reject(new Error("Could not load universe3d.js"));
    document.head.append(s);
  });
  return universeScriptPromise;
}

function ensureUniverseMounted() {
  const stage = $("universeStage");
  if (!stage) return;
  const items = getUniverseItems();
  if (universeCtrl) {
    universeCtrl.updateItems(items);
    universeCtrl.setActive(activePage === "universe");
    return;
  }
  const loadingEl = $("universeLoading");
  if (loadingEl) loadingEl.hidden = false;
  loadUniverseScript()
    .then(api => {
      if (!api || universeCtrl) return;
      universeCtrl = api.create({
        stage,
        tooltip: $("universeTooltip"),
        engineBadge: $("universeEngineBadge"),
        loadingEl,
        onSelect: id => openDetails(id),
        dayDifference,
        prefersReducedMotion
      });
      universeCtrl.setPaused(universePaused);
      universeCtrl.updateItems(getUniverseItems());
      universeCtrl.setActive(activePage === "universe");
    })
    .catch(() => {
      if (loadingEl) loadingEl.hidden = true;
      const badge = $("universeEngineBadge");
      if (badge) badge.textContent = "2D Orbit List";
    });
}

function syncUniverseView() {
  const items = getUniverseItems();
  renderUniverseQuickList(items);
  if (universeCtrl) universeCtrl.updateItems(items);
}

function navigate(page) {
  activePage = page;
  const hero = $("heroSection");
  if (hero) hero.hidden = page !== "dashboard";

  Object.entries(modulePages).forEach(([name, id]) => {
    const el = $(id);
    if (!el) return;
    const show = name === page;
    el.hidden = !show;
    if (show && !prefersReducedMotion()) {
      el.classList.remove("is-entering");
      void el.offsetWidth;
      el.classList.add("is-entering");
    }
  });
  for (const button of navButtons) $(button)?.classList.remove("active");
  if (page === "dashboard") $(view === "completed" ? "completedTab" : "pendingTab")?.classList.add("active");
  else if (page === "universe") $("universeTab")?.classList.add("active");
  else $(page === "calendar" ? "calendarTab" : page === "hub" ? "hubTab" : page === "settings" ? "settingsTab" : "resourcesTab")?.classList.add("active");

  document.querySelectorAll("#mobileBottomNav .mob-nav-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.mobnav === page);
  });

  const crumb = $("topbarCrumb");
  if (crumb && pageTitles[page]) crumb.textContent = pageTitles[page]();

  if (universeCtrl) universeCtrl.setActive(page === "universe");
  if (page === "universe") {
    syncUniverseView();
    ensureUniverseMounted();
  }
  if (page === "calendar") renderCalendar();
  if (page === "hub") { renderClasses(); renderAttendance(); }
  if (page === "resources") { renderResources(); renderNotices(); }
  if (page === "settings") renderSettingsDiagnostics();
  const mobileTouch = window.matchMedia("(max-width: 1024px) and (pointer: coarse)").matches;
  window.scrollTo?.({ top: 0, behavior: (prefersReducedMotion() || mobileTouch) ? "auto" : "smooth" });
}

$("pendingTab").addEventListener("click", () => navigate("dashboard"));
$("completedTab").addEventListener("click", () => navigate("dashboard"));
$("universeTab")?.addEventListener("click", () => navigate("universe"));
$("heroUniverse")?.addEventListener("click", () => navigate("universe"));
$("streamUniverseBtn")?.addEventListener("click", () => navigate("universe"));
$("universeBack2D")?.addEventListener("click", () => navigate("dashboard"));
$("universeEmptyAction")?.addEventListener("click", () => {
  if ($("universeEmptyAction").dataset.mode === "all") $("uniFilterAll")?.click();
  else openEditor();
});
$("calendarTab").addEventListener("click", () => navigate("calendar"));
$("hubTab").addEventListener("click", () => navigate("hub"));
$("resourcesTab").addEventListener("click", () => navigate("resources"));
$("settingsTab")?.addEventListener("click", () => navigate("settings"));
$("heroHub").addEventListener("click", () => navigate("hub"));
document.querySelectorAll("#mobileBottomNav .mob-nav-btn").forEach(btn => {
  btn.addEventListener("click", () => navigate(btn.dataset.mobnav || "dashboard"));
});

document.addEventListener("deadlinedesk:auth-change", e => {
  activeDisplayName = e.detail?.displayName || "";
  updateHeroGreeting();
  const sum = $("settingsAccountSummary");
  if (sum) {
    sum.textContent = e.detail?.signedIn
      ? "Signed in as " + (activeDisplayName || "Google user") + ". Assignments and PDFs stay saved on this device."
      : "Signed out (Guest mode). Sign in with Google to personalize your display name and campus hub.";
  }
});
document.addEventListener("deadlinedesk:profile-updated", e => {
  activeDisplayName = e.detail?.displayName || "";
  updateHeroGreeting();
});

$("settingsOpenAuth")?.addEventListener("click", () => $("ddAuthButton")?.click());
$("settingsOpenCampus")?.addEventListener("click", () => $("ddCampusChange")?.click() || $("ddCampusSwitch")?.click());
$("settingsToggleTheme")?.addEventListener("click", () => $("themeToggle")?.click());
$("settingsStartTour")?.addEventListener("click", () => $("osTakeTour")?.click());
$("settingsOpenBackup")?.addEventListener("click", () => {
  $("osQuickActions")?.click();
  document.querySelector('[data-os-tab="backup"]')?.click();
});

function renderSettingsDiagnostics() {
  const el = $("settingsDiagnosticsBody");
  if (!el) return;
  const rows = [
    "Saved assignments: " + assignments.length,
    "Classes: " + classes.length + " · Attendance courses: " + attendance.length,
    "Resources: " + resources.length + " · Notes: " + notices.length,
    "Theme: " + (document.documentElement.dataset.theme || "light"),
    "Host: " + location.hostname
  ];
  el.textContent = rows.join(" | ");
}

document.querySelectorAll("[data-unifilter]").forEach(btn => {
  btn.addEventListener("click", () => {
    universeFilter = btn.dataset.unifilter || "pending";
    document.querySelectorAll("[data-unifilter]").forEach(p => p.classList.toggle("active", p === btn));
    syncUniverseView();
  });
});

$("universeOrbitToggle")?.addEventListener("click", () => {
  universePaused = !universePaused;
  const btn = $("universeOrbitToggle");
  btn.textContent = universePaused ? "Resume orbit" : "Pause orbit";
  btn.setAttribute("aria-pressed", String(universePaused));
  btn.classList.toggle("active", universePaused);
  if (universeCtrl) universeCtrl.setPaused(universePaused);
});

$("universeReset")?.addEventListener("click", () => {
  if (universeCtrl) universeCtrl.resetCamera();
});

/* Light & Dark theme switcher persisted in deadlinedesk-theme-v1. */
(function initTheme() {
  const toggle = $("themeToggle");
  const label = $("themeToggleLabel");
  const metaTheme = document.querySelector('meta[name="theme-color"]');

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    if (label) label.textContent = theme === "dark" ? "Light" : "Dark";
    if (toggle) toggle.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
    if (metaTheme) metaTheme.setAttribute("content", theme === "dark" ? "#0C1526" : "#182B49");
  }

  const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  applyTheme(current);

  toggle?.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      localStorage.setItem(STORE.theme, next);
    } catch {
      /* Ignore storage failure */
    }
  });
})();
let calendarWeekAnchor = new Date();
$("monthPrev").addEventListener("click", () => {
  if (calendarView === "week") calendarWeekAnchor.setDate(calendarWeekAnchor.getDate() - 7);
  else calendarMonth.setMonth(calendarMonth.getMonth() - 1);
  renderCalendar();
});
$("monthNext").addEventListener("click", () => {
  if (calendarView === "week") calendarWeekAnchor.setDate(calendarWeekAnchor.getDate() + 7);
  else calendarMonth.setMonth(calendarMonth.getMonth() + 1);
  renderCalendar();
});
$("monthToday").addEventListener("click", () => {
  const now = new Date();
  calendarMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  calendarWeekAnchor = new Date();
  calendarSelected = null;
  renderCalendar();
});
document.querySelectorAll("[data-calview]").forEach(btn => {
  btn.addEventListener("click", () => {
    calendarView = btn.dataset.calview || "month";
    document.querySelectorAll("[data-calview]").forEach(b => b.classList.toggle("active", b === btn));
    renderCalendar();
  });
});

function renderCalendar() {
  const root = $("calendarGrid");
  root.replaceChildren();
  root.classList.toggle("is-week-view", calendarView === "week");
  for (const wd of ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]) {
    root.append(make("div","calendar-dayname",wd));
  }
  const now=new Date(),today=isoDate(now.getFullYear(),now.getMonth()+1,now.getDate());
  if (calendarView === "week") {
    const start = new Date(calendarWeekAnchor);
    const offset = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - offset);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    $("monthLabel").textContent = start.toLocaleDateString(undefined,{month:"short",day:"numeric"}) + " – " + end.toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
    for (let i = 0; i < 7; i++) {
      const cur = new Date(start);
      cur.setDate(start.getDate() + i);
      const date = isoDate(cur.getFullYear(), cur.getMonth() + 1, cur.getDate());
      const due = assignments.filter(a => a.due === date);
      const b = make("button","calendar-day calendar-week-day"+(date===today?" today":"")+(calendarSelected===date?" chosen":""));
      b.type="button";b.setAttribute("aria-label",prettyDate(date)+"; "+due.length+" assignments");
      b.append(make("span","date-num",String(cur.getDate())));
      for(const a of due.slice(0,4)){
        const overdue = !a.done && dayDifference(a.due) < 0;
        b.append(make("span","cal-chip"+(a.done?" completed":overdue?" overdue":""),a.title));
      }
      if(due.length>4)b.append(make("span","cal-more","+"+(due.length-4)+" more"));
      b.addEventListener("click",()=>{calendarSelected=date;renderCalendar();});
      root.append(b);
    }
    renderCalendarSelection();
    return;
  }
  const year = calendarMonth.getFullYear(), month = calendarMonth.getMonth();
  $("monthLabel").textContent = calendarMonth.toLocaleDateString(undefined,{month:"long",year:"numeric"});
  const firstDay=(new Date(year,month,1).getDay()+6)%7;
  const days=new Date(year,month+1,0).getDate();
  for(let i=0;i<firstDay;i++)root.append(make("div","calendar-blank"));
  for(let d=1;d<=days;d++){
    const date=isoDate(year,month+1,d);
    const due=assignments.filter(a=>a.due===date);
    const b=make("button","calendar-day"+(date===today?" today":"")+(calendarSelected===date?" chosen":""));
    b.type="button";b.setAttribute("aria-label",prettyDate(date)+"; "+due.length+" assignments");
    b.append(make("span","date-num",String(d)));
    for(const a of due.slice(0,2)){
      const overdue = !a.done && dayDifference(a.due) < 0;
      b.append(make("span","cal-chip"+(a.done?" completed":overdue?" overdue":""),a.title));
    }
    if(due.length>2)b.append(make("span","cal-more","+"+(due.length-2)+" more"));
    b.addEventListener("click",()=>{calendarSelected=date;renderCalendar();});
    root.append(b);
  }
  renderCalendarSelection();
}
function renderCalendarSelection(){
  const area=$("calendarSelection");
  area.replaceChildren();
  const date=calendarSelected;
  const title=make("h3","",date?"Due on "+prettyDate(date):"Select a calendar day");
  const wrapper=make("div","panel-heading");
  wrapper.append(title);
  area.append(wrapper);
  if(!date){area.append(make("p","tiny-muted","Select any day above to see your saved assignments."));return;}
  const due=ordered(assignments.filter(a=>a.due===date));
  if(!due.length){area.append(make("p","empty-tool","No assignments saved for this day."));return;}
  const list=make("div","tool-list");
  due.forEach(a=>{
    const row=make("div","tool-item"),left=make("div"),right=make("div","tool-actions");
    left.append(make("strong","",a.title),make("small","",a.subject+" · "+(a.done?"Completed":"Pending")));
    const button=make("button","tiny-btn","View details");
    button.addEventListener("click",()=>openDetails(a.id));right.append(button);
    row.append(left,right);list.append(row);
  });
  area.append(list);
}

function emptyList(root, text){const target=$(root);target.replaceChildren(make("p","empty-tool",text));}
function deleteBtn(callback){
  const b=make("button","tiny-btn danger","Remove");
  b.type="button";b.setAttribute("aria-label","Remove item");
  b.addEventListener("click",callback);return b;
}
function renderClasses(){
  const root=$("classList");root.replaceChildren();
  if(!classes.length){emptyList("classList","Add a class to create your personal weekly schedule.");return;}
  classes.slice().sort((a,b)=>weekdays.indexOf(a.day)-weekdays.indexOf(b.day)||a.time.localeCompare(b.time)).forEach(item=>{
    const row=make("div","tool-item"),left=make("div"),right=make("div","tool-actions");
    left.append(make("strong","",item.subject),make("small","",item.day+" · "+item.time+(item.room?" · "+item.room:"")));
    right.append(deleteBtn(()=>{const next=classes.filter(c=>c.id!==item.id);if(saveModule(STORE.classes,next)){classes=next;renderClasses();renderPulse(assignments.filter(a=>!a.done));}}));
    row.append(left,right);root.append(row);
  });
}
$("classForm").addEventListener("submit",event=>{
  event.preventDefault();
  const entry={id:generateId(),subject:$("classSubject").value.trim(),day:$("classDay").value,time:$("classTime").value,room:$("classRoom").value.trim()};
  if(!entry.subject||!entry.time)return;
  const next=[...classes,entry];
  if(saveModule(STORE.classes,next)){classes=next;$("classForm").reset();renderClasses();renderPulse(assignments.filter(a=>!a.done));}
});
function renderAttendance(){
  const root=$("attendanceList");root.replaceChildren();
  if(!attendance.length){emptyList("attendanceList","Your personal attendance records will appear here.");return;}
  attendance.forEach(item=>{
    const row=make("div","tool-item"),left=make("div"),right=make("div","tool-actions");
    const pct=item.total?Math.round(item.present/item.total*100):0;
    left.style.flex="1";
    left.append(make("strong","",item.course),make("small","attendance-text",item.present+" / "+item.total+" classes · "+pct+"%"));
    const meter=make("div","attendance-meter"),fill=make("span", pct < 75 ? "is-low" : "");fill.style.width=pct+"%";meter.append(fill);left.append(meter);
    const present=make("button","tiny-btn","+ Present");const missed=make("button","tiny-btn","+ Missed");
    present.addEventListener("click",()=>changeAttendance(item.id,true));
    missed.addEventListener("click",()=>changeAttendance(item.id,false));
    right.append(present,missed,deleteBtn(()=>{const next=attendance.filter(a=>a.id!==item.id);if(saveModule(STORE.attendance,next)){attendance=next;renderAttendance();}}));
    row.append(left,right);root.append(row);
  });
}
function changeAttendance(id,present){
  const next=attendance.map(a=>a.id===id?{...a,present:a.present+(present?1:0),total:a.total+1}:a);
  if(next.some(a=>a.total>9999))return;
  if(saveModule(STORE.attendance,next)){attendance=next;renderAttendance();}
}
$("attendanceForm").addEventListener("submit",event=>{
  event.preventDefault();
  const course=$("attendanceCourse").value.trim();
  const present=Number($("attendancePresent").value),total=Number($("attendanceTotal").value);
  if(!course||!Number.isInteger(present)||!Number.isInteger(total)||present<0||total<0||present>total||total>9999){alert("Enter valid attendance counts. Attended cannot exceed total.");return;}
  const next=[...attendance,{id:generateId(),course,present,total}];
  if(saveModule(STORE.attendance,next)){attendance=next;$("attendanceForm").reset();$("attendancePresent").value="0";$("attendanceTotal").value="0";renderAttendance();}
});

function validatedUrl(input){
  try{const url=new URL(input);return (url.protocol==="https:"||url.protocol==="http:")?url.href:null;}
  catch{return null;}
}
function renderResources(){
  const root=$("resourceList");root.replaceChildren();
  if(!resources.length){emptyList("resourceList","Save a useful course link to find it quickly later.");return;}
  resources.forEach(item=>{
    const row=make("div","tool-item"),left=make("div"),right=make("div","tool-actions");
    left.append(make("strong","",item.title),make("small","",item.category));
    const anchor=document.createElement("a");
    anchor.textContent="Open ↗";anchor.className="tiny-btn";anchor.href=item.url;anchor.target="_blank";anchor.rel="noopener noreferrer";
    right.append(anchor,deleteBtn(()=>{const next=resources.filter(r=>r.id!==item.id);if(saveModule(STORE.resources,next)){resources=next;renderResources();}}));
    row.append(left,right);root.append(row);
  });
}
$("resourceForm").addEventListener("submit",event=>{
  event.preventDefault();
  const title=$("resourceTitle").value.trim(),category=$("resourceCategory").value.trim(),url=validatedUrl($("resourceURL").value.trim());
  if(!title||!category||!url){alert("Please enter a valid http or https URL.");return;}
  const next=[...resources,{id:generateId(),title,category,url}];
  if(saveModule(STORE.resources,next)){resources=next;$("resourceForm").reset();renderResources();}
});
function renderNotices(){
  const root=$("noticeList");root.replaceChildren();
  if(!notices.length){emptyList("noticeList","Save a personal announcement or classroom reminder here.");return;}
  notices.slice().reverse().forEach(item=>{
    const row=make("div","tool-item"),left=make("div"),right=make("div","tool-actions");
    left.style.flex="1";left.append(make("strong","",item.title),make("small","",item.text));
    right.append(deleteBtn(()=>{const next=notices.filter(n=>n.id!==item.id);if(saveModule(STORE.notices,next)){notices=next;renderNotices();}}));
    row.append(left,right);root.append(row);
  });
}
$("noticeForm").addEventListener("submit",event=>{
  event.preventDefault();
  const title=$("noticeTitle").value.trim(),text=$("noticeText").value.trim();
  if(!title||!text)return;
  const next=[...notices,{id:generateId(),title,text}];
  if(saveModule(STORE.notices,next)){notices=next;$("noticeForm").reset();renderNotices();}
});

/* Damped-spring 3D hero parallax with offscreen & reduced-motion throttling. */
(function initHero3D() {
  const hero = $("heroSection");
  const scene = $("deskScene");
  const stage = $("artStage");
  if (!hero || !scene || !stage) return;

  let targetX = 0, targetY = 0;
  let curX = 0, curY = 0;
  let raf = 0;
  let heroVisible = true;

  function applyScene(nx, ny) {
    const rx = 6 - ny * 14;
    const ry = -8 + nx * 18;
    const px = nx * 18;
    const py = ny * 14;
    scene.style.setProperty("--rx", rx.toFixed(2) + "deg");
    scene.style.setProperty("--ry", ry.toFixed(2) + "deg");
    scene.style.setProperty("--px", px.toFixed(2) + "px");
    scene.style.setProperty("--py", py.toFixed(2) + "px");
  }

  function tick() {
    raf = 0;
    if (!heroVisible || prefersReducedMotion() || document.hidden) return;
    curX += (targetX - curX) * 0.11;
    curY += (targetY - curY) * 0.11;
    applyScene(curX, curY);
    if (Math.abs(targetX - curX) > 0.002 || Math.abs(targetY - curY) > 0.002) {
      raf = requestAnimationFrame(tick);
    }
  }

  function scheduleTick() {
    if (!raf && heroVisible && !prefersReducedMotion() && !document.hidden) {
      raf = requestAnimationFrame(tick);
    }
  }

  hero.addEventListener("pointermove", event => {
    if (event.pointerType === "touch" || prefersReducedMotion()) return;
    const box = hero.getBoundingClientRect();
    targetX = Math.max(-0.5, Math.min(0.5, (event.clientX - box.left) / box.width - 0.5));
    targetY = Math.max(-0.5, Math.min(0.5, (event.clientY - box.top) / box.height - 0.5));
    scheduleTick();
  });

  hero.addEventListener("pointerleave", () => {
    targetX = 0;
    targetY = 0;
    scheduleTick();
  });

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      heroVisible = Boolean(entries[0]?.isIntersecting);
      stage.classList.toggle("is-paused", !heroVisible);
    }, { threshold: 0.05 });
    observer.observe(hero);
  }
})();

/* Bento spotlight microinteraction (desktop non-touch pointers only). */
(function initBentoSpotlight() {
  const grid = document.querySelector(".bento-grid");
  if (!grid) return;
  grid.addEventListener("pointermove", event => {
    if (event.pointerType === "touch" || prefersReducedMotion()) return;
    const card = event.target.closest(".bento-card");
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--mx", (event.clientX - rect.left) + "px");
    card.style.setProperty("--my", (event.clientY - rect.top) + "px");
  });
})();

/* Focused Study Timer with local persistence in deadlinedesk-timer-v1. */
(function initStudyTimer() {
  const display = $("timerDisplay");
  const stateLabel = $("timerStateLabel");
  const ring = $("timerRingFill");
  const toggleBtn = $("timerToggle");
  const resetBtn = $("timerReset");
  const muteBtn = $("timerMute");
  const badge = $("timerSessionsBadge");
  const taskSelect = $("timerTaskSelect");
  if (!display || !toggleBtn || !ring) return;

  const CIRCUMFERENCE = 2 * Math.PI * 52;
  const presets = [...document.querySelectorAll(".preset-btn")];

  function loadTimerState() {
    const today = todayIso();
    const fallback = { minutes: 25, mode: "Focus", muted: false, sessionsDate: today, sessionsToday: 0, taskId: "" };
    try {
      const parsed = JSON.parse(localStorage.getItem(STORE.timer) || "null");
      if (!parsed || typeof parsed !== "object") return fallback;
      const sameDay = parsed.sessionsDate === today;
      return {
        minutes: [5, 15, 25, 50].includes(Number(parsed.minutes)) ? Number(parsed.minutes) : 25,
        mode: typeof parsed.mode === "string" ? parsed.mode : "Focus",
        muted: Boolean(parsed.muted),
        sessionsDate: today,
        sessionsToday: sameDay && Number.isInteger(parsed.sessionsToday) ? parsed.sessionsToday : 0,
        taskId: typeof parsed.taskId === "string" ? parsed.taskId : ""
      };
    } catch {
      return fallback;
    }
  }

  let state = loadTimerState();
  let totalSeconds = state.minutes * 60;
  let remainingSeconds = totalSeconds;
  let intervalId = 0;

  function saveTimer() {
    if (demoMode) return;
    try {
      localStorage.setItem(STORE.timer, JSON.stringify(state));
    } catch {
      /* Ignore storage failure for non-critical timer state */
    }
  }

  function playChime() {
    if (state.muted) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      [523.25, 659.25].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        const start = ctx.currentTime + i * 0.16;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.08, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.48);
      });
    } catch {
      /* AudioContext unavailable */
    }
  }

  function renderTimer() {
    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    display.textContent = String(mins).padStart(2, "0") + ":" + String(secs).padStart(2, "0");

    const ratio = totalSeconds > 0 ? remainingSeconds / totalSeconds : 1;
    ring.style.strokeDashoffset = (CIRCUMFERENCE * (1 - ratio)).toFixed(2);
    ring.classList.toggle("is-break", state.mode === "Break");

    presets.forEach(btn => {
      btn.classList.toggle("active", Number(btn.dataset.minutes) === state.minutes);
    });

    if (badge) {
      badge.textContent = state.sessionsToday + " session" + (state.sessionsToday === 1 ? "" : "s") + " today";
    }
    if (muteBtn) {
      muteBtn.classList.toggle("muted", state.muted);
      muteBtn.setAttribute("aria-pressed", String(state.muted));
    }
    const labelSpan = toggleBtn.querySelector("span");
    if (labelSpan) {
      labelSpan.textContent = intervalId ? "Pause" : remainingSeconds < totalSeconds && remainingSeconds > 0 ? "Resume" : "Start focus";
    }
    if (stateLabel) {
      stateLabel.textContent = intervalId ? state.mode : remainingSeconds === 0 ? "Complete!" : remainingSeconds < totalSeconds ? "Paused" : "Ready";
    }
    const zenTime = $("zenTimeDisplay");
    const zenState = $("zenStateLabel");
    const zenToggle = $("zenToggleBtn");
    const zenTask = $("zenTaskLabel");
    if (zenTime) zenTime.textContent = display.textContent;
    if (zenState && stateLabel) zenState.textContent = stateLabel.textContent;
    if (zenToggle && labelSpan) zenToggle.textContent = labelSpan.textContent;
    if (zenTask && taskSelect) {
      const opt = taskSelect.options[taskSelect.selectedIndex];
      zenTask.textContent = opt ? opt.textContent : "General study session";
    }
  }

  function stopTimer() {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = 0;
    }
  }

  function tickTimer() {
    if (remainingSeconds <= 1) {
      remainingSeconds = 0;
      stopTimer();
      if (state.mode !== "Break") {
        state.sessionsDate = todayIso();
        state.sessionsToday += 1;
        saveTimer();
        if (!demoMode) {
          try {
            const historyKey = "deadlinedesk-focus-history-v1";
            const existing = JSON.parse(localStorage.getItem(historyKey) || "[]");
            const log = Array.isArray(existing) ? existing.slice(-299) : [];
            log.push({ at: new Date().toISOString(), minutes: state.minutes, taskId: state.taskId || null });
            localStorage.setItem(historyKey, JSON.stringify(log));
            window.dispatchEvent(new Event("deadlinedesk:focus-complete"));
          } catch { /* Non-critical analytics; timer still completes normally. */ }
        }
      }
      playChime();
      renderTimer();
      return;
    }
    remainingSeconds -= 1;
    renderTimer();
  }

  toggleBtn.addEventListener("click", () => {
    if (intervalId) {
      stopTimer();
      renderTimer();
      return;
    }
    if (remainingSeconds === 0) remainingSeconds = totalSeconds;
    intervalId = setInterval(tickTimer, 1000);
    renderTimer();
  });

  resetBtn?.addEventListener("click", () => {
    stopTimer();
    totalSeconds = state.minutes * 60;
    remainingSeconds = totalSeconds;
    renderTimer();
  });

  muteBtn?.addEventListener("click", () => {
    state.muted = !state.muted;
    saveTimer();
    renderTimer();
  });

  presets.forEach(btn => {
    btn.addEventListener("click", () => {
      stopTimer();
      state.minutes = Number(btn.dataset.minutes) || 25;
      state.mode = btn.dataset.mode || "Focus";
      totalSeconds = state.minutes * 60;
      remainingSeconds = totalSeconds;
      saveTimer();
      renderTimer();
    });
  });

  taskSelect?.addEventListener("change", () => {
    state.taskId = taskSelect.value;
    saveTimer();
    renderTimer();
  });

  $("timerZenBtn")?.addEventListener("click", () => {
    const ov = $("zenFocusOverlay");
    if (ov) { ov.hidden = false; renderTimer(); }
  });
  $("zenCloseBtn")?.addEventListener("click", () => {
    const ov = $("zenFocusOverlay");
    if (ov) ov.hidden = true;
  });
  $("zenToggleBtn")?.addEventListener("click", () => toggleBtn.click());
  $("zenResetBtn")?.addEventListener("click", () => resetBtn?.click());

  renderTimer();
  if (taskSelect && state.taskId) taskSelect.value = state.taskId;
})();

load();
render();
