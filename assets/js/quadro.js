const CBF_LOGO_URL = "https://assets.football-logos.cc/logos/brazil/700x700/brazil-national-team.caceec49.png";

let teams = [];
let engine = null;
let currentViewPot = 1;

const els = {
  boardPotTitle: document.getElementById('boardPotTitle'),
  potIndicatorText: document.getElementById('potIndicatorText'),
  btnPrevPot: document.getElementById('btnPrevPot'),
  btnNextPot: document.getElementById('btnNextPot'),
  btnAutoComplete: document.getElementById('btnAutoComplete'),
  btnGoToSchedule: document.getElementById('btnGoToSchedule'),
  boardStatusPill: document.getElementById('boardStatusPill'),
  boardRows: document.getElementById('boardRows')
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

async function initQuadro() {
  try {
    const res = await fetch('json/times.json');
    if (!res.ok) throw new Error('Erro ao carregar json/times.json');
    teams = await res.json();

    engine = new BrasileiraoDrawEngine(teams);
    engine.loadState();

    if (engine.matches.length === 0) {
      const official = await loadOfficialSeason();
      if (official) {
        engine.drawId = official.draw.drawId;
        engine.matches = official.draw.matches;
        engine.drawnTeams = new Set(official.draw.drawnTeams || []);
        engine.completedTeams = new Set(official.draw.completedTeams || []);
        engine.currentPot = official.draw.currentPot || 4;
        engine.saveState(official.draw.selectedTeamId || teams[0].id);

        if (official.schedule && official.schedule.length === 16) {
          localStorage.setItem('brasileirao2027_schedule_v3', JSON.stringify(official.schedule));
          localStorage.setItem('brasileirao2027_schedule_draw_id', official.draw.drawId);
          localStorage.setItem('brasileirao2027_scheduler_ver', 'oficial-2027');
        }
      } else {
        engine.generateTournament();
        engine.saveState(null);
      }
    }

    bindEvents();
    renderBoard();
  } catch (err) {
    console.error(err);
  }
}

function bindEvents() {
  els.btnPrevPot.addEventListener('click', () => {
    if (currentViewPot > 1) {
      currentViewPot--;
      renderBoard();
    }
  });

  els.btnNextPot.addEventListener('click', () => {
    if (currentViewPot < 4) {
      currentViewPot++;
      renderBoard();
    }
  });

  els.btnAutoComplete.addEventListener('click', () => {
    engine.matches.forEach(m => { m.revealed = true; });
    teams.forEach(t => {
      engine.drawnTeams.add(t.id);
      engine.completedTeams.add(t.id);
    });
    engine.currentPot = 4;
    engine.saveState(null);
    renderBoard();
  });

  els.btnGoToSchedule.addEventListener('click', () => {
    window.location.href = 'tabela.html';
  });
}

function renderBoard() {
  const completedCount = engine.completedTeams.size;
  els.boardStatusPill.textContent = `${completedCount} / 40 DEFINIDOS`;

  if (completedCount < 40) {
    els.btnAutoComplete.classList.remove('hidden');
    els.btnGoToSchedule.classList.add('hidden');
  } else {
    els.btnAutoComplete.classList.add('hidden');
    els.btnGoToSchedule.classList.remove('hidden');
  }

  els.boardPotTitle.textContent = `CONFRONTOS DO POTE ${currentViewPot}`;
  els.potIndicatorText.textContent = `POTE ${currentViewPot} DE 4`;
  els.btnPrevPot.disabled = currentViewPot === 1;
  els.btnNextPot.disabled = currentViewPot === 4;

  const potTeams = teams.filter(t => t.pot === currentViewPot);
  els.boardRows.innerHTML = '';

  potTeams.forEach((team, rowIdx) => {
    const row = document.createElement('div');
    row.className = 'board-row';
    row.style.animationDelay = `${rowIdx * 28}ms`;

    const clubCell = document.createElement('div');
    clubCell.className = 'row-club-cell';
    clubCell.appendChild(createShield(team, 'row-club-shield'));

    const nameSpan = document.createElement('span');
    nameSpan.className = 'row-club-name';
    nameSpan.textContent = `${team.name} - ${team.state}`;
    clubCell.appendChild(nameSpan);
    row.appendChild(clubCell);

    const slots = engine.getTeamSlots(team.id);

    for (let targetPot = 1; targetPot <= 4; targetPot++) {
      const homeList = slots.filter(s => s.oppPot === targetPot && s.venue === 'C');
      const awayList = slots.filter(s => s.oppPot === targetPot && s.venue === 'F');

      row.appendChild(buildOppsCell(homeList, false));
      row.appendChild(buildOppsCell(awayList, targetPot < 4));
    }

    els.boardRows.appendChild(row);
  });
}

function buildOppsCell(pairSlots, isPotEnd) {
  const cell = document.createElement('div');
  cell.className = 'row-opps-cell';
  if (isPotEnd) cell.classList.add('pot-end');

  pairSlots.forEach(slot => {
    if (!slot.revealed) {
      const empty = document.createElement('span');
      empty.className = 'opp-empty';
      empty.textContent = '•••';
      cell.appendChild(empty);
      return;
    }

    const chip = document.createElement('div');
    chip.className = 'opp-chip';
    chip.title = `${slot.opponent.name} - ${slot.opponent.state}`;

    chip.appendChild(createShield(slot.opponent, 'opp-shield'));

    const code = document.createElement('span');
    code.className = 'opp-code';
    code.textContent = slot.opponent.short;
    chip.appendChild(code);

    cell.appendChild(chip);
  });

  return cell;
}

function createShield(team, wrapperClass) {
  const box = document.createElement('div');
  box.className = wrapperClass;

  const img = document.createElement('img');
  img.src = team.logo || `assets/img/escudos/${team.short.toLowerCase()}.png`;
  img.alt = team.short;

  img.onerror = function () {
    const fallback = document.createElement('div');
    fallback.className = 'shield-fallback-dark';
    fallback.textContent = team.short;
    box.replaceChildren(fallback);
  };

  box.appendChild(img);
  return box;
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

  initQuadro();
});