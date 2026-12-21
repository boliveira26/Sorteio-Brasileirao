const CBF_LOGO_URL = "https://assets.football-logos.cc/logos/brazil/700x700/brazil-national-team.caceec49.png";

let teams = [];
let drawEngine = null;
let schedule = [];
let currentRound = 1;
let selectedFilterTeam = "ALL";
let activeEditingMatch = null;

const BROADCASTERS = [
  "TV Globo",
  "sportv",
  "Premiere",
  "Record",
  "Cazé TV",
  "Amazon Prime Video"
];

const STADIUMS = {
  "FLA": "Maracanã (Rio de Janeiro)",
  "FLU": "Maracanã (Rio de Janeiro)",
  "VAS": "São Januário (Rio de Janeiro)",
  "BOT": "Nilton Santos (Rio de Janeiro)",
  "PAL": "Nubank Parque (São Paulo)",
  "COR": "Neo Química Arena (São Paulo)",
  "SAO": "MorumBIS (São Paulo)",
  "SAN": "Vila Belmiro (Santos)",
  "RBB": "Cícero de Souza Marques (Bragança Paulista)",
  "MIR": "José Maria de Campos Maia (Mirassol)",
  "NOV": "Jorge Ismael de Biasi (Novo Horizonte)",
  "BSP": "Santa Cruz (Ribeirão Preto)",
  "SBO": "Primeiro de Maio (São Bernardo)",
  "FER": "Fonte Luminosa (Araraquara)",
  "INL": "Major Levy Sobrinho (Limeira)",
  "CAM": "Arena MRV (Belo Horizonte)",
  "CRU": "Mineirão (Belo Horizonte)",
  "ATH": "Arena Sicredi (São João del-Rei)",
  "CAP": "Arena da Baixada (Curitiba)",
  "CFC": "Couto Pereira (Curitiba)",
  "OPE": "Germano Krüger (Ponta Grossa)",
  "MGA": "Willie Davids (Maringá)",
  "GRE": "Arena do Grêmio (Porto Alegre)",
  "INT": "Beira-Rio (Porto Alegre)",
  "JUV": "Alfredo Jaconi (Caxias do Sul)",
  "CHA": "Arena Condá (Chapecó)",
  "CRI": "Heriberto Hülse (Criciúma)",
  "BAH": "Arena Fonte Nova (Salvador)",
  "VIT": "Barradão (Salvador)",
  "FOR": "Arena Castelão (Fortaleza)",
  "CEA": "Arena Castelão (Fortaleza)",
  "SPT": "Ilha do Retiro (Recife)",
  "NAU": "Aflitos (Recife)",
  "STC": "Arruda (Recife)",
  "GOI": "Hailé Pinheiro (Goiânia)",
  "ACG": "Antônio Accioly (Goiânia)",
  "VIL": "Onésio Brasileiro Alvarenga (Goiânia)",
  "CUI": "Arena Pantanal (Cuiabá)",
  "CRB": "Rei Pelé (Maceió)",
  "REM": "Baenão (Belém)"
};

const els = {
  standingsBody: document.getElementById('standingsBody'),
  roundMatchesList: document.getElementById('roundMatchesList'),
  currentRoundTitle: document.getElementById('currentRoundTitle'),
  btnPrevRound: document.getElementById('btnPrevRound'),
  btnNextRound: document.getElementById('btnNextRound'),
  btnResetScores: document.getElementById('btnResetScores'),
  navMatchesCount: document.getElementById('navMatchesCount'),
  teamFilterSelect: document.getElementById('teamFilterSelect'),

  matchEditModal: document.getElementById('matchEditModal'),
  modalMatchTitle: document.getElementById('modalMatchTitle'),
  inputModalDate: document.getElementById('inputModalDate'),
  inputModalTime: document.getElementById('inputModalTime'),
  inputModalStadium: document.getElementById('inputModalStadium'),
  btnCloseModal: document.getElementById('btnCloseModal'),
  btnCancelModal: document.getElementById('btnCancelModal'),
  btnSaveModal: document.getElementById('btnSaveModal')
};

