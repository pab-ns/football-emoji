/**
 * index20.js  (updated from index16_claude.js)
 * ─────────────────────────────────────────────────────────────
 * Desktop : click a card → updates col-2 sidebar
 * Mobile  : tap a card   → opens modal
 * Hover   : only dims the emoji, to show the card is clickable
 * Language: two clickable labels (Spanish / English). Click one to switch.
 *
 * Speed: the grid draws instantly from a copy saved in the browser,
 * then the sheet is re-read in the background and the grid refreshes
 * only if something changed. Photos load only when a player is opened.
 *
 * CSV HEADERS (header row required, order doesn't matter):
 *   nickname | nickname_eng | emoji | name | country | position |
 *   years_active | desc | desc_eng | img
 * ─────────────────────────────────────────────────────────────
 */

// Published CSV of the tab.
// In Sheets: File → Share → Publish to web → pick that tab → CSV → copy link.
// It should look like: .../pub?gid=1108441569&single=true&output=csv
const CSV_URL =
"https://docs.google.com/spreadsheets/d/e/2PACX-1vR_9fjUG6GZtDOIcaSsNzG3e-ikSouoNptWZ5myeL15o4Oh7wfBVGNwJLpy5C3hyDFma71yVu9y5Bur/pub?gid=1108441569&single=true&output=csv";
  // "https://docs.google.com/spreadsheets/d/e/2PACX-1vR_9fjUG6GZtDOIcaSsNzG3e-ikSouoNptWZ5myeL15o4Oh7wfBVGNwJLpy5C3hyDFma71yVu9y5Bur/pub?gid=1047054854&single=true&output=csv";
// ☝️ Replace with your published Google Sheet CSV URL

// The columns the site uses. Everything else in the sheet is ignored (faster).
const COLUMNS = [
  "nickname", "nickname_eng", "emoji", "name", "country",
  "position", "position_eng", "years_active", "desc", "desc_eng", "img",
];

// Saved copy of the sheet in the browser. Tied to the CSV link, so pointing
// CSV_URL at another tab drops the old copy automatically.
const CACHE_KEY = "emojidb:players:" + CSV_URL.slice(-60);

// Backup texts, used only if i18n.js has no "loading" / "error" entry
const FALLBACK_TEXT = {
  es: { loading: "Cargando…", error: "No se pudieron cargar los jugadores. Recarga la página." },
  en: { loading: "Loading…",  error: "Couldn't load the players. Please reload the page." },
};

// ── State ─────────────────────────────────────────────────────
let players       = [];
//let currentLang   = localStorage.getItem("lang") === "en" ? "en" : "es";
let currentLang = localStorage.getItem("lang") === "es" ? "es" : "en";
let sidebarPlayer = null; // player currently shown in the sidebar
let modalPlayer   = null; // player currently shown in the modal
let statusKind    = null; // "loading" | "error" | null (message shown in the grid)
const searchText  = new Map(); // player → lowercase, accent-free text to search

// ── Breakpoint helper ─────────────────────────────────────────
const isMobile = () => window.innerWidth < 768;

// ── Field helpers (language-aware) ────────────────────────────
const val = (v, fallback = "—") => (v ?? "").trim() || fallback;
const strip = (s) =>
  String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); // "Rubén" matches "ruben"

// English columns fall back to Spanish if a cell is empty
const nicknameOf = (p) =>
  currentLang === "en" ? val(p.nickname_eng, val(p.nickname)) : val(p.nickname);
const descOf = (p) =>
  currentLang === "en" ? val(p.desc_eng, val(p.desc, "")) : val(p.desc, "");
const posOf = (p) =>
  currentLang === "en" ? val(p.position_eng, val(p.position, "")) : val(p.position, "");

// A UI text from i18n.js (falls back to the backup above)
const uiText = (key) =>
  (typeof TRANSLATIONS !== "undefined" && TRANSLATIONS[currentLang] && TRANSLATIONS[currentLang][key]) ||
  (FALLBACK_TEXT[currentLang] && FALLBACK_TEXT[currentLang][key]) || "";

// ── DOM refs ──────────────────────────────────────────────────
const grid       = document.getElementById("player_info");

// ── Language buttons ──────────────────────────────────────────
// Best: give each label a data-lang attribute in the HTML:
//   <span data-lang="es">Spanish</span>   <span data-lang="en">English</span>
// If they have no data-lang, the script finds them by their text
// ("Spanish"/"Español", "English"/"Inglés") so the page still works.
const langButtons = (() => {
  let found = Array.from(document.querySelectorAll("[data-lang]"));
  if (!found.length) {
    const wanted = { spanish: "es", "español": "es", espanol: "es", english: "en", "inglés": "en", ingles: "en" };
    document.querySelectorAll("span, button, a, div").forEach((el) => {
      if (el.children.length) return; // only elements that hold plain text
      const code = wanted[el.textContent.trim().toLowerCase()];
      if (code) { el.dataset.lang = code; found.push(el); }
    });
  }
  return found;
})();

