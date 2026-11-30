/* =========================================================
   Aura Forecast — script.js
   Weather: Open-Meteo (no key) · Perfumes: Scento (no key)
   ========================================================= */

/* ---------- 1. Constants & State ---------- */
const SCENTO_BASE = "https://www.scento.com/api/perfume/v1";
const WEATHER_BASE = "https://api.open-meteo.com/v1/forecast";
const GEO_BASE = "https://geocoding-api.open-meteo.com/v1/search";
const FAV_KEY = "auraFavourites";

const DEFAULT_CITY = { name: "Chittagong", country: "Bangladesh", lat: 22.3569, lon: 91.7832 };

const MOOD_QUERIES = {
  hot: ["citrus", "aquatic", "fresh", "green"],
  rainy: ["green", "earthy", "aquatic", "woody"],
  cold: ["vanilla", "amber", "spicy", "woody"],
  mild: ["floral", "musk", "aromatic", "citrus"],
};
const RECOMMENDATION_LIMIT = 8;
let auraRequestId = 0;
let exploreRequestId = 0;
let weatherRequestId = 0;
let modalRequestId = 0;

// Wave strength by distance from the hovered card
const WAVE_LIFT = [-34, -20, -9, -3];
const WAVE_SCALE = [1.06, 1.03, 1.01, 1];

let exploreResults = [];
let activeSeason = "all";
let favourites = loadFavourites();
const detailCache = {};

/* ---------- 2. DOM Selectors ---------- */
const cityForm = document.querySelector("#city-form");
const cityInput = document.querySelector("#city-input");
const weatherStatus = document.querySelector("#weather-status");
const weatherLocation = document.querySelector("#weather-location");
const weatherTemp = document.querySelector("#weather-temp");
const weatherCondition = document.querySelector("#weather-condition");
const weatherHumidity = document.querySelector("#weather-humidity");
const weatherSeason = document.querySelector("#weather-season");
const weatherScene = document.querySelector("#weather-scene");

const auraStatus = document.querySelector("#aura-status");
const auraGrid = document.querySelector("#aura-grid");

const searchForm = document.querySelector("#search-form");
const searchInput = document.querySelector("#search-input");
const seasonFilters = document.querySelector("#season-filters");
const exploreStatus = document.querySelector("#explore-status");
const exploreGrid = document.querySelector("#explore-grid");

const favouritesStatus = document.querySelector("#favourites-status");
const favouritesGrid = document.querySelector("#favourites-grid");

const modal = document.querySelector("#modal");
const modalContent = document.querySelector(".modal__content");
const modalBody = document.querySelector("#modal-body");
const modalClose = document.querySelector("#modal-close");
const modalOverlay = document.querySelector("#modal-overlay");

/* ---------- 3. Status Helpers ---------- */
function showLoading(el, message = "Loading...") {
  el.className = "status";
  el.innerHTML = `<div class="spinner"></div><p>${message}</p>`;
}

function showError(el, message) {
  el.className = "status error";
  el.innerHTML = `<p>⚠️ ${message}</p>`;
}

function showEmpty(el, message) {
  el.className = "status";
  el.innerHTML = `<p>${message}</p>`;
}

function clearStatus(el) {
  el.className = "status";
  el.innerHTML = "";
}

/* ---------- 4. Weather API ---------- */
async function getCityCoords(cityName) {
  const res = await fetch(`${GEO_BASE}?name=${encodeURIComponent(cityName)}&count=1`);
  if (!res.ok) throw new Error("Could not reach the location service.");
  const data = await res.json();
  if (!data.results || data.results.length === 0) return null;
  const place = data.results[0];
  return { name: place.name, country: place.country, lat: place.latitude, lon: place.longitude };
}

async function getWeather(lat, lon) {
  const url = `${WEATHER_BASE}?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,weather_code`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Could not load the weather.");
  const data = await res.json();
  return data.current;
}

