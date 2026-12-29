"use strict";

/**
 * DeadlineDesk campus preferences (local-only and per signed-in Supabase UID).
 * No group links are uploaded, published, or read from WhatsApp.
 */
(function () {
  const $ = id => document.getElementById(id);
  const campuses = Object.freeze({
    mirai: {
      name: "Mirai School of Technology", short: "Mirai", nav: "Mirai Hub",
      links: [
        ["Mirai Hub","Student portal","https://www.hub.msot.org/","🌐"],
        ["Mirai School","Institution website","https://www.miraisot.com/","🎓"],
        ["Community","Mirai community page","https://www.miraisot.com/community","🤝"],
        ["Mirai App","Android app","https://play.google.com/store/apps/details?id=com.msot.app","📱"]
      ]
    },
    stride: {
      name: "Stride School of Business", short: "Stride", nav: "Stride Hub",
      links: [["Stride Student Hub","Student hub provided by your school","https://hub.strideschool.ai/","🌐"]]
    },
    jagannath: {
      name: "Jagannath University", short: "Jagannath", nav: "Jagannath Hub", links: []
    }
  });

  const dialog = $("ddCampusDialog");
  const form = $("ddCampusForm");
  const accountBtn = $("ddAuthButton");
  const title = $("ddCampusName");
  const description = $("ddCampusDescription");
  const heading = $("ddCampusQuickHeading");
  const quickLinks = $("ddCampusQuickLinks");
  const groupCard = $("ddWhatsappCard");
  const groupIntro = $("ddWhatsappIntro");
  const groupForm = $("ddWhatsappForm");
  const groupInput = $("ddWhatsappURL");
  const groupLink = $("ddWhatsappOpen");
  const groupRemove = $("ddWhatsappRemove");
  const groupStatus = $("ddWhatsappStatus");
  const modalError = $("ddCampusError");
  const modalGroup = $("ddCampusOnboardingWhatsApp");
  const modalHint = $("ddCampusGroupHint");
  const changeBtn = $("ddCampusChange");
  const headerBtn = $("ddCampusSwitch");
  const navLabel = $("hubTabLabel");
  const heroLabel = $("heroHubLabel");

  if (![dialog,form,accountBtn,title,description,heading,quickLinks,groupCard,groupIntro,groupForm,groupInput,groupLink,groupRemove,groupStatus,modalError,modalGroup,modalHint,changeBtn,headerBtn,navLabel,heroLabel].every(Boolean)) return;

  const KEY_PREFIX = "deadlinedesk-campus-profile-v1:";
  let activeUid = null;
  let profile = null;

  function readProfile(uid) {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY_PREFIX + uid) || "null");
      if (!raw || !Object.hasOwn(campuses, raw.college)) return null;
      const whatsapp = typeof raw.whatsapp === "string" ? raw.whatsapp : "";
      return { college: raw.college, whatsapp: whatsapp && safeGroupLink(whatsapp) || "" };
    } catch { return null; }
  }

  function safeGroupLink(value) {
    const input = String(value || "").trim();
    if (!input) return "";
    try {
      const url = new URL(input);
      if (url.protocol !== "https:" || url.hostname !== "chat.whatsapp.com" ||
          !/^\/[A-Za-z0-9_-]{10,140}\/?$/.test(url.pathname) ||
          url.username || url.password || url.port) return null;
      // Drop arbitrary query parameters and fragments from pasted invite links.
      return "https://chat.whatsapp.com" + url.pathname.replace(/\/$/,"");
    } catch { return null; }
  }

  function saveProfile(next) {
    if (!activeUid || !Object.hasOwn(campuses, next.college)) return false;
    try {
      localStorage.setItem(KEY_PREFIX + activeUid, JSON.stringify({
        college: next.college, whatsapp: next.whatsapp || "", savedAt: new Date().toISOString()
      }));
      profile = { college: next.college, whatsapp: next.whatsapp || "" };
      return true;
    } catch { return false; }
  }

  function makeLink(name, subtitle, href, emoji) {
    const link = document.createElement("a");
    link.className = "quick-link";
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const symbol = document.createElement("span");
    symbol.className = "quick-emoji";
    symbol.setAttribute("aria-hidden","true");
    symbol.textContent = emoji;
    const strong = document.createElement("strong");
    strong.textContent = name;
    const small = document.createElement("small");
    small.textContent = subtitle;
    const arrow = document.createElement("span");
    arrow.className = "quick-arr";
    arrow.setAttribute("aria-hidden","true");
    arrow.textContent = "↗";
    link.append(symbol,strong,small,arrow);
    return link;
  }

  function emptyMessage(message) {
    const el = document.createElement("p");
    el.className = "dd-campus-empty";
    el.textContent = message;
    return el;
  }

  function render() {
    const campus = profile && campuses[profile.college] || null;
    const signedIn = Boolean(activeUid);
    const chosen = Boolean(campus);

    title.textContent = chosen ? campus.name : "Choose your campus";
    description.textContent = !signedIn
      ? "Sign in with Google to personalize campus links and save an assignment-group shortcut."
      : chosen ? "Your campus links and study essentials, all in one place."
      : "Pick Mirai, Stride or Jagannath University to see the right student resources.";
    heading.textContent = chosen ? campus.short + " student links" : "Your student hub";
    navLabel.textContent = chosen ? campus.nav : "Campus Hub";
    heroLabel.textContent = chosen ? campus.nav : "Campus Hub";

    headerBtn.hidden = !signedIn;
    headerBtn.textContent = chosen ? campus.short + " ▾" : "Choose campus";
    headerBtn.title = chosen ? "Change your college" : "Choose your college";
    changeBtn.textContent = !signedIn ? "Sign in to choose" : chosen ? "Change college" : "Choose college";

    quickLinks.replaceChildren();
    if (!chosen) {
      quickLinks.append(emptyMessage(signedIn
        ? "Your university hasn't been selected yet. Choose a college to view its hub."
        : "Sign in and select your college to see its hub here."));
    } else if (campus.links.length) {
      campus.links.forEach(link => quickLinks.append(makeLink(...link)));
    } else {
      quickLinks.append(emptyMessage(
        "Add your class WhatsApp assignment-group link below. No university student-portal link has been configured for Jagannath."
      ));
    }

    groupCard.hidden = !chosen;
    if (!chosen) return;
    groupIntro.textContent = profile.college === "jagannath"
      ? "Where are your assignments announced? Paste your Jagannath class WhatsApp group invite to keep it one click away."
      : "Save the WhatsApp group where your class receives assignment announcements. This is only a personal shortcut.";
    groupInput.value = profile.whatsapp || "";
    groupStatus.textContent = "";
    groupLink.hidden = !profile.whatsapp;
    groupLink.href = profile.whatsapp || "#";
    groupRemove.hidden = !profile.whatsapp;
  }

  function openChooser() {
    if (!activeUid) {
      accountBtn.click();
      return;
    }
    modalError.textContent = "";
    form.reset();
    if (profile?.college) {
      const radio = form.querySelector('input[name="ddCollege"][value="' + profile.college + '"]');
      if (radio) radio.checked = true;
    }
    modalGroup.value = profile?.whatsapp || "";
    updateModalHint();
    if (!dialog.open) dialog.showModal();
  }

  function updateModalHint() {
    const chosen = form.querySelector('input[name="ddCollege"]:checked')?.value;
    modalHint.textContent = chosen === "jagannath"
      ? "Jagannath: add the class WhatsApp invite where assignments are announced (optional; you can add it later)."
      : "Optional: save your class WhatsApp assignment-group invite. You can add it later.";
  }

  function switchAuth(event) {
    const detail = event.detail || {};
    const uid = detail.signedIn && typeof detail.uid === "string" && detail.uid.trim() ? detail.uid : null;
    const switched = uid !== activeUid;
    activeUid = uid;
    profile = uid ? readProfile(uid) : null;
    if (!uid && dialog.open) dialog.close();
    render();
    if (switched && uid && !profile) {
      // Wait until auth and page state updates complete before opening onboarding.
      queueMicrotask(() => {
        if (activeUid === uid && !profile && !dialog.open) openChooser();
      });
    }
  }

  changeBtn.addEventListener("click",openChooser);
  headerBtn.addEventListener("click",openChooser);
  form.addEventListener("change",event => {
    if (event.target.name === "ddCollege") {
      // Never carry a WhatsApp invitation across different colleges.
      const selected = event.target.value;
      modalGroup.value = selected === profile?.college ? (profile.whatsapp || "") : "";
      updateModalHint();
    }
  });
  $("ddCampusLater").addEventListener("click",() => dialog.close());
  $("ddCampusClose").addEventListener("click",() => dialog.close());

  form.addEventListener("submit",event => {
    event.preventDefault();
    modalError.textContent = "";
    const college = form.querySelector('input[name="ddCollege"]:checked')?.value;
    if (!college || !Object.hasOwn(campuses,college)) {
      modalError.textContent = "Please select your college.";
      return;
    }
    const group = safeGroupLink(modalGroup.value);
    if (group === null) {
      modalError.textContent = "Use a WhatsApp group invite beginning with https://chat.whatsapp.com/ or leave it blank.";
      modalGroup.focus();
      return;
    }
    // Moving to a different college must not carry a former college's invite.
    const saved = saveProfile({ college, whatsapp: group });
    if (!saved) {
      modalError.textContent = "Couldn't save your preference in this browser. Check storage permissions.";
      return;
    }
    dialog.close();
    render();
  });

  groupForm.addEventListener("submit",event => {
    event.preventDefault();
    if (!profile) return;
    const url = safeGroupLink(groupInput.value);
    if (url === null || !url) {
      groupStatus.textContent = "Enter a valid invite link starting with https://chat.whatsapp.com/";
      return;
    }
    if (!saveProfile({ ...profile, whatsapp:url })) {
      groupStatus.textContent = "Could not save the group shortcut on this device.";
      return;
    }
    render();
    groupStatus.textContent = "WhatsApp group shortcut saved on this device.";
  });
  groupRemove.addEventListener("click",() => {
    if (!profile) return;
    if (!saveProfile({ ...profile, whatsapp:"" })) {
      groupStatus.textContent = "Could not remove this group link from browser storage.";
      return;
    }
    render();
    groupStatus.textContent = "WhatsApp group shortcut removed.";
  });

  document.addEventListener("deadlinedesk:auth-change",switchAuth);
  render();

  window.DeadlineDeskCampus = {
    getSelection: () => profile ? { college:profile.college, name:campuses[profile.college].name } : null,
    validateGroupLink: safeGroupLink
  };
})();
