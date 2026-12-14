// =============================================================
//  MAFFIA – speldata, databas och all spelmekanik
//  Använder Node:s inbyggda SQLite (node:sqlite, Node >= 22)
// =============================================================
"use strict";

const { DatabaseSync } = require("node:sqlite");
const crypto = require("node:crypto");
const path = require("node:path");
const express = require("express");

const DB_PATH = path.join(__dirname, "maffia.db");
const db = new DatabaseSync(DB_PATH);

// -------------------------------------------------------------
//  Konfiguration
// -------------------------------------------------------------
const CFG = {
  ENERGY_REGEN_MS: 20_000,
  HEALTH_REGEN_MS: 10_000,
  BANK_INTEREST: 0.06,
  ATTACK_COOLDOWN_MS: 2_000,
  WANTED_DECAY_MS: 90_000,      // -1 wanted var 90:e sek
  GANG_CREATE_COST: 50_000,
  TERRITORY_CLAIM_ENERGY: 25,
  WAR_DURATION_MS: 24 * 3_600_000,
  CHASE_COOLDOWN_MS: 45_000,
  HEIST_COOLDOWN_MS: 90_000,
  GANG_RAID_COOLDOWN_MS: 180_000,
  POLICE_HUNT_MIN_WANTED: 12,
  WAR_DECLARE_ENERGY: 30,
  BOMB_MAX_ACTIVE: 3,
};

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "apakaka";

function maxEnergyFor(level) { return Math.min(10000, 300 + (level - 1) * 20); }
function maxHealthFor(level) { return 100 + (level - 1) * 20; }
function xpNeeded(level) { return Math.round(100 * Math.pow(level, 1.45)); }
function attackPower(u, wAtk) { return u.level * 5 + u.styrka + (wAtk || 0); }
function defensePower(u, dDef) { return u.level * 4 + u.forsvar + (dDef || 0); }
function dayKey(ts = Date.now()) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// -------------------------------------------------------------
//  Speldata
// -------------------------------------------------------------
const CRIMES = [
  { id: "fickstjäl",     name: "Fickstöld",              minLevel: 1,  energy: 5,  cash: [150, 700],       xp: [8, 20],     atkNeed: 2,   rep: 2,  wanted: 1 },
  { id: "inbrott",       name: "Inbrott",                minLevel: 2,  energy: 8,  cash: [500, 2000],      xp: [15, 35],    atkNeed: 8,   rep: 4,  wanted: 2 },
  { id: "kortbedrageri", name: "Kreditkortsbedrägeri",   minLevel: 3,  energy: 10, cash: [900, 3200],      xp: [20, 45],    atkNeed: 14,  rep: 6,  wanted: 2 },
  { id: "bilstöld",      name: "Bilstöld",               minLevel: 4,  energy: 12, cash: [1800, 6000],     xp: [28, 60],    atkNeed: 22,  rep: 9,  wanted: 3 },
  { id: "narkotikalang", name: "Narkotikalang",          minLevel: 5,  energy: 14, cash: [3000, 9500],     xp: [40, 85],    atkNeed: 32,  rep: 12, wanted: 3 },
  { id: "bankrån",       name: "Bankrån",                minLevel: 6,  energy: 18, cash: [5500, 16000],    xp: [60, 130],   atkNeed: 45,  rep: 16, wanted: 5 },
  { id: "vapensmuggling",name: "Vapensmuggling",         minLevel: 7,  energy: 20, cash: [9000, 26000],    xp: [80, 170],   atkNeed: 60,  rep: 21, wanted: 5 },
  { id: "kasinokupp",    name: "Kasinokupp",             minLevel: 8,  energy: 24, cash: [14000, 40000],   xp: [110, 230],  atkNeed: 80,  rep: 27, wanted: 6 },
  { id: "likvidering",   name: "Lönnmord",               minLevel: 9,  energy: 28, cash: [22000, 60000],   xp: [150, 310],  atkNeed: 105, rep: 34, wanted: 8 },
  { id: "storkupp",      name: "Storkupp",               minLevel: 10, energy: 34, cash: [35000, 90000],   xp: [200, 420],  atkNeed: 135, rep: 42, wanted: 9 },
  { id: "konvojkapning", name: "Konvojkapning",          minLevel: 12, energy: 40, cash: [55000, 140000],  xp: [280, 550],  atkNeed: 175, rep: 55, wanted: 11 },
  { id: "diplomatkidnapp", name: "Diplomatkidnappning",  minLevel: 14, energy: 48, cash: [90000, 220000],  xp: [360, 700],  atkNeed: 230, rep: 70, wanted: 14 },
  { id: "centralkupp",   name: "Centralbankskuppen",     minLevel: 16, energy: 55, cash: [150000, 380000], xp: [480, 900],  atkNeed: 300, rep: 95, wanted: 18 },
  { id: "imperium",      name: "Imperiekapning",         minLevel: 18, energy: 65, cash: [250000, 650000], xp: [650, 1200], atkNeed: 400, rep: 130,wanted: 22 },
];

const WEAPONS = [
  { id: "trästav",     name: "Träslag",            cost: 800,     atk: 5   },
  { id: "springare",   name: "Springare (kniv)",   cost: 2_500,   atk: 8   },
  { id: "batong",      name: "Batong",             cost: 4_500,   atk: 12  },
  { id: "pistol",      name: "Pistol",             cost: 9_000,   atk: 18  },
  { id: "revolver",    name: "Revolver",           cost: 18_000,  atk: 30  },
  { id: "hagla",       name: "Hagelbrakare",       cost: 40_000,  atk: 55  },
  { id: "handgranat",  name: "Handgranat",         cost: 65_000,  atk: 75  },
  { id: "ksp",         name: "Kulsprutepistol",    cost: 95_000,  atk: 95  },
  { id: "prickskytt",  name: "Prickskyttegevär",   cost: 220_000, atk: 160 },
  { id: "automat",     name: "Automatkarbin",      cost: 480_000, atk: 240 },
  { id: "raket",       name: "Raketgevär",         cost: 950_000, atk: 380 },
  { id: "exotisk",     name: "Exotiskt specialvapen", cost: 2_200_000, atk: 560 },
];

const ARMOR = [
  { id: "laderjacka",     name: "Läderjacka",         cost: 1_500,   def: 4   },
  { id: "skyddsvast",     name: "Skyddsväst",         cost: 12_000,  def: 15  },
  { id: "kularbestandig", name: "Kulbälte",           cost: 45_000,  def: 35  },
  { id: "keramikplatta",  name: "Keramikplåtar",      cost: 150_000, def: 70  },
  { id: "pansar",         name: "Militärpansar",      cost: 400_000, def: 130 },
  { id: "titan",          name: "Titanskydd",         cost: 900_000, def: 220 },
  { id: "exo",            name: "Exoskelett",         cost: 2_000_000, def: 360 },
];

const CARS = [
  { id: "cykel",   name: "Stulen cykel",     cost: 5_000,    crimeBonus: 0.03, escapeBonus: 0.05, wantedCut: 0, speed: 2 },
  { id: "moppe",   name: "Knarrig moppe",    cost: 18_000,   crimeBonus: 0.05, escapeBonus: 0.10, wantedCut: 0, speed: 3 },
  { id: "golf",    name: "VW Golf",          cost: 45_000,   crimeBonus: 0.08, escapeBonus: 0.15, wantedCut: 1, speed: 5 },
  { id: "bmw",     name: "BMW M3",           cost: 120_000,  crimeBonus: 0.12, escapeBonus: 0.22, wantedCut: 2, speed: 7 },
  { id: "porsche", name: "Porsche 911",      cost: 350_000,  crimeBonus: 0.16, escapeBonus: 0.30, wantedCut: 3, speed: 9 },
  { id: "lambo",   name: "Lamborghini",      cost: 900_000,  crimeBonus: 0.22, escapeBonus: 0.40, wantedCut: 4, speed: 11 },
  { id: "pansarbil", name: "Pansarbil",      cost: 2_500_000,crimeBonus: 0.18, escapeBonus: 0.55, wantedCut: 6, speed: 6 },
];

const INVESTMENTS = [
  { kind: "business", id: "bordell",        name: "Bordell",                        cost: 25_000,  incomeEvery: 3_600_000,  income: 6_000,   rep: 0,  heistMult: 1.2 },
  { kind: "business", id: "svartbutik",     name: "Svart butik",                    cost: 40_000,  incomeEvery: 3_600_000,  income: 8_000,   rep: 5,  heistMult: 1.0 },
  { kind: "business", id: "pantbank",       name: "Pantbank",                       cost: 60_000,  incomeEvery: 5_400_000,  income: 14_000,  rep: 10, heistMult: 1.1 },
  { kind: "business", id: "knarkfabrik",    name: "Knarkfabrik",                    cost: 80_000,  incomeEvery: 7_200_000,  income: 22_000,  rep: 12, heistMult: 1.3 },
  { kind: "business", id: "kasino",         name: "Kasino",                         cost: 180_000, incomeEvery: 10_800_000, income: 65_000,  rep: 28, heistMult: 1.5 },
  { kind: "business", id: "smugglingsrutt", name: "Smugglingsrutt",                 cost: 420_000, incomeEvery: 14_400_000, income: 150_000, rep: 55, heistMult: 1.4 },
  { kind: "business", id: "sotfabrik",      name: "Polisens informationscentral",   cost: 900_000, incomeEvery: 18_000_000, income: 290_000, rep: 90, heistMult: 1.6 },
  { kind: "business", id: "svartbörs",      name: "Svartbörs",                      cost: 1_800_000, incomeEvery: 21_600_000, income: 520_000, rep: 140, heistMult: 1.8 },
  { kind: "property", id: "lagerlokal",     name: "Lagerlokal",                     cost: 35_000,  incomeEvery: 3_600_000,  income: 2_500,   rep: 0,  heistMult: 0.7 },
  { kind: "property", id: "stadsvilla",     name: "Stadsvilla",                     cost: 200_000, incomeEvery: 3_600_000,  income: 12_000,  rep: 30, heistMult: 0.8 },
  { kind: "property", id: "slottsvilla",    name: "Slottsvilla",                    cost: 900_000, incomeEvery: 3_600_000,  income: 55_000,  rep: 85, heistMult: 0.9 },
  { kind: "property", id: "herrgård",       name: "Herrgård",                       cost: 2_400_000, incomeEvery: 3_600_000, income: 140_000, rep: 160, heistMult: 1.0 },
];

const VICES = [
  // Horor
  { id: "hora_gata",      category: "hora",    name: "Gatuhora",            cost: 2_000,  energy: 25, health: 10, rep: 0, wanted: 0 },
  { id: "hora_eskort",    category: "hora",    name: "Lyxeskort",           cost: 6_500,  energy: 50, health: 25, rep: 2, wanted: 0 },
  { id: "hora_manlig",    category: "hora",    name: "Manlig eskort",       cost: 4_500,  energy: 40, health: 20, rep: 2, wanted: 0 },
  // Tatueringar & Piercingar
  { id: "tat_ansikte",    category: "tat",     name: "Tatuera gängnamn i ansiktet", cost: 12_000, energy: 0, health: 0, rep: 12, wanted: 2 },
  { id: "tat_rygg",       category: "tat",     name: "Tatuera gängnamn på ryggen",  cost: 8_000,  energy: 0, health: 0, rep: 8,  wanted: 0 },
  { id: "tat_rumpa",      category: "tat",     name: "Tatuera gängnamn på rumpan",  cost: 5_000,  energy: 0, health: 0, rep: 5,  wanted: 0 },
  { id: "pierce_nasa",    category: "tat",     name: "Näspiercing",                 cost: 2_500,  energy: 0, health: 0, rep: 3,  wanted: 0 },
  { id: "pierce_brost",   category: "tat",     name: "Bröstvårtspiercing",          cost: 4_000,  energy: 0, health: 0, rep: 5,  wanted: 0 },
  { id: "konsbyte",       category: "tat",     name: "Könsbyte",                    cost: 35_000, energy: 0, health: 0, rep: 10, wanted: -5 },
  // Polisjakt-utrustning
  { id: "rokbomb",        category: "chase",   name: "Rökbomb (polisjakt)",         cost: 8_000,  energy: 0, health: 0, rep: 1,  wanted: -3 },
  { id: "fotanglar",      category: "chase",   name: "Fotanglar (polisjakt)",       cost: 10_000, energy: 0, health: 0, rep: 1,  wanted: -4 },
  // Strippor
  { id: "strippa_privat", category: "strippa", name: "Strippa (Privatdans)",cost: 3_500,  energy: 35, health: 15, rep: 1, wanted: 0 },
  { id: "strippa_vip",    category: "strippa", name: "Strippa (VIP-show)",  cost: 9_000,  energy: 65, health: 30, rep: 4, wanted: 0 },
  // Knark
  { id: "knark_hasch",    category: "knark",   name: "Hasch / Gräs",        cost: 1_500,  energy: 20, health: 10, rep: 0, wanted: 1 },
  { id: "knark_svamp",    category: "knark",   name: "Magiska svampar",     cost: 2_500,  energy: 35, health: 15, rep: 2, wanted: 1 },
  { id: "knark_tjack",    category: "knark",   name: "Amfetamin (Tjack)",   cost: 4_000,  energy: 55, health: 0,  rep: 1, wanted: 1 },
  { id: "knark_koks",     category: "knark",   name: "Kokain",              cost: 8_500,  energy: 80, health: 15, rep: 4, wanted: 2 },
  { id: "knark_heroin",   category: "knark",   name: "Heroin",              cost: 12_000, energy: 100,health: 40, rep: 2, wanted: 3 },
];

const BOMBS = [
  { id: "rorbomb",   name: "Rörbomb",                    cost: 25_000,  damagePct: 0.15, cashPct: 0.05, treasuryPct: 0.10, fuseMs: 2 * 60_000,  energy: 15, minLevel: 2, xp: 40,  rep: 8,  wantedPlant: 2, wantedBoom: 6,  warScore: 2 },
  { id: "bilbomb",   name: "Bilbomb",                    cost: 75_000,  damagePct: 0.25, cashPct: 0.10, treasuryPct: 0.18, fuseMs: 5 * 60_000,  energy: 20, minLevel: 5, xp: 70,  rep: 12, wantedPlant: 3, wantedBoom: 9,  warScore: 3 },
  { id: "plastisk",  name: "Plastisk sprängladdning",    cost: 200_000, damagePct: 0.40, cashPct: 0.15, treasuryPct: 0.25, fuseMs: 10 * 60_000, energy: 25, minLevel: 8, xp: 110, rep: 18, wantedPlant: 4, wantedBoom: 12, warScore: 5 },
];

const CHASE_ACTIONS = {
  gas:  { name: "Gasen i botten", dist: [12, 22], heat: [8, 16], crash: 0.08 },
  turn: { name: "Skarp sväng",    dist: [8, 15],  heat: [2, 8],  crash: 0.05 },
  hide: { name: "Göm dig",        dist: [2, 6],   heat: [-12, -4], crash: 0.02 },
  ram:  { name: "Ramning",        dist: [15, 28], heat: [10, 20], crash: 0.18 },
};

const HOTELS = [
  { id: "motell_skuggan", name: "Motell Skuggan",   cost: 40_000,  income: 7_000,  rep: 0  },
  { id: "grand_noir",     name: "Grand Hotel Noir", cost: 160_000, income: 26_000, rep: 25 },
  { id: "palace_suite",   name: "Palace Suite",     cost: 480_000, income: 75_000, rep: 70 },
];

const RESTAURANTS = [
  { id: "pizzeria_bella",  name: "Pizzeria Bella",       cost: 30_000,    income: 5_000,   rep: 0   },
  { id: "trattoria",       name: "Trattoria Don",        cost: 85_000,    income: 14_000,  rep: 15  },
  { id: "steakhouse",      name: "Steakhouse Noir",      cost: 220_000,   income: 35_000,  rep: 40  },
  { id: "fine_dining",     name: "Le Grand Bistro",      cost: 550_000,   income: 85_000,  rep: 85  },
  { id: "skybar",          name: "Skybar & Lounge",      cost: 1_200_000, income: 180_000, rep: 140 },
  // Kasinon
  { id: "kasino_bellagio", name: "Kasino Bellagio",      cost: 180_000,   income: 32_000,  rep: 28  },
  { id: "kasino_monte",    name: "Monte Carlo Club",     cost: 450_000,   income: 78_000,  rep: 65  },
  { id: "kasino_palace",   name: "Golden Palace Kasino", cost: 950_000,   income: 160_000, rep: 120 },
  // Bordeller
  { id: "bordell_sammet",  name: "Bordell Sammet",       cost: 25_000,    income: 6_000,   rep: 0   },
  { id: "bordell_redlight",name: "Red Light Lounge",     cost: 90_000,    income: 18_000,  rep: 20  },
  { id: "bordell_velvet",  name: "Velvet Mansion",       cost: 260_000,   income: 48_000,  rep: 50  },
];

const TERRITORIES = [
  { id: "sodermalm",  name: "Södermalm",     income: 8_000,  claimCost: 40_000,  minRep: 20  },
  { id: "norrmalm",   name: "Norrmalm",      income: 12_000, claimCost: 70_000,  minRep: 50  },
  { id: "östermalm",  name: "Östermalm",     income: 18_000, claimCost: 120_000, minRep: 100 },
  { id: "hammarby",   name: "Hammarbyhamnen",income: 10_000, claimCost: 55_000,  minRep: 35  },
  { id: "hägersten",  name: "Hägersten",     income: 7_000,  claimCost: 35_000,  minRep: 15  },
  { id: "kungsholmen",name: "Kungsholmen",   income: 15_000, claimCost: 95_000,  minRep: 75  },
  { id: "vasastan",   name: "Vasastan",      income: 14_000, claimCost: 85_000,  minRep: 65  },
  { id: "gamlastan",  name: "Gamla stan",    income: 22_000, claimCost: 160_000, minRep: 130 },
];

const QUEST_DEFS = [
  { id: "crimes3",   name: "Begå 3 brott",           type: "crimes",  target: 3,  rewardCash: 8_000,  rewardXp: 40,  rewardRep: 5 },
  { id: "crimes8",   name: "Begå 8 brott",           type: "crimes",  target: 8,  rewardCash: 25_000, rewardXp: 120, rewardRep: 15 },
  { id: "attack2",   name: "Attackera 2 mål",        type: "attacks", target: 2,  rewardCash: 10_000, rewardXp: 50,  rewardRep: 8 },
  { id: "attack5",   name: "Attackera 5 mål",        type: "attacks", target: 5,  rewardCash: 30_000, rewardXp: 140, rewardRep: 20 },
  { id: "train3",    name: "Träna 3 gånger",         type: "train",   target: 3,  rewardCash: 6_000,  rewardXp: 35,  rewardRep: 4 },
  { id: "earn50k",   name: "Tjäna 50 000 på brott",  type: "crime_cash", target: 50_000, rewardCash: 15_000, rewardXp: 80, rewardRep: 10 },
  { id: "bankdep",   name: "Sätt in 20 000 på banken", type: "bank",  target: 20_000, rewardCash: 5_000, rewardXp: 25, rewardRep: 3 },
  { id: "bomb1",     name: "Placera 1 bomb",           type: "bombs", target: 1,  rewardCash: 12_000, rewardXp: 60,  rewardRep: 8 },
  { id: "bomb3",     name: "[Svår] Låt 3 bomber detonera",    type: "bomb_boom", target: 3, rewardCash: 40_000, rewardXp: 180, rewardRep: 20 },
  { id: "crimes15",  name: "[Svår] Begå 15 brott",             type: "crimes",    target: 15, rewardCash: 55_000, rewardXp: 240, rewardRep: 30 },
  { id: "attack10",  name: "[Svår] Attackera 10 mål",          type: "attacks",   target: 10, rewardCash: 70_000, rewardXp: 300, rewardRep: 35 },
  { id: "earn200k",  name: "[Extrem] Tjäna 200 000 på brott",  type: "crime_cash",target: 200_000, rewardCash: 120_000, rewardXp: 500, rewardRep: 60 },
];

const RANKS = [
  { rep: 0,     name: "Gatukriminell" },
  { rep: 50,    name: "Småhandlare" },
  { rep: 150,   name: "Inbrottstjuv" },
  { rep: 400,   name: "Narkotikahandlare" },
  { rep: 900,   name: "Gangster" },
  { rep: 1700,  name: "Löjtnant" },
  { rep: 3000,  name: "Capo" },
  { rep: 5000,  name: "Underboss" },
  { rep: 8000,  name: "Boss" },
  { rep: 12000, name: "Don" },
  { rep: 18000, name: "Gudfader" },
  { rep: 28000, name: "Kejsare" },
  { rep: 45000, name: "Legendarisk Don" },
];

const rankFor = (rep) => [...RANKS].reverse().find((r) => rep >= r.rep).name;
const rankForRep = (rep) => rankFor(rep);

const BOT_NAMES = [
  "Råttan", "Biffen", "Stålis", "Brorsan", "Ludde", "Greven", "Knarkarn",
  "Skägget", "Paten", "Krukan", "Lången", "Plåtis", "Moppen", "Dubbeln",
  "Rackaren", "Snoken", "Börsen", "Finnen", "Laban", "Tuben", "Tjocko",
  "Ruffel", "Nalle", "Kilen", "Saxofonen",
];

const WANTED_LABELS = [
  { min: 0,  name: "Okänd" },
  { min: 5,  name: "Misstänkt" },
  { min: 15, name: "Efterlyst" },
  { min: 30, name: "Farlig" },
  { min: 50, name: "Extremt farlig" },
  { min: 80, name: "Riksfientlig" },
];
function wantedLabel(w) {
  return [...WANTED_LABELS].reverse().find((x) => w >= x.min).name;
}