function describeWeatherCode(code) {
  if (code === 0) return "Clear sky";
  if ([1, 2, 3].includes(code)) return "Partly cloudy";
  if ([45, 48].includes(code)) return "Foggy";
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67].includes(code)) return "Rainy";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "Snowy";
  if ([80, 81, 82].includes(code)) return "Rain showers";
  if ([95, 96, 99].includes(code)) return "Thunderstorm";
  return "Cloudy";
}
function getScene(code) {
  if (code === 0) return "clear";
  if ([1, 2, 3].includes(code)) return "cloudy";
  if ([45, 48].includes(code)) return "fog";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if ([95, 96, 99].includes(code)) return "storm";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rainy";
  return "cloudy";
}

/* ---------- 5. Season Logic ---------- */
function getMood(temp, code) {
  const isRainy = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || [95, 96, 99].includes(code);
  const month = new Date().getMonth();
  const calendarSeason = month >= 8 && month <= 10 ? "autumn" : month >= 11 || month <= 1 ? "winter" : month >= 2 && month <= 4 ? "spring" : "summer";
  const season = temp >= 28 ? "summer" : temp <= 18 ? "winter" : calendarSeason;
  if (isRainy) return { mood: "rainy", label: "Monsoon mood 🌧️", season };
  if (temp >= 28) return { mood: "hot", label: "Summer mood ☀️", season: "summer" };
  if (temp <= 18) return { mood: "cold", label: "Winter mood ❄️", season: "winter" };
  return { mood: "mild", label: season === "autumn" ? "Autumn mood 🍂" : season === "winter" ? "Winter mood ❄️" : season === "summer" ? "Summer mood ☀️" : "Spring mood 🌸", season };
}

function applyTheme(mood) {
  document.body.classList.remove("theme-hot", "theme-cold", "theme-rainy", "theme-mild");
  document.body.classList.add(`theme-${mood}`);
}

/* ---------- 6. Perfume API ---------- */
function slugFromPage(pageUrl) {
  if (!pageUrl) return "";
  try { return new URL(pageUrl).pathname.split("/").filter(Boolean).pop() || ""; }
  catch { return pageUrl.split("/").filter(Boolean).pop() || ""; }
}
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
  return copy;
}
async function searchPerfumes(query, continuation = null) {
  const params = new URLSearchParams({ q: query, kind: "perfume", lang: "en" });
  if (continuation) params.set("continuation", continuation);
  const res = await fetch(`${SCENTO_BASE}/search?${params.toString()}`);
  if (!res.ok) {
    if (res.status === 429) throw new Error("Scento is receiving too many requests. Please try again shortly.");
    throw new Error(`Scento search failed (${res.status}). Please try again.`);
  }
  const data = await res.json();
  if (data.error?.message) throw new Error(data.error.message);
  const matches = Array.isArray(data.detail?.matches) ? data.detail.matches : [];
  const perfumes = matches.filter((p) => p.kind === "perfume" && p.name && p.page).map((p) => ({
    slug: slugFromPage(p.page), page: p.page, name: p.name, house: p.house || "Unknown house", family: p.family || "",
  })).filter((p) => p.slug);
  return { perfumes, continuation: data.continuation || null, total: data.detail?.total ?? perfumes.length };
}
async function getPerfumeDetails(slug) {
  if (!slug) throw new Error("This perfume has no valid Scento page.");
  if (detailCache[slug]) return detailCache[slug];
  const res = await fetch(`${SCENTO_BASE}/perfumes/${encodeURIComponent(slug)}?lang=en`);
  if (!res.ok) throw new Error(`Could not load perfume details (${res.status}).`);
  const data = await res.json();
  if (data.detail?.found === false) throw new Error("Scento could not find this perfume.");
  if (!data.detail?.name) throw new Error("Scento returned an incomplete perfume profile.");
  detailCache[slug] = data.detail;
  return data.detail;
}
async function addSeasons(perfumes) {
  return Promise.all(perfumes.map(async (perfume) => {
    try {
      const detail = await getPerfumeDetails(perfume.slug);
      return { ...perfume, family: perfume.family || detail.family || "", seasons: Array.isArray(detail.wears?.seasons) ? detail.wears.seasons.map((s) => s.toLowerCase()) : [], detail };
    } catch { return { ...perfume, seasons: [], detail: null }; }
  }));
}

/* ---------- 7. Rendering ---------- */
function isFavourite(slug) {
  return favourites.some((f) => f.slug === slug);
}

