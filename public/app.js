// =============================================================
//  MAFFIA – frontend
// =============================================================
"use strict";

const $ = (id) => document.getElementById(id);
const content = $("content");
const { t, trName, trServerMsg, fmtNum: fmt, fmtAgo: ago, getLang, setLang } = window.I18N;
const GFX = window.GFX;

let ME = null;
let currentPage = "overview";
let chatTimer = null;
let admPass = "";
let bombPreselect = null;
let latestNews = [];
let lastSeenNewsId = 0;
let newsInitialized = false;

async function api(url, body) {
  const r = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let j = {};
  try { j = await r.json(); } catch (e) {}
  if (r.status === 401) { location.href = "/"; throw new Error("utloggad"); }
  return { code: r.status, j };
}

function updateLogToolbar() {
  const box = $("log");
  if (!box) return;
  const items = box.querySelectorAll(".log-msg, .log-card");
  let bar = box.querySelector(".log-toolbar");
  if (items.length < 2) {
    if (bar) bar.remove();
    return;
  }
  if (!bar) {
    bar = document.createElement("div");
    bar.className = "log-toolbar";
    const btn = document.createElement("button");
    btn.className = "btn btn-sm log-clear-btn";
    btn.onclick = () => { box.innerHTML = ""; };
    bar.appendChild(btn);
    box.prepend(bar);
  }
  const btn = bar.querySelector(".log-clear-btn");
  if (btn) btn.textContent = t("log_clear_all");
}

function pushLogEl(el, ttlMs = 8000) {
  const box = $("log");
  if (!box) return;
  const closeBtn = document.createElement("button");
  closeBtn.className = "log-close";
  closeBtn.setAttribute("aria-label", t("close"));
  closeBtn.textContent = "×";
  let timer = null;
  const removeEl = () => {
    clearTimeout(timer);
    if (el.parentNode) el.remove();
    updateLogToolbar();
  };
  const startTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      el.classList.add("log-fade");
      setTimeout(removeEl, 360);
    }, ttlMs);
  };
  closeBtn.onclick = removeEl;
  el.addEventListener("mouseenter", () => clearTimeout(timer));
  el.addEventListener("mouseleave", startTimer);
  el.appendChild(closeBtn);

  const bar = box.querySelector(".log-toolbar");
  if (bar && bar.nextSibling) box.insertBefore(el, bar.nextSibling);
  else if (bar) box.appendChild(el);
  else box.prepend(el);

  const all = box.querySelectorAll(".log-msg, .log-card");
  for (let i = 5; i < all.length; i++) all[i].remove();
  updateLogToolbar();
  startTimer();
}

function log(msg, ok = true) {
  const el = document.createElement("div");
  el.className = `log-msg ${ok ? "ok" : "err"}`;
  el.innerHTML = `<span class="log-text">${msg}</span>`;
  pushLogEl(el, 8000);
}

function logEvent(type, msg, ok = true) {
  const isBoom = type === "bomb_boom" || type === "gang_war" || type === "dictator" || type === "bank_takeover";
  const el = document.createElement("div");
  el.className = `log-card ${ok ? "ok" : "err"}${isBoom ? " boom" : ""}`;
  el.innerHTML = `${GFX.eventIcon(type)}<div class="log-text">${msg}</div>`;
  pushLogEl(el, 10000);
}

function showNewsToast(item) {
  const wrap = $("newsToastWrap");
  if (!wrap) return;
  const holder = document.createElement("div");
  holder.innerHTML = GFX.newsCard(item, { toast: true });
  const el = holder.firstElementChild;
  if (!el) return;
  const closeBtn = el.querySelector(".news-close");
  if (closeBtn) closeBtn.onclick = () => el.remove();
  wrap.prepend(el);
  setTimeout(() => { if (el.parentNode) el.remove(); }, 10000);
}

function renderOverviewNews() {
  const box = $("cityNewsFeed");
  if (!box) return;
  const items = latestNews.slice(-3).reverse();
  box.innerHTML = items.length
    ? `<div class="news-feed">${items.map((n) => GFX.newsCard(n)).join("")}</div>`
    : `<p class="muted">${t("news_none")}</p>`;
}

function errLog(j, fallback = "") {
  log(`⚠️ ${trServerMsg(j?.error) || fallback}`, false);
}

async function refreshMe() {
  const { code, j } = await api("/api/me");
  if (code === 200) { ME = j; renderTop(); updateNavBadges(); }
}

function applyStaticUi() {
  document.documentElement.lang = getLang();
  document.title = t("game_title");
  if ($("logoutBtn")) $("logoutBtn").textContent = t("logout");
  if ($("chatInput")) $("chatInput").placeholder = t("chat_placeholder");
  const chatBtn = document.querySelector("#chatForm button");
  if (chatBtn) chatBtn.textContent = t("send");
  document.querySelectorAll(".nav[data-page]").forEach((n) => {
    const k = "nav_" + n.dataset.page;
    n.textContent = t(k);
  });
  updateNavBadges();
  updateLogToolbar();
}

function updateNavBadges() {
  document.querySelectorAll(".nav").forEach((n) => {
    if (n.dataset.page === "pm") {
      n.textContent = ME?.unread_pm > 0 ? t("nav_pm_unread", { n: ME.unread_pm }) : t("nav_pm");
    }
    if (n.dataset.page === "jail" && ME?.jail_until > Date.now()) {
      n.classList.add("nav-alert");
    } else if (n.dataset.page === "jail") {
      n.classList.remove("nav-alert");
    }
    if (n.dataset.page === "hospital") {
      n.classList.toggle("nav-alert", !!(ME?.injured_until > Date.now()));
    }
    if (n.dataset.page === "bombs") {
      const th = ME?.bomb_threats || 0;
      n.textContent = th > 0 ? t("nav_bombs_threats", { n: th }) : t("nav_bombs");
      n.classList.toggle("nav-alert", th > 0);
    }
  });
}

function renderTop() {
  const u = ME;
  const hpPct = Math.round((u.health / u.max_health) * 100);
  const enPct = Math.round((u.energy / u.max_energy) * 100);
  $("topStats").innerHTML = `
    <span class="stat"><b>${escapeHtml(u.alias)}</b> – ${t("top_level", { level: u.level })} · ${trName(u.rank)}</span>
    <span class="stat">💵 ${fmt(u.cash)}</span>
    <span class="stat">🏦 ${fmt(u.bank)}</span>
    <span class="stat">⭐ ${fmt(u.reputation)}</span>
    <span class="stat" title="${escapeHtml(trName(u.wanted_label))}">🚨 ${u.wanted}</span>
    ${u.gang ? `<span class="stat">🖤 [${escapeHtml(u.gang.tag)}]</span>` : ""}
    ${u.car ? `<span class="stat">🚗 ${escapeHtml(trName(u.car.name))}</span>` : ""}
    <span class="barwrap"><span class="barlabel">HP</span><span class="bar"><span class="fill hp" style="width:${hpPct}%"></span></span>${u.health}/${u.max_health}</span>
    <span class="barwrap"><span class="barlabel">EN</span><span class="bar"><span class="fill en" style="width:${enPct}%"></span></span>${u.energy}/${u.max_energy}</span>
  `;
}

function statusBanner(u) {
  let out = "";
  if (u.jail_until > Date.now()) {
    out += `<div class="banner jail-banner">${t("banner_jailed", { min: Math.ceil((u.jail_until - Date.now()) / 60000) })} <button class="btn btn-sm" data-go="jail">${t("banner_open_jail")}</button></div>`;
  } else if (u.injured_until > Date.now()) {
    const healCost = 2500 + (u.level || 1) * 500;
    out += `<div class="banner inj-banner">${t("banner_hospital", { sec: Math.ceil((u.injured_until - Date.now()) / 1000) })} <button class="btn btn-sm" data-go="hospital">${t("banner_open_hospital")}</button> <button class="btn btn-sm" onclick="healAtHospital()">${t("banner_pay_heal", { cost: fmt(healCost) })}</button></div>`;
  }
  if (u.police_hunting) {
    out += `<div class="banner wanted-banner">${t("banner_police_hunt", { label: trName(u.wanted_label), wanted: u.wanted })}
      <button class="btn btn-sm btn-danger" data-go="chase">${t("banner_flee_car")}</button>
      <button class="btn btn-sm" data-go="wanted">${t("banner_wanted")}</button></div>`;
  } else if (u.wanted >= 15) {
    out += `<div class="banner wanted-banner">${t("banner_wanted_high", { wanted: u.wanted, label: trName(u.wanted_label) })}</div>`;
  }
  if (u.chase_active) {
    out += `<div class="banner inj-banner">${t("banner_chase_active")} <button class="btn btn-sm btn-primary" data-go="chase">${t("banner_continue")}</button></div>`;
  }
  if (u.gang_war) {
    const w = u.gang_war;
    const mine = w.mine_is_a ? w.score_a : w.score_b;
    const theirs = w.mine_is_a ? w.score_b : w.score_a;
    const hrs = Math.max(0, Math.ceil((w.ends_at - Date.now()) / 3600000));
    out += `<div class="banner wanted-banner">${t("banner_war", { tagA: escapeHtml(w.tag_a), nameA: escapeHtml(w.name_a), scoreA: w.score_a, scoreB: w.score_b, tagB: escapeHtml(w.tag_b), nameB: escapeHtml(w.name_b), mine, theirs, hrs })}
      <button class="btn btn-sm btn-danger" data-go="gang">${t("banner_war_mode")}</button>
      <button class="btn btn-sm" data-go="bombs">${t("nav_bombs")}</button></div>`;
  }
  if (u.bomb_threats > 0) {
    out += `<div class="banner jail-banner">${t("banner_bomb_threats", { n: u.bomb_threats })} <button class="btn btn-sm btn-danger" data-go="bombs">${t("banner_defuse_now")}</button></div>`;
  }
  if (u.health < u.max_health * 0.3) {
    out += `<div class="banner inj-banner">${t("banner_low_hp")}</div>`;
  }
  return out;
}

function bindGo() {
  document.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => go(b.dataset.go));
}
content.addEventListener("click", (e) => {
  const b = e.target.closest("[data-go]");
  if (b) go(b.dataset.go);
});

window.healAtHospital = async () => {
  const r = await api("/api/hospital/heal", {});
  if (r.code === 200) {
    logEvent("hospital", t("log_hospital_paid", { cost: fmt(r.j.cost) }));
    await refreshMe();
    go(currentPage);
  } else {
    errLog(r.j);
  }
};

const langSel = $("lang-select");
if (langSel) {
  langSel.value = getLang();
  langSel.onchange = () => {
    setLang(langSel.value);
    applyStaticUi();
    if (ME) {
      renderTop();
      go(currentPage);
      loadChat();
    }
  };
}

function avatarSvg(u, size = 96) {
  const av = u.avatar || { hat: "fedora", glasses: "shades", skin: "#d8a47f", suit: "#14161f" };
  const cos = u.cosmetics || [];
  const hatSvg = av.hat === "fedora"
    ? `<ellipse cx="50" cy="24" rx="30" ry="6" fill="#0a0b10"/><path d="M30 24 L35 8 L65 8 L70 24 Z" fill="#11131c"/>`
    : av.hat === "beanie"
    ? `<path d="M26 30 Q50 4 74 30 Z" fill="#2a2d3d"/><rect x="24" y="26" width="52" height="7" rx="3" fill="#1d202b"/>`
    : av.hat === "cap"
    ? `<path d="M26 28 Q50 8 74 28 Z" fill="#1f2937"/><path d="M26 26 L82 28 L74 32 L26 28 Z" fill="#111827"/>`
    : "";
  const glassSvg = av.glasses === "shades"
    ? `<rect x="31" y="40" width="16" height="8" rx="2" fill="#050608"/><rect x="53" y="40" width="16" height="8" rx="2" fill="#050608"/><line x1="47" y1="43" x2="53" y2="43" stroke="#050608" stroke-width="2"/>`
    : av.glasses === "monocle"
    ? `<circle cx="60" cy="44" r="7" fill="none" stroke="#f5c451" stroke-width="2"/><line x1="67" y1="46" x2="72" y2="62" stroke="#f5c451" stroke-width="1.5"/>`
    : `<circle cx="40" cy="44" r="2.5" fill="#111"/><circle cx="60" cy="44" r="2.5" fill="#111"/>`;
  const faceTat = cos.includes("tat_ansikte") ? `<path d="M31 53 L38 60 M38 53 L31 60" stroke="#0f172a" stroke-width="2.4"/><circle cx="34.5" cy="63" r="1.5" fill="#0f172a"/>` : "";
  const nosePierce = cos.includes("pierce_nasa") ? `<circle cx="52" cy="52" r="2.2" fill="none" stroke="#f5c451" stroke-width="1.6"/>` : "";
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" style="border-radius:10px;background:#161925;border:1px solid #2b2d3a;flex-shrink:0" xmlns="http://www.w3.org/2000/svg">
    <path d="M18 100 Q20 68 50 68 Q80 68 82 100 Z" fill="${av.suit}"/>
    <path d="M44 68 L50 82 L56 68 Z" fill="#e6e8f0"/>
    <circle cx="50" cy="46" r="21" fill="${av.skin}"/>
    ${hatSvg}${glassSvg}${faceTat}${nosePierce}
    <path d="M43 59 Q50 62 57 59" fill="none" stroke="#3b2314" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
}

