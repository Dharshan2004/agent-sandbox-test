const test = require('node:test');
const assert = require('node:assert/strict');
const { ElectionStore, ElectionError } = require('../src/election-store');

function setup() {
  const store = new ElectionStore();
  const election = store.createElection({ title: 'Club President', candidates: ['Ada', 'Grace', 'Linus'] });
  const [ada, grace] = election.candidates;
  return { store, election, ada, grace };
}

test('createElection validates input', () => {
  const store = new ElectionStore();
  assert.throws(() => store.createElection({ title: '', candidates: ['A', 'B'] }), ElectionError);
  assert.throws(() => store.createElection({ title: 'T', candidates: ['A'] }), /at least 2/);
  assert.throws(() => store.createElection({ title: 'T', candidates: ['A', 'a'] }), /unique/);
});

test('castVote tallies votes and blocks double voting', () => {
  const { store, election, ada, grace } = setup();
  store.castVote(election.id, { voterId: 'v1', candidateId: ada.id });
  store.castVote(election.id, { voterId: 'v2', candidateId: ada.id });
  store.castVote(election.id, { voterId: 'v3', candidateId: grace.id });
  assert.throws(
    () => store.castVote(election.id, { voterId: ' V1 ', candidateId: grace.id }),
    (err) => err.status === 409,
  );
  const results = store.getResults(election.id);
  assert.equal(results.totalVotes, 3);
  assert.deepEqual(results.winners, ['Ada']);
  assert.equal(results.results[0].percentage, 66.7);
});

test('ballots are secret', () => {
  const { store, election, ada } = setup();
  store.castVote(election.id, { voterId: 'alice', candidateId: ada.id });
  const raw = JSON.stringify(store.getRaw(election.id));
  assert.ok(!raw.includes('alice'));
  assert.ok(!JSON.stringify(store.getElection(election.id)).includes('voters'));
});

test('ties report every leading candidate', () => {
  const { store, election, ada, grace } = setup();
  store.castVote(election.id, { voterId: 'v1', candidateId: ada.id });
  store.castVote(election.id, { voterId: 'v2', candidateId: grace.id });
  const results = store.getResults(election.id);
  assert.equal(results.tie, true);
  assert.deepEqual(results.winners.sort(), ['Ada', 'Grace']);
});

test('closed elections reject votes', () => {
  const { store, election, ada } = setup();
  store.closeElection(election.id);
  assert.throws(() => store.castVote(election.id, { voterId: 'v1', candidateId: ada.id }), /closed/);
  assert.throws(() => store.closeElection(election.id), (err) => err.status === 409);
});

test('unknown elections and candidates are rejected', () => {
  const { store, election } = setup();
  assert.throws(() => store.getElection('missing'), (err) => err.status === 404);
  assert.throws(() => store.castVote(election.id, { voterId: 'v1', candidateId: 'nope' }), /candidate not found/);
});
