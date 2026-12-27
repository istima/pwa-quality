// Inputs are human-reviewed evidence, never guessed from the presence of a manifest.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import {checkDate, requireDetail} from './review.mjs';

function choice(value, options, key) {
  if (!options.includes(value)) throw new Error('Invalid ' + key + ', expected ' + options.join(' | '));
}
function nonempty(value, key) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Missing ' + key);
}
function number(value, key, max = Infinity, min = 0) {
  if (!Number.isFinite(value) || value < min || value > max) throw new Error('Invalid ' + key);
  return value;
}

// Both RPMs use comparable ONLINE page views. q includes offline/suppressed views
// only when they are excluded from the denominator of the supplied PWA RPM.
export function scenario(s) {
  const m = number(s.movedViews, 'movedViews');
  const extra = number(s.extraViews, 'extraViews');
  const q = number(s.eligibleShare, 'eligibleShare', 1);
  const web = number(s.webPageRPM, 'webPageRPM');
  const app = number(s.appPageRPM, 'appPageRPM');
  const cost = number(s.cost, 'cost');
  const margin = number(s.otherMarginDelta, 'otherMarginDelta', Infinity, -Infinity);
  const displaced = m * web / 1000;
  const effective = q * app / 1000;
  const recovered = m * effective;
  const newRevenue = extra * effective;
  // Ignore only floating-point noise relative to the terms being summed.
  function total(...parts) {
    const sum = parts.reduce((a,b)=>a+b,0);
    const tolerance = 8 * Number.EPSILON * Math.max(...parts.map(Math.abs));
    return Math.abs(sum) <= tolerance ? 0 : sum;
  }
  const adDelta = total(recovered, newRevenue, -displaced);
  const netDelta = total(adDelta, margin, -cost);
  function required(gap) {
    if (gap <= 0) return 0;
    if (effective === 0) return null;
    const views = gap / effective;
    const rounded = Math.max(1, Math.ceil(views - 8 * Number.EPSILON * views));
    if (!Number.isSafeInteger(rounded)) throw new Error('View count out of range');
    return rounded;
  }
  const result = { displaced, recovered, newRevenue, adDelta, netDelta,
    breakEvenAdViews: required(total(displaced,-recovered)),
    breakEvenNetViews: required(total(displaced,-recovered,cost,-margin)) };
  for (const [k, v] of Object.entries(result)) if (v !== null) number(v, k, Infinity, -Infinity);
  if (!Object.hasOwn(s, 'channels')) return result;

  // Only incremental, mutually exclusive amounts outside the base forecast belong here.
  // A changed source label alone contributes nothing. Missing evidence stays unknown.
  function checkFields(record, allowed, path) {
    if (Object.prototype.toString.call(record) !== '[object Object]') throw new Error('Invalid ' + path);
    for (const key of Object.keys(record)) {
      if (!allowed.includes(key)) throw new Error('Unexpected ' + path + '.' + key);
    }
  }
  const keys = ['aso', 'seo', 'geo'];
  checkFields(s.channels, keys, 'channels');
  const channelDelta = { aso: null, seo: null, geo: null };
  for (const key of keys) {
    if (!Object.hasOwn(s.channels, key) || s.channels[key] === null) continue;
    const row = s.channels[key];
    const path = 'channels.' + key;
    const fields = ['gained', 'lost', 'cost'];
    checkFields(row, fields, path);
    for (const field of fields) {
      if (!Object.hasOwn(row, field)) throw new Error('Missing ' + path + '.' + field);
      number(row[field], path + '.' + field);
    }
    channelDelta[key] = number(total(row.gained, -row.lost, -row.cost), path, Infinity, -Infinity);
  }
  const deltas = Object.values(channelDelta);
  if (deltas.includes(null)) return { ...result, channelDelta, totalDelta: null, breakEvenTotalViews: null };
  const totalDelta = number(total(netDelta, ...deltas), 'totalDelta', Infinity, -Infinity);
  // As in the base model, count all views needed beyond movedViews, before extraViews.
  const gap = total(displaced, -recovered, cost, -margin, ...deltas.map(delta => -delta));
  const breakEvenTotalViews = required(number(gap, 'total gap', Infinity, -Infinity));
  return { ...result, channelDelta, totalDelta, breakEvenTotalViews };
}

