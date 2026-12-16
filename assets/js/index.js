const CBF_LOGO_URL = "https://assets.football-logos.cc/logos/brazil/700x700/brazil-national-team.caceec49.png";
const BRASILEIRAO_LOGO_URL = "https://assets.football-logos.cc/logos/brazil/700x700/brazilian-serie-a.7d78c4af.png";

async function loadEntryClubs() {
  const grid = document.getElementById('clubsGrid');

  try {
    const response = await fetch('json/times.json');
    if (!response.ok) throw new Error('Erro ao carregar json/times.json');

    const teams = await response.json();

    const sortedTeams = [...teams].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR')
    );

    sortedTeams.forEach((team, index) => {
      const item = document.createElement('div');
      item.className = 'club-badge-item';
      item.title = `${team.name} - ${team.state}`;
      item.style.animationDelay = `${index * 10}ms`;

      const img = document.createElement('img');
      img.src = team.logo || `assets/img/escudos/${team.short.toLowerCase()}.png`;
      img.alt = team.name;

      img.onerror = function () {
        const fallback = document.createElement('div');
        fallback.className = 'club-shield-fallback';
        fallback.textContent = team.short;
        item.replaceChildren(fallback);
      };

      item.appendChild(img);
      grid.appendChild(item);
    });
  } catch (error) {
    console.error(error);
  }
}

function handleLogoFallback(imgElement, text) {
  const span = document.createElement('span');
  span.className = 'cbf-logo-fallback';
  span.textContent = text;
  imgElement.replaceWith(span);
}

function loadMainLogos() {
  const cbfImg = document.querySelector('.cbf-brand-block img');
  if (cbfImg) {
    cbfImg.src = CBF_LOGO_URL;
    cbfImg.addEventListener('error', () => handleLogoFallback(cbfImg, 'CBF'));
  }

  const brasImg = document.querySelector('.hero-logo-box img');
  if (brasImg) {
    brasImg.src = BRASILEIRAO_LOGO_URL;
    brasImg.addEventListener('error', () => handleLogoFallback(brasImg, 'BRASILEIRÃO'));
  }
}

document.addEventListener('DOMContentLoaded', () => {
  loadMainLogos();
  loadEntryClubs();

  const btnViewPots = document.getElementById('btnViewPots');
  if (btnViewPots) {
    btnViewPots.addEventListener('click', () => {
      window.location.href = 'potes.html';
    });
  }

  const btnStartDraw = document.getElementById('btnStartDraw');
  if (btnStartDraw) {
    btnStartDraw.addEventListener('click', () => {
      window.location.href = 'sorteio.html';
    });
  }
});