// ---------- Översikt ----------
async function pageOverview() {
  const u = ME;
  content.innerHTML = `
    ${GFX.pageBanner("overview", { user: u })}
    <div class="panel hero">
      <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
        ${avatarSvg(u, 96)}
        <div style="flex:1">
          <h2>${escapeHtml(u.alias)} <span class="muted">(${trName(u.rank)})</span>
            ${u.gang ? `<span class="tag gang-tag">[${escapeHtml(u.gang.tag)}] ${escapeHtml(u.gang.name)}</span>` : ""}</h2>
          <button class="btn btn-sm" id="btn-edit-avatar">${t("av_edit")}</button>
        </div>
      </div>
      <div id="avatar-editor" style="display:none;margin-top:12px;padding:10px;background:#12141f;border-radius:8px">
        <div class="row-actions">
          <select id="av-hat"><option value="fedora">${t("av_hat_fedora")}</option><option value="beanie">${t("av_hat_beanie")}</option><option value="cap">${t("av_hat_cap")}</option><option value="none">${t("av_hat_none")}</option></select>
          <select id="av-glasses"><option value="shades">${t("av_glass_shades")}</option><option value="monocle">${t("av_glass_monocle")}</option><option value="none">${t("av_glass_none")}</option></select>
          <select id="av-skin"><option value="#f2c9ac">${t("av_skin_light")}</option><option value="#d8a47f">${t("av_skin_med")}</option><option value="#8d5524">${t("av_skin_dark")}</option><option value="#523218">${t("av_skin_deep")}</option></select>
          <select id="av-suit"><option value="#14161f">${t("av_suit_black")}</option><option value="#2c1a24">${t("av_suit_burgundy")}</option><option value="#1a2b24">${t("av_suit_green")}</option><option value="#2b2416">${t("av_suit_brown")}</option></select>
          <button class="btn btn-sm" id="btn-save-avatar">${t("av_save")}</button>
        </div>
      </div>
      <p class="muted">${t("ov_level_xp_wanted", { level: u.level, xp: fmt(u.xp), xpNeeded: fmt(u.xp_needed), label: trName(u.wanted_label), wanted: u.wanted })}</p>
      <div class="xpwrap"><div class="xpf" style="width:${Math.min(100, (u.xp / u.xp_needed) * 100)}%"></div></div>
      <div class="stats-grid">
        <div class="statbox"><span>${t("ov_attack")}</span><b>${fmt(u.attack)}</b></div>
        <div class="statbox"><span>${t("ov_defense")}</span><b>${fmt(u.defense)}</b></div>
        <div class="statbox"><span>${t("ov_styrka")}</span><b>${u.styrka}</b></div>
        <div class="statbox"><span>${t("ov_forsvar")}</span><b>${u.forsvar}</b></div>
        <div class="statbox"><span>${t("ov_weapon_atk")}</span><b>${u.weapon_atk}</b></div>
        <div class="statbox"><span>${t("ov_armor_def")}</span><b>${u.armor_def}</b></div>
        <div class="statbox"><span>${t("ov_reputation")}</span><b>${fmt(u.reputation)}</b></div>
        <div class="statbox statbox-wide"><span>${t("ov_net_worth")}</span><b>${fmt(u.net_worth)}</b></div>
        <div class="statbox"><span>${t("ov_crimes")}</span><b>${fmt(u.stat_crimes || 0)}</b></div>
        <div class="statbox"><span>${t("ov_attacks")}</span><b>${fmt(u.stat_attacks || 0)}</b></div>
        <div class="statbox"><span>${t("ov_extorts")}</span><b>${fmt(u.stat_extorts || 0)}</b></div>
        <div class="statbox"><span>${t("ov_ambushes")}</span><b>${fmt(u.stat_ambushes || 0)}</b></div>
        <div class="statbox"><span>${t("ov_heists")}</span><b>${fmt(u.stat_heists || 0)}</b></div>
        <div class="statbox"><span>${t("ov_bombs")}</span><b>${fmt(u.stat_bombs || 0)}</b></div>
      </div>
      ${statusBanner(u)}
    </div>
    <div class="panel">
      <h3>${t("ov_next_title")}</h3>
      <p>${t("ov_next_desc")}</p>
      <div class="actions">
        <button class="btn btn-primary" data-go="crimes">${t("ov_btn_crimes")}</button>
        <button class="btn" data-go="chase">${t("ov_btn_chase")}</button>
        <button class="btn" data-go="heist">${t("ov_btn_heist")}</button>
        <button class="btn" data-go="bombs">${t("nav_bombs")}</button>
        <button class="btn" data-go="gang">${t("ov_btn_gang")}</button>
      </div>
    </div>
    <div class="panel">
      <h3>${t("news_feed_title")}</h3>
      <div id="cityNewsFeed"></div>
    </div>`;
  renderOverviewNews();
  bindGo();
  const btnEdAv = content.querySelector("#btn-edit-avatar");
  const avEd = content.querySelector("#avatar-editor");
  if (btnEdAv && avEd) {
    btnEdAv.onclick = () => { avEd.style.display = avEd.style.display === "none" ? "block" : "none"; };
    const av = u.avatar || {};
    if (av.hat) content.querySelector("#av-hat").value = av.hat;
    if (av.glasses) content.querySelector("#av-glasses").value = av.glasses;
    if (av.skin) content.querySelector("#av-skin").value = av.skin;
    if (av.suit) content.querySelector("#av-suit").value = av.suit;
    content.querySelector("#btn-save-avatar").onclick = async () => {
      const r = await api("/api/avatar", {
        hat: content.querySelector("#av-hat").value,
        glasses: content.querySelector("#av-glasses").value,
        skin: content.querySelector("#av-skin").value,
        suit: content.querySelector("#av-suit").value,
      });
      if (r.code === 200) { log(t("av_saved")); await refreshMe(); pageOverview(); }
    };
  }
}

// ---------- Brott ----------
async function pageCrimes() {
  const { code, j } = await api("/api/crimes");
  if (code !== 200) return;
  const rows = j.crimes.map((c) => {
    const locked = ME.level < c.minLevel;
    const can = !locked && ME.energy >= c.energy && !j.jailed && !j.injured;
    return `<div class="crime">
      <div class="crime-info">
        <b>${escapeHtml(trName(c.name))}</b>
        <span class="muted">${t("crimes_level_en", { level: c.minLevel, en: c.energy, min: fmt(c.cash[0]), max: fmt(c.cash[1]), rep: c.rep, wanted: c.wanted || 1 })}</span>
      </div>
      <button class="btn" data-crime="${c.id}" ${!can ? "disabled" : ""}>${locked ? "🔒" : can ? t("crimes_do") : t("crimes_need_en")}</button>
    </div>`;
  }).join("");
  content.innerHTML = `${GFX.pageBanner("crimes")}<div class="panel"><h2>${t("crimes_title")}</h2>
    <p class="muted">${t("crimes_desc")}
    ${ME.car ? t("crimes_car_bonus", { car: escapeHtml(trName(ME.car.name)), pct: Math.round(ME.car.crimeBonus * 100) }) : t("crimes_no_car")}</p>
    ${statusBanner(ME)}
    <div class="list">${rows}</div></div>
  <div class="panel"><h3>${t("roulette_title")}</h3>
    <p class="muted">${t("roulette_desc")}</p>
    <div class="row-actions">
      <button class="btn btn-sm" data-roulette="5000">${t("roulette_bet", { amt: fmt(5000) })}</button>
      <button class="btn btn-sm" data-roulette="25000">${t("roulette_bet", { amt: fmt(25000) })}</button>
      <button class="btn btn-danger btn-sm" data-roulette="100000">${t("roulette_bet", { amt: fmt(100000) })}</button>
    </div>
  </div>
  <div class="panel"><h3>${t("hitman_title")}</h3>
    <p class="muted">${t("hitman_desc")}</p>
    <button class="btn btn-danger" id="btn-hitman">${t("hitman_btn")}</button>
  </div>
  <div class="panel"><h3>${t("vice_title")}</h3>
    <p class="muted">${t("vice_desc")}</p>
    <div class="row-actions">
      <button class="btn btn-sm" data-vicework="escort">${t("vice_escort_btn")}</button>
      <button class="btn btn-danger btn-sm" data-vicework="pimp">${t("vice_pimp_btn")}</button>
      <button class="btn btn-sm" data-underworld="kiosk">${t("vice_kiosk_btn")}</button>
      <button class="btn btn-danger btn-sm" data-underworld="drugs">${t("vice_drugs_btn")}</button>
    </div>
  </div>`;
  content.querySelectorAll("[data-crime]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/crime", { crimeId: b.dataset.crime });
    if (r.code === 200) {
      const d = r.j;
      const cName = trName(d.crime);
      if (d.success) logEvent(d.leveled ? "levelup" : "crimes", t("crimes_win", { crime: cName, cash: fmt(d.cash), xp: d.xp, rep: d.rep, wanted: d.wanted, lvl: d.leveled ? t("level_up") : "" }));
      else if (d.jailed) logEvent("jail", t("crimes_jailed", { crime: cName, min: d.jailInfo.min }), false);
      else logEvent("hospital", t("crimes_injured", { crime: cName }), false);
    } else errLog(r.j);
    await refreshMe(); pageCrimes();
  });
  content.querySelectorAll("[data-roulette]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/roulette", { bet: Number(b.dataset.roulette) });
    if (r.code === 200) {
      if (r.j.win) log(t("roulette_win", { profit: fmt(r.j.profit) }));
      else log(t("roulette_lose", { bet: fmt(r.j.bet) }), false);
    } else errLog(r.j);
    await refreshMe(); pageCrimes();
  });
  const btnHitman = content.querySelector("#btn-hitman");
  if (btnHitman) btnHitman.onclick = async () => {
    const r = await api("/api/hitman", {});
    if (r.code === 200) {
      if (r.j.win) logEvent(r.j.leveled ? "levelup" : "attack", t("hitman_win", { reward: fmt(r.j.reward), xp: r.j.xp, rep: r.j.rep, lvl: r.j.leveled ? t("level_up") : "" }));
      else logEvent("hospital", t("hitman_lose", { dmg: r.j.dmg }), false);
    } else errLog(r.j);
    await refreshMe(); pageCrimes();
  };
  content.querySelectorAll("[data-vicework]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/vice-work", { mode: b.dataset.vicework });
    if (r.code === 200) {
      const d = r.j;
      const label = d.mode === "pimp" ? t("vice_pimp_lbl") : t("vice_escort_lbl");
      if (d.win) log(t("vice_win", { label, cash: fmt(d.cash), xp: d.xp, rep: d.rep, wanted: d.wanted, lvl: d.leveled ? t("level_up") : "" }));
      else log(t("vice_raid", { label, dmg: d.dmg }), false);
    } else errLog(r.j);
    await refreshMe(); pageCrimes();
  });
  content.querySelectorAll("[data-underworld]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/underworld", { action: b.dataset.underworld });
    if (r.code === 200) {
      if (r.j.action === "kiosk") log(t("vice_kiosk_win", { profit: fmt(r.j.profit) }));
      else if (r.j.win) log(t("vice_drugs_win", { cash: fmt(r.j.cash) }));
      else log(t("vice_drugs_raid", { dmg: r.j.dmg }), false);
    } else errLog(r.j);
    await refreshMe(); pageCrimes();
  });
}

// ---------- Uppdrag ----------
async function pageQuests() {
  const { code, j } = await api("/api/quests");
  if (code !== 200) return;
  const rows = j.quests.map((q) => {
    const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
    let btn = "";
    if (q.claimed) btn = `<span class="tag">${t("quests_claimed")}</span>`;
    else if (q.completed) btn = `<button class="btn btn-primary btn-sm" data-claim="${q.id}">${t("quests_claim")}</button>`;
    else btn = `<span class="muted">${fmt(q.progress)}/${fmt(q.target)}</span>`;
    return `<div class="quest-row">
      <div class="quest-info">
        <b>${escapeHtml(trName(q.name))}</b>
        <span class="muted">${t("quests_reward", { cash: fmt(q.rewardCash), xp: q.rewardXp, rep: q.rewardRep })}</span>
        <div class="xpwrap"><div class="xpf" style="width:${pct}%"></div></div>
      </div>
      ${btn}
    </div>`;
  }).join("") || `<p class="muted">${t("quests_empty")}</p>`;
  content.innerHTML = `${GFX.pageBanner("quests")}<div class="panel"><h2>${t("quests_title")}</h2>
    <p class="muted">${t("quests_desc", { day: j.day })}</p>
    <div class="list">${rows}</div></div>`;
  content.querySelectorAll("[data-claim]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/quests/claim", { id: Number(b.dataset.claim) });
    if (r.code === 200) log(t("quests_done_log", { cash: fmt(r.j.cash), xp: r.j.xp, rep: r.j.rep, lvl: r.j.leveled ? t("level_up") : "" }));
    else errLog(r.j);
    await refreshMe(); pageQuests();
  });
}

// ---------- Träning ----------
async function pageTrain() {
  await api("/api/train");
  const costS = 200 + ME.styrka * 80;
  const costF = 200 + ME.forsvar * 80;
  content.innerHTML = `${GFX.pageBanner("train")}<div class="panel"><h2>${t("train_title")}</h2>
    <p class="muted">${t("train_desc")}</p>
    ${statusBanner(ME)}
    <div class="train-grid">
      <div class="train-card"><h3>${t("train_styrka")}</h3><p>${t("train_current", { val: ME.styrka })}</p><p class="muted">${t("train_styrka_desc")}</p>
        <button class="btn btn-primary" id="trainS">${t("train_btn", { cost: fmt(costS) })}</button></div>
      <div class="train-card"><h3>${t("train_forsvar")}</h3><p>${t("train_current", { val: ME.forsvar })}</p><p class="muted">${t("train_forsvar_desc")}</p>
        <button class="btn btn-primary" id="trainF">${t("train_btn", { cost: fmt(costF) })}</button></div>
    </div></div>`;
  $("trainS").onclick = async () => { const r = await api("/api/train", { stat: "styrka" }); afterTrain(r, t("train_stat_styrka")); };
  $("trainF").onclick = async () => { const r = await api("/api/train", { stat: "forsvar" }); afterTrain(r, t("train_stat_forsvar")); };
}
async function afterTrain(r, label) {
  if (r.code === 200) log(t("train_log", { stat: label }));
  else errLog(r.j);
  await refreshMe(); pageTrain();
}

