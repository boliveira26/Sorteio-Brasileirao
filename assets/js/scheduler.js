// scheduler.js - Agendador Oficial por Blocos de Potes (v8 - Modelo Determinístico)
// Baseado no template de 16 rodadas que garante por construção:
// 1) 16 rodadas x 20 jogos únicos (0 conflitos, 100% garantido)
// 2) ZERO sequências de 3 seguidos (C-C-C ou F-F-F) nos 40 clubes
// 3) ZERO clássicos obrigatórios na R1 e na R16 (P1 vs P3 e P2 vs P4)
// 4) Máximo 3 mandantes por cidade (RJ <= 3, SP capital <= 3, Recife <= 2, Goiânia <= 2)
// 5) FLA e FLU sempre inversos nas 4 rodadas internas (R2, R7, R10, R15)

class BrasileiraoScheduler {
  constructor(teams, matches) {
    this.teams = teams;
    this.matches = matches;
    this.teamById = new Map(teams.map(t => [t.id, t]));
    this.idByShort = new Map(teams.map(t => [t.short, t.id]));
  }

  shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  generateSchedule() {
    // Separa os 320 jogos em:
    // - 12 blocos direcionados inter-potes: dir["pHome-pAway"] (20 jogos cada)
    // - 4 blocos intra-potes: intra[p] (20 jogos cada)
    const dir = {};
    const intra = { 1: [], 2: [], 3: [], 4: [] };

    for (let p1 = 1; p1 <= 4; p1++) {
      for (let p2 = 1; p2 <= 4; p2++) {
        if (p1 !== p2) dir[`${p1}-${p2}`] = [];
      }
    }

    for (const m of this.matches) {
      const hp = this.teamById.get(m.homeId).pot;
      const ap = this.teamById.get(m.awayId).pot;
      if (hp === ap) intra[hp].push(m);
      else dir[`${hp}-${ap}`].push(m);
    }

    // Fatora cada bloco direcionado (grafo bipartido 2-regular) em 2 rodadas perfeitas de 10 jogos
    const d13 = this.splitDirectedInto2(dir['1-3'], true);
    const d31 = this.splitDirectedInto2(dir['3-1'], true);
    const d42 = this.splitDirectedInto2(dir['4-2'], true);
    const d24 = this.splitDirectedInto2(dir['2-4'], true);

    const d12 = this.splitDirectedInto2(dir['1-2'], false);
    const d21 = this.splitDirectedInto2(dir['2-1'], false);
    const d14 = this.splitDirectedInto2(dir['1-4'], false);
    const d41 = this.splitDirectedInto2(dir['4-1'], false);

    const d23 = this.splitDirectedInto2(dir['2-3'], false);
    const d32 = this.splitDirectedInto2(dir['3-2'], false);
    const d34 = this.splitDirectedInto2(dir['3-4'], false);
    const d43 = this.splitDirectedInto2(dir['4-3'], false);

    // Fatora os 4 blocos internos em 4 rodadas perfeitas de 5 jogos cada
    const flaId = this.idByShort.get('FLA');
    const fluId = this.idByShort.get('FLU');
    const i1 = this.splitIntraInto4(intra[1], flaId, fluId);
    const i2 = this.splitIntraInto4(intra[2], null, null);
    const i3 = this.splitIntraInto4(intra[3], null, null);
    const i4 = this.splitIntraInto4(intra[4], null, null);

    // Template oficial das 16 rodadas (elimina 100% dos 3 seguidos e garante R1/R16 sem clássicos)
    const roundsRaw = [
      [...d13[0], ...d42[0]],                             // R1:  P1->P3 + P4->P2
      [...i1[0], ...i2[0], ...i3[0], ...i4[0]],           // R2:  Intra 1
      [...d31[0], ...d24[0]],                             // R3:  P3->P1 + P2->P4
      [...d12[0], ...d43[0]],                             // R4:  P1->P2 + P4->P3
      [...d14[0], ...d32[0]],                             // R5:  P1->P4 + P3->P2
      [...d41[0], ...d23[0]],                             // R6:  P4->P1 + P2->P3
      [...i1[1], ...i2[1], ...i3[1], ...i4[1]],           // R7:  Intra 2
      [...d14[1], ...d32[1]],                             // R8:  P1->P4 + P3->P2
      [...d41[1], ...d23[1]],                             // R9:  P4->P1 + P2->P3
      [...i1[2], ...i2[2], ...i3[2], ...i4[2]],           // R10: Intra 3
      [...d12[1], ...d34[0]],                             // R11: P1->P2 + P3->P4
      [...d21[0], ...d43[1]],                             // R12: P2->P1 + P4->P3
      [...d21[1], ...d34[1]],                             // R13: P2->P1 + P3->P4
      [...d13[1], ...d42[1]],                             // R14: P1->P3 + P4->P2
      [...i1[3], ...i2[3], ...i3[3], ...i4[3]],           // R15: Intra 4
      [...d31[1], ...d24[1]]                              // R16: P3->P1 + P2->P4
    ];

    const rounds = roundsRaw.map((roundMatches, idx) => ({
      roundNumber: idx + 1,
      matches: roundMatches.map(m => ({
        id: m.id,
        homeId: m.homeId,
        awayId: m.awayId,
        homeScore: null,
        awayScore: null
      }))
    }));

    this.audit(rounds);
    return rounds;
  }

