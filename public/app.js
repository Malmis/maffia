// =============================================================
//  MAFFIA – frontend
// =============================================================
"use strict";

const $ = (id) => document.getElementById(id);
const content = $("content");

let ME = null;
let currentPage = "overview";
let chatTimer = null;
let admPass = "";
let bombPreselect = null;

const fmt = (n) => Math.round(n).toLocaleString("sv-SE");
const ago = (ts) => {
  const m = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (m < 1) return "nyss";
  if (m < 60) return `${m} min sedan`;
  return `${Math.floor(m / 60)} h sedan`;
};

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

function log(msg, ok = true) {
  $("log").innerHTML = `<div class="log-msg ${ok ? "ok" : "err"}">${msg}</div>` + $("log").innerHTML;
}

async function refreshMe() {
  const { code, j } = await api("/api/me");
  if (code === 200) { ME = j; renderTop(); updateNavBadges(); }
}

function updateNavBadges() {
  document.querySelectorAll(".nav").forEach((n) => {
    if (n.dataset.page === "pm") {
      n.textContent = ME?.unread_pm > 0 ? `✉️ Meddelanden (${ME.unread_pm})` : "✉️ Meddelanden";
    }
    if (n.dataset.page === "jail" && ME?.jail_until > Date.now()) {
      n.classList.add("nav-alert");
    } else if (n.dataset.page === "jail") {
      n.classList.remove("nav-alert");
    }
    if (n.dataset.page === "bombs") {
      const t = ME?.bomb_threats || 0;
      n.textContent = t > 0 ? `🧨 Bomber (${t} hot!)` : "🧨 Bomber";
      n.classList.toggle("nav-alert", t > 0);
    }
  });
}

function renderTop() {
  const u = ME;
  const hpPct = Math.round((u.health / u.max_health) * 100);
  const enPct = Math.round((u.energy / u.max_energy) * 100);
  $("topStats").innerHTML = `
    <span class="stat"><b>${u.alias}</b> – nivå ${u.level} · ${u.rank}</span>
    <span class="stat">💵 ${fmt(u.cash)}</span>
    <span class="stat">🏦 ${fmt(u.bank)}</span>
    <span class="stat">⭐ ${fmt(u.reputation)}</span>
    <span class="stat" title="${u.wanted_label}">🚨 ${u.wanted}</span>
    ${u.gang ? `<span class="stat">🖤 [${u.gang.tag}]</span>` : ""}
    ${u.car ? `<span class="stat">🚗 ${u.car.name}</span>` : ""}
    <span class="barwrap"><span class="barlabel">HP</span><span class="bar"><span class="fill hp" style="width:${hpPct}%"></span></span>${u.health}/${u.max_health}</span>
    <span class="barwrap"><span class="barlabel">EN</span><span class="bar"><span class="fill en" style="width:${enPct}%"></span></span>${u.energy}/${u.max_energy}</span>
  `;
}

function statusBanner(u) {
  let out = "";
  if (u.jail_until > Date.now()) {
    out += `<div class="banner jail-banner">🔒 Du sitter i FÄNGELSE. Släpps om ${Math.ceil((u.jail_until - Date.now()) / 60000)} min. <button class="btn btn-sm" data-go="jail">Öppna fängelse</button></div>`;
  } else if (u.injured_until > Date.now()) {
    const healCost = 2500 + (u.level || 1) * 500;
    out += `<div class="banner inj-banner">🏥 Du ligger på SJUKHUS! Utskrivning om ${Math.ceil((u.injured_until - Date.now()) / 1000)} sek. <button class="btn btn-sm" onclick="healAtHospital()">💊 Betala vård (${fmt(healCost)} 💵)</button></div>`;
  }
  if (u.police_hunting) {
    out += `<div class="banner wanted-banner">🚨 Polisen är efter dig (${u.wanted_label}, ${u.wanted})!
      <button class="btn btn-sm btn-danger" data-go="chase">Fly med bil</button>
      <button class="btn btn-sm" data-go="wanted">Polisjakt</button></div>`;
  } else if (u.wanted >= 15) {
    out += `<div class="banner wanted-banner">🚨 Wanted ${u.wanted} (${u.wanted_label}) – håll dig undan.</div>`;
  }
  if (u.chase_active) {
    out += `<div class="banner inj-banner">🏎️ Biljakt pågår! <button class="btn btn-sm btn-primary" data-go="chase">Fortsätt</button></div>`;
  }
  if (u.gang_war) {
    const w = u.gang_war;
    const mine = w.mine_is_a ? w.score_a : w.score_b;
    const theirs = w.mine_is_a ? w.score_b : w.score_a;
    const hrs = Math.max(0, Math.ceil((w.ends_at - Date.now()) / 3600000));
    out += `<div class="banner wanted-banner">⚔️ GÄNGKRIG: [${w.tag_a}] ${w.name_a} ${w.score_a}–${w.score_b} [${w.tag_b}] ${w.name_b} (ställning ${mine}–${theirs}) · ~${hrs}h kvar.
      <button class="btn btn-sm btn-danger" data-go="gang">Krigsläge</button>
      <button class="btn btn-sm" data-go="bombs">🧨 Bomber</button></div>`;
  }
  if (u.bomb_threats > 0) {
    out += `<div class="banner jail-banner">🧨 ${u.bomb_threats} bomb(er) tickar mot dig/ditt gäng! <button class="btn btn-sm btn-danger" data-go="bombs">Desarmera nu!</button></div>`;
  }
  if (u.health < u.max_health * 0.3) {
    out += `<div class="banner inj-banner">🩸 Du är för slagen för att agera – vänta på läkning.</div>`;
  }
  return out;
}

function bindGo() {
  document.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => go(b.dataset.go));
}
// Klickdelegation så banner-knappar funkar även utan bindGo()
content.addEventListener("click", (e) => {
  const b = e.target.closest("[data-go]");
  if (b) go(b.dataset.go);
});

window.healAtHospital = async () => {
  const r = await api("/api/hospital/heal");
  if (r.code === 200) {
    log(`🏥 Du betalade ${fmt(r.j.cost)} 💵 och skrevs ut från sjukhuset med full hälsa!`);
    await refreshMe();
    renderPage();
  } else {
    log(`⚠️ ${r.j.error}`, false);
  }
};