// ---------- Attacker ----------
async function pageAttack() {
  const { code, j } = await api("/api/targets");
  if (code !== 200) return;
  const rows = j.targets.map((tg) => `
    <div class="target">
      <div class="row-with-icon">${GFX.miniAvatar(tg.alias, tg.is_bot)}<div><div><b>${escapeHtml(tg.alias)}</b> ${tg.is_bot ? '<span class="muted">(NPC)</span>' : ""}
        ${tg.same_gang ? `<span class="tag">${t("atk_gang_tag")}</span>` : ""}
        ${tg.wanted >= 15 ? `<span class="muted">🚨${tg.wanted}</span>` : ""}</div>
      <div class="muted">${t("atk_meta", { level: tg.level, def: fmt(tg.def), cash: fmt(tg.cash) })}</div></div></div>
      <div class="row-actions">
        <button class="btn btn-danger btn-sm" data-target="${tg.id}" ${tg.same_gang ? "disabled" : ""}>${t("atk_btn")}</button>
        <button class="btn btn-sm" data-extort="${tg.id}" ${tg.same_gang ? "disabled" : ""}>${t("atk_extort_btn")}</button>
        <button class="btn btn-danger btn-sm" data-ambush="${tg.id}" ${tg.same_gang ? "disabled" : ""}>${t("atk_ambush_btn")}</button>
        <button class="btn btn-sm" data-carjack="${tg.id}" ${tg.same_gang ? "disabled" : ""}>${t("atk_carjack_btn")}</button>
        <button class="btn btn-danger btn-sm" data-kidnap="${tg.id}" ${tg.same_gang ? "disabled" : ""}>${t("atk_kidnap_btn")}</button>
        <button class="btn btn-danger btn-sm" data-bomb="${tg.id}" ${tg.same_gang ? "disabled" : ""}>${t("atk_bomb_btn")}</button>
        <button class="btn btn-sm" data-give="${tg.id}">${t("atk_give_btn")}</button>
      </div>
    </div>`).join("");
  content.innerHTML = `${GFX.pageBanner("attack")}<div class="panel"><h2>${t("atk_title")}</h2>
    <p class="muted">${t("atk_desc")}</p>
    ${statusBanner(ME)}
    <div class="list">${rows}</div></div>`;
  content.querySelectorAll("[data-target]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/attack", { targetId: Number(b.dataset.target) });
    if (r.code === 200) {
      const d = r.j;
      if (d.win) logEvent(d.leveled ? "levelup" : "attack", t("atk_win", { target: d.target, steal: fmt(d.steal), xp: d.xp, rep: d.rep, lvl: d.leveled ? t("level_up") : "" }));
      else if (d.jailed) logEvent("jail", t("atk_jailed", { target: d.target }), false);
      else logEvent("hospital", t("atk_lose", { target: d.target }), false);
    } else errLog(r.j);
    await refreshMe(); pageAttack();
  });
  content.querySelectorAll("[data-extort]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/extort", { targetId: Number(b.dataset.extort) });
    if (r.code === 200) {
      const d = r.j;
      if (d.win) log(t("ext_win", { target: d.target, steal: fmt(d.steal), xp: d.xp, rep: d.rep, lvl: d.leveled ? t("level_up") : "" }));
      else log(t("ext_lose", { target: d.target, dmg: d.dmg }), false);
    } else errLog(r.j);
    await refreshMe(); pageAttack();
  });
  content.querySelectorAll("[data-ambush]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/ambush", { targetId: Number(b.dataset.ambush) });
    if (r.code === 200) {
      const d = r.j;
      if (d.win) logEvent(d.leveled ? "levelup" : "attack", t("amb_win", { target: d.target, steal: fmt(d.steal), xp: d.xp, rep: d.rep, lvl: d.leveled ? t("level_up") : "" }));
      else logEvent("hospital", t("amb_lose", { target: d.target, dmg: d.dmg }), false);
    } else errLog(r.j);
    await refreshMe(); pageAttack();
  });
  content.querySelectorAll("[data-carjack]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/carjack", { targetId: Number(b.dataset.carjack) });
    if (r.code === 200) {
      const d = r.j;
      if (d.win) {
        const extra = d.soldFor ? t("car_sold_extra", { amt: fmt(d.soldFor) }) : t("car_garage_extra");
        logEvent(d.leveled ? "levelup" : "carjack", t("car_win", { car: trName(d.carName), target: d.target, extra, xp: d.xp, rep: d.rep, lvl: d.leveled ? t("level_up") : "" }));
      } else logEvent("attack", t("car_lose", { target: d.target, dmg: d.dmg }), false);
    } else errLog(r.j);
    await refreshMe(); pageAttack();
  });
  content.querySelectorAll("[data-kidnap]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/kidnap", { targetId: Number(b.dataset.kidnap) });
    if (r.code === 200) {
      const d = r.j;
      if (d.win) logEvent(d.leveled ? "levelup" : "attack", t("kid_win", { target: d.target, ransom: fmt(d.ransom), xp: d.xp, rep: d.rep, lvl: d.leveled ? t("level_up") : "" }));
      else logEvent("attack", t("kid_lose", { target: d.target, dmg: d.dmg }), false);
    } else errLog(r.j);
    await refreshMe(); pageAttack();
  });
  content.querySelectorAll("[data-bomb]").forEach((b) => b.onclick = () => {
    bombPreselect = { targetType: "player", targetId: String(b.dataset.bomb) };
    go("bombs");
  });
  content.querySelectorAll("[data-give]").forEach((b) => b.onclick = async () => {
    const amt = Number(prompt(t("give_prompt")));
    if (!amt || amt <= 0) return;
    const r = await api("/api/transfer", { targetId: Number(b.dataset.give), amount: amt });
    if (r.code === 200) log(t("give_log", { amt: fmt(r.j.amount), target: r.j.target }));
    else errLog(r.j);
    await refreshMe(); pageAttack();
  });
}

// ---------- Biljakt ----------
async function pageChase() {
  const { code, j } = await api("/api/chase");
  if (code !== 200) return;

  if (j.chase) {
    const c = j.chase;
    const distPct = Math.min(100, Math.round((c.distance / c.goal) * 100));
    const heatPct = Math.min(100, Math.round((c.heat / c.maxHeat) * 100));
    content.innerHTML = `${GFX.pageBanner("chase")}<div class="panel chase-panel">
      <h2>🏎️ ${escapeHtml(trName(c.title))}</h2>
      <p>${t("chase_goal_meta", { target: escapeHtml(trName(c.targetName)), round: c.round, maxRounds: c.maxRounds, car: escapeHtml(trName(c.carName)) })}</p>
      <div class="chase-meters">
        <div><span>${t("chase_dist", { dist: Math.round(c.distance), goal: c.goal })}</span>
          <div class="xpwrap"><div class="xpf" style="width:${distPct}%"></div></div></div>
        <div><span>${t("chase_heat", { heat: Math.round(c.heat), maxHeat: c.maxHeat })}</span>
          <div class="xpwrap"><div class="xpf heat" style="width:${heatPct}%"></div></div></div>
      </div>
      <div class="chase-log">${c.log.slice(-5).map((l) => `<div>${escapeHtml(trServerMsg(l))}</div>`).join("")}</div>
      <div class="actions chase-actions">
        ${j.actions.map((a) => `<button class="btn btn-primary" data-act="${a.id}">${escapeHtml(trName(a.name))}</button>`).join("")}
        <button class="btn btn-ghost" id="chaseAbort">${t("chase_abort")}</button>
      </div>
    </div>`;
    content.querySelectorAll("[data-act]").forEach((b) => b.onclick = async () => {
      const r = await api("/api/chase/action", { action: b.dataset.act });
      if (r.code !== 200) { errLog(r.j); return; }
      if (r.j.result?.end) {
        if (r.j.result.win) log(`🏁 ${trServerMsg(r.j.result.msg)}`);
        else log(`💥 ${trServerMsg(r.j.result.msg)}`, false);
        await refreshMe();
        return pageChase();
      }
      await refreshMe();
      pageChase();
    });
    $("chaseAbort").onclick = async () => {
      await api("/api/chase/abort", {});
      log(t("chase_abort_log"), false);
      await refreshMe(); pageChase();
    };
    return;
  }

  const rivals = j.rivals.map((rv) => `
    <div class="target">
      <div><b>${escapeHtml(rv.alias)}</b> ${rv.is_bot ? '<span class="muted">(NPC)</span>' : ""} · ${escapeHtml(trName(rv.car))}</div>
      <div class="muted">${t("chase_rival_meta", { level: rv.level, speed: rv.speed })}</div>
      <button class="btn btn-danger" data-rival="${rv.id}" ${!j.car ? "disabled" : ""}>${t("chase_chase_btn")}</button>
    </div>`).join("") || `<p class="muted">${t("chase_no_rivals")}</p>`;

  content.innerHTML = `${GFX.pageBanner("chase")}<div class="panel"><h2>${t("chase_title")}</h2>
    <p class="muted">${t("chase_desc")}
      ${j.car ? t("chase_driving", { car: escapeHtml(trName(j.car.name)), speed: j.car.speed }) : t("chase_no_car")}</p>
    ${statusBanner(ME)}
    ${j.cooldownLeft > 0 ? `<p class="muted">${t("chase_cooldown", { s: Math.ceil(j.cooldownLeft / 1000) })}</p>` : ""}
    <div class="train-grid">
      <div class="train-card"><h3>${t("chase_cargo_title")}</h3><p class="muted">${t("chase_cargo_desc")}</p>
        <button class="btn btn-primary" id="chaseCargo" ${!j.car ? "disabled" : ""}>${t("chase_start")}</button></div>
      <div class="train-card"><h3>${t("chase_police_title")}</h3><p class="muted">${t("chase_police_desc", { status: j.hunting ? t("chase_status_active") : t("chase_status_low") })}</p>
        <button class="btn btn-danger" id="chasePolice" ${!j.car || !j.hunting ? "disabled" : ""}>${t("chase_flee_btn")}</button></div>
    </div>
    <h3>${t("chase_rivals_title")}</h3>
    <div class="list">${rivals}</div>
    ${!j.car ? `<div class="actions"><button class="btn" data-go="cars">${t("chase_buy_car_btn")}</button></div>` : ""}
  </div>`;
  bindGo();
  $("chaseCargo").onclick = async () => {
    const r = await api("/api/chase/start", { type: "cargo" });
    if (r.code === 200) { log(t("chase_cargo_started")); await refreshMe(); pageChase(); }
    else errLog(r.j);
  };
  $("chasePolice").onclick = async () => {
    const r = await api("/api/chase/start", { type: "police" });
    if (r.code === 200) { log(t("chase_police_started")); await refreshMe(); pageChase(); }
    else errLog(r.j);
  };
  content.querySelectorAll("[data-rival]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/chase/start", { type: "rival", targetId: Number(b.dataset.rival) });
    if (r.code === 200) { log(t("chase_rival_started")); await refreshMe(); pageChase(); }
    else errLog(r.j);
  });
}

// ---------- Råna verksamheter ----------
async function pageHeist() {
  const { code, j } = await api("/api/heist");
  if (code !== 200) return;
  const rows = j.targets.map((tg) => `
    <div class="target">
      <div><b>${escapeHtml(trName(tg.name))}</b> <span class="muted">(${tg.kind === "property" ? t("heist_kind_prop") : t("heist_kind_biz")})</span>
        ${tg.same_gang ? `<span class="tag">${t("atk_gang_tag")}</span>` : ""}</div>
      <div class="muted">${t("heist_meta", { owner: escapeHtml(tg.owner), npc: tg.is_bot ? " (NPC)" : "", level: tg.level, def: fmt(tg.def), loot: fmt(tg.lootEst) })}</div>
      <button class="btn btn-danger" data-heist="${tg.id}"
        ${tg.same_gang || tg.cooldownLeft > 0 ? "disabled" : ""}>
        ${tg.cooldownLeft > 0 ? t("heist_alarm") : t("heist_rob")}</button>
    </div>`).join("") || `<p class="muted">${t("heist_empty")}</p>`;

  content.innerHTML = `${GFX.pageBanner("heist")}<div class="panel"><h2>${t("heist_title")}</h2>
    <p class="muted">${t("heist_desc", { en: j.energy, atk: fmt(j.attack) })}
      ${j.cooldownLeft > 0 ? t("chase_cooldown", { s: Math.ceil(j.cooldownLeft / 1000) }) : ""}</p>
    ${statusBanner(ME)}
    <div class="list">${rows}</div></div>`;
  content.querySelectorAll("[data-heist]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/heist", { investId: Number(b.dataset.heist) });
    if (r.code === 200) {
      if (r.j.success) logEvent(r.j.leveled ? "levelup" : "heist", t("heist_win", { owner: r.j.owner, biz: trName(r.j.business), loot: fmt(r.j.loot), xp: r.j.xp, lvl: r.j.leveled ? t("level_up") : "" }));
      else if (r.j.jailed) logEvent("jail", t("heist_jailed", { biz: trName(r.j.business) }), false);
      else logEvent("heist", t("heist_fail", { owner: r.j.owner, biz: trName(r.j.business) }), false);
    } else errLog(r.j);
    await refreshMe(); pageHeist();
  });
}

