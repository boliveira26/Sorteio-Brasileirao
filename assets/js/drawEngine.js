// drawEngine.js - Motor Matemático do Brasileirão 2027 (v4 - Blindagem Total + Auditoria)
// Regras garantidas e auditadas antes de liberar o sorteio:
// 1) 4 jogos por pote (2 Casa 'C' + 2 Fora 'F') = 16 jogos por clube (320 no total)
// 2) Times não-SP: máx 1 do próprio estado, máx 2 de qualquer outro estado não-SP, máx 5 de SP (máx 2 de SP por pote)
// 3) Times de SP: máx 3 jogos contra SP no total e máx 2 jogos contra cada outro estado
// 4) Trio da capital + Santos (COR, PAL, SAO, SAN): EXATAMENTE 1 clássico entre si na 1ª fase
// 5) Clássicos obrigatórios garantidos: RJ(4), SP Big4(4), MG(2), PR(2), BA(2), CE(2), SC(2), RS(2)

class BrasileiraoDrawEngine {
  constructor(teams) {
    this.teams = teams;
    this.teamById = new Map(teams.map(t => [t.id, t]));
    this.teamByShort = new Map(teams.map(t => [t.short, t]));

    this.drawId = null;
    this.matches = [];
    this.drawnTeams = new Set();
    this.completedTeams = new Set();
    this.currentPot = 1;
  }

  shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  generateTournament() {
    const maxAttempts = 600;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const result = this.tryBuildValidGraph();
      if (result && this.validateGraph(result)) {
        this.drawId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
        this.matches = result.map((m, idx) => ({
          id: idx + 1,
          homeId: m.homeId,
          awayId: m.awayId,
          homePot: this.teamById.get(m.homeId).pot,
          awayPot: this.teamById.get(m.awayId).pot,
          revealed: false
        }));

        // Invalida qualquer calendário antigo
        localStorage.removeItem('brasileirao2027_schedule_v3');
        localStorage.removeItem('brasileirao2027_schedule_draw_id');
        return true;
      }
    }

