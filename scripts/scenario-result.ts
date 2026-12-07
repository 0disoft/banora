import { studioControl } from './studio-control.js';

/** The CLI parenthesizes its callback; a formatter's final semicolon is a statement terminator. */
export function scenarioExpression(
  source: string,
  { input, isolated }: { input?: string; isolated?: boolean } = {},
): string {
  const callback = source.trimEnd().replace(/;$/, '');
  const run = `const studioControl = ${studioControl.toString()}; return await (\n${callback}\n)(page, studioControl, ${JSON.stringify(input)});`;
  return isolated
    ? `async (root) => {
        const context = await root.context().browser().newContext({ locale: 'en-US' });
        try {
          const page = await context.newPage();
          await page.goto(root.url());
          ${run}
        } finally {
          await context.close();
        }
      }\n`
    : `async (page) => { ${run} }\n`;
}

/** Only an actual CLI Result can prove the complete scenario returned. */
export function readScenarioResult(output: string): unknown {
  const results = output.split(/^### /m).filter((section) => /^Result\r?\n/.test(section));
  let value: unknown;
  try {
    if (results.length === 1) value = JSON.parse(results[0]!.replace(/^Result\r?\n/, '').trim());
  } catch {
    /* Incomplete or malformed output cannot establish completion. */
  }
  return value;
}

export function requireScenarioResult(output: string, expected: string): void {
  if (readScenarioResult(output) !== expected)
    throw new Error(`Scenario did not return ${expected}:\n${output}`);
}
