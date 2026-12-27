// Check a release record, offline. The reviewer remains responsible for each claim.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const controls = ['origin','worker','cache','identity','transfer','sync','navigation','push','rollback'];
function requireText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Missing ' + field);
  return value;
}

export function review(record, expectedBuild) {
  requireText(expectedBuild, 'expected build');
  if (record?.build !== expectedBuild) throw new Error('Wrong build for this review');
  const {build, target, checkedOn, reviewer, checks} = record;
  requireText(target, 'target');
  requireText(reviewer, 'reviewer');
  if (!/^\d{4}-\d\d-\d\d$/.test(checkedOn) || !Number.isFinite(Date.parse(checkedOn)) ||
      new Date(checkedOn).toISOString().slice(0,10) !== checkedOn) throw new Error('Invalid checkedOn date');
  if (!checks || Array.isArray(checks) || typeof checks !== 'object') throw new Error('Expected checks object');
  for (const key of Object.keys(checks)) if (!controls.includes(key)) throw new Error('Unexpected check ' + key);
  const failed = [], missing = [];
  const rows = controls.map(key => {
    const row = Object.hasOwn(checks, key) ? checks[key] : {status:'not_run', observation:'No record supplied'};
    const status = row?.status;
    const owner = requireText(row?.owner ?? reviewer, key + '.owner');
    if (!['pass','fail','not_run','na'].includes(status)) throw new Error('Invalid status for ' + key);
    const observation = requireText(row.observation, key + '.observation');
    if (status === 'not_run') {
      missing.push(key);
      return {key, status, owner, observation, source:'none', evidence:null};
    }
    if (status === 'na') {
      if (!['transfer','sync','push'].includes(key)) throw new Error('Cannot waive ' + key);
      if (row.source !== 'inventory') throw new Error('Require build inventory for ' + key);
    } else if (!['test','inspection','operator'].includes(row.source)) {
      throw new Error('Unknown evidence source for ' + key);
    }
    if (status === 'fail') failed.push(key);
    const evidence = requireText(row.evidence, key + '.evidence');
    return {key, status, owner, observation, source:row.source, evidence};
  });
  return {
    build, target, checkedOn, reviewer, checks:rows, failed, missing,
    decision: failed.length ? 'stop' : missing.length ? 'hold' : 'evidence-complete',
    scope: 'Checks the supplied record only. Confirm evidence, build, freshness and release approval separately.'
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 4) throw new Error('Usage: node review.mjs record.json expected-build');
    const result = review(JSON.parse(readFileSync(process.argv[2], 'utf8')), process.argv[3]);
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = {stop:1, hold:3, 'evidence-complete':0}[result.decision];
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Invalid JSON' : error.message);
    process.exitCode = 2;
  }
}