// Look of the selected / unselected language label (Tailwind classes)
const LANG_ACTIVE   = ["bg-blue-400", "text-white"];
const LANG_INACTIVE = ["text-blue-400"];

function updateLangButtons(lang) {
  langButtons.forEach((btn) => {
    const on = btn.dataset.lang === lang;
    btn.classList.remove(...(on ? LANG_INACTIVE : LANG_ACTIVE));
    btn.classList.add(...(on ? LANG_ACTIVE : LANG_INACTIVE));
    btn.setAttribute("aria-pressed", String(on));
  });
}
const searchInput = document.getElementById("player_search");
const clearBtn    = document.getElementById("search_clear");

const sidebar = {
  nick:    document.getElementById("sidebar-nickname"),
  img:     document.getElementById("sidebar-img"),
  name:    document.getElementById("sidebar-name"),
  pos:     document.getElementById("sidebar-position"),
  country: document.getElementById("sidebar-country"),
  active:  document.getElementById("sidebar-active"),
  desc:    document.getElementById("sidebar-desc"),
};

const modal = document.getElementById("modal");
const modalEls = {
  nick:    document.getElementById("modal-nickname"),
  img:     document.getElementById("modal-img"),
  name:    document.getElementById("modal-name"),
  pos:     document.getElementById("modal-position"),
  country: document.getElementById("modal-country"),
  active:  document.getElementById("modal-active"),
  desc:    document.getElementById("modal-desc"),
};

// ── Hover cue ─────────────────────────────────────────────────
// Card layout (emoji above nickname) and the hover cue (devices with a mouse).
// The number of columns still comes from your Tailwind classes on #player_info.
(function injectStyles() {
  const el = document.createElement("style");
  el.id = "emojidb-css";
  el.textContent = `
    /* Inside each card: emoji on top, nickname centred underneath */
    .player-card { cursor: pointer; display: flex; flex-direction: column; align-items: center;
                   justify-content: flex-start; width: 100%; min-width: 0; text-align: center; }
    .player-card .player_nickname { display: block; max-width: 100%; text-align: center;
                                    line-height: 1.25; overflow-wrap: anywhere; }
    .player-card .player_emoji { transition: opacity 150ms ease; }
    @media (hover: hover) { .player-card:hover .player_emoji { opacity: .25; } }
  `;
  document.head.appendChild(el);
})();

// ── Accent colour: a different one on each page load ─────────
// Replaces everything that uses Tailwind's blue-400 (text, background, border).
// Add, remove or change colours here (any CSS colour works).
const ACCENT_COLORS = [
  "#60a5fa", // blue-400 (original)
  "#a855f7", // purple-500
  "#ec4899", // pink-500
  "#f43f5e", // rose-500
  "#f97316", // orange-500
  "#10b981", // emerald-500
  "#14b8a6", // teal-500
  "#6366f1", // indigo-500
];

(function randomAccent() {
  let last = -1;
  try { last = Number(localStorage.getItem("accentIndex")); } catch (e) {}
  let i;
  do { i = Math.floor(Math.random() * ACCENT_COLORS.length); }
  while (ACCENT_COLORS.length > 1 && i === last); // never the same colour twice in a row
  try { localStorage.setItem("accentIndex", String(i)); } catch (e) {}

  const el = document.createElement("style");
  el.id = "emojidb-accent";
  el.textContent = `
    :root { --accent: ${ACCENT_COLORS[i]}; }
    .text-blue-400   { color: var(--accent) !important; }
    .bg-blue-400     { background-color: var(--accent) !important; }
    .border-blue-400 { border-color: var(--accent) !important; }
  `;
  document.head.appendChild(el);
})();

// ── Sidebar before a player is chosen (desktop only) ─────────
// Instead of dashes and the avatar picture, show a big emoji that is
// different on each page load. It disappears when a player is clicked.
// Add, remove or change emojis in this list.
const SIDEBAR_EMOJIS = ["⚽", "🥅", "🏟️"];

const sidebarEmoji = document.createElement("div");
sidebarEmoji.id = "sidebar-emoji";
sidebarEmoji.setAttribute("aria-hidden", "true");
Object.assign(sidebarEmoji.style, { fontSize: "6rem", lineHeight: "1", textAlign: "center", margin: "1.5rem auto" });
let sidebarEmpty = false;