function createCard(perfume, index = 0) {
  const fav = isFavourite(perfume.slug);
  return `
    <article class="card" data-slug="${escapeHTML(perfume.slug)}" style="--i:${index}">
      <button class="fav-btn ${fav ? "active" : ""}" data-slug="${escapeHTML(perfume.slug)}" aria-label="Toggle favourite" aria-pressed="${fav}">${fav ? "♥" : "♡"}</button>
      <h3 class="card__name">${escapeHTML(perfume.name)}</h3>
      <p class="card__house">${escapeHTML(perfume.house || "Unknown house")}</p>
      ${perfume.family ? `<span class="card__family">${escapeHTML(perfume.family)}</span>` : ""}
    </article>
  `;
}

function renderGrid(gridEl, perfumes) {
  gridEl.innerHTML = perfumes.map((p, i) => createCard(p, i)).join("");
}

function renderExplore() {
  const filtered =
    activeSeason === "all"
      ? exploreResults
      : exploreResults.filter((p) => p.seasons.includes(activeSeason));

  if (exploreResults.length > 0 && filtered.length === 0) {
    exploreGrid.innerHTML = "";
    showEmpty(exploreStatus, `No ${activeSeason} perfumes in these results. Try another filter.`);
    return;
  }
  clearStatus(exploreStatus);
  renderGrid(exploreGrid, filtered);
}

function renderFavourites() {
  if (favourites.length === 0) {
    favouritesGrid.innerHTML = "";
    showEmpty(favouritesStatus, "No favourites yet. Tap the ♡ on any perfume to save it.");
    return;
  }
  clearStatus(favouritesStatus);
  renderGrid(favouritesGrid, favourites);
}

/* ---------- 8. Text Animation Helpers ---------- */
// Splits text into single letters so each one can animate in
function splitLetters(el) {
  const text = el.textContent;
  el.innerHTML = [...text]
    .map((ch, i) =>
      ch === " "
        ? `<span class="letter" style="--i:${i}">&nbsp;</span>`
        : `<span class="letter" style="--i:${i}">${ch}</span>`
    )
    .join("");
}

// Starts a section's animations when it scrolls into view
function setupReveal() {
  const sections = document.querySelectorAll("[data-reveal]");
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in-view");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.2 }
  );
  sections.forEach((s) => observer.observe(s));
}

/* ---------- 9. Wave Effect ---------- */
function setupWave(grid) {
  grid.addEventListener("mouseover", (e) => {
    const hovered = e.target.closest(".card");
    if (!hovered) return;

    const cards = [...grid.querySelectorAll(".card")];
    const hoveredIndex = cards.indexOf(hovered);

    cards.forEach((card, i) => {
      const distance = Math.abs(i - hoveredIndex);
      const lift = WAVE_LIFT[distance] ?? 0;
      const scale = WAVE_SCALE[distance] ?? 1;
      const tilt = i === hoveredIndex ? 0 : (i < hoveredIndex ? -1 : 1) * Math.max(0, 3 - distance);

      card.style.transitionDelay = `${distance * 45}ms`;
      card.style.setProperty("--lift", `${lift}px`);
      card.style.setProperty("--scale", scale);
      card.style.setProperty("--tilt", `${tilt}deg`);
      card.classList.toggle("is-peak", i === hoveredIndex);
    });
  });

  grid.addEventListener("mouseleave", () => {
    grid.querySelectorAll(".card").forEach((card, i) => {
      card.style.transitionDelay = `${i * 30}ms`;
      card.style.setProperty("--lift", "0px");
      card.style.setProperty("--scale", 1);
      card.style.setProperty("--tilt", "0deg");
      card.classList.remove("is-peak");
    });
  });
}