// ---------- Översikt ----------
async function pageOverview() {
  const u = ME;
  content.innerHTML = `
    <div class="panel hero">
      <h2>${u.alias} <span class="muted">(${u.rank})</span>
        ${u.gang ? `<span class="tag gang-tag">[${u.gang.tag}] ${u.gang.name}</span>` : ""}</h2>
      <p class="muted">Nivå <b>${u.level}</b> · XP ${fmt(u.xp)}/<b>${fmt(u.xp_needed)}</b>
        · Polisjakt: <b>${u.wanted_label}</b> (${u.wanted})</p>
      <div class="xpwrap"><div class="xpf" style="width:${Math.min(100, (u.xp / u.xp_needed) * 100)}%"></div></div>
      <div class="stats-grid">
        <div class="statbox"><span>Attack</span><b>${fmt(u.attack)}</b></div>
        <div class="statbox"><span>Försvar</span><b>${fmt(u.defense)}</b></div>
        <div class="statbox"><span>Styrka</span><b>${u.styrka}</b></div>
        <div class="statbox"><span>Försvarsskillnad</span><b>${u.forsvar}</b></div>
        <div class="statbox"><span>Vapenskada</span><b>${u.weapon_atk}</b></div>
        <div class="statbox"><span>Försvarsutrustning</span><b>${u.armor_def}</b></div>
        <div class="statbox"><span>Rykte</span><b>${fmt(u.reputation)}</b></div>
        <div class="statbox"><span>Förmögenhet</span><b>${fmt(u.net_worth)}</b></div>
        <div class="statbox"><span>Brott</span><b>${fmt(u.stat_crimes || 0)}</b></div>
        <div class="statbox"><span>Attacker</span><b>${fmt(u.stat_attacks || 0)}</b></div>
        <div class="statbox"><span>Utpressningar</span><b>${fmt(u.stat_extorts || 0)}</b></div>
        <div class="statbox"><span>Bakhåll</span><b>${fmt(u.stat_ambushes || 0)}</b></div>
        <div class="statbox"><span>Rån</span><b>${fmt(u.stat_heists || 0)}</b></div>
        <div class="statbox"><span>Bomber satta</span><b>${fmt(u.stat_bombs || 0)}</b></div>
      </div>
      ${statusBanner(u)}
    </div>
    <div class="panel">
      <h3>Vad gör du härnäst?</h3>
      <p>Begå <b>brott</b>, klara <b>dagliga uppdrag</b>, bygg <b>gäng</b>, ta <b>territorier</b> och håll
      dig undan polisen. Bilar ger bonus på brott och rymning.</p>
      <div class="actions">
        <button class="btn btn-primary" data-go="crimes">Begå brott</button>
        <button class="btn" data-go="chase">Biljakt</button>
        <button class="btn" data-go="heist">Råna ställen</button>
        <button class="btn" data-go="bombs">🧨 Bomber</button>
        <button class="btn" data-go="gang">Gäng</button>
      </div>
    </div>`;
  bindGo();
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
        <b>${c.name}</b>
        <span class="muted">Nivå ${c.minLevel} · ${c.energy} EN · ${fmt(c.cash[0])}–${fmt(c.cash[1])} 💵 · +${c.rep} ⭐ · 🚨+${c.wanted || 1}</span>
      </div>
      <button class="btn" data-crime="${c.id}" ${!can ? "disabled" : ""}>${locked ? "🔒" : can ? "Utför" : "Kräver energi"}</button>
    </div>`;
  }).join("");
  content.innerHTML = `<div class="panel"><h2>💥 Brott</h2>
    <p class="muted">Energi krävs. Misslyckade brott kan ge skador eller fängelse – högre wanted = högre risk.
    ${ME.car ? `Din bil <b>${ME.car.name}</b> ger +${Math.round(ME.car.crimeBonus * 100)}% brottbonus.` : "Köp en bil för bonus."}</p>
    ${statusBanner(ME)}
    <div class="list">${rows}</div></div>
  <div class="panel"><h3>🔫 Rysk Roulette (Underjordiskt spel)</h3>
    <p class="muted">5/6 chans att vinna +50% av insatsen och +2⭐. 1/6 chans att bli skjuten (-35❤️ och förlorad insats).</p>
    <div class="row-actions">
      <button class="btn btn-sm" data-roulette="5000">Satsa 5 000 💵</button>
      <button class="btn btn-sm" data-roulette="25000">Satsa 25 000 💵</button>
      <button class="btn btn-danger btn-sm" data-roulette="100000">Satsa 100 000 💵</button>
    </div>
  </div>
  <div class="panel"><h3>🎯 Lönnmordskontrakt</h3>
    <p class="muted">Kräver 30⚡. Hög risk, men ger 15 000–45 000 💵, +40 XP och +8⭐ vid träff.</p>
    <button class="btn btn-danger" id="btn-hitman">Ta kontrakt (30⚡)</button>
  </div>
  <div class="panel"><h3>💋 Nattliv: Eskort & Hallick</h3>
    <p class="muted">Jobba på gatan eller driv din egen verksamhet som hallick. Risk för polisrazzia ökar med wanted.</p>
    <div class="row-actions">
      <button class="btn btn-sm" data-vicework="escort">💋 Jobba som eskort (15⚡)</button>
      <button class="btn btn-danger btn-sm" data-vicework="pimp">🎩 Agera hallick (25⚡)</button>
      <button class="btn btn-sm" data-underworld="kiosk">☎️ Öppna telefonkiosk på stan (15 000 💵, 15⚡)</button>
      <button class="btn btn-danger btn-sm" data-underworld="drugs">💊 Sprid ut mer droger (20⚡)</button>
    </div>
  </div>`;
  content.querySelectorAll("[data-crime]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/crime", { crimeId: b.dataset.crime });
    if (r.code === 200) {
      const d = r.j;
      if (d.success) log(`✅ ${d.crime}: +${fmt(d.cash)} 💵, +${d.xp} XP, +${d.rep} ⭐, 🚨+${d.wanted}${d.leveled ? " – NIVÅUPP! 🎉" : ""}`);
      else if (d.jailed) log(`🚨 ${d.crime} misslyckades – fängelse i ~${d.jailInfo.min} min!`, false);
      else log(`❌ ${d.crime} misslyckades – du skadades!`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageCrimes();
  });
  content.querySelectorAll("[data-roulette]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/roulette", { bet: Number(b.dataset.roulette) });
    if (r.code === 200) {
      if (r.j.win) log(`🔫 Klick! Du överlevde Rysk Roulette och vann +${fmt(r.j.profit)} 💵 (+2⭐)!`);
      else log(`💥 PANG! Du blev skjuten i Rysk Roulette (-${fmt(r.j.bet)} 💵, -35❤️)!`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageCrimes();
  });
  const btnHitman = content.querySelector("#btn-hitman");
  if (btnHitman) btnHitman.onclick = async () => {
    const r = await api("/api/hitman", {});
    if (r.code === 200) {
      if (r.j.win) log(`🎯 Kontrakt utfört! +${fmt(r.j.reward)} 💵, +${r.j.xp} XP, +${r.j.rep} ⭐${r.j.leveled ? " – NIVÅUPP! 🎉" : ""}`);
      else log(`❌ Kontraktet misslyckades – målet sköt tillbaka (-${r.j.dmg}❤️)!`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageCrimes();
  };
  content.querySelectorAll("[data-vicework]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/vice-work", { mode: b.dataset.vicework });
    if (r.code === 200) {
      const d = r.j;
      const label = d.mode === "pimp" ? "🎩 Hallick" : "💋 Eskort";
      if (d.win) log(`${label}: +${fmt(d.cash)} 💵, +${d.xp} XP, +${d.rep} ⭐, 🚨+${d.wanted}${d.leveled ? " – NIVÅUPP! 🎉" : ""}`);
      else log(`🚨 ${label}: Polisrazzia! Du skadades (-${d.dmg}❤️, 🚨+2).`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageCrimes();
  });
  content.querySelectorAll("[data-underworld]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/underworld", { action: b.dataset.underworld });
    if (r.code === 200) {
      if (r.j.action === "kiosk") log(`☎️ Telefonkiosk på stan gav +${fmt(r.j.profit)} 💵 i nettovinst!`);
      else if (r.j.win) log(`💊 Du spred ut droger på stan och tjänade ${fmt(r.j.cash)} 💵!`);
      else log(`🚨 Polisrazzia under drogutdelningen (-${r.j.dmg}❤️)!`, false);
    } else log(`⚠️ ${r.j.error}`, false);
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
    if (q.claimed) btn = `<span class="tag">Hämtad</span>`;
    else if (q.completed) btn = `<button class="btn btn-primary btn-sm" data-claim="${q.id}">Hämta belöning</button>`;
    else btn = `<span class="muted">${fmt(q.progress)}/${fmt(q.target)}</span>`;
    return `<div class="quest-row">
      <div class="quest-info">
        <b>${q.name}</b>
        <span class="muted">Belöning: ${fmt(q.rewardCash)} 💵 · ${q.rewardXp} XP · ${q.rewardRep} ⭐</span>
        <div class="xpwrap"><div class="xpf" style="width:${pct}%"></div></div>
      </div>
      ${btn}
    </div>`;
  }).join("") || '<p class="muted">Inga uppdrag idag.</p>';
  content.innerHTML = `<div class="panel"><h2>🎯 Dagliga uppdrag</h2>
    <p class="muted">Nya uppdrag varje dag (${j.day}). Klara dem för extra belöningar.</p>
    <div class="list">${rows}</div></div>`;
  content.querySelectorAll("[data-claim]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/quests/claim", { id: Number(b.dataset.claim) });
    if (r.code === 200) log(`🎯 Uppdrag klart! +${fmt(r.j.cash)} 💵, +${r.j.xp} XP, +${r.j.rep} ⭐${r.j.leveled ? " – NIVÅUPP!" : ""}`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageQuests();
  });
}

// ---------- Träning ----------
async function pageTrain() {
  await api("/api/train");
  const costS = 200 + ME.styrka * 80;
  const costF = 200 + ME.forsvar * 80;
  content.innerHTML = `<div class="panel"><h2>🏋️ Träning</h2>
    <p class="muted">Kostar 15 EN + pengar. Kostnaden stiger med din nivå.</p>
    ${statusBanner(ME)}
    <div class="train-grid">
      <div class="train-card"><h3>Styrka</h3><p>Nuvarande: <b>${ME.styrka}</b></p><p class="muted">Ökar din attack.</p>
        <button class="btn btn-primary" id="trainS">Träna (${fmt(costS)} 💵)</button></div>
      <div class="train-card"><h3>Försvar</h3><p>Nuvarande: <b>${ME.forsvar}</b></p><p class="muted">Ökar ditt försvar.</p>
        <button class="btn btn-primary" id="trainF">Träna (${fmt(costF)} 💵)</button></div>
    </div></div>`;
  $("trainS").onclick = async () => { const r = await api("/api/train", { stat: "styrka" }); afterTrain(r, "styrka"); };
  $("trainF").onclick = async () => { const r = await api("/api/train", { stat: "forsvar" }); afterTrain(r, "försvar"); };
}
async function afterTrain(r, label) {
  if (r.code === 200) log(`💪 Tränade ${label} (+1)!`);
  else log(`⚠️ ${r.j.error}`, false);
  await refreshMe(); pageTrain();
}

// ---------- Attacker ----------
async function pageAttack() {
  const { code, j } = await api("/api/targets");
  if (code !== 200) return;
  const rows = j.targets.map((t) => `
    <div class="target">
      <div><b>${t.alias}</b> ${t.is_bot ? '<span class="muted">(NPC)</span>' : ""}
        ${t.same_gang ? '<span class="tag">Gäng</span>' : ""}
        ${t.wanted >= 15 ? `<span class="muted">🚨${t.wanted}</span>` : ""}</div>
      <div class="muted">Nivå ${t.level} · Försvar ${fmt(t.def)} · 📦 ~${fmt(t.cash)}</div>
      <div class="row-actions">
        <button class="btn btn-danger btn-sm" data-target="${t.id}" ${t.same_gang ? "disabled" : ""}>Attackera</button>
        <button class="btn btn-sm" data-extort="${t.id}" ${t.same_gang ? "disabled" : ""}>Utpressa (15⚡)</button>
        <button class="btn btn-danger btn-sm" data-ambush="${t.id}" ${t.same_gang ? "disabled" : ""}>Bakhåll (25⚡)</button>
        <button class="btn btn-sm" data-carjack="${t.id}" ${t.same_gang ? "disabled" : ""}>🚗 Stjäl bil (25⚡)</button>
        <button class="btn btn-danger btn-sm" data-kidnap="${t.id}" ${t.same_gang ? "disabled" : ""}>🚐 Kidnappa (30⚡)</button>
        <button class="btn btn-danger btn-sm" data-bomb="${t.id}" ${t.same_gang ? "disabled" : ""}>🧨 Bomba</button>
        <button class="btn btn-sm" data-give="${t.id}">💸 Ge pengar</button>
      </div>
    </div>`).join("");
  content.innerHTML = `<div class="panel"><h2>⚔️ Attacker</h2>
    <p class="muted">Stjäl kontanter. Under gängkrig ger attacker mot fiender krigspoäng.</p>
    ${statusBanner(ME)}
    <div class="list">${rows}</div></div>`;
  content.querySelectorAll("[data-target]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/attack", { targetId: Number(b.dataset.target) });
    if (r.code === 200) {
      const d = r.j;
      if (d.win) log(`⚔️ Du slog ned ${d.target} och stal ${fmt(d.steal)} 💵 (+${d.xp} XP, +${d.rep} ⭐)${d.leveled ? " – NIVÅUPP! 🎉" : ""}`);
      else if (d.jailed) log(`🚨 Du förlorade mot ${d.target} och åkte i fängelse!`, false);
      else log(`❌ Du förlorade mot ${d.target} och skadades.`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageAttack();
  });
  content.querySelectorAll("[data-extort]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/extort", { targetId: Number(b.dataset.extort) });
    if (r.code === 200) {
      const d = r.j;
      if (d.win) log(`💰 Du utpressade ${d.target} på ${fmt(d.steal)} 💵 (+${d.xp} XP, +${d.rep} ⭐)${d.leveled ? " – NIVÅUPP! 🎉" : ""}`);
      else log(`❌ Utpressningen mot ${d.target} misslyckades (-${d.dmg}❤️).`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageAttack();
  });
  content.querySelectorAll("[data-ambush]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/ambush", { targetId: Number(b.dataset.ambush) });
    if (r.code === 200) {
      const d = r.j;
      if (d.win) log(`🥷 Bakhållet mot ${d.target} lyckades! Du stal ${fmt(d.steal)} 💵 (+${d.xp} XP, +${d.rep} ⭐)${d.leveled ? " – NIVÅUPP! 🎉" : ""}`);
      else log(`❌ Bakhållet mot ${d.target} misslyckades (-${d.dmg}❤️).`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageAttack();
  });
  content.querySelectorAll("[data-carjack]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/carjack", { targetId: Number(b.dataset.carjack) });
    if (r.code === 200) {
      const d = r.j;
      if (d.win) {
        const extra = d.soldFor ? ` (du ägde den redan – såld för ${fmt(d.soldFor)} 💵)` : " (tillagd i ditt garage!)";
        log(`🚗 Du stal ${d.carName} från ${d.target}${extra} (+${d.xp} XP, +${d.rep} ⭐)${d.leveled ? " – NIVÅUPP! 🎉" : ""}`);
      } else log(`❌ Bilrånet mot ${d.target} misslyckades (-${d.dmg}❤️).`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageAttack();
  });
  content.querySelectorAll("[data-kidnap]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/kidnap", { targetId: Number(b.dataset.kidnap) });
    if (r.code === 200) {
      const d = r.j;
      if (d.win) log(`🚐 Du kidnappade en familjemedlem till ${d.target} och krävde ${fmt(d.ransom)} 💵 i lösen! (+${d.xp} XP, +${d.rep} ⭐)${d.leveled ? " – NIVÅUPP! 🎉" : ""}`);
      else log(`❌ Kidnappningen hos ${d.target} misslyckades (-${d.dmg}❤️).`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageAttack();
  });
  content.querySelectorAll("[data-bomb]").forEach((b) => b.onclick = () => {
    bombPreselect = { targetType: "player", targetId: String(b.dataset.bomb) };
    go("bombs");
  });
  content.querySelectorAll("[data-give]").forEach((b) => b.onclick = async () => {
    const amt = Number(prompt("Hur mycket pengar vill du ge?"));
    if (!amt || amt <= 0) return;
    const r = await api("/api/transfer", { targetId: Number(b.dataset.give), amount: amt });
    if (r.code === 200) log(`💸 Du gav ${fmt(r.j.amount)} 💵 till ${r.j.target}!`);
    else log(`⚠️ ${r.j.error}`, false);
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
    content.innerHTML = `<div class="panel chase-panel">
      <h2>🏎️ ${c.title}</h2>
      <p>Mål: <b>${c.targetName}</b> · Runda ${c.round}/${c.maxRounds} · Bil: ${c.carName}</p>
      <div class="chase-meters">
        <div><span>Avstånd ${Math.round(c.distance)}/${c.goal}</span>
          <div class="xpwrap"><div class="xpf" style="width:${distPct}%"></div></div></div>
        <div><span>Heat ${Math.round(c.heat)}/${c.maxHeat}</span>
          <div class="xpwrap"><div class="xpf heat" style="width:${heatPct}%"></div></div></div>
      </div>
      <div class="chase-log">${c.log.slice(-5).map((l) => `<div>${l}</div>`).join("")}</div>
      <div class="actions chase-actions">
        ${j.actions.map((a) => `<button class="btn btn-primary" data-act="${a.id}">${a.name}</button>`).join("")}
        <button class="btn btn-ghost" id="chaseAbort">Avbryt</button>
      </div>
    </div>`;
    content.querySelectorAll("[data-act]").forEach((b) => b.onclick = async () => {
      const r = await api("/api/chase/action", { action: b.dataset.act });
      if (r.code !== 200) { log(`⚠️ ${r.j.error}`, false); return; }
      if (r.j.result?.end) {
        if (r.j.result.win) log(`🏁 ${r.j.result.msg}`);
        else log(`💥 ${r.j.result.msg}`, false);
        await refreshMe();
        return pageChase();
      }
      await refreshMe();
      pageChase();
    });
    $("chaseAbort").onclick = async () => {
      await api("/api/chase/abort", {});
      log("Du avbryter jakten.", false);
      await refreshMe(); pageChase();
    };
    return;
  }

  const rivals = j.rivals.map((t) => `
    <div class="target">
      <div><b>${t.alias}</b> ${t.is_bot ? '<span class="muted">(NPC)</span>' : ""} · ${t.car}</div>
      <div class="muted">Nivå ${t.level} · fart ${t.speed}</div>
      <button class="btn btn-danger" data-rival="${t.id}" ${!j.car ? "disabled" : ""}>Jaga</button>
    </div>`).join("") || '<p class="muted">Inga bilister ute just nu.</p>';

  content.innerHTML = `<div class="panel"><h2>🏎️ Biljakt</h2>
    <p class="muted">Utrusta en bil och jaga konvojer, rivaler – eller fly från polisen.
      ${j.car ? `Du kör <b>${j.car.name}</b> (fart ${j.car.speed}).` : "<b>Ingen bil utrustad.</b>"}</p>
    ${statusBanner(ME)}
    ${j.cooldownLeft > 0 ? `<p class="muted">Cooldownoldown: ${Math.ceil(j.cooldownLeft / 1000)}s</p>` : ""}
    <div class="train-grid">
      <div class="train-card"><h3>🚚 Konvojjakt</h3><p class="muted">Kap en lastbil med kontanter. 18 EN</p>
        <button class="btn btn-primary" id="chaseCargo" ${!j.car ? "disabled" : ""}>Starta</button></div>
      <div class="train-card"><h3>🚨 Fly från polisen</h3><p class="muted">Wanted ${j.hunting ? "aktiv" : "för låg"}. 15 EN</p>
        <button class="btn btn-danger" id="chasePolice" ${!j.car || !j.hunting ? "disabled" : ""}>Fly!</button></div>
    </div>
    <h3>Rivaljakter</h3>
    <div class="list">${rivals}</div>
    ${!j.car ? `<div class="actions"><button class="btn" data-go="cars">Köp/utrusta bil →</button></div>` : ""}
  </div>`;
  bindGo();
  $("chaseCargo").onclick = async () => {
    const r = await api("/api/chase/start", { type: "cargo" });
    if (r.code === 200) { log("🚚 Konvojjakt startad!"); await refreshMe(); pageChase(); }
    else log(`⚠️ ${r.j.error}`, false);
  };
  $("chasePolice").onclick = async () => {
    const r = await api("/api/chase/start", { type: "police" });
    if (r.code === 200) { log("🚨 Polisjakt – gasa!"); await refreshMe(); pageChase(); }
    else log(`⚠️ ${r.j.error}`, false);
  };
  content.querySelectorAll("[data-rival]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/chase/start", { type: "rival", targetId: Number(b.dataset.rival) });
    if (r.code === 200) { log("🏎️ Rivaljakt igång!"); await refreshMe(); pageChase(); }
    else log(`⚠️ ${r.j.error}`, false);
  });
}

// ---------- Råna verksamheter ----------
async function pageHeist() {
  const { code, j } = await api("/api/heist");
  if (code !== 200) return;
  const rows = j.targets.map((t) => `
    <div class="target">
      <div><b>${t.name}</b> <span class="muted">(${t.kind === "property" ? "fastighet" : "verksamhet"})</span>
        ${t.same_gang ? '<span class="tag">Gäng</span>' : ""}</div>
      <div class="muted">Ägare: ${t.owner}${t.is_bot ? " (NPC)" : ""} · nivå ${t.level} · försvar ~${fmt(t.def)} · byte ~${fmt(t.lootEst)}</div>
      <button class="btn btn-danger" data-heist="${t.id}"
        ${t.same_gang || t.cooldownLeft > 0 ? "disabled" : ""}>
        ${t.cooldownLeft > 0 ? "Larm…" : "Råna"}</button>
    </div>`).join("") || '<p class="muted">Inga verksamheter att råna just nu.</p>';

  content.innerHTML = `<div class="panel"><h2>💣 Råna ställen</h2>
    <p class="muted">Råna andras bordeller, kasinon, butiker och fastigheter.
      Kostar ${j.energy} EN. Din attack: <b>${fmt(j.attack)}</b>.
      ${j.cooldownLeft > 0 ? `Cooldownoldown ${Math.ceil(j.cooldownLeft / 1000)}s.` : ""}</p>
    ${statusBanner(ME)}
    <div class="list">${rows}</div></div>`;
  content.querySelectorAll("[data-heist]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/heist", { investId: Number(b.dataset.heist) });
    if (r.code === 200) {
      if (r.j.success) log(`💣 Rånade ${r.j.owner}s ${r.j.business}: +${fmt(r.j.loot)} 💵 (+${r.j.xp} XP)${r.j.leveled ? " – NIVÅUPP!" : ""}`);
      else if (r.j.jailed) log(`🚨 Rånet mot ${r.j.business} misslyckades – fängelse!`, false);
      else log(`❌ ${r.j.owner}s ${r.j.business} var för välbevakad.`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageHeist();
  });
}

// ---------- Fängelse ----------
async function pageJail() {
  const { code, j } = await api("/api/jail");
  if (code !== 200) return;
  const mates = j.cellmates.map((c) =>
    `<div class="cellmate"><b>${c.alias}</b> <span class="muted">nivå ${c.level} · släpps om ${Math.ceil((c.jail_until - Date.now()) / 60000)} min</span></div>`
  ).join("") || '<p class="muted">Du är ensam i cellen.</p>';

  if (!j.jailed) {
    content.innerHTML = `<div class="panel"><h2>🔒 Fängelse</h2>
      <p>Du är fri – just nu. Håll wanted nere så slipper du cellen.</p>
      <div class="statbox" style="max-width:220px;margin-top:12px"><span>Polisjakt</span><b>${j.wanted}</b></div>
      <h3>Senaste interner</h3><div class="list">${mates}</div>
      <div class="actions"><button class="btn" data-go="wanted">Hantera polisjakt</button></div></div>`;
    bindGo();
    return;
  }

  content.innerHTML = `<div class="panel"><h2>🔒 Fängelse</h2>
    <div class="banner jail-banner">Du sitter inne. Tid kvar: <b>~${j.minutesLeft} min</b>. Wanted: ${j.wanted}</div>
    <p class="muted">Muta vakten, försök rymma${j.car ? ` (bil: ${j.car.name}, +${Math.round(j.car.escapeBonus * 100)}% flykt)` : ""}, eller vänta ut straffet.</p>
    <div class="actions">
      <button class="btn btn-primary" id="jailBribe">Muta vakten (${fmt(j.bribeCost)} 💵)</button>
      <button class="btn btn-danger" id="jailEscape">Försök rymma (20 EN)</button>
    </div>
    <h3>Cellkamrater</h3>
    <div class="list">${mates}</div></div>`;

  $("jailBribe").onclick = async () => {
    const r = await api("/api/jail", { action: "bribe" });
    if (r.code === 200) {
      if (r.j.success) log(`💰 Mutan lyckades – du är fri! (−${fmt(r.j.cost)})`);
      else log(`😤 ${r.j.msg} (−${fmt(r.j.cost)})`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageJail();
  };
  $("jailEscape").onclick = async () => {
    const r = await api("/api/jail", { action: "escape" });
    if (r.code === 200) {
      if (r.j.success) log("🏃 Du rymde! Wanted ökade.");
      else log(`🚨 Rymningen misslyckades – +${r.j.extraMin} min i cellen.`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageJail();
  };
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
      <span><b>${it.name}</b> <span class="muted">(${bonus})</span></span>
      <div>
        ${g.equipped ? `<span class="tag">Utrustad</span> <button class="btn btn-sm" data-equip="${g.id}" data-eq="0">Ta av</button>`
          : `<button class="btn btn-sm" data-equip="${g.id}" data-eq="1">Utrusta</button>`}
        <button class="btn btn-danger btn-sm" data-sell-gear="${g.id}">Sälj (${fmt(Math.floor((it.cost || 1000) * 0.5))} 💵)</button>
      </div></div>`;
  };

  const weaponShop = j.weapons.map((w) => `<div class="shop-row">
    <span><b>${w.name}</b> <span class="muted">+${w.atk} atk</span></span>
    <span class="price">${fmt(w.cost)} 💵</span>
    <button class="btn btn-sm" data-buy="weapon" data-item="${w.id}">Köp</button></div>`).join("");
  const armorShop = j.armor.map((a) => `<div class="shop-row">
    <span><b>${a.name}</b> <span class="muted">+${a.def} def</span></span>
    <span class="price">${fmt(a.cost)} 💵</span>
    <button class="btn btn-sm" data-buy="armor" data-item="${a.id}">Köp</button></div>`).join("");
  const viceShop = (j.vices || []).map((v) => {
    const fx = [
      v.energy ? `+${v.energy}⚡` : "",
      v.health ? `+${v.health}❤️` : "",
      v.rep ? `+${v.rep}⭐` : "",
      v.wanted ? `+${v.wanted}🚨` : "",
    ].filter(Boolean).join(" ");
    const icon = v.category === "hora" ? "💋" : v.category === "strippa" ? "💃" : v.category === "tat" ? "🖋️" : v.category === "chase" ? "💣" : "💊";
    return `<div class="shop-row">
      <span>${icon} <b>${v.name}</b> <span class="muted">${fx}</span></span>
      <span class="price">${fmt(v.cost)} 💵</span>
      <button class="btn btn-sm" data-buy="vice" data-item="${v.id}">Köp</button></div>`;
  }).join("");
  const invShop = j.investments.map((in_) => `<div class="shop-row">
    <span><b>${in_.name}</b> <span class="muted">${in_.kind === "property" ? "🏠" : "🏭"} · +${fmt(in_.income)}/${in_.incomeEvery / 3600000}h</span></span>
    <span class="muted">${in_.rep > 0 ? `${in_.rep}⭐ ` : ""}${fmt(in_.cost)} 💵</span>
    <button class="btn btn-sm" data-buy="${in_.kind}" data-item="${in_.id}" ${ME.reputation < in_.rep ? "disabled" : ""}>Köp</button></div>`).join("");
  const invOwned = j.inv.map((g) => {
    const it = j.investments.find((i) => i.id === g.item_id);
    return `<div class="inv-owned"><span><b>${it ? it.name : g.item_id}</b> <span class="muted">+${fmt(it ? it.income : 0)}/${it ? it.incomeEvery / 3600000 : 0}h</span></span> <button class="btn btn-danger btn-sm" data-sell-inv="${g.id}">Sälj (${fmt(Math.floor((it?.cost || 10000) * 0.5))} 💵)</button></div>`;
  }).join("") || '<p class="muted">Inga ägda verksamheter ännu.</p>';

  content.innerHTML = `<div class="panel"><h2>🏦 Butik & Investeringar</h2>
    <p class="muted">Kontanter: <b>${fmt(j.cash)}</b> 💵 · Rykte: <b>${fmt(j.reputation)}</b> ⭐
      · <button class="btn btn-sm" data-go="cars">Se fordon →</button></p>
    <h3>🔫 Vapen</h3><div class="list">${weaponShop}</div>
    <h3>🛡️ Skyddsutrustning</h3><div class="list">${armorShop}</div>
    <h3>💋 Horor, Strippor & Knark</h3><div class="list">${viceShop}</div>
    <h3>🏭 Verksamheter & Fastigheter</h3><div class="list">${invShop}</div>
    <h3>🎒 Din utrustning</h3>
    <div class="list">${j.gear.map(gearRow).join("") || '<p class="muted">Ingen utrustning ännu.</p>'}</div>
    <h3>🏦 Dina verksamheter</h3><div class="list">${invOwned}</div>
  </div>`;
  bindGo();
  content.querySelectorAll("[data-buy]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/buy", { type: b.dataset.buy, itemId: b.dataset.item });
    if (r.code === 200) log(`🛒 Köpte ${r.j.item}!`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageShop();
  });
  content.querySelectorAll("[data-equip]").forEach((b) => b.onclick = async () => {
    await api("/api/equip", { gearId: Number(b.dataset.equip), equip: b.dataset.eq === "1" });
    await refreshMe(); pageShop();
  });
  content.querySelectorAll("[data-sell-gear]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/sell/gear", { gearId: Number(b.dataset.sellGear) });
    if (r.code === 200) log(`💵 Sålde ${r.j.name} för ${fmt(r.j.price)} 💵!`); else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageShop();
  });
  content.querySelectorAll("[data-sell-inv]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/sell/invest", { invId: Number(b.dataset.sellInv) });
    if (r.code === 200) log(`💵 Sålde ${r.j.name} för ${fmt(r.j.price)} 💵!`); else log(`⚠️ ${r.j.error}`, false);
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
      <span><b>${c.name}</b><br/><span class="muted">Brott +${Math.round(c.crimeBonus * 100)}% · Flykt +${Math.round(c.escapeBonus * 100)}% · Wanted-sänkning ${c.wantedCut}</span></span>
      <span class="price">${fmt(c.cost)} 💵</span>
      ${owned ? '<span class="tag">Ägs</span>' : `<button class="btn btn-sm" data-buy="${c.id}">Köp</button>`}
    </div>`;
  }).join("");
  const owned = j.ownedCars.map((v) => `<div class="gear-row ${v.equipped ? "equipped" : ""}">
    <span><b>${v.item.name}</b> <span class="muted">(+${Math.round(v.item.crimeBonus * 100)}% brott)</span></span>
    <div>${v.equipped
      ? `<span class="tag">Utrustad</span> <button class="btn btn-sm" data-car="${v.id}" data-eq="0">Parkera</button>`
      : `<button class="btn btn-sm" data-car="${v.id}" data-eq="1">Kör</button>`}</div>
  </div>`).join("") || '<p class="muted">Inga fordon ännu.</p>';

  content.innerHTML = `<div class="panel"><h2>🚗 Fordon</h2>
    <p class="muted">Bilar ger bonus på brott, rymning från fängelse och sänkning av wanted. Kontanter: <b>${fmt(j.cash)}</b></p>
    <h3>Garage</h3><div class="list">${owned}</div>
    <h3>Bilhandlare</h3><div class="list">${shop}</div>
    <h3>🔧 Garage & Bilverkstad</h3>
    <p class="muted">Jobba i en svart bilverkstad för snabba pengar eller trimma din utrustade bil.</p>
    <div class="row-actions">
      <button class="btn btn-sm" id="btn-ws-work">🛠️ Jobba i bilverkstad (20⚡)</button>
      <button class="btn btn-sm" id="btn-ws-tune">🔧 Trimma utrustad bil (10 000 💵)</button>
    </div>
  </div>`;

  content.querySelectorAll("[data-buy]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/buy", { type: "car", itemId: b.dataset.buy });
    if (r.code === 200) log(`🚗 Köpte ${r.j.item}!`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageCars();
  });
  content.querySelectorAll("[data-car]").forEach((b) => b.onclick = async () => {
    await api("/api/equip", { carId: Number(b.dataset.car), equipCar: b.dataset.eq === "1" });
    await refreshMe(); pageCars();
  });
  const btnWsWork = content.querySelector("#btn-ws-work");
  if (btnWsWork) btnWsWork.onclick = async () => {
    const r = await api("/api/cars/workshop", { mode: "work" });
    if (r.code === 200) log(`🛠️ Du jobbade i bilverkstaden och tjänade ${fmt(r.j.cash)} 💵 (+25 XP, +3⭐)!`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageCars();
  };
  const btnWsTune = content.querySelector("#btn-ws-tune");
  if (btnWsTune) btnWsTune.onclick = async () => {
    const r = await api("/api/cars/workshop", { mode: "tune" });
    if (r.code === 200) log(`🔧 Du trimmade din ${r.j.car} (+20 XP, +3⭐)!`);
    else log(`⚠️ ${r.j.error}`, false);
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
    warHtml = `<div class="banner wanted-banner">⚔️ Gängkrig: [${j.war.tag_a}] ${j.war.name_a} ${j.war.score_a}–${j.war.score_b} [${j.war.tag_b}] ${j.war.name_b}
      · ~${left}h kvar. Attackera, råna och bomba fiender för poäng! Vinnaren tar 15% av förlorarens gängkassa.
      <button class="btn btn-sm btn-danger" data-go="bombs">🧨 Bomber</button>
      <button class="btn btn-sm" id="btn-cancel-war">🕊️ Avbryt gängkrig</button></div>`;
  }
  const warsList = (j.wars || []).map((w) => {
    const left = Math.max(0, Math.ceil((w.ends_at - Date.now()) / 3600000));
    const mine = j.mine && (w.gang_a === j.mine.id || w.gang_b === j.mine.id);
    return `<div class="shop-row"><span><b>[${w.tag_a}] ${w.name_a}</b> ${w.score_a}–${w.score_b} <b>[${w.tag_b}] ${w.name_b}</b>
      <span class="muted">· ~${left}h kvar</span></span>${mine ? '<span class="tag">Ert krig</span>' : ""}</div>`;
  }).join("");
  const warsHtml = warsList ? `<div class="panel"><h3>⚔️ Pågående gängkrig</h3><div class="list">${warsList}</div></div>` : "";

  if (!j.mine) {
    const list = j.gangs.map((g) => `<div class="shop-row">
      <span><b>[${g.tag}] ${g.name}</b> <span class="muted">${g.members} medlemmar · kassa ${fmt(g.treasury)}</span></span>
      <button class="btn btn-sm" data-join="${g.id}">Gå med</button>
    </div>`).join("") || '<p class="muted">Inga gäng ännu – skapa det första!</p>';
    content.innerHTML = `<div class="panel"><h2>🖤 Gäng / Familjer</h2>
      <p class="muted">Skapa eller gå med i ett gäng. Tillsammans tar ni territorier och för krig.</p>
      <div class="panel-inner">
        <h3>Skapa gäng</h3>
        <p class="muted">Kostar ${fmt(j.createCost)} 💵</p>
        <div class="bank-actions">
          <input id="gangName" placeholder="Gängnamn" maxlength="24" />
          <input id="gangTag" placeholder="TAG" maxlength="5" style="width:80px" />
          <button class="btn btn-primary" id="gangCreate">Skapa</button>
        </div>
      </div>
      <h3>Befintliga gäng</h3><div class="list">${list}</div></div>${warsHtml}`;
    $("gangCreate").onclick = async () => {
      const r = await api("/api/gang", { action: "create", name: $("gangName").value, tag: $("gangTag").value });
      if (r.code === 200) log(`🖤 Gänget ${r.j.created} skapat!`);
      else log(`⚠️ ${r.j.error}`, false);
      await refreshMe(); pageGang();
    };
    content.querySelectorAll("[data-join]").forEach((b) => b.onclick = async () => {
      const r = await api("/api/gang", { action: "join", gangId: Number(b.dataset.join) });
      if (r.code === 200) log(`🖤 Du gick med i ${r.j.joined}!`);
      else log(`⚠️ ${r.j.error}`, false);
      await refreshMe(); pageGang();
    });
    return;
  }

  const members = j.members.map((m) =>
    `<div class="shop-row"><span><b>${m.alias}</b> <span class="muted">${m.role} · nivå ${m.level} · ${fmt(m.reputation)}⭐</span></span></div>`
  ).join("");
  const raidReady = j.raidCooldownLeft <= 0;
  const others = j.gangs.filter((g) => g.id !== j.mine.id).map((g) =>
    `<div class="shop-row"><span><b>[${g.tag}] ${g.name}</b> <span class="muted">${g.members} medl. · ${fmt(g.treasury)}</span></span>
      <div class="actions" style="margin:0">
        <button class="btn btn-danger btn-sm" data-raid="${g.id}" ${raidReady ? "" : "disabled"}>Storma</button>
        ${j.mine.role === "leader" && !j.war ? `<button class="btn btn-danger btn-sm" data-war="${g.id}">⚔️ Förklara krig</button>` : ""}
      </div></div>`
  ).join("");

  content.innerHTML = `<div class="panel"><h2>🖤 [${j.mine.tag}] ${j.mine.name}</h2>
    ${warHtml}
    <div class="stats-grid">
      <div class="statbox"><span>Kassa</span><b>${fmt(j.mine.treasury)}</b></div>
      <div class="statbox"><span>Din roll</span><b>${j.mine.role}</b></div>
      <div class="statbox"><span>Medlemmar</span><b>${j.members.length}</b></div>
    </div>
    <h3>Gängkassa</h3>
    <div class="bank-actions">
      <input id="gangAmt" type="number" min="1" placeholder="Belopp" />
      <button class="btn" id="gangDep">Sätt in</button>
      ${(j.mine.role === "leader" || j.mine.role === "officer") ? '<button class="btn" id="gangWd">Ta ut</button>' : ""}
      <button class="btn btn-danger" id="gangLeave">Lämna gäng</button>
    </div>
    <p><button class="btn btn-sm" id="btn-recruit-gang">🤝 Värva medlem (50 000 💵 muta)</button></p>
    <h3>Medlemmar</h3><div class="list">${members}</div>
    <h3>⚔️ Starta gängkrig &amp; rivaler</h3>
    <p class="muted">${j.war
      ? "Ett krig pågår redan. Varje attack, rån, raid och bomb mot fienden ger krigspoäng!"
      : j.mine.role === "leader"
        ? `Som ledare kan du förklara krig mot ett rivalgäng (24h, ${j.declareEnergy || 30}⚡). Under kriget kan ni ta över deras territorier och bomba deras högkvarter – se <button class="btn btn-sm" data-go="bombs">🧨 Bomber</button>.`
        : "Bara gängledaren kan förklara krig. Storma rivaler eller vänta på ledaren – och bomba fiender via <button class=\"btn btn-sm\" data-go=\"bombs\">🧨 Bomber</button>."}
      Storma rivaler (30 EN) för att stjäla från deras kassa${j.raidCooldownLeft > 0 ? ` · cooldown ${Math.ceil(j.raidCooldownLeft / 1000)}s` : ""} – en lyckad raid startar också krig om inget pågår.</p>
    <div class="list">${others || '<p class="muted">Inga rivaler ännu.</p>'}</div>
    <div class="actions"><button class="btn" data-go="territories">Territorier →</button><button class="btn" data-go="bombs">🧨 Bomber →</button></div>
  </div>${warsHtml}`;
  bindGo();

  content.querySelectorAll("[data-raid]").forEach((b) => b.onclick = async () => {
    if (!confirm("Storma gänget? Kostar 30 EN och startar/förstärker krig.")) return;
    const r = await api("/api/gang", { action: "raid", gangId: Number(b.dataset.raid) });
    if (r.code === 200) {
      if (r.j.win) log(`🖤 Raid lyckades mot ${r.j.target}! +${fmt(r.j.steal)} till kassan, du fick ${fmt(r.j.bonus)} 💵`);
      else log(`❌ Raiden mot ${r.j.target} slogs tillbaka.`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageGang();
  });

  $("gangDep").onclick = async () => {
    const r = await api("/api/gang", { action: "deposit", amount: Number($("gangAmt").value) });
    if (r.code === 200) log(`🖤 Satte in ${fmt(r.j.deposited)} i gängkassan`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageGang();
  };
  const wd = $("gangWd");
  if (wd) wd.onclick = async () => {
    const r = await api("/api/gang", { action: "withdraw", amount: Number($("gangAmt").value) });
    if (r.code === 200) log(`🖤 Tog ut ${fmt(r.j.withdrawn)} från gängkassan`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageGang();
  };
  $("gangLeave").onclick = async () => {
    if (!confirm("Lämna gänget?")) return;
    const r = await api("/api/gang", { action: "leave" });
    if (r.code === 200) log(r.j.dissolved ? "🖤 Gänget upplöst." : "🖤 Du lämnade gänget.");
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageGang();
  };
  content.querySelectorAll("[data-war]").forEach((b) => b.onclick = async () => {
    if (!confirm(`Förklara krig i 24 timmar? Kostar ${j.declareEnergy || 30}⚡.`)) return;
    const r = await api("/api/gang", { action: "war", gangId: Number(b.dataset.war) });
    if (r.code === 200) log(`⚔️ Krig förklarat mot ${r.j.war}! Attackera, råna och bomba fienderna för krigspoäng!`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageGang();
  });
  const btnCancelWar = content.querySelector("#btn-cancel-war");
  if (btnCancelWar) btnCancelWar.onclick = async () => {
    const r = await api("/api/gang", { action: "cancel_war" });
    if (r.code === 200) log("🕊️ Gängkriget avbröts!"); else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageGang();
  };
  const btnRecruit = content.querySelector("#btn-recruit-gang");
  if (btnRecruit) btnRecruit.onclick = async () => {
    const r = await api("/api/gang", { action: "recruit" });
    if (r.code === 200) log(`🤝 Du mutade ${r.j.alias} med ${fmt(r.j.bribe)} 💵 – nu medlem i gänget!`);
    else log(`⚠️ ${r.j.error}`, false);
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
      <h3>🧨 ${escapeHtml(b.name)}</h3>
      <p class="muted">Sprängkraft ${Math.round(b.damagePct * 100)}% skada · ${Math.round(b.cashPct * 100)}% kontanter förstörs<br/>
      Tändtid ${fuseTxt(b.fuseMs)} · Placerar: ${b.energy}⚡ · Kräver nivå ${b.minLevel}<br/>
      Äger: <b>${b.owned}</b></p>
      <button class="btn btn-danger" data-buybomb="${b.id}" ${ME.level < b.minLevel || ME.cash < b.cost ? "disabled" : ""}>
        Köp för ${fmt(b.cost)} 💵</button>
    </div>`).join("");

  const threats = j.threats.length ? `
    <div class="panel"><h2>🧨 Bomber mot dig!</h2>
      <p class="muted">Desarmera innan tiden räknas ner – misslyckas du så smäller det direkt! Din chans: ~${defuseChance}%.</p>
      <div class="list">${j.threats.map((b) => `
        <div class="shop-row">
          <span><b>${escapeHtml(b.bombName)}</b> hos <b>${escapeHtml(b.targetName)}</b> (lagd av ${escapeHtml(b.planterAlias)})<br/>
          <span class="muted">⏱ exploderar om ${cdTxt(b.secondsLeft)}</span></span>
          <button class="btn btn-danger" data-defuse="${b.id}">✂️ Desarmera (~${defuseChance}%)</button>
        </div>`).join("")}</div></div>` : "";

  const mine = j.mine.length ? `
    <div class="panel"><h3>💣 Dina utlagda bomber (${j.mine.length}/${j.maxActive})</h3>
      <div class="list">${j.mine.map((b) => `
        <div class="shop-row">
          <span><b>${escapeHtml(b.bombName)}</b> → <b>${escapeHtml(b.targetName)}</b><br/>
          <span class="muted">⏱ exploderar om ${cdTxt(b.secondsLeft)}</span></span>
          <button class="btn btn-sm" data-remove="${b.id}">Säkra &amp; ta bort (5⚡)</button>
        </div>`).join("")}</div></div>` : "";

  const history = j.history.length ? `
    <div class="panel"><h3>📜 Dina bomber – historik</h3>
      <div class="list">${j.history.map((b) => `
        <div class="shop-row"><span><b>${escapeHtml(b.bombName)}</b> → ${escapeHtml(b.targetName)}
          <span class="muted">· ${b.status}</span></span></div>`).join("")}</div></div>` : "";

  content.innerHTML = `
    ${statusBanner(ME)}
    ${threats}
    <div class="panel"><h2>🧨 Bomber</h2>
      <p class="muted">Köp bomber, placera ut dem hos fiender och se dem smälla efter tändtiden. Bomber mot
      rivalgängens <b>högkvarter och territorier</b> kräver aktivt <b>gångkrig</b> – ledaren förklarar krig på
      <button class="btn btn-sm" data-go="gang">🖤 Gängsidan</button>. Alla kan se smällen i stadens chatt!
      Max ${j.maxActive} aktiva bomber samtidigt.</p>
      <div class="train-grid">${catalog}</div>
    </div>
    <div class="panel"><h3>🚩 Placera ut en bomb</h3>
      ${!j.myGang ? '<p class="muted">Tips: bomber mot spelare och verksamheter funkar utan gäng. Gäng-/territoriebomber kräver gängkrig.</p>' : ""}
      <div class="bank-actions">
        <select id="bombType">${j.catalog.map((b) => `<option value="${b.id}" ${b.owned ? "" : "disabled"}>${escapeHtml(b.name)} (äger ${b.owned})</option>`).join("")}</select>
        <select id="bombTargetType">
          <option value="player">👤 Spelare</option>
          <option value="business">🏭 Verksamhet/Fastighet</option>
          <option value="territory">🗺️ Rivalterritorium (kräver krig)</option>
          <option value="gang">🖤 Rivalgängets högkvarter (kräver krig)</option>
        </select>
        <select id="bombTarget" style="max-width:340px"></select>
        <button class="btn btn-danger" id="plantBomb">🧨 Placera bomb</button>
      </div>
      <p class="muted" id="bombHint"></p>
    </div>
    ${mine}${history}`;

  bindGo();

  const targetsFor = (type) => {
    if (type === "player") return j.players.map((p) => ({ id: p.id, label: `${p.alias}${p.is_bot ? " (NPC)" : ""}${p.gangTag ? ` [${p.gangTag}]` : ""} · nivå ${p.level}` }));
    if (type === "business") return j.businesses.map((b) => ({ id: b.id, label: `${b.name} – ägare ${b.owner}${b.is_bot ? " (NPC)" : ""}` }));
    if (type === "territory") return j.territories.filter((t) => t.owner && !t.mine).map((t) => ({ id: t.id, label: `${t.name} – [${t.owner.tag}] ${t.owner.name}` }));
    return j.gangs.map((g) => ({ id: g.id, label: `[${g.tag}] ${g.name} – kassa ${fmt(g.treasury)} 💵` }));
  };
  function renderTargets() {
    const type = $("bombTargetType").value;
    const list = targetsFor(type);
    $("bombTarget").innerHTML = list.map((t) => `<option value="${t.id}">${escapeHtml(t.label)}</option>`).join("")
      || '<option value="">Inga mål tillgängliga</option>';
    $("bombHint").textContent = (type === "territory" || type === "gang")
      ? "Kräver aktivt gängkrig mot målet. Förklara krig på Gängsidan först om det behövs."
      : "Bomben exploderar automatiskt efter tändtiden – målet hinner försöka desarmera!";
    if (bombPreselect && bombPreselect.targetType === type) {
      $("bombTarget").value = bombPreselect.targetId;
      bombPreselect = null;
      if ($("bombTarget").value) log("🧨 Mål valt – välj bombtyp och placera!");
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
    if (r.code === 200) log(`🧨 Köpte ${bomb?.name || r.j.item}! Du äger nu ${r.j.owned} st.`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageBombs();
  });

  $("plantBomb").onclick = async () => {
    const payload = {
      bombId: $("bombType").value,
      targetType: $("bombTargetType").value,
      targetId: $("bombTarget").value,
    };
    if (!confirm(`Placera bomben hos ${$("bombTarget").selectedOptions[0]?.textContent || "målet"}? Den smäller om ${fuseTxt(j.catalog.find((x) => x.id === payload.bombId)?.fuseMs || 0)}.`)) return;
    const r = await api("/api/bombs/plant", payload);
    if (r.code === 200) log(`🧨 ${r.j.bombName} placerad hos ${r.j.targetName}! Den exploderar om ${Math.round(r.j.fuseMs / 60000)} min – håll koll på chatten!`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageBombs();
  };

  content.querySelectorAll("[data-remove]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/bombs/remove", { id: Number(b.dataset.remove) });
    if (r.code === 200) log(`✂️ Bomben säkrades och togs bort (${r.j.removed} försvann).`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageBombs();
  });

  content.querySelectorAll("[data-defuse]").forEach((b) => b.onclick = async () => {
    if (!confirm(`Desarmera bomben? ~${defuseChance}% chans att lyckas – annars exploderar den direkt!`)) return;
    const r = await api("/api/bombs/defuse", { id: Number(b.dataset.defuse) });
    if (r.code === 200) {
      if (r.j.success) log(`✂️ Bomben desarmerad! ${r.j.bombName} är oskadlig (+25 XP, +4⭐)`);
      else log(`💥 ${r.j.msg}`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageBombs();
  });
}

async function pageRestaurants() {
  const { code, j } = await api("/api/restaurants");
  if (code !== 200) return;
  const rows = j.restaurants.map((r) => {
    const ownerTxt = r.owner ? `Ägare: <b>${r.owner.alias}</b>` : "Ägare: <span class='muted'>Staden (ledig)</span>";
    const secTxt = r.securityGang ? `Dörren/Säkerhet: <b>[${r.securityGang.tag}] ${r.securityGang.name}</b>` : "Dörren: <span class='muted'>Obevakad</span>";
    const isMine = r.owner && r.owner.id === ME.id;
    return `<div class="shop-row">
      <div>
        <div><b>🍽️ ${r.name}</b> <span class="muted">(${fmt(r.income)} 💵/h · ${r.rep}⭐)</span></div>
        <div class="muted">${ownerTxt} · ${secTxt}</div>
      </div>
      <div class="row-actions">
        ${!r.owner ? `<button class="btn btn-sm" data-rbuy="${r.id}">Köp (${fmt(r.cost)} 💵)</button>` : ""}
        ${isMine ? `<button class="btn btn-sm" data-rcollect="${r.id}">Hämta intäkt</button>` : ""}
        ${isMine ? `<button class="btn btn-sm" data-rbooth="${r.id}">🚪 Öppna bås (20 000 💵)</button>` : ""}
        ${isMine ? `<button class="btn btn-danger btn-sm" data-rsell="${r.id}">Sälj</button>` : ""}
        <button class="btn btn-danger btn-sm" data-rrob="${r.id}">Råna (20⚡)</button>
        <button class="btn btn-sm" data-rextort="${r.id}" ${!j.myGang ? "disabled" : ""}>💣 Hota & Ta dörren (25⚡)</button>
        ${!isMine ? `<button class="btn btn-danger btn-sm" data-rtake="${r.id}" ${!j.myGang ? "disabled" : ""}>Ta över (35⚡)</button>` : ""}
        ${!isMine ? `<button class="btn btn-sm" data-rbankrupt="${r.id}">📉 Hota med konkurs (20⚡)</button>` : ""}
      </div>
    </div>`;
  }).join("");
  content.innerHTML = `<div class="panel"><h2>🍽️ Restauranger</h2>
    <p class="muted">Köp restauranger för timintäkt, råna dem på kontanter, eller låt ditt gäng hota att bomba stället för att ta över dörren (20 % beskyddarpengar till gängkassan).</p>
    <p><button class="btn btn-sm" id="btn-open-rest">🏗️ Öppna ny restaurang (45 000 💵)</button></p>
    <div class="list">${rows}</div></div>`;
  content.querySelectorAll("[data-rbuy]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/buy", { id: b.dataset.rbuy });
    if (r.code === 200) log(`🍽️ Du köpte ${r.j.name}!`); else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageRestaurants();
  });
  content.querySelectorAll("[data-rcollect]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/collect", { id: b.dataset.rcollect });
    if (r.code === 200) log(`💵 Hämtade ${fmt(r.j.net)} 💵 från restaurangen${r.j.cut ? ` (${fmt(r.j.cut)} 💵 gick till säkerhetsgänget)` : ""}!`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageRestaurants();
  });
  content.querySelectorAll("[data-rrob]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/rob", { id: b.dataset.rrob });
    if (r.code === 200) {
      if (r.j.win) log(`🔫 Du rånade ${r.j.name} på ${fmt(r.j.steal)} 💵!${r.j.leveled ? " – NIVÅUPP! 🎉" : ""}`);
      else log(`❌ Rånet mot ${r.j.name} misslyckades (-${r.j.dmg}❤️)!`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageRestaurants();
  });
  content.querySelectorAll("[data-rextort]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/extort", { id: b.dataset.rextort });
    if (r.code === 200) log(`💣 Du hotade att bomba ${r.j.name} – gänget ${r.j.gang} sköter nu dörren (+5 000 💵 till gängkassan)!`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageRestaurants();
  });
  content.querySelectorAll("[data-rtake]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/takeover", { id: b.dataset.rtake });
    if (r.code === 200) log(`🏴‍☠️ Ditt gäng tog över ${r.j.name}!`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageRestaurants();
  });
  content.querySelectorAll("[data-rbankrupt]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/bankrupt", { id: b.dataset.rbankrupt });
    if (r.code === 200) {
      if (r.j.bankrupted) log(`📉 Ägaren hade för lite pengar – ${r.j.name} försattes i konkurs och blev ledig!`);
      else log(`📉 Du hotade ${r.j.name} med konkurs och fick ${fmt(r.j.settlement)} 💵 i förlikning!`);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageRestaurants();
  });
  const btnOpen = content.querySelector("#btn-open-rest");
  if (btnOpen) btnOpen.onclick = async () => {
    const r = await api("/api/restaurants/open", {});
    if (r.code === 200) log(`🏗️ Du öppnade den nya restaurangen ${r.j.name}!`);
    else log(`⚠️ ${r.j?.error || `Fel (${r.code}) – starta om servern om den inte laddat nya rutter.`}`, false);
    await refreshMe(); pageRestaurants();
  };
  content.querySelectorAll("[data-rbooth]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/booth", { id: b.dataset.rbooth });
    if (r.code === 200) log(`🚪 Du öppnade bås på restaurangen och gick +${fmt(r.j.profit)} 💵 i vinst!`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageRestaurants();
  });
  content.querySelectorAll("[data-rsell]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/restaurants/sell", { id: b.dataset.rsell });
    if (r.code === 200) log(`💵 Sålde ${r.j.name} för ${fmt(r.j.price)} 💵!`); else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageRestaurants();
  });
}

