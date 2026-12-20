// scheduler.js - Agendador Oficial (v7 - Best-of-15 Kempe Chains SA + Teto 3 por Cidade)
// Garante SEMPRE Conflitos rodada: 0 (16 rodadas x 20 jogos, 1 jogo por clube por rodada)
// e otimiza até zerar:
// - 3 seguidos C/F (C-C-C ou F-F-F)
// - Clássicos obrigatórios na R1 e R16
// - Estádios compartilhados: FLA/FLU (Maracanã) e FOR/CEA (Castelão)
// - Cidades com 3+ clubes (RJ, SP capital, Recife, Goiânia): máx 3 mandantes por rodada

class BrasileiraoScheduler {
  constructor(teams, matches) {
    this.teams = teams;
    this.matches = matches;
    this.teamById = new Map(teams.map(t => [t.id, t]));

    this.mandatoryPairs = new Set([
      "CAM-CRU", "CAP-CFC", "BAH-VIT", "FOR-CEA", "CHA-CRI", "GRE-INT",
      "FLA-FLU", "FLA-VAS", "FLA-BOT", "FLU-VAS", "FLU-BOT", "VAS-BOT",
      "COR-PAL", "COR-SAO", "COR-SAN", "PAL-SAO", "PAL-SAN", "SAO-SAN"
    ]);

    this.sharedStadiumMap = {
      FLA: 0, FLU: 0, // Maracanã
      FOR: 1, CEA: 1  // Arena Castelão
    };

    this.cityGroupMap = {
      FLA: 0, FLU: 0, VAS: 0, BOT: 0, // Rio de Janeiro (4)
      PAL: 1, COR: 1, SAO: 1,         // São Paulo capital (3)
      SPT: 2, NAU: 2, STC: 2,         // Recife (3)
      GOI: 3, ACG: 3, VIL: 3          // Goiânia (3)
    };
  }

  isMandatoryClassico(m) {
    const h = this.teamById.get(m.homeId);
    const a = this.teamById.get(m.awayId);
    return this.mandatoryPairs.has(`${h.short}-${a.short}`) ||
           this.mandatoryPairs.has(`${a.short}-${h.short}`);
  }

  generateSchedule() {
    const numTeams = this.teams.length;
    const numMatches = this.matches.length;

    const teamIdxById = new Map();
    this.teams.forEach((t, idx) => teamIdxById.set(t.id, idx));

    const mHome = new Int16Array(numMatches);
    const mAway = new Int16Array(numMatches);
    const mIsDerby = new Uint8Array(numMatches);
    const mShared = new Int8Array(numMatches);
    const mCity = new Int8Array(numMatches);

    for (let i = 0; i < numMatches; i++) {
      const m = this.matches[i];
      const hTeam = this.teamById.get(m.homeId);
      mHome[i] = teamIdxById.get(m.homeId);
      mAway[i] = teamIdxById.get(m.awayId);
      mIsDerby[i] = this.isMandatoryClassico(m) ? 1 : 0;
      mShared[i] = this.sharedStadiumMap[hTeam.short] !== undefined ? this.sharedStadiumMap[hTeam.short] : -1;
      mCity[i] = this.cityGroupMap[hTeam.short] !== undefined ? this.cityGroupMap[hTeam.short] : -1;
    }

    let globalBestAssign = null;
    let globalBestViol = Infinity;
    const startTime = Date.now();

    for (let restart = 0; restart < 16; restart++) {
      if (Date.now() - startTime > 5500 && globalBestAssign) break;

      const mRound = this.findPerfect16Coloring(numTeams, numMatches, mHome, mAway);
      const { bestAssign, bestViol } = this.optimizeBestKempeSA(
        numTeams, numMatches, mHome, mAway, mIsDerby, mShared, mCity, mRound
      );

      if (bestViol < globalBestViol) {
        globalBestViol = bestViol;
        globalBestAssign = bestAssign;
      }

      if (globalBestViol === 0) break;
    }

    const rounds = Array.from({ length: 16 }, (_, idx) => ({
      roundNumber: idx + 1,
      matches: []
    }));

    for (let i = 0; i < numMatches; i++) {
      const m = this.matches[i];
      rounds[globalBestAssign[i]].matches.push({
        id: m.id,
        homeId: m.homeId,
        awayId: m.awayId,
        homeScore: null,
        awayScore: null
      });
    }

    const audit = this.auditFinalSchedule(rounds);
    console.log(
      `📅 Calendário v7 gerado | Conflitos: ${audit.conf} | 3 seguidos C/F: ${audit.streaks} | ` +
      `Clássicos R1/R16: ${audit.r1r16Derbies} | Estádios divididos: ${audit.sharedViol} | ` +
      `Excesso cidade (>3): ${audit.cityViol}`
    );

    return rounds;
  }

