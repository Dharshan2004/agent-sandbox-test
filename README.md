# agent-sandbox-test
Throwaway sandbox for testing coding-agent tools
- `hello.js` exports `greet(name)`, which returns `'Hello, <name>!'`.

## Election voting app

A zero-dependency Node.js app (Node 18+) to run simple elections.

```sh
npm start            # serves http://localhost:3000
PORT=8080 DATA_FILE=elections.json npm start   # custom port, persist to a JSON file
npm test
```

Features:

- Create an election with a title, an optional description and 2–20 unique candidates.
- Each voter casts one vote per election, identified by a voter ID. A repeat ID gets HTTP 409.
- Ballots are secret. The store keeps a per-election SHA-256 hash of each voter ID and a per-candidate tally, never which voter chose which candidate.
- Live results with vote counts, percentages and the leader (ties included).
- Close an election to stop voting and show final results.

Without `DATA_FILE`, data lives in memory and resets on restart.

### API

| Method | Path | Body |
| --- | --- | --- |
| `GET` | `/api/elections` | |
| `POST` | `/api/elections` | `{ title, description?, candidates: string[] }` |
| `GET` | `/api/elections/:id` | |
| `POST` | `/api/elections/:id/votes` | `{ voterId, candidateId }` |
| `POST` | `/api/elections/:id/close` | |
| `GET` | `/api/elections/:id/results` | |