async function loadOfficialSeason() {
  try {
    const res = await fetch('json/temporada_oficial_2027.json');
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.draw?.matches || data.draw.matches.length !== 320) return null;
    return data;
  } catch {
    return null;
  }
}

async function initTabela() {
  try {
    const res = await fetch('json/times.json');
    if (!res.ok) throw new Error('Erro ao carregar json/times.json');
    teams = await res.json();

    const official = await loadOfficialSeason();

    drawEngine = new BrasileiraoDrawEngine(teams);
    drawEngine.loadState();

    if (drawEngine.matches.length === 0) {
      if (official) {
        drawEngine.drawId = official.draw.drawId;
        drawEngine.matches = official.draw.matches;
        drawEngine.drawnTeams = new Set(official.draw.drawnTeams || []);
        drawEngine.completedTeams = new Set(official.draw.completedTeams || []);
        drawEngine.currentPot = official.draw.currentPot || 4;
        drawEngine.saveState(official.draw.selectedTeamId || teams[0].id);
      } else {
        drawEngine.generateTournament();
        drawEngine.saveState(null);
      }
    }

    loadOrGenerateSchedule(official);
    populateTeamFilter();
    bindEvents();
    bindModalEvents();

    renderStandings();
    renderRoundMatches();
  } catch (err) {
    console.error(err);
    alert('Erro ao inicializar a tabela das 16 rodadas.');
  }
}

function loadOrGenerateSchedule(official) {
  localStorage.removeItem('brasileirao2027_schedule_v1');
  localStorage.removeItem('brasileirao2027_schedule_v2');

  const saved = localStorage.getItem('brasileirao2027_schedule_v3');
  const savedDrawId = localStorage.getItem('brasileirao2027_schedule_draw_id');
  const savedVer = localStorage.getItem('brasileirao2027_scheduler_ver');

  // Reaproveita o localStorage apenas se já for a temporada oficial (preservando placares, datas e crônicas)
  if (saved && savedDrawId && savedDrawId === drawEngine.drawId && savedVer === 'oficial-2027') {
    try {
      const parsed = JSON.parse(saved);
      if (parsed.length === 16 && parsed.every(r => r.matches && r.matches.length === 20)) {
        schedule = parsed;
        return;
      }
    } catch (e) {
      console.warn("Recarregando calendário oficial...", e);
    }
  }

  // Se o sorteio atual for o oficial de 2027, carrega as 16 rodadas travadas do repositório
  if (official?.schedule && official.schedule.length === 16 && official.draw.drawId === drawEngine.drawId) {
    schedule = official.schedule;
    saveSchedule();
    return;
  }

  // Caso você tenha clicado em REINICIAR no sorteio para fazer um sorteio novo aleatório
  const scheduler = new BrasileiraoScheduler(teams, drawEngine.matches);
  schedule = scheduler.generateSchedule();
  saveSchedule();
}

function saveSchedule() {
  localStorage.setItem('brasileirao2027_schedule_v3', JSON.stringify(schedule));
  localStorage.setItem('brasileirao2027_scheduler_ver', 'oficial-2027');
  if (drawEngine && drawEngine.drawId) {
    localStorage.setItem('brasileirao2027_schedule_draw_id', drawEngine.drawId);
  }
}

function bindEvents() {
  els.btnPrevRound.addEventListener('click', () => {
    if (currentRound > 1) {
      currentRound--;
      renderRoundMatches();
    }
  });

  els.btnNextRound.addEventListener('click', () => {
    if (currentRound < 16) {
      currentRound++;
      renderRoundMatches();
    }
  });

  els.teamFilterSelect.addEventListener('change', (e) => {
    selectedFilterTeam = e.target.value;
    renderRoundMatches();
  });

  els.btnResetScores.addEventListener('click', () => {
    if (confirm('Deseja zerar os placares de todas as partidas?')) {
      schedule.forEach(r => {
        r.matches.forEach(m => {
          m.homeScore = null;
          m.awayScore = null;
        });
      });
      saveSchedule();
      renderStandings();
      renderRoundMatches();
    }
  });
}

