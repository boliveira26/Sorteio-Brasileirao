const CBF_LOGO_URL = "https://assets.football-logos.cc/logos/brazil/700x700/brazil-national-team.caceec49.png";

async function loadPotsPage() {
  const grid = document.getElementById('potsGrid');

  try {
    const response = await fetch('json/times.json');
    if (!response.ok) throw new Error('Erro ao carregar json/times.json');

    const teams = await response.json();

    for (let potNumber = 1; potNumber <= 4; potNumber++) {
      const potTeams = teams.filter(t => t.pot === potNumber);

      const panel = document.createElement('article');
      panel.className = 'pot-panel';
      panel.style.animationDelay = `${(potNumber - 1) * 70}ms`;

      const header = document.createElement('div');
      header.className = 'pot-panel-header';
      header.innerHTML = `
        <h2 class="pot-panel-title">POTE ${potNumber}</h2>
        <span class="pot-panel-badge">${potTeams.length} CLUBES</span>
      `;

      const list = document.createElement('ul');
      list.className = 'pot-cards-list';

      potTeams.forEach(team => {
        const card = document.createElement('li');
        card.className = 'pot-team-card';

        const shieldBox = document.createElement('div');
        shieldBox.className = 'pot-team-shield';

        const img = document.createElement('img');
        img.src = team.logo || `assets/img/escudos/${team.short.toLowerCase()}.png`;
        img.alt = team.name;

        img.onerror = function () {
          const fallback = document.createElement('div');
          fallback.className = 'pot-shield-fallback';
          fallback.textContent = team.short;
          shieldBox.replaceChildren(fallback);
        };

        shieldBox.appendChild(img);

        const label = document.createElement('span');
        label.className = 'pot-team-label';
        label.textContent = `${team.name} - ${team.state}`;

        card.appendChild(shieldBox);
        card.appendChild(label);
        list.appendChild(card);
      });

      panel.appendChild(header);
      panel.appendChild(list);
      grid.appendChild(panel);
    }
  } catch (error) {
    console.error(error);
  }
}

function checkCbfLogo() {
  const img = document.querySelector('.cbf-brand-block img');
  if (!img) return;
  img.src = CBF_LOGO_URL;
  img.addEventListener('error', () => {
    const span = document.createElement('span');
    span.className = 'cbf-logo-fallback';
    span.textContent = 'CBF';
    img.replaceWith(span);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  checkCbfLogo();
  loadPotsPage();
});