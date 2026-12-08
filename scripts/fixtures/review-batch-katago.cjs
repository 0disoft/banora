const { appendFileSync, existsSync } = require('node:fs');
const { createInterface } = require('node:readline');

const input = createInterface({ input: process.stdin });
input.on('line', (line) => {
  const query = JSON.parse(line);
  if (query.action === 'terminate') return;
  appendFileSync('queries.ndjson', line + '\n');
  if (query.komi === 7.5 && query.moves.length >= 2 && existsSync('hold-review')) return;
  if (query.komi === 9.5 && query.moves.length === 1) {
    console.log(JSON.stringify({ id: query.id, error: 'Synthetic failed position' }));
    return;
  }
  const last = query.moves.at(-1)?.[0];
  const currentPlayer = last === 'B' ? 'W' : last === 'W' ? 'B' : (query.initialPlayer ?? 'B');
  console.log(
    JSON.stringify({
      id: query.id,
      turnNumber: query.analyzeTurns[0],
      isDuringSearch: false,
      rootInfo: { currentPlayer, visits: query.maxVisits, winrate: 0.5, scoreLead: 0 },
      moveInfos: [],
    }),
  );
});
