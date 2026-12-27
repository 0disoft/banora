import { createInterface } from 'node:readline';
import { existsSync, writeFileSync } from 'node:fs';

const held = new Map();
let commands = 0;
let reviewPaused = true;
let reviewFailure = true;
let recovering;
let measurements = 0;
function reply(query) {
  const last = query.moves.at(-1)?.[0];
  const currentPlayer = last ? (last === 'B' ? 'W' : 'B') : query.initialPlayer;
  console.log(
    JSON.stringify({
      id: query.id,
      turnNumber: query.analyzeTurns[0],
      isDuringSearch: false,
      rootInfo: {
        currentPlayer,
        visits: query.id.startsWith('probe-') ? query.maxVisits : 32,
        winrate: 0.6,
        scoreLead: query.komi + (query.id.startsWith('review-') ? query.moves.length / 10 : 0),
      },
      moveInfos: query.id.startsWith('measure-')
        ? query.allowMoves[0].moves.map((move, order) => ({
            move,
            order,
            visits: 32,
            winrate: 0.6,
            scoreLead: move === 'pass' ? -3 : 2,
            pv: [move],
          }))
        : [10.5, 11.5].includes(query.komi) && query.id.startsWith('review-')
          ? [
              {
                move: 'C7',
                order: 0,
                visits: 30,
                winrate: 0.7,
                scoreLead: 0,
                pv: ['C7', 'pass', 'D6'],
              },
              ...(query.komi === 11.5
                ? ['A9', 'B8', 'E5', 'F4', 'G3', 'H2', 'J1', 'A1']
                : ['A9', 'B8']
              )
                .slice(query.moves.length, query.moves.length + 1)
                .map((move) => ({
                  move,
                  order: 1,
                  visits: 2,
                  winrate: 0.3,
                  scoreLead: currentPlayer === 'B' ? -4 : 4,
                  pv: [move],
                })),
            ]
          : query.id.startsWith('review-')
            ? [
                { move: 'pass', order: 0, visits: 16, winrate: 0.6, scoreLead: 0, pv: ['pass'] },
                ...(query.komi === 7.5 && !last
                  ? [{ move: 'A9', order: 1, visits: 8, winrate: 0.4, scoreLead: -4, pv: ['A9'] }]
                  : []),
              ]
            : [],
    }),
  );
}
for await (const line of createInterface({ input: process.stdin })) {
  const query = JSON.parse(line);
  if (query.action === 'terminate') {
    // A final response arriving after a scoped termination must stay in the host.
    const late = held.get(query.terminateId);
    if (late) {
      held.delete(query.terminateId);
      if (late.id.startsWith('review-')) reviewPaused = false;
      reply(late);
    }
  } else if (query.id.startsWith('probe-')) {
    reply(query);
  } else if (query.id.startsWith('measure-')) {
    if (++measurements > 2) held.set(query.id, query);
    else reply(query);
  } else if (query.id.startsWith('review-') && [10.5, 11.5].includes(query.komi)) {
    reply(query);
  } else if (query.id.startsWith('review-') && query.komi === 7.5) {
    if (recovering === undefined) {
      recovering = existsSync('review-recovery-started');
      writeFileSync('review-recovery-started', '');
    }
    if (!recovering && query.moves.length >= 4) held.set(query.id, query);
    else reply(query);
  } else if (query.id.startsWith('review-') && query.komi === 9.5) {
    if (query.moves.length >= 4) process.exit(23);
    reply(query);
  } else if (query.id.startsWith('review-')) {
    if (query.komi === 8.5 || (reviewPaused && query.moves.length >= 4)) held.set(query.id, query);
    else if (reviewFailure && query.moves.length === 130) {
      reviewFailure = false;
      console.log(JSON.stringify({ id: query.id, error: 'Fixture failed at move 130' }));
    } else reply(query);
  } else {
    commands++;
    // The smoke cancels 1–2 explicitly, switches during 6–7 and closes during 8–9.
    if (commands <= 2 || (commands >= 6 && commands <= 9)) held.set(query.id, query);
    else reply(query);
  }
}
