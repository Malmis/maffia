# MAFFIA – DeKrim-inspirerat webbspel

Ett självhostat webbaserat maffiaspel på svenska. Du spelar en kriminell som
bygger upp ett imperium genom brott, attacker, träning, gäng och territorier –
inspirerat av den klassiska DeKrim-upplevelsen.

## Kom igång

Du behöver bara **Node.js 22 eller nyare** installerat (SQLite är inbyggt i Node).

```bash
npm install
npm start
```

Öppna sedan **http://localhost:3000** i webbläsaren. Skapa ett konto så är du igång.
Databasen sparas i `maffia.db` (skapas automatiskt vid första start tillsammans med
25 inplanterade NPC-maffiosi som du kan attackera).

## Spelsystem

- **Översikt** – stats, nivå/XP, rank, wanted, aktivitetsstatistik (brott, attacker, utpressningar, bakhåll, rån) och status (fängelse/skada).
- **Brott & Nattliv** – från fickstöld till imperiekapning, plus **Rysk Roulette**, **Lönnmordskontrakt**, **Eskort** och **Hallick**. Ger pengar, XP, rykte och wanted.
- **Dagliga uppdrag** – tre slumpade mål varje dag med belöningar.
- **Träning** – bygg upp styrka och försvar.
- **Attacker** – slå ner NPC:er och spelare, **Utpressa**, lägg **Bakhåll**, **Stjäl bil** eller **Kidnappa** för lösen (ger krigspoäng under gängkrig).
- **Biljakt** – skaka av dig polisen i intensiva biljakter.
- **Rån (Heist)** – råna andra spelares verksamheter och fastigheter.
- **Fängelse** – muta vakten, försök rymma (bil hjälper) eller vänta. Se cellkamrater.
- **Butik & investeringar** – vapen, skydd, **Nattliv & Knark** (horor, strippor, droger inkl. magiska svampar) samt verksamheter med passiv inkomst.
- **Fordon** – bilar ger bonus på brott, rymning och wanted-sänkning.
- **Gäng** – skapa/gå med, gemensam kassa, starta **gängkrig** (24h) mot rivaler;
  tre NPC-gäng (SBR, NRG, HMN) finns från start så det alltid finns motståndare.
  Ledaren förklarar krig på Gängsidan (30⚡) – attacker, rån, raids och bomber ger krigspoäng.
- **Bomber** – köp rörbomb, bilbomb eller plastisk sprängladdning och **placera ut** dem hos
  spelare, verksamheter, rivalterritorier eller fiendegängets högkvarter. Bomber detonerar
  automatiskt efter tändtiden (2–10 min), kan desarmeras av målet, och territorie-/H-bomber
  kräver aktivt gängkrig. Explosioner ger skada, förstörda kontanter/verksamheter och krigspoäng.
- **Territorier** – erövra stadsdelar; inkomst går till gängkassan varje timme.
- **Diktator** – genomför statskupp, ta makten över staden, sätt skattesats och hämta skatteintäkter.
- **Polisjakt (wanted)** – högre nivå = högre fängelserisk; muta eller vänta.
- **Privatmeddelanden** – chatta direkt med andra spelare.
- **Bank** – skydda pengar och tjäna ränta.
- **Ranking** – förmögenhet, rykte och mest efterlysta.
- **Chatt & Adminpanel** – stadens globala kanal samt adminverktyg för spelhantering.

Nivå, rank (Gatukriminell → Legendarisk Don), energi/hälsa som återhämtas över tid –
allt sparas kontinuerligt.

## Multiplayer

Flera personer kan logga in på samma server, chatta, skicka PM, attackera varandra,
bilda gäng och föra territoriekrig. NPC:erna fyller ut världen tills fler spelare finns.

## Starta om med tom databas

Radera `maffia.db` och starta om servern för att resetta allt.

## Filstruktur

```
server.js        – Express-servern
game.js          – databas, speldata och all spelmekanik (API)
admin.js         – CLI-fuskverktyg
public/          – frontend
  login.html
  game.html
  app.js
  style.css
```
