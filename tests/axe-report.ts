import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from '@playwright/test';
import type AxeBuilder from '@axe-core/playwright';

type AxeResults = Awaited<ReturnType<AxeBuilder['analyze']>>;

const scansPerTest = new Map<string, number>();

/**
 * Save an axe scan so CI can report it to Ablebase (see tests.yml).
 * Files are named by test and scan order, so a retry overwrites the
 * failed attempt's scans rather than reporting both.
 */
export function saveAxeResults(results: AxeResults) {
  const info = test.info();
  const key = `${info.testId}-${info.retry}`;
  const index = scansPerTest.get(key) ?? 0;
  scansPerTest.set(key, index + 1);

  const dir = join(info.project.outputDir, 'axe');
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, `${info.testId}-${index}.json`),
    JSON.stringify({
      url: results.url,
      violations: results.violations.map(
        ({ id, help, impact, tags, nodes }) => ({
          id,
          help,
          impact,
          tags,
          targets: nodes.map((node) => node.target.flat().join(' ')),
        })
      ),
    })
  );
}