// ---------- Fängelse ----------
async function pageJail() {
  const { code, j } = await api("/api/jail");
  if (code !== 200) return;
  const mates = j.cellmates.map((c) =>
    `<div class="cellmate"><span class="row-with-icon">${GFX.miniAvatar(c.alias, true)}<span><b>${escapeHtml(c.alias)}</b> <span class="muted">${t("jail_cellmate_meta", { level: c.level, min: Math.ceil((c.jail_until - Date.now()) / 60000) })}</span></span></span></div>`
  ).join("") || `<p class="muted">${t("jail_alone")}</p>`;

  if (!j.jailed) {
    content.innerHTML = `${GFX.pageBanner("jail")}<div class="panel"><h2>${t("jail_title")}</h2>
      <p>${t("jail_free_desc")}</p>
      <div class="statbox" style="max-width:220px;margin-top:12px"><span>${t("jail_wanted")}</span><b>${j.wanted}</b></div>
      <h3>${t("jail_inmates")}</h3><div class="list">${mates}</div>
      <div class="actions"><button class="btn" data-go="wanted">${t("jail_manage_wanted")}</button></div></div>`;
    bindGo();
    return;
  }

  content.innerHTML = `${GFX.pageBanner("jail")}<div class="panel"><h2>${t("jail_title")}</h2>
    <div class="banner jail-banner">${t("jail_in_banner", { min: j.minutesLeft, wanted: j.wanted })}</div>
    <p class="muted">${t("jail_hint", { car: j.car ? t("jail_car_bonus", { car: escapeHtml(trName(j.car.name)), pct: Math.round(j.car.escapeBonus * 100) }) : "" })}</p>
    <div class="actions">
      <button class="btn btn-primary" id="jailBribe">${t("jail_bribe", { cost: fmt(j.bribeCost) })}</button>
      <button class="btn btn-danger" id="jailEscape">${t("jail_escape")}</button>
    </div>
    <h3>${t("jail_cellmates")}</h3>
    <div class="list">${mates}</div></div>`;

  $("jailBribe").onclick = async () => {
    const r = await api("/api/jail", { action: "bribe" });
    if (r.code === 200) {
      if (r.j.success) log(t("jail_bribe_ok", { cost: fmt(r.j.cost) }));
      else log(`😤 ${trServerMsg(r.j.msg)} (−${fmt(r.j.cost)})`, false);
    } else errLog(r.j);
    await refreshMe(); pageJail();
  };
  $("jailEscape").onclick = async () => {
    const r = await api("/api/jail", { action: "escape" });
    if (r.code === 200) {
      if (r.j.success) log(t("jail_escape_ok"));
      else log(t("jail_escape_fail", { min: r.j.extraMin }), false);
    } else errLog(r.j);
    await refreshMe(); pageJail();
  };
}

// ---------- Sjukhus ----------
async function pageHospital() {
  const { code, j } = await api("/api/hospital");
  if (code !== 200) { errLog(j, t("rest_err_fallback", { code })); return; }

  const reasonStr = j.reason ? t("hosp_reason_wrap", { reason: escapeHtml(trName(j.reason)) }) : "";
  const statusHtml = j.admitted
    ? `<div class="banner inj-banner">${t("hosp_admitted_banner", { sec: j.secondsLeft, reason: reasonStr })}</div>`
    : `<p class="muted">${t("hosp_healthy_desc")}</p>`;

  const patients = (j.patients || []).map((p) => {
    const sec = Math.max(1, Math.ceil((p.injured_until - Date.now()) / 1000));
    const rsn = p.hospital_reason ? t("hosp_reason_wrap", { reason: escapeHtml(trName(p.hospital_reason)) }) : "";
    return `<div class="cellmate"><span class="row-with-icon">${GFX.miniAvatar(p.alias, p.is_bot)}<span><b>${escapeHtml(p.alias)}</b> ${p.is_bot ? '<span class="muted">(NPC)</span>' : ""} <span class="muted">· ${t("hosp_patient_meta", { level: p.level, sec, reason: rsn })}</span></span></span></div>`;
  }).join("") || `<p class="muted">${t("hosp_no_patients")}</p>`;

  content.innerHTML = `${GFX.pageBanner("hospital")}
    <div class="panel"><h2>${t("hosp_title")}</h2>
      ${statusHtml}
      <div class="stats-grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
        <div class="statbox"><span>HP</span><b>${j.health}/${j.max_health}</b></div>
        <div class="statbox"><span>EN</span><b>${j.energy}/${j.max_energy}</b></div>
        <div class="statbox"><span>${t("bank_cash")}</span><b>${fmt(j.cash)} 💵</b></div>
      </div>
      <h3>${t("hosp_care_title")}</h3>
      <div class="train-grid">
        <div class="train-card">
          <div><h3>${t("hosp_extra_title")}</h3><p class="muted">${t("hosp_extra_desc")}</p></div>
          <button class="btn btn-primary" data-hosp="extra_care" ${!j.admitted && j.health >= j.max_health ? "disabled" : ""}>${t("hosp_pay_btn", { cost: fmt(j.costs.extraCare) })}</button>
        </div>
        <div class="train-card">
          <div><h3>${t("hosp_vip_title")}</h3><p class="muted">${t("hosp_vip_desc")}</p></div>
          <button class="btn btn-primary" data-hosp="vip" ${!j.admitted && j.health >= j.max_health ? "disabled" : ""}>${t("hosp_pay_btn", { cost: fmt(j.costs.vipDischarge) })}</button>
        </div>
      </div>
      <h3>${t("hosp_nurse_title")}</h3>
      <div class="train-grid">
        <div class="train-card">
          <div><h3>${t("hosp_drugs_title")}</h3><p class="muted">${t("hosp_drugs_desc")}</p></div>
          <button class="btn btn-danger" data-hosp="nurse_drugs">${t("hosp_bribe_btn", { cost: fmt(j.costs.nurseDrugs) })}</button>
        </div>
        <div class="train-card">
          <div><h3>${t("hosp_company_title")}</h3><p class="muted">${t("hosp_company_desc")}</p></div>
          <button class="btn btn-danger" data-hosp="nurse_company">${t("hosp_bribe_btn", { cost: fmt(j.costs.nurseCompany) })}</button>
        </div>
      </div>
      <h3>${t("hosp_patients_title")}</h3>
      <div class="list">${patients}</div>
    </div>`;

  content.querySelectorAll("[data-hosp]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/hospital/action", { action: b.dataset.hosp });
    if (r.code !== 200) {
      errLog(r.j);
    } else if (r.j.action === "extra_care") {
      logEvent("hospital", t("hosp_extra_log", { cost: fmt(r.j.cost), extra: r.j.discharged ? t("hosp_discharged_extra") : "" }));
    } else if (r.j.action === "vip") {
      logEvent("hospital", t("log_hospital_paid", { cost: fmt(r.j.cost) }));
    } else if (r.j.action === "nurse_drugs") {
      if (r.j.success) logEvent("hospital", t("hosp_drugs_ok"));
      else logEvent("jail", t("hosp_drugs_fail"), false);
    } else if (r.j.action === "nurse_company") {
      if (r.j.success) logEvent("hospital", t("hosp_company_ok"));
      else logEvent("jail", t("hosp_company_fail"), false);
    }
    await refreshMe();
    pageHospital();
  });
}

// ---------- Butik ----------
async function pageShop() {
  const { code, j } = await api("/api/shop");
  if (code !== 200) return;
  window.__INVEST = j.investments;

  const gearRow = (g) => {
    const it = g.item;
    const bonus = g.kind === "weapon" ? `+${it.atk} atk` : `+${it.def} def`;
    return `<div class="gear-row ${g.equipped ? "equipped" : ""}">
      <span class="row-with-icon">${GFX.itemIcon(g.kind, g.itemId)}<span><b>${escapeHtml(trName(it.name))}</b> <span class="muted">(${bonus})</span></span></span>
      <div>
        ${g.equipped ? `<span class="tag">${t("shop_equipped")}</span> <button class="btn btn-sm" data-equip="${g.id}" data-eq="0">${t("shop_unequip")}</button>`
          : `<button class="btn btn-sm" data-equip="${g.id}" data-eq="1">${t("shop_equip")}</button>`}
        <button class="btn btn-danger btn-sm" data-sell-gear="${g.id}">${t("shop_sell", { price: fmt(Math.floor((it.cost || 1000) * 0.5)) })}</button>
      </div></div>`;
  };

  const weaponShop = j.weapons.map((w) => `<div class="shop-row">
    <span class="row-with-icon">${GFX.itemIcon("weapon", w.id)}<span><b>${escapeHtml(trName(w.name))}</b> <span class="muted">+${w.atk} atk</span></span></span>
    <span class="price">${fmt(w.cost)} 💵</span>
    <button class="btn btn-sm" data-buy="weapon" data-item="${w.id}">${t("shop_buy")}</button></div>`).join("");
  const armorShop = j.armor.map((a) => `<div class="shop-row">
    <span class="row-with-icon">${GFX.itemIcon("armor", a.id)}<span><b>${escapeHtml(trName(a.name))}</b> <span class="muted">+${a.def} def</span></span></span>
    <span class="price">${fmt(a.cost)} 💵</span>
    <button class="btn btn-sm" data-buy="armor" data-item="${a.id}">${t("shop_buy")}</button></div>`).join("");
  const viceShop = (j.vices || []).map((v) => {
    const fx = [
      v.energy ? `+${v.energy}⚡` : "",
      v.health ? `+${v.health}❤️` : "",
      v.rep ? `+${v.rep}⭐` : "",
      v.wanted ? `${v.wanted > 0 ? "+" : ""}${v.wanted}🚨` : "",
    ].filter(Boolean).join(" ");
    const icon = v.category === "hora" ? "💋" : v.category === "strippa" ? "💃" : v.category === "tat" ? "🖋️" : v.category === "chase" ? "💣" : "💊";
    return `<div class="shop-row">
      <span class="row-with-icon">${GFX.itemIcon("vice", v.id)}<span>${icon} <b>${escapeHtml(trName(v.name))}</b> <span class="muted">${fx}</span></span></span>
      <span class="price">${fmt(v.cost)} 💵</span>
      <button class="btn btn-sm" data-buy="vice" data-item="${v.id}">${t("shop_buy")}</button></div>`;
  }).join("");
  const invShop = j.investments.map((in_) => `<div class="shop-row">
    <span class="row-with-icon">${GFX.itemIcon(in_.kind, in_.id)}<span><b>${escapeHtml(trName(in_.name))}</b> <span class="muted">${in_.kind === "property" ? "🏠" : "🏭"} · +${fmt(in_.income)}/${in_.incomeEvery / 3600000}h</span></span></span>
    <span class="muted">${in_.rep > 0 ? `${in_.rep}⭐ ` : ""}${fmt(in_.cost)} 💵</span>
    <button class="btn btn-sm" data-buy="${in_.kind}" data-item="${in_.id}" ${ME.reputation < in_.rep ? "disabled" : ""}>${t("shop_buy")}</button></div>`).join("");
  const invOwned = j.inv.map((g) => {
    const it = j.investments.find((i) => i.id === g.item_id);
    const label = it ? trName(it.name) : g.item_id;
    return `<div class="inv-owned"><span><b>${escapeHtml(label)}</b> <span class="muted">+${fmt(it ? it.income : 0)}/${it ? it.incomeEvery / 3600000 : 0}h</span></span> <button class="btn btn-danger btn-sm" data-sell-inv="${g.id}">${t("shop_sell", { price: fmt(Math.floor((it?.cost || 10000) * 0.5)) })}</button></div>`;
  }).join("") || `<p class="muted">${t("shop_no_biz")}</p>`;

  content.innerHTML = `${GFX.pageBanner("shop")}<div class="panel"><h2>${t("shop_title")}</h2>
    <p class="muted">${t("shop_top", { cash: fmt(j.cash), rep: fmt(j.reputation) })}
      · <button class="btn btn-sm" data-go="cars">${t("shop_see_cars")}</button></p>
    <h3>${t("shop_weapons")}</h3><div class="list">${weaponShop}</div>
    <h3>${t("shop_armor")}</h3><div class="list">${armorShop}</div>
    <h3>${t("shop_vices")}</h3><div class="list">${viceShop}</div>
    <h3>${t("shop_invest")}</h3><div class="list">${invShop}</div>
    <h3>${t("shop_your_gear")}</h3>
    <div class="list">${j.gear.map(gearRow).join("") || `<p class="muted">${t("shop_no_gear")}</p>`}</div>
    <h3>${t("shop_your_biz")}</h3><div class="list">${invOwned}</div>
  </div>`;
  bindGo();
  content.querySelectorAll("[data-buy]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/buy", { type: b.dataset.buy, itemId: b.dataset.item });
    if (r.code === 200) log(t("shop_bought", { item: trName(r.j.item) }));
    else errLog(r.j);
    await refreshMe(); pageShop();
  });
  content.querySelectorAll("[data-equip]").forEach((b) => b.onclick = async () => {
    await api("/api/equip", { gearId: Number(b.dataset.equip), equip: b.dataset.eq === "1" });
    await refreshMe(); pageShop();
  });
  content.querySelectorAll("[data-sell-gear]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/sell/gear", { gearId: Number(b.dataset.sellGear) });
    if (r.code === 200) log(t("shop_sold", { name: trName(r.j.name), price: fmt(r.j.price) })); else errLog(r.j);
    await refreshMe(); pageShop();
  });
  content.querySelectorAll("[data-sell-inv]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/sell/invest", { invId: Number(b.dataset.sellInv) });
    if (r.code === 200) log(t("shop_sold", { name: trName(r.j.name), price: fmt(r.j.price) })); else errLog(r.j);
    await refreshMe(); pageShop();
  });
}