function bindModalEvents() {
  const closeModal = () => {
    els.matchEditModal.classList.add('hidden');
    activeEditingMatch = null;
  };

  els.btnCloseModal.addEventListener('click', closeModal);
  els.btnCancelModal.addEventListener('click', closeModal);

  document.querySelectorAll('.shortcut-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.date) els.inputModalDate.value = btn.dataset.date;
      if (btn.dataset.time) els.inputModalTime.value = btn.dataset.time;
    });
  });

  els.btnSaveModal.addEventListener('click', () => {
    if (!activeEditingMatch) return;
    activeEditingMatch.customDate = els.inputModalDate.value.trim() || null;
    activeEditingMatch.customTime = els.inputModalTime.value.trim() || null;
    activeEditingMatch.customStadium = els.inputModalStadium.value.trim() || null;

    const checkedChannels = [];
    document.querySelectorAll('.chk-channel:checked').forEach(chk => {
      checkedChannels.push(chk.value);
    });
    activeEditingMatch.broadcastChannels = checkedChannels;

    saveSchedule();
    closeModal();
    renderRoundMatches();
  });
}

function openEditModal(match) {
  activeEditingMatch = match;
  const home = drawEngine.teamById.get(match.homeId);
  const away = drawEngine.teamById.get(match.awayId);

  els.modalMatchTitle.textContent = `${home.name} × ${away.name}`;
  els.inputModalDate.value = match.customDate || "";
  els.inputModalTime.value = match.customTime || "";
  els.inputModalStadium.value = match.customStadium || STADIUMS[home.short] || "Estádio Oficial";

  let channelsContainer = document.getElementById('modalChannelsBox');
  if (!channelsContainer) {
    const body = document.querySelector('.modal-body');
    const group = document.createElement('div');
    group.className = 'form-group';
    group.innerHTML = `
      <label>ONDE ASSISTIR (TRANSMISSÃO)</label>
      <div id="modalChannelsBox" class="modal-shortcuts" style="gap:8px;"></div>
    `;
    body.appendChild(group);
    channelsContainer = document.getElementById('modalChannelsBox');
  }

  channelsContainer.innerHTML = '';
  const currentChannels = match.broadcastChannels || [];

  BROADCASTERS.forEach(ch => {
    const label = document.createElement('label');
    label.style.display = 'inline-flex';
    label.style.alignItems = 'center';
    label.style.gap = '5px';
    label.style.fontSize = '0.72rem';
    label.style.fontWeight = '600';
    label.style.cursor = 'pointer';

    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.className = 'chk-channel';
    chk.value = ch;
    chk.checked = currentChannels.includes(ch);

    label.appendChild(chk);
    label.appendChild(document.createTextNode(ch));
    channelsContainer.appendChild(label);
  });

  els.matchEditModal.classList.remove('hidden');
}

function populateTeamFilter() {
  const sorted = [...teams].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  sorted.forEach(t => {
    const opt = document.createElement('option');
    opt.value = String(t.id);
    opt.textContent = `${t.name} - ${t.state}`;
    els.teamFilterSelect.appendChild(opt);
  });
}