// Compare like-for-like jobs. Do not turn counts of capabilities into user percentages.
export function loss({opportunities,baselineRate,installedRate}) {
  const count = number(opportunities,'opportunities');
  if (!Number.isSafeInteger(count)) throw new Error('Expected whole opportunities');
  const base = count * number(baselineRate,'baselineRate',1);
  const result = count * number(installedRate,'installedRate',1);
  const lost = Math.max(0, base-result);
  return {baseline:base, installed:result, lost, gained:Math.max(0, result-base),
    relativeLoss:base===0 ? null : lost/base};
}

function compare(p,failed,unresolved) {
  const dimensions = ['idea','capabilities','discovery'];
  if (!dimensions.some(k=>Object.hasOwn(p,k))) {
    unresolved.push('capabilities','aso','seo','geo');
    return null;
  }
  nonempty(p.idea,'idea');
  if(!Array.isArray(p.capabilities) || !p.capabilities.length) throw new Error('Missing capabilities');
  const tasks = new Set();
  const comparisons = {tab:[], native:[]};
  const states = ['full','fallback','blocked','unknown','na'];
  for(const item of p.capabilities) {
    nonempty(item?.task,'task'); nonempty(item.reason,'reason');
    if(tasks.has(item.task)) throw new Error('Duplicate task');
    tasks.add(item.task);
    if(typeof item.critical!=='boolean') throw new Error('Expected critical boolean');
    for(const surface of ['installed','tab','native']) choice(item[surface],states,surface);
    const key='capability: '+item.task;
    if(item.critical) {
      if(['blocked','na'].includes(item.installed)) failed.push(key);
      if(['fallback','unknown'].includes(item.installed)) unresolved.push(key);
    }
    for(const surface of Object.keys(comparisons)) {
      const a=states.indexOf(item[surface]), b=states.indexOf(item.installed);
      const impact=a===4 || b===4 ? 'na' : a===3 || b===3 ? 'unknown' :
        a===b ? 'same' : b>a ? 'loss' : 'gain';
      comparisons[surface].push({task:item.task,critical:item.critical,impact});
    }
  }
  const discovery={};
  for(const channel of ['aso','seo','geo']) {
    const item=p.discovery?.[channel];
    choice(item?.status,['pass','fail','unknown','na'],channel);
    nonempty(item.reason,channel+'.reason');
    if(item.status==='fail') failed.push(channel);
    if(item.status==='unknown') unresolved.push(channel);
    discovery[channel]={status:item.status,reason:item.reason};
  }
  return {idea:p.idea, comparisons, discovery};
}

// Validate the canonical forms supported by this offline check. Only an operator can verify a listing.
function matchesListing(key, link, id, market) {
  if (link.protocol !== 'https:' || link.username || link.password || link.port) return false;
  const path = link.pathname.replace(/\/$/, '');
  if (key === 'googlePlay') {
    const ids = link.searchParams.getAll('id');
    return link.hostname === 'play.google.com' && path === '/store/apps/details' &&
      /^[A-Za-z]\w*(\.[A-Za-z]\w*)+$/.test(id) && ids.length === 1 && ids[0] === id &&
      link.searchParams.getAll('gl').every(country => country.toUpperCase() === market);
  }
  if (key === 'appStore') {
    const parts = path.match(/^\/(?:([A-Za-z]{2})\/)?app\/(?:[^/]+\/)?id([1-9]\d*)$/);
    return link.hostname === 'apps.apple.com' && parts && parts[2] === id &&
      (!parts[1] || parts[1].toUpperCase() === market);
  }
  return key === 'microsoftStore' && link.hostname === 'apps.microsoft.com' &&
    /^[a-zA-Z0-9]{12}$/.test(id) && path.toLowerCase() === '/detail/' + id.toLowerCase() &&
    link.searchParams.getAll('gl').every(country => country.toUpperCase() === market);
}

