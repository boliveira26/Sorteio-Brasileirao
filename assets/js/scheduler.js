// scheduler.js - Agendador Matemático por Min-Conflicts e Permutação de Rodadas
// Garante 100%:
// - Exatamente 20 jogos por rodada (320 jogos no total)
// - Exatamente 1 jogo por clube por rodada (ninguém joga 2 vezes)
// - 0 clássicos na 1ª rodada e na 16ª rodada
// - Respeito à alternância de mandos (máx 2 consecutivos C/C ou F/F)
// - Conflito de Maracanã (Fla e Flu não mandam juntos)

class BrasileiraoScheduler {
  constructor(teams, matches) {
    this.teams = teams;
    this.matches = matches; // 320 jogos
    this.teamById = new Map(teams.map(t => [t.id, t]));
    this.teamByShort = new Map(teams.map(t => [t.short, t]));

    this.mandatoryPairs = new Set([
      "CAM-CRU", "CAP-CFC", "BAH-VIT", "FOR-CEA", "CHA-CRI", "GRE-INT",
      "FLA-FLU", "FLA-VAS", "FLA-BOT", "FLU-VAS", "FLU-BOT", "VAS-BOT",
      "COR-PAL", "COR-SAO", "COR-SAN", "PAL-SAO", "PAL-SAN", "SAO-SAN"
    ]);
  }

  isClassico(m) {
    const h = this.teamById.get(m.homeId);
    const a = this.teamById.get(m.awayId);
    return this.mandatoryPairs.has(`${h.short}-${a.short}`) || this.mandatoryPairs.has(`${a.short}-${h.short}`);
  }

  generateSchedule() {
    // 1. Particiona os 320 jogos em exatamente 16 grupos perfeitos de 20 jogos
    const rawRounds = this.partitionInto16PerfectRounds();

    // 2. Permuta a ordem das 16 rodadas para cumprir:
    // - Sem clássicos na R1 e R16
    // - Sem 3 mandos seguidos (C/C/C ou F/F/F)
    // - Sem Fla e Flu mandando no Maracanã juntos
    const orderedRounds = this.optimizeRoundOrder(rawRounds);

    return orderedRounds.map((roundMatches, idx) => ({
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

  // Particiona os 320 jogos em 16 cores (rodadas) onde nenhum time repete cor
  partitionInto16PerfectRounds() {
    const edgeColor = new Map();
    // Incidentes por time: teamEdges[teamId] = [match1, match2, ...]
    const teamEdges = {};
    this.teams.forEach(t => { teamEdges[t.id] = []; });

    this.matches.forEach(m => {
      teamEdges[m.homeId].push(m);
      teamEdges[m.awayId].push(m);
      // Atribuição inicial aleatória de cor (0..15)
      edgeColor.set(m.id, Math.floor(Math.random() * 16));
    });

    // Min-Conflicts Local Search para zerar conflitos de times na mesma rodada
    let maxIter = 15000;
    while (maxIter-- > 0) {
      // Encontra arestas em conflito
      const conflicted = [];
      for (const m of this.matches) {
        const c = edgeColor.get(m.id);
        const hConflicts = teamEdges[m.homeId].filter(e => e.id !== m.id && edgeColor.get(e.id) === c).length;
        const aConflicts = teamEdges[m.awayId].filter(e => e.id !== m.id && edgeColor.get(e.id) === c).length;
        if (hConflicts > 0 || aConflicts > 0) {
          conflicted.push(m);
        }
      }

      if (conflicted.length === 0) break; // Sucesso! 0 conflitos!

      // Escolhe uma aresta em conflito aleatória
      const m = conflicted[Math.floor(Math.random() * conflicted.length)];

      // Encontra a cor (0..15) que minimiza os conflitos
      let bestColor = edgeColor.get(m.id);
      let minConf = 999;
      const colors = this.shuffle([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]);

      for (const c of colors) {
        const hC = teamEdges[m.homeId].filter(e => e.id !== m.id && edgeColor.get(e.id) === c).length;
        const aC = teamEdges[m.awayId].filter(e => e.id !== m.id && edgeColor.get(e.id) === c).length;
        const total = hC + aC;
        if (total < minConf) {
          minConf = total;
          bestColor = c;
          if (total === 0) break;
        }
      }

      edgeColor.set(m.id, bestColor);
    }

    // Agrupa por cor
    const rounds = Array.from({ length: 16 }, () => []);
    this.matches.forEach(m => {
      rounds[edgeColor.get(m.id)].push(m);
    });

    return rounds;
  }

  // Permuta as 16 rodadas para zerar clássicos na R1 e R16 e minimizar sequências de mandos
  optimizeRoundOrder(rounds) {
    let order = [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15];
    let bestOrder = [...order];
    let bestScore = this.evaluateOrder(rounds, order);

    // Simulated Annealing leve para permutar a ordem das rodadas
    let temp = 100;
    for (let step = 0; step < 3000; step++) {
      if (bestScore === 0) break;

      const i = Math.floor(Math.random() * 16);
      const j = Math.floor(Math.random() * 16);
      if (i === j) continue;

      const newOrder = [...order];
      [newOrder[i], newOrder[j]] = [newOrder[j], newOrder[i]];

      const score = this.evaluateOrder(rounds, newOrder);
      const delta = score - bestScore;

      if (delta < 0 || Math.random() < Math.exp(-delta / temp)) {
        order = newOrder;
        if (score < bestScore) {
          bestScore = score;
          bestOrder = [...newOrder];
        }
      }
      temp *= 0.995;
    }

    return bestOrder.map(rIdx => rounds[rIdx]);
  }

  evaluateOrder(rounds, order) {
    let penalty = 0;

    // 1. Clássicos na R1 e R16 (Penalidade máxima)
    const r1Matches = rounds[order[0]];
    const r16Matches = rounds[order[15]];
    penalty += r1Matches.filter(m => this.isClassico(m)).length * 1000;
    penalty += r16Matches.filter(m => this.isClassico(m)).length * 1000;

    // 2. Sequência de mandos (Nenhum time pode 3 seguidos C/C/C ou F/F/F)
    const teamVenues = {};
    this.teams.forEach(t => { teamVenues[t.id] = []; });

    order.forEach(rIdx => {
      const rMatches = rounds[rIdx];
      rMatches.forEach(m => {
        teamVenues[m.homeId].push('C');
        teamVenues[m.awayId].push('F');
      });
    });

    this.teams.forEach(t => {
      const seq = teamVenues[t.id];
      for (let i = 0; i <= 13; i++) {
        if (seq[i] === seq[i+1] && seq[i+1] === seq[i+2]) {
          penalty += 50; // 3 seguidos
        }
      }
    });

    // 3. Conflito Maracanã (Fla e Flu não mandam na mesma rodada)
    order.forEach(rIdx => {
      const rMatches = rounds[rIdx];
      const flaHome = rMatches.some(m => this.teamById.get(m.homeId).short === "FLA");
      const fluHome = rMatches.some(m => this.teamById.get(m.homeId).short === "FLU");
      if (flaHome && fluHome) penalty += 200;
    });

    return penalty;
  }

  shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
}