// ---------- Fordon ----------
async function pageCars() {
  const { code, j } = await api("/api/shop");
  if (code !== 200) return;
  const shop = j.cars.map((c) => {
    const owned = j.ownedCars.some((o) => o.carId === c.id);
    return `<div class="shop-row">
      <span class="row-with-icon">${GFX.itemIcon("car", c.id)}<span><b>${escapeHtml(trName(c.name))}</b><br/><span class="muted">${t("cars_meta", { crime: Math.round(c.crimeBonus * 100), esc: Math.round(c.escapeBonus * 100), cut: c.wantedCut })}</span></span></span>
      <span class="price">${fmt(c.cost)} 💵</span>
      ${owned ? `<span class="tag">${t("cars_owned")}</span>` : `<button class="btn btn-sm" data-buy="${c.id}">${t("shop_buy")}</button>`}
    </div>`;
  }).join("");
  const owned = j.ownedCars.map((v) => `<div class="gear-row ${v.equipped ? "equipped" : ""}">
    <span class="row-with-icon">${GFX.itemIcon("car", v.carId)}<span><b>${escapeHtml(trName(v.item.name))}</b> <span class="muted">(${t("cars_crime_pct", { pct: Math.round(v.item.crimeBonus * 100) })})</span></span></span>
    <div>${v.equipped
      ? `<span class="tag">${t("shop_equipped")}</span> <button class="btn btn-sm" data-car="${v.id}" data-eq="0">${t("cars_park")}</button>`
      : `<button class="btn btn-sm" data-car="${v.id}" data-eq="1">${t("cars_drive")}</button>`}</div>
  </div>`).join("") || `<p class="muted">${t("cars_empty")}</p>`;

  content.innerHTML = `${GFX.pageBanner("cars")}<div class="panel"><h2>${t("cars_title")}</h2>
    <p class="muted">${t("cars_desc", { cash: fmt(j.cash) })}</p>
    <h3>${t("cars_garage")}</h3><div class="list">${owned}</div>
    <h3>${t("cars_dealer")}</h3><div class="list">${shop}</div>
    <h3>${t("cars_ws_title")}</h3>
    <p class="muted">${t("cars_ws_desc")}</p>
    <div class="row-actions">
      <button class="btn btn-sm" id="btn-ws-work">${t("cars_ws_work")}</button>
      <button class="btn btn-sm" id="btn-ws-tune">${t("cars_ws_tune")}</button>
    </div>
  </div>`;

  content.querySelectorAll("[data-buy]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/buy", { type: "car", itemId: b.dataset.buy });
    if (r.code === 200) log(t("cars_bought", { item: trName(r.j.item) }));
    else errLog(r.j);
    await refreshMe(); pageCars();
  });
  content.querySelectorAll("[data-car]").forEach((b) => b.onclick = async () => {
    await api("/api/equip", { carId: Number(b.dataset.car), equipCar: b.dataset.eq === "1" });
    await refreshMe(); pageCars();
  });
  const btnWsWork = content.querySelector("#btn-ws-work");
  if (btnWsWork) btnWsWork.onclick = async () => {
    const r = await api("/api/cars/workshop", { mode: "work" });
    if (r.code === 200) log(t("cars_ws_work_log", { cash: fmt(r.j.cash) }));
    else errLog(r.j);
    await refreshMe(); pageCars();
  };
  const btnWsTune = content.querySelector("#btn-ws-tune");
  if (btnWsTune) btnWsTune.onclick = async () => {
    const r = await api("/api/cars/workshop", { mode: "tune" });
    if (r.code === 200) log(t("cars_ws_tune_log", { car: trName(r.j.car) }));
    else errLog(r.j);
    await refreshMe(); pageCars();
  };
}

// ---------- Gäng ----------
async function pageGang() {
  const { code, j } = await api("/api/gang");
  if (code !== 200) return;

  let warHtml = "";
  if (j.war) {
    const left = Math.max(0, Math.ceil((j.war.ends_at - Date.now()) / 3600000));
    warHtml = `<div class="banner wanted-banner">${t("gang_war_banner", { tagA: escapeHtml(j.war.tag_a), nameA: escapeHtml(j.war.name_a), scoreA: j.war.score_a, scoreB: j.war.score_b, tagB: escapeHtml(j.war.tag_b), nameB: escapeHtml(j.war.name_b), hrs: left })}
      <button class="btn btn-sm btn-danger" data-go="bombs">${t("nav_bombs")}</button>
      <button class="btn btn-sm" id="btn-cancel-war">${t("gang_cancel_war")}</button></div>`;
  }
  const warsList = (j.wars || []).map((w) => {
    const left = Math.max(0, Math.ceil((w.ends_at - Date.now()) / 3600000));
    const mine = j.mine && (w.gang_a === j.mine.id || w.gang_b === j.mine.id);
    return `<div class="shop-row"><span><b>[${escapeHtml(w.tag_a)}] ${escapeHtml(w.name_a)}</b> ${w.score_a}–${w.score_b} <b>[${escapeHtml(w.tag_b)}] ${escapeHtml(w.name_b)}</b>
      <span class="muted">· ~${left}h</span></span>${mine ? `<span class="tag">${t("gang_your_war")}</span>` : ""}</div>`;
  }).join("");
  const warsHtml = warsList ? `<div class="panel"><h3>${t("gang_wars_title")}</h3><div class="list">${warsList}</div></div>` : "";

  if (!j.mine) {
    const list = j.gangs.map((g) => `<div class="shop-row">
      <span><b>[${escapeHtml(g.tag)}] ${escapeHtml(g.name)}</b> <span class="muted">${t("gang_members_cnt", { n: g.members, treasury: fmt(g.treasury) })}</span></span>
      <button class="btn btn-sm" data-join="${g.id}">${t("gang_join")}</button>
    </div>`).join("") || `<p class="muted">${t("gang_none")}</p>`;
    content.innerHTML = `${GFX.pageBanner("gang", { war: j.war })}<div class="panel"><h2>${t("gang_no_gang_title")}</h2>
      <p class="muted">${t("gang_no_gang_desc")}</p>
      <div class="panel-inner">
        <h3>${t("gang_create_title")}</h3>
        <p class="muted">${t("gang_create_cost", { cost: fmt(j.createCost) })}</p>
        <div class="bank-actions">
          <input id="gangName" placeholder="${t("gang_name_ph")}" maxlength="24" />
          <input id="gangTag" placeholder="${t("gang_tag_ph")}" maxlength="5" style="width:80px" />
          <button class="btn btn-primary" id="gangCreate">${t("gang_create_btn")}</button>
        </div>
      </div>
      <h3>${t("gang_existing")}</h3><div class="list">${list}</div></div>${warsHtml}`;
    $("gangCreate").onclick = async () => {
      const r = await api("/api/gang", { action: "create", name: $("gangName").value, tag: $("gangTag").value });
      if (r.code === 200) log(t("gang_created", { name: r.j.created }));
      else errLog(r.j);
      await refreshMe(); pageGang();
    };
    content.querySelectorAll("[data-join]").forEach((b) => b.onclick = async () => {
      const r = await api("/api/gang", { action: "join", gangId: Number(b.dataset.join) });
      if (r.code === 200) {
        if (r.j.applied) log(t("gang_applied", { name: r.j.applied }));
        else log(t("gang_joined", { name: r.j.joined }));
      } else errLog(r.j);
      await refreshMe(); pageGang();
    });
    return;
  }

  const members = j.members.map((m) =>
    `<div class="shop-row"><span class="row-with-icon">${GFX.miniAvatar(m.alias)}<span><b>${escapeHtml(m.alias)}</b> <span class="muted">${t("gang_member_meta", { role: trName(m.role), level: m.level, rep: fmt(m.reputation) })}</span></span></span></div>`
  ).join("");
  const raidReady = j.raidCooldownLeft <= 0;
  const others = j.gangs.filter((g) => g.id !== j.mine.id).map((g) =>
    `<div class="shop-row"><span><b>[${escapeHtml(g.tag)}] ${escapeHtml(g.name)}</b> <span class="muted">${t("gang_other_meta", { n: g.members, treasury: fmt(g.treasury) })}</span></span>
      <div class="actions" style="margin:0">
        <button class="btn btn-danger btn-sm" data-raid="${g.id}" ${raidReady ? "" : "disabled"}>${t("gang_raid_btn")}</button>
        ${j.mine.role === "leader" && !j.war ? `<button class="btn btn-danger btn-sm" data-war="${g.id}">${t("gang_declare_war")}</button>` : ""}
      </div></div>`
  ).join("");

  content.innerHTML = `${GFX.pageBanner("gang", { gang: j.mine, war: j.war })}<div class="panel"><h2>🖤 [${escapeHtml(j.mine.tag)}] ${escapeHtml(j.mine.name)}</h2>
    ${warHtml}
    <div class="stats-grid">
      <div class="statbox"><span>${t("gang_treasury")}</span><b>${fmt(j.mine.treasury)}</b></div>
      <div class="statbox"><span>${t("gang_your_role")}</span><b>${escapeHtml(trName(j.mine.role))}</b></div>
      <div class="statbox"><span>${t("gang_members")}</span><b>${j.members.length}</b></div>
    </div>
    <h3>${t("gang_treasury_h")}</h3>
    <div class="bank-actions">
      <input id="gangAmt" type="number" min="1" placeholder="${t("gang_amt_ph")}" />
      <button class="btn" id="gangDep">${t("gang_dep")}</button>
      ${(j.mine.role === "leader" || j.mine.role === "officer") ? `<button class="btn" id="gangWd">${t("gang_wd")}</button>` : ""}
      <button class="btn btn-danger" id="gangLeave">${t("gang_leave")}</button>
    </div>
    <p><button class="btn btn-sm" id="btn-recruit-gang">${t("gang_recruit")}</button></p>
    <h3>${t("gang_members")}</h3><div class="list">${members}</div>
    <h3>${t("gang_war_rivals_title")}</h3>
    <p class="muted">${j.war
      ? t("gang_war_active_desc")
      : j.mine.role === "leader"
        ? `${t("gang_war_leader_desc", { en: j.declareEnergy || 30 })} <button class="btn btn-sm" data-go="bombs">${t("nav_bombs")}</button>.`
        : `${t("gang_war_member_desc")} <button class="btn btn-sm" data-go="bombs">${t("nav_bombs")}</button>.`}
      ${t("gang_raid_desc", { cd: j.raidCooldownLeft > 0 ? t("gang_raid_cd", { s: Math.ceil(j.raidCooldownLeft / 1000) }) : "" })}</p>
    <div class="list">${others || `<p class="muted">${t("gang_no_rivals")}</p>`}</div>
    <div class="actions"><button class="btn" data-go="territories">${t("gang_terr_link")}</button><button class="btn" data-go="bombs">${t("gang_bombs_link")}</button></div>
  </div>${warsHtml}`;
  bindGo();

  content.querySelectorAll("[data-raid]").forEach((b) => b.onclick = async () => {
    if (!confirm(t("gang_raid_confirm"))) return;
    const r = await api("/api/gang", { action: "raid", gangId: Number(b.dataset.raid) });
    if (r.code === 200) {
      if (r.j.win) { logEvent("gang_war", t("gang_raid_win", { target: r.j.target, steal: fmt(r.j.steal), bonus: fmt(r.j.bonus) })); await loadChat(); }
      else log(t("gang_raid_fail", { target: r.j.target }), false);
    } else errLog(r.j);
    await refreshMe(); pageGang();
  });

  $("gangDep").onclick = async () => {
    const r = await api("/api/gang", { action: "deposit", amount: Number($("gangAmt").value) });
    if (r.code === 200) log(t("gang_dep_log", { amt: fmt(r.j.deposited) }));
    else errLog(r.j);
    await refreshMe(); pageGang();
  };
  const wd = $("gangWd");
  if (wd) wd.onclick = async () => {
    const r = await api("/api/gang", { action: "withdraw", amount: Number($("gangAmt").value) });
    if (r.code === 200) log(t("gang_wd_log", { amt: fmt(r.j.withdrawn) }));
    else errLog(r.j);
    await refreshMe(); pageGang();
  };
  $("gangLeave").onclick = async () => {
    if (!confirm(t("gang_leave_confirm"))) return;
    const r = await api("/api/gang", { action: "leave" });
    if (r.code === 200) log(r.j.dissolved ? t("gang_dissolved") : t("gang_left"));
    else errLog(r.j);
    await refreshMe(); pageGang();
  };
  content.querySelectorAll("[data-war]").forEach((b) => b.onclick = async () => {
    if (!confirm(t("gang_war_confirm", { en: j.declareEnergy || 30 }))) return;
    const r = await api("/api/gang", { action: "war", gangId: Number(b.dataset.war) });
    if (r.code === 200) { logEvent("gang_war", t("gang_war_declared", { war: r.j.war })); await loadChat(); }
    else errLog(r.j);
    await refreshMe(); pageGang();
  });
  const btnCancelWar = content.querySelector("#btn-cancel-war");
  if (btnCancelWar) btnCancelWar.onclick = async () => {
    const r = await api("/api/gang", { action: "cancel_war" });
    if (r.code === 200) log(t("gang_war_cancelled")); else errLog(r.j);
    await refreshMe(); pageGang();
  };
  const btnRecruit = content.querySelector("#btn-recruit-gang");
  if (btnRecruit) btnRecruit.onclick = async () => {
    const r = await api("/api/gang", { action: "recruit" });
    if (r.code === 200) log(t("gang_recruit_log", { alias: r.j.alias, bribe: fmt(r.j.bribe) }));
    else errLog(r.j);
    await refreshMe(); pageGang();
  };
}

