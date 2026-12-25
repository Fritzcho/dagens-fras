(() => {
  const PHRASES = Array.isArray(window.SWEDISH_PHRASES) ? window.SWEDISH_PHRASES : [];
  const STORAGE_KEYS = {
    favorites: "dagensmening.favorites.v1",
    theme: "dagensfras.theme.v1",
    streak: "dagensfras.streak.v1"
  };

  // Fixed anchor date so sentence rotation stays predictable and consistent worldwide
  const EPOCH_YEAR = 2026;
  const EPOCH_MONTH = 0; // January
  const EPOCH_DAY = 1;

  const state = {
    dayOffset: 0, // 0 = today, -1 = yesterday, etc.
    activePhraseIndex: 0,
    isRandomView: false,
    favorites: loadJson(STORAGE_KEYS.favorites, []),
    drawerMode: "archive", // "archive" | "favorites"
    drawerFilter: "All",
    drawerSearch: "",
    swedishVoice: null,
    voicesLoaded: false,
    activeSpeakTarget: null
  };

  // DOM References
  const el = {
    themeColorMeta: document.getElementById("themeColorMeta"),
    brandHomeLink: document.getElementById("brandHomeLink"),
    openLibraryBtn: document.getElementById("openLibraryBtn"),
    openFavoritesBtn: document.getElementById("openFavoritesBtn"),
    favCountBadge: document.getElementById("favCountBadge"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),

    dayLabel: document.getElementById("dayLabel"),
    displayDate: document.getElementById("displayDate"),
    phraseCategory: document.getElementById("phraseCategory"),
    streakBadge: document.getElementById("streakBadge"),

    phraseCard: document.getElementById("phraseCard"),
    phraseIndex: document.getElementById("phraseIndex"),
    copyPhraseBtn: document.getElementById("copyPhraseBtn"),
    favoriteBtn: document.getElementById("favoriteBtn"),
    swedishPhrase: document.getElementById("swedishPhrase"),
    phoneticGuide: document.getElementById("phoneticGuide"),
    englishTranslation: document.getElementById("englishTranslation"),

    listenNormalBtn: document.getElementById("listenNormalBtn"),
    listenSlowBtn: document.getElementById("listenSlowBtn"),
    speechNotice: document.getElementById("speechNotice"),

    listenExampleBtn: document.getElementById("listenExampleBtn"),
    exampleSv: document.getElementById("exampleSv"),
    exampleEn: document.getElementById("exampleEn"),
    literalRow: document.getElementById("literalRow"),
    literalText: document.getElementById("literalText"),
    phraseNote: document.getElementById("phraseNote"),

    prevDayBtn: document.getElementById("prevDayBtn"),
    nextDayBtn: document.getElementById("nextDayBtn"),
    todayBtn: document.getElementById("todayBtn"),
    randomPhraseBtn: document.getElementById("randomPhraseBtn"),
    voiceMeta: document.getElementById("voiceMeta"),

    drawerBackdrop: document.getElementById("drawerBackdrop"),
    phraseDrawer: document.getElementById("phraseDrawer"),
    drawerTitle: document.getElementById("drawerTitle"),
    drawerSubtitle: document.getElementById("drawerSubtitle"),
    closeDrawerBtn: document.getElementById("closeDrawerBtn"),
    drawerSearchWrap: document.getElementById("drawerSearchWrap"),
    drawerSearchInput: document.getElementById("drawerSearchInput"),
    filterTabs: document.getElementById("filterTabs"),
    drawerList: document.getElementById("drawerList"),

    toast: document.getElementById("toast")
  };

  let toastTimer = null;

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota or private mode failures
    }
  }

  // Date & Deterministic Daily Sentence Rotation
  function getLocalDateWithOffset(offsetDays = 0) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  }

  function getDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function getDayNumber(date) {
    const utcCurrent = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    const utcEpoch = Date.UTC(EPOCH_YEAR, EPOCH_MONTH, EPOCH_DAY);
    return Math.floor((utcCurrent - utcEpoch) / 86400000);
  }

  function getPhraseIndexForDate(date) {
    if (!PHRASES.length) return 0;
    const dayNum = getDayNumber(date);
    return ((dayNum % PHRASES.length) + PHRASES.length) % PHRASES.length;
  }

  function formatDisplayDate(date) {
    return date.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric"
    });
  }

  // Daily Visit Streak
  function updateStreak() {
    const todayKey = getDateKey(getLocalDateWithOffset(0));
    const yesterdayKey = getDateKey(getLocalDateWithOffset(-1));
    const saved = loadJson(STORAGE_KEYS.streak, { lastDate: null, count: 0 });

    let count = saved.count || 0;
    if (saved.lastDate === todayKey) {
      // Already counted today
    } else if (saved.lastDate === yesterdayKey) {
      count += 1;
      saveJson(STORAGE_KEYS.streak, { lastDate: todayKey, count });
    } else {
      count = 1;
      saveJson(STORAGE_KEYS.streak, { lastDate: todayKey, count });
    }

    if (count >= 2) {
      el.streakBadge.textContent = `${count}-day streak`;
      el.streakBadge.hidden = false;
    } else {
      el.streakBadge.hidden = true;
    }
  }

  // Theme
  function initTheme() {
    const saved = loadJson(STORAGE_KEYS.theme, null);
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme(saved || (prefersDark ? "dark" : "light"));
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    el.themeColorMeta.setAttribute("content", theme === "dark" ? "#13191e" : "#FAF7F2");
    saveJson(STORAGE_KEYS.theme, theme);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    applyTheme(current === "dark" ? "light" : "dark");
  }

  // Speech Synthesis (Swedish Pronunciation)
  function pickSwedishVoice() {
    if (!("speechSynthesis" in window)) {
      el.voiceMeta.textContent = "Speech audio is not supported in this browser.";
      return null;
    }

    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;

    state.voicesLoaded = true;

    const svVoices = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith("sv"));
    if (!svVoices.length) {
      state.swedishVoice = null;
      el.voiceMeta.textContent = "Using browser Swedish pronunciation fallback.";
      return null;
    }

    // Prefer natural/enhanced Swedish voices when available
    const preferredOrder = [
      (v) => /sv[-_]se/i.test(v.lang) && /(alva|astrid|klara|oskar|google|natural|enhanced|premium)/i.test(v.name),
      (v) => /sv[-_]se/i.test(v.lang) && !v.localService,
      (v) => /sv[-_]se/i.test(v.lang),
      (v) => v.lang.toLowerCase().startsWith("sv")
    ];

    for (const matcher of preferredOrder) {
      const match = svVoices.find(matcher);
      if (match) {
        state.swedishVoice = match;
        break;
      }
    }

    if (!state.swedishVoice) {
      state.swedishVoice = svVoices[0];
    }

    const cleanName = state.swedishVoice.name.replace(/\(.*?\)/g, "").trim();
    el.voiceMeta.textContent = `Voice: ${cleanName} (${state.swedishVoice.lang})`;
    return state.swedishVoice;
  }

  function clearSpeakingIndicators() {
    el.listenNormalBtn.classList.remove("is-speaking");
    el.listenSlowBtn.classList.remove("is-speaking");
    el.listenExampleBtn.classList.remove("is-speaking");
    state.activeSpeakTarget = null;
  }

  function speakSwedish(text, rate = 0.96, targetBtn = null) {
    if (!text) return;

    if (!("speechSynthesis" in window)) {
      el.speechNotice.textContent = "Audio playback isn't supported in this browser. Try Safari, Chrome, or Edge.";
      el.speechNotice.hidden = false;
      return;
    }

    el.speechNotice.hidden = true;
    const synth = window.speechSynthesis;

    // Clicking the active button stops playback
    if (synth.speaking && state.activeSpeakTarget === targetBtn && targetBtn !== null) {
      synth.cancel();
      clearSpeakingIndicators();
      return;
    }

    synth.cancel();
    clearSpeakingIndicators();

    if (!state.swedishVoice) {
      pickSwedishVoice();
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = state.swedishVoice ? state.swedishVoice.lang : "sv-SE";
    if (state.swedishVoice) {
      utterance.voice = state.swedishVoice;
    }
    utterance.rate = rate;
    utterance.pitch = 1;

    utterance.onstart = () => {
      if (targetBtn) {
        targetBtn.classList.add("is-speaking");
        state.activeSpeakTarget = targetBtn;
      }
    };

    utterance.onend = () => {
      clearSpeakingIndicators();
    };

    utterance.onerror = (event) => {
      clearSpeakingIndicators();
      if (event.error !== "interrupted" && event.error !== "canceled") {
        el.speechNotice.textContent =
          "Could not play Swedish audio on this device. Check that your sound is on and try again.";
        el.speechNotice.hidden = false;
      }
    };

    synth.speak(utterance);

    // Hint if browser loaded voices and has no Swedish voice installed
    if (state.voicesLoaded && !state.swedishVoice) {
      el.speechNotice.textContent =
        "No dedicated Swedish voice was found on this device — your browser is using its default voice.";
      el.speechNotice.hidden = false;
    }
  }

  // Rendering
  function updateFavUI() {
    const phrase = PHRASES[state.activePhraseIndex];
    const isFav = phrase ? state.favorites.includes(phrase.swedish) : false;

    el.favoriteBtn.classList.toggle("is-active", isFav);
    el.favoriteBtn.setAttribute("aria-pressed", String(isFav));
    el.favoriteBtn.setAttribute("title", isFav ? "Remove from saved sentences" : "Save sentence");

    const count = state.favorites.length;
    el.favCountBadge.textContent = String(count);
    el.favCountBadge.hidden = count === 0;
  }

  function renderCurrentPhrase({ animate = false } = {}) {
    if (!PHRASES.length) return;

    const performUpdate = () => {
      const phrase = PHRASES[state.activePhraseIndex];
      const viewDate = getLocalDateWithOffset(state.dayOffset);

      if (state.isRandomView) {
        el.dayLabel.textContent = "Random pick";
        el.displayDate.textContent = "From the archive";
      } else if (state.dayOffset === 0) {
        el.dayLabel.textContent = "Today";
        el.displayDate.textContent = formatDisplayDate(viewDate);
      } else if (state.dayOffset === -1) {
        el.dayLabel.textContent = "Yesterday";
        el.displayDate.textContent = formatDisplayDate(viewDate);
      } else {
        el.dayLabel.textContent = `${Math.abs(state.dayOffset)} days ago`;
        el.displayDate.textContent = formatDisplayDate(viewDate);
      }

      el.displayDate.dateTime = getDateKey(viewDate);
      el.phraseCategory.textContent = phrase.category;
      el.phraseIndex.textContent = `No. ${String(state.activePhraseIndex + 1).padStart(2, "0")}`;

      el.swedishPhrase.textContent = phrase.swedish;
      if (phrase.phonetic) {
        el.phoneticGuide.textContent = phrase.phonetic;
        el.phoneticGuide.hidden = false;
      } else {
        el.phoneticGuide.hidden = true;
      }
      el.englishTranslation.textContent = phrase.english;

      el.exampleSv.textContent = phrase.exampleSv || "";
      el.exampleEn.textContent = phrase.exampleEn || "";

      if (phrase.literal) {
        el.literalText.textContent = `“${phrase.literal}”`;
        el.literalRow.hidden = false;
      } else {
        el.literalRow.hidden = true;
      }

      el.phraseNote.textContent = phrase.note || "";

      // Don't spoil future days via Next button
      el.nextDayBtn.disabled = !state.isRandomView && state.dayOffset >= 0;
      el.todayBtn.hidden = !state.isRandomView && state.dayOffset === 0;

      // Update speech notice visibility on sentence switch
      el.speechNotice.hidden = true;
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      clearSpeakingIndicators();

      updateFavUI();
    };

    if (animate) {
      el.phraseCard.classList.add("is-switching");
      window.setTimeout(() => {
        performUpdate();
        el.phraseCard.classList.remove("is-switching");
      }, 150);
    } else {
      performUpdate();
    }
  }

  function showDay(offset) {
    state.isRandomView = false;
    state.dayOffset = Math.min(0, offset);
    state.activePhraseIndex = getPhraseIndexForDate(getLocalDateWithOffset(state.dayOffset));
    renderCurrentPhrase({ animate: true });
  }

  function showRandomPhrase() {
    if (PHRASES.length <= 1) return;
    let nextIdx = state.activePhraseIndex;
    while (nextIdx === state.activePhraseIndex) {
      nextIdx = Math.floor(Math.random() * PHRASES.length);
    }
    state.isRandomView = true;
    state.activePhraseIndex = nextIdx;
    renderCurrentPhrase({ animate: true });
  }

  function toggleFavorite() {
    const phrase = PHRASES[state.activePhraseIndex];
    if (!phrase) return;

    const idx = state.favorites.indexOf(phrase.swedish);
    if (idx === -1) {
      state.favorites.push(phrase.swedish);
      showToast("Saved to your sentences");
    } else {
      state.favorites.splice(idx, 1);
      showToast("Removed from saved sentences");
    }

    saveJson(STORAGE_KEYS.favorites, state.favorites);
    updateFavUI();

    if (!el.phraseDrawer.hidden && state.drawerMode === "favorites") {
      renderDrawerList();
    }
  }

  async function copyCurrentPhrase() {
    const phrase = PHRASES[state.activePhraseIndex];
    if (!phrase) return;

    const text = `${phrase.swedish}\n${phrase.english}`;
    try {
      await navigator.clipboard.writeText(text);
      showToast("Copied sentence");
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand("copy");
        showToast("Copied sentence");
      } catch {
        showToast("Could not copy sentence");
      }
      document.body.removeChild(textarea);
    }
  }

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.hidden = false;
    requestAnimationFrame(() => {
      el.toast.classList.add("is-visible");
    });

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.remove("is-visible");
      setTimeout(() => {
        el.toast.hidden = true;
      }, 220);
    }, 2200);
  }

  // Drawer (Archive & Favorites)
  function getCategories() {
    const set = new Set(["All"]);
    PHRASES.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }

  function renderFilterTabs() {
    el.filterTabs.innerHTML = "";
    getCategories().forEach((cat) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "filter-tab" + (state.drawerFilter === cat ? " is-active" : "");
      btn.textContent = cat;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(state.drawerFilter === cat));
      btn.addEventListener("click", () => {
        state.drawerFilter = cat;
        renderFilterTabs();
        renderDrawerList();
      });
      el.filterTabs.appendChild(btn);
    });
  }

  function renderDrawerList() {
    const query = state.drawerSearch.trim().toLowerCase();
    const isFavMode = state.drawerMode === "favorites";

    const items = PHRASES.map((phrase, index) => ({ phrase, index })).filter(({ phrase }) => {
      if (isFavMode && !state.favorites.includes(phrase.swedish)) {
        return false;
      }
      if (!isFavMode && state.drawerFilter !== "All" && phrase.category !== state.drawerFilter) {
        return false;
      }
      if (query) {
        const hay = `${phrase.swedish} ${phrase.english} ${phrase.category} ${phrase.note || ""}`.toLowerCase();
        return hay.includes(query);
      }
      return true;
    });

    el.drawerList.innerHTML = "";

    if (!items.length) {
      const empty = document.createElement("li");
      empty.className = "drawer-empty";
      empty.textContent = isFavMode
        ? "No saved sentences yet. Tap the heart on any sentence you want to keep!"
        : "No sentences match your search.";
      el.drawerList.appendChild(empty);
      return;
    }

    items.forEach(({ phrase, index }) => {
      const li = document.createElement("li");
      li.className = "drawer-item";

      const textWrap = document.createElement("div");
      textWrap.className = "drawer-item-text";

      const sv = document.createElement("p");
      sv.className = "drawer-item-sv";
      sv.setAttribute("lang", "sv");
      sv.textContent = phrase.swedish;

      const en = document.createElement("p");
      en.className = "drawer-item-en";
      en.textContent = phrase.english;

      const meta = document.createElement("span");
      meta.className = "drawer-item-meta";
      meta.textContent = `No. ${String(index + 1).padStart(2, "0")} · ${phrase.category}`;

      textWrap.append(sv, en, meta);

      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "drawer-play-btn";
      playBtn.setAttribute("aria-label", `Listen to ${phrase.swedish}`);
      playBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>`;
      playBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        speakSwedish(phrase.swedish, 0.96, null);
      });

      li.addEventListener("click", () => {
        const todayIdx = getPhraseIndexForDate(getLocalDateWithOffset(0));
        state.isRandomView = index !== todayIdx;
        if (index === todayIdx) {
          state.dayOffset = 0;
        }
        state.activePhraseIndex = index;
        renderCurrentPhrase({ animate: true });
        closeDrawer();
      });

      li.append(textWrap, playBtn);
      el.drawerList.appendChild(li);
    });
  }

  function openDrawer(mode) {
    state.drawerMode = mode;
    state.drawerSearch = "";
    el.drawerSearchInput.value = "";

    if (mode === "favorites") {
      el.drawerTitle.textContent = "Saved Sentences";
      el.drawerSubtitle.textContent =
        state.favorites.length === 1
          ? "1 sentence saved on this device"
          : `${state.favorites.length} sentences saved on this device`;
      el.filterTabs.hidden = true;
    } else {
      el.drawerTitle.textContent = "Sentence Archive";
      el.drawerSubtitle.textContent = `${PHRASES.length} casual day-to-day Swedish sentences`;
      el.filterTabs.hidden = false;
      renderFilterTabs();
    }

    renderDrawerList();

    el.drawerBackdrop.hidden = false;
    el.phraseDrawer.hidden = false;
    requestAnimationFrame(() => {
      el.drawerBackdrop.classList.add("is-open");
      el.phraseDrawer.classList.add("is-open");
    });
    document.body.style.overflow = "hidden";
  }

  function closeDrawer() {
    el.drawerBackdrop.classList.remove("is-open");
    el.phraseDrawer.classList.remove("is-open");
    document.body.style.overflow = "";
    window.setTimeout(() => {
      el.drawerBackdrop.hidden = true;
      el.phraseDrawer.hidden = true;
    }, 260);
  }

  // Event Binding
  function bindEvents() {
    el.themeToggleBtn.addEventListener("click", toggleTheme);

    el.brandHomeLink.addEventListener("click", (e) => {
      e.preventDefault();
      showDay(0);
    });

    el.listenNormalBtn.addEventListener("click", () => {
      const phrase = PHRASES[state.activePhraseIndex];
      speakSwedish(phrase.swedish, 0.96, el.listenNormalBtn);
    });

    el.listenSlowBtn.addEventListener("click", () => {
      const phrase = PHRASES[state.activePhraseIndex];
      speakSwedish(phrase.swedish, 0.68, el.listenSlowBtn);
    });

    el.listenExampleBtn.addEventListener("click", () => {
      const phrase = PHRASES[state.activePhraseIndex];
      speakSwedish(phrase.exampleSv, 0.94, el.listenExampleBtn);
    });

    el.favoriteBtn.addEventListener("click", toggleFavorite);
    el.copyPhraseBtn.addEventListener("click", copyCurrentPhrase);

    el.prevDayBtn.addEventListener("click", () => showDay(state.dayOffset - 1));
    el.nextDayBtn.addEventListener("click", () => {
      if (state.isRandomView) {
        showDay(0);
      } else if (state.dayOffset < 0) {
        showDay(state.dayOffset + 1);
      }
    });
    el.todayBtn.addEventListener("click", () => showDay(0));
    el.randomPhraseBtn.addEventListener("click", showRandomPhrase);

    el.openLibraryBtn.addEventListener("click", () => openDrawer("archive"));
    el.openFavoritesBtn.addEventListener("click", () => openDrawer("favorites"));
    el.closeDrawerBtn.addEventListener("click", closeDrawer);
    el.drawerBackdrop.addEventListener("click", closeDrawer);

    el.drawerSearchInput.addEventListener("input", (e) => {
      state.drawerSearch = e.target.value;
      renderDrawerList();
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      const tag = document.activeElement ? document.activeElement.tagName : "";
      if (tag === "INPUT" || tag === "TEXTAREA") {
        if (e.key === "Escape") closeDrawer();
        return;
      }

      if (e.key === "Escape" && !el.phraseDrawer.hidden) {
        closeDrawer();
        return;
      }

      if (!el.phraseDrawer.hidden) return;

      if (e.code === "Space" && tag !== "BUTTON" && tag !== "A") {
        e.preventDefault();
        const phrase = PHRASES[state.activePhraseIndex];
        speakSwedish(phrase.swedish, 0.96, el.listenNormalBtn);
      } else if (e.key === "ArrowLeft") {
        showDay(state.dayOffset - 1);
      } else if (e.key === "ArrowRight" && (state.isRandomView || state.dayOffset < 0)) {
        showDay(state.isRandomView ? 0 : state.dayOffset + 1);
      }
    });

    // Load voices asynchronously in Chrome/Safari
    if ("speechSynthesis" in window) {
      pickSwedishVoice();
      if ("onvoiceschanged" in window.speechSynthesis) {
        window.speechSynthesis.onvoiceschanged = pickSwedishVoice;
      }
    }
  }

  // Initialize
  function init() {
    initTheme();
    updateStreak();
    state.activePhraseIndex = getPhraseIndexForDate(getLocalDateWithOffset(0));
    renderCurrentPhrase();
    bindEvents();
  }

  init();
})();