/* ---------- 10. Perfume Pop-up ---------- */
async function openModal(slug) {
  const requestId = ++modalRequestId;
  modal.classList.remove("hidden", "closing");
  showLoading(modalBody, "Loading perfume details...");
  try {
    const p = await getPerfumeDetails(slug);
    if (requestId !== modalRequestId) return;
    const pyramid = p.pyramid || {};
    const notes = [...new Set([...(p.notes || []), ...(p.pyramid ? [...(pyramid.top || []), ...(pyramid.heart || []), ...(pyramid.base || [])] : [])])];
    const noteMarkup = notes.length ? notes.map((n) => `<span class="note">${escapeHTML(n)}</span>`).join("") : "<span class=\"note\">Notes not listed</span>";
    const pyramidMarkup = p.pyramid ? ["top","heart","base"].map((tier) => {
      const values = Array.isArray(pyramid[tier]) ? pyramid[tier] : [];
      return values.length ? `<p><strong>${tier[0].toUpperCase()+tier.slice(1)}:</strong> ${values.map(escapeHTML).join(", ")}</p>` : "";
    }).join("") : "";
    modalBody.className = "";
    modalBody.innerHTML = `
      <h3>${escapeHTML(p.name)}</h3>
      <p class="card__house">${escapeHTML(p.house || "")}${p.concentration ? " · " + escapeHTML(p.concentration) : ""}</p>
      <div class="notes">${noteMarkup}</div>
      <p>${escapeHTML(p.character || "")}</p>
      ${pyramidMarkup}
      <p style="margin-top:1rem"><strong>Best seasons:</strong> ${escapeHTML(p.wears?.seasons?.join(", ") || "Not specified")}</p>
      <p><strong>Best time:</strong> ${escapeHTML(p.wears?.hours?.join(", ") || "Not specified")}</p>
      <p class="card__house" style="margin-top:1rem">Fragrance profile by Scento.</p>
    `;
  } catch (err) { if (requestId === modalRequestId) showError(modalBody, err.message); }
}

function closeModal() {
  if (modal.classList.contains("hidden") || modal.classList.contains("closing")) return;
  modalRequestId++;
  modal.classList.add("closing");
  setTimeout(() => {
    modal.classList.add("hidden");
    modal.classList.remove("closing");
    modalBody.innerHTML = "";
  }, 300);
}

/* ---------- 11. Main Flows ---------- */
async function loadWeatherAndAura(city) {
  const requestId = ++weatherRequestId;
  showLoading(weatherStatus, "Checking the sky...");
  try {
    const current = await getWeather(city.lat, city.lon);
    if (requestId !== weatherRequestId) return;
    clearStatus(weatherStatus);

    const temp = Math.round(current.temperature_2m);
    const code = current.weather_code;
    const { mood, label, season } = getMood(temp, code);

    weatherLocation.textContent = `${city.name}, ${city.country}`;
    weatherTemp.textContent = `${temp}°C`;
    weatherCondition.textContent = describeWeatherCode(code);
    weatherHumidity.textContent = `Humidity: ${current.relative_humidity_2m}%`;
    weatherSeason.textContent = label;
    applyTheme(mood);
    weatherScene.className = `weather-scene scene-${getScene(code)}`;

    loadAura(mood, season);
  } catch (err) {
    if (requestId === weatherRequestId) showError(weatherStatus, err.message);
  }
}

async function loadAura(mood, season) {
  const requestId = ++auraRequestId;
  auraGrid.innerHTML = "";
  showLoading(auraStatus, "Finding fresh fragrance matches...");
  try {
    const queries = shuffle(MOOD_QUERIES[mood] || MOOD_QUERIES.mild).slice(0, 3);
    const batches = await Promise.all(queries.map((q) => searchPerfumes(q)));
    if (requestId !== auraRequestId) return;
    const unique = new Map();
    batches.flatMap((batch) => batch.perfumes).forEach((p) => { if (!unique.has(p.slug)) unique.set(p.slug, p); });
    const candidates = shuffle([...unique.values()]);
    if (!candidates.length) { showEmpty(auraStatus, "Scento returned no matching perfumes. Try Explore or refresh in a moment."); return; }
    const enriched = await addSeasons(candidates.slice(0, 14));
    if (requestId !== auraRequestId) return;
    const seasonal = enriched.filter((p) => p.seasons.includes(season));
    const pool = seasonal.length >= 4 ? seasonal : enriched;
    clearStatus(auraStatus);
    renderGrid(auraGrid, shuffle(pool).slice(0, RECOMMENDATION_LIMIT));
  } catch (err) { if (requestId === auraRequestId) showError(auraStatus, err.message); }
}

