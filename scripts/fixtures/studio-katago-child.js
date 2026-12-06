import { createInterface } from 'node:readline';

const firstBatch = new Map();
let commands = 0;
function reply(query) {
  const last = query.moves.at(-1)?.[0];
  const currentPlayer = last ? (last === 'B' ? 'W' : 'B') : query.initialPlayer;
  console.log(
    JSON.stringify({
      id: query.id,
      turnNumber: query.analyzeTurns[0],
      isDuringSearch: false,
      rootInfo: { currentPlayer, visits: 32, winrate: 0.6, scoreLead: query.komi },
      moveInfos: [],
    }),
  );
}
for await (const line of createInterface({ input: process.stdin })) {
  const query = JSON.parse(line);
  if (query.action === 'terminate') {
    // A final response arriving after a scoped termination must stay in the host.
    const late = firstBatch.get(query.terminateId);
    if (late) {
      firstBatch.delete(query.terminateId);
      reply(late);
    }
  } else if (++commands <= 2) firstBatch.set(query.id, query);
  else reply(query);
}
