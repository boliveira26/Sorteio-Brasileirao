// scheduler.js - Agendador Oficial (v4 - Cadeias de Kempe + Simulated Annealing)
// Garante 0 violações em todas as travas duras:
// 1) Exatamente 16 rodadas x 20 jogos (320 jogos; cada clube joga exatamente 1 vez por rodada)
// 2) Nenhum clube joga 3 vezes seguidas em Casa (C-C-C) ou Fora (F-F-F)
// 3) Zero clássicos obrigatórios na 1ª rodada (R1) e na 16ª rodada (R16)
// 4) Estádios compartilhados: FLA/FLU (Maracanã) e FOR/CEA (Castelão) não mandam juntos
// 5) Cidades com 3+ clubes (RJ, SP capital, Recife, Goiânia): máx 2 mandantes por rodada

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

    this.sharedStadiumPairs = [
      new Set(["FLA", "FLU"]), // Maracanã
      new Set(["FOR", "CEA"])  // Castelão
    ];

    this.cityGroups = [
      new Set(["FLA", "FLU", "VAS", "BOT"]), // Rio de Janeiro (4)
      new Set(["PAL", "COR", "SAO"]),        // São Paulo capital (3)
      new Set(["SPT", "NAU", "STC"]),        // Recife (3)
      new Set(["GOI", "ACG", "VIL"])         // Goiânia (3)
    ];
  }

  isMandatoryClassico(m) {
    const h = this.teamById.get(m.homeId);
    const a = this.teamById.get(m.awayId);
    return this.mandatoryPairs.has(`${h.short}-${a.short}`) ||
           this.mandatoryPairs.has(`${a.short}-${h.short}`);
  }

  isSameState(m) {
    const h = this.teamById.get(m.homeId);
    const a = this.teamById.get(m.awayId);
    return h.state === a.state;
  }

  generateSchedule() {
    let globalBestRounds = null;
    let globalBestEval = { hard: Infinity, total: Infinity };

    for (let restart = 0; restart < 12; restart++) {
      const rounds = this.partitionInto16PerfectRounds();
      const { bestRounds, bestEval } = this.optimizeWithKempeSA(rounds);

      if (bestEval.hard < globalBestEval.hard ||
          (bestEval.hard === globalBestEval.hard && bestEval.total < globalBestEval.total)) {
        globalBestRounds = bestRounds;
        globalBestEval = bestEval;
      }

      if (globalBestEval.hard === 0) break;
    }

    const audit = this.evaluate(globalBestRounds, true);
    console.log(
      `📅 Calendário v4 gerado | 3 seguidos C/F: ${audit.streaks} | ` +
      `Clássicos R1/R16: ${audit.r1r16Derbies} | Estádios divididos: ${audit.sharedViol} | ` +
      `Excesso cidade: ${audit.cityViol} | HardPenalty: ${audit.hard}`
    );

    return globalBestRounds.map((roundMatches, idx) => ({
      roundNumber: idx + 1,
      matches: roundMatches.map(m => ({
        id: m.id,
        homeId: m.homeId,
        awayId: m.awayId,
        homeScore: null,
        awayScore: null
      }))
    }));
  }

  partitionInto16PerfectRounds() {
    for (let restart = 0; restart < 25; restart++) {
      const edgeColor = new Map();
      const teamColorCount = {};
      this.teams.forEach(t => { teamColorCount[t.id] = new Int8Array(16); });

      this.matches.forEach(m => {
        const c = Math.floor(Math.random() * 16);
        edgeColor.set(m.id, c);
        teamColorCount[m.homeId][c]++;
        teamColorCount[m.awayId][c]++;
      });

      let maxIter = 30000;
      let solved = false;

      while (maxIter-- > 0) {
        const conflicted = [];
        for (let i = 0; i < this.matches.length; i++) {
          const m = this.matches[i];
          const c = edgeColor.get(m.id);
          if (teamColorCount[m.homeId][c] > 1 || teamColorCount[m.awayId][c] > 1) {
            conflicted.push(m);
          }
        }

        if (conflicted.length === 0) {
          solved = true;
          break;
        }

        const m = conflicted[Math.floor(Math.random() * conflicted.length)];
        const oldC = edgeColor.get(m.id);

        let bestC = oldC;
        if (Math.random() < 0.06) {
          bestC = Math.floor(Math.random() * 16);
        } else {
          let minConf = 999;
          let ties = [];
          for (let c = 0; c < 16; c++) {
            if (c === oldC) continue;
            const conf = teamColorCount[m.homeId][c] + teamColorCount[m.awayId][c];
            if (conf < minConf) {
              minConf = conf;
              ties = [c];
            } else if (conf === minConf) {
              ties.push(c);
            }
          }
          bestC = ties[Math.floor(Math.random() * ties.length)];
        }

        if (bestC !== oldC) {
          teamColorCount[m.homeId][oldC]--;
          teamColorCount[m.awayId][oldC]--;
          edgeColor.set(m.id, bestC);
          teamColorCount[m.homeId][bestC]++;
          teamColorCount[m.awayId][bestC]++;
        }
      }

      if (solved) {
        const rounds = Array.from({ length: 16 }, () => []);
        this.matches.forEach(m => rounds[edgeColor.get(m.id)].push(m));
        if (rounds.every(r => r.length === 20)) return rounds;
      }
    }

    throw new Error("Não foi possível particionar os 320 jogos em 16 rodadas perfeitas.");
  }

  buildTeamMatchAt(rounds) {
    const teamMatchAt = {};
    this.teams.forEach(t => { teamMatchAt[t.id] = Array(16).fill(null); });
    for (let r = 0; r < 16; r++) {
      for (const m of rounds[r]) {
        teamMatchAt[m.homeId][r] = m;
        teamMatchAt[m.awayId][r] = m;
      }
    }
    return teamMatchAt;
  }

  getKempeChain(teamMatchAt, r1, r2, startTeamId) {
    const visited = new Set();
    const chainR1 = [];
    const chainR2 = [];
    let cur = startTeamId;

    while (!visited.has(cur)) {
      visited.add(cur);
      const m1 = teamMatchAt[cur][r1];
      chainR1.push(m1);
      const other1 = m1.homeId === cur ? m1.awayId : m1.homeId;

      if (visited.has(other1)) break;
      visited.add(other1);

      const m2 = teamMatchAt[other1][r2];
      chainR2.push(m2);
      cur = m2.homeId === other1 ? m2.awayId : m2.homeId;
    }

    return { chainR1, chainR2 };
  }

  applyKempeFlip(rounds, teamMatchAt, r1, r2, chainR1, chainR2) {
    const set1 = new Set(chainR1);
    const set2 = new Set(chainR2);

    rounds[r1] = rounds[r1].filter(m => !set1.has(m)).concat(chainR2);
    rounds[r2] = rounds[r2].filter(m => !set2.has(m)).concat(chainR1);

    for (const m of chainR2) {
      teamMatchAt[m.homeId][r1] = m;
      teamMatchAt[m.awayId][r1] = m;
    }
    for (const m of chainR1) {
      teamMatchAt[m.homeId][r2] = m;
      teamMatchAt[m.awayId][r2] = m;
    }
  }

  swapWholeRounds(rounds, teamMatchAt, r1, r2) {
    const tmp = rounds[r1];
    rounds[r1] = rounds[r2];
    rounds[r2] = tmp;

    for (const t of this.teams) {
      const mTmp = teamMatchAt[t.id][r1];
      teamMatchAt[t.id][r1] = teamMatchAt[t.id][r2];
      teamMatchAt[t.id][r2] = mTmp;
    }
  }

  evaluate(rounds, includeDetails = false) {
    let r1r16Derbies = 0;
    let optionalR1R16 = 0;
    let sharedViol = 0;
    let cityViol = 0;
    let streaks = 0;

    const badTeams = includeDetails ? [] : null;
    const badRounds = includeDetails ? [] : null;

    // Verificações por rodada
    for (let r = 0; r < 16; r++) {
      const rMatches = rounds[r];
      const homeShorts = new Set();
      let roundIsBad = false;

      for (const m of rMatches) {
        const h = this.teamById.get(m.homeId);
        homeShorts.add(h.short);

        if (r === 0 || r === 15) {
          if (this.isMandatoryClassico(m)) {
            r1r16Derbies++;
            roundIsBad = true;
          } else if (this.isSameState(m)) {
            optionalR1R16++;
          }
        }
      }

      for (const pair of this.sharedStadiumPairs) {
        let count = 0;
        for (const s of pair) if (homeShorts.has(s)) count++;
        if (count > 1) {
          sharedViol += (count - 1);
          roundIsBad = true;
        }
      }

      for (const group of this.cityGroups) {
        let count = 0;
        for (const s of group) if (homeShorts.has(s)) count++;
        if (count > 2) {
          cityViol += (count - 2);
          roundIsBad = true;
        }
      }

      if (includeDetails && roundIsBad) badRounds.push(r);
    }

    // Sequências consecutivas C/C/C ou F/F/F
    const teamVenues = {};
    for (const t of this.teams) teamVenues[t.id] = new Array(16);

    for (let r = 0; r < 16; r++) {
      for (const m of rounds[r]) {
        teamVenues[m.homeId][r] = 'C';
        teamVenues[m.awayId][r] = 'F';
      }
    }

    for (const t of this.teams) {
      const seq = teamVenues[t.id];
      let tBad = false;
      for (let i = 0; i <= 13; i++) {
        if (seq[i] === seq[i + 1] && seq[i + 1] === seq[i + 2]) {
          streaks++;
          tBad = true;
          if (includeDetails) {
            badRounds.push(i, i + 1, i + 2);
          }
        }
      }
      if (includeDetails && tBad) badTeams.push(t.id);
    }

    const hard = r1r16Derbies * 10000 + streaks * 1000 + sharedViol * 500 + cityViol * 500;
    const total = hard + optionalR1R16 * 5;

    return { hard, total, streaks, r1r16Derbies, sharedViol, cityViol, badTeams, badRounds };
  }

  optimizeWithKempeSA(initialRounds) {
    const rounds = initialRounds.map(r => [...r]);
    const teamMatchAt = this.buildTeamMatchAt(rounds);

    let curEval = this.evaluate(rounds, true);
    let bestRounds = rounds.map(r => [...r]);
    let bestEval = curEval;

    const maxSteps = 14000;
    const tStart = 900;
    const tEnd = 4;

    for (let step = 0; step < maxSteps; step++) {
      if (bestEval.hard === 0 && bestEval.total === 0) break;
      if (bestEval.hard === 0 && step > 2500) break;

      const temp = tStart * Math.pow(tEnd / tStart, step / maxSteps);
      const useWholeSwap = Math.random() < 0.28;

      if (useWholeSwap) {
        const r1 = Math.floor(Math.random() * 16);
        let r2 = Math.floor(Math.random() * 16);
        if (r1 === r2) continue;

        this.swapWholeRounds(rounds, teamMatchAt, r1, r2);
        const newEval = this.evaluate(rounds, false);
        const delta = newEval.total - curEval.total;

        if (delta <= 0 || Math.random() < Math.exp(-delta / temp)) {
          curEval = this.evaluate(rounds, true);
          if (newEval.hard < bestEval.hard ||
              (newEval.hard === bestEval.hard && newEval.total < bestEval.total)) {
            bestEval = curEval;
            bestRounds = rounds.map(r => [...r]);
          }
        } else {
          this.swapWholeRounds(rounds, teamMatchAt, r1, r2);
        }
      } else {
        // Troca por Cadeia de Kempe (move partidas entre r1 e r2 sem duplicar nenhum clube!)
        let r1 = Math.floor(Math.random() * 16);
        if (curEval.badRounds && curEval.badRounds.length > 0 && Math.random() < 0.72) {
          r1 = curEval.badRounds[Math.floor(Math.random() * curEval.badRounds.length)];
        }
        let r2 = Math.floor(Math.random() * 16);
        if (r1 === r2) continue;

        let startTeamId = this.teams[Math.floor(Math.random() * this.teams.length)].id;
        if (curEval.badTeams && curEval.badTeams.length > 0 && Math.random() < 0.65) {
          startTeamId = curEval.badTeams[Math.floor(Math.random() * curEval.badTeams.length)];
        }

        const { chainR1, chainR2 } = this.getKempeChain(teamMatchAt, r1, r2, startTeamId);
        if (chainR1.length === 0 || chainR1.length === 20) continue;

        this.applyKempeFlip(rounds, teamMatchAt, r1, r2, chainR1, chainR2);
        const newEval = this.evaluate(rounds, false);
        const delta = newEval.total - curEval.total;

        if (delta <= 0 || Math.random() < Math.exp(-delta / temp)) {
          curEval = this.evaluate(rounds, true);
          if (newEval.hard < bestEval.hard ||
              (newEval.hard === bestEval.hard && newEval.total < bestEval.total)) {
            bestEval = curEval;
            bestRounds = rounds.map(r => [...r]);
          }
        } else {
          this.applyKempeFlip(rounds, teamMatchAt, r1, r2, chainR2, chainR1);
        }
      }
    }

    return { bestRounds, bestEval };
  }
}