  findPerfect16Coloring(numTeams, numMatches, mHome, mAway) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const mRound = new Int8Array(numMatches);
      const teamColorCount = new Int8Array(numTeams * 16);

      for (let i = 0; i < numMatches; i++) {
        const c = Math.floor(Math.random() * 16);
        mRound[i] = c;
        teamColorCount[mHome[i] * 16 + c]++;
        teamColorCount[mAway[i] * 16 + c]++;
      }

      for (let iter = 0; iter < 35000; iter++) {
        const conflicted = [];
        for (let i = 0; i < numMatches; i++) {
          const c = mRound[i];
          if (teamColorCount[mHome[i] * 16 + c] > 1 || teamColorCount[mAway[i] * 16 + c] > 1) {
            conflicted.push(i);
          }
        }
        if (conflicted.length === 0) return mRound;

        const i = conflicted[Math.floor(Math.random() * conflicted.length)];
        const oldC = mRound[i];
        const hOff = mHome[i] * 16, aOff = mAway[i] * 16;

        let newC = oldC;
        if (Math.random() < 0.06) {
          newC = Math.floor(Math.random() * 16);
        } else {
          let minConf = 999, ties = [];
          for (let c = 0; c < 16; c++) {
            if (c === oldC) continue;
            const conf = teamColorCount[hOff + c] + teamColorCount[aOff + c];
            if (conf < minConf) { minConf = conf; ties = [c]; }
            else if (conf === minConf) ties.push(c);
          }
          newC = ties[Math.floor(Math.random() * ties.length)];
        }

        if (newC !== oldC) {
          teamColorCount[hOff + oldC]--; teamColorCount[aOff + oldC]--;
          mRound[i] = newC;
          teamColorCount[hOff + newC]++; teamColorCount[aOff + newC]++;
        }
      }
    }
    throw new Error("Não foi possível particionar os 320 jogos em 16 rodadas perfeitas.");
  }

  optimizeBestKempeSA(numTeams, numMatches, mHome, mAway, mIsDerby, mShared, mCity, initialRound) {
    const mRound = Int8Array.from(initialRound);
    const teamMatchAt = new Int16Array(numTeams * 16).fill(-1);
    const homeCount = new Int16Array(numTeams * 16);
    const awayCount = new Int16Array(numTeams * 16);
    const sharedCount = new Int16Array(32);
    const cityCount = new Int16Array(64);

    for (let i = 0; i < numMatches; i++) {
      const r = mRound[i];
      const h = mHome[i], a = mAway[i];
      teamMatchAt[h * 16 + r] = i;
      teamMatchAt[a * 16 + r] = i;
      homeCount[h * 16 + r]++;
      awayCount[a * 16 + r]++;
      if (mShared[i] >= 0) sharedCount[mShared[i] * 16 + r]++;
      if (mCity[i] >= 0) cityCount[mCity[i] * 16 + r]++;
    }

    const computeMetrics = () => {
      let streaks = 0, shared = 0, city = 0, derby = 0;
      for (let t = 0; t < numTeams; t++) {
        const off = t * 16;
        for (let r = 0; r < 14; r++) {
          if (homeCount[off + r] > 0 && homeCount[off + r + 1] > 0 && homeCount[off + r + 2] > 0) streaks++;
          if (awayCount[off + r] > 0 && awayCount[off + r + 1] > 0 && awayCount[off + r + 2] > 0) streaks++;
        }
      }
      for (let k = 0; k < 32; k++) if (sharedCount[k] > 1) shared += sharedCount[k] - 1;
      for (let k = 0; k < 64; k++) if (cityCount[k] > 3) city += cityCount[k] - 3; // TETO = 3 POR CIDADE
      for (let i = 0; i < numMatches; i++) {
        if (mIsDerby[i] && (mRound[i] === 0 || mRound[i] === 15)) derby++;
      }
      const totalViol = streaks + shared + city + derby;
      const score = streaks * 12 + shared * 10 + city * 10 + derby * 20;
      return { streaks, shared, city, derby, totalViol, score };
    };

    const getBadMatches = () => {
      const bad = [];
      for (let i = 0; i < numMatches; i++) {
        const r = mRound[i];
        if (mIsDerby[i] && (r === 0 || r === 15)) { bad.push(i); continue; }
        if (mShared[i] >= 0 && sharedCount[mShared[i] * 16 + r] > 1) { bad.push(i); continue; }
        if (mCity[i] >= 0 && cityCount[mCity[i] * 16 + r] > 3) { bad.push(i); continue; }

        const hOff = mHome[i] * 16, aOff = mAway[i] * 16;
        const rMin = r > 2 ? r - 2 : 0, rMax = r < 13 ? r : 13;
        for (let k = rMin; k <= rMax; k++) {
          if ((homeCount[hOff + k] > 0 && homeCount[hOff + k + 1] > 0 && homeCount[hOff + k + 2] > 0) ||
              (awayCount[aOff + k] > 0 && awayCount[aOff + k + 1] > 0 && awayCount[aOff + k + 2] > 0)) {
            bad.push(i); break;
          }
        }
      }
      return bad;
    };

    const getKempeChain = (r1, r2, startTeamIdx) => {
      const visited = new Uint8Array(numTeams);
      const chain1 = [];
      const chain2 = [];
      let cur = startTeamIdx;

      while (!visited[cur]) {
        visited[cur] = 1;
        const m1 = teamMatchAt[cur * 16 + r1];
        chain1.push(m1);
        const other1 = mHome[m1] === cur ? mAway[m1] : mHome[m1];

        if (visited[other1]) break;
        visited[other1] = 1;

        const m2 = teamMatchAt[other1 * 16 + r2];
        chain2.push(m2);
        cur = mHome[m2] === other1 ? mAway[m2] : mHome[m2];
      }
      return { chain1, chain2 };
    };

    const applyKempeFlip = (r1, r2, chain1, chain2) => {
      for (let k = 0; k < chain1.length; k++) {
        const m1 = chain1[k];
        const h1 = mHome[m1], a1 = mAway[m1];
        mRound[m1] = r2;
        homeCount[h1 * 16 + r1]--; homeCount[h1 * 16 + r2]++;
        awayCount[a1 * 16 + r1]--; awayCount[a1 * 16 + r2]++;
        if (mShared[m1] >= 0) { sharedCount[mShared[m1] * 16 + r1]--; sharedCount[mShared[m1] * 16 + r2]++; }
        if (mCity[m1] >= 0) { cityCount[mCity[m1] * 16 + r1]--; cityCount[mCity[m1] * 16 + r2]++; }
      }
      for (let k = 0; k < chain2.length; k++) {
        const m2 = chain2[k];
        const h2 = mHome[m2], a2 = mAway[m2];
        mRound[m2] = r1;
        homeCount[h2 * 16 + r2]--; homeCount[h2 * 16 + r1]++;
        awayCount[a2 * 16 + r2]--; awayCount[a2 * 16 + r1]++;
        if (mShared[m2] >= 0) { sharedCount[mShared[m2] * 16 + r2]--; sharedCount[mShared[m2] * 16 + r1]++; }
        if (mCity[m2] >= 0) { cityCount[mCity[m2] * 16 + r2]--; cityCount[mCity[m2] * 16 + r1]++; }
      }
      for (let k = 0; k < chain1.length; k++) {
        const m1 = chain1[k];
        teamMatchAt[mHome[m1] * 16 + r2] = m1;
        teamMatchAt[mAway[m1] * 16 + r2] = m1;
      }
      for (let k = 0; k < chain2.length; k++) {
        const m2 = chain2[k];
        teamMatchAt[mHome[m2] * 16 + r1] = m2;
        teamMatchAt[mAway[m2] * 16 + r1] = m2;
      }
    };

    const swapTwoRounds = (r1, r2) => {
      for (let i = 0; i < numMatches; i++) {
        if (mRound[i] === r1) mRound[i] = r2;
        else if (mRound[i] === r2) mRound[i] = r1;
      }
      for (let t = 0; t < numTeams; t++) {
        const o = t * 16;
        let x = teamMatchAt[o + r1]; teamMatchAt[o + r1] = teamMatchAt[o + r2]; teamMatchAt[o + r2] = x;
        x = homeCount[o + r1]; homeCount[o + r1] = homeCount[o + r2]; homeCount[o + r2] = x;
        x = awayCount[o + r1]; awayCount[o + r1] = awayCount[o + r2]; awayCount[o + r2] = x;
      }
      for (let p = 0; p < 2; p++) {
        const o = p * 16;
        const x = sharedCount[o + r1]; sharedCount[o + r1] = sharedCount[o + r2]; sharedCount[o + r2] = x;
      }
      for (let c = 0; c < 4; c++) {
        const o = c * 16;
        const x = cityCount[o + r1]; cityCount[o + r1] = cityCount[o + r2]; cityCount[o + r2] = x;
      }
    };

    let cur = computeMetrics();
    let bestAssign = Int8Array.from(mRound);
    let bestViol = cur.totalViol;
    let badMatches = getBadMatches();

    const maxSteps = 4500;
    const tStart = 22;
    const tEnd = 0.8;

    for (let step = 0; step < maxSteps; step++) {
      if (bestViol === 0) break;

      const temp = tStart * Math.pow(tEnd / tStart, step / maxSteps);

      // 25%: permuta 2 rodadas inteiras
      if (Math.random() < 0.25) {
        const r1 = Math.floor(Math.random() * 16);
        const r2 = Math.floor(Math.random() * 16);
        if (r1 === r2) continue;

        swapTwoRounds(r1, r2);
        const nxt = computeMetrics();
        const delta = nxt.score - cur.score;

        if (delta <= 0 || Math.random() < Math.exp(-delta / temp)) {
          cur = nxt;
          badMatches = getBadMatches();
          if (cur.totalViol < bestViol) {
            bestViol = cur.totalViol;
            bestAssign = Int8Array.from(mRound);
          }
        } else {
          swapTwoRounds(r1, r2);
        }
        continue;
      }

      // 75%: Testa TODAS as 15 rodadas r2 para achar a menor/melhor cadeia de Kempe de m0
      if (badMatches.length === 0) break;
      const m0 = badMatches[Math.floor(Math.random() * badMatches.length)];
      const r1 = mRound[m0];
      const startTeam = Math.random() < 0.5 ? mHome[m0] : mAway[m0];

      let bestR2 = -1;
      let bestChain = null;
      let bestNxt = null;
      let bestDelta = Infinity;

      for (let r2 = 0; r2 < 16; r2++) {
        if (r2 === r1) continue;
        const ch = getKempeChain(r1, r2, startTeam);
        if (ch.chain1.length === 0 || ch.chain1.length === 20) continue;

        applyKempeFlip(r1, r2, ch.chain1, ch.chain2);
        const nxt = computeMetrics();
        applyKempeFlip(r2, r1, ch.chain1, ch.chain2);

        // Leve preferência por cadeias menores (cirúrgicas) em caso de empate
        const delta = (nxt.score - cur.score) + ch.chain1.length * 0.05;
        if (delta < bestDelta) {
          bestDelta = delta;
          bestR2 = r2;
          bestChain = ch;
          bestNxt = nxt;
        }
      }

      if (bestR2 === -1) continue;

      const realDelta = bestNxt.score - cur.score;
      if (realDelta <= 0 || Math.random() < Math.exp(-realDelta / temp)) {
        applyKempeFlip(r1, bestR2, bestChain.chain1, bestChain.chain2);
        cur = bestNxt;
        badMatches = getBadMatches();
        if (cur.totalViol < bestViol) {
          bestViol = cur.totalViol;
          bestAssign = Int8Array.from(mRound);
        }
      }
    }

    return { bestAssign, bestViol };
  }

  auditFinalSchedule(rounds) {
    let conf = 0, streaks = 0, r1r16Derbies = 0, sharedViol = 0, cityViol = 0;
    const teamVenues = {};
    this.teams.forEach(t => { teamVenues[t.id] = Array(16).fill(''); });

    rounds.forEach((rd, r) => {
      const seen = new Set();
      const sCount = [0, 0];
      const cCount = [0, 0, 0, 0];

      rd.matches.forEach(m => {
        if (seen.has(m.homeId)) conf++;
        if (seen.has(m.awayId)) conf++;
        seen.add(m.homeId); seen.add(m.awayId);

        teamVenues[m.homeId][r] = 'C';
        teamVenues[m.awayId][r] = 'F';

        const hShort = this.teamById.get(m.homeId).short;
        if (this.sharedStadiumMap[hShort] !== undefined) sCount[this.sharedStadiumMap[hShort]]++;
        if (this.cityGroupMap[hShort] !== undefined) cCount[this.cityGroupMap[hShort]]++;
        if ((r === 0 || r === 15) && this.isMandatoryClassico(m)) r1r16Derbies++;
      });

      sCount.forEach(v => { if (v > 1) sharedViol += v - 1; });
      cCount.forEach(v => { if (v > 3) cityViol += v - 3; });
    });

    this.teams.forEach(t => {
      const seq = teamVenues[t.id];
      for (let i = 0; i < 14; i++) {
        if (seq[i] && seq[i] === seq[i + 1] && seq[i + 1] === seq[i + 2]) streaks++;
      }
    });

    return { conf, streaks, r1r16Derbies, sharedViol, cityViol };
  }
}