    throw new Error("Não foi possível gerar uma tabela válida após 600 tentativas.");
  }

  tryBuildValidGraph() {
    const allEdges = [];
    const playedSet = new Set();
    const pairKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

    const potHome = {};
    const potAway = {};
    const oppStateCount = {};

    this.teams.forEach(t => {
      potHome[t.id] = { 1: 0, 2: 0, 3: 0, 4: 0 };
      potAway[t.id] = { 1: 0, 2: 0, 3: 0, 4: 0 };
      oppStateCount[t.id] = {};
    });

    const spBig4Shorts = new Set(["COR", "PAL", "SAO", "SAN"]);
    const getStateCount = (teamId, state) => oppStateCount[teamId][state] || 0;

    const addEdge = (homeId, awayId) => {
      const hTeam = this.teamById.get(homeId);
      const aTeam = this.teamById.get(awayId);
      allEdges.push({ homeId, awayId });
      playedSet.add(pairKey(homeId, awayId));

      potHome[homeId][aTeam.pot]++;
      potAway[awayId][hTeam.pot]++;

      oppStateCount[homeId][aTeam.state] = getStateCount(homeId, aTeam.state) + 1;
      oppStateCount[awayId][hTeam.state] = getStateCount(awayId, hTeam.state) + 1;
    };

    const removeLastEdge = () => {
      const last = allEdges.pop();
      const hTeam = this.teamById.get(last.homeId);
      const aTeam = this.teamById.get(last.awayId);
      playedSet.delete(pairKey(last.homeId, last.awayId));

      potHome[last.homeId][aTeam.pot]--;
      potAway[last.awayId][hTeam.pot]--;

      oppStateCount[last.homeId][aTeam.state]--;
      oppStateCount[last.awayId][hTeam.state]--;
    };

    // ETAPA 1: CLÁSSICOS OBRIGATÓRIOS
    const addMandatoryByShort = (sA, sB) => {
      const tA = this.teamByShort.get(sA);
      const tB = this.teamByShort.get(sB);
      if (Math.random() < 0.5) addEdge(tA.id, tB.id);
      else addEdge(tB.id, tA.id);
    };

    addMandatoryByShort("CAM", "CRU");
    addMandatoryByShort("CAP", "CFC");
    addMandatoryByShort("BAH", "VIT");
    addMandatoryByShort("FOR", "CEA");
    addMandatoryByShort("CHA", "CRI");
    addMandatoryByShort("GRE", "INT");

    const rjP1 = this.shuffle(["FLA", "FLU", "VAS"]);
    addMandatoryByShort("BOT", rjP1[0]);
    addMandatoryByShort(rjP1[1], rjP1[2]);

    const spP1 = this.shuffle(["COR", "PAL", "SAO"]);
    addMandatoryByShort("SAN", spP1[0]);
    addMandatoryByShort(spP1[1], spP1[2]);

    // ETAPA 2: FECHAR OS 16 CONFRONTOS INTERNOS DE SP
    const spTeams = this.teams.filter(t => t.state === "SP");
    const spPot3Teams = spTeams.filter(t => t.pot === 3);
    const twoGameSpTeam = spPot3Teams[Math.floor(Math.random() * spPot3Teams.length)];

    const spNeed = {};
    spTeams.forEach(t => {
      const target = (t.id === twoGameSpTeam.id) ? 2 : 3;
      spNeed[t.id] = target - getStateCount(t.id, "SP");
    });

    if (!this.solveSpInternal(spTeams, spNeed, spBig4Shorts, potHome, potAway, playedSet, pairKey, addEdge, removeLastEdge)) {
      return null;
    }

    // ETAPA 3: DISTRIBUIR OS 144 CONFRONTOS SP x NÃO-SP (COM TRAVA MÁX 2 POR ESTADO PARA SP)
    if (!this.solveSpVsNonSp(spTeams, potHome, potAway, allEdges, playedSet, pairKey, addEdge, removeLastEdge, getStateCount)) {
      return null;
    }

    // ETAPA 4: COMPLETAR OS CONFRONTOS NÃO-SP x NÃO-SP
    const canAddNonSpEdge = (homeId, awayId) => {
      if (homeId === awayId) return false;
      if (playedSet.has(pairKey(homeId, awayId))) return false;
      const hTeam = this.teamById.get(homeId);
      const aTeam = this.teamById.get(awayId);
      if (hTeam.state === "SP" || aTeam.state === "SP") return false;
      if (potHome[homeId][aTeam.pot] >= 2) return false;
      if (potAway[awayId][hTeam.pot] >= 2) return false;

      const maxSameOrOther = (hTeam.state === aTeam.state) ? 1 : 2;
      if (getStateCount(homeId, aTeam.state) >= maxSameOrOther) return false;
      if (getStateCount(awayId, hTeam.state) >= maxSameOrOther) return false;
      return true;
    };

    const potPairs = [
      [1, 1], [2, 2], [3, 3], [4, 4],
      [1, 2], [2, 3], [3, 4], [1, 3], [2, 4], [1, 4]
    ];

    for (const [pA, pB] of potPairs) {
      const ok = this.solveNonSpPotPair(pA, pB, potHome, potAway, canAddNonSpEdge, addEdge, removeLastEdge);
      if (!ok) return null;
    }

    return allEdges;
  }

  solveSpInternal(spTeams, spNeed, spBig4Shorts, potHome, potAway, playedSet, pairKey, addEdge, removeLastEdge) {
    let steps = 0;
    const MAX_STEPS = 1500;

    const getCands = (team) => this.shuffle(spTeams.filter(opp => {
      if (opp.id === team.id || spNeed[opp.id] <= 0) return false;
      if (playedSet.has(pairKey(team.id, opp.id))) return false;
      if (spBig4Shorts.has(team.short) && spBig4Shorts.has(opp.short)) return false;
      const canH = potHome[team.id][opp.pot] < 2 && potAway[opp.id][team.pot] < 2;
      const canA = potHome[opp.id][team.pot] < 2 && potAway[team.id][opp.pot] < 2;
      return canH || canA;
    }));

    const backtrack = () => {
      if (steps++ > MAX_STEPS) return false;
      const active = spTeams.filter(t => spNeed[t.id] > 0);
      if (active.length === 0) return true;

      let best = null, bestCands = null;
      for (const t of active) {
        const c = getCands(t);
        if (c.length < spNeed[t.id]) return false;
        if (!bestCands || c.length < bestCands.length) {
          best = t; bestCands = c;
        }
      }

      for (const opp of bestCands) {
        const dirs = [];
        if (potHome[best.id][opp.pot] < 2 && potAway[opp.id][best.pot] < 2) dirs.push([best.id, opp.id]);
        if (potHome[opp.id][best.pot] < 2 && potAway[best.id][opp.pot] < 2) dirs.push([opp.id, best.id]);

        for (const [hId, aId] of this.shuffle(dirs)) {
          addEdge(hId, aId);
          spNeed[best.id]--;
          spNeed[opp.id]--;
          if (backtrack()) return true;
          spNeed[best.id]++;
          spNeed[opp.id]++;
          removeLastEdge();
        }
      }
      return false;
    };

    return backtrack();
  }

  solveSpVsNonSp(spTeams, potHome, potAway, allEdges, playedSet, pairKey, addEdge, removeLastEdge, getStateCount) {
    const getSpStateCap = (spPot, state) => {
      return spTeams
        .filter(s => s.pot === spPot)
        .reduce((sum, s) => sum + (2 - getStateCount(s.id, state)), 0);
    };

    for (let nonSpPot = 1; nonSpPot <= 4; nonSpPot++) {
      const nonSpList = this.teams.filter(t => t.pot === nonSpPot && t.state !== "SP");

      const rowTargets = {};
      let luckyFourId = null;
      if (nonSpPot === 3) {
        luckyFourId = nonSpList[Math.floor(Math.random() * nonSpList.length)].id;
      }
      nonSpList.forEach(t => {
        rowTargets[t.id] = (t.id === luckyFourId) ? 4 : 5;
      });

      const colNeeds = {};
      for (let spPot = 1; spPot <= 4; spPot++) {
        const spsInQ = spTeams.filter(s => s.pot === spPot);
        let totalFromQ = 0;
        spsInQ.forEach(s => {
          totalFromQ += (2 - potHome[s.id][nonSpPot]) + (2 - potAway[s.id][nonSpPot]);
        });
        colNeeds[spPot] = totalFromQ;
      }

      // Capacidade máxima de cada estado não-SP contra cada pote de SP
      const statesInPot = [...new Set(nonSpList.map(u => u.state))];
      const stateCap = {};
      statesInPot.forEach(st => {
        stateCap[st] = {};
        for (let q = 1; q <= 4; q++) {
          let cap = getSpStateCap(q, st);
          // Garante que BOT (RJ no P2) sempre terá pelo menos 5 vagas utilizáveis após FLA/VAS/FLU no P1
          if (nonSpPot === 1 && st === "RJ") {
            cap = Math.min(cap, q === 3 ? 3 : 5);
          }
          stateCap[st][q] = cap;
        }
      });

      const checkpointLen = allEdges.length;
      let potSolved = false;

      for (let potTry = 0; potTry < 10; potTry++) {
        const alloc = this.allocateSpMatrixForPot(nonSpList, rowTargets, colNeeds, stateCap);
        if (!alloc) continue;

        let allBlocksOk = true;
        for (let spPot = 1; spPot <= 4; spPot++) {
          const spsInQ = spTeams.filter(s => s.pot === spPot);
          const spHomeSlots = [];
          const spAwaySlots = [];

          spsInQ.forEach(s => {
            const needH = 2 - potHome[s.id][nonSpPot];
            const needA = 2 - potAway[s.id][nonSpPot];
            for (let i = 0; i < needH; i++) spHomeSlots.push(s);
            for (let i = 0; i < needA; i++) spAwaySlots.push(s);
          });

          const nonSpNeedCount = {};
          nonSpList.forEach(u => { nonSpNeedCount[u.id] = alloc[u.id][spPot]; });

          const ok = this.matchSpBlock(
            spHomeSlots, spAwaySlots, nonSpList, nonSpNeedCount,
            potHome, potAway, playedSet, pairKey, addEdge, removeLastEdge, getStateCount
          );

          if (!ok) {
            allBlocksOk = false;
            break;
          }
        }

        if (allBlocksOk) {
          // Verifica se ainda sobra capacidade utilizável para PR no Pote 4 (OPE + MGA precisam 10)
          if (nonSpPot === 2) {
            let usablePrForP4 = 0;
            for (let q = 1; q <= 4; q++) {
              usablePrForP4 += Math.min(4, getSpStateCap(q, "PR"));
            }
            if (usablePrForP4 < 10) {
              while (allEdges.length > checkpointLen) removeLastEdge();
              continue;
            }
          }

          potSolved = true;
          break;
        }

        while (allEdges.length > checkpointLen) removeLastEdge();
      }

      if (!potSolved) return false;
    }

    return true;
  }

  allocateSpMatrixForPot(nonSpList, rowTargets, colNeeds, stateCap) {
    const alloc = {};
    nonSpList.forEach(u => { alloc[u.id] = { 1: 0, 2: 0, 3: 0, 4: 0 }; });

    const stateUsed = {};
    nonSpList.forEach(u => {
      if (!stateUsed[u.state]) stateUsed[u.state] = { 1: 0, 2: 0, 3: 0, 4: 0 };
    });

    const remRow = { ...rowTargets };
    const remCol = { ...colNeeds };

    let steps = 0;
    const MAX_STEPS = 4000;

    // Prioriza estados com mais representantes neste pote (ex: RJ no P1, RS no P2, PR/PE no P4)
    const stateFreq = {};
    nonSpList.forEach(u => { stateFreq[u.state] = (stateFreq[u.state] || 0) + 1; });
    const orderedNonSp = this.shuffle(nonSpList).sort((a, b) => stateFreq[b.state] - stateFreq[a.state]);

    const pairs = [];
    orderedNonSp.forEach(u => {
      this.shuffle([1, 2, 3, 4]).forEach(q => pairs.push([u, q]));
    });

    const solveCell = (idx) => {
      if (steps++ > MAX_STEPS) return false;
      if (idx === pairs.length) {
        return Object.values(remRow).every(v => v === 0) && Object.values(remCol).every(v => v === 0);
      }

      const [u, q] = pairs[idx];
      const uId = u.id;
      const st = u.state;

      if (remRow[uId] === 0 || remCol[q] === 0) {
        return solveCell(idx + 1);
      }

      let remRowSlotsForU = 0;
      let remColSlotsForQ = 0;
      for (let k = idx + 1; k < pairs.length; k++) {
        if (pairs[k][0].id === uId) remRowSlotsForU += 2;
        if (pairs[k][1] === q) remColSlotsForQ += 2;
      }

      const maxByState = stateCap[st][q] - stateUsed[st][q];
      const maxVal = Math.min(2, remRow[uId], remCol[q], maxByState);
      const minVal = Math.max(0, remRow[uId] - remRowSlotsForU, remCol[q] - remColSlotsForQ);
      if (minVal > maxVal) return false;

      const vals = [];
      for (let v = minVal; v <= maxVal; v++) vals.push(v);

      for (const v of this.shuffle(vals)) {
        alloc[uId][q] = v;
        remRow[uId] -= v;
        remCol[q] -= v;
        stateUsed[st][q] += v;

        if (solveCell(idx + 1)) return true;

        stateUsed[st][q] -= v;
        remRow[uId] += v;
        remCol[q] += v;
        alloc[uId][q] = 0;
      }

      return false;
    };

    return solveCell(0) ? alloc : null;
  }

  matchSpBlock(spHomeSlots, spAwaySlots, nonSpList, nonSpNeedCount, potHome, potAway, playedSet, pairKey, addEdge, removeLastEdge, getStateCount) {
    const slots = [
      ...spHomeSlots.map(sp => ({ sp, isSpHome: true })),
      ...spAwaySlots.map(sp => ({ sp, isSpHome: false }))
    ];

    let steps = 0;
    const MAX_STEPS = 2500;

    const getCands = (slot) => this.shuffle(nonSpList.filter(u => {
      if (nonSpNeedCount[u.id] <= 0) return false;
      if (playedSet.has(pairKey(slot.sp.id, u.id))) return false;
      // TRAVA CORRIGIDA: Time de SP também só pode enfrentar no máximo 2 times de cada outro estado!
      if (getStateCount(slot.sp.id, u.state) >= 2) return false;
      if (slot.isSpHome) {
        return potAway[u.id][slot.sp.pot] < 2;
      } else {
        return potHome[u.id][slot.sp.pot] < 2;
      }
    }));

    const backtrack = (remSlots) => {
      if (steps++ > MAX_STEPS) return false;
      if (remSlots.length === 0) return true;

      let bestIdx = 0, bestCands = null;
      for (let i = 0; i < remSlots.length; i++) {
        const c = getCands(remSlots[i]);
        if (c.length === 0) return false;
        if (!bestCands || c.length < bestCands.length) {
          bestCands = c; bestIdx = i;
          if (c.length === 1) break;
        }
      }

      const current = remSlots[bestIdx];
      const nextRem = remSlots.filter((_, idx) => idx !== bestIdx);

      for (const u of bestCands) {
        if (current.isSpHome) addEdge(current.sp.id, u.id);
        else addEdge(u.id, current.sp.id);
        nonSpNeedCount[u.id]--;

        if (backtrack(nextRem)) return true;

        nonSpNeedCount[u.id]++;
        removeLastEdge();
      }
      return false;
    };

    return backtrack(slots);
  }

  solveNonSpPotPair(pA, pB, potHome, potAway, canAddEdge, addEdge, removeLastEdge) {
    const teamsA = this.teams.filter(t => t.pot === pA && t.state !== "SP");
    const teamsB = this.teams.filter(t => t.pot === pB && t.state !== "SP");

    const homeSlots = [];
    teamsA.forEach(t => {
      const missing = 2 - potHome[t.id][pB];
      for (let i = 0; i < missing; i++) homeSlots.push({ homeId: t.id, targetPot: pB });
    });

    if (pA !== pB) {
      teamsB.forEach(t => {
        const missing = 2 - potHome[t.id][pA];
        for (let i = 0; i < missing; i++) homeSlots.push({ homeId: t.id, targetPot: pA });
      });
    }

    let steps = 0;
    const MAX_STEPS = 2000;

    const getCandidates = (slot) => {
      const pool = slot.targetPot === pB ? teamsB : teamsA;
      return this.shuffle(pool.filter(opp => canAddEdge(slot.homeId, opp.id)));
    };

    const backtrack = (remainingSlots) => {
      if (steps++ > MAX_STEPS) return false;
      if (remainingSlots.length === 0) return true;

      let bestIdx = 0, bestCandidates = null;
      for (let i = 0; i < remainingSlots.length; i++) {
        const cands = getCandidates(remainingSlots[i]);
        if (cands.length === 0) return false;
        if (!bestCandidates || cands.length < bestCandidates.length) {
          bestCandidates = cands; bestIdx = i;
          if (cands.length === 1) break;
        }
      }

      const currentSlot = remainingSlots[bestIdx];
      const nextRemaining = remainingSlots.filter((_, idx) => idx !== bestIdx);

      for (const opp of bestCandidates) {
        addEdge(currentSlot.homeId, opp.id);
        if (backtrack(nextRemaining)) return true;
        removeLastEdge();
      }
      return false;
    };

    return backtrack(homeSlots);
  }

  // AUDITORIA COMPLETA: Impede qualquer sorteio fora do regulamento de passar
  validateGraph(edges) {
    if (edges.length !== 320) return false;

    const seen = new Set();
    const homePot = {};
    const awayPot = {};
    const stateCounts = {};
    const spPerPot = {};
    const big4Count = { COR: 0, PAL: 0, SAO: 0, SAN: 0 };
    const spBig4Set = new Set(["COR", "PAL", "SAO", "SAN"]);
    const rjSet = new Set(["FLA", "FLU", "VAS", "BOT"]);
    let rjDerbies = 0;

    this.teams.forEach(t => {
      homePot[t.id] = { 1: 0, 2: 0, 3: 0, 4: 0 };
      awayPot[t.id] = { 1: 0, 2: 0, 3: 0, 4: 0 };
      stateCounts[t.id] = {};
      spPerPot[t.id] = { 1: 0, 2: 0, 3: 0, 4: 0 };
    });

    const mandatorySingle = new Set(["CAM-CRU", "CAP-CFC", "BAH-VIT", "FOR-CEA", "CHA-CRI", "GRE-INT"]);
    let foundMandatory = 0;

    for (const e of edges) {
      if (e.homeId === e.awayId) return false;
      const key = e.homeId < e.awayId ? `${e.homeId}-${e.awayId}` : `${e.awayId}-${e.homeId}`;
      if (seen.has(key)) return false;
      seen.add(key);

      const h = this.teamById.get(e.homeId);
      const a = this.teamById.get(e.awayId);

      homePot[h.id][a.pot]++;
      awayPot[a.id][h.pot]++;

      stateCounts[h.id][a.state] = (stateCounts[h.id][a.state] || 0) + 1;
      stateCounts[a.id][h.state] = (stateCounts[a.id][h.state] || 0) + 1;

      if (h.state !== "SP" && a.state === "SP") spPerPot[h.id][a.pot]++;
      if (a.state !== "SP" && h.state === "SP") spPerPot[a.id][h.pot]++;

      const sKey1 = `${h.short}-${a.short}`;
      const sKey2 = `${a.short}-${h.short}`;
      if (mandatorySingle.has(sKey1) || mandatorySingle.has(sKey2)) foundMandatory++;

      if (rjSet.has(h.short) && rjSet.has(a.short)) rjDerbies++;
      if (spBig4Set.has(h.short) && spBig4Set.has(a.short)) {
        big4Count[h.short]++;
        big4Count[a.short]++;
      }
    }

    if (foundMandatory !== 6) return false;
    if (rjDerbies !== 2) return false;
    if (Object.values(big4Count).some(c => c !== 1)) return false;

    for (const t of this.teams) {
      for (let p = 1; p <= 4; p++) {
        if (homePot[t.id][p] !== 2 || awayPot[t.id][p] !== 2) return false;
      }

      const sc = stateCounts[t.id];
      if (t.state === "SP") {
        if ((sc["SP"] || 0) > 3) return false;
        for (const [st, count] of Object.entries(sc)) {
          if (st !== "SP" && count > 2) return false;
        }
      } else {
        if ((sc[t.state] || 0) > 1) return false;
        if ((sc["SP"] || 0) > 5) return false;
        for (let p = 1; p <= 4; p++) {
          if (spPerPot[t.id][p] > 2) return false;
        }
        for (const [st, count] of Object.entries(sc)) {
          if (st !== t.state && st !== "SP" && count > 2) return false;
        }
      }
    }

    return true;
  }

  getTeamSlots(teamId) {
    const teamMatches = this.matches.filter(m => m.homeId === teamId || m.awayId === teamId);

    const formatted = teamMatches.map(m => {
      const isHome = m.homeId === teamId;
      const oppId = isHome ? m.awayId : m.homeId;
      const opponent = this.teamById.get(oppId);
      return {
        matchId: m.id,
        opponent,
        oppPot: opponent.pot,
        venue: isHome ? 'C' : 'F',
        revealed: m.revealed
      };
    });

    formatted.sort((a, b) => {
      if (a.oppPot !== b.oppPot) return a.oppPot - b.oppPot;
      if (a.venue !== b.venue) return a.venue === 'C' ? -1 : 1;
      return a.opponent.cbfRank - b.opponent.cbfRank;
    });

    return formatted;
  }

  revealMatch(matchId) {
    const match = this.matches.find(m => m.id === matchId);
    if (match) match.revealed = true;
  }

  saveState(selectedTeamId) {
    if (!this.drawId) {
      this.drawId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
    }
    const payload = {
      drawId: this.drawId,
      matches: this.matches,
      drawnTeams: Array.from(this.drawnTeams),
      completedTeams: Array.from(this.completedTeams),
      currentPot: this.currentPot,
      selectedTeamId
    };
    localStorage.setItem('brasileirao2027_draw_v4', JSON.stringify(payload));
  }

  loadState() {
    localStorage.removeItem('brasileirao2027_draw_v1');
    localStorage.removeItem('brasileirao2027_draw_v2');
    localStorage.removeItem('brasileirao2027_draw_v3');
    const raw = localStorage.getItem('brasileirao2027_draw_v4');
    if (!raw) return null;
    try {
      const data = JSON.parse(raw);
      if (!data.matches || data.matches.length !== 320) return null;
      this.drawId = data.drawId || 'legacy';
      this.matches = data.matches;
      this.drawnTeams = new Set(data.drawnTeams || []);
      this.completedTeams = new Set(data.completedTeams || []);
      this.currentPot = data.currentPot || 1;
      return data.selectedTeamId || null;
    } catch {
      return null;
    }
  }

  clearState() {
    localStorage.removeItem('brasileirao2027_draw_v3');
    localStorage.removeItem('brasileirao2027_draw_v4');
    localStorage.removeItem('brasileirao2027_schedule_v1');
    localStorage.removeItem('brasileirao2027_schedule_v2');
    localStorage.removeItem('brasileirao2027_schedule_v3');
    localStorage.removeItem('brasileirao2027_schedule_draw_id');
  }
}