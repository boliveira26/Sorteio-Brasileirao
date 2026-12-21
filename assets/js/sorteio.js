const CBF_LOGO_URL = "https://assets.football-logos.cc/logos/brazil/700x700/brazil-national-team.caceec49.png";

let teams = [];
let engine = null;
let selectedTeamId = null;
let isAnimating = false;

const els = {
  potTabs: document.getElementById('potTabs'),
  activePotTitle: document.getElementById('activePotTitle'),
  activePotCounter: document.getElementById('activePotCounter'),
  activePotList: document.getElementById('activePotList'),
  totalProgressPill: document.getElementById('totalProgressPill'),
  drawGlobe: document.getElementById('drawGlobe'),
  btnDrawClub: document.getElementById('btnDrawClub'),
  btnDrawOpponents: document.getElementById('btnDrawOpponents'),
  btnGenerateSchedule: document.getElementById('btnGenerateSchedule'),
  btnDrawAll: document.getElementById('btnDrawAll'),
  btnResetDraw: document.getElementById('btnResetDraw'),
  paperRevealBox: document.getElementById('paperRevealBox'),
  paperWaiting: document.querySelector('.paper-waiting'),
  paperUnfolding: document.getElementById('paperUnfolding'),
  paperProgressFill: document.getElementById('paperProgressFill'),
  paperCountdownText: document.getElementById('paperCountdownText'),
  paperRevealedClub: document.getElementById('paperRevealedClub'),
  revealedShieldBox: document.getElementById('revealedShieldBox'),
  revealedPotTag: document.getElementById('revealedPotTag'),
  revealedName: document.getElementById('revealedName'),
  fixturesCountTag: document.getElementById('fixturesCountTag'),
  slotsContainer: document.getElementById('slotsContainer')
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

async function initDrawPage() {
  try {
    const res = await fetch('json/times.json');
    if (!res.ok) throw new Error('Erro ao carregar json/times.json');
    teams = await res.json();

    engine = new BrasileiraoDrawEngine(teams);
    const savedSelectedId = engine.loadState();

    if (engine.matches.length === 0) {
      const official = await loadOfficialSeason();
      if (official) {
        engine.drawId = official.draw.drawId;
        engine.matches = official.draw.matches;
        engine.drawnTeams = new Set(official.draw.drawnTeams || []);
        engine.completedTeams = new Set(official.draw.completedTeams || []);
        engine.currentPot = official.draw.currentPot || 4;
        selectedTeamId = official.draw.selectedTeamId || teams[0].id;
        engine.saveState(selectedTeamId);

        if (official.schedule && official.schedule.length === 16) {
          localStorage.setItem('brasileirao2027_schedule_v3', JSON.stringify(official.schedule));
          localStorage.setItem('brasileirao2027_schedule_draw_id', official.draw.drawId);
          localStorage.setItem('brasileirao2027_scheduler_ver', 'oficial-2027');
        }
      } else {
        engine.generateTournament();
        engine.saveState(null);
      }
    } else if (savedSelectedId) {
      selectedTeamId = savedSelectedId;
    }

    renderAll();
    bindEvents();
  } catch (err) {
    console.error(err);
    alert('Erro ao inicializar o motor do sorteio.');
  }
}

function bindEvents() {
  els.potTabs.addEventListener('click', (e) => {
    if (isAnimating) return;
    const btn = e.target.closest('.pot-tab');
    if (!btn || btn.disabled) return;
    engine.currentPot = Number(btn.dataset.pot);
    engine.saveState(selectedTeamId);
    renderPotPanel();
  });

  els.btnDrawClub.addEventListener('click', handleDrawClub);
  els.btnDrawOpponents.addEventListener('click', handleDrawOpponents);

  els.btnDrawAll.addEventListener('click', () => {
    if (isAnimating) return;

    engine.matches.forEach(m => { m.revealed = true; });
    teams.forEach(t => {
      engine.drawnTeams.add(t.id);
      engine.completedTeams.add(t.id);
    });

    if (!selectedTeamId) {
      selectedTeamId = teams[0].id;
    }

    engine.currentPot = 4;
    engine.saveState(selectedTeamId);
    renderAll();
  });

  els.btnResetDraw.addEventListener('click', () => {
    if (isAnimating) return;
    if (confirm('Deseja reiniciar o sorteio do zero? Um novo sorteio aleatório será criado (o oficial continua salvo no repositório).')) {
      engine.clearState();
      selectedTeamId = null;
      engine = new BrasileiraoDrawEngine(teams);
      engine.generateTournament();
      engine.saveState(null);
      resetPaperUI();
      renderAll();
    }
  });

  els.btnGenerateSchedule.addEventListener('click', () => {
    window.location.href = 'quadro.html';
  });
}

function renderAll() {
  renderTopProgress();
  renderPotTabs();
  renderPotPanel();
  renderSelectedClubPaperIfNeeded();
  renderSlots();
  updateButtonsState();
}

function renderTopProgress() {
  els.totalProgressPill.textContent = `${engine.completedTeams.size} / 40 SORTEADOS`;
}

function renderPotTabs() {
  const tabs = els.potTabs.querySelectorAll('.pot-tab');
  let highestUnlockedPot = 1;

  for (let p = 1; p <= 4; p++) {
    const potTeams = teams.filter(t => t.pot === p);
    const doneCount = potTeams.filter(t => engine.completedTeams.has(t.id)).length;
    if (doneCount === 10 && p < 4) {
      highestUnlockedPot = p + 1;
    }
  }

  tabs.forEach(tab => {
    const pot = Number(tab.dataset.pot);
    const potTeams = teams.filter(t => t.pot === pot);
    const doneCount = potTeams.filter(t => engine.completedTeams.has(t.id)).length;

    tab.classList.remove('active', 'locked', 'completed');
    if (pot === engine.currentPot) tab.classList.add('active');
    if (doneCount === 10) tab.classList.add('completed');

    if (pot > highestUnlockedPot) {
      tab.classList.add('locked');
      tab.disabled = true;
    } else {
      tab.disabled = false;
    }
  });
}

function renderPotPanel() {
  const potNum = engine.currentPot;
  const potTeams = teams.filter(t => t.pot === potNum);
  const doneCount = potTeams.filter(t => engine.completedTeams.has(t.id)).length;

  els.activePotTitle.textContent = `POTE ${potNum}`;
  els.activePotCounter.textContent = `${doneCount} / ${potTeams.length}`;

  els.activePotList.innerHTML = '';

  potTeams.forEach(team => {
    const li = document.createElement('li');
    li.className = 'pot-team-card';

    if (engine.drawnTeams.has(team.id)) {
      li.classList.add('drawn');
    }
    if (team.id === selectedTeamId && !engine.completedTeams.has(team.id)) {
      li.classList.add('drawing-now');
    }

    const shieldBox = createShieldElement(team, 'pot-team-shield');
    const label = document.createElement('span');
    label.className = 'pot-team-label';
    label.textContent = `${team.name} - ${team.state}`;

    li.appendChild(shieldBox);
    li.appendChild(label);
    els.activePotList.appendChild(li);
  });
}

function renderSelectedClubPaperIfNeeded() {
  if (!selectedTeamId || isAnimating) return;
  const team = engine.teamById.get(selectedTeamId);
  if (!team) return;

  els.paperWaiting.classList.add('hidden');
  els.paperUnfolding.classList.remove('hidden');
  els.paperRevealedClub.classList.remove('hidden');
  els.paperRevealBox.classList.add('revealed');
  els.paperProgressFill.style.width = '100%';
  els.paperCountdownText.textContent = 'CLUBE SORTEADO';

  els.revealedShieldBox.replaceChildren(createShieldElement(team, 'revealed-shield-inner'));
  els.revealedPotTag.textContent = `POTE ${team.pot}`;
  els.revealedName.textContent = `${team.name} - ${team.state}`;
}

function resetPaperUI() {
  els.paperRevealBox.classList.remove('revealed');
  els.paperWaiting.classList.remove('hidden');
  els.paperUnfolding.classList.add('hidden');
  els.paperUnfolding.classList.remove('animating');
  els.paperRevealedClub.classList.add('hidden');
  els.paperProgressFill.style.width = '0%';
}

function renderSlots() {
  els.slotsContainer.innerHTML = '';

  if (!selectedTeamId) {
    els.fixturesCountTag.textContent = '0 / 16 DEFINIDOS';
    for (let i = 0; i < 16; i++) {
      const potNum = Math.floor(i / 4) + 1;
      const venue = (i % 4) < 2 ? 'C' : 'F';
      els.slotsContainer.appendChild(buildSlotRow(i + 1, potNum, venue, null, false));
    }
    return;
  }

  const slots = engine.getTeamSlots(selectedTeamId);
  const revealedCount = slots.filter(s => s.revealed).length;
  els.fixturesCountTag.textContent = `${revealedCount} / 16 DEFINIDOS`;

  slots.forEach((slot, idx) => {
    const opp = slot.revealed ? slot.opponent : null;
    els.slotsContainer.appendChild(
      buildSlotRow(idx + 1, slot.oppPot, slot.venue, opp, slot.revealed)
    );
  });
}

function buildSlotRow(index, potNum, venue, opponent, isRevealed) {
  const row = document.createElement('div');
  row.className = 'fixture-slot';
  row.dataset.slotIndex = index;

  if (isRevealed && opponent) {
    row.classList.add('filled', 'inherited');
  }

  const numSpan = document.createElement('span');
  numSpan.className = 'slot-index';
  numSpan.textContent = String(index).padStart(2, '0');

  const potSpan = document.createElement('span');
  potSpan.className = 'slot-pot-tag';
  potSpan.textContent = `POTE ${potNum}`;

  const oppDiv = document.createElement('div');
  oppDiv.className = 'slot-opponent';

  if (isRevealed && opponent) {
    oppDiv.appendChild(createShieldElement(opponent, 'slot-opp-shield'));
    const nameSpan = document.createElement('span');
    nameSpan.className = 'slot-opp-name';
    nameSpan.textContent = `${opponent.name} - ${opponent.state}`;
    oppDiv.appendChild(nameSpan);
  } else {
    const emptySpan = document.createElement('span');
    emptySpan.className = 'slot-placeholder';
    emptySpan.textContent = 'Aguardando sorteio...';
    oppDiv.appendChild(emptySpan);
  }

  const venueBadge = document.createElement('span');
  venueBadge.className = `badge-cf ${venue === 'C' ? 'badge-c' : 'badge-f'}`;
  venueBadge.textContent = venue;

  row.appendChild(numSpan);
  row.appendChild(potSpan);
  row.appendChild(oppDiv);
  row.appendChild(venueBadge);

  return row;
}

function updateButtonsState() {
  els.btnDrawAll.disabled = isAnimating;

  if (engine.completedTeams.size === 40) {
    els.btnDrawAll.classList.add('hidden');
    els.btnDrawClub.classList.add('hidden');
    els.btnDrawOpponents.classList.add('hidden');
    els.btnGenerateSchedule.classList.remove('hidden');
    return;
  }

  els.btnDrawAll.classList.remove('hidden');
  els.btnGenerateSchedule.classList.add('hidden');

  if (selectedTeamId && !engine.completedTeams.has(selectedTeamId)) {
    els.btnDrawClub.classList.add('hidden');
    els.btnDrawOpponents.classList.remove('hidden');
    els.btnDrawOpponents.disabled = isAnimating;
  } else {
    els.btnDrawOpponents.classList.add('hidden');
    els.btnDrawClub.classList.remove('hidden');

    const potTeams = teams.filter(t => t.pot === engine.currentPot);
    const remainingInPot = potTeams.filter(t => !engine.drawnTeams.has(t.id));
    els.btnDrawClub.disabled = isAnimating || remainingInPot.length === 0;
  }
}

async function handleDrawClub() {
  if (isAnimating) return;

  const potTeams = teams.filter(t => t.pot === engine.currentPot);
  const available = potTeams.filter(t => !engine.drawnTeams.has(t.id));
  if (available.length === 0) return;

  isAnimating = true;
  updateButtonsState();

  const picked = available[Math.floor(Math.random() * available.length)];

  els.drawGlobe.classList.add('spinning');
  els.paperRevealBox.classList.remove('revealed');
  els.paperWaiting.classList.add('hidden');
  els.paperUnfolding.classList.remove('hidden');
  els.paperRevealedClub.classList.add('hidden');

  els.paperUnfolding.classList.remove('animating');
  void els.paperUnfolding.offsetWidth;
  els.paperUnfolding.classList.add('animating');

  const duration = 5000;
  const start = performance.now();

  await new Promise(resolve => {
    const tick = (now) => {
      const elapsed = now - start;
      const pct = Math.min(100, (elapsed / duration) * 100);
      const secLeft = Math.max(0, Math.ceil((duration - elapsed) / 1000));

      els.paperProgressFill.style.width = `${pct}%`;
      els.paperCountdownText.textContent = secLeft > 0
        ? `ABRINDO PAPEL... ${secLeft}s`
        : 'CLUBE REVELADO!';

      if (elapsed < duration) {
        requestAnimationFrame(tick);
      } else {
        resolve();
      }
    };
    requestAnimationFrame(tick);
  });

  els.drawGlobe.classList.remove('spinning');
  els.paperRevealBox.classList.add('revealed');
  els.paperCountdownText.textContent = 'CLUBE SORTEADO';
  els.revealedShieldBox.replaceChildren(createShieldElement(picked, 'revealed-shield-inner'));
  els.revealedPotTag.textContent = `POTE ${picked.pot}`;
  els.revealedName.textContent = `${picked.name} - ${picked.state}`;
  els.paperRevealedClub.classList.remove('hidden');

  selectedTeamId = picked.id;
  engine.drawnTeams.add(picked.id);
  engine.saveState(selectedTeamId);

  isAnimating = false;
  renderPotPanel();
  renderSlots();
  updateButtonsState();
}

async function handleDrawOpponents() {
  if (isAnimating || !selectedTeamId) return;

  isAnimating = true;
  updateButtonsState();

  const slots = engine.getTeamSlots(selectedTeamId);
  const missingSlots = slots
    .map((slot, idx) => ({ ...slot, slotNumber: idx + 1 }))
    .filter(s => !s.revealed);

  for (const item of missingSlots) {
    await sleep(2000);

    engine.revealMatch(item.matchId);

    const row = els.slotsContainer.querySelector(`.fixture-slot[data-slot-index="${item.slotNumber}"]`);
    if (row) {
      row.classList.add('filled', 'newly-drawn');
      const oppDiv = row.querySelector('.slot-opponent');
      oppDiv.innerHTML = '';
      oppDiv.appendChild(createShieldElement(item.opponent, 'slot-opp-shield'));
      const nameSpan = document.createElement('span');
      nameSpan.className = 'slot-opp-name';
      nameSpan.textContent = `${item.opponent.name} - ${item.opponent.state}`;
      oppDiv.appendChild(nameSpan);
    }

    const currentCount = engine.getTeamSlots(selectedTeamId).filter(s => s.revealed).length;
    els.fixturesCountTag.textContent = `${currentCount} / 16 DEFINIDOS`;
  }

  engine.completedTeams.add(selectedTeamId);

  const potTeams = teams.filter(t => t.pot === engine.currentPot);
  const allPotDone = potTeams.every(t => engine.completedTeams.has(t.id));
  if (allPotDone && engine.currentPot < 4) {
    engine.currentPot++;
  }

  engine.saveState(selectedTeamId);
  isAnimating = false;

  renderTopProgress();
  renderPotTabs();
  renderPotPanel();
  updateButtonsState();
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function createShieldElement(team, wrapperClass) {
  const box = document.createElement('div');
  box.className = wrapperClass;

  const img = document.createElement('img');
  img.src = team.logo || `assets/img/escudos/${team.short.toLowerCase()}.png`;
  img.alt = team.name;

  img.onerror = function () {
    const fallback = document.createElement('div');
    fallback.className = 'pot-shield-fallback';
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

  initDrawPage();
});