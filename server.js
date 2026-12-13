// =============================================================
//  MAFFIA – Express-server
// =============================================================
"use strict";

const path = require("node:path");
const express = require("express");
const cookieParser = require("cookie-parser");
const { createRouter } = require("./game");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(cookieParser());

// Statiska filer (frontend)
app.use(express.static(path.join(__dirname, "public")));

// API
app.use("/api", createRouter());

// Fallback: /spel och / går till spelrespektive inloggning
app.get("/spel", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "game.html"));
});
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "login.html"));
});

app.listen(PORT, () => {
  console.log(`\n  MAFFIA körs på http://localhost:${PORT}\n`);
});