// ---------- Bomber ----------
async function pageBombs() {
  const { code, j } = await api("/api/bombs");
  if (code !== 200) return;
  const fuseTxt = (ms) => `${Math.round(ms / 60000)} min`;
  const cdTxt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const defuseChance = Math.round(Math.min(0.8, 0.5 + ME.level * 0.02) * 100);

  const catalog = j.catalog.map((b) => `
    <div class="train-card">
      <div class="row-with-icon" style="margin-bottom:6px">${GFX.itemIcon("bomb", b.id)}<h3 style="margin:0">${escapeHtml(trName(b.name))}</h3></div>
      <p class="muted">${t("bombs_catalog_meta", { dmg: Math.round(b.damagePct * 100), cash: Math.round(b.cashPct * 100), fuse: fuseTxt(b.fuseMs), en: b.energy, lvl: b.minLevel, owned: b.owned })}</p>
      <button class="btn btn-danger" data-buybomb="${b.id}" ${ME.level < b.minLevel || ME.cash < b.cost ? "disabled" : ""}>
        ${t("bombs_buy_for", { cost: fmt(b.cost) })}</button>
    </div>`).join("");

  const threats = j.threats.length ? `
    <div class="panel"><h2>${t("bombs_threats_title")}</h2>
      <p class="muted">${t("bombs_threats_desc", { chance: defuseChance })}</p>
      <div class="list">${j.threats.map((b) => `
        <div class="shop-row">
          <span><b>${escapeHtml(trName(b.bombName))}</b> · <b>${escapeHtml(trName(b.targetName))}</b> ${t("bombs_planted_by", { alias: escapeHtml(b.planterAlias) })}<br/>
          <span class="muted">${t("bombs_explodes_in", { cd: cdTxt(b.secondsLeft) })}</span></span>
          <button class="btn btn-danger" data-defuse="${b.id}">${t("bombs_defuse_btn", { chance: defuseChance })}</button>
        </div>`).join("")}</div></div>` : "";

  const mine = j.mine.length ? `
    <div class="panel"><h3>${t("bombs_mine_title", { n: j.mine.length, max: j.maxActive })}</h3>
      <div class="list">${j.mine.map((b) => `
        <div class="shop-row">
          <span><b>${escapeHtml(trName(b.bombName))}</b> → <b>${escapeHtml(trName(b.targetName))}</b><br/>
          <span class="muted">${t("bombs_explodes_in", { cd: cdTxt(b.secondsLeft) })}</span></span>
          <button class="btn btn-sm" data-remove="${b.id}">${t("bombs_remove_btn")}</button>
        </div>`).join("")}</div></div>` : "";

  const history = j.history.length ? `
    <div class="panel"><h3>${t("bombs_history_title")}</h3>
      <div class="list">${j.history.map((b) => `
        <div class="shop-row"><span><b>${escapeHtml(trName(b.bombName))}</b> → ${escapeHtml(trName(b.targetName))}
          <span class="muted">· ${escapeHtml(t("bomb_status_" + b.status))}</span></span></div>`).join("")}</div></div>` : "";

  content.innerHTML = `
    ${GFX.pageBanner("bombs")}
    ${statusBanner(ME)}
    ${threats}
    <div class="panel"><h2>${t("bombs_title")}</h2>
      <p class="muted">${t("bombs_desc", { btn: `<button class="btn btn-sm" data-go="gang">${t("bombs_gang_btn")}</button>`, max: j.maxActive })}</p>
      <div class="train-grid">${catalog}</div>
    </div>
    <div class="panel"><h3>${t("bombs_plant_title")}</h3>
      ${!j.myGang ? `<p class="muted">${t("bombs_no_gang_tip")}</p>` : ""}
      <div class="bank-actions">
        <select id="bombType">${j.catalog.map((b) => `<option value="${b.id}" ${b.owned ? "" : "disabled"}>${escapeHtml(t("bombs_owns_n", { name: trName(b.name), n: b.owned }))}</option>`).join("")}</select>
        <select id="bombTargetType">
          <option value="player">${t("bombs_opt_player")}</option>
          <option value="business">${t("bombs_opt_biz")}</option>
          <option value="territory">${t("bombs_opt_terr")}</option>
          <option value="gang">${t("bombs_opt_gang")}</option>
        </select>
        <select id="bombTarget" style="max-width:340px"></select>
        <button class="btn btn-danger" id="plantBomb">${t("bombs_plant_btn")}</button>
      </div>
      <p class="muted" id="bombHint"></p>
    </div>
    ${mine}${history}`;

  bindGo();

  const targetsFor = (type) => {
    if (type === "player") return j.players.map((p) => ({ id: p.id, label: `${p.alias}${p.is_bot ? " (NPC)" : ""}${p.gangTag ? ` [${p.gangTag}]` : ""} · ${t("top_level", { level: p.level })}` }));
    if (type === "business") return j.businesses.map((b) => ({ id: b.id, label: `${trName(b.name)} – ${t("bombs_owner_lbl")} ${b.owner}${b.is_bot ? " (NPC)" : ""}` }));
    if (type === "territory") return j.territories.filter((tr) => tr.owner && !tr.mine).map((tr) => ({ id: tr.id, label: `${tr.name} – [${tr.owner.tag}] ${tr.owner.name}` }));
    return j.gangs.map((g) => ({ id: g.id, label: `[${g.tag}] ${g.name} – ${t("bombs_treasury_lbl")} ${fmt(g.treasury)} 💵` }));
  };
  function renderTargets() {
    const type = $("bombTargetType").value;
    const list = targetsFor(type);
    $("bombTarget").innerHTML = list.map((tg) => `<option value="${tg.id}">${escapeHtml(tg.label)}</option>`).join("")
      || `<option value="">${t("bombs_no_targets")}</option>`;
    $("bombHint").textContent = (type === "territory" || type === "gang")
      ? t("bombs_hint_war")
      : t("bombs_hint_normal");
    if (bombPreselect && bombPreselect.targetType === type) {
      $("bombTarget").value = bombPreselect.targetId;
      bombPreselect = null;
      if ($("bombTarget").value) log(t("bombs_preselect_log"));
    }
  }
  if (bombPreselect) {
    $("bombTargetType").value = bombPreselect.targetType;
  }
  renderTargets();
  $("bombTargetType").onchange = renderTargets;

  content.querySelectorAll("[data-buybomb]").forEach((b) => b.onclick = async () => {
    const bomb = j.catalog.find((x) => x.id === b.dataset.buybomb);
    const r = await api("/api/bombs/buy", { bombId: b.dataset.buybomb });
    if (r.code === 200) log(t("bombs_bought", { name: trName(bomb?.name || r.j.item), owned: r.j.owned }));
    else errLog(r.j);
    await refreshMe(); pageBombs();
  });

  $("plantBomb").onclick = async () => {
    const payload = {
      bombId: $("bombType").value,
      targetType: $("bombTargetType").value,
      targetId: $("bombTarget").value,
    };
    const tgtName = $("bombTarget").selectedOptions[0]?.textContent || t("bombs_target_fallback");
    const fuse = fuseTxt(j.catalog.find((x) => x.id === payload.bombId)?.fuseMs || 0);
    if (!confirm(t("bombs_plant_confirm", { target: tgtName, fuse }))) return;
    const r = await api("/api/bombs/plant", payload);
    if (r.code === 200) logEvent("bomb_plant", t("bombs_planted_log", { bomb: trName(r.j.bombName), target: trName(r.j.targetName), min: Math.round(r.j.fuseMs / 60000) }));
    else errLog(r.j);
    await refreshMe(); pageBombs();
  };

  content.querySelectorAll("[data-remove]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/bombs/remove", { id: Number(b.dataset.remove) });
    if (r.code === 200) log(t("bombs_removed_log", { removed: trName(r.j.removed) }));
    else errLog(r.j);
    await refreshMe(); pageBombs();
  });

  content.querySelectorAll("[data-defuse]").forEach((b) => b.onclick = async () => {
    if (!confirm(t("bombs_defuse_confirm", { chance: defuseChance }))) return;
    const r = await api("/api/bombs/defuse", { id: Number(b.dataset.defuse) });
    if (r.code === 200) {
      if (r.j.success) logEvent("bomb_plant", t("bombs_defused_log", { bomb: trName(r.j.bombName) }));
      else { logEvent("bomb_boom", `💥 ${trServerMsg(r.j.msg)}`, false); await loadChat(); }
    } else errLog(r.j);
    await refreshMe(); pageBombs();
  });
}

async function pageRestaurants() {
  const { code, j } = await api("/api/restaurants");
  if (code !== 200) return;
  const rows = j.restaurants.map((r) => {
    const ownerTxt = r.owner ? `${t("rest_owner")} <b>${escapeHtml(r.owner.alias)}</b>` : `${t("rest_owner")} <span class='muted'>${t("rest_city_free")}</span>`;
    const secTxt = r.securityGang ? `${t("rest_sec")} <b>[${escapeHtml(r.securityGang.tag)}] ${escapeHtml(r.securityGang.name)}</b>` : t("rest_unguarded");
    const isMine = r.owner && r.owner.id === ME.id;
    return `<div class="shop-row">
      <div class="row-with-icon">${GFX.itemIcon("restaurant", r.id)}<div>
        <div><b>🍽️ ${escapeHtml(trName(r.name))}</b> <span class="muted">(${fmt(r.income)} 💵/h · ${r.rep}⭐)</span></div>
        <div class="muted">${ownerTxt} · ${secTxt}</div>
      </div></div>
      <div class="row-actions">
        ${!r.owner ? `<button class="btn btn-sm" data-rbuy="${r.id}">${t("rest_buy", { cost: fmt(r.cost) })}</button>` : ""}
        ${isMine ? `<button class="btn btn-sm" data-rcollect="${r.id}">${t("rest_collect")}</button>` : ""}
        ${isMine ? `<button class="btn btn-sm" data-rbooth="${r.id}">${t("rest_booth")}</button>` : ""}
        ${isMine ? `<button class="btn btn-danger btn-sm" data-rsell="${r.id}">${t("rest_sell")}</button>` : ""}
        <button class="btn btn-danger btn-sm" data-rrob="${r.id}">${t("rest_rob")}</button>
        <button class="btn btn-sm" data-rextort="${r.id}" ${!j.myGang ? "disabled" : ""}>${t("rest_extort")}</button>
        ${!isMine ? `<button class="btn btn-danger btn-sm" data-rtake="${r.id}" ${!j.myGang ? "disabled" : ""}>${t("rest_takeover")}</button>` : ""}
        ${!isMine ? `<button class="btn btn-sm" data-rbankrupt="${r.id}">${t("rest_bankrupt")}</button>` : ""}
      </div>
    </div>`;
  }).join("");
  content.innerHTML = `${GFX.pageBanner("restaurants")}<div class="panel"><h2>${t("rest_title")}</h2>
    <p class="muted">${t("rest_desc")}</p>
    <p><button class="btn btn-sm" id="btn-open-rest">${t("rest_open_btn")}</button></p>
    <div class="list">${rows}</div></div>`;
  content.querySelectorAll("[data-rbuy]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/buy", { id: b.dataset.rbuy });
    if (r.code === 200) log(t("rest_bought", { name: trName(r.j.name) })); else errLog(r.j);
    await refreshMe(); pageRestaurants();
  });
  content.querySelectorAll("[data-rcollect]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/collect", { id: b.dataset.rcollect });
    if (r.code === 200) log(t("rest_collected", { net: fmt(r.j.net), cut: r.j.cut ? t("rest_sec_cut", { cut: fmt(r.j.cut) }) : "" }));
    else errLog(r.j);
    await refreshMe(); pageRestaurants();
  });
  content.querySelectorAll("[data-rrob]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/rob", { id: b.dataset.rrob });
    if (r.code === 200) {
      if (r.j.win) log(t("rest_rob_win", { name: trName(r.j.name), steal: fmt(r.j.steal), lvl: r.j.leveled ? t("level_up") : "" }));
      else log(t("rest_rob_lose", { name: trName(r.j.name), dmg: r.j.dmg }), false);
    } else errLog(r.j);
    await refreshMe(); pageRestaurants();
  });
  content.querySelectorAll("[data-rextort]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/extort", { id: b.dataset.rextort });
    if (r.code === 200) log(t("rest_extort_log", { name: trName(r.j.name), gang: r.j.gang }));
    else errLog(r.j);
    await refreshMe(); pageRestaurants();
  });
  content.querySelectorAll("[data-rtake]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/takeover", { id: b.dataset.rtake });
    if (r.code === 200) log(t("rest_takeover_log", { name: trName(r.j.name) }));
    else errLog(r.j);
    await refreshMe(); pageRestaurants();
  });
  content.querySelectorAll("[data-rbankrupt]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/bankrupt", { id: b.dataset.rbankrupt });
    if (r.code === 200) {
      if (r.j.bankrupted) log(t("rest_bankrupt_yes", { name: trName(r.j.name) }));
      else log(t("rest_bankrupt_no", { name: trName(r.j.name), amt: fmt(r.j.settlement) }));
    } else errLog(r.j);
    await refreshMe(); pageRestaurants();
  });
  const btnOpen = content.querySelector("#btn-open-rest");
  if (btnOpen) btnOpen.onclick = async () => {
    const r = await api("/api/restaurants/open", {});
    if (r.code === 200) log(t("rest_opened", { name: trName(r.j.name) }));
    else errLog(r.j, t("rest_err_fallback", { code: r.code }));
    await refreshMe(); pageRestaurants();
  };
  content.querySelectorAll("[data-rbooth]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/booth", { id: b.dataset.rbooth });
    if (r.code === 200) log(t("rest_booth_log", { profit: fmt(r.j.profit) }));
    else errLog(r.j);
    await refreshMe(); pageRestaurants();
  });
  content.querySelectorAll("[data-rsell]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/sell", { id: b.dataset.rsell });
    if (r.code === 200) log(t("shop_sold", { name: trName(r.j.name), price: fmt(r.j.price) })); else errLog(r.j);
    await refreshMe(); pageRestaurants();
  });
}

async function pageHotels() {
  const { code, j } = await api("/api/hotels");
  if (code !== 200) return;
  const rows = j.hotels.map((h) => {
    const ownerTxt = h.owner ? `${t("rest_owner")} <b>${escapeHtml(h.owner.alias)}</b>` : `${t("rest_owner")} <span class='muted'>${t("rest_city_free")}</span>`;
    const isMine = h.owner && h.owner.id === ME.id;
    return `<div class="shop-row">
      <div class="row-with-icon">${GFX.itemIcon("hotel", h.id)}<div>
        <div><b>🏨 ${escapeHtml(trName(h.name))}</b> <span class="muted">(${fmt(h.income)} 💵/h · ${h.rep}⭐)</span></div>
        <div class="muted">${ownerTxt}</div>
      </div></div>
      <div class="row-actions">
        ${!h.owner ? `<button class="btn btn-sm" data-hbuy="${h.id}">${t("rest_buy", { cost: fmt(h.cost) })}</button>` : ""}
        ${isMine ? `<button class="btn btn-sm" data-hcollect="${h.id}">${t("rest_collect")}</button>` : ""}
        ${isMine ? `<button class="btn btn-danger btn-sm" data-hsell="${h.id}">${t("rest_sell")}</button>` : ""}
        <button class="btn btn-sm" data-hrest="${h.id}">${t("hotel_rest_btn")}</button>
        <button class="btn btn-danger btn-sm" data-hparty="${h.id}">${t("hotel_party_btn")}</button>
        ${!isMine ? `<button class="btn btn-sm" data-hbankrupt="${h.id}">${t("rest_bankrupt")}</button>` : ""}
      </div>
    </div>`;
  }).join("");
  content.innerHTML = `${GFX.pageBanner("hotels")}<div class="panel"><h2>${t("hotel_title")}</h2>
    <p class="muted">${t("hotel_desc")}</p>
    <div class="list">${rows}</div></div>`;
  content.querySelectorAll("[data-hbuy]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/hotels/buy", { id: b.dataset.hbuy });
    if (r.code === 200) log(t("hotel_bought", { name: trName(r.j.name) })); else errLog(r.j);
    await refreshMe(); pageHotels();
  });
  content.querySelectorAll("[data-hcollect]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/hotels/collect", { id: b.dataset.hcollect });
    if (r.code === 200) log(t("hotel_collected", { net: fmt(r.j.net) })); else errLog(r.j);
    await refreshMe(); pageHotels();
  });
  content.querySelectorAll("[data-hrest]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/hotels/rest", { id: b.dataset.hrest });
    if (r.code === 200) log(t("hotel_rest_log")); else errLog(r.j);
    await refreshMe(); pageHotels();
  });
  content.querySelectorAll("[data-hparty]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/hotels/party", { id: b.dataset.hparty });
    if (r.code === 200) log(t("hotel_party_log", { cash: fmt(r.j.cash), lvl: r.j.leveled ? t("level_up") : "" }));
    else errLog(r.j);
    await refreshMe(); pageHotels();
  });
  content.querySelectorAll("[data-hsell]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/hotels/sell", { id: b.dataset.hsell });
    if (r.code === 200) log(t("shop_sold", { name: trName(r.j.name), price: fmt(r.j.price) })); else errLog(r.j);
    await refreshMe(); pageHotels();
  });
  content.querySelectorAll("[data-hbankrupt]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/hotels/bankrupt", { id: b.dataset.hbankrupt });
    if (r.code === 200) {
      if (r.j.bankrupted) log(t("hotel_bankrupt_yes", { name: trName(r.j.name) }));
      else log(t("rest_bankrupt_no", { name: trName(r.j.name), amt: fmt(r.j.settlement) }));
    } else errLog(r.j);
    await refreshMe(); pageHotels();
  });
}

