const crypto = require('node:crypto');
const fs = require('node:fs');

/** Error with an HTTP-friendly status code. */
class ElectionError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'ElectionError';
    this.status = status;
  }
}

const MIN_CANDIDATES = 2;
const MAX_CANDIDATES = 20;

function hashVoterId(electionId, voterId) {
  return crypto.createHash('sha256').update(`${electionId}:${voterId}`).digest('hex');
}

function cleanText(value, field, { required = true, max = 200 } = {}) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw new ElectionError(`${field} must be a string`);
  const text = value.trim();
  if (required && !text) throw new ElectionError(`${field} is required`);
  if (text.length > max) throw new ElectionError(`${field} must be at most ${max} characters`);
  return text;
}

/**
 * Stores elections and ballots. Ballots are secret: the store keeps a hashed
 * voter ID to block double voting and a per-candidate tally, but never links
 * a voter to a candidate.
 */
class ElectionStore {
  /**
   * @param {object} [options]
   * @param {string} [options.file] - Optional JSON file for persistence.
   */
  constructor({ file } = {}) {
    this.file = file;
    this.elections = new Map();
    if (file && fs.existsSync(file)) {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const election of data.elections || []) this.elections.set(election.id, election);
    }
  }

  save() {
    if (!this.file) return;
    const data = { elections: [...this.elections.values()] };
    fs.writeFileSync(this.file, JSON.stringify(data, null, 2));
  }

  createElection({ title, description, candidates } = {}) {
    const cleanTitle = cleanText(title, 'title', { max: 120 });
    const cleanDescription = cleanText(description, 'description', { required: false, max: 1000 });
    if (!Array.isArray(candidates)) throw new ElectionError('candidates must be an array');
    const names = candidates.map((c) => cleanText(c, 'candidate name', { max: 100 }));
    if (names.length < MIN_CANDIDATES) {
      throw new ElectionError(`an election needs at least ${MIN_CANDIDATES} candidates`);
    }
    if (names.length > MAX_CANDIDATES) {
      throw new ElectionError(`an election can have at most ${MAX_CANDIDATES} candidates`);
    }
    const lower = names.map((n) => n.toLowerCase());
    if (new Set(lower).size !== lower.length) throw new ElectionError('candidate names must be unique');

    const election = {
      id: crypto.randomUUID(),
      title: cleanTitle,
      description: cleanDescription,
      status: 'open',
      createdAt: new Date().toISOString(),
      closedAt: null,
      candidates: names.map((name) => ({ id: crypto.randomUUID(), name, votes: 0 })),
      voters: [],
    };
    this.elections.set(election.id, election);
    this.save();
    return this.toPublic(election);
  }

  getRaw(id) {
    const election = this.elections.get(id);
    if (!election) throw new ElectionError('election not found', 404);
    return election;
  }

  /** Election without ballot data. */
  toPublic(election) {
    return {
      id: election.id,
      title: election.title,
      description: election.description,
      status: election.status,
      createdAt: election.createdAt,
      closedAt: election.closedAt,
      candidates: election.candidates.map(({ id, name }) => ({ id, name })),
      totalVotes: election.voters.length,
    };
  }

  listElections() {
    return [...this.elections.values()]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((e) => this.toPublic(e));
  }

  getElection(id) {
    return this.toPublic(this.getRaw(id));
  }

  castVote(electionId, { voterId, candidateId } = {}) {
    const election = this.getRaw(electionId);
    if (election.status !== 'open') throw new ElectionError('this election is closed', 409);
    const cleanVoter = cleanText(voterId, 'voterId', { max: 100 });
    const candidate = election.candidates.find((c) => c.id === candidateId);
    if (!candidate) throw new ElectionError('candidate not found in this election');
    const voterHash = hashVoterId(election.id, cleanVoter.toLowerCase());
    if (election.voters.includes(voterHash)) {
      throw new ElectionError('this voter ID has already voted in this election', 409);
    }
    election.voters.push(voterHash);
    candidate.votes += 1;
    this.save();
    return { ok: true, totalVotes: election.voters.length };
  }

  closeElection(id) {
    const election = this.getRaw(id);
    if (election.status === 'closed') throw new ElectionError('this election is already closed', 409);
    election.status = 'closed';
    election.closedAt = new Date().toISOString();
    this.save();
    return this.toPublic(election);
  }

  getResults(id) {
    const election = this.getRaw(id);
    const totalVotes = election.voters.length;
    const results = election.candidates
      .map(({ id: candidateId, name, votes }) => ({
        candidateId,
        name,
        votes,
        percentage: totalVotes ? Math.round((votes / totalVotes) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
    const top = results.length ? results[0].votes : 0;
    const winners = top > 0 ? results.filter((r) => r.votes === top).map((r) => r.name) : [];
    return {
      electionId: election.id,
      title: election.title,
      status: election.status,
      totalVotes,
      results,
      winners,
      tie: winners.length > 1,
    };
  }
}

module.exports = { ElectionStore, ElectionError };