async function pageHotels() {
  const { code, j } = await api("/api/hotels");
  if (code !== 200) return;
  const rows = j.hotels.map((h) => {
    const ownerTxt = h.owner ? `Ägare: <b>${h.owner.alias}</b>` : "Ägare: <span class='muted'>Staden (ledig)</span>";
    const isMine = h.owner && h.owner.id === ME.id;
    return `<div class="shop-row">
      <div>
        <div><b>🏨 ${h.name}</b> <span class="muted">(${fmt(h.income)} 💵/h · ${h.rep}⭐)</span></div>
        <div class="muted">${ownerTxt}</div>
      </div>
      <div class="row-actions">
        ${!h.owner ? `<button class="btn btn-sm" data-hbuy="${h.id}">Köp (${fmt(h.cost)} 💵)</button>` : ""}
        ${isMine ? `<button class="btn btn-sm" data-hcollect="${h.id}">Hämta intäkt</button>` : ""}
        ${isMine ? `<button class="btn btn-danger btn-sm" data-hsell="${h.id}">Sälj</button>` : ""}
        <button class="btn btn-sm" data-hrest="${h.id}">🛏️ Hyr VIP-rum (3 000 💵)</button>
        <button class="btn btn-danger btn-sm" data-hparty="${h.id}">🥂 VIP-fest (20⚡)</button>
        ${!isMine ? `<button class="btn btn-sm" data-hbankrupt="${h.id}">📉 Hota med konkurs (20⚡)</button>` : ""}
      </div>
    </div>`;
  }).join("");
  content.innerHTML = `<div class="panel"><h2>🏨 Hotell</h2>
    <p class="muted">Köp hotell för timintäkt, hyr VIP-rum för att återhämta +60⚡ och +40❤️, eller anordna VIP-fester.</p>
    <div class="list">${rows}</div></div>`;
  content.querySelectorAll("[data-hbuy]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/hotels/buy", { id: b.dataset.hbuy });
    if (r.code === 200) log(`🏨 Du köpte ${r.j.name}!`); else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageHotels();
  });
  content.querySelectorAll("[data-hcollect]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/hotels/collect", { id: b.dataset.hcollect });
    if (r.code === 200) log(`💵 Hämtade ${fmt(r.j.net)} 💵 från hotellet!`); else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageHotels();
  });
  content.querySelectorAll("[data-hrest]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/hotels/rest", { id: b.dataset.hrest });
    if (r.code === 200) log(`🛏️ Du vilade i ett VIP-rum (+60⚡, +40❤️)!`); else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageHotels();
  });
  content.querySelectorAll("[data-hparty]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/hotels/party", { id: b.dataset.hparty });
    if (r.code === 200) log(`🥂 VIP-festen gav ${fmt(r.j.cash)} 💵 (+30 XP, +5⭐)!${r.j.leveled ? " – NIVÅUPP! 🎉" : ""}`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageHotels();
  });
  content.querySelectorAll("[data-hsell]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/hotels/sell", { id: b.dataset.hsell });
    if (r.code === 200) log(`💵 Sålde ${r.j.name} för ${fmt(r.j.price)} 💵!`); else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageHotels();
  });
  content.querySelectorAll("[data-hbankrupt]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/hotels/bankrupt", { id: b.dataset.hbankrupt });
    if (r.code === 200) {
      if (r.j.bankrupted) log(`📉 ${r.j.name} drog in för lite pengar – försattes i konkurs och lades ned!`);
      else log(`📉 Du hotade ${r.j.name} med konkurs och fick ${fmt(r.j.settlement)} 💵 i förlikning!`);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageHotels();
  });
}

