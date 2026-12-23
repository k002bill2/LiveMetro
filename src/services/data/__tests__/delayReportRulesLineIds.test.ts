/**
 * firestore.rules only accepts a delay report for a listed line. A line that is
 * in the bundled station data but not in the rules could not be reported.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { getAvailableLocalLineIds } from '@/services/data/stationsDataService';

const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');
const list = /function isReportLineId\(v\) \{\s*return v in \[([^\]]*)\]/.exec(rules)?.[1] ?? '';
const allowedLineIds = Array.from(list.matchAll(/'([^']+)'/g), match => match[1]);

describe('delayReports lineId allowlist in firestore.rules', () => {
  it('matches the line ids the report form offers', () => {
    const formLineIds = getAvailableLocalLineIds();
    expect(formLineIds.length).toBeGreaterThan(20);
    expect([...allowedLineIds].sort()).toEqual([...formLineIds].sort());
  });
});