async function pageAtm(targetEl = content) {
  const { code, j } = await api("/api/atm");
  if (code !== 200) return;
  if (j.executed) {
    log(t("atm_executed_log"), false);
    await refreshMe();
  }
  const dueMin = j.loan_due > Date.now() ? Math.ceil((j.loan_due - Date.now()) / 60000) : 0;
  targetEl.innerHTML = `<div class="panel"><h2>${t("atm_title")}</h2>
    <p class="muted">${t("atm_meta", { cash: fmt(j.cash), bank: fmt(j.bank), loan: fmt(j.loan), due: dueMin ? t("atm_due", { min: dueMin }) : "" })}</p>
    <h3>${t("atm_withdraw_title")}</h3>
    <div class="row-actions">
      <button class="btn btn-sm" data-atm-w="5000">${t("atm_w5")}</button>
      <button class="btn btn-sm" data-atm-w="25000">${t("atm_w25")}</button>
      <button class="btn btn-sm" data-atm-w="${j.bank}">${t("atm_wall")}</button>
    </div>
    <h3>${t("atm_loans_title", { rate: Math.round((j.loanRate || 0.35) * 100) })}</h3>
    <p class="muted">${t("atm_bank_owner", { owner: j.bankOwner ? escapeHtml(j.bankOwner.alias) : t("atm_city_owner") })}</p>
    <p class="muted">${t("atm_warn")}</p>
    <div class="row-actions">
      <button class="btn btn-danger btn-sm" data-atm-b="10000">${t("atm_b10")}</button>
      <button class="btn btn-danger btn-sm" data-atm-b="50000">${t("atm_b50")}</button>
      <button class="btn btn-danger btn-sm" data-atm-b="100000">${t("atm_b100")}</button>
      ${j.loan > 0 ? `
        <button class="btn btn-sm" data-atm-repay="10000">${t("atm_repay_10")}</button>
        <button class="btn btn-sm" data-atm-repay="50000">${t("atm_repay_50")}</button>
        <button class="btn btn-sm" data-atm-repay="${j.loan}">${t("atm_repay_all", { loan: fmt(j.loan) })}</button>
      ` : ""}
    </div>
    <h3>${t("atm_rob_title")}</h3>
    <div class="row-actions">
      <button class="btn btn-danger btn-sm" data-atm-rob="atm:rob">${t("atm_rob_atm")}</button>
      <button class="btn btn-danger btn-sm" data-atm-rob="atm:bomb">${t("atm_bomb_atm")}</button>
      <button class="btn btn-danger btn-sm" data-atm-rob="bank:rob">${t("atm_rob_bank")}</button>
      <button class="btn btn-danger btn-sm" data-atm-rob="bank:bomb">${t("atm_bomb_bank")}</button>
    </div>
    <h3>${t("atm_own_title")}</h3>
    <div class="row-actions">
      ${(!j.bankOwner || j.bankOwner.id !== ME.id) ? `<button class="btn btn-danger btn-sm" id="btn-bank-takeover">${t("atm_takeover_btn")}</button>` : `
        <button class="btn btn-sm" data-bank-rate="0.75">${t("atm_rate_75")}</button>
        <button class="btn btn-sm" data-bank-rate="1.00">${t("atm_rate_100")}</button>
        <button class="btn btn-danger btn-sm" data-bank-rate="1.50">${t("atm_rate_150")}</button>
      `}
    </div>
  </div>`;
  targetEl.querySelectorAll("[data-atm-w]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/atm/withdraw", { amount: Number(b.dataset.atmW) });
    if (r.code === 200) log(t("atm_withdraw_log", { amt: fmt(r.j.amount) })); else errLog(r.j);
    await refreshMe(); pageAtm(targetEl);
  });
  targetEl.querySelectorAll("[data-atm-b]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/atm/borrow", { amount: Number(b.dataset.atmB) });
    if (r.code === 200) log(t("atm_borrow_log", { amt: fmt(r.j.amount), debt: fmt(r.j.totalDebt) }));
    else errLog(r.j);
    await refreshMe(); pageAtm(targetEl);
  });
  targetEl.querySelectorAll("[data-atm-repay]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/atm/repay", { amount: Number(b.dataset.atmRepay) });
    if (r.code === 200) log(t("atm_repay_log", { paid: fmt(r.j.paid), left: fmt(r.j.left) }));
    else errLog(r.j);
    await refreshMe(); pageAtm(targetEl);
  });
  targetEl.querySelectorAll("[data-atm-rob]").forEach((b) => b.onclick = async () => {
    const [target, method] = b.dataset.atmRob.split(":");
    const r = await api("/api/atm/rob", { target, method });
    if (r.code === 200) {
      const verb = t(r.j.method === "bomb" ? "atm_rob_verb_bomb" : "atm_rob_verb_rob");
      const what = t(r.j.target === "bank" ? "atm_rob_what_bank" : "atm_rob_what_atm");
      if (r.j.win) logEvent(r.j.method === "bomb" ? "bomb_boom" : "heist", t("atm_rob_win", { verb, what, cash: fmt(r.j.cash), xp: r.j.xp, rep: r.j.rep, lvl: r.j.leveled ? t("level_up") : "" }));
      else logEvent("hospital", t("atm_rob_fail", { verb, what, dmg: r.j.dmg }), false);
    } else errLog(r.j);
    await refreshMe(); pageAtm(targetEl);
  });
  const btnBankTake = targetEl.querySelector("#btn-bank-takeover");
  if (btnBankTake) btnBankTake.onclick = async () => {
    const r = await api("/api/atm/takeover", {});
    if (r.code === 200) { logEvent("bank_takeover", t("atm_takeover_log")); await loadChat(); }
    else errLog(r.j);
    await refreshMe(); pageAtm(targetEl);
  };
  targetEl.querySelectorAll("[data-bank-rate]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/atm/rate", { rate: Number(b.dataset.bankRate) });
    if (r.code === 200) log(t("atm_rate_log", { rate: Math.round(r.j.rate * 100) }));
    else errLog(r.j);
    await refreshMe(); pageAtm(targetEl);
  });
}

// ---------- Territorier ----------
async function pageTerritories() {
  const { code, j } = await api("/api/territories");
  if (code !== 200) return;
  const rows = j.territories.map((tr) => {
    const owner = tr.owner ? `[${escapeHtml(tr.owner.tag)}] ${escapeHtml(tr.owner.name)}` : t("terr_unclaimed");
    const can = j.myGang && !tr.owned_by_me;
    return `<div class="shop-row ${tr.owned_by_me ? "equipped" : ""}">
      <span><b>${escapeHtml(tr.name)}</b><br/><span class="muted">${t("terr_meta", { owner, income: fmt(tr.income), rep: tr.minRep })}</span></span>
      <span class="price">${fmt(tr.claimCost)} 💵</span>
      ${tr.owned_by_me ? `<span class="tag">${t("terr_yours")}</span>` :
        can ? `<button class="btn btn-sm" data-claim="${tr.id}">${tr.owner ? t("terr_takeover") : t("terr_claim")}</button>` :
        `<span class="muted">${t("terr_need_gang")}</span>`}
    </div>`;
  }).join("");
  content.innerHTML = `${GFX.territoryMap(j.territories)}<div class="panel"><h2>${t("terr_title")}</h2>
    <p class="muted">${t("terr_desc")}</p>
    ${!j.myGang ? `<div class="banner inj-banner">${t("terr_banner")} <button class="btn btn-sm" data-go="gang">${t("ov_btn_gang")}</button></div>` : ""}
    <div class="list">${rows}</div></div>`;
  bindGo();
  content.querySelectorAll("[data-claim]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/territories/claim", { territoryId: b.dataset.claim });
    if (r.code === 200) log(t("terr_claimed_log", { gang: r.j.gang, territory: r.j.territory }));
    else errLog(r.j);
    await refreshMe(); pageTerritories();
  });
}

// ---------- Diktator ----------
async function pageDictator() {
  const r = await api("/api/dictator");
  if (r.code !== 200) { errLog(r.j, t("dict_load_err")); return; }
  const { dictator, is_dictator, meets_req, owns_all_territories, min_level, coup_cost, coup_energy } = r.j;

  const statusHtml = dictator
    ? `<div class="panel">
        <h3>${t("dict_current", { alias: escapeHtml(dictator.alias) })}${dictator.gang_name ? ` <span class="muted">${escapeHtml(dictator.gang_name)}</span>` : ""}</h3>
        <p class="muted">${t("dict_tax_info", { level: dictator.level, rate: dictator.tax_rate })}</p>
        ${is_dictator ? `<p>${t("dict_treasury", { treasury: fmt(dictator.treasury) })}</p>` : ""}
      </div>`
    : `<div class="panel">
        <h3>${t("dict_none_title")}</h3>
        <p class="muted">${t("dict_none_desc", { min: min_level })}</p>
      </div>`;

  let controlsHtml = "";
  if (is_dictator) {
    controlsHtml = `
      <div class="panel">
        <h3>${t("dict_power_title")}</h3>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px;">
          <label for="taxInput">${t("dict_tax_label")}</label>
          <input id="taxInput" type="number" min="0" max="25" value="${dictator.tax_rate}" style="width:80px;">
          <button id="setTaxBtn" class="btn btn-primary">${t("dict_set_tax")}</button>
        </div>
        <div class="row-actions">
          <button id="claimTaxBtn" class="btn btn-primary" ${dictator.treasury <= 0 ? "disabled" : ""}>${t("dict_claim_btn", { treasury: fmt(dictator.treasury) })}</button>
          <button id="abdicateBtn" class="btn btn-ghost">${t("dict_abdicate_btn")}</button>
        </div>
      </div>`;
  } else {
    const reqText = meets_req
      ? `<span style="color:var(--ok,#4ade80)">${t("dict_req_ok", { min: min_level, all: owns_all_territories ? t("dict_all_terr") : "" })}</span>`
      : `<span class="muted">${t("dict_req_no", { min: min_level })}</span>`;
    controlsHtml = `
      <div class="panel">
        <h3>⚔️ ${dictator ? t("dict_overthrow_title") : t("dict_coup_title")}</h3>
        <p>${reqText}</p>
        <p class="muted">${t("dict_cost_info", { cost: fmt(coup_cost), en: coup_energy, hint: dictator ? t("dict_overthrow_hint") : "" })}</p>
        <button id="coupBtn" class="btn btn-primary" ${!meets_req ? "disabled" : ""}>${dictator ? t("dict_overthrow_btn") : t("dict_coup_btn")}</button>
      </div>`;
  }

  content.innerHTML = `
    ${GFX.pageBanner("dictator", { dictator })}
    <h2>${t("dict_title")}</h2>
    ${statusHtml}
    ${controlsHtml}
  `;

  content.querySelector("#coupBtn")?.addEventListener("click", async () => {
    const res = await api("/api/dictator/coup", {});
    if (res.code !== 200) { errLog(res.j, t("dict_coup_err")); return; }
    logEvent(res.j.success ? "dictator" : "jail", trServerMsg(res.j.message), res.j.success);
    await refreshMe();
    await loadChat();
    await pageDictator();
  });

  content.querySelector("#setTaxBtn")?.addEventListener("click", async () => {
    const tax_rate = Number(content.querySelector("#taxInput").value);
    const res = await api("/api/dictator/tax", { tax_rate });
    if (res.code !== 200) { errLog(res.j, t("dict_tax_err")); return; }
    log(t("dict_tax_set_log", { rate: res.j.tax_rate }));
    await refreshMe();
    await pageDictator();
  });

  content.querySelector("#claimTaxBtn")?.addEventListener("click", async () => {
    const res = await api("/api/dictator/claim", {});
    if (res.code !== 200) { errLog(res.j, t("dict_claim_err")); return; }
    log(t("dict_claim_log", { amt: fmt(res.j.claimed) }));
    await refreshMe();
    await pageDictator();
  });

  content.querySelector("#abdicateBtn")?.addEventListener("click", async () => {
    const res = await api("/api/dictator/abdicate", {});
    if (res.code !== 200) { errLog(res.j, t("dict_abd_err")); return; }
    log(t("dict_abd_log"));
    await refreshMe();
    await pageDictator();
  });
}

