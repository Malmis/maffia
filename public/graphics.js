// =============================================================
//  MAFFIA – Noir SVG Graphics & Breaking News Newspaper
// =============================================================
(function () {
  "use strict";

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  function i18n() {
    return window.I18N || {
      t: (k) => k,
      trName: (s) => s,
      trServerMsg: (s) => s,
      fmtAgo: () => "",
    };
  }

  function hashStr(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function pageBanner(page, opts = {}) {
    const { t, trName } = i18n();
    const gid = `bg_${page}_${Math.floor(Math.random() * 1e6)}`;
    let topCol = "#120e0b";
    let botCol = "#221a13";
    let art = "";
    let caption = "";

    if (page === "login") {
      topCol = "#0c0908"; botCol = "#241811";
      art = `
        <polygon points="180,0 245,135 120,135" fill="#d8b45a" opacity="0.06"/>
        <polygon points="620,0 710,135 550,135" fill="#d8b45a" opacity="0.07"/>
        <circle cx="670" cy="36" r="24" fill="#d8b45a" opacity="0.82"/>
        <path d="M0 135 L0 88 L42 88 L42 54 L94 54 L94 94 L132 94 L132 34 L188 34 L188 84 L236 84 L236 48 L292 48 L292 98 L345 98 L345 28 L410 28 L410 80 L465 80 L465 52 L525 52 L525 94 L580 94 L580 38 L642 38 L642 88 L705 88 L705 62 L758 62 L758 96 L800 96 L800 135 Z" fill="#110d0a"/>
        <g fill="#e8c877" opacity="0.55">
          <rect x="148" y="48" width="7" height="9"/><rect x="164" y="48" width="7" height="9"/><rect x="148" y="66" width="7" height="9"/>
          <rect x="362" y="42" width="9" height="11"/><rect x="382" y="42" width="9" height="11"/><rect x="362" y="64" width="9" height="11"/>
          <rect x="598" y="52" width="8" height="10"/><rect x="616" y="52" width="8" height="10"/>
        </g>
        <g transform="translate(510,94)">
          <path d="M10 24 L26 8 L78 8 L98 20 L122 22 L126 32 L4 32 Z" fill="#1c1612" stroke="#d8b45a" stroke-width="1.3"/>
          <circle cx="28" cy="33" r="8" fill="#090706" stroke="#a4947f" stroke-width="1.5"/>
          <circle cx="96" cy="33" r="8" fill="#090706" stroke="#a4947f" stroke-width="1.5"/>
          <circle cx="123" cy="26" r="3" fill="#ffe28a"/>
        </g>
        <g transform="translate(62,56)">
          <ellipse cx="32" cy="18" rx="22" ry="5" fill="#060504"/>
          <path d="M18 18 L23 4 L41 4 L46 18 Z" fill="#080605"/>
          <circle cx="32" cy="30" r="11" fill="#2b2119"/>
          <path d="M12 78 Q14 44 32 44 Q50 44 52 78 Z" fill="#070504"/>
        </g>`;
    } else if (page === "overview") {
      const u = opts.user || {};
      const hot = (u.wanted || 0) >= 15 || u.police_hunting;
      const moonCol = hot ? "#d9382e" : "#d8b45a";
      topCol = "#0c0a09"; botCol = hot ? "#281312" : "#1e1711";
      art = `
        <circle cx="685" cy="40" r="24" fill="${moonCol}" opacity="0.88"/>
        <circle cx="685" cy="40" r="38" fill="${moonCol}" opacity="0.16"/>
        ${u.police_hunting ? `<circle cx="150" cy="24" r="18" fill="#3b82f6" opacity="0.22"/><circle cx="210" cy="24" r="18" fill="#ef4444" opacity="0.22"/>` : ""}
        <path d="M0 135 L0 90 L48 90 L48 60 L96 60 L96 98 L134 98 L134 38 L188 38 L188 86 L234 86 L234 50 L286 50 L286 102 L340 102 L340 30 L405 30 L405 80 L455 80 L455 54 L512 54 L512 96 L565 96 L565 36 L628 36 L628 88 L680 88 L680 64 L735 64 L735 98 L772 98 L772 52 L800 52 L800 135 Z" fill="#100d0a"/>
        <g fill="#f5c451" opacity="0.62">
          <rect x="148" y="54" width="8" height="10"/><rect x="165" y="54" width="8" height="10"/><rect x="148" y="72" width="8" height="10"/>
          <rect x="355" y="45" width="9" height="11"/><rect x="374" y="45" width="9" height="11"/><rect x="355" y="66" width="9" height="11"/>
          <rect x="582" y="50" width="9" height="11"/><rect x="602" y="50" width="9" height="11"/>
        </g>
        <g transform="translate(46,66)">
          <ellipse cx="32" cy="18" rx="22" ry="5" fill="#060504"/>
          <path d="M18 18 L22 4 L42 4 L46 18 Z" fill="#060504"/>
          <circle cx="32" cy="30" r="11" fill="#271e16"/>
          <path d="M12 72 Q14 44 32 44 Q50 44 52 72 Z" fill="#060504"/>
        </g>`;
      caption = `${esc(u.alias || "")} · ${esc(trName(u.rank || ""))}`;
    } else if (page === "crimes") {
      topCol = "#0e0c10"; botCol = "#1f1712";
      art = `
        <polygon points="150,12 225,135 75,135" fill="#e8c877" opacity="0.10"/>
        <rect x="146" y="14" width="8" height="121" fill="#2a221b"/>
        <circle cx="150" cy="16" r="9" fill="#ffe082"/>
        <path d="M270 135 L270 40 L370 40 L370 135 Z M420 135 L420 55 L520 55 L520 135 Z" fill="#130f0c"/>
        <g transform="translate(560,55)">
          <rect x="0" y="28" width="52" height="28" rx="4" fill="#3f7d47" stroke="#6ee787" stroke-width="1.4"/>
          <text x="26" y="47" text-anchor="middle" fill="#dcfce7" font-size="16" font-weight="bold">$</text>
          <path d="M-45 55 L-10 20 Q-2 12 6 18 L2 24" fill="none" stroke="#a4947f" stroke-width="4" stroke-linecap="round"/>
        </g>`;
      caption = t("crimes_title");
    } else if (page === "quests") {
      topCol = "#15110d"; botCol = "#261e15";
      art = `
        <g transform="translate(460,18)" opacity="0.9">
          <rect x="0" y="6" width="82" height="92" rx="4" fill="#2c2218" stroke="#d8b45a" stroke-width="1.3" transform="rotate(-6)"/>
          <rect x="96" y="10" width="82" height="92" rx="4" fill="#281e15" stroke="#b3302a" stroke-width="1.3" transform="rotate(4)"/>
          <rect x="192" y="4" width="82" height="92" rx="4" fill="#2c2218" stroke="#d8b45a" stroke-width="1.3" transform="rotate(-2)"/>
          <line x1="40" y1="20" x2="136" y2="28" stroke="#b3302a" stroke-width="2"/>
          <line x1="136" y1="28" x2="230" y2="18" stroke="#b3302a" stroke-width="2"/>
          <circle cx="40" cy="20" r="4" fill="#ef4444"/><circle cx="136" cy="28" r="4" fill="#ef4444"/><circle cx="230" cy="18" r="4" fill="#ef4444"/>
        </g>`;
      caption = t("quests_title");
    } else if (page === "train") {
      topCol = "#16100c"; botCol = "#281b12";
      art = `
        <polygon points="560,0 640,135 480,135" fill="#e8c877" opacity="0.09"/>
        <line x1="560" y1="0" x2="560" y2="30" stroke="#a4947f" stroke-width="3"/>
        <rect x="536" y="30" width="48" height="74" rx="14" fill="#7f1d1d" stroke="#d8b45a" stroke-width="1.5"/>
        <g transform="translate(650,82)">
          <rect x="0" y="14" width="90" height="6" fill="#9ca3af"/>
          <rect x="6" y="4" width="12" height="26" rx="2" fill="#d8b45a"/>
          <rect x="72" y="4" width="12" height="26" rx="2" fill="#d8b45a"/>
        </g>`;
      caption = t("train_title");
    } else if (page === "attack") {
      topCol = "#1a0c0c"; botCol = "#2e1212";
      art = `
        <g transform="translate(620,66)">
          <circle cx="0" cy="0" r="38" fill="none" stroke="#b3302a" stroke-width="2" opacity="0.8"/>
          <circle cx="0" cy="0" r="22" fill="none" stroke="#d8b45a" stroke-width="1.5" opacity="0.9"/>
          <circle cx="0" cy="0" r="5" fill="#ef4444"/>
          <line x1="-50" y1="0" x2="50" y2="0" stroke="#b3302a" stroke-width="1.5"/>
          <line x1="0" y1="-50" x2="0" y2="50" stroke="#b3302a" stroke-width="1.5"/>
        </g>
        <g transform="translate(460,42)" opacity="0.85">
          <path d="M0 30 L52 12 L58 22 L20 36 L28 54 L14 58 Z" fill="#a4947f"/>
          <path d="M120 30 L68 12 L62 22 L100 36 L92 54 L106 58 Z" fill="#d8b45a"/>
        </g>`;
      caption = t("atk_title");
    } else if (page === "chase") {
      topCol = "#0c101a"; botCol = "#1d1414";
      art = `
        <rect x="0" y="96" width="800" height="39" fill="#141418"/>
        <line x1="20" y1="114" x2="780" y2="114" stroke="#d8b45a" stroke-width="3" stroke-dasharray="28 18" opacity="0.7"/>
        <g transform="translate(520,70)">
          <path d="M6 26 L24 10 L76 10 L96 22 L116 24 L118 34 L2 34 Z" fill="#1e293b" stroke="#94a3b8" stroke-width="1.4"/>
          <circle cx="24" cy="35" r="7" fill="#090706"/><circle cx="94" cy="35" r="7" fill="#090706"/>
          <rect x="115" y="26" width="6" height="4" fill="#fde047"/>
        </g>
        <g transform="translate(260,72)">
          <path d="M6 26 L22 12 L72 12 L90 24 L108 26 L108 34 L2 34 Z" fill="#111827" stroke="#cbd5e1" stroke-width="1.3"/>
          <rect x="38" y="7" width="12" height="5" rx="2" fill="#ef4444"/>
          <rect x="50" y="7" width="12" height="5" rx="2" fill="#3b82f6"/>
          <circle cx="44" cy="9" r="18" fill="#ef4444" opacity="0.22"/>
          <circle cx="56" cy="9" r="18" fill="#3b82f6" opacity="0.22"/>
          <circle cx="24" cy="35" r="7" fill="#090706"/><circle cx="88" cy="35" r="7" fill="#090706"/>
        </g>`;
      caption = t("chase_title");
    } else if (page === "heist") {
      topCol = "#12100d"; botCol = "#251c12";
      art = `
        <g transform="translate(590,14)">
          <circle cx="52" cy="52" r="46" fill="#26211c" stroke="#d8b45a" stroke-width="3"/>
          <circle cx="52" cy="52" r="34" fill="#171310" stroke="#a4947f" stroke-width="1.5"/>
          <circle cx="52" cy="52" r="12" fill="#d8b45a"/>
          <line x1="52" y1="22" x2="52" y2="82" stroke="#d8b45a" stroke-width="4"/>
          <line x1="22" y1="52" x2="82" y2="52" stroke="#d8b45a" stroke-width="4"/>
        </g>
        <line x1="350" y1="0" x2="520" y2="135" stroke="#ef4444" stroke-width="1.5" opacity="0.5"/>
        <line x1="420" y1="135" x2="540" y2="0" stroke="#ef4444" stroke-width="1.5" opacity="0.5"/>`;
      caption = t("heist_title");
    } else if (page === "bombs") {
      topCol = "#1c0b09"; botCol = "#2d140c";
      art = `
        <g transform="translate(560,20)">
          <circle cx="65" cy="52" r="48" fill="#ef4444" opacity="0.16"/>
          <rect x="20" y="34" width="76" height="44" rx="6" fill="#7f1d1d" stroke="#d8b45a" stroke-width="1.6"/>
          <rect x="28" y="42" width="38" height="16" rx="2" fill="#090706"/>
          <text x="47" y="54" text-anchor="middle" fill="#ef4444" font-family="monospace" font-size="11" font-weight="bold">00:05</text>
          <path d="M58 34 Q72 14 92 20" fill="none" stroke="#d8b45a" stroke-width="3"/>
          <polygon points="94,10 98,18 106,16 100,22 106,28 97,25 92,32 92,23 84,21 91,17" fill="#fde047"/>
        </g>`;
      caption = t("bombs_title");
    } else if (page === "jail") {
      topCol = "#0c0e12"; botCol = "#1a1d24";
      art = `
        <rect x="520" y="18" width="90" height="62" rx="4" fill="#1e293b" stroke="#475569" stroke-width="2"/>
        <circle cx="578" cy="40" r="12" fill="#cbd5e1" opacity="0.7"/>
        <g stroke="#64748b" stroke-width="6">
          <line x1="460" y1="0" x2="460" y2="135"/><line x1="505" y1="0" x2="505" y2="135"/>
          <line x1="550" y1="0" x2="550" y2="135"/><line x1="595" y1="0" x2="595" y2="135"/>
          <line x1="640" y1="0" x2="640" y2="135"/><line x1="685" y1="0" x2="685" y2="135"/>
        </g>`;
      caption = t("jail_title");
    } else if (page === "hospital") {
      topCol = "#0c1216"; botCol = "#1f1215";
      art = `
        <polygon points="620,0 710,135 530,135" fill="#ef4444" opacity="0.06"/>
        <g transform="translate(460,26)">
          <rect x="0" y="14" width="126" height="58" rx="6" fill="#090d12" stroke="#334155" stroke-width="1.6"/>
          <polyline points="8,44 34,44 44,24 54,62 64,30 74,44 118,44" fill="none" stroke="#4ade80" stroke-width="2.4" stroke-linejoin="round"/>
        </g>
        <g transform="translate(615,20)">
          <rect x="0" y="0" width="84" height="84" rx="12" fill="#261214" stroke="#d8b45a" stroke-width="1.8"/>
          <rect x="33" y="16" width="18" height="52" rx="3" fill="#ef4444"/>
          <rect x="16" y="33" width="52" height="18" rx="3" fill="#ef4444"/>
        </g>`;
      caption = t("hosp_title");
    } else if (page === "shop") {
      topCol = "#13100d"; botCol = "#261d14";
      art = `
        <g transform="translate(500,26)">
          <rect x="0" y="10" width="95" height="62" rx="6" fill="#1d1814" stroke="#d8b45a" stroke-width="1.4"/>
          <path d="M22 44 L72 44 L72 52 L34 52 L28 66 L18 66 Z" fill="#d8b45a"/>
          <rect x="115" y="10" width="95" height="62" rx="6" fill="#1d1814" stroke="#a4947f" stroke-width="1.4"/>
          <path d="M145 24 L180 24 L185 60 L140 60 Z" fill="#374151" stroke="#9ca3af" stroke-width="1.5"/>
        </g>`;
      caption = t("shop_title");
    } else if (page === "cars") {
      topCol = "#101014"; botCol = "#221a12";
      art = `
        <polygon points="600,0 710,135 490,135" fill="#d8b45a" opacity="0.08"/>
        <g transform="translate(490,64)">
          <path d="M12 36 L44 12 L118 10 L158 26 L182 32 L182 44 L8 44 Z" fill="#231c16" stroke="#d8b45a" stroke-width="1.8"/>
          <circle cx="44" cy="46" r="12" fill="#090706" stroke="#e8c877" stroke-width="2"/>
          <circle cx="148" cy="46" r="12" fill="#090706" stroke="#e8c877" stroke-width="2"/>
          <circle cx="179" cy="36" r="4" fill="#fef08a"/>
        </g>`;
      caption = t("cars_title");
    } else if (page === "gang") {
      const hasWar = !!opts.war;
      topCol = hasWar ? "#1f0b0b" : "#120f0d";
      botCol = hasWar ? "#331111" : "#221a14";
      const gName = opts.gang ? `[${opts.gang.tag}] ${opts.gang.name}` : t("gang_no_gang_title");
      art = `
        <g transform="translate(610,18)">
          <path d="M40 6 L76 20 L70 64 Q58 88 40 98 Q22 88 10 64 L4 20 Z" fill="#1c1512" stroke="${hasWar ? "#ef4444" : "#d8b45a"}" stroke-width="2.4"/>
          <path d="M24 32 L56 64 M56 32 L24 64" stroke="${hasWar ? "#f87171" : "#e8c877"}" stroke-width="4" stroke-linecap="round"/>
        </g>`;
      caption = gName;
    } else if (page === "restaurants") {
      topCol = "#17100c"; botCol = "#291813";
      art = `
        <g transform="translate(490,18)">
          <rect x="0" y="28" width="210" height="88" rx="4" fill="#1b1410" stroke="#d8b45a" stroke-width="1.4"/>
          <path d="M-8 28 L218 28 L206 48 L4 48 Z" fill="#b3302a"/>
          <rect x="24" y="60" width="52" height="36" fill="#e8c877" opacity="0.28"/>
          <rect x="134" y="60" width="52" height="36" fill="#e8c877" opacity="0.28"/>
          <rect x="88" y="58" width="34" height="58" fill="#d8b45a" opacity="0.45"/>
        </g>`;
      caption = t("rest_title");
    } else if (page === "hotels") {
      topCol = "#10121a"; botCol = "#211a14";
      art = `
        <g transform="translate(530,12)">
          <rect x="20" y="14" width="130" height="108" fill="#161822" stroke="#d8b45a" stroke-width="1.6"/>
          <path d="M62 122 L62 84 L108 84 L108 122 Z" fill="#d8b45a" opacity="0.55"/>
          <g fill="#f5c451" opacity="0.65">
            <rect x="36" y="28" width="16" height="14"/><rect x="77" y="28" width="16" height="14"/><rect x="118" y="28" width="16" height="14"/>
            <rect x="36" y="54" width="16" height="14"/><rect x="77" y="54" width="16" height="14"/><rect x="118" y="54" width="16" height="14"/>
          </g>
        </g>`;
      caption = t("hotel_title");
    } else if (page === "dictator") {
      topCol = "#1b130a"; botCol = "#2c1e0f";
      art = `
        <g transform="translate(560,18)">
          <path d="M12 72 L22 24 L50 50 L72 14 L94 50 L122 24 L132 72 Z" fill="#d8b45a" stroke="#fde047" stroke-width="2"/>
          <rect x="12" y="76" width="120" height="14" rx="3" fill="#b3302a" stroke="#d8b45a" stroke-width="1.4"/>
          <circle cx="72" cy="12" r="5" fill="#fef08a"/>
        </g>`;
      caption = opts.dictator ? `👑 ${opts.dictator.alias}` : t("dict_title");
    } else if (page === "wanted") {
      topCol = "#120c14"; botCol = "#2a1115";
      art = `
        <circle cx="620" cy="68" r="52" fill="none" stroke="#ef4444" stroke-width="1.6" opacity="0.5"/>
        <circle cx="620" cy="68" r="34" fill="none" stroke="#3b82f6" stroke-width="1.6" opacity="0.5"/>
        <circle cx="620" cy="68" r="14" fill="#ef4444" opacity="0.7"/>
        <line x1="620" y1="68" x2="660" y2="34" stroke="#fde047" stroke-width="2"/>`;
      caption = t("wanted_title");
    } else if (page === "bank") {
      topCol = "#12110d"; botCol = "#241f14";
      art = `
        <g transform="translate(530,14)">
          <polygon points="90,4 176,34 4,34" fill="#2c2419" stroke="#d8b45a" stroke-width="1.6"/>
          <rect x="20" y="38" width="14" height="62" fill="#d8b45a" opacity="0.8"/>
          <rect x="58" y="38" width="14" height="62" fill="#d8b45a" opacity="0.8"/>
          <rect x="108" y="38" width="14" height="62" fill="#d8b45a" opacity="0.8"/>
          <rect x="146" y="38" width="14" height="62" fill="#d8b45a" opacity="0.8"/>
          <rect x="4" y="102" width="172" height="12" fill="#2c2419" stroke="#d8b45a" stroke-width="1.4"/>
        </g>`;
      caption = t("bank_title");
    } else if (page === "leaderboard") {
      topCol = "#16120b"; botCol = "#2a2011";
      art = `
        <g transform="translate(590,18)">
          <path d="M22 10 L78 10 L72 52 Q50 74 28 52 Z" fill="#d8b45a" stroke="#fef08a" stroke-width="1.8"/>
          <rect x="44" y="62" width="12" height="22" fill="#d8b45a"/>
          <rect x="28" y="84" width="44" height="12" rx="3" fill="#b3302a" stroke="#d8b45a" stroke-width="1.2"/>
        </g>`;
      caption = t("lb_title");
    } else if (page === "pm") {
      topCol = "#111014"; botCol = "#211b15";
      art = `
        <g transform="translate(560,26)">
          <rect x="0" y="0" width="130" height="80" rx="6" fill="#261e16" stroke="#d8b45a" stroke-width="1.6"/>
          <polyline points="0,0 65,46 130,0" fill="none" stroke="#d8b45a" stroke-width="1.6"/>
          <circle cx="65" cy="46" r="10" fill="#b3302a" stroke="#e8c877" stroke-width="1.4"/>
        </g>`;
      caption = t("pm_title");
    } else {
      caption = "";
    }

    return `<div class="gfx-banner">
      <svg viewBox="0 0 800 135" width="100%" height="135" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${topCol}"/>
            <stop offset="100%" stop-color="${botCol}"/>
          </linearGradient>
        </defs>
        <rect width="800" height="135" fill="url(#${gid})"/>
        ${art}
        ${caption ? `<text x="24" y="112" fill="#e9e0d0" font-family="Segoe UI, sans-serif" font-size="18" font-weight="700" opacity="0.92">${esc(caption)}</text>` : ""}
      </svg>
    </div>`;
  }

  function territoryMap(territories) {
    const { t } = i18n();
    const byId = {};
    for (const tr of territories || []) byId[tr.id] = tr;

    const shapes = [
      { id: "vasastan",    pts: "240,18 395,18 395,88 255,88", cx: 320, cy: 54 },
      { id: "norrmalm",    pts: "405,22 520,22 520,96 405,96", cx: 462, cy: 58 },
      { id: "östermalm",   pts: "530,18 710,24 725,112 530,104", cx: 625, cy: 62 },
      { id: "kungsholmen", pts: "85,78 245,78 245,142 95,142", cx: 168, cy: 110 },
      { id: "gamlastan",   pts: "390,102 475,102 468,148 396,148", cx: 432, cy: 126 },
      { id: "hägersten",   pts: "75,158 265,158 255,224 65,218", cx: 162, cy: 190 },
      { id: "sodermalm",   pts: "280,152 515,152 505,222 275,222", cx: 392, cy: 186 },
      { id: "hammarby",    pts: "528,154 718,148 730,222 522,222", cx: 625, cy: 186 },
    ];

    const polys = shapes.map((s) => {
      const tr = byId[s.id];
      const fill = tr?.owned_by_me ? "#245435" : tr?.owner ? "#5c1d1b" : "#1f2430";
      const stroke = tr?.owned_by_me ? "#58b368" : tr?.owner ? "#d9534f" : "#4b5563";
      const label = tr ? tr.name : s.id;
      const tag = tr?.owner ? `[${tr.owner.tag}]` : "";
      return `<g>
        <polygon points="${s.pts}" fill="${fill}" stroke="${stroke}" stroke-width="2.2" opacity="0.92"/>
        <text x="${s.cx}" y="${s.cy - (tag ? 4 : -4)}" text-anchor="middle" fill="#e9e0d0" font-family="Segoe UI, sans-serif" font-size="12" font-weight="700">${esc(label)}</text>
        ${tag ? `<text x="${s.cx}" y="${s.cy + 12}" text-anchor="middle" fill="#e8c877" font-family="Segoe UI, sans-serif" font-size="11" font-weight="700">${esc(tag)}</text>` : ""}
      </g>`;
    }).join("");

    return `<div class="gfx-banner" style="padding:10px;background:#0a0d12">
      <svg viewBox="0 0 800 240" width="100%" height="220" xmlns="http://www.w3.org/2000/svg">
        <rect width="800" height="240" fill="#0b121e" rx="8"/>
        <path d="M0 146 Q250 132 500 144 T800 138" fill="none" stroke="#162840" stroke-width="18"/>
        <path d="M0 95 Q280 88 560 98 T800 94" fill="none" stroke="#132238" stroke-width="10"/>
        ${polys}
      </svg>
      <div style="display:flex;gap:16px;justify-content:center;font-size:12px;color:#a4947f;margin-top:6px">
        <span><b style="color:#58b368">■</b> ${esc(t("map_legend_yours"))}</span>
        <span><b style="color:#d9534f">■</b> ${esc(t("map_legend_rival"))}</span>
        <span><b style="color:#6b7280">■</b> ${esc(t("map_legend_free"))}</span>
      </div>
    </div>`;
  }

  function itemIcon(kind, id) {
    let inner = "";
    const k = String(kind || "");
    const item = String(id || "");

    if (k === "weapon") {
      if (item === "trästav" || item === "batong") {
        inner = `<line x1="8" y1="32" x2="32" y2="8" stroke="#d8b45a" stroke-width="5" stroke-linecap="round"/>`;
      } else if (item === "springare") {
        inner = `<path d="M8 32 L18 22 L32 8 L26 24 L18 22" fill="#cbd5e1" stroke="#94a3b8" stroke-width="1.5"/>`;
      } else if (item === "handgranat") {
        inner = `<circle cx="20" cy="23" r="10" fill="#4d7c0f" stroke="#d8b45a" stroke-width="1.5"/><rect x="17" y="9" width="6" height="5" fill="#9ca3af"/>`;
      } else if (item === "raket") {
        inner = `<rect x="6" y="16" width="26" height="8" rx="2" fill="#4b5563" stroke="#d8b45a" stroke-width="1.3"/><polygon points="32,16 38,20 32,24" fill="#ef4444"/>`;
      } else {
        inner = `<path d="M8 16 L31 16 L31 22 L17 22 L14 32 L8 32 Z" fill="#d8b45a"/>`;
      }
    } else if (k === "armor") {
      inner = `<path d="M11 9 L29 9 L32 31 L8 31 Z" fill="#374151" stroke="#d8b45a" stroke-width="1.6"/><line x1="20" y1="11" x2="20" y2="30" stroke="#9ca3af" stroke-width="1.4"/>`;
    } else if (k === "car") {
      const col = item === "lambo" ? "#eab308" : item === "porsche" ? "#b3302a" : item === "pansarbil" ? "#475569" : "#d8b45a";
      return `<span class="gfx-car-icon"><svg viewBox="0 0 56 32" width="48" height="28" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 22 L12 10 L36 10 L46 18 L52 20 L52 25 L4 25 Z" fill="#1e1915" stroke="${col}" stroke-width="1.6"/>
        <circle cx="14" cy="26" r="4.2" fill="#090706" stroke="#a4947f" stroke-width="1.2"/>
        <circle cx="42" cy="26" r="4.2" fill="#090706" stroke="#a4947f" stroke-width="1.2"/>
      </svg></span>`;
    } else if (k === "bomb") {
      if (item === "bilbomb") {
        inner = `<path d="M5 25 L10 15 L26 15 L33 21 L36 23 L36 28 L5 28 Z" fill="#1e1915" stroke="#d8b45a" stroke-width="1.4"/><circle cx="12" cy="29" r="3" fill="#090706" stroke="#a4947f" stroke-width="1"/><circle cx="29" cy="29" r="3" fill="#090706" stroke="#a4947f" stroke-width="1"/><circle cx="20" cy="21" r="2.8" fill="#ef4444"/><circle cx="20" cy="21" r="5" fill="#ef4444" opacity="0.28"/>`;
      } else if (item === "plastisk") {
        inner = `<rect x="7" y="12" width="26" height="18" rx="3" fill="#7f1d1d" stroke="#d8b45a" stroke-width="1.5"/><rect x="12" y="16" width="16" height="7" rx="1" fill="#090706"/><text x="20" y="22" text-anchor="middle" fill="#ef4444" font-family="monospace" font-size="6" font-weight="bold">C4</text><circle cx="29" cy="26" r="1.8" fill="#fde047"/>`;
      } else {
        inner = `<rect x="10" y="16" width="16" height="16" rx="4" transform="rotate(-25 18 24)" fill="#7f1d1d" stroke="#d8b45a" stroke-width="1.5"/><path d="M23 15 Q29 8 34 11" fill="none" stroke="#d8b45a" stroke-width="2"/><circle cx="35" cy="11" r="2.8" fill="#fde047"/>`;
      }
    } else if (k === "vice") {
      if (item.startsWith("knark_svamp")) {
        inner = `<path d="M10 21 Q20 7 30 21 Z" fill="#b3302a" stroke="#e8c877" stroke-width="1.3"/><rect x="17" y="21" width="6" height="11" rx="2" fill="#e9e0d0"/>`;
      } else if (item.startsWith("knark_")) {
        inner = `<rect x="11" y="13" width="18" height="14" rx="7" fill="#d8b45a" stroke="#b3302a" stroke-width="1.4" transform="rotate(-30 20 20)"/>`;
      } else if (item.startsWith("tat_") || item.startsWith("pierce_") || item === "konsbyte") {
        inner = `<circle cx="20" cy="20" r="10" fill="none" stroke="#d8b45a" stroke-width="2"/><path d="M15 15 L25 25 M25 15 L15 25" stroke="#b3302a" stroke-width="2"/>`;
      } else if (item === "rokbomb" || item === "fotanglar") {
        inner = `<circle cx="20" cy="22" r="9" fill="#475569" stroke="#e8c877" stroke-width="1.5"/>`;
      } else {
        inner = `<path d="M20 31 C10 23 8 15 14 11 C17 9 20 12 20 14 C20 12 23 9 26 11 C32 15 30 23 20 31 Z" fill="#b3302a" stroke="#e8c877" stroke-width="1.3"/>`;
      }
    } else if (k === "restaurant" || k === "business" || k === "property") {
      if (item.includes("kasino")) {
        inner = `<circle cx="20" cy="20" r="11" fill="#7f1d1d" stroke="#d8b45a" stroke-width="2"/><circle cx="20" cy="20" r="5" fill="#d8b45a"/>`;
      } else if (item.includes("bordell")) {
        inner = `<path d="M20 31 C10 23 8 15 14 11 C17 9 20 12 20 14 C20 12 23 9 26 11 C32 15 30 23 20 31 Z" fill="#b3302a" stroke="#d8b45a" stroke-width="1.4"/>`;
      } else {
        inner = `<rect x="9" y="13" width="22" height="18" rx="2" fill="#261e16" stroke="#d8b45a" stroke-width="1.5"/><path d="M7 13 L33 13 L30 18 L10 18 Z" fill="#b3302a"/>`;
      }
    } else if (k === "hotel") {
      inner = `<rect x="11" y="7" width="18" height="26" fill="#1b1d26" stroke="#d8b45a" stroke-width="1.5"/><rect x="16" y="23" width="8" height="10" fill="#d8b45a" opacity="0.7"/>`;
    } else {
      inner = `<circle cx="20" cy="20" r="10" fill="#2c2419" stroke="#d8b45a" stroke-width="1.5"/>`;
    }

    return `<span class="gfx-item-icon"><svg viewBox="0 0 40 40" width="32" height="32" xmlns="http://www.w3.org/2000/svg">${inner}</svg></span>`;
  }

  function miniAvatar(seed, isBot = false) {
    const h = hashStr(seed);
    const hats = ["fedora", "beanie", "cap", "none"];
    const skins = ["#f2c9ac", "#d8a47f", "#8d5524", "#523218"];
    const suits = ["#14161f", "#2c1a24", "#1a2b24", "#2b2416"];
    const hat = hats[h % hats.length];
    const skin = skins[(h >> 3) % skins.length];
    const suit = suits[(h >> 6) % suits.length];
    const glasses = (h >> 9) % 2 === 0;
    const hatSvg = hat === "fedora"
      ? `<ellipse cx="20" cy="10" rx="12" ry="2.5" fill="#090706"/><path d="M12 10 L14 4 L26 4 L28 10 Z" fill="#11131c"/>`
      : hat === "beanie"
      ? `<path d="M11 13 Q20 2 29 13 Z" fill="#2b3040"/>`
      : hat === "cap"
      ? `<path d="M11 12 Q20 4 29 12 Z" fill="#1f2937"/><line x1="11" y1="12" x2="32" y2="12" stroke="#111827" stroke-width="2"/>`
      : "";
    const eyeSvg = glasses
      ? `<rect x="13" y="16" width="6" height="3" rx="1" fill="#050608"/><rect x="21" y="16" width="6" height="3" rx="1" fill="#050608"/>`
      : `<circle cx="16" cy="18" r="1.2" fill="#111"/><circle cx="24" cy="18" r="1.2" fill="#111"/>`;
    return `<span class="gfx-avatar-mini"><svg viewBox="0 0 40 40" width="32" height="32" xmlns="http://www.w3.org/2000/svg">
      <rect width="40" height="40" rx="6" fill="${isBot ? "#181412" : "#151924"}"/>
      <path d="M7 40 Q8 27 20 27 Q32 27 33 40 Z" fill="${suit}"/>
      <circle cx="20" cy="18" r="8.5" fill="${skin}"/>
      ${hatSvg}${eyeSvg}
    </svg></span>`;
  }

  function eventIcon(type) {
    let svgInner = "";
    if (type === "bomb_boom") {
      svgInner = `<circle cx="24" cy="24" r="20" fill="#ef4444" opacity="0.22"/>
        <polygon points="24,4 29,15 41,11 33,21 44,28 31,30 35,42 24,33 13,42 17,30 4,28 15,21 7,11 19,15" fill="#b3302a" stroke="#fde047" stroke-width="1.6"/>`;
    } else if (type === "bomb_plant") {
      svgInner = `<circle cx="22" cy="28" r="12" fill="#7f1d1d" stroke="#d8b45a" stroke-width="1.8"/><path d="M27 17 Q33 8 39 12" fill="none" stroke="#d8b45a" stroke-width="2.2"/><circle cx="40" cy="12" r="3.5" fill="#fde047"/>`;
    } else if (type === "gang_war") {
      svgInner = `<path d="M24 5 L41 13 L38 32 Q31 41 24 44 Q17 41 10 32 L7 13 Z" fill="#3a1212" stroke="#d8b45a" stroke-width="1.8"/><path d="M15 16 L33 34 M33 16 L15 34" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/>`;
    } else if (type === "heist") {
      svgInner = `<rect x="8" y="10" width="32" height="28" rx="4" fill="#26211c" stroke="#d8b45a" stroke-width="1.8"/><circle cx="24" cy="24" r="7" fill="#d8b45a"/>`;
    } else if (type === "carjack") {
      svgInner = `<path d="M6 28 L13 17 L33 17 L41 24 L43 30 L6 30 Z" fill="#1d1814" stroke="#d8b45a" stroke-width="1.8"/><circle cx="14" cy="31" r="4" fill="#e8c877"/><circle cx="35" cy="31" r="4" fill="#e8c877"/>`;
    } else if (type === "dictator") {
      svgInner = `<path d="M8 34 L12 14 L20 24 L24 10 L28 24 L36 14 L40 34 Z" fill="#d8b45a" stroke="#fef08a" stroke-width="1.5"/>`;
    } else if (type === "bank_takeover") {
      svgInner = `<polygon points="24,6 42,16 6,16" fill="#d8b45a"/><rect x="10" y="18" width="6" height="18" fill="#d8b45a"/><rect x="21" y="18" width="6" height="18" fill="#d8b45a"/><rect x="32" y="18" width="6" height="18" fill="#d8b45a"/><rect x="6" y="37" width="36" height="5" fill="#b3302a"/>`;
    } else if (type === "jail") {
      svgInner = `<rect x="8" y="8" width="32" height="32" rx="4" fill="#14171f" stroke="#64748b" stroke-width="2"/><line x1="17" y1="8" x2="17" y2="40" stroke="#94a3b8" stroke-width="2.5"/><line x1="24" y1="8" x2="24" y2="40" stroke="#94a3b8" stroke-width="2.5"/><line x1="31" y1="8" x2="31" y2="40" stroke="#94a3b8" stroke-width="2.5"/>`;
    } else if (type === "hospital") {
      svgInner = `<rect x="8" y="8" width="32" height="32" rx="6" fill="#261414" stroke="#ef4444" stroke-width="1.8"/><rect x="21" y="14" width="6" height="20" fill="#ef4444"/><rect x="14" y="21" width="20" height="6" fill="#ef4444"/>`;
    } else if (type === "levelup") {
      svgInner = `<polygon points="24,5 29,18 43,18 32,26 36,40 24,31 12,40 16,26 5,18 19,18" fill="#d8b45a" stroke="#fef08a" stroke-width="1.6"/>`;
    } else {
      svgInner = `<circle cx="24" cy="24" r="14" fill="none" stroke="#b3302a" stroke-width="2"/><circle cx="24" cy="24" r="4" fill="#ef4444"/>`;
    }
    return `<span class="gfx-event-icon"><svg viewBox="0 0 48 48" width="42" height="42" xmlns="http://www.w3.org/2000/svg">${svgInner}</svg></span>`;
  }

  function classifyNews(msg) {
    const s = String(msg || "");
    if (s.includes("GÄNGKRIG") || s.includes("GANG WAR")) return { evType: "gang_war", hlKey: "news_hl_war" };
    if (s.includes("BOOM!") || s.includes("exploderade")) return { evType: "bomb_boom", hlKey: "news_hl_bomb" };
    if (s.includes("STATSKUPP") || s.includes("COUP")) return { evType: "dictator", hlKey: "news_hl_coup" };
    if (s.includes("BANKKUPP") || s.includes("BANK TAKEOVER")) return { evType: "bank_takeover", hlKey: "news_hl_bank" };
    return { evType: "attack", hlKey: "news_hl_city" };
  }

  function newsCard(item, opts = {}) {
    const { t, trServerMsg, fmtAgo } = i18n();
    const { evType, hlKey } = classifyNews(item.msg);
    const body = trServerMsg(item.msg);
    const when = item.created_at ? fmtAgo(item.created_at) : "";
    return `<div class="${opts.toast ? "news-toast" : "news-paper"}">
      <div class="news-masthead">
        <span>🗞️ ${esc(t("news_paper_name"))}</span>
        <span class="news-badge">${esc(t("news_breaking"))}</span>
        ${opts.toast ? `<button class="news-close" aria-label="${esc(t("close"))}">×</button>` : `<span class="muted">${esc(when)}</span>`}
      </div>
      <div class="news-body">
        ${eventIcon(evType)}
        <div>
          <div class="news-headline">${esc(t(hlKey))}</div>
          <div class="news-copy">${esc(body)}</div>
        </div>
      </div>
    </div>`;
  }

  if (typeof window !== "undefined") {
    window.GFX = {
      pageBanner,
      territoryMap,
      itemIcon,
      miniAvatar,
      eventIcon,
      newsCard,
    };
  }
})();
