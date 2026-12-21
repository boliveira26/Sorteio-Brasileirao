const CBF_LOGO_URL = "https://assets.football-logos.cc/logos/brazil/700x700/brazil-national-team.caceec49.png";

let currentMatch = null;
let currentRound = null;
let teamMap = new Map();
let fullSchedule = [];

document.addEventListener('DOMContentLoaded', async () => {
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

  const params = new URLSearchParams(window.location.search);
  const matchId = Number(params.get('id'));

  if (!matchId) {
    alert("Partida não encontrada.");
    window.location.href = "tabela.html";
    return;
  }

  try {
    let savedSchedule = localStorage.getItem('brasileirao2027_schedule_v3');

    // Se abrir direto num celular/PC novo, carrega a temporada oficial do repositório
    if (!savedSchedule) {
      const offRes = await fetch('json/temporada_oficial_2027.json');
      if (offRes.ok) {
        const official = await offRes.json();
        if (official?.schedule?.length === 16) {
          fullSchedule = official.schedule;
          localStorage.setItem('brasileirao2027_schedule_v3', JSON.stringify(fullSchedule));
          localStorage.setItem('brasileirao2027_schedule_draw_id', official.draw.drawId);
          localStorage.setItem('brasileirao2027_scheduler_ver', 'oficial-2027');
        }
      }
    } else {
      fullSchedule = JSON.parse(savedSchedule);
    }

    if (!fullSchedule || fullSchedule.length === 0) {
      alert("Calendário não carregado.");
      window.location.href = "tabela.html";
      return;
    }

    const teamsRes = await fetch('json/times.json');
    const teams = await teamsRes.json();
    teamMap = new Map(teams.map(t => [t.id, t]));

    for (const r of fullSchedule) {
      const m = r.matches.find(item => item.id === matchId);
      if (m) {
        currentMatch = m;
        currentRound = r.roundNumber;
        break;
      }
    }

    if (!currentMatch) {
      alert("Jogo não encontrado na tabela.");
      window.location.href = "tabela.html";
      return;
    }

    renderMatchPage();
    bindChronicleEvents();
  } catch (err) {
    console.error(err);
    alert("Erro ao carregar os dados da partida.");
  }
});

function renderMatchPage() {
  const m = currentMatch;
  const home = teamMap.get(m.homeId);
  const away = teamMap.get(m.awayId);

  document.getElementById('matchRoundTag').textContent = `FASE DE LIGA • ${currentRound}ª RODADA`;

  const isFinished = m.homeScore !== null && m.awayScore !== null && m.homeScore !== '';
  const statusEl = document.getElementById('matchStatusTag');
  statusEl.textContent = isFinished ? "ENCERRADO" : "AGENDADO";
  statusEl.style.backgroundColor = isFinished ? "#ecfdf5" : "#f1f5f9";
  statusEl.style.color = isFinished ? "#15803d" : "#64748b";

  document.getElementById('homeName').textContent = home.name;
  document.getElementById('homeState').textContent = `${home.city || home.state} - ${home.state}`;
  document.getElementById('awayName').textContent = away.name;
  document.getElementById('awayState').textContent = `${away.city || away.state} - ${away.state}`;

  const homeLogo = home.logo || `assets/img/escudos/${home.short.toLowerCase()}.png`;
  const awayLogo = away.logo || `assets/img/escudos/${away.short.toLowerCase()}.png`;

  document.getElementById('homeShield').innerHTML = `<img src="${homeLogo}" alt="${home.short}" onerror="this.style.display='none'">`;
  document.getElementById('awayShield').innerHTML = `<img src="${awayLogo}" alt="${away.short}" onerror="this.style.display='none'">`;

  document.getElementById('scoreHomeDisplay').textContent = m.homeScore !== null ? m.homeScore : "-";
  document.getElementById('scoreAwayDisplay').textContent = m.awayScore !== null ? m.awayScore : "-";

  document.getElementById('matchDateDisplay').textContent = m.customDate || "A DEFINIR";
  document.getElementById('matchTimeDisplay').textContent = m.customTime || "A DEFINIR";
  document.getElementById('matchStadiumDisplay').textContent = m.customStadium || "Estádio Oficial";

  const pillsContainer = document.getElementById('broadcastPillsList');
  pillsContainer.innerHTML = '';
  const channels = m.broadcastChannels || [];

  if (channels.length === 0) {
    pillsContainer.innerHTML = `<span class="channel-pill-tag tag-indefinido">📺 TRANSMISSÃO A DEFINIR</span>`;
  } else {
    channels.forEach(ch => {
      const tag = document.createElement('span');
      tag.className = `channel-pill-tag ${getChannelClass(ch)}`;
      tag.textContent = `📺 ${ch}`;
      pillsContainer.appendChild(tag);
    });
  }

  renderChronicleView();
}