async function pageAtm(targetEl = content) {
  const { code, j } = await api("/api/atm");
  if (code !== 200) return;
  if (j.executed) {
    log("💀 DU BETALADE INTE DITT LÅN I TID! Personlig konkurs & avrättning – alla pengar borta och du hamnade på sjukhus!", false);
    await refreshMe();
  }
  const dueMin = j.loan_due > Date.now() ? Math.ceil((j.loan_due - Date.now()) / 60000) : 0;
  targetEl.innerHTML = `<div class="panel"><h2>🏧 Bankomat & Lån</h2>
    <p class="muted">Kontanter: <b>${fmt(j.cash)} 💵</b> · Bankkonto: <b>${fmt(j.bank)} 🏦</b> · Skuld: <b>${fmt(j.loan)} 💵</b>${dueMin ? ` (förfaller om ${dueMin} min)` : ""}</p>
    <h3>Ta ut från bankkonto</h3>
    <div class="row-actions">
      <button class="btn btn-sm" data-atm-w="5000">Ta ut 5 000 💵</button>
      <button class="btn btn-sm" data-atm-w="25000">Ta ut 25 000 💵</button>
      <button class="btn btn-sm" data-atm-w="${j.bank}">Ta ut allt</button>
    </div>
    <h3>Snabblån (${Math.round((j.loanRate || 0.35) * 100)} % ränta · max 100 000 💵/gång · max 1 000 000 💵 totalt · 10 min)</h3>
    <p class="muted">Bankägare: <b>${j.bankOwner ? j.bankOwner.alias : "Staden"}</b></p>
    <p class="muted">Betalar du inte i tid väntar <b>personlig konkurs och avrättning</b>!</p>
    <div class="row-actions">
      <button class="btn btn-danger btn-sm" data-atm-b="10000">Låna 10 000 💵</button>
      <button class="btn btn-danger btn-sm" data-atm-b="50000">Låna 50 000 💵</button>
      <button class="btn btn-danger btn-sm" data-atm-b="100000">Låna 100 000 💵</button>
      ${j.loan > 0 ? `
        <button class="btn btn-sm" data-atm-repay="10000">Betala 10 000 💵</button>
        <button class="btn btn-sm" data-atm-repay="50000">Betala 50 000 💵</button>
        <button class="btn btn-sm" data-atm-repay="${j.loan}">Betala allt (${fmt(j.loan)} 💵)</button>
      ` : ""}
    </div>
    <h3>🔫 Råna eller 💣 Spränga Bankomat & Bank</h3>
    <div class="row-actions">
      <button class="btn btn-danger btn-sm" data-atm-rob="atm:rob">🔫 Råna bankomat (20⚡)</button>
      <button class="btn btn-danger btn-sm" data-atm-rob="atm:bomb">💣 Spräng bankomat (20⚡)</button>
      <button class="btn btn-danger btn-sm" data-atm-rob="bank:rob">🔫 Råna bank (35⚡)</button>
      <button class="btn btn-danger btn-sm" data-atm-rob="bank:bomb">💣 Spräng bank (35⚡)</button>
    </div>
    <h3>🏦 Bankägande & Räntor</h3>
    <div class="row-actions">
      ${(!j.bankOwner || j.bankOwner.id !== ME.id) ? `<button class="btn btn-danger btn-sm" id="btn-bank-takeover">🏴‍☠️ Ta över banken (50⚡, 150 000 💵)</button>` : `
        <button class="btn btn-sm" data-bank-rate="0.75">📈 Höj ränta till 75%</button>
        <button class="btn btn-sm" data-bank-rate="1.00">📈 Höj ränta till 100%</button>
        <button class="btn btn-danger btn-sm" data-bank-rate="1.50">📈 Höj ränta till 150%</button>
      `}
    </div>
  </div>`;
  targetEl.querySelectorAll("[data-atm-w]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/atm/withdraw", { amount: Number(b.dataset.atmW) });
    if (r.code === 200) log(`🏧 Tog ut ${fmt(r.j.amount)} 💵 från banken.`); else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageAtm();
  });
  targetEl.querySelectorAll("[data-atm-b]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/atm/borrow", { amount: Number(b.dataset.atmB) });
    if (r.code === 200) log(`💸 Lånade ${fmt(r.j.amount)} 💵 (total skuld inkl. 35 % ränta: ${fmt(r.j.totalDebt)} 💵).`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageAtm();
  });
  targetEl.querySelectorAll("[data-atm-repay]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/atm/repay", { amount: Number(b.dataset.atmRepay) });
    if (r.code === 200) log(`✅ Betalade av ${fmt(r.j.paid)} 💵 på lånet (kvar: ${fmt(r.j.left)} 💵)!`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageAtm(targetEl);
  });
  targetEl.querySelectorAll("[data-atm-rob]").forEach((b) => b.onclick = async () => {
    const [target, method] = b.dataset.atmRob.split(":");
    const r = await api("/api/atm/rob", { target, method });
    if (r.code === 200) {
      const what = `${r.j.method === "bomb" ? "💣 Sprängde" : "🔫 Rånade"} ${r.j.target === "bank" ? "banken" : "bankomaten"}`;
      if (r.j.win) log(`${what} och fick ${fmt(r.j.cash)} 💵 (+${r.j.xp} XP, +${r.j.rep} ⭐)!${r.j.leveled ? " – NIVÅUPP! 🎉" : ""}`);
      else log(`🚨 ${what} misslyckades (-${r.j.dmg}❤️, 🚨+4)!`, false);
    } else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageAtm();
  });
  const btnBankTake = targetEl.querySelector("#btn-bank-takeover");
  if (btnBankTake) btnBankTake.onclick = async () => {
    const r = await api("/api/atm/takeover", {});
    if (r.code === 200) log("🏴‍☠️ Du tog över stadens bank! Nu bestämmer du låneräntan.");
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageAtm();
  };
  targetEl.querySelectorAll("[data-bank-rate]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/atm/rate", { rate: Number(b.dataset.bankRate) });
    if (r.code === 200) log(`📈 Låneräntan i staden höjdes till ${Math.round(r.j.rate * 100)} %!`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageAtm();
  });
}