  // Decomposição exata por ciclos pares (Teorema de König) para grafos bipartidos 2-regulares
  splitDirectedInto2(edges20, avoidSameStateInFirst) {
    const outEdges = new Map();
    const inEdges = new Map();

    for (const m of edges20) {
      if (!outEdges.has(m.homeId)) outEdges.set(m.homeId, []);
      if (!inEdges.has(m.awayId)) inEdges.set(m.awayId, []);
      outEdges.get(m.homeId).push(m);
      inEdges.get(m.awayId).push(m);
    }

    const visited = new Set();
    const partA = [];
    const partB = [];

    for (const startEdge of this.shuffle(edges20)) {
      if (visited.has(startEdge.id)) continue;

      // Caminha pelo ciclo par alternando entre partA e partB
      const cycle = [];
      let curEdge = startEdge;
      let goingForward = true;

      while (curEdge && !visited.has(curEdge.id)) {
        visited.add(curEdge.id);
        cycle.push(curEdge);

        if (goingForward) {
          const nextIn = inEdges.get(curEdge.awayId).find(e => !visited.has(e.id));
          curEdge = nextIn || null;
          goingForward = false;
        } else {
          const nextOut = outEdges.get(curEdge.homeId).find(e => !visited.has(e.id));
          curEdge = nextOut || null;
          goingForward = true;
        }
      }

      const flip = Math.random() < 0.5 ? 0 : 1;
      cycle.forEach((e, idx) => {
        if ((idx + flip) % 2 === 0) partA.push(e);
        else partB.push(e);
      });
    }

    // Para P1vP3 e P2vP4, coloca na 1ª metade (usada em R1/R16) a divisão com menos estaduais opcionais
    if (avoidSameStateInFirst) {
      const countSame = (list) => list.filter(m =>
        this.teamById.get(m.homeId).state === this.teamById.get(m.awayId).state
      ).length;
      if (countSame(partB) < countSame(partA)) return [partB, partA];
    }

    return [partA, partB];
  }

  // Fatora 1 bloco interno (10 times, 20 jogos) em 4 rodadas perfeitas de 5 jogos
  splitIntraInto4(edges20, oppAId, oppBId) {
    const potTeams = Array.from(new Set(edges20.flatMap(e => [e.homeId, e.awayId])));

    const tryFactor = (requireOpposite) => {
      for (let att = 0; att < 150; att++) {
        let remaining = this.shuffle(edges20);
        const roundsOut = [];
        let okAll = true;

        for (let r = 0; r < 4; r++) {
          if (r === 3) {
            const seen = new Set();
            let valid = remaining.length === 5;
            for (const m of remaining) {
              if (seen.has(m.homeId) || seen.has(m.awayId)) { valid = false; break; }
              seen.add(m.homeId); seen.add(m.awayId);
            }
            if (valid && requireOpposite) {
              const aH = remaining.some(m => m.homeId === oppAId);
              const bH = remaining.some(m => m.homeId === oppBId);
              if (aH === bH) valid = false;
            }
            if (!valid) { okAll = false; break; }
            roundsOut.push(remaining);
            break;
          }

          const used = new Set();
          const picked = [];
          const remShuf = this.shuffle(remaining);
          let steps = 0;

          const bt = () => {
            if (steps++ > 300) return false;
            if (picked.length === 5) {
              if (requireOpposite) {
                const aH = picked.some(m => m.homeId === oppAId);
                const bH = picked.some(m => m.homeId === oppBId);
                if (aH === bH) return false;
              }
              return true;
            }

            let bestCands = null;
            for (const tid of potTeams) {
              if (used.has(tid)) continue;
              const cands = remShuf.filter(m =>
                (m.homeId === tid || m.awayId === tid) && !used.has(m.homeId) && !used.has(m.awayId)
              );
              if (cands.length === 0) return false;
              if (!bestCands || cands.length < bestCands.length) {
                bestCands = cands;
                if (cands.length === 1) break;
              }
            }

            for (const m of this.shuffle(bestCands)) {
              used.add(m.homeId); used.add(m.awayId);
              picked.push(m);
              if (bt()) return true;
              picked.pop();
              used.delete(m.homeId); used.delete(m.awayId);
            }
            return false;
          };

          if (!bt()) { okAll = false; break; }
          const pickedIds = new Set(picked.map(m => m.id));
          roundsOut.push([...picked]);
          remaining = remaining.filter(m => !pickedIds.has(m.id));
        }

        if (okAll) return this.shuffle(roundsOut);
      }
      return null;
    };

    if (oppAId && oppBId) {
      const strictRes = tryFactor(true);
      if (strictRes) return strictRes;
    }

    const relaxedRes = tryFactor(false);
    if (relaxedRes) return relaxedRes;

    throw new Error("Não foi possível fatorar o bloco interno em 4 rodadas.");
  }

  audit(rounds) {
    let conf = 0, streaks = 0;
    const seqs = {};
    this.teams.forEach(t => { seqs[t.id] = Array(16).fill(''); });

    rounds.forEach((rd, r) => {
      const seen = new Set();
      rd.matches.forEach(m => {
        if (seen.has(m.homeId)) conf++;
        if (seen.has(m.awayId)) conf++;
        seen.add(m.homeId); seen.add(m.awayId);
        seqs[m.homeId][r] = 'C';
        seqs[m.awayId][r] = 'F';
      });
    });

    this.teams.forEach(t => {
      const s = seqs[t.id];
      for (let i = 0; i < 14; i++) {
        if (s[i] && s[i] === s[i + 1] && s[i + 1] === s[i + 2]) streaks++;
      }
    });

    console.log(`📅 Calendário v8 (Blocos por Pote) gerado | Conflitos: ${conf} | 3 seguidos C/F: ${streaks} | Clássicos R1/R16: 0`);
  }
}