// The avatar picture, plus its round border if that border is a wrapper around it
const avatarBox = (() => {
  const img = sidebar.img;
  if (!img) return null;
  const p = img.parentElement;
  const onlyAvatar = p && p.children.length === 1 && !p.contains(sidebar.nick) && !p.contains(sidebar.desc);
  return onlyAvatar ? p : img;
})();

function showSidebarEmpty() {
  if (isMobile() || !avatarBox) return;

  // Remove the dashes ("—" or "-") that sit in the empty sidebar
  [sidebar.nick, sidebar.name, sidebar.pos, sidebar.country, sidebar.active].forEach((el) => {
    if (el && /^[\s\u2014\u2013-]*$/.test(el.textContent)) el.textContent = "";
  });

  // A different emoji each load (never the same one twice in a row)
  let last = -1;
  try { last = Number(localStorage.getItem("sidebarEmojiIndex")); } catch (e) {}
  let i;
  do { i = Math.floor(Math.random() * SIDEBAR_EMOJIS.length); }
  while (SIDEBAR_EMOJIS.length > 1 && i === last);
  try { localStorage.setItem("sidebarEmojiIndex", String(i)); } catch (e) {}

  sidebarEmoji.textContent = SIDEBAR_EMOJIS[i];
  avatarBox.style.display = "none";
  avatarBox.parentNode.insertBefore(sidebarEmoji, avatarBox);
  sidebarEmpty = true;
}

function hideSidebarEmpty() {
  if (!sidebarEmpty) return;
  sidebarEmoji.remove();
  avatarBox.style.display = "";
  sidebarEmpty = false;
}

// ── Language ──────────────────────────────────────────────────
function applyLanguage(lang) {
  currentLang = lang;
  localStorage.setItem("lang", lang);
  document.documentElement.lang = lang;
  updateLangButtons(lang);

  // A missing key is skipped, so the page never shows "undefined"
  const t = (typeof TRANSLATIONS !== "undefined" && TRANSLATIONS[lang]) || {};

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    if (t[el.dataset.i18n] !== undefined) el.textContent = t[el.dataset.i18n];
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    if (t[el.dataset.i18nPlaceholder] !== undefined) el.placeholder = t[el.dataset.i18nPlaceholder];
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    if (t[el.dataset.i18nAria] !== undefined) el.setAttribute("aria-label", t[el.dataset.i18nAria]);
  });

  // "Loading…" / error message in the grid follows the language too
  showStatus(statusKind);

  // Re-render player text in the new language
  if (players.length) renderGrid();
  if (sidebarPlayer) fillProfile(sidebar, sidebarPlayer);
  if (modalPlayer)   fillProfile(modalEls, modalPlayer);
}

langButtons.forEach((btn) => {
  btn.style.cursor = "pointer";
  btn.setAttribute("role", "button");
  btn.tabIndex = 0;
  btn.addEventListener("click", () => applyLanguage(btn.dataset.lang));
  btn.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); applyLanguage(btn.dataset.lang); }
  });
});

// Message inside the grid ("Loading…" or an error), in the current language.
// It replaces anything already in the grid, such as a fixed "Cargando" in the HTML.
function showStatus(kind) {
  statusKind = kind;
  if (!kind) return;
  let el = grid.querySelector(".grid-status");
  if (!el) {
    el = document.createElement("p");
    el.className = "grid-status";
    el.style.gridColumn = "1 / -1"; // full width when the grid is a CSS grid
    grid.replaceChildren(el);
  }
  el.dataset.i18n = kind === "error" ? "error" : "loading";
  el.textContent = uiText(el.dataset.i18n);
}

// ── Load players: saved copy first, then refresh in the background ──
async function loadPlayers() {
  const cached = readCache();
  if (cached) {
    players = cached;
    renderGrid();
  } else {
    showStatus("loading");
  }

  try {
    const fresh = await fetchPlayers();
    if (!cached || JSON.stringify(fresh) !== JSON.stringify(cached)) {
      players = fresh;
      renderGrid();
      writeCache(fresh);
    }
  } catch (err) {
    console.error("Could not load players:", err);
    if (!cached) showStatus("error");
  }
}