// ---------- Territorier ----------
async function pageTerritories() {
  const { code, j } = await api("/api/territories");
  if (code !== 200) return;
  const rows = j.territories.map((t) => {
    const owner = t.owner ? `[${t.owner.tag}] ${t.owner.name}` : "Ockuperat av ingen";
    const can = j.myGang && !t.owned_by_me;
    return `<div class="shop-row ${t.owned_by_me ? "equipped" : ""}">
      <span><b>${t.name}</b><br/><span class="muted">${owner} · +${fmt(t.income)}/h till gängkassa · kräver ${t.minRep}⭐</span></span>
      <span class="price">${fmt(t.claimCost)} 💵</span>
      ${t.owned_by_me ? '<span class="tag">Ert</span>' :
        can ? `<button class="btn btn-sm" data-claim="${t.id}">${t.owner ? "Ta över" : "Erövra"}</button>` :
        '<span class="muted">Kräver gäng</span>'}
    </div>`;
  }).join("");
  content.innerHTML = `<div class="panel"><h2>🗺️ Territorier</h2>
    <p class="muted">Kontrollera stadsdelar – inkomsten går till gängkassan varje timme.
      Att ta över från en rival kräver aktivt gängkrig. Kostar ${25} EN.</p>
    ${!j.myGang ? '<div class="banner inj-banner">Du måste vara i ett gäng. <button class="btn btn-sm" data-go="gang">Gäng</button></div>' : ""}
    <div class="list">${rows}</div></div>`;
  bindGo();
  content.querySelectorAll("[data-claim]").forEach((b) => b.onclick = async () => {
    const r = await api("/api/territories/claim", { territoryId: b.dataset.claim });
    if (r.code === 200) log(`🗺️ ${r.j.gang} kontrollerar nu ${r.j.territory}!`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageTerritories();
  });
}

// ---------- Polisjakt ----------
async function pageDictator() {
  const r = await api("/api/dictator");
  if (r.code !== 200) { log(`⚠️ ${r.j?.error || "Kunde inte ladda diktatorstatus"}`, false); return; }
  const { dictator, is_dictator, meets_req, owns_all_territories, min_level, coup_cost, coup_energy } = r.j;

  const statusHtml = dictator
    ? `<div class="panel">
        <h3>👑 Nuvarande Diktator: ${dictator.alias}${dictator.gang_name ? ` <span class="muted">${dictator.gang_name}</span>` : ""}</h3>
        <p class="muted">Nivå ${dictator.level} · Skattesats: <b>${dictator.tax_rate}%</b> på alla brott och rån i staden.</p>
        ${is_dictator ? `<p>Statskassa att ta ut: <b>${fmt(dictator.treasury)} kr</b></p>` : ""}
      </div>`
    : `<div class="panel">
        <h3>🏛️ Staden saknar diktator</h3>
        <p class="muted">Ingen styr staden just nu. Den som når nivå ${min_level} (eller tar över alla territorier) kan genomföra en statskupp och beskatta alla andra spelare!</p>
      </div>`;

  let controlsHtml = "";
  if (is_dictator) {
    controlsHtml = `
      <div class="panel">
        <h3>⚖️ Diktatorns Makt</h3>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px;">
          <label for="taxInput">Skattesats (0–25%):</label>
          <input id="taxInput" type="number" min="0" max="25" value="${dictator.tax_rate}" style="width:80px;">
          <button id="setTaxBtn" class="btn btn-primary">Sätt skatt</button>
        </div>
        <div class="row-actions">
          <button id="claimTaxBtn" class="btn btn-primary" ${dictator.treasury <= 0 ? "disabled" : ""}>💰 Ta ut statskassa (${fmt(dictator.treasury)} kr)</button>
          <button id="abdicateBtn" class="btn btn-ghost">🏳️ Avgå som diktator</button>
        </div>
      </div>`;
  } else {
    const reqText = meets_req
      ? `<span style="color:var(--ok,#4ade80)">✔ Uppfyller krav (Nivå ${min_level}+${owns_all_territories ? " / Alla territorier" : ""})</span>`
      : `<span class="muted">✖ Kräver nivå ${min_level} eller att ditt gäng kontrollerar alla territorier</span>`;
    controlsHtml = `
      <div class="panel">
        <h3>⚔️ ${dictator ? "Störta Diktatorn" : "Genomför Statskupp"}</h3>
        <p>${reqText}</p>
        <p class="muted">Kostnad: <b>${fmt(coup_cost)} kr</b> + <b>${coup_energy} energi</b>${dictator ? " (lyckandechans beror på din attack vs diktatorns försvar; misslyckande ger fängelse)" : ""}.</p>
        <button id="coupBtn" class="btn btn-primary" ${!meets_req ? "disabled" : ""}>👑 ${dictator ? "Störta diktatorn" : "Utropa dig till diktator"}</button>
      </div>`;
  }

  content.innerHTML = `
    <h2>👑 Diktator-läge</h2>
    ${statusHtml}
    ${controlsHtml}
  `;

  content.querySelector("#coupBtn")?.addEventListener("click", async () => {
    const res = await api("/api/dictator/coup", {});
    if (res.code !== 200) { log(`⚠️ ${res.j?.error || "Kunde inte genomföra statskupp"}`, false); return; }
    log(res.j.message, res.j.success);
    await refreshMe();
    await pageDictator();
  });

  content.querySelector("#setTaxBtn")?.addEventListener("click", async () => {
    const tax_rate = Number(content.querySelector("#taxInput").value);
    const res = await api("/api/dictator/tax", { tax_rate });
    if (res.code !== 200) { log(`⚠️ ${res.j?.error || "Kunde inte ändra skatt"}`, false); return; }
    log(`✅ Skattesats satt till ${res.j.tax_rate}%`);
    await refreshMe();
    await pageDictator();
  });

  content.querySelector("#claimTaxBtn")?.addEventListener("click", async () => {
    const res = await api("/api/dictator/claim", {});
    if (res.code !== 200) { log(`⚠️ ${res.j?.error || "Kunde inte ta ut statskassa"}`, false); return; }
    log(`💰 Du tog ut ${fmt(res.j.claimed)} kr ur statskassan!`);
    await refreshMe();
    await pageDictator();
  });

  content.querySelector("#abdicateBtn")?.addEventListener("click", async () => {
    const res = await api("/api/dictator/abdicate", {});
    if (res.code !== 200) { log(`⚠️ ${res.j?.error || "Kunde inte avgå"}`, false); return; }
    log("🏳️ Du har avgått som diktator.");
    await refreshMe();
    await pageDictator();
  });
}

async function pageWanted() {
  const { code, j } = await api("/api/wanted");
  if (code !== 200) return;
  const levels = j.labels.map((l) =>
    `<div class="wanted-lvl ${j.wanted >= l.min ? "active" : ""}"><b>${l.name}</b> <span class="muted">från ${l.min}</span></div>`
  ).join("");
  content.innerHTML = `<div class="panel"><h2>🚨 Polisjakt</h2>
    <p class="muted">Wanted ökar när du begår brott, rån och attacker. Från wanted ${j.huntMin} kan du starta en aktiv biljakt för att skaka av polisen.</p>
    ${j.hunting ? `<div class="banner wanted-banner">Sirenerna är nära – fly eller muta dig fri!</div>` : ""}
    ${j.chase ? `<div class="banner inj-banner">Biljakt pågår. <button class="btn btn-sm" data-go="chase">Fortsätt →</button></div>` : ""}
    <div class="stats-grid">
      <div class="statbox"><span>Nivå</span><b>${j.wanted}</b></div>
      <div class="statbox"><span>Status</span><b>${j.label}</b></div>
    </div>
    <div class="wanted-levels">${levels}</div>
    <div class="actions">
      <button class="btn btn-danger" id="fleePolice" ${!j.hunting || !j.hasCar || j.chase ? "disabled" : ""}>
        🏎️ Fly från polisen
      </button>
      <button class="btn btn-primary" id="reduceWanted" ${j.wanted <= 0 ? "disabled" : ""}>
        Muta polisen (−wanted, ${fmt(j.reduceCost)} 💵)
      </button>
      ${!j.hasCar ? `<button class="btn" data-go="cars">Skaffa bil först</button>` : ""}
    </div></div>`;
  bindGo();
  $("fleePolice").onclick = async () => {
    const r = await api("/api/wanted/flee", {});
    if (r.code === 200) { log("🚨 Polisjakt – gasa!"); await refreshMe(); go("chase"); }
    else log(`⚠️ ${r.j.error}`, false);
  };
  $("reduceWanted").onclick = async () => {
    const r = await api("/api/wanted/reduce", {});
    if (r.code === 200) log(`🕵️ Wanted sänkt med ${r.j.reduced} (−${fmt(r.j.cost)})`);
    else log(`⚠️ ${r.j.error}`, false);
    await refreshMe(); pageWanted();
  };
}

// ---------- Privatmeddelanden ----------
async function pagePm() {
  const { code, j } = await api("/api/pm");
  if (code !== 200) return;
  await api("/api/pm/read", {});
  await refreshMe();

  const opts = j.players.map((p) => `<option value="${p.id}">${p.alias}</option>`).join("");
  const inbox = j.inbox.map((m) =>
    `<div class="pm-row ${m.read ? "" : "unread"}"><b>${m.from_alias}</b> <span class="muted">${ago(m.created_at)}</span><br/>${escapeHtml(m.msg)}</div>`
  ).join("") || '<p class="muted">Inkorgen är tom.</p>';
  const sent = j.sent.map((m) =>
    `<div class="pm-row"><b>→ ${m.to_alias}</b> <span class="muted">${ago(m.created_at)}</span><br/>${escapeHtml(m.msg)}</div>`
  ).join("") || '<p class="muted">Inga skickade.</p>';

  content.innerHTML = `<div class="panel"><h2>✉️ Privatmeddelanden</h2>
    <div class="bank-actions" style="margin-bottom:14px">
      <select id="pmTo">${opts || '<option value="">Inga spelare</option>'}</select>
      <input id="pmMsg" placeholder="Meddelande…" maxlength="400" style="flex:1;min-width:160px" />
      <button class="btn btn-primary" id="pmSend">Skicka</button>
    </div>
    <div class="two-col">
      <div><h3>Inkorg</h3><div class="list">${inbox}</div></div>
      <div><h3>Skickade</h3><div class="list">${sent}</div></div>
    </div></div>`;

  $("pmSend").onclick = async () => {
    const r = await api("/api/pm", { toId: Number($("pmTo").value), msg: $("pmMsg").value });
    if (r.code === 200) { log(`✉️ Skickade till ${r.j.to}`); $("pmMsg").value = ""; }
    else log(`⚠️ ${r.j.error}`, false);
    pagePm();
  };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------- Bank ----------
function pageBank() {
  const atmBox = document.createElement("div");
  content.innerHTML = `<div class="panel"><h2>💰 Bank</h2>
    <p class="muted">Sätt in pengar för att skydda dem och tjäna ränta (0.06%/h).</p>
    <div class="bank-grid">
      <div class="statbox">Kontanter<br/><b>${fmt(ME.cash)} 💵</b></div>
      <div class="statbox">Bank<br/><b>${fmt(ME.bank)} 🏦</b></div>
    </div>
    <div class="bank-actions">
      <input id="bankAmt" type="number" min="1" placeholder="Belopp" />
      <button class="btn" id="dep">Sätt in</button>
      <button class="btn" id="wd">Ta ut</button>
    </div></div>`;
  async function act(action) {
    const amt = Number($("bankAmt").value);
    const r = await api("/api/bank", { action, amount: amt });
    if (r.code === 200) log(`💰 ${action === "deposit" ? "Satte in" : "Tog ut"} ${fmt(amt)} 💵`);
    else log(`⚠️ ${r.j.error}`, false);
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
    <td>${x.rank}</td><td>${x.alias} ${x.is_bot ? '<span class="muted">(NPC)</span>' : ""}</td><td>${x.level}</td>
    <td>${fmt(x[valKey])}${x.label ? ` <span class="muted">${x.label}</span>` : ""}</td></tr>`).join("");
  content.innerHTML = `<div class="panel"><h2>🏆 Rankinglista</h2>
    <div class="two-col">
      <div><h3>Förmögenhet</h3><table><tr><th>#</th><th>Alias</th><th>Nivå</th><th>💵</th></tr>${rows(j.wealth, "value")}</table></div>
      <div><h3>Rykte</h3><table><tr><th>#</th><th>Alias</th><th>Nivå</th><th>⭐</th></tr>${rows(j.honor, "rep")}</table></div>
    </div>
    <h3>Mest efterlysta</h3>
    <table><tr><th>#</th><th>Alias</th><th>Nivå</th><th>🚨</th></tr>${rows(j.wanted || [], "wanted")}</table>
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
        <h2>🛠️ Admin</h2>
        <p class="muted">Panelen är lösenordsskyddad.</p>
        <input id="admPassIn" type="password" placeholder="Adminlösenord" style="width:100%;padding:10px;border:1px solid var(--border);border-radius:8px;background:var(--bg2);color:var(--text);margin-bottom:12px" />
        <button class="btn btn-primary" id="admUnlock">🔓 Lås upp</button>
      </div>`;
    $("admUnlock").onclick = async () => {
      admPass = $("admPassIn").value;
      const test = await adminApi("/api/admin/players");
      if (test.code !== 200) { admPass = ""; log(`⚠️ ${test.j.error || "Fel lösenord"}`, false); return; }
      log("🔓 Admin upplåst!");
      await pageAdmin();
    };
    return;
  }

  const res = await adminApi("/api/admin/players");
  if (res.code !== 200) { admPass = ""; await pageAdmin(); return; }
  const opts = res.j.players.map((p) =>
    `<option value="${p.username}">${p.alias} (${p.username}) – nivå ${p.level} · ${fmt(p.cash)}💵</option>`).join("");
  content.innerHTML = `
    <div class="panel">
      <h2>🛠️ Admin / Fuskpanelen</h2>
      <p class="muted"><a href="javascript:void(0)" id="admLock">Lås igen</a></p>
      <div class="admin-grid">
        <label>Spelare<select id="admUser">${opts}</select></label>
        <label>Kontanter <input id="admCash" type="number" value="1000000" /></label>
        <label>Bank <input id="admBank" type="number" value="0" /></label>
        <label>Rykte <input id="admRep" type="number" value="0" /></label>
        <label>XP <input id="admXp" type="number" value="0" /></label>
        <label>Nivå <input id="admLevel" type="number" value="" placeholder="lämna tomt" /></label>
        <label>Energi <input id="admEnergy" type="number" value="" placeholder="max" /></label>
        <label>Hälsa <input id="admHealth" type="number" value="" placeholder="max" /></label>
      </div>
      <div class="actions">
        <button class="btn btn-primary" id="admApply">Applicera</button>
        <button class="btn" id="admTop">⚡ Fyll energi</button>
        <button class="btn" id="admAll">💪 Energi + hälsa + 1M</button>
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
    if (r.code === 200) log(`🛠️ ${r.j.alias}: ${fmt(r.j.cash)}💵 nivå ${r.j.level}`);
    else log(`⚠️ ${r.j.error}`, false);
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
  $("chatList").innerHTML = j.msgs.map((m) =>
    `<span class="chat-msg"><b>${m.alias}:</b> ${escapeHtml(m.msg)}</span>`).join(" ");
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
  await refreshMe();
  if (!ME) return;
  go("overview");
  await loadChat();
  chatTimer = setInterval(async () => {
    await refreshMe();
    await loadChat();
  }, 30000);
})();
