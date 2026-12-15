#!/usr/bin/env node
/**
 * Timber Stack — Update-to-Update AI Telemetry Evaluator & Weight Trainer
 *
 * Run via: `npm run ai:train` before every app update / version bump!
 *
 * 1. Collects saved local Bot Match move data from Electron `userData` directories
 *    AND fetches global `public.jenga_ai_telemetry` rows from Supabase (if online).
 * 2. Evaluates move survival rates by structural feature, placement stability,
 *    and per-ability win-rate lift across Easy / Normal / Hard difficulties.
 * 3. Trains updated regularized weights and writes the new generation into
 *    `client/src/ai/trainedWeights.json` so every update ships a smarter AI.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CLIENT_PKG_PATH = path.join(ROOT_DIR, 'client', 'package.json');
const WEIGHTS_PATH = path.join(ROOT_DIR, 'client', 'src', 'ai', 'trainedWeights.json');
const SUPABASE_CLIENT_TS_PATH = path.join(ROOT_DIR, 'client', 'src', 'network', 'supabaseClient.ts');
const CLIENT_ENV_PATH = path.join(ROOT_DIR, 'client', '.env');

const WEIGHT_BOUNDS = {
  fullThreeCenter: [95, 220],
  fullThreeEdge: [80, 190],
  twoWithCenterEdge: [15, 95],
  twoCenterRisky: [-220, -45],
  twoOuterRisky: [-200, -40],
  singlePillar: [-480, -180],
  layerHeightGain: [0.6, 3.4],
  upperLoadPenalty: [-48, -4],
  tungstenPenalty: [-210, -55],
  heavyPenalty: [-120, -25],
  burnPenalty: [-75, -10],
  icePenalty: [-65, -6],
  oilPenalty: [-55, -5],
  bouncyPenalty: [-45, -4],
  poopedPenalty: [-30, -2],
  mysteryWantedBonus: [12, 72],
  mysteryDenyBonus: [0, 28],
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function resolveSupabaseCredentials() {
  let url = process.env.VITE_SUPABASE_URL || '';
  let anonKey = process.env.VITE_SUPABASE_ANON_KEY || '';

  if ((!url || !anonKey) && fs.existsSync(CLIENT_ENV_PATH)) {
    const envRaw = fs.readFileSync(CLIENT_ENV_PATH, 'utf8');
    for (const line of envRaw.split(/\r?\n/)) {
      const mUrl = line.match(/^\s*VITE_SUPABASE_URL\s*=\s*(.+)\s*$/);
      if (mUrl && !url) url = mUrl[1].replace(/^['"]|['"]$/g, '').trim();
      const mKey = line.match(/^\s*VITE_SUPABASE_ANON_KEY\s*=\s*(.+)\s*$/);
      if (mKey && !anonKey) anonKey = mKey[1].replace(/^['"]|['"]$/g, '').trim();
    }
  }

  if ((!url || !anonKey) && fs.existsSync(SUPABASE_CLIENT_TS_PATH)) {
    const tsRaw = fs.readFileSync(SUPABASE_CLIENT_TS_PATH, 'utf8');
    const uMatch = tsRaw.match(/DEFAULT_SUPABASE_URL\s*=\s*['"](https:\/\/[^'"]+)['"]/);
    const kMatch = tsRaw.match(/DEFAULT_SUPABASE_ANON_KEY\s*=\s*['"](eyJ[^'"]+)['"]/);
    if (uMatch && !url) url = uMatch[1];
    if (kMatch && !anonKey) anonKey = kMatch[1];
  }

  return { url, anonKey };
}

function loadLocalUserDataFiles() {
  const appData =
    process.env.APPDATA ||
    (process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Application Support')
      : path.join(os.homedir(), '.config'));

  const candidateDirs = [
    'jenga-client',
    'Timber Stack',
    'timber-stack',
    'jenga-3d-multiplayer',
  ];

  const moves = [];
  const abilities = [];
  const matches = [];
  const foundPaths = [];

  for (const dir of candidateDirs) {
    const fp = path.join(appData, dir, 'ai-learning-data.json');
    if (!fs.existsSync(fp)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
      foundPaths.push(fp);
      if (Array.isArray(parsed.moves)) moves.push(...parsed.moves);
      if (Array.isArray(parsed.abilities)) abilities.push(...parsed.abilities);
      if (Array.isArray(parsed.matches)) matches.push(...parsed.matches);
    } catch {
      // Ignore malformed file
    }
  }

  return { moves, abilities, matches, foundPaths };
}

async function fetchSupabaseTelemetry(url, anonKey) {
  if (!url || !anonKey) return { rows: [], status: 'no-credentials' };
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 6000);
    const endpoint = `${url.replace(/\/+$/, '')}/rest/v1/jenga_ai_telemetry?select=*&order=created_at.desc&limit=500`;
    const res = await fetch(endpoint, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
      signal: controller.signal,
    });
    clearTimeout(tid);
    if (!res.ok) {
      return { rows: [], status: `http-${res.status}` };
    }
    const rows = await res.json();
    return { rows: Array.isArray(rows) ? rows : [], status: 'ok' };
  } catch (err) {
    return { rows: [], status: `offline (${err?.message || 'unreachable'})` };
  }
}

async function main() {
  const clientPkg = JSON.parse(fs.readFileSync(CLIENT_PKG_PATH, 'utf8'));
  const targetVersion = clientPkg.version || '1.0.48';
  const currentWeights = JSON.parse(fs.readFileSync(WEIGHTS_PATH, 'utf8'));

  console.log(`\n============================================================`);
  console.log(` 🧠 Timber Stack AI Telemetry Evaluation & Update Trainer`);
  console.log(`    Target Client Version: v${targetVersion}`);
  console.log(`    Current Model Gen:     #${currentWeights.generation}`);
  console.log(`============================================================\n`);

  // 1. Gather local disk telemetry
  const local = loadLocalUserDataFiles();
  console.log(
    `[Local Disk] Scanned userData (${local.foundPaths.length} file(s)): ${local.matches.length} matches, ${local.moves.length} moves, ${local.abilities.length} ability uses`
  );

  // 2. Gather global Supabase telemetry
  const creds = resolveSupabaseCredentials();
  const cloud = await fetchSupabaseTelemetry(creds.url, creds.anonKey);
  let cloudMoves = [];
  let cloudAbilities = [];
  let cloudMatches = [];
  for (const row of cloud.rows) {
    cloudMatches.push({
      ts: new Date(row.created_at || Date.now()).getTime(),
      ver: row.client_version || targetVersion,
      difficulty: row.difficulty || 'NORMAL',
      presetMode: row.preset_mode || 'STANDARD',
      rulesMode: row.rules_mode || 'CLASSIC',
      botWon: Boolean(row.bot_won),
      totalMoves: Number(row.total_moves || 0),
      peakLayers: Number(row.peak_layers || 18),
      reason: row.payload?.reason || 'COLLAPSE',
    });
    if (Array.isArray(row.payload?.moves)) cloudMoves.push(...row.payload.moves);
    if (Array.isArray(row.payload?.abilities)) cloudAbilities.push(...row.payload.abilities);
  }
  console.log(
    `[Supabase]   Status: ${cloud.status} | Fetched ${cloudMatches.length} cloud matches, ${cloudMoves.length} moves, ${cloudAbilities.length} ability uses`
  );

  // Deduplicate by timestamp + feature signature
  const seenMoveKeys = new Set();
  const allMoves = [];
  for (const m of [...local.moves, ...cloudMoves]) {
    if (!m || !m.features) continue;
    const key = `${m.ts || 0}-${m.actorIsBot ? 1 : 0}-${m.survived ? 1 : 0}-${m.features.layerHeightNorm}`;
    if (seenMoveKeys.has(key)) continue;
    seenMoveKeys.add(key);
    allMoves.push(m);
  }

  const seenMatchKeys = new Set();
  const allMatches = [];
  for (const mt of [...local.matches, ...cloudMatches]) {
    if (!mt) continue;
    const key = `${mt.ts || 0}-${mt.difficulty}-${mt.totalMoves}-${mt.botWon ? 1 : 0}`;
    if (seenMatchKeys.has(key)) continue;
    seenMatchKeys.add(key);
    allMatches.push(mt);
  }

  const allAbilities = [...local.abilities, ...cloudAbilities].filter((a) => a && a.powerUp);

  // 3. Evaluate telemetry metrics
  const totalMoves = allMoves.length;
  const totalMatches = allMatches.length;
  const botWins = allMatches.filter((m) => m.botWon).length;
  const survivedMoves = allMoves.filter((m) => m.survived).length;
  const botWinRate = totalMatches > 0 ? botWins / totalMatches : 0.5;
  const survivalRate = totalMoves > 0 ? survivedMoves / totalMoves : 0.88;

  console.log(`\n--- Evaluation Summary ---`);
  console.log(`  Total Unique Matches Evaluated: ${totalMatches}`);
  console.log(`  Total Unique Moves Evaluated:   ${totalMoves}`);
  console.log(
    `  Overall AI Win Rate:            ${totalMatches > 0 ? `${(botWinRate * 100).toFixed(1)}% (${botWins}/${totalMatches})` : 'N/A (awaiting gameplay data)'}`
  );
  console.log(
    `  Overall Pull Survival Rate:     ${totalMoves > 0 ? `${(survivalRate * 100).toFixed(1)}% (${survivedMoves}/${totalMoves})` : 'N/A (awaiting gameplay data)'}`
  );

  for (const diff of ['EASY', 'NORMAL', 'HARD']) {
    const sub = allMatches.filter((m) => m.difficulty === diff);
    if (sub.length > 0) {
      const w = sub.filter((m) => m.botWon).length;
      console.log(`    • ${diff.padEnd(6)}: ${((w / sub.length) * 100).toFixed(1)}% win rate (${w}/${sub.length})`);
    }
  }

  // 4. Train updated weights from prior + data
  const prior = { ...currentWeights.pullWeights };
  const w = { ...currentWeights.pullWeights };
  const placeW = { ...currentWeights.placementWeights };
  const abW = {
    ...currentWeights.abilityWeights,
    powerUpPreference: { ...(currentWeights.abilityWeights?.powerUpPreference || {}) },
  };

  if (totalMoves >= 3) {
    const lr = clamp(6.0 / Math.sqrt(totalMoves + 12), 0.35, 2.4);
    for (const sample of allMoves) {
      const rawReward = sample.survived
        ? 1.0 + (sample.causedNextTurnCollapse ? 0.35 : 0)
        : -2.2;
      const advantage = rawReward - (survivalRate * 1.0 - (1 - survivalRate) * 2.2);
      const actorWeight = sample.actorIsBot ? 1.0 : 0.85;
      const step = lr * advantage * actorWeight;
      const f = sample.features;

      w.fullThreeCenter += step * (f.fullThreeCenter || 0);
      w.fullThreeEdge += step * (f.fullThreeEdge || 0);
      w.twoWithCenterEdge += step * (f.twoWithCenterEdge || 0);
      w.twoCenterRisky += step * (f.twoCenterRisky || 0);
      w.twoOuterRisky += step * (f.twoOuterRisky || 0);
      w.singlePillar += step * (f.singlePillar || 0);
      w.layerHeightGain += step * 0.015 * ((f.layerHeightNorm || 0) / 18);
      w.upperLoadPenalty += step * 0.45 * (f.upperLoadNorm || 0);
      w.tungstenPenalty += step * 1.2 * (f.isTungsten || 0);
      w.heavyPenalty += step * 0.9 * (f.isHeavy || 0);
      w.burnPenalty += step * 0.7 * (f.isBurn || 0);
      w.icePenalty += step * 0.7 * (f.isIce || 0);
      w.oilPenalty += step * 0.7 * (f.isOiled || 0);
      w.bouncyPenalty += step * 0.6 * (f.isBouncy || 0);
      w.poopedPenalty += step * 0.4 * (f.isPooped || 0);
      w.mysteryWantedBonus += step * 0.65 * (f.mysteryWanted || 0);
      w.mysteryDenyBonus += step * 0.35 * (f.mysteryDeny || 0);

      if (sample.placement) {
        const pStep = step * 0.025;
        placeW.supportAreaGain = Number(
          clamp(placeW.supportAreaGain + pStep * (sample.placement.supportArea - 1.5), 2.0, 6.5).toFixed(3)
        );
        placeW.balanceErrorPenalty = Number(
          clamp(placeW.balanceErrorPenalty - pStep * (sample.placement.balanceErr - 0.15) * 4.5, 3.5, 16.0).toFixed(3)
        );
      }
    }

    for (const [key, [lo, hi]] of Object.entries(WEIGHT_BOUNDS)) {
      const blended = w[key] * 0.88 + prior[key] * 0.12;
      w[key] = Number(clamp(blended, lo, hi).toFixed(3));
    }
  }

  const abilityMap = new Map();
  for (const ab of allAbilities) {
    const cur = abilityMap.get(ab.powerUp) || { uses: 0, wins: 0 };
    cur.uses += 1;
    if (ab.actorWonMatch) cur.wins += 1;
    abilityMap.set(ab.powerUp, cur);
  }
  for (const [pw, st] of abilityMap.entries()) {
    const smoothed = (st.wins + 1.5) / (st.uses + 3.0);
    abW.powerUpPreference[pw] = Number(clamp((smoothed - 0.5) * 40, -18, 24).toFixed(2));
  }

  if (totalMatches >= 4) {
    if (botWinRate < 0.45) {
      abW.divineMinRisk = Number(clamp(abW.divineMinRisk - 0.03, 0.14, 0.42).toFixed(3));
      abW.speedrunMaxRisk = Number(clamp(abW.speedrunMaxRisk - 0.04, 0.22, 0.55).toFixed(3));
    } else if (botWinRate > 0.68) {
      abW.divineMinRisk = Number(clamp(abW.divineMinRisk + 0.02, 0.16, 0.45).toFixed(3));
    }
  }

  const hadNewData =
    totalMoves > (currentWeights.evaluatedMoves || 0) ||
    totalMatches > (currentWeights.evaluatedMatches || 0) ||
    currentWeights.trainedForVersion !== targetVersion;

  const nextGeneration = hadNewData
    ? (currentWeights.generation || 1) + (totalMoves > 0 ? 1 : 0)
    : currentWeights.generation || 1;

  const updatedModel = {
    trainedForVersion: targetVersion,
    generation: nextGeneration,
    trainedAt: new Date().toISOString(),
    evaluatedMatches: Math.max(currentWeights.evaluatedMatches || 0, totalMatches),
    evaluatedMoves: Math.max(currentWeights.evaluatedMoves || 0, totalMoves),
    pullWeights: w,
    placementWeights: placeW,
    abilityWeights: abW,
  };

  fs.writeFileSync(WEIGHTS_PATH, `${JSON.stringify(updatedModel, null, 2)}\n`, 'utf8');

  console.log(`\n--- Weight Updates Written to client/src/ai/trainedWeights.json ---`);
  let changedCount = 0;
  for (const key of Object.keys(prior)) {
    const diff = w[key] - prior[key];
    if (Math.abs(diff) >= 0.01) {
      changedCount++;
      console.log(`  • ${key.padEnd(20)}: ${prior[key]} -> ${w[key]} (${diff >= 0 ? '+' : ''}${diff.toFixed(3)})`);
    }
  }
  if (changedCount === 0) {
    console.log(`  • Baseline priors verified & stamped for v${targetVersion} (Gen #${nextGeneration}).`);
  }
  console.log(`\n✅ AI Evaluation & Training Pass Complete!\n`);
}

main().catch((err) => {
  console.error('AI evaluation failed:', err);
  process.exit(1);
});