// Product judgment is separate from a publisher's evidence of distribution.
function distribution(routes = {}) {
  const prompts = {
    browser: 'Verify installation and a useful second launch on a target device.',
    googlePlay: 'Check Android demand, TWA ownership, app signing, billing and Play testing.',
    appStore: 'Show an iOS workflow beyond a website wrapper. Assess §4.2 and payments.',
    microsoftStore: 'Check Windows demand, Partner Center identity and the packaged desktop experience.'
  };
  if (!routes || typeof routes !== 'object' || Array.isArray(routes)) throw new Error('Invalid distribution');
  for (const key of Object.keys(routes)) if (!Object.hasOwn(prompts,key)) throw new Error('Unexpected route ' + key);
  const result = {};
  for (const [key,prompt] of Object.entries(prompts)) {
    if (!Object.hasOwn(routes,key)) {
      result[key] = {stage:'unknown', advice:'investigate', reason:'No route evidence supplied.',
        basis:'unknown', next:prompt};
      continue;
    }
    const row = routes[key];
    const stages = key === 'browser' ? ['unknown','candidate','tested','available']
      : ['unknown','candidate','tested','submitted','approved','live'];
    choice(row?.stage,stages,key+'.stage');
    choice(row.advice,['investigate','pilot','defer','maintain'],key+'.advice');
    choice(row.basis,['test','operator','policy-judgment','estimate','unknown'],key+'.basis');
    for (const field of ['reason','next']) nonempty(row[field],key+'.'+field);
    const {stage,advice,basis,reason,next} = row;
    const record = {stage,advice,basis,reason,next};
    if (advice === 'pilot' && (stage === 'unknown' || basis === 'unknown')) {
      throw new Error('Require known stage and basis before recommending a pilot for ' + key);
    }
    if (stage === 'live' && basis !== 'operator') throw new Error('Require operator confirmation of listing for ' + key);
    for (const field of ['market','locale','release','checkedOn','evidence']) {
      if (stage !== 'live' && !Object.hasOwn(row,field)) continue;
      const label = key + '.' + field;
      if (field === 'market') {
        nonempty(row.market,label);
        record.market = row.market.trim().toUpperCase();
      } else {
        record[field] = field === 'checkedOn' ? checkDate(row[field],label) : requireDetail(row[field],label);
      }
    }
    if (stage === 'live') {
      for (const field of ['productId','publisher','listing']) requireDetail(row[field],key+'.'+field);
      if (!/^[A-Z]{2}$/.test(record.market)) throw new Error('Expected two-letter market for ' + key);
      let link;
      try { link = new URL(row.listing); }
      catch { throw new Error('Invalid listing URL for ' + key); }
      if (!matchesListing(key,link,row.productId,record.market)) throw new Error('Check current public listing and product ID for ' + key);
      Object.assign(record,{productId:row.productId,publisher:row.publisher,listing:row.listing});
    }
    if (['submitted','approved'].includes(stage) && basis !== 'operator') {
      throw new Error('Require publisher record for '+key);
    }
    if (['tested','available'].includes(stage) && !['test','operator'].includes(basis)) {
      throw new Error('Require build evidence for '+key);
    }
    if (advice === 'maintain' && !['live','available'].includes(stage)) throw new Error('Check release for '+key);
    result[key]=record;
  }
  return result;
}