// ---------- Polisjakt ----------
async function pageWanted() {
  const { code, j } = await api("/api/wanted");
  if (code !== 200) return;
  const levels = j.labels.map((l) =>
    `<div class="wanted-lvl ${j.wanted >= l.min ? "active" : ""}"><b>${escapeHtml(trName(l.name))}</b> <span class="muted">${t("wanted_from", { min: l.min })}</span></div>`
  ).join("");
  content.innerHTML = `${GFX.pageBanner("wanted", { wanted: j.wanted })}<div class="panel"><h2>${t("wanted_title")}</h2>
    <p class="muted">${t("wanted_desc", { min: j.huntMin })}</p>
    ${j.hunting ? `<div class="banner wanted-banner">${t("wanted_sirens")}</div>` : ""}
    ${j.chase ? `<div class="banner inj-banner">${t("wanted_chase_banner")} <button class="btn btn-sm" data-go="chase">${t("banner_continue")} →</button></div>` : ""}
    <div class="stats-grid">
      <div class="statbox"><span>${t("wanted_level")}</span><b>${j.wanted}</b></div>
      <div class="statbox"><span>${t("wanted_status")}</span><b>${escapeHtml(trName(j.label))}</b></div>
    </div>
    <div class="wanted-levels">${levels}</div>
    <div class="actions">
      <button class="btn btn-danger" id="fleePolice" ${!j.hunting || !j.hasCar || j.chase ? "disabled" : ""}>
        ${t("wanted_flee_btn")}
      </button>
      <button class="btn btn-primary" id="reduceWanted" ${j.wanted <= 0 ? "disabled" : ""}>
        ${t("wanted_bribe_btn", { cost: fmt(j.reduceCost) })}
      </button>
      ${!j.hasCar ? `<button class="btn" data-go="cars">${t("wanted_get_car")}</button>` : ""}
    </div></div>`;
  bindGo();
  $("fleePolice").onclick = async () => {
    const r = await api("/api/wanted/flee", {});
    if (r.code === 200) { log(t("wanted_flee_log")); await refreshMe(); go("chase"); }
    else errLog(r.j);
  };
  $("reduceWanted").onclick = async () => {
    const r = await api("/api/wanted/reduce", {});
    if (r.code === 200) log(t("wanted_bribe_log", { reduced: r.j.reduced, cost: fmt(r.j.cost) }));
    else errLog(r.j);
    await refreshMe(); pageWanted();
  };
}

// ---------- Privatmeddelanden ----------
async function pagePm() {
  const { code, j } = await api("/api/pm");
  if (code !== 200) return;
  await api("/api/pm/read", {});
  await refreshMe();

  const opts = j.players.map((p) => `<option value="${p.id}">${escapeHtml(p.alias)}</option>`).join("");
  const inbox = j.inbox.map((m) =>
    `<div class="pm-row ${m.read ? "" : "unread"}"><b>${escapeHtml(m.from_alias)}</b> <span class="muted">${ago(m.created_at)}</span><br/>${escapeHtml(m.msg)}</div>`
  ).join("") || `<p class="muted">${t("pm_inbox_empty")}</p>`;
  const sent = j.sent.map((m) =>
    `<div class="pm-row"><b>→ ${escapeHtml(m.to_alias)}</b> <span class="muted">${ago(m.created_at)}</span><br/>${escapeHtml(m.msg)}</div>`
  ).join("") || `<p class="muted">${t("pm_sent_empty")}</p>`;

  content.innerHTML = `${GFX.pageBanner("pm")}<div class="panel"><h2>${t("pm_title")}</h2>
    <div class="bank-actions" style="margin-bottom:14px">
      <select id="pmTo">${opts || `<option value="">${t("pm_no_players")}</option>`}</select>
      <input id="pmMsg" placeholder="${t("pm_ph")}" maxlength="400" style="flex:1;min-width:160px" />
      <button class="btn btn-primary" id="pmSend">${t("send")}</button>
    </div>
    <div class="two-col">
      <div><h3>${t("pm_inbox")}</h3><div class="list">${inbox}</div></div>
      <div><h3>${t("pm_sent")}</h3><div class="list">${sent}</div></div>
    </div></div>`;

  $("pmSend").onclick = async () => {
    const r = await api("/api/pm", { toId: Number($("pmTo").value), msg: $("pmMsg").value });
    if (r.code === 200) { log(t("pm_sent_log", { to: r.j.to })); $("pmMsg").value = ""; }
    else errLog(r.j);
    pagePm();
  };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------- Bank ----------
function pageBank() {
  const atmBox = document.createElement("div");
  content.innerHTML = `${GFX.pageBanner("bank")}<div class="panel"><h2>${t("bank_title")}</h2>
    <p class="muted">${t("bank_desc")}</p>
    <div class="bank-grid">
      <div class="statbox">${t("bank_cash")}<br/><b>${fmt(ME.cash)} 💵</b></div>
      <div class="statbox">${t("bank_bank")}<br/><b>${fmt(ME.bank)} 🏦</b></div>
    </div>
    <div class="bank-actions">
      <input id="bankAmt" type="number" min="1" placeholder="${t("gang_amt_ph")}" />
      <button class="btn" id="dep">${t("gang_dep")}</button>
      <button class="btn" id="wd">${t("gang_wd")}</button>
    </div></div>`;
  async function act(action) {
    const amt = Number($("bankAmt").value);
    const r = await api("/api/bank", { action, amount: amt });
    if (r.code === 200) log(t(action === "deposit" ? "bank_dep_log" : "bank_wd_log", { amt: fmt(amt) }));
    else errLog(r.j);
    await refreshMe(); pageBank();
  }
  $("dep").onclick = () => act("deposit");
  $("wd").onclick = () => act("withdraw");
  content.appendChild(atmBox);
  pageAtm(atmBox);
}

// ---------- Ranking ----------
async function pageLeaderboard() {
  const { code, j } = await api("/api/leaderboard");
  if (code !== 200) return;
  const rows = (list, valKey) => list.map((x) => `<tr ${ME && x.alias === ME.alias ? 'class="you"' : ""}>
    <td>${x.rank}</td><td><span class="row-with-icon">${GFX.miniAvatar(x.alias, x.is_bot)}<span>${escapeHtml(x.alias)} ${x.is_bot ? '<span class="muted">(NPC)</span>' : ""}</span></span></td><td>${x.level}</td>
    <td>${fmt(x[valKey])}${x.label ? ` <span class="muted">${escapeHtml(trName(x.label))}</span>` : ""}</td></tr>`).join("");
  content.innerHTML = `${GFX.pageBanner("leaderboard")}<div class="panel"><h2>${t("lb_title")}</h2>
    <div class="two-col">
      <div><h3>${t("lb_wealth")}</h3><table><tr><th>#</th><th>${t("lb_alias")}</th><th>${t("lb_level")}</th><th>💵</th></tr>${rows(j.wealth, "value")}</table></div>
      <div><h3>${t("lb_rep")}</h3><table><tr><th>#</th><th>${t("lb_alias")}</th><th>${t("lb_level")}</th><th>⭐</th></tr>${rows(j.honor, "rep")}</table></div>
    </div>
    <h3>${t("lb_wanted")}</h3>
    <table><tr><th>#</th><th>${t("lb_alias")}</th><th>${t("lb_level")}</th><th>🚨</th></tr>${rows(j.wanted || [], "wanted")}</table>
  </div>`;
}

// ---------- Admin ----------
function adminApi(url, body) {
  return fetch(url, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json", "x-admin-pw": admPass } : { "x-admin-pw": admPass },
    body: body ? JSON.stringify(body) : undefined,
  }).then((r) => r.json().catch(() => ({})).then((j) => ({ code: r.status, j })));
}

async function pageAdmin() {
  if (!admPass) {
    content.innerHTML = `
      <div class="panel" style="max-width:360px">
        <h2>${t("adm_title")}</h2>
        <p class="muted">${t("adm_locked_desc")}</p>
        <input id="admPassIn" type="password" placeholder="${t("adm_pw_ph")}" style="width:100%;padding:10px;border:1px solid var(--border);border-radius:8px;background:var(--bg2);color:var(--text);margin-bottom:12px" />
        <button class="btn btn-primary" id="admUnlock">${t("adm_unlock")}</button>
      </div>`;
    $("admUnlock").onclick = async () => {
      admPass = $("admPassIn").value;
      const test = await adminApi("/api/admin/players");
      if (test.code !== 200) { admPass = ""; log(`⚠️ ${trServerMsg(test.j.error) || t("adm_wrong_pw")}`, false); return; }
      log(t("adm_unlocked"));
      await pageAdmin();
    };
    return;
  }

  const res = await adminApi("/api/admin/players");
  if (res.code !== 200) { admPass = ""; await pageAdmin(); return; }
  const opts = res.j.players.map((p) =>
    `<option value="${escapeHtml(p.username)}">${escapeHtml(p.alias)} (${escapeHtml(p.username)}) – ${t("top_level", { level: p.level })} · ${fmt(p.cash)}💵</option>`).join("");
  content.innerHTML = `
    <div class="panel">
      <h2>${t("adm_panel_title")}</h2>
      <p class="muted"><a href="javascript:void(0)" id="admLock">${t("adm_lock_link")}</a></p>
      <div class="admin-grid">
        <label>${t("adm_player")}<select id="admUser">${opts}</select></label>
        <label>${t("adm_cash")} <input id="admCash" type="number" value="1000000" /></label>
        <label>${t("adm_bank")} <input id="admBank" type="number" value="0" /></label>
        <label>${t("adm_rep")} <input id="admRep" type="number" value="0" /></label>
        <label>${t("adm_xp")} <input id="admXp" type="number" value="0" /></label>
        <label>${t("adm_level")} <input id="admLevel" type="number" value="" placeholder="${t("adm_leave_empty")}" /></label>
        <label>${t("adm_energy")} <input id="admEnergy" type="number" value="" placeholder="max" /></label>
        <label>${t("adm_health")} <input id="admHealth" type="number" value="" placeholder="max" /></label>
      </div>
      <div class="actions">
        <button class="btn btn-primary" id="admApply">${t("adm_apply")}</button>
        <button class="btn" id="admTop">${t("adm_fill_en")}</button>
        <button class="btn" id="admAll">${t("adm_boost")}</button>
      </div>
    </div>`;

  const val = () => ({
    username: $("admUser").value,
    cash: $("admCash").value, bank: $("admBank").value, rep: $("admRep").value,
    xp: $("admXp").value, level: $("admLevel").value,
    energy: $("admEnergy").value, health: $("admHealth").value,
  });
  async function send(payload) {
    const r = await adminApi("/api/admin/grant", payload);
    if (r.code === 200) log(`🛠️ ${r.j.alias}: ${fmt(r.j.cash)}💵 ${t("top_level", { level: r.j.level })}`);
    else errLog(r.j);
    await refreshMe(); pageAdmin();
  }
  $("admApply").onclick = () => send(val());
  $("admTop").onclick = () => send({ ...val(), cash: 0, bank: 0, rep: 0, xp: 0, level: "", energy: "", health: "" });
  $("admAll").onclick = () => send({ ...val(), cash: 1000000, bank: 0, rep: 0, xp: 0, level: "", energy: "", health: "" });
  $("admLock").onclick = () => { admPass = ""; pageAdmin(); };
}

// ---------- Routing ----------
async function go(page) {
  currentPage = page;
  document.querySelectorAll(".nav").forEach((n) => n.classList.toggle("active", n.dataset.page === page));
  try {
    if (page === "overview") await pageOverview();
    else if (page === "crimes") await pageCrimes();
    else if (page === "quests") await pageQuests();
    else if (page === "train") await pageTrain();
    else if (page === "attack") await pageAttack();
    else if (page === "chase") await pageChase();
    else if (page === "heist") await pageHeist();
    else if (page === "bombs") await pageBombs();
    else if (page === "jail") await pageJail();
    else if (page === "hospital") await pageHospital();
    else if (page === "shop") await pageShop();
    else if (page === "cars") await pageCars();
    else if (page === "gang") await pageGang();
    else if (page === "territories") await pageTerritories();
    else if (page === "restaurants") await pageRestaurants();
    else if (page === "hotels") await pageHotels();
    else if (page === "atm") await pageAtm();
    else if (page === "dictator") await pageDictator();
    else if (page === "wanted") await pageWanted();
    else if (page === "pm") await pagePm();
    else if (page === "bank") pageBank();
    else if (page === "leaderboard") await pageLeaderboard();
    else if (page === "admin") await pageAdmin();
  } catch (e) { if (e.message === "utloggad") return; }
}

// ---------- Chatt ----------
async function loadChat() {
  const { code, j } = await api("/api/chat");
  if (code !== 200) return;
  const cityItems = j.msgs.filter((m) => m.alias === "STADEN");
  latestNews = cityItems;
  let maxId = lastSeenNewsId;
  for (const item of cityItems) {
    const id = Number(item.id || 0);
    if (newsInitialized && id > lastSeenNewsId) {
      showNewsToast(item);
    }
    if (id > maxId) maxId = id;
  }
  lastSeenNewsId = maxId;
  newsInitialized = true;
  if (currentPage === "overview") renderOverviewNews();
  $("chatList").innerHTML = j.msgs.map((m) => {
    const isCity = m.alias === "STADEN";
    const alias = isCity ? t("city_alias") : escapeHtml(m.alias);
    const body = isCity ? escapeHtml(trServerMsg(m.msg)) : escapeHtml(m.msg);
    return `<span class="chat-msg"><b>${alias}:</b> ${body}</span>`;
  }).join(" ");
}
$("chatForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = $("chatInput").value;
  if (!msg.trim()) return;
  const r = await api("/api/chat", { msg });
  if (r.code === 200) { $("chatInput").value = ""; await loadChat(); }
});

// ---------- Init ----------
$("logoutBtn").onclick = async () => { await api("/api/auth/logout", {}); location.href = "/"; };
document.querySelectorAll(".nav").forEach((n) => n.onclick = () => go(n.dataset.page));

(async function init() {
  applyStaticUi();
  await refreshMe();
  if (!ME) return;
  applyStaticUi();
  go("overview");
  await loadChat();
  chatTimer = setInterval(async () => {
    await refreshMe();
    await loadChat();
  }, 30000);
})();