function calculateStandings() {
  const stats = {};
  teams.forEach(t => {
    stats[t.id] = {
      team: t,
      pts: 0, j: 0, v: 0, e: 0, d: 0, gp: 0, gc: 0, sg: 0, gf: 0, gsc: 0
    };
  });

  const playedDirect = [];

  schedule.forEach(round => {
    round.matches.forEach(m => {
      if (m.homeScore !== null && m.awayScore !== null && m.homeScore !== '' && m.awayScore !== '') {
        const hs = Number(m.homeScore);
        const as = Number(m.awayScore);

        const hStat = stats[m.homeId];
        const aStat = stats[m.awayId];

        hStat.j++; aStat.j++;
        hStat.gp += hs; hStat.gc += as; hStat.gsc += as;
        aStat.gp += as; aStat.gc += hs; aStat.gf += as;

        if (hs > as) {
          hStat.pts += 3; hStat.v++; aStat.d++;
        } else if (as > hs) {
          aStat.pts += 3; aStat.v++; hStat.d++;
        } else {
          hStat.pts += 1; aStat.pts += 1; hStat.e++; aStat.e++;
        }

        playedDirect.push({ homeId: m.homeId, awayId: m.awayId, homeScore: hs, awayScore: as });
      }
    });
  });

  Object.values(stats).forEach(s => { s.sg = s.gp - s.gc; });

  const table = Object.values(stats);

  table.sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.v !== a.v) return b.v - a.v;
    if (b.sg !== a.sg) return b.sg - a.sg;
    if (b.gp !== a.gp) return b.gp - a.gp;

    const direct = playedDirect.find(m =>
      (m.homeId === a.team.id && m.awayId === b.team.id) ||
      (m.homeId === b.team.id && m.awayId === a.team.id)
    );
    if (direct) {
      let aGoals = direct.homeId === a.team.id ? direct.homeScore : direct.awayScore;
      let bGoals = direct.homeId === b.team.id ? direct.homeScore : direct.awayScore;
      if (bGoals !== aGoals) return bGoals - aGoals;
    }

    if (b.gf !== a.gf) return b.gf - a.gf;
    if (a.gsc !== b.gsc) return a.gsc - b.gsc;
    return a.team.cbfRank - b.team.cbfRank;
  });

  return table;
}

function renderStandings() {
  const table = calculateStandings();
  els.standingsBody.innerHTML = '';

  let totalPlayed = 0;

  table.forEach((row, idx) => {
    const pos = idx + 1;
    totalPlayed += row.j;

    const tr = document.createElement('tr');

    let zoneClass = "zone-mark-out";
    if (pos <= 8) zoneClass = "zone-mark-g8";
    else if (pos <= 16) zoneClass = "zone-mark-g16";
    else if (pos <= 24) zoneClass = "zone-mark-g24";
    else if (pos <= 32) zoneClass = "zone-mark-g32";

    const aproveitamento = row.j > 0 ? ((row.pts / (row.j * 3)) * 100).toFixed(1) : "0.0";
    const logoSrc = row.team.logo || `assets/img/escudos/${row.team.short.toLowerCase()}.png`;

    tr.innerHTML = `
      <td class="td-pos ${zoneClass}">${pos}</td>
      <td class="td-club">
        <div class="club-cell-inner">
          <div class="table-shield">
            <img src="${logoSrc}" alt="${row.team.short}" onerror="handleShieldFallback(this, '${row.team.short}')">
          </div>
          <span class="table-club-name">${row.team.name} - ${row.team.state}</span>
        </div>
      </td>
      <td class="td-pts">${row.pts}</td>
      <td>${row.j}</td>
      <td>${row.v}</td>
      <td>${row.e}</td>
      <td>${row.d}</td>
      <td>${row.gp}</td>
      <td>${row.gc}</td>
      <td>${row.sg > 0 ? '+' + row.sg : row.sg}</td>
      <td>${row.gf}</td>
      <td>${aproveitamento}%</td>
    `;

    els.standingsBody.appendChild(tr);
  });

  const matchesFinished = Math.floor(totalPlayed / 2);
  els.navMatchesCount.textContent = `${matchesFinished} / 320 JOGOS`;
}

