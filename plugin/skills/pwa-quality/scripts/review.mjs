// Check a release record, offline. The reviewer remains responsible for each claim.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const controls = ['origin','worker','cache','identity','transfer','sync','navigation','push','rollback'];
const updateFields = ['sameIcon','saved','pending','draft','offline','interruption','rollback'];
const optionalFeatures = ['saved','pending','draft','offline'];
function requireText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Missing ' + field);
  return value;
}

// A syntactic check catches obvious stand-ins. Only reviewers can verify the referenced artifact.
export function requireDetail(value, field) {
  const text = requireText(value,field).trim();
  if (!/[\p{L}\p{N}]/u.test(text) ||
      /^(?:ok(?:ay)?|pass(?:ed)?|yes|true|false|none|null|unknown|n[./ ]?a|tbd|todo|test|ок|да|нет|неизвестно)[.!?]*$/iu.test(text)) {
    throw new Error('Replace placeholder in ' + field);
  }
  return text;
}

export function checkDate(value, field = 'checkedOn') {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value) ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10) !== value ||
      value > new Date().toISOString().slice(0,10)) throw new Error('Invalid or future ' + field + ' date');
  return value;
}

function checkUpdate(update, build) {
  if (!update || typeof update !== 'object' || Array.isArray(update)) throw new Error('Expected rollback.update object');
  for (const key of Object.keys(update)) {
    if (!['from','to','exemptions',...updateFields].includes(key)) throw new Error('Unexpected rollback.update.' + key);
  }
  const {from, to, exemptions = {}} = update;
  for (const [key,id] of Object.entries({from,to})) {
    if (id === undefined) continue;
    if (requireDetail(id,'rollback.update.' + key) !== id || (key === 'to' ? id !== build : id === build)) {
      throw new Error('Invalid build for rollback.update.' + key);
    }
  }
  if (!exemptions || typeof exemptions !== 'object' || Array.isArray(exemptions)) {
    throw new Error('Expected rollback.update.exemptions object');
  }
  for (const key of Object.keys(exemptions)) {
    if (!optionalFeatures.includes(key) || update[key] !== 'na') throw new Error('Unexpected rollback.update.exemptions.' + key);
  }
  for (const key of updateFields) {
    const value = update[key];
    if (value === undefined || ['pass','fail','not_run'].includes(value)) continue;
    if (value !== 'na' || !optionalFeatures.includes(key)) throw new Error('Invalid status for rollback.update.' + key);
    requireDetail(exemptions[key],'rollback.update.exemptions.' + key);
  }
  return update;
}

function checkRow(row, key, reviewer) {
  const status = row?.status;
  const owner = requireText(row?.owner ?? reviewer, key + '.owner');
  if (!['pass','fail','not_run','na'].includes(status)) throw new Error('Invalid status for ' + key);
  if (key === 'rollback') {
    for (const field of Object.keys(row)) {
      if (!['owner','status','source','evidence','observation','update'].includes(field)) {
        throw new Error('Unexpected rollback.' + field);
      }
    }
  }
  const observation = requireDetail(row.observation, key + '.observation');
  if (status === 'not_run') return {key, status, owner, observation, source:'none', evidence:null};
  if (key === 'rollback' && status === 'pass' && row.source === 'inspection' && row.update?.sameIcon === 'pass') {
    throw new Error('Require a test or operator receipt for the original icon');
  }
  if (status === 'na') {
    if (!['transfer','sync','push'].includes(key)) throw new Error('Cannot waive ' + key);
    if (row.source !== 'inventory') throw new Error('Require build inventory for ' + key);
  } else if (!['test','inspection','operator'].includes(row.source)) {
    throw new Error('Unknown evidence source for ' + key);
  }
  const evidence = requireDetail(row.evidence, key + '.evidence');
  return {key, status, owner, observation, source:row.source, evidence};
}

export function review(record, expectedBuild, requirements = {}) {
  requireText(expectedBuild, 'expected build');
  if (record?.build !== expectedBuild) throw new Error('Wrong build for this review');
  const {build, target, checkedOn, reviewer, checks} = record;
  if (!checks || Array.isArray(checks) || typeof checks !== 'object') throw new Error('Expected checks object');
  // Collect failures before inspecting receipts. A malformed record still stops the same build.
  const update = checks.rollback?.update;
  const updateFailed = updateFields.filter(key => update?.[key] === 'fail');
  const failed = controls.filter(key => checks[key]?.status === 'fail' || (key === 'rollback' && updateFailed.length));
  const errors = [], missing = [];
  function inspect(check) {
    try { return check(); }
    catch (error) {
      if (!failed.length) throw error;
      errors.push(error.message);
    }
  }
  inspect(() => requireText(target,'target'));
  inspect(() => requireText(reviewer,'reviewer'));
  inspect(() => checkDate(checkedOn));
  inspect(() => {
    if (requirements.target !== undefined && requireText(requirements.target,'expected target') !== target) {
      throw new Error('Wrong target for this review');
    }
    if (requirements.since !== undefined && checkedOn < checkDate(requirements.since,'since')) {
      throw new Error('Review is stale for the supplied cutoff');
    }
  });
  for (const key of Object.keys(checks)) {
    if (!controls.includes(key)) inspect(() => { throw new Error('Unexpected check ' + key); });
  }
  const rows = controls.map(key => {
    const row = Object.hasOwn(checks,key) ? checks[key] : {status:'not_run', observation:'No record supplied'};
    const result = inspect(() => checkRow(row,key,reviewer));
    const checked = result ?? {key, status:failed.includes(key) ? 'fail' : 'not_run', owner:row?.owner ?? reviewer,
      observation:row?.observation ?? null, source:row?.source ?? 'none', evidence:null};
    if (key === 'rollback') {
      const details = inspect(() => checkUpdate(update === undefined ? {} : update, build));
      const pending = ['from','to',...updateFields].filter(k =>
        !updateFailed.includes(k) && (details?.[k] === undefined || details[k] === 'not_run'));
      checked.update = {...details, missing:pending, failed:updateFailed};
      if (updateFailed.length) checked.status = 'fail';
      else if (pending.length && checked.status === 'pass') checked.status = 'not_run';
    }
    if (!result || checked.status === 'not_run') missing.push(key);
    return checked;
  });
  return {
    build, target, checkedOn, reviewer, checks:rows, failed, missing, errors,
    decision: failed.length ? 'stop' : missing.length ? 'hold' : 'evidence-complete',
    scope: 'One supplied record only. Independently verify evidence, target coverage and release approval.'
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [file, build, ...args] = process.argv.slice(2);
    const usage = 'Usage: node review.mjs record.json expected-build [--target name] [--since YYYY-MM-DD]';
    if (!file || !build || args.length % 2) throw new Error(usage);
    const requirements = {};
    for (let i=0; i<args.length; i+=2) {
      const flag=args[i], key=flag.slice(2);
      if (!['--target','--since'].includes(flag) || Object.hasOwn(requirements,key)) throw new Error(usage);
      requirements[key]=args[i+1];
    }
    const result = review(JSON.parse(readFileSync(file,'utf8')), build, requirements);
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = {stop:1, hold:3, 'evidence-complete':0}[result.decision];
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Invalid JSON' : error.message);
    process.exitCode = 2;
  }
}
