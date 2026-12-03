const app = document.getElementById('app');

async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `request failed (${res.status})`);
  return data;
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function message(el, text, type = 'error') {
  el.innerHTML = text ? `<div class="message ${type}" data-testid="message">${esc(text)}</div>` : '';
}

async function renderHome() {
  const elections = await api('/elections');
  app.innerHTML = `
    <section class="card" data-testid="election-list">
      <h1>Elections</h1>
      ${elections.length ? `<ul class="list">${elections.map((e) => `
        <li>
          <div>
            <a href="#/elections/${e.id}">${esc(e.title)}</a>
            <div class="muted">${e.candidates.length} candidates · ${e.totalVotes} votes</div>
          </div>
          <span class="badge ${e.status}">${e.status}</span>
        </li>`).join('')}</ul>` : '<p class="muted">No elections yet. Create one below.</p>'}
    </section>
    <section class="card">
      <h2>Create an election</h2>
      <form id="create-form" data-testid="create-form">
        <label for="title">Title</label>
        <input id="title" name="title" type="text" required maxlength="120" placeholder="e.g. Student Council President 2027">
        <label for="description">Description (optional)</label>
        <textarea id="description" name="description" rows="2" maxlength="1000"></textarea>
        <label>Candidates</label>
        <div id="candidates"></div>
        <div class="actions">
          <button type="button" class="secondary" id="add-candidate">+ Add candidate</button>
          <button type="submit" data-testid="create-submit">Create election</button>
        </div>
        <div id="create-msg"></div>
      </form>
    </section>`;

  const list = document.getElementById('candidates');
  const addRow = (value = '') => {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<input type="text" name="candidate" maxlength="100" placeholder="Candidate name" value="${esc(value)}">
      <button type="button" class="secondary" aria-label="Remove candidate">✕</button>`;
    row.querySelector('button').onclick = () => row.remove();
    list.appendChild(row);
  };
  addRow();
  addRow();
  document.getElementById('add-candidate').onclick = () => addRow();

  document.getElementById('create-form').onsubmit = async (event) => {
    event.preventDefault();
    const form = event.target;
    const candidates = [...form.querySelectorAll('input[name=candidate]')].map((i) => i.value.trim()).filter(Boolean);
    try {
      const election = await api('/elections', {
        method: 'POST',
        body: { title: form.title.value, description: form.description.value, candidates },
      });
      location.hash = `#/elections/${election.id}`;
    } catch (err) {
      message(document.getElementById('create-msg'), err.message);
    }
  };
}

function renderResults(results) {
  const winnerText = results.winners.length
    ? `${results.status === 'closed' ? (results.tie ? 'Tie' : 'Winner') : (results.tie ? 'Tied lead' : 'Leading')}: ${results.winners.map(esc).join(', ')}`
    : 'No votes yet.';
  return `
    <div class="winner-banner" data-testid="winner">${winnerText}</div>
    ${results.results.map((r) => `
      <div class="bar-row ${results.winners.includes(r.name) ? 'winner' : ''}" data-testid="result-row">
        <div class="bar-label"><span>${esc(r.name)}</span><span>${r.votes} ${r.votes === 1 ? 'vote' : 'votes'} (${r.percentage}%)</span></div>
        <div class="bar"><span style="width:${r.percentage}%"></span></div>
      </div>`).join('')}
    <p class="muted">Total votes: ${results.totalVotes}</p>`;
}

async function renderElection(id) {
  const [election, results] = await Promise.all([api(`/elections/${id}`), api(`/elections/${id}/results`)]);
  const open = election.status === 'open';
  app.innerHTML = `
    <p><a href="#/">← All elections</a></p>
    <section class="card" data-testid="election-detail">
      <h1>${esc(election.title)} <span class="badge ${election.status}">${election.status}</span></h1>
      ${election.description ? `<p>${esc(election.description)}</p>` : ''}
      ${open ? `
        <form id="vote-form" data-testid="vote-form">
          <label for="voter-id">Your voter ID</label>
          <input id="voter-id" name="voterId" type="text" required maxlength="100" placeholder="e.g. your student or member number">
          <label>Choose one candidate</label>
          ${election.candidates.map((c) => `
            <label class="choice"><input type="radio" name="candidate" value="${c.id}" required> ${esc(c.name)}</label>`).join('')}
          <div class="actions">
            <button type="submit" data-testid="vote-submit">Cast vote</button>
            <button type="button" class="danger" id="close-btn" data-testid="close-election">Close election</button>
          </div>
          <div id="vote-msg"></div>
        </form>` : `<p class="muted">Voting closed on ${new Date(election.closedAt).toLocaleString()}.</p>`}
    </section>
    <section class="card" data-testid="results">
      <h2>${open ? 'Live results' : 'Final results'}</h2>
      <div id="results-body">${renderResults(results)}</div>
    </section>`;

  if (!open) return;
  const msg = document.getElementById('vote-msg');
  document.getElementById('vote-form').onsubmit = async (event) => {
    event.preventDefault();
    const form = event.target;
    const choice = form.querySelector('input[name=candidate]:checked');
    try {
      await api(`/elections/${id}/votes`, {
        method: 'POST',
        body: { voterId: form.voterId.value, candidateId: choice && choice.value },
      });
      form.reset();
      document.getElementById('results-body').innerHTML = renderResults(await api(`/elections/${id}/results`));
      message(msg, 'Your vote was recorded. Thank you!', 'success');
    } catch (err) {
      message(msg, err.message);
    }
  };
  document.getElementById('close-btn').onclick = async () => {
    if (!confirm('Close this election? No more votes will be accepted.')) return;
    try {
      await api(`/elections/${id}/close`, { method: 'POST' });
      renderElection(id);
    } catch (err) {
      message(msg, err.message);
    }
  };
}

async function route() {
  const match = location.hash.match(/^#\/elections\/([\w-]+)/);
  try {
    if (match) await renderElection(match[1]);
    else await renderHome();
  } catch (err) {
    app.innerHTML = `<section class="card"><p class="message error">${esc(err.message)}</p><p><a href="#/">← All elections</a></p></section>`;
  }
}

window.addEventListener('hashchange', route);
route();
