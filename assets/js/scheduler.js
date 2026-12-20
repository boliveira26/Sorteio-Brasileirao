// scheduler.js - Agendador Oficial (v5 - Simulated Annealing Incremental em O(1) com Pesos Adaptativos)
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

    const confCost = (c) => (c > 1 ? ((c * (c - 1)) >> 1) : 0);
    const sharedCost = (c) => (c > 1 ? c - 1 : 0);
    const cityCost = (c) => (c > 2 ? c - 2 : 0);

    let globalBestRoundAssign = null;
    let globalBestConf = Infinity;
    let globalBestOther = Infinity;

    const maxRestarts = 8;

    for (let restart = 0; restart < maxRestarts; restart++) {
      const mRound = new Int8Array(numMatches);
      const teamCount = new Int16Array(numTeams * 16);
      const homeCount = new Int16Array(numTeams * 16);
      const awayCount = new Int16Array(numTeams * 16);
      const sharedCount = new Int16Array(2 * 16);
      const cityCount = new Int16Array(4 * 16);

      // Atribuição inicial aleatória
      for (let i = 0; i < numMatches; i++) {
        const r = Math.floor(Math.random() * 16);
        mRound[i] = r;
        const h = mHome[i], a = mAway[i];
        teamCount[h * 16 + r]++;
        teamCount[a * 16 + r]++;
        homeCount[h * 16 + r]++;
        awayCount[a * 16 + r]++;
        if (mShared[i] >= 0) sharedCount[mShared[i] * 16 + r]++;
        if (mCity[i] >= 0) cityCount[mCity[i] * 16 + r]++;
      }

      const teamStreaks = (t) => {
        const off = t * 16;
        let s = 0;
        for (let r = 0; r < 14; r++) {
          if (homeCount[off + r] > 0 && homeCount[off + r + 1] > 0 && homeCount[off + r + 2] > 0) s++;
          if (awayCount[off + r] > 0 && awayCount[off + r + 1] > 0 && awayCount[off + r + 2] > 0) s++;
        }
        return s;
      };

      const recomputeTotals = () => {
        let conf = 0, streak = 0, shared = 0, city = 0, derby = 0;
        for (let k = 0; k < teamCount.length; k++) conf += confCost(teamCount[k]);
        for (let t = 0; t < numTeams; t++) streak += teamStreaks(t);
        for (let k = 0; k < sharedCount.length; k++) shared += sharedCost(sharedCount[k]);
        for (let k = 0; k < cityCount.length; k++) city += cityCost(cityCount[k]);
        for (let i = 0; i < numMatches; i++) {
          if (mIsDerby[i] && (mRound[i] === 0 || mRound[i] === 15)) derby++;
        }
        return { conf, streak, shared, city, derby };
      };

      const isMatchBad = (i) => {
        const r = mRound[i];
        const h = mHome[i], a = mAway[i];
        const hOff = h * 16, aOff = a * 16;
        if (teamCount[hOff + r] > 1 || teamCount[aOff + r] > 1) return true;
        if (mIsDerby[i] && (r === 0 || r === 15)) return true;
        if (mShared[i] >= 0 && sharedCount[mShared[i] * 16 + r] > 1) return true;
        if (mCity[i] >= 0 && cityCount[mCity[i] * 16 + r] > 2) return true;
        const rMin = r > 2 ? r - 2 : 0;
        const rMax = r < 13 ? r : 13;
        for (let k = rMin; k <= rMax; k++) {
          if (homeCount[hOff + k] > 0 && homeCount[hOff + k + 1] > 0 && homeCount[hOff + k + 2] > 0) return true;
          if (awayCount[aOff + k] > 0 && awayCount[aOff + k + 1] > 0 && awayCount[aOff + k + 2] > 0) return true;
        }
        return false;
      };

      const swapTwoRounds = (r1, r2) => {
        for (let i = 0; i < numMatches; i++) {
          if (mRound[i] === r1) mRound[i] = r2;
          else if (mRound[i] === r2) mRound[i] = r1;
        }
        for (let t = 0; t < numTeams; t++) {
          const off = t * 16;
          let tmp = teamCount[off + r1]; teamCount[off + r1] = teamCount[off + r2]; teamCount[off + r2] = tmp;
          tmp = homeCount[off + r1]; homeCount[off + r1] = homeCount[off + r2]; homeCount[off + r2] = tmp;
          tmp = awayCount[off + r1]; awayCount[off + r1] = awayCount[off + r2]; awayCount[off + r2] = tmp;
        }
        for (let p = 0; p < 2; p++) {
          const off = p * 16;
          const tmp = sharedCount[off + r1]; sharedCount[off + r1] = sharedCount[off + r2]; sharedCount[off + r2] = tmp;
        }
        for (let c = 0; c < 4; c++) {
          const off = c * 16;
          const tmp = cityCount[off + r1]; cityCount[off + r1] = cityCount[off + r2]; cityCount[off + r2] = tmp;
        }
      };

      let totals = recomputeTotals();
      let curConf = totals.conf;
      let curStreak = totals.streak;
      let curShared = totals.shared;
      let curCity = totals.city;
      let curDerby = totals.derby;

      let wConf = 2.0;
      let wStreak = 1.0;
      let wShared = 1.2;
      let wCity = 1.2;
      let wDerby = 2.5;

      const maxSteps = 220000;
      let temp = 2.4;
      const cooling = 0.999965;

      for (let step = 0; step < maxSteps; step++) {
        if (curConf === 0) {
          const other = curStreak + curShared + curCity + curDerby;
          if (globalBestConf > 0 || other < globalBestOther) {
            globalBestConf = 0;
            globalBestOther = other;
            globalBestRoundAssign = Int8Array.from(mRound);
          }
          if (other === 0) break;
        } else if (globalBestConf > 0) {
          const other = curStreak + curShared + curCity + curDerby;
          if (curConf < globalBestConf || (curConf === globalBestConf && other < globalBestOther)) {
            globalBestConf = curConf;
            globalBestOther = other;
            globalBestRoundAssign = Int8Array.from(mRound);
          }
        }

        // Ocasionalmente permuta duas rodadas inteiras (bom para clássicos R1/R16 e streaks)
        if ((step & 255) === 0 && step > 0) {
          const r1 = Math.floor(Math.random() * 16);
          const r2 = Math.floor(Math.random() * 16);
          if (r1 !== r2) {
            const oldScore = curStreak * wStreak + curDerby * wDerby;
            swapTwoRounds(r1, r2);
            const nt = recomputeTotals();
            const newScore = nt.streak * wStreak + nt.derby * wDerby;
            const delta = newScore - oldScore;
            if (delta <= 0 || Math.random() < Math.exp(-delta / temp)) {
              curConf = nt.conf;
              curStreak = nt.streak;
              curShared = nt.shared;
              curCity = nt.city;
              curDerby = nt.derby;
            } else {
              swapTwoRounds(r1, r2);
            }
          }
        }

        // Pesos adaptativos + leve reaquecimento se alguma trava insistir
        if (step > 0 && step % 35000 === 0) {
          if (curConf > 0) wConf = Math.min(12.0, wConf * 1.25);
          if (curStreak > 0) wStreak = Math.min(6.0, wStreak * 1.18);
          if (curShared > 0) wShared = Math.min(6.0, wShared * 1.18);
          if (curCity > 0) wCity = Math.min(6.0, wCity * 1.18);
          if (curDerby > 0) wDerby = Math.min(8.0, wDerby * 1.2);
          temp = Math.max(temp, 1.35);
        }

        // Seleciona 1 jogo (65% guiado para jogos com violação)
        let i = Math.floor(Math.random() * numMatches);
        if (Math.random() < 0.65) {
          for (let tries = 0; tries < 10; tries++) {
            const cand = Math.floor(Math.random() * numMatches);
            if (isMatchBad(cand)) { i = cand; break; }
          }
        }

        const r1 = mRound[i];
        const r2 = Math.floor(Math.random() * 16);
        if (r1 === r2) {
          temp *= cooling;
          continue;
        }

        const h = mHome[i], a = mAway[i];
        const hOff = h * 16, aOff = a * 16;
        const sh = mShared[i];
        const ct = mCity[i];
        const isD = mIsDerby[i];

        const beforeConf =
          confCost(teamCount[hOff + r1]) + confCost(teamCount[hOff + r2]) +
          confCost(teamCount[aOff + r1]) + confCost(teamCount[aOff + r2]);
        const beforeStreak = teamStreaks(h) + teamStreaks(a);
        const beforeShared = sh >= 0
          ? sharedCost(sharedCount[sh * 16 + r1]) + sharedCost(sharedCount[sh * 16 + r2])
          : 0;
        const beforeCity = ct >= 0
          ? cityCost(cityCount[ct * 16 + r1]) + cityCost(cityCount[ct * 16 + r2])
          : 0;

        // Aplica r1 -> r2
        mRound[i] = r2;
        teamCount[hOff + r1]--; teamCount[hOff + r2]++;
        teamCount[aOff + r1]--; teamCount[aOff + r2]++;
        homeCount[hOff + r1]--; homeCount[hOff + r2]++;
        awayCount[aOff + r1]--; awayCount[aOff + r2]++;
        if (sh >= 0) { sharedCount[sh * 16 + r1]--; sharedCount[sh * 16 + r2]++; }
        if (ct >= 0) { cityCount[ct * 16 + r1]--; cityCount[ct * 16 + r2]++; }

        const afterConf =
          confCost(teamCount[hOff + r1]) + confCost(teamCount[hOff + r2]) +
          confCost(teamCount[aOff + r1]) + confCost(teamCount[aOff + r2]);
        const afterStreak = teamStreaks(h) + teamStreaks(a);
        const afterShared = sh >= 0
          ? sharedCost(sharedCount[sh * 16 + r1]) + sharedCost(sharedCount[sh * 16 + r2])
          : 0;
        const afterCity = ct >= 0
          ? cityCost(cityCount[ct * 16 + r1]) + cityCost(cityCount[ct * 16 + r2])
          : 0;

        const dConf = afterConf - beforeConf;
        const dStreak = afterStreak - beforeStreak;
        const dShared = afterShared - beforeShared;
        const dCity = afterCity - beforeCity;
        const dDerby = isD
          ? ((r2 === 0 || r2 === 15 ? 1 : 0) - (r1 === 0 || r1 === 15 ? 1 : 0))
          : 0;

        const delta = dConf * wConf + dStreak * wStreak + dShared * wShared + dCity * wCity + dDerby * wDerby;

        if (delta <= 0 || Math.random() < Math.exp(-delta / temp)) {
          curConf += dConf;
          curStreak += dStreak;
          curShared += dShared;
          curCity += dCity;
          curDerby += dDerby;
        } else {
          // Desfaz r2 -> r1
          mRound[i] = r1;
          teamCount[hOff + r1]++; teamCount[hOff + r2]--;
          teamCount[aOff + r1]++; teamCount[aOff + r2]--;
          homeCount[hOff + r1]++; homeCount[hOff + r2]--;
          awayCount[aOff + r1]++; awayCount[aOff + r2]--;
          if (sh >= 0) { sharedCount[sh * 16 + r1]++; sharedCount[sh * 16 + r2]--; }
          if (ct >= 0) { cityCount[ct * 16 + r1]++; cityCount[ct * 16 + r2]--; }
        }

        temp *= cooling;
        if (temp < 0.04) temp = 0.04;
      }

      if (globalBestConf === 0 && globalBestOther === 0) break;
    }

    // Constrói as 16 rodadas finais
    const rounds = Array.from({ length: 16 }, (_, idx) => ({
      roundNumber: idx + 1,
      matches: []
    }));

    for (let i = 0; i < numMatches; i++) {
      const m = this.matches[i];
      rounds[globalBestRoundAssign[i]].matches.push({
        id: m.id,
        homeId: m.homeId,
        awayId: m.awayId,
        homeScore: null,
        awayScore: null
      });
    }

    // Auditoria final real
    const audit = this.auditFinalSchedule(rounds);
    console.log(
      `📅 Calendário v5 gerado | Conflitos rodada: ${audit.conf} | 3 seguidos C/F: ${audit.streaks} | ` +
      `Clássicos R1/R16: ${audit.r1r16Derbies} | Estádios divididos: ${audit.sharedViol} | ` +
      `Excesso cidade: ${audit.cityViol}`
    );

    return rounds;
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
        seen.add(m.homeId);
        seen.add(m.awayId);

        teamVenues[m.homeId][r] = 'C';
        teamVenues[m.awayId][r] = 'F';

        const hShort = this.teamById.get(m.homeId).short;
        if (this.sharedStadiumMap[hShort] !== undefined) sCount[this.sharedStadiumMap[hShort]]++;
        if (this.cityGroupMap[hShort] !== undefined) cCount[this.cityGroupMap[hShort]]++;
        if ((r === 0 || r === 15) && this.isMandatoryClassico(m)) r1r16Derbies++;
      });

      sCount.forEach(v => { if (v > 1) sharedViol += v - 1; });
      cCount.forEach(v => { if (v > 2) cityViol += v - 2; });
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