function renderChronicleView() {
  const m = currentMatch;
  const headlineEl = document.getElementById('chronicleHeadline');
  const metaTimeEl = document.getElementById('chronicleMetaTime');
  const textBodyEl = document.getElementById('chronicleTextBody');
  const btnEdit = document.getElementById('btnEditChronicle');

  if (m.chronicleText && m.chronicleText.trim() !== '') {
    headlineEl.textContent = m.chronicleHeadline || "Crônica Oficial da Partida";
    metaTimeEl.textContent = m.chronicleDate ? `Publicado em ${m.chronicleDate}` : "Publicado após a simulação";
    textBodyEl.textContent = m.chronicleText;
    btnEdit.textContent = "✏️ EDITAR CRÔNICA";
  } else {
    headlineEl.textContent = "Partida ainda não relatada";
    metaTimeEl.textContent = "Ao término da simulação no PES, registre aqui o resumo dos acontecimentos do jogo.";
    textBodyEl.innerHTML = `<p class="chronicle-placeholder">Nenhuma crônica registrada para esta partida até o momento. Clique no botão acima para redigir o relato completo do confronto.</p>`;
    btnEdit.textContent = "✍️ ESCREVER CRÔNICA";
  }
}

function bindChronicleEvents() {
  const viewArea = document.getElementById('chronicleViewArea');
  const editArea = document.getElementById('chronicleEditArea');
  const btnEdit = document.getElementById('btnEditChronicle');
  const btnCancel = document.getElementById('btnCancelChronicle');
  const btnSave = document.getElementById('btnSaveChronicle');

  const inputHeadline = document.getElementById('inputChronicleHeadline');
  const textContent = document.getElementById('textChronicleContent');

  btnEdit.addEventListener('click', () => {
    inputHeadline.value = currentMatch.chronicleHeadline || "";
    textContent.value = currentMatch.chronicleText || "";
    viewArea.classList.add('hidden');
    editArea.classList.remove('hidden');
    textContent.focus();
  });

  btnCancel.addEventListener('click', () => {
    editArea.classList.add('hidden');
    viewArea.classList.remove('hidden');
  });

  btnSave.addEventListener('click', () => {
    const headline = inputHeadline.value.trim();
    const body = textContent.value.trim();

    currentMatch.chronicleHeadline = headline || "Crônica Oficial da Partida";
    currentMatch.chronicleText = body;

    const now = new Date();
    const formattedDate = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} às ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    currentMatch.chronicleDate = formattedDate;

    localStorage.setItem('brasileirao2027_schedule_v3', JSON.stringify(fullSchedule));

    editArea.classList.add('hidden');
    viewArea.classList.remove('hidden');
    renderChronicleView();
  });

  document.getElementById('btnQuickEditScore').addEventListener('click', () => {
    const home = teamMap.get(currentMatch.homeId);
    const away = teamMap.get(currentMatch.awayId);

    const hs = prompt(`Placar para ${home.name}:`, currentMatch.homeScore !== null ? currentMatch.homeScore : "");
    if (hs === null) return;
    const as = prompt(`Placar para ${away.name}:`, currentMatch.awayScore !== null ? currentMatch.awayScore : "");
    if (as === null) return;

    currentMatch.homeScore = hs === "" ? null : Number(hs);
    currentMatch.awayScore = as === "" ? null : Number(as);

    localStorage.setItem('brasileirao2027_schedule_v3', JSON.stringify(fullSchedule));
    renderMatchPage();
  });
}

function getChannelClass(name) {
  if (name.includes('Globo')) return 'tag-globo';
  if (name.includes('sportv')) return 'tag-sportv';
  if (name.includes('Premiere')) return 'tag-premiere';
  if (name.includes('Record')) return 'tag-record';
  if (name.includes('Cazé')) return 'tag-cazetv';
  if (name.includes('Prime')) return 'tag-prime';
  return 'tag-indefinido';
}