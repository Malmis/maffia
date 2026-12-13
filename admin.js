// =============================================================
//  MAFFIA – adminverktyg (fuska på ditt eget konto)
//  Användning:  node admin.js <användare> <kontanter> [bank] [rykte] [xp] [energi]
//  Exempel:     node admin.js testarn 1000000
//               node admin.js testarn 0 500000 1000 0 200
// =============================================================
"use strict";
const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync("maffia.db");

const [, , user, cash, bank, rep, xp, energy] = process.argv;
if (!user) {
  console.error("Användning: node admin.js <användare> <kontanter> [bank] [rykte] [xp] [energi]");
  process.exit(0);
}

const target = db.prepare("SELECT id, alias, is_bot FROM users WHERE username=? OR alias=?").get(user, user);
if (!target) {
  console.error(`Hittade ingen användare med användarnamn eller alias "${user}".`);
  const options = db.prepare("SELECT username, alias FROM users WHERE is_bot=0").all();
  if (options.length) {
    console.error("Dina riktiga spelare:");
    for (const o of options) console.error(`  - ${o.username} (${o.alias})`);
  }
  process.exit(0);
}

const nCash = Number(cash) || 0;
const nBank = Number(bank) || 0;
const nRep = Number(rep) || 0;
const nXp = Number(xp) || 0;
const nEnergy = Number(energy) || 0;

const maxE = Math.min(10000, 300 + (targetLevel(target.id) - 1) * 20);
function targetLevel(id) { return db.prepare("SELECT level l FROM users WHERE id=?").get(id).l; }

const targetEnergy = nEnergy > 0 ? Math.min(nEnergy, maxE) : maxE;
db.prepare("UPDATE users SET cash=cash+?, bank=bank+?, reputation=reputation+?, xp=xp+?, energy=? WHERE id=?")
  .run(nCash, nBank, nRep, nXp, targetEnergy, target.id); // energi: angivet belopp, annars till max

console.log(`✅ ${target.alias} (+${nCash} kontanter, +${nBank} bank, +${nRep} rykte, +${nXp} XP, energi fylld till max)`);
db.close();