// -------------------------------------------------------------
//  Schema + migrationer + seed
// -------------------------------------------------------------
db.exec(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  alias TEXT NOT NULL,
  level INTEGER DEFAULT 1,
  xp INTEGER DEFAULT 0,
  cash INTEGER DEFAULT 500,
  bank INTEGER DEFAULT 0,
  bank_interest_at INTEGER DEFAULT 0,
  styrka INTEGER DEFAULT 0,
  forsvar INTEGER DEFAULT 0,
  reputation INTEGER DEFAULT 0,
  health INTEGER DEFAULT 100,
  energy INTEGER DEFAULT 100,
  last_tick INTEGER DEFAULT 0,
  last_attack INTEGER DEFAULT 0,
  jail_until INTEGER DEFAULT 0,
  injured_until INTEGER DEFAULT 0,
  is_bot INTEGER DEFAULT 0,
  created_at INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS gear (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  item_id TEXT NOT NULL,
  equipped INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS player_invest (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  item_id TEXT NOT NULL,
  last_collect INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  alias TEXT NOT NULL,
  msg TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS vehicles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  car_id TEXT NOT NULL,
  equipped INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS gangs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  tag TEXT UNIQUE NOT NULL,
  leader_id INTEGER NOT NULL,
  treasury INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS gang_members (
  gang_id INTEGER NOT NULL,
  user_id INTEGER UNIQUE NOT NULL,
  role TEXT DEFAULT 'member',
  joined_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS gang_wars (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gang_a INTEGER NOT NULL,
  gang_b INTEGER NOT NULL,
  score_a INTEGER DEFAULT 0,
  score_b INTEGER DEFAULT 0,
  started_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS territories (
  id TEXT PRIMARY KEY,
  owner_gang_id INTEGER DEFAULT 0,
  claimed_at INTEGER DEFAULT 0,
  last_income INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS pm (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id INTEGER NOT NULL,
  to_id INTEGER NOT NULL,
  msg TEXT NOT NULL,
  read INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS quests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  quest_id TEXT NOT NULL,
  progress INTEGER DEFAULT 0,
  target INTEGER NOT NULL,
  completed INTEGER DEFAULT 0,
  claimed INTEGER DEFAULT 0,
  day_key TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gear_user ON gear(user_id);
CREATE INDEX IF NOT EXISTS idx_invest_user ON player_invest(user_id);
CREATE INDEX IF NOT EXISTS idx_veh_user ON vehicles(user_id);
CREATE INDEX IF NOT EXISTS idx_pm_to ON pm(to_id);
CREATE INDEX IF NOT EXISTS idx_quests_user ON quests(user_id);
CREATE TABLE IF NOT EXISTS dictator_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  user_id INTEGER DEFAULT 0,
  gang_id INTEGER DEFAULT 0,
  tax_rate INTEGER DEFAULT 10,
  treasury INTEGER DEFAULT 0,
  coup_at INTEGER DEFAULT 0
);
INSERT OR IGNORE INTO dictator_state (id, user_id, gang_id, tax_rate, treasury, coup_at) VALUES (1, 0, 0, 10, 0, 0);
CREATE TABLE IF NOT EXISTS player_bombs (
  user_id INTEGER NOT NULL,
  bomb_id TEXT NOT NULL,
  count INTEGER DEFAULT 0,
  PRIMARY KEY (user_id, bomb_id)
);
CREATE TABLE IF NOT EXISTS bombs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  planter_id INTEGER NOT NULL,
  planter_alias TEXT NOT NULL,
  bomb_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  target_name TEXT NOT NULL,
  planted_at INTEGER NOT NULL,
  detonates_at INTEGER NOT NULL,
  defused INTEGER DEFAULT 0,
  detonated INTEGER DEFAULT 0,
  resolved_at INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_bombs_planter ON bombs(planter_id);
CREATE INDEX IF NOT EXISTS idx_bombs_active ON bombs(detonated, defused, detonates_at);
`);

for (const col of ["stat_crimes", "stat_attacks", "stat_extorts", "stat_ambushes", "stat_heists", "loan", "loan_due"]) {
  const cols = db.prepare("PRAGMA table_info(users)").all().map((c) => c.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE users ADD COLUMN ${col} INTEGER DEFAULT 0`);
}
for (const col of ["avatar", "cosmetics", "hospital_reason"]) {
  const cols = db.prepare("PRAGMA table_info(users)").all().map((c) => c.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE users ADD COLUMN ${col} TEXT DEFAULT ''`);
}

function ensureColumn(table, column, defSql) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${defSql}`);
  }
}
ensureColumn("users", "wanted", "INTEGER DEFAULT 0");
ensureColumn("users", "gang_id", "INTEGER DEFAULT 0");
ensureColumn("users", "last_chase", "INTEGER DEFAULT 0");
ensureColumn("users", "last_heist", "INTEGER DEFAULT 0");
ensureColumn("users", "last_gang_raid", "INTEGER DEFAULT 0");
ensureColumn("users", "last_bomb", "INTEGER DEFAULT 0");
ensureColumn("users", "stat_bombs", "INTEGER DEFAULT 0");
ensureColumn("player_invest", "last_robbed", "INTEGER DEFAULT 0");

function seedTerritories() {
  const ins = db.prepare("INSERT OR IGNORE INTO territories (id, owner_gang_id, claimed_at, last_income) VALUES (?,0,0,?)");
  const now = Date.now();
  for (const t of TERRITORIES) ins.run(t.id, now);
}
seedTerritories();

function seedBots() {
  const count = db.prepare("SELECT COUNT(*) AS c FROM users WHERE is_bot=1").get().c;
  if (count >= 25) return;
  const now = Date.now();
  const ins = db.prepare("INSERT INTO users (username,password_hash,salt,alias,level,xp,cash,styrka,forsvar,reputation,health,energy,last_tick,is_bot,created_at,wanted) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)");
  for (let i = 0; i < 25; i++) {
    const level = 1 + Math.floor(Math.random() * 14);
    const styrka = Math.floor(Math.random() * 160);
    const forsvar = Math.floor(Math.random() * 140);
    const alias = BOT_NAMES[i % BOT_NAMES.length];
    const cash = Math.floor(Math.random() * 120000) + 800;
    const rep = Math.abs(styrka + forsvar - 30) * 3;
    const salt = crypto.randomBytes(8).toString("hex");
    const hash = crypto.scryptSync("bot-" + crypto.randomBytes(8).toString("hex"), salt, 32).toString("hex");
    const wanted = Math.floor(Math.random() * 20);
    ins.run(`bot_${i + 1}`, hash, salt, alias, level, Math.floor(Math.random() * 200), cash,
      styrka, forsvar, rep, maxHealthFor(level), maxEnergyFor(level), now, now - i * 60000, wanted);
  }
  const gins = db.prepare("INSERT INTO gear (user_id,kind,item_id,equipped) VALUES (?,?,?,1)");
  const bots = db.prepare("SELECT id FROM users WHERE is_bot=1").all();
  for (const b of bots) {
    if (Math.random() < 0.7) gins.run(b.id, "weapon", WEAPONS[Math.floor(Math.random() * 5)].id);
    if (Math.random() < 0.6) gins.run(b.id, "armor", ARMOR[Math.floor(Math.random() * 3)].id);
  }
}
seedBots();

function seedBotAssets() {
  const bots = db.prepare("SELECT id, level FROM users WHERE is_bot=1").all();
  const vins = db.prepare("INSERT INTO vehicles (user_id,car_id,equipped) VALUES (?,?,1)");
  const iins = db.prepare("INSERT INTO player_invest (user_id,kind,item_id,last_collect) VALUES (?,?,?,?)");
  const now = Date.now();
  for (const b of bots) {
    if (!db.prepare("SELECT id FROM vehicles WHERE user_id=?").get(b.id)) {
      const car = CARS[Math.min(CARS.length - 1, Math.floor(b.level / 3))];
      vins.run(b.id, car.id);
    }
    const invCount = db.prepare("SELECT COUNT(*) AS c FROM player_invest WHERE user_id=?").get(b.id).c;
    if (invCount === 0 && Math.random() < 0.75) {
      const pool = INVESTMENTS.filter((x) => x.kind === "business").slice(0, 5);
      const it = pool[Math.floor(Math.random() * pool.length)];
      iins.run(b.id, it.kind, it.id, now - Math.floor(Math.random() * it.incomeEvery));
      if (Math.random() < 0.4) {
        const it2 = pool[Math.floor(Math.random() * pool.length)];
        if (it2.id !== it.id) iins.run(b.id, it2.kind, it2.id, now - Math.floor(Math.random() * it2.incomeEvery));
      }
    }
  }
}
seedBotAssets();

// NPC-gäng så det alltid finns rivaler att förklara gängkrig mot (även ensam)
const NPC_GANGS = [
  { name: "Söderbröderna", tag: "SBR", treasury: 180_000, territories: ["sodermalm", "hägersten"] },
  { name: "Norra Gruppen", tag: "NRG", treasury: 260_000, territories: ["norrmalm", "vasastan"] },
  { name: "Hamngänget",    tag: "HMN", treasury: 340_000, territories: ["kungsholmen", "östermalm"] },
];

function seedNpcGangs() {
  const now = Date.now();
  const freeBots = db.prepare("SELECT id FROM users WHERE is_bot=1 AND id NOT IN (SELECT user_id FROM gang_members) ORDER BY id").all();
  let cursor = 0;
  for (const def of NPC_GANGS) {
    if (db.prepare("SELECT id FROM gangs WHERE tag=?").get(def.tag)) continue;
    const members = freeBots.slice(cursor, cursor + 4);
    cursor += 4;
    if (!members.length) continue;
    const info = db.prepare("INSERT INTO gangs (name,tag,leader_id,treasury,created_at) VALUES (?,?,?,?,?)")
      .run(def.name, def.tag, members[0].id, def.treasury, now);
    const gangId = info.lastInsertRowid;
    const mins = db.prepare("INSERT OR IGNORE INTO gang_members (gang_id,user_id,role,joined_at) VALUES (?,?,?,?)");
    members.forEach((m, i) => {
      mins.run(gangId, m.id, i === 0 ? "leader" : "member", now);
      db.prepare("UPDATE users SET gang_id=? WHERE id=?").run(gangId, m.id);
    });
    for (const tid of def.territories) {
      db.prepare("UPDATE territories SET owner_gang_id=?, claimed_at=?, last_income=? WHERE id=? AND owner_gang_id=0")
        .run(gangId, now, now, tid);
    }
  }
}
seedNpcGangs();

// Aktiva biljakter (i minnet)
const activeChases = new Map();

// -------------------------------------------------------------
//  Lookup-tabeller
// -------------------------------------------------------------
const itemById = { weapon: {}, armor: {}, car: {} };
for (const w of WEAPONS) itemById.weapon[w.id] = w;
for (const a of ARMOR) itemById.armor[a.id] = a;
for (const c of CARS) itemById.car[c.id] = c;
const investById = {};
for (const inv of INVESTMENTS) investById[inv.id] = inv;
const territoryById = {};
for (const t of TERRITORIES) territoryById[t.id] = t;
const questById = {};
for (const q of QUEST_DEFS) questById[q.id] = q;
const bombById = {};
for (const b of BOMBS) bombById[b.id] = b;

function getEquipped(userId) {
  const rows = db.prepare("SELECT * FROM gear WHERE user_id=? AND equipped=1").all(userId);
  let wAtk = 0, dDef = 0;
  for (const r of rows) {
    const it = itemById[r.kind] && itemById[r.kind][r.item_id];
    if (!it) continue;
    if (r.kind === "weapon") wAtk += it.atk;
    else dDef += it.def;
  }
  return { wAtk, dDef, rows };
}

function getCar(userId) {
  const row = db.prepare("SELECT * FROM vehicles WHERE user_id=? AND equipped=1").get(userId);
  if (!row) return null;
  return itemById.car[row.car_id] || null;
}

function getGang(userId) {
  const m = db.prepare("SELECT * FROM gang_members WHERE user_id=?").get(userId);
  if (!m) return null;
  const g = db.prepare("SELECT * FROM gangs WHERE id=?").get(m.gang_id);
  if (!g) return null;
  return { ...g, role: m.role };
}

function bumpQuest(userId, type, amount = 1) {
  ensureQuests(userId);
  const rows = db.prepare("SELECT * FROM quests WHERE user_id=? AND day_key=? AND claimed=0").all(userId, dayKey());
  for (const row of rows) {
    const def = questById[row.quest_id];
    if (!def || def.type !== type) continue;
    const progress = Math.min(row.target, row.progress + amount);
    const completed = progress >= row.target ? 1 : 0;
    db.prepare("UPDATE quests SET progress=?, completed=? WHERE id=?").run(progress, completed, row.id);
  }
}

function ensureQuests(userId) {
  const key = dayKey();
  db.prepare("DELETE FROM quests WHERE user_id=? AND day_key<>?").run(userId, key);
  const active = db.prepare("SELECT quest_id FROM quests WHERE user_id=? AND day_key=? AND claimed=0").all(userId, key);
  const need = 3 - active.length;
  if (need <= 0) return;
  const activeIds = new Set(active.map((a) => a.quest_id));
  const pool = QUEST_DEFS.filter((q) => !activeIds.has(q.id)).sort(() => Math.random() - 0.5).slice(0, need);
  const ins = db.prepare("INSERT INTO quests (user_id,quest_id,progress,target,completed,claimed,day_key) VALUES (?,?,0,?,0,0,?)");
  for (const q of pool) ins.run(userId, q.id, q.target, key);
}

function addWanted(userId, amount) {
  db.prepare("UPDATE users SET wanted=MIN(100, wanted+?) WHERE id=?").run(amount, userId);
}

function loseRandomAsset(userId, chance = 0.2) {
  if (Math.random() >= chance) return null;
  const gear = db.prepare("SELECT id, kind, item_id FROM gear WHERE user_id=?").all(userId);
  const inv = db.prepare("SELECT id, item_id FROM player_invest WHERE user_id=?").all(userId);
  const pool = [
    ...gear.map((g) => ({ table: "gear", id: g.id, name: itemById[g.kind]?.[g.item_id]?.name || g.item_id })),
    ...inv.map((i) => ({ table: "player_invest", id: i.id, name: INVESTMENTS.find((x) => x.id === i.item_id)?.name || i.item_id })),
  ];
  if (!pool.length) return null;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  db.prepare(`DELETE FROM ${pick.table} WHERE id=?`).run(pick.id);
  return pick.name;
}

function tickTerritoryIncome() {
  const now = Date.now();
  const rows = db.prepare("SELECT * FROM territories WHERE owner_gang_id>0").all();
  for (const row of rows) {
    const def = territoryById[row.id];
    if (!def) continue;
    const hours = Math.floor((now - (row.last_income || now)) / 3_600_000);
    if (hours <= 0) continue;
    const income = hours * def.income;
    db.prepare("UPDATE gangs SET treasury=treasury+? WHERE id=?").run(income, row.owner_gang_id);
    db.prepare("UPDATE territories SET last_income=? WHERE id=?")
      .run((row.last_income || now) + hours * 3_600_000, row.id);
  }
}

function endExpiredWars() {
  const now = Date.now();
  const wars = db.prepare("SELECT * FROM gang_wars WHERE active=1 AND ends_at<=?").all(now);
  for (const w of wars) {
    db.prepare("UPDATE gang_wars SET active=0 WHERE id=?").run(w.id);
    if (w.score_a === w.score_b) continue;
    const winner = w.score_a > w.score_b ? w.gang_a : w.gang_b;
    const loser = w.score_a > w.score_b ? w.gang_b : w.gang_a;
    const loot = Math.floor((db.prepare("SELECT treasury FROM gangs WHERE id=?").get(loser)?.treasury || 0) * 0.15);
    if (loot > 0) {
      db.prepare("UPDATE gangs SET treasury=treasury-? WHERE id=?").run(loot, loser);
      db.prepare("UPDATE gangs SET treasury=treasury+? WHERE id=?").run(loot, winner);
    }
  }
}

function tickPlayer(u) {
  const now = Date.now();
  const last = u.last_tick || now;
  const mE = maxEnergyFor(u.level), mH = maxHealthFor(u.level);
  let energy = Math.min(mE, u.energy + Math.floor((now - last) / CFG.ENERGY_REGEN_MS));
  let health = Math.min(mH, u.health + Math.floor((now - last) / CFG.HEALTH_REGEN_MS));
  let wanted = Math.max(0, (u.wanted || 0) - Math.floor((now - last) / CFG.WANTED_DECAY_MS));

  let bank = u.bank;
  let bank_interest_at = u.bank_interest_at;
  if (bank > 0) {
    const from = bank_interest_at ? Math.max(bank_interest_at, last) : now;
    const hours = (now - from) / 3_600_000;
    const interest = Math.floor(bank * (CFG.BANK_INTEREST / 100) * hours);
    if (interest > 0) { bank += interest; bank_interest_at = now; }
    if (!bank_interest_at) bank_interest_at = now;
  }

  let cash = u.cash;
  const invs = db.prepare("SELECT * FROM player_invest WHERE user_id=?").all(u.id);
  for (const inv of invs) {
    const it = investById[inv.item_id];
    if (!it) continue;
    const ready = Math.floor((now - inv.last_collect) / it.incomeEvery);
    if (ready > 0) {
      cash += ready * it.income;
      db.prepare("UPDATE player_invest SET last_collect=? WHERE id=?")
        .run(inv.last_collect + ready * it.incomeEvery, inv.id);
    }
  }

  tickTerritoryIncome();
  endExpiredWars();
  processBombs();

  db.prepare("UPDATE users SET energy=?, health=?, bank=?, bank_interest_at=?, cash=?, wanted=?, last_tick=? WHERE id=?")
    .run(energy, health, bank, bank_interest_at, cash, wanted, now, u.id);
  return { ...u, energy, health, bank, cash, bank_interest_at, wanted, max_energy: mE, max_health: mH };
}

function isJailed(u) { return u.jail_until > Date.now(); }
function isInjured(u) { return u.injured_until > Date.now(); }

function admitToHospital(userId, dmg, reason, minSec = 45, maxSec = 110) {
  const row = db.prepare("SELECT health, level, injured_until FROM users WHERE id=?").get(userId);
  if (!row) return null;
  const nh = Math.max(1, (row.health || 1) - (dmg || 0));
  const durMs = (minSec + Math.floor(Math.random() * Math.max(1, maxSec - minSec))) * 1000;
  const until = Math.max(row.injured_until || 0, Date.now() + durMs);
  db.prepare("UPDATE users SET health=?, injured_until=?, hospital_reason=? WHERE id=?")
    .run(nh, until, reason || "Skadad i skottlossning", userId);
  return { health: nh, injuredUntil: until, sec: Math.ceil((until - Date.now()) / 1000) };
}

function getDictator() {
  const d = db.prepare("SELECT * FROM dictator_state WHERE id=1").get();
  if (!d || !d.user_id) return null;
  const u = db.prepare("SELECT id, alias, level, gang_id FROM users WHERE id=?").get(d.user_id);
  if (!u) return null;
  const g = u.gang_id ? db.prepare("SELECT name, tag FROM gangs WHERE id=?").get(u.gang_id) : null;
  return {
    user_id: u.id,
    alias: u.alias,
    level: u.level,
    gang_id: u.gang_id || 0,
    gang_name: g ? `[${g.tag}] ${g.name}` : null,
    tax_rate: d.tax_rate,
    treasury: d.treasury,
    coup_at: d.coup_at,
  };
}

function applyDictatorTax(earnerId, grossAmount) {
  if (!grossAmount || grossAmount <= 0) return { net: grossAmount, tax: 0 };
  const d = db.prepare("SELECT * FROM dictator_state WHERE id=1").get();
  if (!d || !d.user_id || d.user_id === earnerId || d.tax_rate <= 0) {
    return { net: grossAmount, tax: 0 };
  }
  const tax = Math.floor(grossAmount * (d.tax_rate / 100));
  if (tax > 0) {
    db.prepare("UPDATE dictator_state SET treasury=treasury+? WHERE id=1").run(tax);
  }
  return { net: grossAmount - tax, tax };
}

function publicState(u) {
  const g = getEquipped(u.id);
  const car = getCar(u.id);
  const gang = getGang(u.id);
  const mE = maxEnergyFor(u.level), mH = maxHealthFor(u.level);
  const atk = attackPower(u, g.wAtk), def = defensePower(u, g.dDef);
  const invRows = db.prepare("SELECT * FROM player_invest WHERE user_id=?").all(u.id);
  const investValue = invRows.reduce((sum, r) => sum + (investById[r.item_id]?.cost || 0), 0);
  const carValue = car ? car.cost : 0;
  const rank = rankForRep(u.reputation);
  const netWorth = u.cash + u.bank + investValue + carValue;
  const unreadPm = db.prepare("SELECT COUNT(*) AS c FROM pm WHERE to_id=? AND read=0").get(u.id).c;
  return {
    id: u.id,
    alias: u.alias,
    level: u.level,
    xp: u.xp,
    xp_needed: xpNeeded(u.level),
    rank,
    reputation: u.reputation,
    cash: u.cash,
    bank: u.bank,
    net_worth: netWorth,
    energy: u.energy,
    max_energy: mE,
    health: u.health,
    max_health: mH,
    styrka: u.styrka,
    forsvar: u.forsvar,
    attack: atk,
    defense: def,
    weapon_atk: g.wAtk,
    armor_def: g.dDef,
    jail_until: u.jail_until,
    injured_until: u.injured_until,
    wanted: u.wanted || 0,
    wanted_label: wantedLabel(u.wanted || 0),
    stat_crimes: u.stat_crimes || 0,
    stat_attacks: u.stat_attacks || 0,
    stat_extorts: u.stat_extorts || 0,
    stat_ambushes: u.stat_ambushes || 0,
    stat_heists: u.stat_heists || 0,
    avatar: (() => { try { return u.avatar ? JSON.parse(u.avatar) : { hat: "fedora", glasses: "shades", skin: "#d8a47f", suit: "#14161f" }; } catch { return { hat: "fedora", glasses: "shades", skin: "#d8a47f", suit: "#14161f" }; } })(),
    cosmetics: (() => { try { return u.cosmetics ? JSON.parse(u.cosmetics) : []; } catch { return []; } })(),
    stat_bombs: u.stat_bombs || 0,
    bomb_threats: bombThreatRows(u.id, u.gang_id || 0).length,
    gang_war: (() => {
      if (!u.gang_id) return null;
      const w = db.prepare("SELECT * FROM gang_wars WHERE active=1 AND (gang_a=? OR gang_b=?)").get(u.gang_id, u.gang_id);
      if (!w) return null;
      const a = db.prepare("SELECT name, tag FROM gangs WHERE id=?").get(w.gang_a);
      const b = db.prepare("SELECT name, tag FROM gangs WHERE id=?").get(w.gang_b);
      return { ...w, name_a: a?.name, tag_a: a?.tag, name_b: b?.name, tag_b: b?.tag, mine_is_a: w.gang_a === u.gang_id };
    })(),
    car: car ? { id: car.id, name: car.name, crimeBonus: car.crimeBonus, escapeBonus: car.escapeBonus, speed: car.speed } : null,
    gang: gang ? { id: gang.id, name: gang.name, tag: gang.tag, role: gang.role, treasury: gang.treasury } : null,
    unread_pm: unreadPm,
    police_hunting: (u.wanted || 0) >= CFG.POLICE_HUNT_MIN_WANTED && !isJailed(u),
    chase_active: activeChases.has(u.id),
    is_bot: !!u.is_bot,
    dictator: (() => {
      const d = getDictator();
      return d ? { alias: d.alias, tax_rate: d.tax_rate, is_me: d.user_id === u.id } : null;
    })(),
  };
}

function randRange(a, b) {
  return a + Math.random() * (b - a);
}
function rollInt(a, b) {
  return Math.floor(randRange(a, b + 1));
}

function requireFree(u) {
  if (isJailed(u)) return "Du sitter i fängelse!";
  if (isInjured(u)) return "Du är skadad och kan inte agera.";
  return null;
}

function addXp(u, amount) {
  u.xp += amount;
  let leveled = 0;
  while (u.xp >= xpNeeded(u.level)) {
    u.xp -= xpNeeded(u.level);
    u.level += 1;
    leveled++;
    u.health = Math.min(maxHealthFor(u.level), u.health + 120);
    u.energy = Math.min(maxEnergyFor(u.level), u.energy + maxEnergyFor(u.level));
  }
  if (leveled > 0) {
    db.prepare("UPDATE users SET xp=?, level=?, health=?, energy=? WHERE id=?").run(u.xp, u.level, u.health, u.energy, u.id);
  }
  return leveled;
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 32).toString("hex");
}

const sessions = new Map();

function createSession(userId) {
  const token = crypto.randomBytes(24).toString("hex");
  sessions.set(token, { userId, expires: Date.now() + 1000 * 60 * 60 * 24 * 7 });
  return token;
}
function userIdFromToken(token) {
  if (!token) return null;
  const s = sessions.get(token);
  if (!s) return null;
  if (s.expires < Date.now()) { sessions.delete(token); return null; }
  return s.userId;
}

function activeWarBetween(gangA, gangB) {
  return db.prepare(`
    SELECT * FROM gang_wars WHERE active=1 AND
    ((gang_a=? AND gang_b=?) OR (gang_a=? AND gang_b=?))
  `).get(gangA, gangB, gangB, gangA);
}

function recordWarScore(attackerGangId, defenderGangId, points = 1) {
  const war = activeWarBetween(attackerGangId, defenderGangId);
  if (!war) return;
  if (war.gang_a === attackerGangId) {
    db.prepare("UPDATE gang_wars SET score_a=score_a+? WHERE id=?").run(points, war.id);
  } else {
    db.prepare("UPDATE gang_wars SET score_b=score_b+? WHERE id=?").run(points, war.id);
  }
}

function startWar(gangA, gangB) {
  const existing = activeWarBetween(gangA, gangB);
  if (existing) return existing;
  const mine = db.prepare("SELECT id FROM gang_wars WHERE active=1 AND (gang_a=? OR gang_b=?)").get(gangA, gangA);
  if (mine) return null;
  const them = db.prepare("SELECT id FROM gang_wars WHERE active=1 AND (gang_a=? OR gang_b=?)").get(gangB, gangB);
  if (them) return null;
  const now = Date.now();
  const info = db.prepare("INSERT INTO gang_wars (gang_a,gang_b,started_at,ends_at,active) VALUES (?,?,?,?,1)")
    .run(gangA, gangB, now, now + CFG.WAR_DURATION_MS);
  return db.prepare("SELECT * FROM gang_wars WHERE id=?").get(info.lastInsertRowid);
}

function getBombInventory(userId) {
  const rows = db.prepare("SELECT bomb_id, count FROM player_bombs WHERE user_id=?").all(userId);
  const inv = {};
  for (const b of BOMBS) inv[b.id] = 0;
  for (const r of rows) if (inv[r.bomb_id] !== undefined) inv[r.bomb_id] = r.count;
  return inv;
}

function bombThreatRows(userId, gangId) {
  return db.prepare(`
    SELECT b.* FROM bombs b WHERE b.detonated=0 AND b.defused=0 AND (
      (b.target_type='player' AND b.target_id=?)
      OR (b.target_type='business' AND b.target_id IN (SELECT CAST(id AS TEXT) FROM player_invest WHERE user_id=?))
      OR (b.target_type='gang' AND ? > 0 AND b.target_id=?)
      OR (b.target_type='territory' AND b.target_id IN (SELECT id FROM territories WHERE owner_gang_id=? AND ? > 0))
    ) ORDER BY b.detonates_at ASC
  `).all(String(userId), userId, gangId || 0, String(gangId || 0), gangId || 0, gangId || 0);
}

function detonateBomb(b) {
  const def = bombById[b.bomb_id];
  if (!def) return null;
  const now = Date.now();
  db.prepare("UPDATE bombs SET detonated=1, resolved_at=? WHERE id=?").run(now, b.id);
  const planter = db.prepare("SELECT * FROM users WHERE id=?").get(b.planter_id);
  let detail = "", victimGangId = 0, victimName = b.target_name;

  if (b.target_type === "player") {
    const t = db.prepare("SELECT * FROM users WHERE id=?").get(Number(b.target_id));
    if (t) {
      victimName = t.alias;
      victimGangId = t.gang_id || 0;
      const dmg = Math.floor(maxHealthFor(t.level) * def.damagePct);
      const cashLoss = Math.floor(t.cash * def.cashPct);
      db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(cashLoss, t.id);
      admitToHospital(t.id, dmg, "Skadad i bombexplosion", 75, 140);
      detail = `${t.alias} skadades (-${dmg}❤️, -${cashLoss} 💵)`;
    }
  } else if (b.target_type === "business") {
    const inv = db.prepare("SELECT * FROM player_invest WHERE id=?").get(Number(b.target_id));
    if (inv) {
      const it = investById[inv.item_id];
      const owner = db.prepare("SELECT * FROM users WHERE id=?").get(inv.user_id);
      if (owner) { victimName = owner.alias; victimGangId = owner.gang_id || 0; }
      const cashLoss = owner ? Math.floor(owner.cash * def.cashPct) : 0;
      if (owner && cashLoss > 0) db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(cashLoss, owner.id);
      db.prepare("UPDATE player_invest SET last_collect=?, last_robbed=? WHERE id=?")
        .run(now + (it ? it.incomeEvery : 3_600_000), now, inv.id);
      detail = `${it ? it.name : "Verksamheten"} förstördes (inkomsten stoppas en period, -${cashLoss} 💵 för ägaren)`;
    }
  } else if (b.target_type === "territory") {
    const row = db.prepare("SELECT * FROM territories WHERE id=?").get(b.target_id);
    const tdef = territoryById[b.target_id];
    if (row && row.owner_gang_id) {
      victimGangId = row.owner_gang_id;
      const g = db.prepare("SELECT * FROM gangs WHERE id=?").get(row.owner_gang_id);
      const loss = g ? Math.floor(g.treasury * def.treasuryPct) : 0;
      if (loss > 0) db.prepare("UPDATE gangs SET treasury=treasury-? WHERE id=?").run(loss, row.owner_gang_id);
      victimName = g ? `[${g.tag}] ${g.name}` : "fiendegänget";
      detail = `${tdef ? tdef.name : b.target_name} sprängdes – ${victimName} förlorar territoriet (-${loss} 💵 ur kassan)`;
    } else {
      detail = `${tdef ? tdef.name : b.target_name} sprängdes men var redan neutralt`;
    }
    db.prepare("UPDATE territories SET owner_gang_id=0, claimed_at=0 WHERE id=?").run(b.target_id);
  } else if (b.target_type === "gang") {
    const g = db.prepare("SELECT * FROM gangs WHERE id=?").get(Number(b.target_id));
    if (g) {
      victimGangId = g.id;
      victimName = `[${g.tag}] ${g.name}`;
      const loss = Math.floor(g.treasury * def.treasuryPct);
      if (loss > 0) db.prepare("UPDATE gangs SET treasury=treasury-? WHERE id=?").run(loss, g.id);
      const members = db.prepare("SELECT user_id FROM gang_members WHERE gang_id=?").all(g.id);
      const hurt = members.sort(() => Math.random() - 0.5).slice(0, 2);
      for (const m of hurt) admitToHospital(m.user_id, 0, "Skadad i bombexplosion", 75, 120);
      detail = `${victimName}s högkvarter sprängdes (-${loss} 💵 ur gängkassan${hurt.length ? ", medlemmar skadade" : ""})`;
    }
  }

  if (planter) {
    db.prepare("UPDATE users SET xp=xp+?, reputation=reputation+?, wanted=MIN(100, wanted+?) WHERE id=?")
      .run(def.xp, def.rep, def.wantedBoom, planter.id);
    addXp({ ...planter, xp: planter.xp + def.xp }, 0);
    bumpQuest(planter.id, "bomb_boom", 1);
  }
  if (planter && planter.gang_id && victimGangId && planter.gang_id !== victimGangId) {
    recordWarScore(planter.gang_id, victimGangId, def.warScore);
  }

  const msg = `💣 BOOM! ${def.name} exploderade hos ${victimName}: ${detail}.`;
  db.prepare("INSERT INTO chat (user_id,alias,msg,created_at) VALUES (?,?,?,?)").run(b.planter_id, "STADEN", msg, now);
  return { msg, detail, victimName };
}

function processBombs() {
  const due = db.prepare("SELECT * FROM bombs WHERE detonated=0 AND defused=0 AND detonates_at<=? ORDER BY detonates_at ASC").all(Date.now());
  for (const b of due) detonateBomb(b);
}

// -------------------------------------------------------------
//  Express-router
// -------------------------------------------------------------
function createRouter() {
  const r = express.Router();
  r.use(express.json());

  r.post("/auth/register", (req, res) => {
    const { username, alias, password } = req.body || {};
    const uname = String(username || "").trim().toLowerCase();
    const aname = String(alias || "").trim();
    const pass = String(password || "");
    if (!/^[a-z0-9_]{3,16}$/.test(uname)) return res.status(400).json({ error: "Användarnamn: 3–16 tecken (a-z, 0-9, _)." });
    if (aname.length < 2 || aname.length > 24) return res.status(400).json({ error: "Alias måste vara 2–24 tecken." });
    if (pass.length < 6) return res.status(400).json({ error: "Lösenord måste vara minst 6 tecken." });
    if (db.prepare("SELECT id FROM users WHERE username=?").get(uname)) {
      return res.status(409).json({ error: "Användarnamn upptaget." });
    }
    const salt = crypto.randomBytes(8).toString("hex");
    const hash = hashPassword(pass, salt);
    const now = Date.now();
    const info = db.prepare("INSERT INTO users (username,password_hash,salt,alias,energy,health,last_tick,created_at) VALUES (?,?,?,?,?,?,?,?)")
      .run(uname, hash, salt, aname, maxEnergyFor(1), maxHealthFor(1), now, now);
    const token = createSession(info.lastInsertRowid);
    res.cookie("maffia", token, { httpOnly: true, sameSite: "lax", maxAge: 1000 * 60 * 60 * 24 * 7 });
    res.json({ ok: true });
  });

  r.post("/auth/login", (req, res) => {
    const { username, password } = req.body || {};
    const uname = String(username || "").trim().toLowerCase();
    const u = db.prepare("SELECT * FROM users WHERE username=? AND is_bot=0").get(uname);
    if (!u || u.password_hash !== hashPassword(String(password || ""), u.salt)) {
      return res.status(401).json({ error: "Fel användarnamn eller lösenord." });
    }
    const token = createSession(u.id);
    res.cookie("maffia", token, { httpOnly: true, sameSite: "lax", maxAge: 1000 * 60 * 60 * 24 * 7 });
    res.json({ ok: true });
  });

  r.post("/auth/logout", (req, res) => {
    const token = req.cookies?.maffia;
    if (token) sessions.delete(token);
    res.clearCookie("maffia");
    res.json({ ok: true });
  });

  r.use((req, res, next) => {
    const token = req.cookies?.maffia || req.get("x-maffia-token");
    const userId = userIdFromToken(token);
    if (!userId) return res.status(401).json({ error: "Inte inloggad." });
    req.userId = userId;
    next();
  });

  const loadPlayer = (req) => {
    const u = db.prepare("SELECT * FROM users WHERE id=?").get(req.userId);
    return tickPlayer(u);
  };

  r.post("/avatar", (req, res) => {
    const u = loadPlayer(req);
    const { hat, glasses, skin, suit } = req.body || {};
    const av = {
      hat: ["fedora", "beanie", "cap", "none"].includes(hat) ? hat : "fedora",
      glasses: ["shades", "monocle", "none"].includes(glasses) ? glasses : "shades",
      skin: ["#f2c9ac", "#d8a47f", "#8d5524", "#523218"].includes(skin) ? skin : "#d8a47f",
      suit: ["#14161f", "#2c1a24", "#1a2b24", "#2b2416"].includes(suit) ? suit : "#14161f",
    };
    db.prepare("UPDATE users SET avatar=? WHERE id=?").run(JSON.stringify(av), u.id);
    res.json({ ok: true, avatar: av });
  });

  r.get("/me", (req, res) => {
    const u = loadPlayer(req);
    ensureQuests(u.id);
    res.json(publicState(u));
  });

  // ---------- Brott ----------
  r.get("/crimes", (req, res) => {
    const u = loadPlayer(req);
    res.json({ crimes: CRIMES, level: u.level, jailed: isJailed(u), injured: isInjured(u), wanted: u.wanted || 0 });
  });

  r.post("/crime", (req, res) => {
    const u = loadPlayer(req);
    const c = CRIMES.find((x) => x.id === req.body?.crimeId);
    if (!c) return res.status(400).json({ error: "Okänt brott." });
    if (u.level < c.minLevel) return res.status(400).json({ error: "Du är för låg nivå för detta brott." });
    if (isJailed(u)) return res.status(400).json({ error: "Du sitter i fängelse!" });
    if (isInjured(u)) return res.status(400).json({ error: "Du är skadad och kan inte agera." });
    if (u.energy < c.energy) return res.status(400).json({ error: "Inte tillräckligt med energi." });

    const g = getEquipped(u.id);
    const car = getCar(u.id);
    const atk = attackPower(u, g.wAtk) * (1 + (car?.crimeBonus || 0));
    const difficulty = c.atkNeed * (0.6 + Math.random() * 0.8);
    const success = atk >= difficulty;
    const newEnergy = u.energy - c.energy;
    db.prepare("UPDATE users SET energy=? WHERE id=?").run(newEnergy, u.id);
    bumpQuest(u.id, "crimes", 1);
    db.prepare("UPDATE users SET stat_crimes=COALESCE(stat_crimes,0)+1 WHERE id=?").run(u.id);

    if (success) {
      const cashMult = 1 + u.level * 0.12 + (car?.crimeBonus || 0);
      const cash = Math.floor((c.cash[0] + Math.random() * (c.cash[1] - c.cash[0])) * cashMult);
      const xp = Math.floor((c.xp[0] + Math.random() * (c.xp[1] - c.xp[0])) * (1 + u.level * 0.05));
      const { net: netCash, tax: dictTax } = applyDictatorTax(u.id, cash);
      const rep = c.rep;
      const wantedGain = c.wanted || 1;
      db.prepare("UPDATE users SET cash=cash+?, reputation=reputation+?, xp=xp+?, wanted=MIN(100, wanted+?) WHERE id=?")
        .run(netCash, rep, xp, wantedGain, u.id);
      bumpQuest(u.id, "crime_cash", netCash);
      const n = { ...u, cash: u.cash + netCash, reputation: u.reputation + rep, xp: u.xp + xp, energy: newEnergy };
      const leveled = addXp(n, 0);
      res.json({ ok: true, crime: c.name, success: true, cash: netCash, tax: dictTax, xp, rep, wanted: wantedGain, leveled });
    } else {
      const wanted = u.wanted || 0;
      const escapeBonus = car?.escapeBonus || 0;
      const jailChance = Math.min(0.55, 0.04 + c.atkNeed / 500 + c.minLevel * 0.01 + wanted * 0.004 - escapeBonus * 0.5);
      let jailed = false, jailInfo = null;
      if (Math.random() < jailChance) {
        const days = 0.5 + Math.random() * (1 + c.minLevel * 0.3) + wanted * 0.02;
        const jail_until = Date.now() + Math.round(days * 60 * 1000);
        db.prepare("UPDATE users SET jail_until=?, wanted=MIN(100, wanted+2) WHERE id=?").run(jail_until, u.id);
        jailed = true; jailInfo = { until: jail_until, min: Math.max(1, Math.round(days)) };
      } else {
        const hurt = Math.floor(maxHealthFor(u.level) * 0.18);
        const health = Math.max(10, u.health - hurt);
        db.prepare("UPDATE users SET health=?, wanted=MIN(100, wanted+1) WHERE id=?").run(health, u.id);
        if (health <= maxHealthFor(u.level) * 0.5 || Math.random() < 0.4) {
          admitToHospital(u.id, 0, "Skadad under brott", 35, 75);
        }
      }
      res.json({ ok: true, crime: c.name, success: false, jailed, jailInfo });
    }
  });

  // ---------- Fängelse ----------
  r.get("/jail", (req, res) => {
    const u = loadPlayer(req);
    const cellmates = db.prepare("SELECT alias, level, jail_until FROM users WHERE jail_until>? AND id<>? ORDER BY jail_until ASC LIMIT 20")
      .all(Date.now(), u.id);
    const bribeCost = Math.floor(5_000 + (u.wanted || 0) * 800 + u.level * 400);
    res.json({
      jailed: isJailed(u),
      until: u.jail_until,
      minutesLeft: isJailed(u) ? Math.ceil((u.jail_until - Date.now()) / 60000) : 0,
      wanted: u.wanted || 0,
      bribeCost,
      escapeEnergy: 20,
      cellmates,
      car: getCar(u.id),
    });
  });

  r.post("/roulette", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u)) return res.status(400).json({ error: "Du sitter i fängelse!" });
    if (isInjured(u)) return res.status(400).json({ error: "Du är skadad och kan inte spela." });
    const bet = Number(req.body?.bet) || 0;
    if (![5000, 25000, 100000].includes(bet)) return res.status(400).json({ error: "Ogiltig insats." });
    if (u.cash < bet) return res.status(400).json({ error: "För lite kontanter." });

    const bang = Math.floor(Math.random() * 6) === 0;
    if (bang) {
      db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(bet, u.id);
      const adm = admitToHospital(u.id, 35, "Skjuten i Rysk Roulette", 60, 120);
      return res.json({ ok: true, win: false, bet, health: adm ? adm.health : 1 });
    }
    const profit = Math.floor(bet * 0.5);
    db.prepare("UPDATE users SET cash=cash+?, reputation=reputation+2 WHERE id=?").run(profit, u.id);
    return res.json({ ok: true, win: true, profit });
  });

  r.post("/hitman", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u)) return res.status(400).json({ error: "Du sitter i fängelse!" });
    if (isInjured(u)) return res.status(400).json({ error: "Du är skadad och kan inte agera." });
    if (u.energy < 30) return res.status(400).json({ error: "För lite energi (kräver 30⚡)." });

    const gU = getEquipped(u.id);
    const power = attackPower(u, gU.wAtk) * (0.85 + Math.random() * 0.3);
    const targetDef = (40 + u.level * 12) * (0.85 + Math.random() * 0.3);
    const win = power > targetDef;
    db.prepare("UPDATE users SET energy=energy-30 WHERE id=?").run(u.id);

    if (win) {
      const reward = Math.floor(15000 + Math.random() * 30000);
      const xp = 40;
      const rep = 8;
      db.prepare("UPDATE users SET cash=cash+?, xp=xp+?, reputation=reputation+?, wanted=MIN(100, wanted+4) WHERE id=?")
        .run(reward, xp, rep, u.id);
      const leveled = addXp(loadPlayer(req), 0);
      return res.json({ ok: true, win: true, reward, xp, rep, leveled });
    } else {
      const dmg = 20;
      db.prepare("UPDATE users SET wanted=MIN(100, wanted+3) WHERE id=?").run(u.id);
      admitToHospital(u.id, dmg, "Skjuten under lönnmordskontrakt", 50, 100);
      return res.json({ ok: true, win: false, dmg });
    }
  });

  r.post("/vice-work", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u)) return res.status(400).json({ error: "Du sitter i fängelse!" });
    if (isInjured(u)) return res.status(400).json({ error: "Du är skadad och kan inte agera." });
    const mode = req.body?.mode;
    if (mode !== "escort" && mode !== "pimp") return res.status(400).json({ error: "Ogiltigt val." });

    const energyCost = mode === "pimp" ? 25 : 15;
    if (u.energy < energyCost) return res.status(400).json({ error: `För lite energi (kräver ${energyCost}⚡).` });

    const raidChance = (mode === "pimp" ? 0.18 : 0.10) + Math.min(0.25, (u.wanted || 0) * 0.005);
    db.prepare("UPDATE users SET energy=energy-? WHERE id=?").run(energyCost, u.id);

    if (Math.random() < raidChance) {
      const dmg = mode === "pimp" ? 15 : 10;
      const nh = Math.max(1, u.health - dmg);
      db.prepare("UPDATE users SET health=?, wanted=MIN(100, wanted+2) WHERE id=?").run(nh, u.id);
      if (nh <= maxHealthFor(u.level) * 0.4 || Math.random() < 0.5) {
        admitToHospital(u.id, 0, "Skadad i skottlossning", 40, 85);
      }
      return res.json({ ok: true, win: false, mode, dmg });
    }

    const cash = mode === "pimp"
      ? Math.floor(8000 + Math.random() * 14000)
      : Math.floor(3000 + Math.random() * 5000);
    const xp = mode === "pimp" ? 30 : 15;
    const rep = mode === "pimp" ? 5 : 2;
    const wantedGain = mode === "pimp" ? 3 : 1;

    db.prepare("UPDATE users SET cash=cash+?, xp=xp+?, reputation=reputation+?, wanted=MIN(100, wanted+?) WHERE id=?")
      .run(cash, xp, rep, wantedGain, u.id);
    const leveled = addXp(loadPlayer(req), 0);
    return res.json({ ok: true, win: true, mode, cash, xp, rep, wanted: wantedGain, leveled });
  });

  r.post("/underworld", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u) || isInjured(u)) return res.status(400).json({ error: "Du kan inte agera just nu." });
    const action = req.body?.action;
    if (action === "kiosk") {
      if (u.energy < 15) return res.status(400).json({ error: "För lite energi (kräver 15⚡)." });
      if (u.cash < 15_000) return res.status(400).json({ error: "För lite kontanter (kostar 15 000 kr)." });
      const gross = Math.floor(22_000 + Math.random() * 16_000);
      db.prepare("UPDATE users SET energy=energy-15, cash=cash-15000+?, xp=xp+25, reputation=reputation+4, wanted=MIN(100, wanted+2) WHERE id=?")
        .run(gross, u.id);
      const leveled = addXp(loadPlayer(req), 0);
      return res.json({ ok: true, action, profit: gross - 15_000, leveled });
    }
    if (action === "drugs") {
      if (u.energy < 20) return res.status(400).json({ error: "För lite energi (kräver 20⚡)." });
      db.prepare("UPDATE users SET energy=energy-20 WHERE id=?").run(u.id);
      if (Math.random() < 0.15) {
        const nh = Math.max(1, u.health - 12);
        db.prepare("UPDATE users SET health=?, wanted=MIN(100, wanted+3) WHERE id=?").run(nh, u.id);
        if (nh <= maxHealthFor(u.level) * 0.4 || Math.random() < 0.5) {
          admitToHospital(u.id, 0, "Skadad i skottlossning", 40, 85);
        }
        return res.json({ ok: true, action, win: false, dmg: 12 });
      }
      const cash = Math.floor(12_000 + Math.random() * 20_000);
      db.prepare("UPDATE users SET cash=cash+?, xp=xp+30, reputation=reputation+5, wanted=MIN(100, wanted+3) WHERE id=?")
        .run(cash, u.id);
      const leveled = addXp(loadPlayer(req), 0);
      return res.json({ ok: true, action, win: true, cash, leveled });
    }
    res.status(400).json({ error: "Ogiltig aktion." });
  });

  r.get("/hospital", (req, res) => {
    const u = loadPlayer(req);
    const now = Date.now();
    const admitted = isInjured(u);
    const secondsLeft = admitted ? Math.max(0, Math.ceil((u.injured_until - now) / 1000)) : 0;
    const costs = {
      extraCare: 1500 + u.level * 250,
      vipDischarge: 2500 + u.level * 500,
      nurseDrugs: 4500,
      nurseCompany: 6500,
    };
    const patients = db.prepare("SELECT alias, level, is_bot, injured_until, hospital_reason FROM users WHERE injured_until>? AND id<>? ORDER BY injured_until DESC LIMIT 12")
      .all(now, u.id);
    res.json({
      admitted,
      secondsLeft,
      reason: admitted ? (u.hospital_reason || "") : "",
      health: u.health,
      max_health: maxHealthFor(u.level),
      energy: u.energy,
      max_energy: maxEnergyFor(u.level),
      cash: u.cash,
      costs,
      patients,
    });
  });

  r.post("/hospital/action", (req, res) => {
    const u = loadPlayer(req);
    const now = Date.now();
    const mH = maxHealthFor(u.level);
    const mE = maxEnergyFor(u.level);
    const action = req.body?.action;

    if (action === "extra_care") {
      if (!isInjured(u) && u.health >= mH) return res.status(400).json({ error: "Du är redan helt frisk." });
      const cost = 1500 + u.level * 250;
      if (u.cash < cost) return res.status(400).json({ error: `För lite kontanter (kostar ${cost} kr).` });
      const rem = Math.max(0, (u.injured_until || 0) - now);
      const newUntil = rem <= 15_000 ? 0 : now + Math.floor(rem * 0.5);
      const newH = Math.min(mH, u.health + 35);
      db.prepare("UPDATE users SET cash=cash-?, injured_until=?, hospital_reason=?, health=? WHERE id=?")
        .run(cost, newUntil, newUntil === 0 ? "" : (u.hospital_reason || ""), newH, u.id);
      return res.json({
        ok: true, action, cost,
        discharged: newUntil === 0,
        secondsLeft: newUntil ? Math.ceil((newUntil - now) / 1000) : 0,
      });
    }

    if (action === "vip") {
      if (!isInjured(u) && u.health >= mH) return res.status(400).json({ error: "Du är redan helt frisk." });
      const cost = 2500 + u.level * 500;
      if (u.cash < cost) return res.status(400).json({ error: `För lite kontanter (kostar ${cost} kr).` });
      db.prepare("UPDATE users SET cash=cash-?, injured_until=0, hospital_reason='', health=? WHERE id=?")
        .run(cost, mH, u.id);
      return res.json({ ok: true, action, cost, discharged: true });
    }

    if (action === "nurse_drugs") {
      const cost = 4500;
      if (u.cash < cost) return res.status(400).json({ error: `För lite kontanter (kostar ${cost} kr).` });
      db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(cost, u.id);
      if (Math.random() < 0.18) {
        db.prepare("UPDATE users SET wanted=MIN(100, wanted+2) WHERE id=?").run(u.id);
        return res.json({ ok: true, action, success: false, cost });
      }
      const newE = Math.min(mE, u.energy + 50);
      const newH = Math.min(mH, u.health + 30);
      let newUntil = (u.injured_until || 0) > now ? u.injured_until - 35_000 : 0;
      if (newUntil <= now) newUntil = 0;
      db.prepare("UPDATE users SET energy=?, health=?, injured_until=?, hospital_reason=?, wanted=MIN(100, wanted+1) WHERE id=?")
        .run(newE, newH, newUntil, newUntil === 0 ? "" : (u.hospital_reason || ""), u.id);
      return res.json({ ok: true, action, success: true, cost, discharged: newUntil === 0 });
    }

    if (action === "nurse_company") {
      const cost = 6500;
      if (u.cash < cost) return res.status(400).json({ error: `För lite kontanter (kostar ${cost} kr).` });
      db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(cost, u.id);
      if (Math.random() < 0.15) {
        db.prepare("UPDATE users SET wanted=MIN(100, wanted+1) WHERE id=?").run(u.id);
        return res.json({ ok: true, action, success: false, cost });
      }
      const newE = Math.min(mE, u.energy + 45);
      const newH = Math.min(mH, u.health + 35);
      let newUntil = (u.injured_until || 0) > now ? u.injured_until - 40_000 : 0;
      if (newUntil <= now) newUntil = 0;
      db.prepare("UPDATE users SET energy=?, health=?, reputation=reputation+3, injured_until=?, hospital_reason=? WHERE id=?")
        .run(newE, newH, newUntil, newUntil === 0 ? "" : (u.hospital_reason || ""), u.id);
      return res.json({ ok: true, action, success: true, cost, discharged: newUntil === 0 });
    }

    return res.status(400).json({ error: "Ogiltig åtgärd." });
  });

  r.post("/hospital/heal", (req, res) => {
    const u = loadPlayer(req);
    if (!isInjured(u)) return res.status(400).json({ error: "Du ligger inte på sjukhus." });
    const cost = 2500 + u.level * 500;
    if (u.cash < cost) return res.status(400).json({ error: `För lite kontanter (kostar ${cost} kr).` });
    db.prepare("UPDATE users SET cash=cash-?, injured_until=0, hospital_reason='', health=? WHERE id=?")
      .run(cost, maxHealthFor(u.level), u.id);
    return res.json({ ok: true, cost });
  });

  r.post("/jail", (req, res) => {
    const u = loadPlayer(req);
    if (!isJailed(u)) return res.status(400).json({ error: "Du sitter inte i fängelse." });
    const action = req.body?.action;
    const car = getCar(u.id);
    const wanted = u.wanted || 0;

    if (action === "bribe") {
      const cost = Math.floor(5_000 + wanted * 800 + u.level * 400);
      if (u.cash < cost) return res.status(400).json({ error: `Mutan kostar ${cost} – för lite pengar.` });
      const chance = Math.min(0.85, 0.35 + (1 - wanted / 100) * 0.4);
      db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(cost, u.id);
      if (Math.random() < chance) {
        db.prepare("UPDATE users SET jail_until=0, wanted=MAX(0, wanted-?) WHERE id=?")
          .run(3 + (car?.wantedCut || 0), u.id);
        return res.json({ ok: true, action: "bribe", success: true, cost });
      }
      return res.json({ ok: true, action: "bribe", success: false, cost, msg: "Vakten tog pengarna men släppte dig inte." });
    }

    if (action === "escape") {
      if (u.energy < 20) return res.status(400).json({ error: "Rymning kräver 20 energi." });
      db.prepare("UPDATE users SET energy=energy-20 WHERE id=?").run(u.id);
      const chance = Math.min(0.75, 0.2 + (car?.escapeBonus || 0) + u.styrka * 0.002 - wanted * 0.003);
      if (Math.random() < chance) {
        db.prepare("UPDATE users SET jail_until=0, wanted=MIN(100, wanted+5) WHERE id=?").run(u.id);
        return res.json({ ok: true, action: "escape", success: true });
      }
      const extra = 10 + Math.floor(Math.random() * 20);
      db.prepare("UPDATE users SET jail_until=jail_until+?, wanted=MIN(100, wanted+3) WHERE id=?")
        .run(extra * 60_000, u.id);
      return res.json({ ok: true, action: "escape", success: false, extraMin: extra });
    }

    res.status(400).json({ error: "Ogiltig åtgärd." });
  });

  // ---------- Butik (inkl. bilar) ----------
  r.get("/shop", (req, res) => {
    loadPlayer(req);
    const u = db.prepare("SELECT * FROM users WHERE id=?").get(req.userId);
    const gear = db.prepare("SELECT * FROM gear WHERE user_id=?").all(req.userId).map((g) => ({
      id: g.id, kind: g.kind, item: itemById[g.kind][g.item_id], itemId: g.item_id, equipped: g.equipped,
    }));
    const cars = db.prepare("SELECT * FROM vehicles WHERE user_id=?").all(req.userId).map((v) => ({
      id: v.id, carId: v.car_id, item: itemById.car[v.car_id], equipped: v.equipped,
    }));
    const inv = db.prepare("SELECT * FROM player_invest WHERE user_id=?").all(req.userId);
    res.json({ cash: u.cash, reputation: u.reputation, weapons: WEAPONS, armor: ARMOR, cars: CARS, investments: INVESTMENTS, vices: VICES, gear, ownedCars: cars, inv });
  });

  r.post("/buy", (req, res) => {
    const { type, itemId } = req.body || {};
    const u = loadPlayer(req);
    if (type === "weapon" || type === "armor") {
      const it = itemById[type][itemId];
      if (!it) return res.status(400).json({ error: "Vara finns inte." });
      const ownedCount = db.prepare("SELECT COUNT(*) AS c FROM gear WHERE user_id=? AND kind=? AND item_id=?").get(u.id, type, itemId).c;
      if (ownedCount >= 5) return res.status(400).json({ error: "Du kan max äga 5 st av denna utrustning." });
      if (u.cash < it.cost) return res.status(400).json({ error: "För lite pengar." });
      db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(it.cost, u.id);
      db.prepare("INSERT INTO gear (user_id,kind,item_id,equipped) VALUES (?,?,?,0)").run(u.id, type, itemId);
      return res.json({ ok: true, item: it.name });
    }
    if (type === "car") {
      const it = itemById.car[itemId];
      if (!it) return res.status(400).json({ error: "Fordon finns inte." });
      if (u.cash < it.cost) return res.status(400).json({ error: "För lite pengar." });
      if (db.prepare("SELECT id FROM vehicles WHERE user_id=? AND car_id=?").get(u.id, itemId)) {
        return res.status(400).json({ error: "Du äger redan detta fordon." });
      }
      db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(it.cost, u.id);
      db.prepare("INSERT INTO vehicles (user_id,car_id,equipped) VALUES (?,?,0)").run(u.id, itemId);
      return res.json({ ok: true, item: it.name });
    }
    if (type === "business" || type === "property") {
      const it = INVESTMENTS.find((x) => x.id === itemId && x.kind === type);
      if (!it) return res.status(400).json({ error: "Investering finns inte." });
      const limits = { sotfabrik: 1, knarkfabrik: 10, lagerlokal: 10, slottsvilla: 5, stadsvilla: 5, "herrgård": 2, svartbutik: 10, pantbank: 10, smugglingsrutt: 10 };
      const maxOwned = limits[itemId] ?? 5;
      const ownedCount = db.prepare("SELECT COUNT(*) AS c FROM player_invest WHERE user_id=? AND item_id=?").get(u.id, itemId).c;
      if (ownedCount >= maxOwned) return res.status(400).json({ error: `Du kan max äga ${maxOwned} st ${it.name}.` });
      if (u.reputation < it.rep) return res.status(400).json({ error: "För låg ryktespunkt." });
      if (u.cash < it.cost) return res.status(400).json({ error: "För lite pengar." });
      db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(it.cost, u.id);
      db.prepare("INSERT INTO player_invest (user_id,kind,item_id,last_collect) VALUES (?,?,?,?)").run(u.id, type, itemId, Date.now());
      return res.json({ ok: true, item: it.name });
    }
    if (type === "vice") {
      const it = VICES.find((x) => x.id === itemId);
      if (!it) return res.status(400).json({ error: "Vara/tjänst finns inte." });
      if (u.cash < it.cost) return res.status(400).json({ error: "För lite pengar." });
      const newEnergy = Math.min(100, u.energy + (it.energy || 0));
      const newHealth = Math.min(100, u.health + (it.health || 0));
      const newRep = u.reputation + (it.rep || 0);
      const newWanted = u.wanted + (it.wanted || 0);
      db.prepare("UPDATE users SET cash=cash-?, energy=?, health=?, reputation=?, wanted=? WHERE id=?")
        .run(it.cost, newEnergy, newHealth, newRep, newWanted, u.id);
      if (it.category === "tat") {
        let cos = [];
        try { cos = u.cosmetics ? JSON.parse(u.cosmetics) : []; } catch {}
        if (!cos.includes(it.id)) cos.push(it.id);
        db.prepare("UPDATE users SET cosmetics=? WHERE id=?").run(JSON.stringify(cos), u.id);
      }
      return res.json({ ok: true, item: it.name });
    }
    res.status(400).json({ error: "Ogiltig typ." });
  });

  r.post("/cars/workshop", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u) || isInjured(u)) return res.status(400).json({ error: "Du kan inte agera just nu." });
    const mode = req.body?.mode;
    if (mode === "tune") {
      const cost = 10_000;
      if (u.cash < cost) return res.status(400).json({ error: `För lite kontanter (kostar ${cost} kr).` });
      const car = getCar(u.id);
      if (!car) return res.status(400).json({ error: "Du måste ha en utrustad bil att trimma." });
      db.prepare("UPDATE users SET cash=cash-?, xp=xp+20, reputation=reputation+3 WHERE id=?").run(cost, u.id);
      const leveled = addXp(loadPlayer(req), 0);
      return res.json({ ok: true, mode, car: car.name, leveled });
    }
    if (u.energy < 20) return res.status(400).json({ error: "För lite energi (kräver 20⚡)." });
    const cash = Math.floor(9_000 + Math.random() * 13_000);
    db.prepare("UPDATE users SET energy=energy-20, cash=cash+?, xp=xp+25, reputation=reputation+3, wanted=MIN(100, wanted+2) WHERE id=?")
      .run(cash, u.id);
    const leveled = addXp(loadPlayer(req), 0);
    res.json({ ok: true, mode: "work", cash, leveled });
  });

  r.post("/sell/gear", (req, res) => {
    const u = loadPlayer(req);
    const g = db.prepare("SELECT * FROM gear WHERE id=? AND user_id=?").get(req.body?.gearId, u.id);
    if (!g) return res.status(400).json({ error: "Utrustning hittades inte." });
    const it = itemById[g.kind]?.[g.item_id];
    const price = Math.floor((it?.cost || 1000) * 0.5);
    db.prepare("DELETE FROM gear WHERE id=?").run(g.id);
    db.prepare("UPDATE users SET cash=cash+? WHERE id=?").run(price, u.id);
    res.json({ ok: true, name: it?.name || g.item_id, price });
  });

  r.post("/sell/car", (req, res) => {
    const u = loadPlayer(req);
    const v = db.prepare("SELECT * FROM vehicles WHERE id=? AND user_id=?").get(req.body?.carId, u.id);
    if (!v) return res.status(400).json({ error: "Fordon hittades inte." });
    const it = itemById.car?.[v.car_id];
    const price = Math.floor((it?.cost || 5000) * 0.5);
    db.prepare("DELETE FROM vehicles WHERE id=?").run(v.id);
    db.prepare("UPDATE users SET cash=cash+? WHERE id=?").run(price, u.id);
    res.json({ ok: true, name: it?.name || v.car_id, price });
  });

  r.post("/sell/invest", (req, res) => {
    const u = loadPlayer(req);
    const inv = db.prepare("SELECT * FROM player_invest WHERE id=? AND user_id=?").get(req.body?.invId, u.id);
    if (!inv) return res.status(400).json({ error: "Verksamhet hittades inte." });
    const it = INVESTMENTS.find((x) => x.id === inv.item_id);
    const price = Math.floor((it?.cost || 10000) * 0.5);
    db.prepare("DELETE FROM player_invest WHERE id=?").run(inv.id);
    db.prepare("UPDATE users SET cash=cash+? WHERE id=?").run(price, u.id);
    res.json({ ok: true, name: it?.name || inv.item_id, price });
  });

  r.post("/equip", (req, res) => {
    const { gearId, equip, carId, equipCar } = req.body || {};
    if (carId !== undefined) {
      const v = db.prepare("SELECT * FROM vehicles WHERE id=? AND user_id=?").get(carId, req.userId);
      if (!v) return res.status(400).json({ error: "Fordonet finns inte." });
      if (equipCar) db.prepare("UPDATE vehicles SET equipped=0 WHERE user_id=?").run(req.userId);
      db.prepare("UPDATE vehicles SET equipped=? WHERE id=?").run(equipCar ? 1 : 0, carId);
      return res.json({ ok: true });
    }
    const g = db.prepare("SELECT * FROM gear WHERE id=? AND user_id=?").get(gearId, req.userId);
    if (!g) return res.status(400).json({ error: "Vara finns inte i din ägo." });
    const want = equip ? 1 : 0;
    if (want) db.prepare("UPDATE gear SET equipped=0 WHERE user_id=? AND kind=?").run(req.userId, g.kind);
    db.prepare("UPDATE gear SET equipped=? WHERE id=?").run(want, gearId);
    res.json({ ok: true });
  });

  // ---------- Träning ----------
  r.get("/train", (req, res) => {
    const u = loadPlayer(req);
    res.json({ cash: u.cash, energy: u.energy });
  });

  r.post("/train", (req, res) => {
    const u = loadPlayer(req);
    const stat = req.body?.stat;
    if (stat !== "styrka" && stat !== "forsvar") return res.status(400).json({ error: "Ogiltig träning." });
    if (isJailed(u)) return res.status(400).json({ error: "Du sitter i fängelse!" });
    const cost = 200 + Math.floor(u[stat] * 80);
    if (u.cash < cost) return res.status(400).json({ error: "För lite pengar för träning." });
    if (u.energy < 15) return res.status(400).json({ error: "Inte tillräckligt med energi." });
    db.prepare("UPDATE users SET energy=energy-15, cash=cash-?, styrka=styrka+?, forsvar=forsvar+? WHERE id=?")
      .run(cost, stat === "styrka" ? 1 : 0, stat === "forsvar" ? 1 : 0, u.id);
    bumpQuest(u.id, "train", 1);
    res.json({ ok: true, stat, cost });
  });

  // ---------- Attacker ----------
  r.get("/targets", (req, res) => {
    loadPlayer(req);
    const rows = db.prepare("SELECT id,alias,level,cash,reputation,styrka,forsvar,is_bot,wanted,gang_id FROM users WHERE id<>?").all(req.userId);
    const myGang = getGang(req.userId);
    const out = rows.map((t) => {
      const g = getEquipped(t.id);
      return {
        id: t.id, alias: t.alias, level: t.level, reputation: t.reputation, is_bot: !!t.is_bot,
        def: defensePower(t, g.dDef), atk: attackPower(t, g.wAtk),
        cash: t.cash, wanted: t.wanted || 0, gang_id: t.gang_id || 0,
        same_gang: !!(myGang && t.gang_id === myGang.id),
      };
    }).sort((a, b) => b.level - a.level);
    res.json({ targets: out });
  });

  r.post("/attack", (req, res) => {
    const u = loadPlayer(req);
    const targetId = req.body?.targetId;
    if (Date.now() - u.last_attack < CFG.ATTACK_COOLDOWN_MS) {
      return res.status(400).json({ error: "Lite lugnare – vänta innan nästa attack." });
    }
    if (isJailed(u)) return res.status(400).json({ error: "Du sitter i fängelse!" });
    if (isInjured(u)) return res.status(400).json({ error: "Du är skadad och kan inte agera." });
    if (u.health < maxHealthFor(u.level) * 0.3) return res.status(400).json({ error: "För skadad för att attackera." });
    const t = db.prepare("SELECT * FROM users WHERE id=?").get(targetId);
    if (!t || t.id === u.id) return res.status(400).json({ error: "Ogiltigt mål." });
    if (isJailed(t) || isInjured(t)) return res.status(400).json({ error: "Målet är inte tillgängligt just nu." });
    const myGang = getGang(u.id);
    if (myGang && t.gang_id === myGang.id) return res.status(400).json({ error: "Du kan inte attackera gängmedlemmar." });

    const gU = getEquipped(u.id), gT = getEquipped(t.id);
    const car = getCar(u.id);
    const aP = attackPower(u, gU.wAtk) * (0.85 + Math.random() * 0.3) * (1 + (car?.crimeBonus || 0) * 0.5);
    const dP = defensePower(t, gT.dDef) * (0.85 + Math.random() * 0.3);
    const win = aP > dP;
    const now = Date.now();
    db.prepare("UPDATE users SET last_attack=?, stat_attacks=COALESCE(stat_attacks,0)+1 WHERE id=?").run(now, u.id);
    bumpQuest(u.id, "attacks", 1);

    if (win) {
      const stealPct = 0.05 + Math.random() * 0.06;
      const steal = Math.floor(t.cash * stealPct);
      const xp = Math.floor(15 + u.level * 4 + Math.random() * 20);
      const rep = 3 + Math.floor(u.level * 0.5);
      db.prepare("UPDATE users SET cash=cash+?, xp=xp+?, reputation=reputation+?, wanted=MIN(100, wanted+2) WHERE id=?")
        .run(steal, xp, rep, u.id);
      if (steal > 0) db.prepare("UPDATE users SET cash=cash-? WHERE id=? AND cash>=?").run(steal, t.id, steal);
      admitToHospital(t.id, Math.floor(maxHealthFor(t.level) * 0.2), "Skadad i skottlossning", 35, 80);
      if (myGang && t.gang_id) recordWarScore(myGang.id, t.gang_id, 1);
      const n = { ...u, cash: u.cash + steal, xp: u.xp + xp, reputation: u.reputation + rep };
      const leveled = addXp(n, 0);
      res.json({ ok: true, win: true, target: t.alias, steal, xp, rep, leveled });
    } else {
      const hurt = Math.floor(maxHealthFor(u.level) * 0.35);
      const health = Math.max(1, u.health - hurt);
      db.prepare("UPDATE users SET health=? WHERE id=?").run(health, u.id);
      const jailChance = 0.12 + (u.wanted || 0) * 0.003 - (car?.escapeBonus || 0) * 0.3;
      if (Math.random() < jailChance) {
        db.prepare("UPDATE users SET jail_until=?, injured_until=0, wanted=MIN(100, wanted+3) WHERE id=?")
          .run(now + 15 * 60 * 1000, u.id);
        res.json({ ok: true, win: false, target: t.alias, jailed: true });
      } else {
        db.prepare("UPDATE users SET wanted=MIN(100, wanted+1) WHERE id=?").run(u.id);
        admitToHospital(u.id, 0, "Skadad i skottlossning", 35, 75);
        res.json({ ok: true, win: false, target: t.alias, jailed: false, health });
      }
    }
  });

  // ---------- Bank ----------
  r.post("/extort", (req, res) => {
    const u = loadPlayer(req);
    const targetId = req.body?.targetId;
    if (Date.now() - u.last_attack < CFG.ATTACK_COOLDOWN_MS) {
      return res.status(400).json({ error: "Lite lugnare – vänta innan nästa aktion." });
    }
    if (isJailed(u)) return res.status(400).json({ error: "Du sitter i fängelse!" });
    if (isInjured(u)) return res.status(400).json({ error: "Du är skadad och kan inte agera." });
    if (u.energy < 15) return res.status(400).json({ error: "För lite energi (kräver 15⚡)." });
    const t = db.prepare("SELECT * FROM users WHERE id=?").get(targetId);
    if (!t || t.id === u.id) return res.status(400).json({ error: "Ogiltigt mål." });
    if (isJailed(t) || isInjured(t)) return res.status(400).json({ error: "Målet är inte tillgängligt just nu." });
    const myGang = getGang(u.id);
    if (myGang && t.gang_id === myGang.id) return res.status(400).json({ error: "Du kan inte utpressa egna gängmedlemmar." });

    const now = Date.now();
    const myScore = (u.reputation * 0.6 + u.styrka) * (0.85 + Math.random() * 0.3);
    const tScore = (t.forsvar + t.level * 5) * (0.85 + Math.random() * 0.3);
    const win = myScore > tScore;
    db.prepare("UPDATE users SET energy=energy-15, last_attack=?, stat_extorts=COALESCE(stat_extorts,0)+1 WHERE id=?").run(now, u.id);

    if (win) {
      const steal = Math.floor(t.cash * (0.08 + Math.random() * 0.07));
      const xp = Math.floor(18 + u.level * 4);
      const rep = 4;
      db.prepare("UPDATE users SET cash=cash+?, xp=xp+?, reputation=reputation+?, wanted=MIN(100, wanted+2) WHERE id=?")
        .run(steal, xp, rep, u.id);
      if (steal > 0) db.prepare("UPDATE users SET cash=cash-? WHERE id=? AND cash>=?").run(steal, t.id, steal);
      if (myGang && t.gang_id) recordWarScore(myGang.id, t.gang_id, 1);
      const leveled = addXp(loadPlayer(req), 0);
      return res.json({ win: true, target: t.alias, steal, xp, rep, leveled });
    } else {
      const dmg = Math.floor(5 + Math.random() * 10);
      const nh = Math.max(1, u.health - dmg);
      db.prepare("UPDATE users SET health=?, wanted=MIN(100, wanted+3) WHERE id=?").run(nh, u.id);
      if (nh <= maxHealthFor(u.level) * 0.4 || Math.random() < 0.45) {
        admitToHospital(u.id, 0, "Skadad i skottlossning", 45, 95);
      }
      return res.json({ win: false, target: t.alias, dmg });
    }
  });

  r.post("/ambush", (req, res) => {
    const u = loadPlayer(req);
    const targetId = req.body?.targetId;
    if (Date.now() - u.last_attack < CFG.ATTACK_COOLDOWN_MS) {
      return res.status(400).json({ error: "Lite lugnare – vänta innan nästa aktion." });
    }
    if (isJailed(u)) return res.status(400).json({ error: "Du sitter i fängelse!" });
    if (isInjured(u)) return res.status(400).json({ error: "Du är skadad och kan inte agera." });
    if (u.energy < 25) return res.status(400).json({ error: "För lite energi (kräver 25⚡)." });
    const t = db.prepare("SELECT * FROM users WHERE id=?").get(targetId);
    if (!t || t.id === u.id) return res.status(400).json({ error: "Ogiltigt mål." });
    if (isJailed(t) || isInjured(t)) return res.status(400).json({ error: "Målet är inte tillgängligt just nu." });
    const myGang = getGang(u.id);
    if (myGang && t.gang_id === myGang.id) return res.status(400).json({ error: "Du kan inte lägga bakhåll mot egna gängmedlemmar." });

    const gU = getEquipped(u.id), gT = getEquipped(t.id);
    const aP = attackPower(u, gU.wAtk) * 1.25 * (0.85 + Math.random() * 0.3);
    const dP = defensePower(t, gT.dDef) * (0.85 + Math.random() * 0.3);
    const win = aP > dP;
    const now = Date.now();
    db.prepare("UPDATE users SET energy=energy-25, last_attack=?, stat_ambushes=COALESCE(stat_ambushes,0)+1 WHERE id=?").run(now, u.id);

    if (win) {
      const steal = Math.floor(t.cash * (0.12 + Math.random() * 0.08));
      const xp = Math.floor(25 + u.level * 5);
      const rep = 6;
      db.prepare("UPDATE users SET cash=cash+?, xp=xp+?, reputation=reputation+?, wanted=MIN(100, wanted+4) WHERE id=?")
        .run(steal, xp, rep, u.id);
      if (steal > 0) db.prepare("UPDATE users SET cash=cash-? WHERE id=? AND cash>=?").run(steal, t.id, steal);
      if (myGang && t.gang_id) recordWarScore(myGang.id, t.gang_id, 1);
      const leveled = addXp(loadPlayer(req), 0);
      return res.json({ win: true, target: t.alias, steal, xp, rep, leveled });
    } else {
      const dmg = Math.floor(15 + Math.random() * 15);
      const nh = Math.max(1, u.health - dmg);
      db.prepare("UPDATE users SET health=?, wanted=MIN(100, wanted+3) WHERE id=?").run(nh, u.id);
      if (nh <= maxHealthFor(u.level) * 0.4 || Math.random() < 0.45) {
        admitToHospital(u.id, 0, "Skadad i skottlossning", 45, 100);
      }
      return res.json({ win: false, target: t.alias, dmg });
    }
  });

  r.post("/carjack", (req, res) => {
    const u = loadPlayer(req);
    const targetId = req.body?.targetId;
    if (Date.now() - u.last_attack < CFG.ATTACK_COOLDOWN_MS) {
      return res.status(400).json({ error: "Lite lugnare – vänta innan nästa aktion." });
    }
    if (isJailed(u)) return res.status(400).json({ error: "Du sitter i fängelse!" });
    if (isInjured(u)) return res.status(400).json({ error: "Du är skadad och kan inte agera." });
    if (u.energy < 25) return res.status(400).json({ error: "För lite energi (kräver 25⚡)." });
    const t = db.prepare("SELECT * FROM users WHERE id=?").get(targetId);
    if (!t || t.id === u.id) return res.status(400).json({ error: "Ogiltigt mål." });
    if (isJailed(t) || isInjured(t)) return res.status(400).json({ error: "Målet är inte tillgängligt just nu." });
    const myGang = getGang(u.id);
    if (myGang && t.gang_id === myGang.id) return res.status(400).json({ error: "Du kan inte stjäla bilar från egna gängmedlemmar." });

    const tCars = db.prepare("SELECT * FROM vehicles WHERE user_id=?").all(t.id);
    if (!tCars.length) return res.status(400).json({ error: "Målet äger ingen bil att stjäla." });

    const gU = getEquipped(u.id), gT = getEquipped(t.id);
    const win = attackPower(u, gU.wAtk) * (0.85 + Math.random() * 0.3) > defensePower(t, gT.dDef) * (0.85 + Math.random() * 0.3);
    db.prepare("UPDATE users SET energy=energy-25, last_attack=? WHERE id=?").run(Date.now(), u.id);

    if (win) {
      const stolen = tCars[Math.floor(Math.random() * tCars.length)];
      const carDef = itemById.car[stolen.car_id];
      db.prepare("DELETE FROM vehicles WHERE id=?").run(stolen.id);
      const alreadyOwn = db.prepare("SELECT id FROM vehicles WHERE user_id=? AND car_id=?").get(u.id, stolen.car_id);
      let soldFor = 0;
      if (alreadyOwn) {
        soldFor = Math.floor((carDef?.cost || 5000) * 0.4);
        db.prepare("UPDATE users SET cash=cash+? WHERE id=?").run(soldFor, u.id);
      } else {
        db.prepare("INSERT INTO vehicles (user_id,car_id,equipped) VALUES (?,?,0)").run(u.id, stolen.car_id);
      }
      const xp = 35, rep = 5;
      db.prepare("UPDATE users SET xp=xp+?, reputation=reputation+?, wanted=MIN(100, wanted+4) WHERE id=?").run(xp, rep, u.id);
      if (myGang && t.gang_id) recordWarScore(myGang.id, t.gang_id, 1);
      const leveled = addXp(loadPlayer(req), 0);
      return res.json({ win: true, target: t.alias, carName: carDef?.name || stolen.car_id, soldFor, xp, rep, leveled });
    } else {
      const dmg = 15;
      const nh = Math.max(1, u.health - dmg);
      db.prepare("UPDATE users SET health=?, wanted=MIN(100, wanted+2) WHERE id=?").run(nh, u.id);
      if (nh <= maxHealthFor(u.level) * 0.4 || Math.random() < 0.45) {
        admitToHospital(u.id, 0, "Skadad i skottlossning", 45, 90);
      }
      return res.json({ win: false, target: t.alias, dmg });
    }
  });

  r.post("/kidnap", (req, res) => {
    const u = loadPlayer(req);
    const targetId = req.body?.targetId;
    if (Date.now() - u.last_attack < CFG.ATTACK_COOLDOWN_MS) {
      return res.status(400).json({ error: "Lite lugnare – vänta innan nästa aktion." });
    }
    if (isJailed(u)) return res.status(400).json({ error: "Du sitter i fängelse!" });
    if (isInjured(u)) return res.status(400).json({ error: "Du är skadad och kan inte agera." });
    if (u.energy < 30) return res.status(400).json({ error: "För lite energi (kräver 30⚡)." });
    const t = db.prepare("SELECT * FROM users WHERE id=?").get(targetId);
    if (!t || t.id === u.id) return res.status(400).json({ error: "Ogiltigt mål." });
    if (isJailed(t) || isInjured(t)) return res.status(400).json({ error: "Målet är inte tillgängligt just nu." });
    const myGang = getGang(u.id);
    if (myGang && t.gang_id === myGang.id) return res.status(400).json({ error: "Du kan inte kidnappa från egna gängmedlemmar." });

    const gU = getEquipped(u.id), gT = getEquipped(t.id);
    const win = attackPower(u, gU.wAtk) * (0.85 + Math.random() * 0.3) > defensePower(t, gT.dDef) * (0.85 + Math.random() * 0.3);
    db.prepare("UPDATE users SET energy=energy-30, last_attack=? WHERE id=?").run(Date.now(), u.id);

    if (win) {
      const ransom = Math.floor(t.cash * (0.10 + Math.random() * 0.08));
      const xp = 40, rep = 7;
      db.prepare("UPDATE users SET cash=cash+?, xp=xp+?, reputation=reputation+?, wanted=MIN(100, wanted+5) WHERE id=?")
        .run(ransom, xp, rep, u.id);
      if (ransom > 0) db.prepare("UPDATE users SET cash=cash-? WHERE id=? AND cash>=?").run(ransom, t.id, ransom);
      if (myGang && t.gang_id) recordWarScore(myGang.id, t.gang_id, 1);
      const leveled = addXp(loadPlayer(req), 0);
      return res.json({ win: true, target: t.alias, ransom, xp, rep, leveled });
    } else {
      const dmg = 20;
      const nh = Math.max(1, u.health - dmg);
      db.prepare("UPDATE users SET health=?, wanted=MIN(100, wanted+4) WHERE id=?").run(nh, u.id);
      if (nh <= maxHealthFor(u.level) * 0.4 || Math.random() < 0.45) {
        admitToHospital(u.id, 0, "Skadad i skottlossning", 45, 100);
      }
      return res.json({ win: false, target: t.alias, dmg });
    }
  });

  r.post("/transfer", (req, res) => {
    const u = loadPlayer(req);
    const targetId = Number(req.body?.targetId);
    const amount = Math.floor(Number(req.body?.amount) || 0);
    if (amount <= 0) return res.status(400).json({ error: "Ogiltigt belopp." });
    if (u.cash < amount) return res.status(400).json({ error: "För lite kontanter." });
    const t = db.prepare("SELECT id, alias FROM users WHERE id=?").get(targetId);
    if (!t || t.id === u.id) return res.status(400).json({ error: "Ogiltig mottagare." });
    db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(amount, u.id);
    db.prepare("UPDATE users SET cash=cash+? WHERE id=?").run(amount, t.id);
    res.json({ ok: true, target: t.alias, amount });
  });

  r.get("/atm", (req, res) => {
    db.exec(`CREATE TABLE IF NOT EXISTS bank_state (id INTEGER PRIMARY KEY, owner_user_id INTEGER DEFAULT 0, loan_rate REAL DEFAULT 0.35)`);
    db.prepare("INSERT OR IGNORE INTO bank_state (id, owner_user_id, loan_rate) VALUES (1, 0, 0.35)").run();
    const bs = db.prepare("SELECT * FROM bank_state WHERE id=1").get();
    const bankOwner = bs.owner_user_id ? db.prepare("SELECT id, alias FROM users WHERE id=?").get(bs.owner_user_id) : null;
    const u = loadPlayer(req);
    if ((u.loan || 0) > 0 && (u.loan_due || 0) > 0 && Date.now() > u.loan_due) {
      db.prepare("UPDATE users SET cash=0, bank=0, loan=0, loan_due=0, health=10, injured_until=?, hospital_reason='Avrättningsförsök (obetalt lån)' WHERE id=?")
        .run(Date.now() + 180_000, u.id);
      return res.json({ cash: 0, bank: 0, loan: 0, loan_due: 0, executed: true, bankOwner, loanRate: bs.loan_rate });
    }
    res.json({ cash: u.cash, bank: u.bank, loan: u.loan || 0, loan_due: u.loan_due || 0, bankOwner, loanRate: bs.loan_rate });
  });

  r.post("/atm/withdraw", (req, res) => {
    const u = loadPlayer(req);
    const amt = Math.floor(Number(req.body?.amount) || 0);
    if (amt <= 0 || amt > u.bank) return res.status(400).json({ error: "Ogiltigt belopp eller för lite på banken." });
    db.prepare("UPDATE users SET bank=bank-?, cash=cash+? WHERE id=?").run(amt, amt, u.id);
    res.json({ ok: true, amount: amt });
  });

  r.post("/atm/borrow", (req, res) => {
    const u = loadPlayer(req);
    const amt = Math.floor(Number(req.body?.amount) || 0);
    if (amt <= 0 || amt > 100_000) return res.status(400).json({ error: "Du kan max låna 100 000 kr per gång." });
    if ((u.loan || 0) + amt > 1_000_000) return res.status(400).json({ error: "Du kan max ha 1 000 000 kr i lån totalt." });
    const bs = db.prepare("SELECT loan_rate FROM bank_state WHERE id=1").get();
    const rate = bs ? bs.loan_rate : 0.35;
    const withInterest = Math.floor(amt * (1 + rate));
    db.prepare("UPDATE users SET cash=cash+?, loan=COALESCE(loan,0)+?, loan_due=? WHERE id=?")
      .run(amt, withInterest, u.loan_due || (Date.now() + 10 * 60_000), u.id);
    res.json({ ok: true, amount: amt, totalDebt: (u.loan || 0) + withInterest });
  });

  r.post("/atm/takeover", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u) || isInjured(u)) return res.status(400).json({ error: "Du kan inte agera just nu." });
    if (u.energy < 50) return res.status(400).json({ error: "För lite energi (kräver 50⚡)." });
    if (u.cash < 150_000) return res.status(400).json({ error: "För lite kontanter (kräver 150 000 kr)." });
    db.prepare("UPDATE users SET energy=energy-50, cash=cash-150000, xp=xp+80, reputation=reputation+15, wanted=MIN(100, wanted+8) WHERE id=?").run(u.id);
    db.prepare("UPDATE bank_state SET owner_user_id=? WHERE id=1").run(u.id);
    db.prepare("INSERT INTO chat (user_id,alias,msg,created_at) VALUES (?,?,?,?)")
      .run(u.id, "STADEN", `🏦 BANKKUPP! ${u.alias} har tagit över stadens bank!`, Date.now());
    const leveled = addXp(loadPlayer(req), 0);
    res.json({ ok: true, leveled });
  });

  r.post("/atm/rate", (req, res) => {
    const u = loadPlayer(req);
    const bs = db.prepare("SELECT * FROM bank_state WHERE id=1").get();
    if (!bs || bs.owner_user_id !== u.id) return res.status(400).json({ error: "Du äger inte banken." });
    const rate = Math.max(0.20, Math.min(1.50, Number(req.body?.rate) || 0.35));
    db.prepare("UPDATE bank_state SET loan_rate=? WHERE id=1").run(rate);
    res.json({ ok: true, rate });
  });

  r.post("/atm/repay", (req, res) => {
    const u = loadPlayer(req);
    const debt = u.loan || 0;
    if (debt <= 0) return res.status(400).json({ error: "Du har inga lån." });
    const amt = Math.min(debt, Math.floor(Number(req.body?.amount) || debt));
    if (amt <= 0 || u.cash < amt) return res.status(400).json({ error: "För lite kontanter." });
    const left = debt - amt;
    db.prepare("UPDATE users SET cash=cash-?, loan=?, loan_due=? WHERE id=?")
      .run(amt, left, left === 0 ? 0 : u.loan_due, u.id);
    res.json({ ok: true, paid: amt, left });
  });

  r.post("/atm/rob", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u)) return res.status(400).json({ error: "Du sitter i fängelse!" });
    if (isInjured(u)) return res.status(400).json({ error: "Du är skadad och kan inte agera." });
    const target = req.body?.target === "bank" ? "bank" : "atm";
    const method = req.body?.method === "bomb" ? "bomb" : "rob";
    const energyCost = target === "bank" ? 35 : 20;
    if (u.energy < energyCost) return res.status(400).json({ error: `För lite energi (kräver ${energyCost}⚡).` });
    db.prepare("UPDATE users SET energy=energy-? WHERE id=?").run(energyCost, u.id);

    const failChance = (target === "bank" ? 0.30 : 0.20) + (method === "bomb" ? 0.10 : 0);
    if (Math.random() < failChance) {
      const dmg = target === "bank" ? 25 : 15;
      const nh = Math.max(1, u.health - dmg);
      db.prepare("UPDATE users SET health=?, wanted=MIN(100, wanted+4) WHERE id=?").run(nh, u.id);
      if (method === "bomb" || nh <= maxHealthFor(u.level) * 0.4 || Math.random() < 0.45) {
        admitToHospital(u.id, 0, method === "bomb" ? "Skadad i bombexplosion" : "Skadad i skottlossning", 50, 105);
      }
      return res.json({ ok: true, win: false, target, method, dmg });
    }
    const min = target === "bank" ? (method === "bomb" ? 55000 : 30000) : (method === "bomb" ? 18000 : 8000);
    const max = target === "bank" ? (method === "bomb" ? 120000 : 75000) : (method === "bomb" ? 40000 : 22000);
    const cash = Math.floor(min + Math.random() * (max - min));
    const xp = target === "bank" ? (method === "bomb" ? 75 : 50) : (method === "bomb" ? 35 : 25);
    const rep = target === "bank" ? (method === "bomb" ? 15 : 10) : (method === "bomb" ? 6 : 4);
    const wantedGain = target === "bank" ? (method === "bomb" ? 9 : 6) : (method === "bomb" ? 5 : 3);
    db.prepare("UPDATE users SET cash=cash+?, xp=xp+?, reputation=reputation+?, wanted=MIN(100, wanted+?) WHERE id=?")
      .run(cash, xp, rep, wantedGain, u.id);
    const leveled = addXp(loadPlayer(req), 0);
    res.json({ ok: true, win: true, target, method, cash, xp, rep, leveled });
  });

  r.post("/bank", (req, res) => {
    const u = loadPlayer(req);
    const { action, amount } = req.body || {};
    const amt = Math.floor(Number(amount) || 0);
    if (amt <= 0) return res.status(400).json({ error: "Ogiltigt belopp." });
    if (action === "deposit") {
      if (u.cash < amt) return res.status(400).json({ error: "För lite kontanter." });
      db.prepare("UPDATE users SET cash=cash-?, bank=bank+? WHERE id=?").run(amt, amt, u.id);
      bumpQuest(u.id, "bank", amt);
      return res.json({ ok: true, action: "deposit", amount: amt });
    }
    if (action === "withdraw") {
      if (u.bank < amt) return res.status(400).json({ error: "För lite på banken." });
      db.prepare("UPDATE users SET bank=bank-?, cash=cash+? WHERE id=?").run(amt, amt, u.id);
      return res.json({ ok: true, action: "withdraw", amount: amt });
    }
    res.status(400).json({ error: "Ogiltig åtgärd." });
  });

  // ---------- Wanted / polisjakt ----------
  r.get("/wanted", (req, res) => {
    const u = loadPlayer(req);
    const reduceCost = Math.floor(2_000 + (u.wanted || 0) * 500);
    const hunting = (u.wanted || 0) >= CFG.POLICE_HUNT_MIN_WANTED && !isJailed(u);
    res.json({
      wanted: u.wanted || 0,
      label: wantedLabel(u.wanted || 0),
      reduceCost,
      labels: WANTED_LABELS,
      hunting,
      huntMin: CFG.POLICE_HUNT_MIN_WANTED,
      hasCar: !!getCar(u.id),
      chase: activeChases.get(u.id) || null,
    });
  });

  r.post("/wanted/reduce", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u)) return res.status(400).json({ error: "Kan inte muta polisen från cellen." });
    const wanted = u.wanted || 0;
    if (wanted <= 0) return res.status(400).json({ error: "Du är redan okänd för polisen." });
    const cost = Math.floor(2_000 + wanted * 500);
    if (u.cash < cost) return res.status(400).json({ error: "För lite pengar." });
    const cut = Math.min(wanted, 8 + (getCar(u.id)?.wantedCut || 0));
    db.prepare("UPDATE users SET cash=cash-?, wanted=MAX(0, wanted-?) WHERE id=?").run(cost, cut, u.id);
    res.json({ ok: true, reduced: cut, cost });
  });

  // Starta aktiv polisjakt (flykt)
  r.post("/wanted/flee", (req, res) => {
    const u = loadPlayer(req);
    const blocked = requireFree(u);
    if (blocked) return res.status(400).json({ error: blocked });
    if ((u.wanted || 0) < CFG.POLICE_HUNT_MIN_WANTED) {
      return res.status(400).json({ error: `Polisen jagar dig först vid wanted ${CFG.POLICE_HUNT_MIN_WANTED}+.` });
    }
    if (activeChases.has(u.id)) return res.status(400).json({ error: "Du är redan i en biljakt!" });
    const car = getCar(u.id);
    if (!car) return res.status(400).json({ error: "Du behöver en bil för att fly från polisen." });
    if (u.energy < 15) return res.status(400).json({ error: "Kräver 15 energi." });
    db.prepare("UPDATE users SET energy=energy-15, last_chase=? WHERE id=?").run(Date.now(), u.id);
    const chase = {
      type: "police",
      title: "Polisjakt",
      targetName: "Polisen",
      round: 1,
      maxRounds: 5,
      distance: 10 + car.speed * 2,
      heat: 20 + Math.floor((u.wanted || 0) * 0.4),
      goal: 70,
      maxHeat: 100,
      carId: car.id,
      carName: car.name,
      speed: car.speed,
      log: ["Sirenerna tjuter – polisen är i hälarna på dig!"],
    };
    activeChases.set(u.id, chase);
    res.json({ ok: true, chase });
  });

  // ---------- Biljakt ----------
  r.get("/chase", (req, res) => {
    const u = loadPlayer(req);
    const car = getCar(u.id);
    const rivals = db.prepare(`
      SELECT u.id, u.alias, u.level, u.is_bot, v.car_id
      FROM users u
      JOIN vehicles v ON v.user_id=u.id AND v.equipped=1
      WHERE u.id<>? AND u.jail_until<=?
      ORDER BY u.level DESC LIMIT 20
    `).all(u.id, Date.now()).map((t) => ({
      id: t.id, alias: t.alias, level: t.level, is_bot: !!t.is_bot,
      car: itemById.car[t.car_id]?.name || t.car_id,
      speed: itemById.car[t.car_id]?.speed || 3,
    }));
    res.json({
      car: car ? { id: car.id, name: car.name, speed: car.speed, escapeBonus: car.escapeBonus } : null,
      chase: activeChases.get(u.id) || null,
      rivals,
      actions: Object.entries(CHASE_ACTIONS).map(([id, a]) => ({ id, name: a.name })),
      cooldownLeft: Math.max(0, (u.last_chase || 0) + CFG.CHASE_COOLDOWN_MS - Date.now()),
      hunting: (u.wanted || 0) >= CFG.POLICE_HUNT_MIN_WANTED,
      types: [
        { id: "cargo", name: "Konvojjakt", desc: "Jaga en lastbil med kontanter", energy: 18 },
        { id: "rival", name: "Rivaljakt", desc: "Jaga en annan bilist", energy: 20 },
        { id: "police", name: "Fly från polisen", desc: `Kräver wanted ${CFG.POLICE_HUNT_MIN_WANTED}+`, energy: 15 },
      ],
    });
  });

  r.post("/chase/start", (req, res) => {
    const u = loadPlayer(req);
    const blocked = requireFree(u);
    if (blocked) return res.status(400).json({ error: blocked });
    if (activeChases.has(u.id)) return res.status(400).json({ error: "Du är redan i en biljakt!" });
    if (Date.now() - (u.last_chase || 0) < CFG.CHASE_COOLDOWN_MS) {
      return res.status(400).json({ error: "Vänta lite innan nästa biljakt." });
    }
    const car = getCar(u.id);
    if (!car) return res.status(400).json({ error: "Du behöver ett fordon utrustat." });
    const type = String(req.body?.type || "cargo");
    if (type === "police") {
      if ((u.wanted || 0) < CFG.POLICE_HUNT_MIN_WANTED) {
        return res.status(400).json({ error: `Polisen jagar dig först vid wanted ${CFG.POLICE_HUNT_MIN_WANTED}+.` });
      }
      if (u.energy < 15) return res.status(400).json({ error: "Kräver 15 energi." });
      db.prepare("UPDATE users SET energy=energy-15, last_chase=? WHERE id=?").run(Date.now(), u.id);
      const chase = {
        type: "police", title: "Polisjakt", targetName: "Polisen",
        round: 1, maxRounds: 5, distance: 10 + car.speed * 2,
        heat: 20 + Math.floor((u.wanted || 0) * 0.4), goal: 70, maxHeat: 100,
        carId: car.id, carName: car.name, speed: car.speed,
        log: ["Du gasar iväg – blåljusen speglas i backspegeln!"],
      };
      activeChases.set(u.id, chase);
      return res.json({ ok: true, chase });
    }
    if (type === "cargo") {
      if (u.energy < 18) return res.status(400).json({ error: "Kräver 18 energi." });
      db.prepare("UPDATE users SET energy=energy-18, last_chase=? WHERE id=?").run(Date.now(), u.id);
      const chase = {
        type: "cargo", title: "Konvojjakt", targetName: "Pansarkonvoj",
        round: 1, maxRounds: 4, distance: 8 + car.speed,
        heat: 15, goal: 65, maxHeat: 100,
        carId: car.id, carName: car.name, speed: car.speed,
        reward: rollInt(10_000, 40_000 + u.level * 2000),
        log: ["Du får syn på en lastbil med kontanter – jakten är igång!"],
      };
      activeChases.set(u.id, chase);
      return res.json({ ok: true, chase });
    }
    if (type === "rival") {
      const targetId = Number(req.body?.targetId);
      const t = db.prepare("SELECT * FROM users WHERE id=?").get(targetId);
      if (!t || t.id === u.id) return res.status(400).json({ error: "Ogiltigt mål." });
      const tCar = getCar(t.id);
      if (!tCar) return res.status(400).json({ error: "Målet har ingen bil ute." });
      if (u.energy < 20) return res.status(400).json({ error: "Kräver 20 energi." });
      db.prepare("UPDATE users SET energy=energy-20, last_chase=? WHERE id=?").run(Date.now(), u.id);
      const chase = {
        type: "rival", title: "Rivaljakt", targetName: t.alias, targetId: t.id,
        round: 1, maxRounds: 5, distance: 5 + (car.speed - tCar.speed) * 3,
        heat: 10, goal: 70, maxHeat: 100,
        carId: car.id, carName: car.name, speed: car.speed,
        rivalSpeed: tCar.speed,
        log: [`Du jagar ${t.alias} i ${tCar.name}!`],
      };
      activeChases.set(u.id, chase);
      return res.json({ ok: true, chase });
    }
    res.status(400).json({ error: "Okänd jakttyp." });
  });

  r.post("/chase/action", (req, res) => {
    const u = loadPlayer(req);
    const chase = activeChases.get(u.id);
    if (!chase) return res.status(400).json({ error: "Ingen aktiv biljakt." });
    const actionId = String(req.body?.action || "");
    const act = CHASE_ACTIONS[actionId];
    if (!act) return res.status(400).json({ error: "Ogiltig manöver." });

    const speedBonus = chase.speed * 0.8;
    let distGain = randRange(act.dist[0], act.dist[1]) + speedBonus * 0.5;
    let heatGain = randRange(act.heat[0], act.heat[1]);
    if (chase.type === "rival") distGain -= (chase.rivalSpeed || 5) * 0.4;
    if (chase.type === "police") heatGain += 2;

    const crashed = Math.random() < act.crash * (1 - (getCar(u.id)?.escapeBonus || 0) * 0.5);
    let msg = `${act.name}: `;
    if (crashed) {
      distGain *= 0.2;
      heatGain += 15;
      const hurt = Math.floor(maxHealthFor(u.level) * 0.15);
      db.prepare("UPDATE users SET health=MAX(1, health-?) WHERE id=?").run(hurt, u.id);
      msg += `KROCK! Du skadas. (+${Math.round(heatGain)} heat)`;
    } else {
      msg += `+${Math.round(distGain)} avstånd, heat ${heatGain >= 0 ? "+" : ""}${Math.round(heatGain)}`;
    }

    chase.distance = Math.max(0, chase.distance + distGain);
    chase.heat = Math.max(0, Math.min(chase.maxHeat, chase.heat + heatGain));
    chase.round += 1;
    chase.log.push(msg);

    // Avslut?
    let result = null;
    if (chase.heat >= chase.maxHeat) {
      activeChases.delete(u.id);
      if (chase.type === "police" || Math.random() < 0.7) {
        const jailMin = 8 + Math.floor((u.wanted || 0) * 0.3) + Math.floor(Math.random() * 10);
        db.prepare("UPDATE users SET jail_until=?, wanted=MIN(100, wanted+5) WHERE id=?")
          .run(Date.now() + jailMin * 60_000, u.id);
        result = { end: true, win: false, jailed: true, jailMin, msg: "Polisen kör ikapp dig – du grips!" };
      } else {
        const hurt = Math.floor(maxHealthFor(u.level) * 0.25);
        db.prepare("UPDATE users SET wanted=MIN(100, wanted+3) WHERE id=?").run(u.id);
        admitToHospital(u.id, hurt, "Skadad i biljakt", 45, 90);
        result = { end: true, win: false, jailed: false, msg: "Jakten misslyckas – du skadas och backar undan." };
      }
    } else if (chase.distance >= chase.goal) {
      activeChases.delete(u.id);
      if (chase.type === "police") {
        const cut = 10 + (getCar(u.id)?.wantedCut || 0);
        db.prepare("UPDATE users SET wanted=MAX(0, wanted-?), reputation=reputation+3, xp=xp+40 WHERE id=?")
          .run(cut, u.id);
        const n = { ...u, xp: u.xp + 40 };
        addXp(n, 0);
        result = { end: true, win: true, wantedCut: cut, xp: 40, msg: `Du skakade av polisen! Wanted −${cut}` };
      } else if (chase.type === "cargo") {
        const cash = chase.reward || rollInt(8000, 30000);
        db.prepare("UPDATE users SET cash=cash+?, reputation=reputation+5, xp=xp+60, wanted=MIN(100, wanted+4) WHERE id=?")
          .run(cash, u.id);
        const n = { ...u, xp: u.xp + 60, cash: u.cash + cash };
        addXp(n, 0);
        result = { end: true, win: true, cash, xp: 60, msg: `Du kapade konvojen! +${cash} 💵` };
      } else if (chase.type === "rival") {
        const t = db.prepare("SELECT * FROM users WHERE id=?").get(chase.targetId);
        const steal = t ? Math.floor(t.cash * (0.04 + Math.random() * 0.06)) : 0;
        if (steal > 0) {
          db.prepare("UPDATE users SET cash=cash-? WHERE id=? AND cash>=?").run(steal, t.id, steal);
          db.prepare("UPDATE users SET cash=cash+?, reputation=reputation+4, xp=xp+50, wanted=MIN(100, wanted+3) WHERE id=?")
            .run(steal, u.id);
        } else {
          db.prepare("UPDATE users SET reputation=reputation+2, xp=xp+30, wanted=MIN(100, wanted+2) WHERE id=?").run(u.id);
        }
        const n = { ...u, xp: u.xp + 50 };
        addXp(n, 0);
        result = { end: true, win: true, cash: steal, xp: 50, target: chase.targetName, msg: `Du körde ikapp ${chase.targetName} och stal ${steal} 💵!` };
      }
    } else if (chase.round > chase.maxRounds) {
      activeChases.delete(u.id);
      if (chase.type === "police") {
        db.prepare("UPDATE users SET wanted=MIN(100, wanted+2) WHERE id=?").run(u.id);
        result = { end: true, win: false, msg: "Jakten ebbar ut – men polisen har dig fortfarande i sikte." };
      } else {
        result = { end: true, win: false, msg: "Målet försvann i trafiken. Jakten misslyckades." };
      }
    }

    res.json({ ok: true, chase: result?.end ? null : chase, result, logLine: msg });
  });

  r.post("/chase/abort", (req, res) => {
    const u = loadPlayer(req);
    if (!activeChases.has(u.id)) return res.status(400).json({ error: "Ingen aktiv jakt." });
    activeChases.delete(u.id);
    db.prepare("UPDATE users SET wanted=MIN(100, wanted+2) WHERE id=?").run(u.id);
    res.json({ ok: true });
  });

  // ---------- Råna verksamheter ----------
  r.get("/heist", (req, res) => {
    const u = loadPlayer(req);
    const myGang = getGang(u.id);
    const rows = db.prepare(`
      SELECT pi.id, pi.kind, pi.item_id, pi.last_robbed, pi.user_id,
             u.alias, u.level, u.is_bot, u.gang_id, u.styrka, u.forsvar
      FROM player_invest pi
      JOIN users u ON u.id=pi.user_id
      WHERE pi.user_id<>?
      ORDER BY u.level DESC
      LIMIT 40
    `).all(u.id);

    const targets = rows.map((row) => {
      const it = investById[row.item_id];
      if (!it) return null;
      const g = getEquipped(row.user_id);
      const def = defensePower({ level: row.level, forsvar: row.forsvar }, g.dDef);
      const loot = Math.floor(it.cost * 0.08 * (it.heistMult || 1) * (1 + row.level * 0.03));
      const cdLeft = Math.max(0, (row.last_robbed || 0) + 300_000 - Date.now());
      return {
        id: row.id,
        name: it.name,
        kind: row.kind,
        owner: row.alias,
        ownerId: row.user_id,
        level: row.level,
        is_bot: !!row.is_bot,
        def,
        lootEst: loot,
        same_gang: !!(myGang && row.gang_id === myGang.id),
        cooldownLeft: cdLeft,
      };
    }).filter(Boolean);

    res.json({
      targets,
      cooldownLeft: Math.max(0, (u.last_heist || 0) + CFG.HEIST_COOLDOWN_MS - Date.now()),
      energy: 22,
      attack: attackPower(u, getEquipped(u.id).wAtk),
    });
  });

  r.post("/heist", (req, res) => {
    const u = loadPlayer(req);
    const blocked = requireFree(u);
    if (blocked) return res.status(400).json({ error: blocked });
    if (Date.now() - (u.last_heist || 0) < CFG.HEIST_COOLDOWN_MS) {
      return res.status(400).json({ error: "Du måste vänta innan nästa rån." });
    }
    if (u.energy < 22) return res.status(400).json({ error: "Kräver 22 energi." });
    const invId = Number(req.body?.investId);
    const row = db.prepare("SELECT * FROM player_invest WHERE id=?").get(invId);
    if (!row || row.user_id === u.id) return res.status(400).json({ error: "Ogiltig verksamhet." });
    if ((row.last_robbed || 0) + 300_000 > Date.now()) {
      return res.status(400).json({ error: "Verksamheten är nyligen rånad – för mycket larm." });
    }
    const owner = db.prepare("SELECT * FROM users WHERE id=?").get(row.user_id);
    if (!owner) return res.status(400).json({ error: "Ägaren finns inte." });
    const myGang = getGang(u.id);
    if (myGang && owner.gang_id === myGang.id) return res.status(400).json({ error: "Du kan inte råna gängets egna ställen." });

    const it = investById[row.item_id];
    if (!it) return res.status(400).json({ error: "Okänd verksamhet." });

    const gU = getEquipped(u.id), gO = getEquipped(owner.id);
    const atk = attackPower(u, gU.wAtk) * (0.9 + Math.random() * 0.3);
    const def = defensePower(owner, gO.dDef) * (0.9 + Math.random() * 0.35);
    db.prepare("UPDATE users SET energy=energy-22, last_heist=?, stat_heists=COALESCE(stat_heists,0)+1 WHERE id=?").run(Date.now(), u.id);

    if (atk > def) {
      const loot = Math.floor(it.cost * (0.06 + Math.random() * 0.06) * (it.heistMult || 1) * (1 + u.level * 0.02));
      const fromCash = Math.min(owner.cash, loot);
      const rest = loot - fromCash;
      if (fromCash > 0) db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(fromCash, owner.id);
      // Om ägaren saknar kontanter: "skada" verksamheten (fördröj income)
      if (rest > 0) {
        db.prepare("UPDATE player_invest SET last_collect=? WHERE id=?")
          .run(Date.now() + Math.min(it.incomeEvery, 1_800_000), row.id);
      }
      db.prepare("UPDATE player_invest SET last_robbed=? WHERE id=?").run(Date.now(), row.id);
      const { net: netLoot, tax: dictTax } = applyDictatorTax(u.id, loot);
      const xp = 40 + Math.floor(u.level * 3);
      const rep = 6 + Math.floor(it.cost / 80_000);
      db.prepare("UPDATE users SET cash=cash+?, xp=xp+?, reputation=reputation+?, wanted=MIN(100, wanted+?) WHERE id=?")
        .run(netLoot, xp, rep, 5 + Math.floor(it.cost / 100_000), u.id);
      if (myGang && owner.gang_id) recordWarScore(myGang.id, owner.gang_id, 2);
      const n = { ...u, xp: u.xp + xp, cash: u.cash + netLoot, reputation: u.reputation + rep };
      const leveled = addXp(n, 0);
      return res.json({
        ok: true, success: true, business: it.name, owner: owner.alias,
        loot: netLoot, tax: dictTax, xp, rep, leveled,
      });
    }

    // Misslyckande
    const hurt = Math.floor(maxHealthFor(u.level) * 0.2);
    db.prepare("UPDATE users SET health=MAX(1, health-?), wanted=MIN(100, wanted+3) WHERE id=?").run(hurt, u.id);
    let jailed = false;
    if (Math.random() < 0.25 + (u.wanted || 0) * 0.004) {
      db.prepare("UPDATE users SET jail_until=? WHERE id=?").run(Date.now() + 12 * 60_000, u.id);
      jailed = true;
    } else {
      admitToHospital(u.id, 0, "Skadad i skottlossning", 35, 75);
    }
    res.json({ ok: true, success: false, business: it.name, owner: owner.alias, jailed });
  });

  // ---------- Uppdrag ----------
  r.get("/quests", (req, res) => {
    const u = loadPlayer(req);
    ensureQuests(u.id);
    const rows = db.prepare("SELECT * FROM quests WHERE user_id=? AND day_key=?").all(u.id, dayKey());
    const quests = rows.map((row) => {
      const def = questById[row.quest_id];
      return {
        id: row.id,
        questId: row.quest_id,
        name: def?.name || row.quest_id,
        progress: row.progress,
        target: row.target,
        completed: !!row.completed,
        claimed: !!row.claimed,
        rewardCash: def?.rewardCash || 0,
        rewardXp: def?.rewardXp || 0,
        rewardRep: def?.rewardRep || 0,
      };
    });
    res.json({ quests, day: dayKey() });
  });

  r.post("/quests/claim", (req, res) => {
    const u = loadPlayer(req);
    const qid = Number(req.body?.id);
    const row = db.prepare("SELECT * FROM quests WHERE id=? AND user_id=?").get(qid, u.id);
    if (!row) return res.status(400).json({ error: "Uppdraget finns inte." });
    if (!row.completed) return res.status(400).json({ error: "Uppdraget är inte klart." });
    if (row.claimed) return res.status(400).json({ error: "Belöningen är redan hämtad." });
    const def = questById[row.quest_id];
    if (!def) return res.status(400).json({ error: "Okänt uppdrag." });
    db.prepare("UPDATE quests SET claimed=1 WHERE id=?").run(row.id);
    db.prepare("UPDATE users SET cash=cash+?, xp=xp+?, reputation=reputation+? WHERE id=?")
      .run(def.rewardCash, def.rewardXp, def.rewardRep, u.id);
    const n = { ...u, cash: u.cash + def.rewardCash, xp: u.xp + def.rewardXp, reputation: u.reputation + def.rewardRep };
    const leveled = addXp(n, 0);
    res.json({ ok: true, cash: def.rewardCash, xp: def.rewardXp, rep: def.rewardRep, leveled });
  });

  // ---------- Gäng ----------
  r.get("/gang", (req, res) => {
    db.exec(`CREATE TABLE IF NOT EXISTS gang_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gang_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE(gang_id, user_id)
    )`);
    const u = loadPlayer(req);
    const mine = getGang(u.id);
    const gangs = db.prepare("SELECT g.*, (SELECT COUNT(*) FROM gang_members m WHERE m.gang_id=g.id) AS members FROM gangs g ORDER BY treasury DESC").all();
    let members = [], war = null;
    if (mine) {
      members = db.prepare(`
        SELECT u.id, u.alias, u.level, u.reputation, m.role
        FROM gang_members m JOIN users u ON u.id=m.user_id
        WHERE m.gang_id=? ORDER BY CASE m.role WHEN 'leader' THEN 0 WHEN 'officer' THEN 1 ELSE 2 END, u.level DESC
      `).all(mine.id);
      war = db.prepare("SELECT * FROM gang_wars WHERE active=1 AND (gang_a=? OR gang_b=?)").get(mine.id, mine.id);
      if (war) {
        const a = db.prepare("SELECT name, tag FROM gangs WHERE id=?").get(war.gang_a);
        const b = db.prepare("SELECT name, tag FROM gangs WHERE id=?").get(war.gang_b);
        war = { ...war, name_a: a?.name, tag_a: a?.tag, name_b: b?.name, tag_b: b?.tag };
      }
    }
    res.json({
      mine: mine ? { id: mine.id, name: mine.name, tag: mine.tag, role: mine.role, treasury: mine.treasury, leader_id: mine.leader_id } : null,
      members,
      gangs: gangs.map((g) => ({ id: g.id, name: g.name, tag: g.tag, treasury: g.treasury, members: g.members })),
      war,
      wars: db.prepare(`
        SELECT w.*, ga.name AS name_a, ga.tag AS tag_a, gb.name AS name_b, gb.tag AS tag_b
        FROM gang_wars w
        JOIN gangs ga ON ga.id=w.gang_a JOIN gangs gb ON gb.id=w.gang_b
        WHERE w.active=1 ORDER BY w.ends_at ASC
      `).all(),
      declareEnergy: CFG.WAR_DECLARE_ENERGY,
      warDurationMs: CFG.WAR_DURATION_MS,
      createCost: CFG.GANG_CREATE_COST,
      raidCooldownLeft: Math.max(0, (u.last_gang_raid || 0) + CFG.GANG_RAID_COOLDOWN_MS - Date.now()),
      raidEnergy: 30,
    });
  });

  r.post("/gang", (req, res) => {
    const u = loadPlayer(req);
    const action = req.body?.action;

    if (action === "create") {
      if (getGang(u.id)) return res.status(400).json({ error: "Du är redan i ett gäng." });
      const name = String(req.body?.name || "").trim();
      const tag = String(req.body?.tag || "").trim().toUpperCase();
      if (name.length < 3 || name.length > 24) return res.status(400).json({ error: "Gängnamn: 3–24 tecken." });
      if (!/^[A-Z0-9]{2,5}$/.test(tag)) return res.status(400).json({ error: "Tagg: 2–5 tecken A-Z/0-9." });
      if (u.cash < CFG.GANG_CREATE_COST) return res.status(400).json({ error: "För lite pengar." });
      if (db.prepare("SELECT id FROM gangs WHERE name=? OR tag=?").get(name, tag)) {
        return res.status(400).json({ error: "Namn eller tagg upptaget." });
      }
      const now = Date.now();
      db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(CFG.GANG_CREATE_COST, u.id);
      const info = db.prepare("INSERT INTO gangs (name,tag,leader_id,treasury,created_at) VALUES (?,?,?,0,?)")
        .run(name, tag, u.id, now);
      db.prepare("INSERT INTO gang_members (gang_id,user_id,role,joined_at) VALUES (?,?,?,?)")
        .run(info.lastInsertRowid, u.id, "leader", now);
      db.prepare("UPDATE users SET gang_id=? WHERE id=?").run(info.lastInsertRowid, u.id);
      return res.json({ ok: true, created: name });
    }

    if (action === "join") {
      if (getGang(u.id)) return res.status(400).json({ error: "Du är redan i ett gäng." });
      const gangId = Number(req.body?.gangId);
      const g = db.prepare("SELECT * FROM gangs WHERE id=?").get(gangId);
      if (!g) return res.status(400).json({ error: "Gänget finns inte." });
      if ((g.treasury || 0) <= 100_000) return res.status(400).json({ error: "Gänget måste ha mer än 100 000 kr i gängkassan." });
      db.prepare("INSERT OR IGNORE INTO gang_applications (gang_id, user_id, created_at) VALUES (?,?,?)")
        .run(gangId, u.id, Date.now());
      return res.json({ ok: true, applied: g.name });
    }
    if (action === "approve" || action === "reject") {
      const myGang = getGang(u.id);
      if (!myGang || myGang.role !== "Ledare") return res.status(400).json({ error: "Bara gängledaren kan granska ansökningar." });
      const app = db.prepare("SELECT * FROM gang_applications WHERE id=? AND gang_id=?").get(Number(req.body?.appId), myGang.id);
      if (!app) return res.status(400).json({ error: "Ansökan hittades inte." });
      db.prepare("DELETE FROM gang_applications WHERE id=?").run(app.id);
      if (action === "approve") {
        if ((myGang.treasury || 0) < 100_000) return res.status(400).json({ error: "Gängkassan måste ha minst 100 000 kr." });
        db.prepare("UPDATE gangs SET treasury=treasury-100000 WHERE id=?").run(myGang.id);
        db.prepare("INSERT OR IGNORE INTO gang_members (gang_id,user_id,role,joined_at) VALUES (?,?,?,?)")
          .run(myGang.id, app.user_id, "member", Date.now());
        db.prepare("UPDATE users SET gang_id=?, cash=cash+100000 WHERE id=?").run(myGang.id, app.user_id);
      }
      return res.json({ ok: true, approved: action === "approve" });
    }

    if (action === "leave") {
      const mine = getGang(u.id);
      if (!mine) return res.status(400).json({ error: "Du är inte i ett gäng." });
      if (mine.role === "leader") {
        const others = db.prepare("SELECT user_id FROM gang_members WHERE gang_id=? AND user_id<>?").all(mine.id, u.id);
        if (others.length > 0) return res.status(400).json({ error: "Ledaren måste överlåta eller upplösa gänget först." });
        db.prepare("DELETE FROM gang_members WHERE gang_id=?").run(mine.id);
        db.prepare("DELETE FROM gangs WHERE id=?").run(mine.id);
        db.prepare("UPDATE territories SET owner_gang_id=0 WHERE owner_gang_id=?").run(mine.id);
        db.prepare("UPDATE users SET gang_id=0 WHERE id=?").run(u.id);
        return res.json({ ok: true, left: true, dissolved: true });
      }
      db.prepare("DELETE FROM gang_members WHERE user_id=?").run(u.id);
      db.prepare("UPDATE users SET gang_id=0 WHERE id=?").run(u.id);
      return res.json({ ok: true, left: true });
    }

    if (action === "deposit") {
      const mine = getGang(u.id);
      if (!mine) return res.status(400).json({ error: "Du är inte i ett gäng." });
      const amt = Math.floor(Number(req.body?.amount) || 0);
      if (amt <= 0) return res.status(400).json({ error: "Ogiltigt belopp." });
      if (u.cash < amt) return res.status(400).json({ error: "För lite pengar." });
      db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(amt, u.id);
      db.prepare("UPDATE gangs SET treasury=treasury+? WHERE id=?").run(amt, mine.id);
      return res.json({ ok: true, deposited: amt });
    }

    if (action === "withdraw") {
      const mine = getGang(u.id);
      if (!mine || (mine.role !== "leader" && mine.role !== "officer")) {
        return res.status(400).json({ error: "Bara ledare/officer kan ta ut." });
      }
      const amt = Math.floor(Number(req.body?.amount) || 0);
      if (amt <= 0) return res.status(400).json({ error: "Ogiltigt belopp." });
      if (mine.treasury < amt) return res.status(400).json({ error: "För lite i kassan." });
      db.prepare("UPDATE gangs SET treasury=treasury-? WHERE id=?").run(amt, mine.id);
      db.prepare("UPDATE users SET cash=cash+? WHERE id=?").run(amt, u.id);
      return res.json({ ok: true, withdrawn: amt });
    }

    if (action === "recruit") {
      const myGang = getGang(u.id);
      if (!myGang) return res.status(400).json({ error: "Du är inte med i ett gäng." });
      const bribe = 50_000;
      if (u.cash < bribe) return res.status(400).json({ error: `För lite kontanter (mutan kostar ${bribe} kr).` });
      const candidate = db.prepare("SELECT id, alias FROM users WHERE is_bot=1 AND (gang_id IS NULL OR gang_id=0) ORDER BY RANDOM() LIMIT 1").get();
      if (!candidate) return res.status(400).json({ error: "Inga lediga rekryter finns i staden just nu." });
      db.prepare("UPDATE users SET cash=cash-?, gang_id=? WHERE id=?").run(bribe, myGang.id, u.id);
      db.prepare("UPDATE users SET gang_id=? WHERE id=?").run(myGang.id, candidate.id);
      db.prepare("INSERT OR IGNORE INTO gang_members (gang_id, user_id, role, joined_at) VALUES (?, ?, 'Medlem', ?)").run(myGang.id, candidate.id, Date.now());
      return res.json({ ok: true, alias: candidate.alias, bribe });
    }
    if (action === "cancel_war") {
      const myGang = getGang(u.id);
      if (!myGang) return res.status(400).json({ error: "Du är inte med i ett gäng." });
      if (myGang.role !== "Ledare") return res.status(400).json({ error: "Bara gängledaren kan avbryta ett krig." });
      const w = db.prepare("SELECT * FROM gang_wars WHERE status='active' AND (attacker_id=? OR defender_id=?)").get(myGang.id, myGang.id);
      if (!w) return res.status(400).json({ error: "Inget aktivt gängkrig att avbryta." });
      db.prepare("UPDATE gang_wars SET status='ended', ends_at=? WHERE id=?").run(Date.now(), w.id);
      return res.json({ ok: true });
    }
    if (action === "war") {
      const mine = getGang(u.id);
      if (!mine || mine.role !== "leader") return res.status(400).json({ error: "Bara ledaren kan starta krig." });
      const blocked = requireFree(u);
      if (blocked) return res.status(400).json({ error: blocked });
      if (u.energy < CFG.WAR_DECLARE_ENERGY) return res.status(400).json({ error: `Krigsdeklaration kräver ${CFG.WAR_DECLARE_ENERGY} energi.` });
      const targetId = Number(req.body?.gangId);
      if (targetId === mine.id) return res.status(400).json({ error: "Du kan inte kriga mot dig själv." });
      const target = db.prepare("SELECT * FROM gangs WHERE id=?").get(targetId);
      if (!target) return res.status(400).json({ error: "Målet finns inte." });
      if (activeWarBetween(mine.id, targetId)) return res.status(400).json({ error: "Krig pågår redan." });
      const existing = db.prepare("SELECT id FROM gang_wars WHERE active=1 AND (gang_a=? OR gang_b=?)").get(mine.id, mine.id);
      if (existing) return res.status(400).json({ error: "Ditt gäng är redan i krig." });
      const war = startWar(mine.id, targetId);
      if (!war) return res.status(400).json({ error: "Krig kunde inte startas just nu." });
      db.prepare("UPDATE users SET energy=energy-? WHERE id=?").run(CFG.WAR_DECLARE_ENERGY, u.id);
      db.prepare("INSERT INTO chat (user_id,alias,msg,created_at) VALUES (?,?,?,?)")
        .run(u.id, "STADEN", `⚔️ [${mine.tag}] ${mine.name} har förklarat GÄNGKRIG mot [${target.tag}] ${target.name}!`, Date.now());
      return res.json({ ok: true, war: target.name, ends_at: war.ends_at });
    }

    // Storma ett rivalgäng – stjäl från kassan, skadar medlemmar
    if (action === "raid") {
      const mine = getGang(u.id);
      if (!mine) return res.status(400).json({ error: "Du måste vara i ett gäng." });
      const blocked = requireFree(u);
      if (blocked) return res.status(400).json({ error: blocked });
      if (Date.now() - (u.last_gang_raid || 0) < CFG.GANG_RAID_COOLDOWN_MS) {
        return res.status(400).json({ error: "Gänget behöver samla sig innan nästa raid." });
      }
      if (u.energy < 30) return res.status(400).json({ error: "Raid kräver 30 energi." });
      const targetId = Number(req.body?.gangId);
      if (!targetId || targetId === mine.id) return res.status(400).json({ error: "Ogiltigt mål." });
      const target = db.prepare("SELECT * FROM gangs WHERE id=?").get(targetId);
      if (!target) return res.status(400).json({ error: "Gänget finns inte." });

      const myMembers = db.prepare(`
        SELECT u.* FROM gang_members m JOIN users u ON u.id=m.user_id WHERE m.gang_id=?
      `).all(mine.id);
      const theirMembers = db.prepare(`
        SELECT u.* FROM gang_members m JOIN users u ON u.id=m.user_id WHERE m.gang_id=?
      `).all(targetId);
      if (theirMembers.length === 0) return res.status(400).json({ error: "Målet har inga medlemmar." });

      let atkPower = 0, defPower = 0;
      for (const m of myMembers) {
        const g = getEquipped(m.id);
        atkPower += attackPower(m, g.wAtk);
      }
      for (const m of theirMembers) {
        const g = getEquipped(m.id);
        defPower += defensePower(m, g.dDef);
      }
      // Ledaren som startar raid ger extra boost
      atkPower *= 1.15;
      atkPower *= 0.85 + Math.random() * 0.3;
      defPower *= 0.85 + Math.random() * 0.3;

      db.prepare("UPDATE users SET energy=energy-30, last_gang_raid=?, wanted=MIN(100, wanted+6) WHERE id=?")
        .run(Date.now(), u.id);

      const win = atkPower > defPower;

      // Auto-starta krig om inget pågår – innan poäng räknas
      if (!activeWarBetween(mine.id, targetId)) startWar(mine.id, targetId);
      recordWarScore(mine.id, targetId, win ? 5 : 1);

      if (win) {
        const stealPct = 0.08 + Math.random() * 0.10;
        const steal = Math.floor(target.treasury * stealPct);
        if (steal > 0) {
          db.prepare("UPDATE gangs SET treasury=treasury-? WHERE id=?").run(steal, targetId);
          db.prepare("UPDATE gangs SET treasury=treasury+? WHERE id=?").run(steal, mine.id);
        }
        // Skada 1–2 fiender
        const shuffled = [...theirMembers].sort(() => Math.random() - 0.5).slice(0, 1 + Math.floor(Math.random() * 2));
        for (const vic of shuffled) {
          admitToHospital(vic.id, 0, "Skadad i gängraid", 50, 95);
        }
        const xp = 80 + Math.floor(u.level * 5);
        const rep = 12;
        db.prepare("UPDATE users SET xp=xp+?, reputation=reputation+?, cash=cash+? WHERE id=?")
          .run(xp, rep, Math.floor(steal * 0.25), u.id);
        const n = { ...u, xp: u.xp + xp };
        addXp(n, 0);
        return res.json({
          ok: true, win: true, target: target.name, steal,
          bonus: Math.floor(steal * 0.25), injured: shuffled.map((x) => x.alias), xp, rep,
        });
      }

      const hurt = Math.floor(maxHealthFor(u.level) * 0.3);
      admitToHospital(u.id, hurt, "Skadad i gängraid", 45, 90);
      return res.json({ ok: true, win: false, target: target.name });
    }

    res.status(400).json({ error: "Ogiltig åtgärd." });
  });

  // ---------- Bomber ----------
  const bombView = (b) => ({
    id: b.id,
    bombId: b.bomb_id,
    bombName: bombById[b.bomb_id]?.name || b.bomb_id,
    targetType: b.target_type,
    targetId: b.target_id,
    targetName: b.target_name,
    planterAlias: b.planter_alias,
    plantedAt: b.planted_at,
    detonatesAt: b.detonates_at,
    secondsLeft: Math.max(0, Math.ceil((b.detonates_at - Date.now()) / 1000)),
  });

  r.get("/bombs", (req, res) => {
    const u = loadPlayer(req);
    const myGang = getGang(u.id);
    const inventory = getBombInventory(u.id);
    const players = db.prepare("SELECT id,alias,level,is_bot,gang_id FROM users WHERE id<>? ORDER BY level DESC").all(u.id)
      .filter((t) => !(myGang && t.gang_id === myGang.id))
      .map((t) => {
        const g = t.gang_id ? db.prepare("SELECT tag FROM gangs WHERE id=?").get(t.gang_id) : null;
        return { id: t.id, alias: t.alias, level: t.level, is_bot: !!t.is_bot, gangTag: g?.tag || null };
      });
    const businesses = db.prepare(`
      SELECT pi.id, pi.item_id, u.alias AS owner, u.gang_id, u.is_bot
      FROM player_invest pi JOIN users u ON u.id=pi.user_id WHERE pi.user_id<>?
      ORDER BY pi.id DESC LIMIT 60
    `).all(u.id)
      .filter((b) => !(myGang && b.gang_id === myGang.id))
      .map((b) => ({ id: b.id, name: investById[b.item_id]?.name || b.item_id, owner: b.owner, is_bot: !!b.is_bot }));
    const territories = db.prepare("SELECT * FROM territories").all().map((row) => {
      const def = territoryById[row.id];
      const owner = row.owner_gang_id ? db.prepare("SELECT id,name,tag FROM gangs WHERE id=?").get(row.owner_gang_id) : null;
      return { id: row.id, name: def?.name || row.id, owner, mine: !!(myGang && row.owner_gang_id === myGang.id) };
    });
    const gangs = myGang
      ? db.prepare("SELECT id,name,tag,treasury FROM gangs WHERE id<>?").all(myGang.id)
      : [];
    const mine = db.prepare("SELECT * FROM bombs WHERE planter_id=? AND detonated=0 AND defused=0 ORDER BY detonates_at ASC").all(u.id).map(bombView);
    const threats = bombThreatRows(u.id, u.gang_id || 0).map(bombView);
    const history = db.prepare(`
      SELECT * FROM bombs WHERE planter_id=? AND (detonated=1 OR defused=1)
      ORDER BY resolved_at DESC LIMIT 10
    `).all(u.id).map((b) => ({ ...bombView(b), status: b.detonated ? "detonerade" : "säkrades", resolvedAt: b.resolved_at }));
    res.json({
      catalog: BOMBS.map((b) => ({ ...b, owned: inventory[b.id] || 0 })),
      inventory,
      players, businesses, territories, gangs,
      mine, threats, history,
      maxActive: CFG.BOMB_MAX_ACTIVE,
      myGang: myGang ? { id: myGang.id, name: myGang.name, role: myGang.role } : null,
    });
  });

  r.post("/bombs/buy", (req, res) => {
    const u = loadPlayer(req);
    const def = bombById[String(req.body?.bombId || "")];
    if (!def) return res.status(400).json({ error: "Okänd bomb." });
    if (u.level < def.minLevel) return res.status(400).json({ error: `Kräver nivå ${def.minLevel}.` });
    if (isJailed(u)) return res.status(400).json({ error: "Du kan inte handla från fängelset!" });
    if (u.cash < def.cost) return res.status(400).json({ error: "För lite pengar." });
    db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(def.cost, u.id);
    db.prepare(`INSERT INTO player_bombs (user_id,bomb_id,count) VALUES (?,?,1)
      ON CONFLICT(user_id,bomb_id) DO UPDATE SET count=count+1`).run(u.id, def.id);
    res.json({ ok: true, item: def.name, owned: getBombInventory(u.id)[def.id] });
  });

  r.post("/bombs/plant", (req, res) => {
    const u = loadPlayer(req);
    const blocked = requireFree(u);
    if (blocked) return res.status(400).json({ error: blocked });
    const def = bombById[String(req.body?.bombId || "")];
    if (!def) return res.status(400).json({ error: "Välj en bombtyp du äger." });
    if (u.level < def.minLevel) return res.status(400).json({ error: `Kräver nivå ${def.minLevel}.` });
    if (u.energy < def.energy) return res.status(400).json({ error: `För lite energi (kräver ${def.energy}⚡).` });
    if ((getBombInventory(u.id)[def.id] || 0) < 1) return res.status(400).json({ error: `Du äger ingen ${def.name} – köp en först.` });
    const activeMine = db.prepare("SELECT COUNT(*) AS c FROM bombs WHERE planter_id=? AND detonated=0 AND defused=0").get(u.id).c;
    if (activeMine >= CFG.BOMB_MAX_ACTIVE) return res.status(400).json({ error: `Du har redan ${CFG.BOMB_MAX_ACTIVE} bomber ute samtidigt.` });

    const targetType = String(req.body?.targetType || "");
    const myGang = getGang(u.id);
    let targetId = "", targetName = "";
    if (targetType === "player") {
      const t = db.prepare("SELECT * FROM users WHERE id=?").get(Number(req.body?.targetId));
      if (!t || t.id === u.id) return res.status(400).json({ error: "Ogiltigt mål." });
      if (myGang && t.gang_id === myGang.id) return res.status(400).json({ error: "Du kan inte bomba egna gängmedlemmar." });
      targetId = String(t.id); targetName = t.alias;
    } else if (targetType === "business") {
      const inv = db.prepare("SELECT * FROM player_invest WHERE id=?").get(Number(req.body?.targetId));
      if (!inv || inv.user_id === u.id) return res.status(400).json({ error: "Ogiltig verksamhet." });
      const owner = db.prepare("SELECT * FROM users WHERE id=?").get(inv.user_id);
      if (!owner) return res.status(400).json({ error: "Ägaren finns inte." });
      if (myGang && owner.gang_id === myGang.id) return res.status(400).json({ error: "Du kan inte bomba gängets egna ställen." });
      targetId = String(inv.id);
      targetName = `${investById[inv.item_id]?.name || inv.item_id} (${owner.alias})`;
    } else if (targetType === "territory") {
      const tid = String(req.body?.targetId || "");
      const row = db.prepare("SELECT * FROM territories WHERE id=?").get(tid);
      const tdef = territoryById[tid];
      if (!row || !tdef) return res.status(400).json({ error: "Okänt territorium." });
      if (!row.owner_gang_id) return res.status(400).json({ error: "Territoriet ägs av ingen – inget att spränga." });
      if (myGang && row.owner_gang_id === myGang.id) return res.status(400).json({ error: "Det är ert eget territorium." });
      if (!myGang || !activeWarBetween(myGang.id, row.owner_gang_id)) {
        return res.status(400).json({ error: "Territoriebomb kräver aktivt gängkrig mot ägaren. Förklara krig först!" });
      }
      targetId = tid; targetName = tdef.name;
    } else if (targetType === "gang") {
      const gid = Number(req.body?.targetId);
      const g = db.prepare("SELECT * FROM gangs WHERE id=?").get(gid);
      if (!g) return res.status(400).json({ error: "Gänget finns inte." });
      if (!myGang || gid === myGang.id) return res.status(400).json({ error: "Ogiltigt mål." });
      if (!activeWarBetween(myGang.id, gid)) {
        return res.status(400).json({ error: "Bomb mot gänghögkvarter kräver aktivt gängkrig. Förklara krig först!" });
      }
      targetId = String(g.id); targetName = `[${g.tag}] ${g.name}`;
    } else {
      return res.status(400).json({ error: "Välj ett mål (spelare, verksamhet, territorium eller gäng)." });
    }

    const dup = db.prepare("SELECT id FROM bombs WHERE planter_id=? AND target_type=? AND target_id=? AND detonated=0 AND defused=0")
      .get(u.id, targetType, targetId);
    if (dup) return res.status(400).json({ error: "Du har redan en aktiv bomb på det målet." });

    const now = Date.now();
    db.prepare("UPDATE player_bombs SET count=count-1 WHERE user_id=? AND bomb_id=?").run(u.id, def.id);
    db.prepare("UPDATE users SET energy=energy-?, wanted=MIN(100, wanted+?), last_bomb=?, stat_bombs=COALESCE(stat_bombs,0)+1 WHERE id=?")
      .run(def.energy, def.wantedPlant, now, u.id);
    const info = db.prepare("INSERT INTO bombs (planter_id,planter_alias,bomb_id,target_type,target_id,target_name,planted_at,detonates_at) VALUES (?,?,?,?,?,?,?,?)")
      .run(u.id, u.alias, def.id, targetType, targetId, targetName, now, now + def.fuseMs);
    bumpQuest(u.id, "bombs", 1);
    res.json({
      ok: true, bombId: info.lastInsertRowid, bombName: def.name, targetName,
      detonatesAt: now + def.fuseMs, fuseMs: def.fuseMs,
    });
  });

  r.post("/bombs/remove", (req, res) => {
    const u = loadPlayer(req);
    const id = Number(req.body?.id);
    const b = db.prepare("SELECT * FROM bombs WHERE id=?").get(id);
    if (!b || b.planter_id !== u.id || b.detonated || b.defused) return res.status(400).json({ error: "Bomben finns inte eller är redan borta." });
    if (u.energy < 5) return res.status(400).json({ error: "Kräver 5 energi för att säkra bomben." });
    db.prepare("UPDATE users SET energy=energy-5 WHERE id=?").run(u.id);
    db.prepare("UPDATE bombs SET defused=1, resolved_at=? WHERE id=?").run(Date.now(), b.id);
    res.json({ ok: true, removed: bombById[b.bomb_id]?.name || b.bomb_id });
  });

  r.post("/bombs/defuse", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u)) return res.status(400).json({ error: "Du kan inte desarmera bomber från fängelset!" });
    const id = Number(req.body?.id);
    const b = db.prepare("SELECT * FROM bombs WHERE id=?").get(id);
    if (!b || b.detonated || b.defused) return res.status(400).json({ error: "Bomben finns inte eller är redan borta." });
    const myGang = getGang(u.id);
    const threats = bombThreatRows(u.id, u.gang_id || 0);
    if (!threats.some((x) => x.id === b.id)) return res.status(400).json({ error: "Den bomben hotar inte dig." });
    if ((b.target_type === "gang" || b.target_type === "territory") && (!myGang || (myGang.role !== "leader" && myGang.role !== "officer"))) {
      return res.status(400).json({ error: "Bara ledare/officer kan desarmera bomber mot gänget/territoriet." });
    }
    const chance = Math.min(0.8, 0.5 + u.level * 0.02);
    if (Math.random() < chance) {
      db.prepare("UPDATE bombs SET defused=1, resolved_at=? WHERE id=?").run(Date.now(), b.id);
      db.prepare("UPDATE users SET xp=xp+25, reputation=reputation+4 WHERE id=?").run(u.id);
      addXp({ ...u, xp: u.xp + 25 }, 0);
      return res.json({ ok: true, success: true, bombName: bombById[b.bomb_id]?.name || b.bomb_id });
    }
    const boom = detonateBomb(b);
    return res.json({ ok: true, success: false, exploded: true, msg: boom?.msg || "Bomben exploderade!" });
  });

  // ---------- Territorier ----------
  db.exec(`CREATE TABLE IF NOT EXISTS restaurants (
    id TEXT PRIMARY KEY,
    owner_user_id INTEGER DEFAULT 0,
    security_gang_id INTEGER DEFAULT 0,
    last_collect INTEGER DEFAULT 0
  )`);
  for (const rst of RESTAURANTS) {
    db.prepare("INSERT OR IGNORE INTO restaurants (id, owner_user_id, security_gang_id, last_collect) VALUES (?,0,0,?)")
      .run(rst.id, Date.now());
  }
  for (const inv of db.prepare("SELECT * FROM player_invest WHERE item_id IN ('bordell', 'kasino')").all()) {
    const newId = `${inv.item_id}_${inv.id}`;
    db.prepare("INSERT OR IGNORE INTO restaurants (id, owner_user_id, security_gang_id, last_collect) VALUES (?,?,0,?)")
      .run(newId, inv.user_id, inv.last_collect || Date.now());
    db.prepare("DELETE FROM player_invest WHERE id=?").run(inv.id);
  }

  r.get("/restaurants", (req, res) => {
    const u = loadPlayer(req);
    const myGang = getGang(u.id);
    const rows = db.prepare("SELECT * FROM restaurants").all().map((row) => {
      const def = RESTAURANTS.find((x) => x.id === row.id) || (
        row.id.startsWith("bordell_") ? { name: `Bordell Sammet #${row.id.split("_")[1]}`, cost: 25_000, income: 6_000, rep: 0 } :
        row.id.startsWith("kasino_") ? { name: `Kasino Bellagio #${row.id.split("_")[1]}`, cost: 180_000, income: 65_000, rep: 28 } :
        { name: row.id, cost: 50000, income: 5000, rep: 0 }
      );
      const owner = row.owner_user_id ? db.prepare("SELECT id, alias FROM users WHERE id=?").get(row.owner_user_id) : null;
      const gang = row.security_gang_id ? db.prepare("SELECT id, name, tag FROM gangs WHERE id=?").get(row.security_gang_id) : null;
      return { ...def, ...row, owner, securityGang: gang };
    });
    res.json({ restaurants: rows, myGang, cash: u.cash, reputation: u.reputation });
  });

  r.post("/restaurants/buy", (req, res) => {
    const u = loadPlayer(req);
    const id = req.body?.id;
    const def = RESTAURANTS.find((x) => x.id === id);
    if (!def) return res.status(400).json({ error: "Restaurang finns inte." });
    const row = db.prepare("SELECT * FROM restaurants WHERE id=?").get(id);
    if (row.owner_user_id && row.owner_user_id !== 0) return res.status(400).json({ error: "Restaurangen ägs redan av någon." });
    if (u.reputation < def.rep) return res.status(400).json({ error: `Kräver ${def.rep}⭐ rykte.` });
    if (u.cash < def.cost) return res.status(400).json({ error: "För lite kontanter." });
    db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(def.cost, u.id);
    db.prepare("UPDATE restaurants SET owner_user_id=?, last_collect=? WHERE id=?").run(u.id, Date.now(), id);
    res.json({ ok: true, name: def.name });
  });

  r.post("/restaurants/collect", (req, res) => {
    const u = loadPlayer(req);
    const id = req.body?.id;
    const def = RESTAURANTS.find((x) => x.id === id);
    const row = db.prepare("SELECT * FROM restaurants WHERE id=?").get(id);
    if (!def || !row || row.owner_user_id !== u.id) return res.status(400).json({ error: "Du äger inte denna restaurang." });
    const hours = Math.floor((Date.now() - (row.last_collect || Date.now())) / 3_600_000);
    if (hours < 1) return res.status(400).json({ error: "Ingen intäkt att hämta ännu (vänta minst 1h)." });
    const gross = def.income * Math.min(24, hours);
    const cut = row.security_gang_id ? Math.floor(gross * 0.2) : 0;
    const net = gross - cut;
    db.prepare("UPDATE users SET cash=cash+? WHERE id=?").run(net, u.id);
    if (cut > 0) db.prepare("UPDATE gangs SET treasury=treasury+? WHERE id=?").run(cut, row.security_gang_id);
    db.prepare("UPDATE restaurants SET last_collect=? WHERE id=?").run(Date.now(), id);
    res.json({ ok: true, net, cut });
  });

  r.post("/restaurants/rob", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u)) return res.status(400).json({ error: "Du sitter i fängelse!" });
    if (isInjured(u)) return res.status(400).json({ error: "Du är skadad." });
    if (u.energy < 20) return res.status(400).json({ error: "För lite energi (kräver 20⚡)." });
    const id = req.body?.id;
    const def = RESTAURANTS.find((x) => x.id === id);
    const row = db.prepare("SELECT * FROM restaurants WHERE id=?").get(id);
    if (!def || !row) return res.status(400).json({ error: "Restaurang finns inte." });
    const gU = getEquipped(u.id);
    const secBonus = row.security_gang_id ? 1.35 : 1.0;
    const win = attackPower(u, gU.wAtk) * (0.85 + Math.random() * 0.3) > (35 + def.rep * 0.8) * secBonus;
    db.prepare("UPDATE users SET energy=energy-20 WHERE id=?").run(u.id);
    if (win) {
      const steal = Math.floor(5000 + Math.random() * 20000);
      db.prepare("UPDATE users SET cash=cash+?, xp=xp+25, reputation=reputation+4, wanted=MIN(100, wanted+3) WHERE id=?").run(steal, u.id);
      const leveled = addXp(loadPlayer(req), 0);
      return res.json({ win: true, name: def.name, steal, leveled });
    } else {
      const nh = Math.max(1, u.health - 15);
      db.prepare("UPDATE users SET health=?, wanted=MIN(100, wanted+2) WHERE id=?").run(nh, u.id);
      if (nh <= maxHealthFor(u.level) * 0.4 || Math.random() < 0.45) {
        admitToHospital(u.id, 0, "Skadad i skottlossning", 40, 85);
      }
      return res.json({ win: false, name: def.name, dmg: 15 });
    }
  });

  r.post("/restaurants/extort", (req, res) => {
    const u = loadPlayer(req);
    const myGang = getGang(u.id);
    if (!myGang) return res.status(400).json({ error: "Du måste vara med i ett gäng för att ta över dörren." });
    if (isJailed(u) || isInjured(u)) return res.status(400).json({ error: "Du kan inte agera just nu." });
    if (u.energy < 25) return res.status(400).json({ error: "För lite energi (kräver 25⚡)." });
    const id = req.body?.id;
    const def = RESTAURANTS.find((x) => x.id === id);
    const row = db.prepare("SELECT * FROM restaurants WHERE id=?").get(id);
    if (!def || !row) return res.status(400).json({ error: "Restaurang finns inte." });
    if (row.security_gang_id === myGang.id) return res.status(400).json({ error: "Ditt gäng sköter redan dörren här." });
    db.prepare("UPDATE users SET energy=energy-25, xp=xp+30, reputation=reputation+5, wanted=MIN(100, wanted+4) WHERE id=?").run(u.id);
    db.prepare("UPDATE restaurants SET security_gang_id=? WHERE id=?").run(myGang.id, id);
    db.prepare("UPDATE gangs SET treasury=treasury+5000 WHERE id=?").run(myGang.id);
    const leveled = addXp(loadPlayer(req), 0);
    res.json({ ok: true, name: def.name, gang: myGang.name, leveled });
  });

  r.post("/restaurants/takeover", (req, res) => {
    const u = loadPlayer(req);
    const myGang = getGang(u.id);
    if (!myGang) return res.status(400).json({ error: "Du måste vara med i ett gäng." });
    if (isJailed(u) || isInjured(u)) return res.status(400).json({ error: "Du kan inte agera just nu." });
    if (u.energy < 35) return res.status(400).json({ error: "För lite energi (kräver 35⚡)." });
    const id = req.body?.id;
    const def = RESTAURANTS.find((x) => x.id === id);
    const row = db.prepare("SELECT * FROM restaurants WHERE id=?").get(id);
    if (!def || !row) return res.status(400).json({ error: "Restaurang finns inte." });
    if (row.owner_user_id === u.id) return res.status(400).json({ error: "Du äger redan denna restaurang." });
    db.prepare("UPDATE users SET energy=energy-35, xp=xp+40, reputation=reputation+6, wanted=MIN(100, wanted+5) WHERE id=?").run(u.id);
    db.prepare("UPDATE restaurants SET owner_user_id=?, security_gang_id=?, last_collect=? WHERE id=?").run(u.id, myGang.id, Date.now(), id);
    const leveled = addXp(loadPlayer(req), 0);
    res.json({ ok: true, name: def.name, leveled });
  });

  r.post("/restaurants/bankrupt", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u) || isInjured(u)) return res.status(400).json({ error: "Du kan inte agera just nu." });
    if (u.energy < 20) return res.status(400).json({ error: "För lite energi (kräver 20⚡)." });
    const id = req.body?.id;
    const def = RESTAURANTS.find((x) => x.id === id) || { name: id, cost: 50000, income: 5000, rep: 0 };
    const row = db.prepare("SELECT * FROM restaurants WHERE id=?").get(id);
    if (!row) return res.status(400).json({ error: "Restaurang finns inte." });
    if (row.owner_user_id === u.id) return res.status(400).json({ error: "Du kan inte försätta din egen restaurang i konkurs." });

    db.prepare("UPDATE users SET energy=energy-20, xp=xp+25, reputation=reputation+4, wanted=MIN(100, wanted+3) WHERE id=?").run(u.id);
    const owner = row.owner_user_id ? db.prepare("SELECT id, cash FROM users WHERE id=?").get(row.owner_user_id) : null;
    if (owner && owner.cash < 20_000) {
      db.prepare("DELETE FROM restaurants WHERE id=?").run(id);
      const leveled = addXp(loadPlayer(req), 0);
      return res.json({ ok: true, bankrupted: true, closed: true, name: def.name, leveled });
    }
    const settlement = Math.floor(8000 + Math.random() * 12000);
    db.prepare("UPDATE users SET cash=cash+? WHERE id=?").run(settlement, u.id);
    if (owner) db.prepare("UPDATE users SET cash=MAX(0, cash-?) WHERE id=?").run(settlement, owner.id);
    const leveled = addXp(loadPlayer(req), 0);
    res.json({ ok: true, bankrupted: false, settlement, name: def.name, leveled });
  });

  r.post("/restaurants/open", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u) || isInjured(u)) return res.status(400).json({ error: "Du kan inte agera just nu." });
    const cost = 45_000;
    if (u.cash < cost) return res.status(400).json({ error: `För lite kontanter (kostar ${cost} kr).` });
    const names = ["Kebabkungen", "Sushi Don", "Burger Mafia", "Nattklubb Velvet", "Osteria Nero", "Taco Cartel", "Café Cosa Nostra"];
    const name = names[Math.floor(Math.random() * names.length)] + " #" + Math.floor(10 + Math.random() * 90);
    const id = "rest_" + Date.now();
    RESTAURANTS.push({ id, name, cost: 45_000, income: 8_500, rep: 5 });
    db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(cost, u.id);
    db.prepare("INSERT INTO restaurants (id, owner_user_id, security_gang_id, last_collect) VALUES (?,?,0,?)").run(id, u.id, Date.now());
    res.json({ ok: true, name });
  });

  r.post("/restaurants/booth", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u) || isInjured(u)) return res.status(400).json({ error: "Du kan inte agera just nu." });
    const id = req.body?.id;
    const row = db.prepare("SELECT * FROM restaurants WHERE id=?").get(id);
    if (!row || row.owner_user_id !== u.id) return res.status(400).json({ error: "Du måste äga restaurangen." });
    const cost = 20_000;
    if (u.cash < cost) return res.status(400).json({ error: `För lite kontanter (kostar ${cost} kr).` });
    const profit = Math.floor(28_000 + Math.random() * 14_000);
    db.prepare("UPDATE users SET cash=cash-?+?, xp=xp+30, reputation=reputation+4, wanted=MIN(100, wanted+2) WHERE id=?")
      .run(cost, profit, u.id);
    const leveled = addXp(loadPlayer(req), 0);
    res.json({ ok: true, profit: profit - cost, leveled });
  });

  db.exec(`CREATE TABLE IF NOT EXISTS hotels (
    id TEXT PRIMARY KEY,
    owner_user_id INTEGER DEFAULT 0,
    last_collect INTEGER DEFAULT 0
  )`);
  for (const h of HOTELS) {
    db.prepare("INSERT OR IGNORE INTO hotels (id, owner_user_id, last_collect) VALUES (?,0,?)").run(h.id, Date.now());
  }

  r.get("/hotels", (req, res) => {
    const u = loadPlayer(req);
    const rows = db.prepare("SELECT * FROM hotels").all().map((row) => {
      const def = HOTELS.find((x) => x.id === row.id) || { name: row.id, cost: 50000, income: 5000, rep: 0 };
      const owner = row.owner_user_id ? db.prepare("SELECT id, alias FROM users WHERE id=?").get(row.owner_user_id) : null;
      return { ...def, ...row, owner };
    });
    res.json({ hotels: rows, cash: u.cash, reputation: u.reputation });
  });

  r.post("/hotels/buy", (req, res) => {
    const u = loadPlayer(req);
    const id = req.body?.id;
    const def = HOTELS.find((x) => x.id === id);
    const row = db.prepare("SELECT * FROM hotels WHERE id=?").get(id);
    if (!def || !row) return res.status(400).json({ error: "Hotell finns inte." });
    if (row.owner_user_id && row.owner_user_id !== 0) return res.status(400).json({ error: "Hotellet ägs redan." });
    if (u.reputation < def.rep) return res.status(400).json({ error: `Kräver ${def.rep}⭐ rykte.` });
    if (u.cash < def.cost) return res.status(400).json({ error: "För lite kontanter." });
    db.prepare("UPDATE users SET cash=cash-? WHERE id=?").run(def.cost, u.id);
    db.prepare("UPDATE hotels SET owner_user_id=?, last_collect=? WHERE id=?").run(u.id, Date.now(), id);
    res.json({ ok: true, name: def.name });
  });

  r.post("/hotels/collect", (req, res) => {
    const u = loadPlayer(req);
    const id = req.body?.id;
    const def = HOTELS.find((x) => x.id === id);
    const row = db.prepare("SELECT * FROM hotels WHERE id=?").get(id);
    if (!def || !row || row.owner_user_id !== u.id) return res.status(400).json({ error: "Du äger inte detta hotell." });
    const hours = Math.floor((Date.now() - (row.last_collect || Date.now())) / 3_600_000);
    if (hours < 1) return res.status(400).json({ error: "Ingen intäkt att hämta ännu (vänta minst 1h)." });
    const net = def.income * Math.min(24, hours);
    db.prepare("UPDATE users SET cash=cash+? WHERE id=?").run(net, u.id);
    db.prepare("UPDATE hotels SET last_collect=? WHERE id=?").run(Date.now(), id);
    res.json({ ok: true, net });
  });

  r.post("/hotels/rest", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u) || isInjured(u)) return res.status(400).json({ error: "Du kan inte agera just nu." });
    const cost = 3_000;
    if (u.cash < cost) return res.status(400).json({ error: `För lite kontanter (kostar ${cost} kr).` });
    const newE = Math.min(maxEnergyFor(u.level), u.energy + 60);
    const newH = Math.min(maxHealthFor(u.level), u.health + 40);
    db.prepare("UPDATE users SET cash=cash-?, energy=?, health=? WHERE id=?").run(cost, newE, newH, u.id);
    res.json({ ok: true, cost });
  });

  r.post("/hotels/party", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u) || isInjured(u)) return res.status(400).json({ error: "Du kan inte agera just nu." });
    if (u.energy < 20) return res.status(400).json({ error: "För lite energi (kräver 20⚡)." });
    const cash = Math.floor(10_000 + Math.random() * 18_000);
    db.prepare("UPDATE users SET energy=energy-20, cash=cash+?, xp=xp+30, reputation=reputation+5, wanted=MIN(100, wanted+2) WHERE id=?")
      .run(cash, u.id);
    const leveled = addXp(loadPlayer(req), 0);
    res.json({ ok: true, cash, leveled });
  });

  r.post("/restaurants/sell", (req, res) => {
    const u = loadPlayer(req);
    const id = req.body?.id;
    const def = RESTAURANTS.find((x) => x.id === id) || { name: id, cost: 45_000 };
    const row = db.prepare("SELECT * FROM restaurants WHERE id=?").get(id);
    if (!row || row.owner_user_id !== u.id) return res.status(400).json({ error: "Du äger inte denna restaurang." });
    const price = Math.floor(def.cost * 0.5);
    db.prepare("UPDATE restaurants SET owner_user_id=0, security_gang_id=0 WHERE id=?").run(id);
    db.prepare("UPDATE users SET cash=cash+? WHERE id=?").run(price, u.id);
    res.json({ ok: true, name: def.name, price });
  });

  r.post("/hotels/sell", (req, res) => {
    const u = loadPlayer(req);
    const id = req.body?.id;
    const def = HOTELS.find((x) => x.id === id) || { name: id, cost: 40_000 };
    const row = db.prepare("SELECT * FROM hotels WHERE id=?").get(id);
    if (!row || row.owner_user_id !== u.id) return res.status(400).json({ error: "Du äger inte detta hotell." });
    const price = Math.floor(def.cost * 0.5);
    db.prepare("UPDATE hotels SET owner_user_id=0 WHERE id=?").run(id);
    db.prepare("UPDATE users SET cash=cash+? WHERE id=?").run(price, u.id);
    res.json({ ok: true, name: def.name, price });
  });

  r.post("/hotels/bankrupt", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u) || isInjured(u)) return res.status(400).json({ error: "Du kan inte agera just nu." });
    if (u.energy < 20) return res.status(400).json({ error: "För lite energi (kräver 20⚡)." });
    const id = req.body?.id;
    const def = HOTELS.find((x) => x.id === id) || { name: id };
    const row = db.prepare("SELECT * FROM hotels WHERE id=?").get(id);
    if (!row) return res.status(400).json({ error: "Hotellet finns inte." });
    if (row.owner_user_id === u.id) return res.status(400).json({ error: "Du kan inte försätta ditt eget hotell i konkurs." });
    db.prepare("UPDATE users SET energy=energy-20, xp=xp+25, reputation=reputation+4, wanted=MIN(100, wanted+3) WHERE id=?").run(u.id);
    const owner = row.owner_user_id ? db.prepare("SELECT id, cash FROM users WHERE id=?").get(row.owner_user_id) : null;
    if (!owner || owner.cash < 20_000) {
      db.prepare("DELETE FROM hotels WHERE id=?").run(id);
      return res.json({ ok: true, bankrupted: true, name: def.name });
    }
    const settlement = Math.floor(8000 + Math.random() * 12000);
    db.prepare("UPDATE users SET cash=cash+? WHERE id=?").run(settlement, u.id);
    db.prepare("UPDATE users SET cash=MAX(0, cash-?) WHERE id=?").run(settlement, owner.id);
    res.json({ ok: true, bankrupted: false, settlement, name: def.name });
  });

  r.get("/territories", (req, res) => {
    loadPlayer(req);
    const mine = getGang(req.userId);
    const rows = db.prepare("SELECT * FROM territories").all();
    const list = rows.map((row) => {
      const def = territoryById[row.id];
      const owner = row.owner_gang_id
        ? db.prepare("SELECT id,name,tag FROM gangs WHERE id=?").get(row.owner_gang_id)
        : null;
      return {
        id: row.id,
        name: def?.name || row.id,
        income: def?.income || 0,
        claimCost: def?.claimCost || 0,
        minRep: def?.minRep || 0,
        owner,
        owned_by_me: !!(mine && row.owner_gang_id === mine.id),
      };
    });
    res.json({ territories: list, myGang: mine ? { id: mine.id, name: mine.name, role: mine.role } : null });
  });

  r.post("/territories/claim", (req, res) => {
    const u = loadPlayer(req);
    const mine = getGang(u.id);
    if (!mine) return res.status(400).json({ error: "Du måste vara i ett gäng." });
    if (isJailed(u) || isInjured(u)) return res.status(400).json({ error: "Du kan inte agera just nu." });
    const tid = String(req.body?.territoryId || "");
    const def = territoryById[tid];
    const row = db.prepare("SELECT * FROM territories WHERE id=?").get(tid);
    if (!def || !row) return res.status(400).json({ error: "Okänt territorium." });
    if (u.reputation < def.minRep) return res.status(400).json({ error: `Kräver ${def.minRep} rykte.` });
    if (u.cash < def.claimCost) return res.status(400).json({ error: "För lite pengar." });
    if (u.energy < CFG.TERRITORY_CLAIM_ENERGY) return res.status(400).json({ error: "Inte tillräckligt med energi." });
    if (row.owner_gang_id === mine.id) return res.status(400).json({ error: "Ni äger redan detta." });

    // Om någon annan äger: kräv att ni är i krig eller lyckas ta över
    if (row.owner_gang_id && row.owner_gang_id !== mine.id) {
      const war = activeWarBetween(mine.id, row.owner_gang_id);
      if (!war) return res.status(400).json({ error: "För att ta över behövs aktivt gängkrig." });
      recordWarScore(mine.id, row.owner_gang_id, 3);
    }

    db.prepare("UPDATE users SET cash=cash-?, energy=energy-?, wanted=MIN(100, wanted+4) WHERE id=?")
      .run(def.claimCost, CFG.TERRITORY_CLAIM_ENERGY, u.id);
    db.prepare("UPDATE territories SET owner_gang_id=?, claimed_at=?, last_income=? WHERE id=?")
      .run(mine.id, Date.now(), Date.now(), tid);
    res.json({ ok: true, territory: def.name, gang: mine.name });
  });

  // ---------- Privatmeddelanden ----------
  r.post("/territories/sell", (req, res) => {
    const u = loadPlayer(req);
    const myGang = getGang(u.id);
    if (!myGang) return res.status(400).json({ error: "Du är inte med i ett gäng." });
    const t = db.prepare("SELECT * FROM territories WHERE id=? AND owner_gang_id=?").get(req.body?.territoryId, myGang.id);
    if (!t) return res.status(400).json({ error: "Ditt gäng äger inte detta territorium." });
    const price = 25_000;
    db.prepare("UPDATE territories SET owner_gang_id=0 WHERE id=?").run(t.id);
    db.prepare("UPDATE gangs SET treasury=treasury+? WHERE id=?").run(price, myGang.id);
    res.json({ ok: true, price });
  });

  r.get("/pm", (req, res) => {
    const u = loadPlayer(req);
    const inbox = db.prepare(`
      SELECT p.id, p.msg, p.read, p.created_at, u.alias AS from_alias, p.from_id
      FROM pm p JOIN users u ON u.id=p.from_id
      WHERE p.to_id=? ORDER BY p.id DESC LIMIT 40
    `).all(u.id);
    const sent = db.prepare(`
      SELECT p.id, p.msg, p.read, p.created_at, u.alias AS to_alias, p.to_id
      FROM pm p JOIN users u ON u.id=p.to_id
      WHERE p.from_id=? ORDER BY p.id DESC LIMIT 20
    `).all(u.id);
    const players = db.prepare("SELECT id, alias FROM users WHERE is_bot=0 AND id<>? ORDER BY alias").all(u.id);
    res.json({ inbox, sent, players });
  });

  r.post("/pm", (req, res) => {
    const u = loadPlayer(req);
    const toId = Number(req.body?.toId);
    const msg = String(req.body?.msg || "").trim();
    if (!msg) return res.status(400).json({ error: "Tomt meddelande." });
    if (msg.length > 400) return res.status(400).json({ error: "Meddelandet är för långt." });
    const target = db.prepare("SELECT id, alias FROM users WHERE id=? AND is_bot=0").get(toId);
    if (!target || target.id === u.id) return res.status(400).json({ error: "Ogiltig mottagare." });
    db.prepare("INSERT INTO pm (from_id,to_id,msg,read,created_at) VALUES (?,?,?,0,?)")
      .run(u.id, toId, msg, Date.now());
    res.json({ ok: true, to: target.alias });
  });

  r.post("/pm/read", (req, res) => {
    loadPlayer(req);
    const id = Number(req.body?.id);
    if (id) {
      db.prepare("UPDATE pm SET read=1 WHERE id=? AND to_id=?").run(id, req.userId);
    } else {
      db.prepare("UPDATE pm SET read=1 WHERE to_id=?").run(req.userId);
    }
    res.json({ ok: true });
  });

  // ---------- Ranking / chatt ----------
  r.get("/leaderboard", (req, res) => {
    loadPlayer(req);
    const rows = db.prepare("SELECT id,alias,level,reputation,cash,bank,is_bot FROM users ORDER BY (cash+bank) DESC LIMIT 25").all();
    const wealth = rows.slice().sort((a, b) => (b.cash + b.bank) - (a.cash + a.bank)).map((x, i) => ({
      rank: i + 1, alias: x.alias, value: x.cash + x.bank, level: x.level, is_bot: !!x.is_bot,
    }));
    const honor = rows.slice().sort((a, b) => b.reputation - a.reputation).map((x, i) => ({
      rank: i + 1, alias: x.alias, rep: x.reputation, level: x.level, is_bot: !!x.is_bot,
    }));
    const wantedBoard = db.prepare("SELECT alias,level,wanted,is_bot FROM users WHERE wanted>0 ORDER BY wanted DESC LIMIT 15").all()
      .map((x, i) => ({ rank: i + 1, alias: x.alias, wanted: x.wanted, level: x.level, is_bot: !!x.is_bot, label: wantedLabel(x.wanted) }));
    res.json({ wealth, honor, wanted: wantedBoard });
  });

  r.get("/chat", (req, res) => {
    loadPlayer(req);
    const msgs = db.prepare("SELECT id,alias,msg,created_at FROM chat ORDER BY id DESC LIMIT 40").all().reverse();
    res.json({ msgs });
  });

  r.post("/chat", (req, res) => {
    const u = loadPlayer(req);
    const msg = String(req.body?.msg || "").trim();
    if (!msg) return res.status(400).json({ error: "Tomt meddelande." });
    if (msg.length > 300) return res.status(400).json({ error: "Meddelandet är för långt." });
    db.prepare("INSERT INTO chat (user_id,alias,msg,created_at) VALUES (?,?,?,?)").run(u.id, u.alias, msg, Date.now());
    res.json({ ok: true });
  });

  // ---------- Admin ----------
  const adminOk = (req) => req.get("x-admin-pw") === ADMIN_PASSWORD;

  r.get("/admin/players", (req, res) => {
    if (!adminOk(req)) return res.status(403).json({ error: "Fel adminlösenord." });
    loadPlayer(req);
    const players = db.prepare("SELECT id,username,alias,level,cash,bank,reputation,energy,health,wanted FROM users WHERE is_bot=0 ORDER BY level DESC, cash DESC").all();
    res.json({ players });
  });

  r.post("/admin/grant", (req, res) => {
    if (!adminOk(req)) return res.status(403).json({ error: "Fel adminlösenord." });
    loadPlayer(req);
    const b = req.body || {};
    const name = String(b.username || "").trim();
    const target = db.prepare("SELECT * FROM users WHERE is_bot=0 AND (username=? OR alias=?)").get(name, name);
    if (!target) return res.status(400).json({ error: `Hittade ingen spelare med användarnamn/alias "${name}".` });

    const level = Math.max(1, Math.floor(Number(b.level)) || target.level);
    const maxE = maxEnergyFor(level), maxH = maxHealthFor(level);
    const energy = (b.energy === undefined || b.energy === null || b.energy === "")
      ? maxE : Math.max(0, Math.floor(Number(b.energy)) || 0);
    const health = (b.health === undefined || b.health === null || b.health === "")
      ? maxH : Math.max(1, Math.floor(Number(b.health)) || 1);
    const nCash = Math.floor(Number(b.cash)) || 0;
    const nBank = Math.floor(Number(b.bank)) || 0;
    const nRep = Math.floor(Number(b.rep)) || 0;
    const nXp = Math.floor(Number(b.xp)) || 0;

    db.prepare("UPDATE users SET cash=cash+?, bank=bank+?, reputation=reputation+?, xp=xp+?, level=?, energy=?, health=? WHERE id=?")
      .run(nCash, nBank, nRep, nXp, level, energy, health, target.id);

    res.json({ ok: true, alias: target.alias, cash: target.cash + nCash, bank: target.bank + nBank, level, energy, health });
  });

  // ---------- Diktator (Statskupp & Beskattning) ----------
  const COUP_MIN_LEVEL = 10;
  const COUP_COST_EMPTY = 250_000;
  const COUP_COST_OVERTHROW = 500_000;
  const COUP_ENERGY = 50;

  r.get("/dictator", (req, res) => {
    const u = loadPlayer(req);
    const d = getDictator();
    const myGang = getGang(u.id);
    const allTerritories = db.prepare("SELECT owner_gang_id FROM territories").all();
    const ownsAllTerritories = myGang && allTerritories.length > 0 && allTerritories.every((t) => t.owner_gang_id === myGang.id);
    const meetsLevelOrTerr = u.level >= COUP_MIN_LEVEL || ownsAllTerritories;
    res.json({
      dictator: d,
      is_dictator: d ? d.user_id === u.id : false,
      meets_req: meetsLevelOrTerr,
      owns_all_territories: ownsAllTerritories,
      min_level: COUP_MIN_LEVEL,
      coup_cost: d ? COUP_COST_OVERTHROW : COUP_COST_EMPTY,
      coup_energy: COUP_ENERGY,
    });
  });

  r.post("/dictator/coup", (req, res) => {
    const u = loadPlayer(req);
    if (isJailed(u)) return res.status(400).json({ error: "Du sitter i fängelse." });
    if (isInjured(u)) return res.status(400).json({ error: "Du är skadad." });

    const d = getDictator();
    if (d && d.user_id === u.id) return res.status(400).json({ error: "Du är redan diktator!" });

    const myGang = getGang(u.id);
    const allTerritories = db.prepare("SELECT owner_gang_id FROM territories").all();
    const ownsAllTerritories = myGang && allTerritories.length > 0 && allTerritories.every((t) => t.owner_gang_id === myGang.id);
    if (u.level < COUP_MIN_LEVEL && !ownsAllTerritories) {
      return res.status(400).json({ error: `Kräver nivå ${COUP_MIN_LEVEL} eller att ditt gäng kontrollerar alla territorier.` });
    }

    const cost = d ? COUP_COST_OVERTHROW : COUP_COST_EMPTY;
    if (u.cash < cost) return res.status(400).json({ error: `Du behöver ${cost.toLocaleString("sv-SE")} kr i kontanter.` });
    if (u.energy < COUP_ENERGY) return res.status(400).json({ error: `Du behöver ${COUP_ENERGY} energi.` });

    db.prepare("UPDATE users SET cash=cash-?, energy=energy-? WHERE id=?").run(cost, COUP_ENERGY, u.id);

    if (!d) {
      db.prepare("UPDATE dictator_state SET user_id=?, gang_id=?, tax_rate=10, treasury=0, coup_at=? WHERE id=1")
        .run(u.id, u.gang_id || 0, Date.now());
      db.prepare("INSERT INTO chat (user_id,alias,msg,created_at) VALUES (?,?,?,?)")
        .run(u.id, "STADEN", `👑 STATSKUPP! ${u.alias} har tagit makten som stadens nya diktator!`, Date.now());
      return res.json({ ok: true, success: true, message: "Statskuppen lyckades! Du är nu stadens diktator." });
    }

    // Overthrow existing dictator
    const gU = getEquipped(u.id);
    const dictUser = db.prepare("SELECT * FROM users WHERE id=?").get(d.user_id);
    const gD = dictUser ? getEquipped(dictUser.id) : { dDef: 0 };
    const myAtk = attackPower(u, gU.wAtk);
    const dictDef = dictUser ? defensePower(dictUser, gD.dDef) : 100;
    const chance = Math.max(0.25, Math.min(0.85, 0.5 + (myAtk - dictDef) / Math.max(100, myAtk + dictDef)));

    if (Math.random() < chance) {
      const inherited = Math.floor(d.treasury * 0.5);
      db.prepare("UPDATE dictator_state SET user_id=?, gang_id=?, treasury=?, coup_at=? WHERE id=1")
        .run(u.id, u.gang_id || 0, inherited, Date.now());
      db.prepare("INSERT INTO chat (user_id,alias,msg,created_at) VALUES (?,?,?,?)")
        .run(u.id, "STADEN", `👑 STATSKUPP! ${u.alias} störtade ${d.alias} och är nu stadens nya diktator!`, Date.now());
      return res.json({
        ok: true,
        success: true,
        message: `Du störtade ${d.alias} och är nu stadens nya diktator! Du tog över ${inherited.toLocaleString("sv-SE")} kr ur statskassan.`,
      });
    } else {
      const jail_until = Date.now() + 2 * 60 * 1000;
      db.prepare("UPDATE users SET jail_until=?, wanted=MIN(100, wanted+5) WHERE id=?").run(jail_until, u.id);
      return res.json({
        ok: true,
        success: false,
        message: `Statskuppen misslyckades! ${d.alias}s styrkor slog ner upproret och du hamnade i fängelse.`,
      });
    }
  });

  r.post("/dictator/tax", (req, res) => {
    const u = loadPlayer(req);
    const d = getDictator();
    if (!d || d.user_id !== u.id) return res.status(403).json({ error: "Bara diktatorn kan ändra skattesatsen." });
    const rate = Math.floor(Number(req.body?.tax_rate));
    if (isNaN(rate) || rate < 0 || rate > 25) {
      return res.status(400).json({ error: "Skattesatsen måste vara mellan 0% och 25%." });
    }
    db.prepare("UPDATE dictator_state SET tax_rate=? WHERE id=1").run(rate);
    res.json({ ok: true, tax_rate: rate });
  });

  r.post("/dictator/claim", (req, res) => {
    const u = loadPlayer(req);
    const d = getDictator();
    if (!d || d.user_id !== u.id) return res.status(403).json({ error: "Bara diktatorn kan ta ut skatteintäkter." });
    if (d.treasury <= 0) return res.status(400).json({ error: "Statskassan är tom." });
    db.prepare("UPDATE dictator_state SET treasury=0 WHERE id=1").run();
    db.prepare("UPDATE users SET cash=cash+? WHERE id=?").run(d.treasury, u.id);
    res.json({ ok: true, claimed: d.treasury });
  });

  r.post("/dictator/abdicate", (req, res) => {
    const u = loadPlayer(req);
    const d = getDictator();
    if (!d || d.user_id !== u.id) return res.status(403).json({ error: "Du är inte diktator." });
    db.prepare("UPDATE dictator_state SET user_id=0, gang_id=0, treasury=0, coup_at=0 WHERE id=1").run();
    res.json({ ok: true });
  });

  return r;
}

module.exports = { createRouter, sessions, db };
