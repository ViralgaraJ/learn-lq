import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PATHS_WITHOUT_PAGE } from './TopBar';

const APP = join(__dirname, '..', '..', 'app');

/** Every folder under /dashboard/<role>/… (not a [param]) that has no page.tsx. */
function foldersWithoutPage(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const child = join(dir, name);
    if (!statSync(child).isDirectory()) continue;
    if (!name.startsWith('[') && !existsSync(join(child, 'page.tsx'))) out.push(`/${relative(APP, child)}`);
    foldersWithoutPage(child, out);
  }
  return out;
}

describe('breadcrumb links (E3)', () => {
  it('every folder without a page is shown as text, not a link', () => {
    const missing = foldersWithoutPage(join(APP, 'dashboard')).sort();
    expect(Array.from(PATHS_WITHOUT_PAGE).sort()).toEqual(missing);
  });
});