async function handleExploreSearch(query) {
  const requestId = ++exploreRequestId;
  exploreGrid.innerHTML = "";
  showLoading(exploreStatus, `Searching for "${query}"...`);
  try {
    const first = await searchPerfumes(query);
    if (requestId !== exploreRequestId) return;
    let results = [...first.perfumes];
    if (first.continuation) {
      const next = await searchPerfumes(query, first.continuation);
      results = results.concat(next.perfumes);
    }
    const unique = [...new Map(results.map((p) => [p.slug,p])).values()];
    if (!unique.length) { exploreResults = []; showEmpty(exploreStatus, `No perfumes found for "${query}". Try a perfume, house or note.`); return; }
    exploreResults = await addSeasons(unique);
    if (requestId !== exploreRequestId) return;
    renderExplore();
  } catch (err) { if (requestId === exploreRequestId) showError(exploreStatus, err.message); }
}

/* ---------- 12. Local Storage ---------- */
function loadFavourites() {
  try {
    const saved = JSON.parse(localStorage.getItem(FAV_KEY));
    return Array.isArray(saved) ? saved.filter((p) => p && p.slug && p.name) : [];
  } catch { return []; }
}
function saveFavourites() {
  try { localStorage.setItem(FAV_KEY, JSON.stringify(favourites)); }
  catch { showError(favouritesStatus, "Your browser could not save favourites. Check its storage settings."); }
}

function toggleFavourite(slug) {
  if (isFavourite(slug)) {
    favourites = favourites.filter((f) => f.slug !== slug);
  } else {
    const cardEl = document.querySelector(`.card[data-slug="${slug}"]`);
    const fromExplore = exploreResults.find((p) => p.slug === slug);
    const perfume = fromExplore || {
      name: cardEl?.querySelector(".card__name")?.textContent,
      house: cardEl?.querySelector(".card__house")?.textContent,
      family: cardEl?.querySelector(".card__family")?.textContent,
    };
    favourites.push({ slug, name: perfume.name, house: perfume.house, family: perfume.family });
  }
  saveFavourites();
  refreshHearts(slug);
  renderFavourites();
}

function refreshHearts(slug) {
  const fav = isFavourite(slug);
  document.querySelectorAll(`.fav-btn[data-slug="${slug}"]`).forEach((btn) => {
    btn.classList.toggle("active", fav);
    btn.textContent = fav ? "♥" : "♡";
  });
}

/* ---------- 13. Event Listeners ---------- */
cityForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = cityInput.value.trim();
  if (!name) return;
  ++weatherRequestId;
  showLoading(weatherStatus, `Finding ${name}...`);
  try {
    const city = await getCityCoords(name);
    if (!city) {
      showEmpty(weatherStatus, `Couldn't find "${name}". Try another city.`);
      return;
    }
    cityInput.value = "";
    loadWeatherAndAura(city);
  } catch (err) {
    showError(weatherStatus, err.message);
  }
});

searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const query = searchInput.value.trim();
  if (!query) {
    showEmpty(exploreStatus, "Type a perfume, note or house to search.");
    return;
  }
  handleExploreSearch(query);
});

seasonFilters.addEventListener("click", (e) => {
  const btn = e.target.closest(".filter-btn");
  if (!btn) return;
  seasonFilters.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  activeSeason = btn.dataset.season;
  renderExplore();
});

// Click only (never hover) opens the pop-up
document.addEventListener("click", (e) => {
  const favBtn = e.target.closest(".fav-btn");
  if (favBtn) {
    e.stopPropagation();
    toggleFavourite(favBtn.dataset.slug);
    return;
  }
  const card = e.target.closest(".card");
  if (card) openModal(card.dataset.slug);
});

// Keep details open until the user closes the dialog.
modalClose.addEventListener("click", closeModal);
modalOverlay.addEventListener("click", closeModal);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeModal();
});
modal.setAttribute("role", "dialog");
modal.setAttribute("aria-modal", "true");
modal.setAttribute("aria-label", "Perfume details");

/* ---------- 14. Start ---------- */
document.querySelectorAll(".split-text").forEach(splitLetters);
setupReveal();
document.querySelectorAll(".wave-grid").forEach(setupWave);
renderFavourites();
loadWeatherAndAura(DEFAULT_CITY);