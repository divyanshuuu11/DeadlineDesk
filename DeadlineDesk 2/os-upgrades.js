"use strict";

/**
 * DeadlineDesk OS 3.0 enhancements. No dependencies, no external API keys.
 * Uses the original application's in-memory arrays and existing localStorage keys.
 * Demo mode never persists changes to the user's actual academic records.
 */
(function () {
  const byId = id => document.getElementById(id);
  const tools = byId("osToolsDialog");
  const command = byId("osCommandDialog");
  if (!tools || !command) return;
  const academicKeys = {
    assignments: "deadlinedesk-assignments-v1",
    classes: "deadlinedesk-classes-v1",
    attendance: "deadlinedesk-attendance-v1",
    resources: "deadlinedesk-resources-v1",
    notices: "deadlinedesk-notices-v1",
    timer: "deadlinedesk-timer-v1",
    focusHistory: "deadlinedesk-focus-history-v1"
  };
  const arrayKeys = ["assignments", "classes", "attendance", "resources", "notices", "focusHistory"];
  let pendingImport = null;
  let deferredInstall = null;
  let toastTimeout;
  const clean = value => String(value == null ? "" : value).trim();
  const todayDate = () => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  };
  const iso = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  const addDays = offset => { const d = todayDate(); d.setDate(d.getDate() + offset); return iso(d); };
  const pretty = date => { const d = new Date(date + "T12:00:00"); return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString(undefined, { day:"numeric", month:"short", year:"numeric" }); };
  const create = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  function toast(text) {
    const el = byId("osToast");
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => { el.hidden = true; }, 4600);
  }

  function openTools(tab = "capture") {
    showTab(tab);
    if (command.open) command.close();
    if (!tools.open) tools.showModal();
  }
  function showTab(tab) {
    const lookup = {capture:"osCapturePage", insights:"osInsightsPage", backup:"osBackupPage",demo:"osDemoPage",install:"osInstallPage"};
    const choice = lookup[tab] ? tab : "capture";
    for (const [name, id] of Object.entries(lookup)) byId(id).hidden = name !== choice;
    document.querySelectorAll("[data-os-tab]").forEach(b => {
      const active = b.dataset.osTab === choice;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    });
    if (choice === "insights") renderInsights();
    if (choice === "demo") refreshDemoState();
  }
  byId("osQuickActions").addEventListener("click", () => openTools("capture"));
  document.querySelectorAll("[data-os-close]").forEach(b => b.addEventListener("click", () => tools.close()));
  document.querySelectorAll("[data-os-tab]").forEach(b => b.addEventListener("click", () => showTab(b.dataset.osTab)));
  tools.addEventListener("click", e => { if (e.target === tools) tools.close(); });

  // ——— Smart announcement capture ———
  const MONTHS = "january february march april may june july august september october november december".split(" ");
  function validIso(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [y,m,d] = value.split("-").map(Number);
    const parsed = new Date(y,m - 1,d);
    return parsed.getFullYear() === y && parsed.getMonth() === m - 1 && parsed.getDate() === d;
  }
  function parseAnnouncement(text, originalSource) {
    const normalized = clean(text).replace(/\s+/g," ");
    let due = "";
    let dateText = "";
    const isoMatch = normalized.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (isoMatch && validIso(isoMatch[1])) { due = isoMatch[1]; dateText = isoMatch[0]; }
    if (!due) {
      // Month-name dates cannot be confused with month/day order: "December 10, 2026" / "10 December 2026".
      const monthPart = "(?:" + MONTHS.join("|") + ")";
      const year = "(20\\d{2})";
      const md = new RegExp("\\b(" + monthPart + ")\\s+(\\d{1,2})(?:st|nd|rd|th)?[,]?\\s+"+year+"\\b", "i");
      const dm = new RegExp("\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(" + monthPart + ")[,]?\\s+"+year+"\\b", "i");
      const first = normalized.match(md), second = normalized.match(dm);
      const match = first || second;
      if (match) {
        const m = MONTHS.indexOf((first ? match[1] : match[2]).toLowerCase()) + 1;
        const d = Number(first ? match[2] : match[1]);
        const y = Number(match[3]);
        const guess = [String(y), String(m).padStart(2,"0"), String(d).padStart(2,"0")].join("-");
        if (validIso(guess)) { due = guess; dateText = match[0]; }
      }
    }
    if (!due && /\b(tomorrow)\b/i.test(normalized)) { due = addDays(1); dateText = "tomorrow"; }
    if (!due && /\b(today)\b/i.test(normalized)) { due = addDays(0); dateText = "today"; }
    const subjects = [
      ["Data Structures", /\b(dsa|data structures?|linked lists?|algorithms?)\b/i],
      ["Mathematics", /\b(math(?:ematics)?|calculus|linear algebra)\b/i],
      ["Physics", /\bphysics\b/i], ["Chemistry", /\bchemistry\b/i],
      ["Programming", /\b(c\+\+|python|javascript|programming|coding)\b/i],
      ["Web Development", /\b(web (?:dev|development)|html|css)\b/i],
      ["English", /\benglish\b/i]
    ];
    const subject = subjects.find(([,re]) => re.test(normalized))?.[0] || "";
    const sentence = normalized.split(/[.!?]\s+/)[0].slice(0,175);
    let title = sentence
      .replace(/^(?:hello everyone[, ]*|students[, ]*|please[, ]*|reminder[: ]*|you (?:must|need to) )/i, "")
      .replace(/^(?:submit|complete|upload|prepare|finish|turn in|make|work on)\s+(?:your |the |an? )?/i, "")
      .replace(/\s+(?:by|before|on)\s+.+$/i, "")
      .replace(/\b(?:by|before|on)\s*$/i, "")
      .trim();
    if (dateText) title = title.replace(dateText, "").replace(/[,:;\-]+$/g, "").trim();
    if (title.length > 120) title = title.slice(0,120).trim();
    if (title.length < 4) title = "";
    return {title, subject, due, source:originalSource, notes:clean(text).slice(0,5000)};
  }
  function capture() {
    const raw = byId("osCaptureText").value.trim();
    if (raw.length < 12) { toast("Paste an assignment announcement with some details first."); return; }
    const result = parseAnnouncement(raw, byId("osCaptureSource").value);
    const area = byId("osCaptureResult");
    area.hidden = false; area.replaceChildren();
    area.append(create("h4", "", "Suggested assignment — review before saving"));
    const fields = create("div","os-capture-grid");
    for (const [label,field] of [["Title","title"],["Subject","subject"],["Due date","due"],["Source","source"]]) {
      const cell = create("div","os-capture-cell");
      cell.append(create("small","",label),create("strong","",result[field] || "Needs your input"));
      fields.append(cell);
    }
    area.append(fields);
    if (!result.due) area.append(create("p","os-warning","No unambiguous date found. Please choose the correct deadline in the form."));
    if (!result.subject) area.append(create("p","os-warning","Subject wasn't clear. Please select it in the form."));
    const btn = create("button","os-action-primary","Review in assignment form →");
    btn.type="button";
    btn.addEventListener("click", () => {
      tools.close();
      openEditor();
      for (const key of ["title","subject","due","source","notes"]) byId(key).value = result[key];
      byId(result.title ? (result.subject ? (result.due ? "title" : "due") : "subject") : "title").focus();
    });
    area.append(btn);
  }
  byId("osCaptureExtract").addEventListener("click",capture);
  byId("osCaptureAskAI").addEventListener("click",() => {
    const raw=byId("osCaptureText").value.trim();
    if (raw.length < 12) {toast("Paste the announcement first.");return;}
    tools.close();
    if (byId("chatPanel").hidden) byId("chatLaunch").click();
    const prompt = "Help me extract a draft assignment from this announcement. Return suggested title, subject, due date YYYY-MM-DD (only if explicit), source and requirements; identify anything ambiguous. Do not save it automatically:\n\n" + raw.slice(0,2800);
    byId("chatInput").value=prompt;
    byId("chatInput").focus();
    toast("Draft prompt prepared in DeskPilot. Review it before sending.");
  });

  // ——— Focus and assignment analytics; no fabricated completion dates ———
  function readFocusHistory() {
    try { const x=JSON.parse(localStorage.getItem(academicKeys.focusHistory)||"[]");return Array.isArray(x)?x:[]; }
    catch { return []; }
  }
  function renderInsights() {
    const area = byId("osInsightsContent"); area.replaceChildren();
    const done = assignments.filter(a=>a.done);
    const pending = assignments.filter(a=>!a.done);
    const overdue = pending.filter(a=>dayDifference(a.due)<0);
    const onTime = pending.filter(a=>{const d=dayDifference(a.due);return d>=0&&d<=7;});
    const focusHistory = demoMode ? [] : readFocusHistory();
    const dated = done.filter(a=>a.completedAt && !Number.isNaN(new Date(a.completedAt).getTime()));
    const stats = create("div","os-stats");
    for(const [value,label] of [[assignments.length,"Total assignments"],[done.length,"Completed"],[onTime.length,"Due within 7 days"],[overdue.length,"Overdue"]]) {
      const tile=create("div","os-stat");tile.append(create("strong","",String(value)),create("span","",label));stats.append(tile);
    }
    area.append(stats);
    const week = create("div","os-chart");
    const heading = create("div","os-section-head");heading.append(create("h4","","Completed & focused — last 7 days"));week.append(heading);
    const graph = create("div","os-bars");
    const days = [];
    for(let k=6;k>=0;k--){const date=addDays(-k);days.push({date,completed:dated.filter(a=>a.completedAt.slice(0,10)===date).length,focus:focusHistory.filter(s=>String(s.at||"").slice(0,10)===date).length});}
    const max=Math.max(1,...days.flatMap(d=>[d.completed,d.focus]));
    for(const d of days) {
      const col=create("div","os-bar-col");
      const bars=create("div","os-bar-pair");
      const c=create("div","os-bar os-bar-done");c.style.height=(12+Math.round(d.completed/max*88))+"%";c.title=d.completed+" completed";
      const f=create("div","os-bar os-bar-focus");f.style.height=(12+Math.round(d.focus/max*88))+"%";f.title=d.focus+" focus sessions";
      bars.append(c,f);col.append(bars,create("small","",new Date(d.date+"T12:00:00").toLocaleDateString(undefined,{weekday:"short"})));graph.append(col);
    }
    week.append(graph);
    const legend=create("p","os-chart-legend","■ Blue: completions · ■ Coral: finished focus sessions");
    week.append(legend);area.append(week);
    const note=create("p","os-muted","Completion dates are tracked for newly finished tasks. "+(done.length-dated.length)+" older completed item(s) have no recorded completion time. Focus sessions are counted when a timer finishes.");area.append(note);
    const next=ordered(pending).slice(0,3);
    if(next.length){const box=create("div","os-insight-next");box.append(create("h4","","Next on your desk"));next.forEach(a=>box.append(create("p","",a.title+" · "+pretty(a.due)+" · "+a.subject)));area.append(box);}
  }
  window.addEventListener("deadlinedesk:focus-complete",()=>{if(!byId("osInsightsPage").hidden)renderInsights();});

  // ——— Backup and import with validation and explicit confirmation ———
  function getBackup() {
    const collections={};
    for(const key of arrayKeys){
      if(demoMode){ collections[key]=key==="assignments"?assignments:key==="classes"?classes:key==="attendance"?attendance:key==="resources"?resources:key==="notices"?notices:[]; }
      else {try { const a=JSON.parse(localStorage.getItem(academicKeys[key])||"[]");collections[key]=Array.isArray(a)?a:[];}catch{collections[key]=[];}}
    }
    return {app:"DeadlineDeskOS",schema:1,exportedAt:new Date().toISOString(),demo:Boolean(demoMode),collections};
  }
  function downloadBackup() {
    const data=getBackup();
    const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");a.href=url;a.download="DeadlineDesk-backup-"+iso(todayDate())+(demoMode?"-demo":"")+".json";
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
    toast("Backup downloaded. Keep the file somewhere safe.");
  }
  byId("osExportBtn").addEventListener("click",downloadBackup);
  function validateItem(key,item) {
    if(!item || typeof item!=="object" || Array.isArray(item))throw Error("Invalid "+key+" record.");
    const get=(k,max)=>clean(item[k]).slice(0,max);
    let o;
    if(key==="assignments"){
      const title=get("title",120),subject=get("subject",80),due=get("due",10),source=get("source",300);
      if(!title||!subject||!validIso(due)||!source)throw Error("Assignments must have a title, subject, source and valid ISO due date.");
      o={id:get("id",80)||crypto.randomUUID(),title,subject,due,source,notes:get("notes",5000),done:item.done===true};
      if(item.completedAt && !Number.isNaN(Date.parse(item.completedAt))) o.completedAt=String(item.completedAt).slice(0,40);
    } else if(key==="classes") {
      o={id:get("id",80)||crypto.randomUUID(),subject:get("subject",65),day:get("day",12),time:get("time",5),room:get("room",65)};
      if(!o.subject||!weekdays.includes(o.day)||!/^\d\d:\d\d$/.test(o.time))throw Error("Invalid class timetable record.");
    } else if(key==="attendance") {
      o={id:get("id",80)||crypto.randomUUID(),course:get("course",65),present:Number(item.present),total:Number(item.total)};
      if(!o.course||!Number.isInteger(o.present)||!Number.isInteger(o.total)||o.present<0||o.total<o.present||o.total>9999)throw Error("Invalid attendance counts.");
    } else if(key==="resources") {
      o={id:get("id",80)||crypto.randomUUID(),title:get("title",90),category:get("category",60),url:get("url",2000)};
      try {const u=new URL(o.url);if(!["https:","http:"].includes(u.protocol))throw Error("Bad protocol");}catch{throw Error("Invalid study resource URL.");}
      if(!o.title||!o.category)throw Error("Invalid study resource name.");
    } else if(key==="notices") {
      o={id:get("id",80)||crypto.randomUUID(),title:get("title",100),text:get("text",1000)};
      if(!o.title||!o.text)throw Error("Invalid note record.");
    } else if(key==="focusHistory") {
      o={at:get("at",40),minutes:Number(item.minutes),taskId:item.taskId?get("taskId",80):null};
      if(Number.isNaN(Date.parse(o.at))||!Number.isFinite(o.minutes)||o.minutes<1||o.minutes>120)throw Error("Invalid focus session record.");
    }
    return o;
  }
  function parseBackup(data) {
    if(!data||data.app!=="DeadlineDeskOS"||data.schema!==1||data.demo===true||!data.collections||typeof data.collections!=="object")throw Error("This isn't a supported real-data DeadlineDesk OS backup.");
    const collections={};
    for(const key of arrayKeys){
      const list=data.collections[key];
      if(!Array.isArray(list)||list.length>5000)throw Error("Invalid "+key+" collection size.");
      collections[key]=list.map(item=>validateItem(key,item));
    }
    return collections;
  }
  byId("osBackupFile").addEventListener("change",async event=>{
    const file=event.target.files?.[0];if(!file)return;
    const area=byId("osImportPreview");area.hidden=false;area.replaceChildren();pendingImport=null;
    if(file.size>1024*1024){area.append(create("p","os-warning","Backup is larger than the 1 MB safety limit."));return;}
    try{
      const collections=parseBackup(JSON.parse(await file.text()));
      pendingImport=collections;
      area.append(create("h4","","Ready to import: "+file.name),create("p","",arrayKeys.map(k=>k+": "+collections[k].length).join(" · ")));
      const buttons=create("div","os-buttons");
      for(const [label,mode] of [["Merge with existing","merge"],["Replace my saved data","replace"]]){
        const b=create("button",mode==="replace"?"os-action-danger":"os-action-primary",label);
        b.type="button";b.addEventListener("click",()=>performImport(mode));buttons.append(b);
      }
      const cancel=create("button","os-action-secondary","Cancel");cancel.type="button";cancel.addEventListener("click",()=>{pendingImport=null;area.hidden=true;});buttons.append(cancel);
      area.append(buttons);
    }catch(err){area.append(create("p","os-warning","Import not possible: "+err.message));}
  });
  function performImport(mode){
    if(demoMode){toast("Exit demo mode before importing your real backup.");return;}
    if(!pendingImport)return;
    const message=mode==="replace"?"Replace saved academic records? Download a backup of your current data first. This cannot be undone without a backup.":"Merge backup entries into your existing records?";
    if(!window.confirm(message))return;
    const keys=arrayKeys.map(k=>academicKeys[k]);
    const before=Object.fromEntries(keys.map(k=>[k,localStorage.getItem(k)]));
    try{
      for(const collection of arrayKeys){
        const imported=pendingImport[collection];const key=academicKeys[collection];
        const old=JSON.parse(localStorage.getItem(key)||"[]");const previous=Array.isArray(old)?old:[];
        let updated=mode==="replace"?imported:[...previous];
        if(mode==="merge"){
          const ids=new Set(updated.map(x=>x.id).filter(Boolean));
          for(const item of imported){
            if(item.id && ids.has(item.id))continue;
            updated.push(item);if(item.id)ids.add(item.id);
          }
        }
        if(updated.length>5000)throw Error("Too many imported items.");
        localStorage.setItem(key,JSON.stringify(updated));
      }
    }catch(err){
      for(const [key,value] of Object.entries(before)){
        try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}catch{}
      }
      toast("Import failed; the original data was restored. " + err.message);return;
    }
    toast("Import complete. Reloading your workspace…");
    setTimeout(()=>location.reload(),500);
  }

  // ——— In-memory demo, never writes the user's existing data ———
  function refreshDemoState(){
    byId("osStartDemo").hidden=demoMode;
    byId("osEndDemo").hidden=!demoMode;
    byId("demoRibbon").hidden=!demoMode;
  }
  function startDemo(){
    if(demoMode){toast("You're already in the demo sandbox.");return;}
    // All data is swapped in memory; original browser storage is never modified.
    demoMode=true;
    const created=Date.now();
    assignments=[
      {id:"demo-ai",title:"AI Lab: Neural Network Basics",subject:"AI & ML",due:addDays(2),source:"Classroom",notes:"Explain how a basic neural network learns. Include one small Python experiment.",done:false},
      {id:"demo-dsa",title:"DSA: Linked List Assignment",subject:"Data Structures",due:addDays(4),source:"LMS",notes:"Write insertion and deletion programs and submit a PDF report.",done:false},
      {id:"demo-design",title:"Web Development Wireframe",subject:"Web Development",due:addDays(7),source:"Google Classroom",notes:"Prepare a responsive wireframe and document the design decisions.",done:false},
      {id:"demo-math",title:"Calculus Problem Set",subject:"Mathematics",due:addDays(-1),source:"Classroom",notes:"Solve questions 1–10. Include your working.",done:false},
      {id:"demo-finished",title:"Chemistry Lab Record",subject:"Chemistry",due:addDays(-3),source:"LMS",notes:"Document the observations and results.",done:true,completedAt:new Date(created-86400000).toISOString()}
    ];
    classes=[{id:"demo-c1",subject:"Data Structures",day:"Wednesday",time:"10:00",room:"Lab 4"},{id:"demo-c2",subject:"AI & ML",day:"Thursday",time:"11:00",room:"Room 204"}];
    attendance=[{id:"demo-a1",course:"Mathematics",present:23,total:26},{id:"demo-a2",course:"Programming",present:19,total:22}];
    resources=[{id:"demo-r1",title:"C++ Practice Guide",category:"Programming",url:"https://en.cppreference.com/"}];
    notices=[{id:"demo-n1",title:"Lab submission",text:"Bring your project notes to class this week."}];
    render();
    refreshDemoState();
    tools.close();
    navigate("dashboard");
    toast("Demo sandbox active. Your real assignments are safe; refresh or click Exit to restore.");
  }
  byId("osStartDemo").addEventListener("click",startDemo);
  const endDemo=()=>{if(demoMode)location.reload();else toast("Demo mode is not active.");};
  byId("osEndDemo").addEventListener("click",endDemo);
  byId("exitDemo").addEventListener("click",endDemo);

  // ——— Optional first-run guided tour ———
  const tourSteps = [
    { title:"Welcome to DeadlineDesk OS", copy:"All your assignments, classes and study essentials live in one workspace. Start with the big-picture dashboard.", page:"dashboard" },
    { title:"Plan around your deadlines", copy:"Use the Calendar and 3D Universe to explore upcoming assignments, then open the full details when you need them.", page:"calendar" },
    { title:"Meet DeskPilot AI", copy:"Use Ask, Study, Planner or Workspace mode to check deadlines, plan your week, and study concepts. You control when assignment records are shared.", page:"dashboard" },
    { title:"Make the workspace yours", copy:"Use ✦ Tools to capture an announcement, export a backup, explore insights or launch the temporary demo sandbox. Try ⌘K for fast navigation.", page:"dashboard" }
  ];
  let tourIndex = 0;
  function showTourStep(){
    const step=tourSteps[tourIndex];
    byId("osTourCount").textContent="STEP "+(tourIndex+1)+" OF "+tourSteps.length;
    byId("osTourTitle").textContent=step.title;
    byId("osTourCopy").textContent=step.copy;
    byId("osTourBack").disabled=tourIndex===0;
    byId("osTourNext").textContent=tourIndex===tourSteps.length-1?"Get started ✓":"Continue →";
    navigate(step.page);
  }
  byId("osTakeTour").addEventListener("click",()=>{tools.close();tourIndex=0;showTourStep();byId("osTourDialog").showModal();});
  byId("osTourClose").addEventListener("click",()=>byId("osTourDialog").close());
  byId("osTourBack").addEventListener("click",()=>{if(tourIndex>0){tourIndex--;showTourStep();}});
  byId("osTourNext").addEventListener("click",()=>{if(tourIndex<tourSteps.length-1){tourIndex++;showTourStep();}else{byId("osTourDialog").close();toast("All set! Your workspace is ready.");}});

  // ——— Keyboard command palette, navigable with arrows and enter ———
  const actions = [
    {label:"Add an assignment",hint:"Create a new task",run:()=>byId("newBtn").click()},
    {label:"Smart assignment capture",hint:"Paste classroom or WhatsApp text",run:()=>openTools("capture")},
    {label:"Open DeskPilot AI",hint:"Chat, code, study and plan",run:()=>{if(byId("chatPanel").hidden)byId("chatLaunch").click();byId("chatInput").focus();}},
    {label:"Show calendar",hint:"Upcoming due dates",run:()=>navigate("calendar")},
    {label:"Open 3D Universe",hint:"Explore assignments visually",run:()=>navigate("universe")},
    {label:"Campus Hub",hint:"Your timetable and attendance",run:()=>navigate("hub")},
    {label:"Study resources",hint:"Saved links and notes",run:()=>navigate("resources")},
    {label:"Completion insights",hint:"See your weekly progress",run:()=>openTools("insights")},
    {label:"Back up academic data",hint:"Export or import JSON",run:()=>openTools("backup")},
    {label:"Try demo mode",hint:"Show fictional student data",run:()=>openTools("demo")}
  ];
  let shown=[];let selected=0;
  function openCommand(){if(tools.open)tools.close();if(!command.open)command.showModal();byId("osCommandInput").value="";renderCommands();byId("osCommandInput").focus();}
  function selectCommand(i){selected=i;document.querySelectorAll(".os-command-option").forEach((el,j)=>{el.classList.toggle("selected",j===i);el.setAttribute("aria-selected",String(j===i));});}
  function renderCommands(){
    const q=byId("osCommandInput").value.trim().toLowerCase();
    const matches = q ? actions.filter(a=>(a.label+" "+a.hint).toLowerCase().includes(q)) : actions;
    const matchingAssignments = q ? assignments.filter(a=>(a.title+" "+a.subject).toLowerCase().includes(q)).slice(0,8).map(a=>({label:a.title,hint:a.subject+" · "+pretty(a.due),run:()=>openDetails(a.id)})) : [];
    shown=[...matches,...matchingAssignments];
    const results=byId("osCommandResults");results.replaceChildren();
    if(!shown.length){results.append(create("p","os-empty","No matching commands or assignments."));return;}
    for(const [i,entry] of shown.entries()){
      const row=create("button","os-command-option"+(i===0?" selected":""));row.type="button";row.setAttribute("role","option");row.setAttribute("aria-selected",String(i===0));
      const texts=create("span","");texts.append(create("strong","",entry.label),create("small","",entry.hint));row.append(create("span","os-command-ico","↗"),texts,create("span","os-command-enter","↵"));
      row.addEventListener("click",()=>runCommand(i));results.append(row);
    }
    selected=0;
  }
  function runCommand(index){const entry=shown[index];if(!entry)return;command.close();entry.run();}
  byId("osCommandInput").addEventListener("input",renderCommands);
  byId("osCommandInput").addEventListener("keydown",event=>{
    if(event.key==="ArrowDown"||event.key==="ArrowUp"){
      event.preventDefault();selectCommand((selected+(event.key==="ArrowDown"?1:-1)+shown.length)%shown.length);
    }else if(event.key==="Enter"){event.preventDefault();runCommand(selected);}
  });
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape" && command.open){
      event.preventDefault();command.close();return;
    }
    if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="k"){
      event.preventDefault();if(command.open)command.close();else openCommand();
    }
  });
  command.addEventListener("click",e=>{if(e.target===command)command.close();});

  // ——— Web app install + offline app shell; API requests are never cached ———
  window.addEventListener("beforeinstallprompt",event=>{event.preventDefault();deferredInstall=event;});
  byId("osInstallBtn").addEventListener("click",async()=>{
    if(!deferredInstall){toast("Use your browser's Install App / Add to Home Screen menu.");return;}
    await deferredInstall.prompt();deferredInstall=null;
  });
  if("serviceWorker" in navigator && (location.protocol==="https:"||["localhost","127.0.0.1"].includes(location.hostname))){
    window.addEventListener("load",()=>navigator.serviceWorker.register("/service-worker.js").catch(()=>{}));
  }

  window.DeadlineDeskOSExtras={openTools,startDemo,parseAnnouncement,renderInsights,downloadBackup,validIso,openCommand};
})();