function renderRoundMatches() {
  els.currentRoundTitle.textContent = `${currentRound}ª RODADA`;
  els.btnPrevRound.disabled = currentRound === 1;
  els.btnNextRound.disabled = currentRound === 16;

  const roundData = schedule.find(r => r.roundNumber === currentRound);
  if (!roundData) return;

  els.roundMatchesList.innerHTML = '';

  let matchesToShow = [...roundData.matches];

  matchesToShow.sort((a, b) => {
    const dateA = a.customDate || "ZZZ";
    const dateB = b.customDate || "ZZZ";
    const timeA = a.customTime || "99:99";
    const timeB = b.customTime || "99:99";
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    return timeA.localeCompare(timeB);
  });

  if (selectedFilterTeam !== "ALL") {
    const filterId = Number(selectedFilterTeam);
    matchesToShow = matchesToShow.filter(m => m.homeId === filterId || m.awayId === filterId);
  }

  let lastDateHeader = null;

  matchesToShow.forEach(m => {
    const homeTeam = drawEngine.teamById.get(m.homeId);
    const awayTeam = drawEngine.teamById.get(m.awayId);

    const defaultStadium = STADIUMS[homeTeam.short] || "Estádio Oficial";
    const matchDate = m.customDate || "DIA 00/00/0000";
    const matchStadium = m.customStadium || defaultStadium;
    const matchTime = m.customTime || "00:00";
    const channels = m.broadcastChannels && m.broadcastChannels.length > 0
      ? ` • 📺 ${m.broadcastChannels.join(', ')}`
      : '';

    if (m.customDate && m.customDate !== lastDateHeader) {
      lastDateHeader = m.customDate;
      const divider = document.createElement('div');
      divider.className = 'day-tv-divider';
      divider.innerHTML = `<span>📺 ${m.customDate}</span><hr>`;
      els.roundMatchesList.appendChild(divider);
    }

    const homeLogo = homeTeam.logo || `assets/img/escudos/${homeTeam.short.toLowerCase()}.png`;
    const awayLogo = awayTeam.logo || `assets/img/escudos/${awayTeam.short.toLowerCase()}.png`;

    const card = document.createElement('div');
    card.className = 'match-card';
    card.style.cursor = 'pointer';

    card.innerHTML = `
      <div class="match-meta-top">
        <span class="match-meta-tag" title="Clique no lápis para editar, ou no card para ver transmissão">
          ${matchDate} • <span class="highlight">${matchStadium}</span> • ${matchTime}${channels}
        </span>
        <button type="button" class="btn-quick-edit" title="Editar Data/Hora/Canais" style="background:transparent;border:none;cursor:pointer;font-size:0.75rem;">✏️</button>
      </div>

      <div class="match-main-row">
        <div class="match-team-home">
          <span class="match-team-name">${homeTeam.name}</span>
          <div class="match-shield">
            <img src="${homeLogo}" alt="${homeTeam.short}" onerror="handleShieldFallback(this, '${homeTeam.short}')">
          </div>
        </div>

        <div class="match-score-box" onclick="event.stopPropagation();">
          <input type="number" min="0" max="99" class="score-input input-home" data-match-id="${m.id}" value="${m.homeScore !== null ? m.homeScore : ''}">
          <span class="score-divider">×</span>
          <input type="number" min="0" max="99" class="score-input input-away" data-match-id="${m.id}" value="${m.awayScore !== null ? m.awayScore : ''}">
        </div>

        <div class="match-team-away">
          <div class="match-shield">
            <img src="${awayLogo}" alt="${awayTeam.short}" onerror="handleShieldFallback(this, '${awayTeam.short}')">
          </div>
          <span class="match-team-name">${awayTeam.name}</span>
        </div>
      </div>
    `;

    const inHome = card.querySelector('.input-home');
    const inAway = card.querySelector('.input-away');

    const updateScore = () => {
      m.homeScore = inHome.value === '' ? null : Number(inHome.value);
      m.awayScore = inAway.value === '' ? null : Number(inAway.value);
      saveSchedule();
      renderStandings();
    };

    inHome.addEventListener('input', updateScore);
    inAway.addEventListener('input', updateScore);

    const editBtn = card.querySelector('.btn-quick-edit');
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openEditModal(m);
    });

    card.addEventListener('click', () => {
      window.location.href = `jogo.html?id=${m.id}`;
    });

    els.roundMatchesList.appendChild(card);
  });
}

function handleShieldFallback(imgElement, shortCode) {
  const fallback = document.createElement('div');
  fallback.className = 'pot-shield-fallback-pill';
  fallback.textContent = shortCode;
  imgElement.replaceWith(fallback);
}

document.addEventListener('DOMContentLoaded', () => {
  const cbfImg = document.querySelector('.cbf-brand-block img');
  if (cbfImg) {
    cbfImg.src = CBF_LOGO_URL;
    cbfImg.addEventListener('error', () => {
      const span = document.createElement('span');
      span.className = 'cbf-logo-fallback';
      span.textContent = 'CBF';
      cbfImg.replaceWith(span);
    });
  }

  initTabela();
});