export function assess(p) {
  for (const key of ['name', 'task', 'evidence', 'alternative', 'success', 'stop', 'next']) nonempty(p[key], key);
  choice(p.state, ['existing','new','unknown'], 'state');
  choice(p.returnNeed, ['observed','plausible','weak','unknown'], 'returnNeed');
  choice(p.tracking, ['forbidden','opt-in','unknown'], 'tracking');
  choice(p.ads, ['publisher','none-seen','forbidden','unknown'], 'ads');
  const unresolved = [], failed = [];
  for (const gate of ['identity','privacy','freshness','commerce','rollback','devices']) {
    const item = p.gates?.[gate];
    choice(item?.status, ['pass','fail','unknown','na'], gate);
    nonempty(item.reason, gate + '.reason');
    if (item.status === 'na' && !['commerce','freshness'].includes(gate)) throw new Error('Cannot waive ' + gate);
    if (item.status === 'unknown') unresolved.push(gate);
    if (item.status === 'fail') failed.push(gate);
  }
  if (p.ads === 'publisher' && p.gates.commerce.status === 'na') throw new Error('Check advertising revenue');
  if (p.ads !== 'publisher' && p.scenarios !== undefined) throw new Error('Check inventory before modeling revenue');
  let forecast = null;
  if (p.ads === 'publisher' && p.scenarios !== undefined) {
    nonempty(p.unit, 'currency and time window');
    if (!Array.isArray(p.scenarios) || !p.scenarios.length) throw new Error('Missing scenarios');
    forecast = p.scenarios.map(s => {
      nonempty(s.basis, 'basis');
      return { basis: s.basis, ...scenario(s) };
    });
  }
  if (p.ads === 'unknown' || (p.ads === 'publisher' && !forecast)) unresolved.push('ads');
  // Commerce-only scenarios exclude all advertising. Do not publish an implicit
  // ad yield of zero or turn this partial estimate into a publisher total.
  let commerceForecast = null;
  if(p.commerceScenarios !== undefined) {
    if(p.ads==='publisher') throw new Error('Put commerce margin in publisher scenarios once');
    if(p.gates.commerce.status==='na') throw new Error('Check commerce before forecasting');
    nonempty(p.unit,'currency and time window');
    if(!Array.isArray(p.commerceScenarios)||!p.commerceScenarios.length) throw new Error('Missing commerce scenarios');
    commerceForecast=p.commerceScenarios.map(row=>{
      nonempty(row.basis,'basis');
      if(Object.keys(row).some(k=>!['basis','channels','cost','otherMarginDelta'].includes(k)))
        throw new Error('Unexpected commerce field');
      const estimate=scenario({movedViews:0,extraViews:0,eligibleShare:0,webPageRPM:0,appPageRPM:0,
        otherMarginDelta:row.otherMarginDelta,cost:row.cost,channels:row.channels});
      return {basis:row.basis,baseMarginDelta:estimate.netDelta,channelDelta:estimate.channelDelta,
        totalExcludingAds:estimate.totalDelta};
    });
    if(commerceForecast.some(s=>s.totalExcludingAds===null)) unresolved.push('channel-economics');
  }
  const assessment = compare(p, failed, unresolved);
  if(forecast?.some(s=>s.totalDelta===null || !Object.hasOwn(s,'totalDelta'))) unresolved.push('channel-economics');
  let decision;
  if (failed.length) decision = 'fix-before-trial';
  else if (p.state === 'unknown') decision = 'inspect-first';
  else if (p.returnNeed === 'weak' || p.returnNeed === 'unknown') decision = 'defer-promotion';
  else if (p.state === 'existing') decision = 'improve-existing';
  else if (unresolved.length || p.returnNeed !== 'observed' || commerceForecast?.some(s=>s.totalExcludingAds<0) || forecast?.some(s => (s.totalDelta ?? s.netDelta) < 0))
    decision = 'prototype-only';
  else decision = 'controlled-trial';
  return { name:p.name, decision, failed, unresolved, assessment,
    distribution:distribution(p.distribution), security:'separate-review-required',
    measurementNote:'Store downloads, organic clicks and cited answers have different denominators. Google AI and Web reports overlap. Never add them or count one sale twice.',
    measurement: p.tracking === 'opt-in' ? 'consented-or-moderated' : 'moderated-no-tracking',
    ads:p.ads, unit:p.unit ?? null, forecast, commerceForecast, next:p.next, stop:p.stop };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.argv[2]) throw new Error('Usage: node assess.mjs profile.json');
    const data = JSON.parse(readFileSync(process.argv[2], 'utf8'));
    if (Array.isArray(data) && !data.length) throw new Error('Empty portfolio');
    console.log(JSON.stringify(Array.isArray(data) ? data.map(assess) : assess(data),
      (_,v)=>typeof v === 'number' && !Number.isInteger(v) ? Number(v.toPrecision(14)) : v, 2));
  } catch (e) { console.error(e.message); process.exitCode = 2; }
}