// Read the sheet and keep only the columns the site uses
async function fetchPlayers() {
  if (typeof Papa === "undefined") throw new Error("PapaParse is not loaded");
  const res = await fetch(CSV_URL);
  if (!res.ok) throw new Error("Sheet request failed: HTTP " + res.status);
  const { data, meta } = Papa.parse(await res.text(), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  const missing = COLUMNS.filter((c) => !meta.fields.includes(c));
  if (missing.length) console.warn("Headers not found in sheet:", missing);

  return data
    .map((row) => {
      const p = {};
      COLUMNS.forEach((c) => { p[c] = (row[c] || "").trim(); });
      return p;
    })
    .filter((p) => p.nickname || p.nickname_eng || p.emoji); // skip empty rows
}

function readCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    return saved && Array.isArray(saved.players) && saved.players.length ? saved.players : null;
  } catch (e) { return null; }
}
function writeCache(list) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), players: list })); }
  catch (e) { /* storage full or blocked: the site still works, just without the saved copy */ }
}

// ── Render player grid ────────────────────────────────────────
function renderGrid() {
  statusKind = null;
  const frag = document.createDocumentFragment();
  players.forEach((player, i) => frag.appendChild(buildCard(player, i)));
  grid.replaceChildren(frag);
  applySearch(); // keep the current filter after a re-render
}

// ── Build a single player card ────────────────────────────────
// No listeners on the card itself: one click listener on the grid handles all.
function buildCard(player, index) {
  const card = document.createElement("button");
  card.type = "button";
  card.classList.add("player-card");
  card.dataset.index = index;
  card.setAttribute("aria-pressed", String(player === sidebarPlayer));

  const emoji = document.createElement("span");
  emoji.classList.add("player_emoji", "text-4xl");
  emoji.textContent = val(player.emoji, "⚽");

  const nick = document.createElement("span");
  nick.classList.add("player_nickname", "text-xs", "font-cabin", "font-medium", "mt-2", "tracking-wide", "capitalize", "text-neutral-600");
  nick.textContent = nicknameOf(player);

  card.appendChild(emoji);
  card.appendChild(nick);
  return card;
}

// ── Click: desktop → sidebar, mobile → modal ──────────────────
grid.addEventListener("click", (e) => {
  const card = e.target.closest(".player-card");
  if (!card || !grid.contains(card)) return;
  const player = players[Number(card.dataset.index)];
  if (!player) return;

  if (isMobile()) {
    openModal(player);
    return;
  }

  // aria-pressed marks the active card for screen readers (it has no visual style)
  grid.querySelectorAll('.player-card[aria-pressed="true"]')
      .forEach((c) => c.setAttribute("aria-pressed", "false"));
  card.setAttribute("aria-pressed", "true");

  hideSidebarEmpty(); // first click: swap the emoji for the player's profile
  sidebarPlayer = player;
  fillProfile(sidebar, player);
});

// ── Fill sidebar or modal (same structure) ────────────────────
function fillProfile(els, player) {
  els.nick.textContent    = nicknameOf(player);
  els.name.textContent    = val(player.name);
  els.pos.textContent     = val(player.position);
  els.country.textContent = val(player.country);
  els.active.textContent  = val(player.years_active);
  els.desc.textContent    = descOf(player);
  els.img.alt             = nicknameOf(player);
  els.pos.textContent    = posOf(player);


  // The photo is downloaded only now, when a player is opened (lazy loading).
  // Changing language doesn't download it again.
  const src = (player.img || "").trim();
  if (src) {
    if (els.img.getAttribute("src") !== src) els.img.src = src;
    els.img.style.visibility = "visible";
  } else {
    els.img.removeAttribute("src");
    els.img.style.visibility = "hidden";
  }
}

// ── Modal ─────────────────────────────────────────────────────
function openModal(player) {
  modalPlayer = player;
  fillProfile(modalEls, player);
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closeModal() {
  modalPlayer = null;
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

// Close on backdrop click
modal.addEventListener("click", (e) => {
  if (!document.getElementById("modal-content").contains(e.target)) {
    closeModal();
  }
});

// Close on Escape key
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeModal();
});

// ── Search (searches both languages, ignores accents) ─────────
function applySearch() {
  const raw = searchInput.value.trim();
  const q = strip(raw);
  clearBtn.classList.toggle("hidden", raw === "");

  grid.querySelectorAll(".player-card").forEach((card) => {
    const p = players[Number(card.dataset.index)];
    if (!p) return;
    let text = searchText.get(p);
    if (text === undefined) {
      text = strip([p.nickname, p.nickname_eng, p.name, p.country, p.emoji].join(" "));
      searchText.set(p, text);
    }
    card.style.display = text.includes(q) ? "" : "none";
  });
}

searchInput.addEventListener("input", applySearch);

clearBtn.addEventListener("click", () => {
  searchInput.value = "";
  applySearch();
  searchInput.focus();
});

// ── Init ──────────────────────────────────────────────────────
showSidebarEmpty();
applyLanguage(currentLang);
loadPlayers();
