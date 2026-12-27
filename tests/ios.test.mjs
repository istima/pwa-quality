import {test} from 'node:test';
import assert from 'node:assert/strict';
import {iosInstallHelp} from '../plugin/skills/pwa-quality/assets/install.mjs';

function phone(os, token = 'CriOS/129.0') {
  return 'Mozilla/5.0 (iPhone; CPU iPhone OS ' + os + ' like Mac OS X) AppleWebKit/605.1.15 ' +
    token + ' Mobile/15E148 Safari/604.1';
}
test('Legacy iPhone Chrome has a Safari handoff before iOS 16.4', () => {
  for (const version of ['15_8', '16_3_1']) {
    assert.deepEqual(iosInstallHelp({userAgent:phone(version)}),
      {route:'open-safari',offerSafariLink:true,showWebAppSwitchHint:false});
  }
});
test('Chrome starts with Share and still has a fallback when the action is absent', () => {
  for (const version of ['16_4','16_7_10','17_6','unknown']) {
    assert.deepEqual(iosInstallHelp({userAgent:phone(version)}),
      {route:'chrome-share',offerSafariLink:true,showWebAppSwitchHint:false});
  }
});
test('Safari instructions follow browser generation even with a frozen system token', () => {
  for (const version of ['16_3','16_7','18_4']) {
    assert.deepEqual(iosInstallHelp({userAgent:phone(version,'Version/16.0')}),
      {route:'safari-share',offerSafariLink:false,showWebAppSwitchHint:false});
  }
  assert.equal(iosInstallHelp({userAgent:phone('18_6','Version/26.0')}).showWebAppSwitchHint,true);
});
test('Embedded views take precedence, and non-Apple phones stay out of this helper', () => {
  assert.equal(iosInstallHelp({userAgent:phone('16_7')+' Instagram'}).route,'external-browser');
  assert.equal(iosInstallHelp({userAgent:phone('18_4'),embedded:true}).route,'external-browser');
  assert.equal(iosInstallHelp({userAgent:phone('17_1','FxiOS/125')}).route,'browser-share');
  assert.equal(iosInstallHelp({userAgent:'Android Chrome/132.0 Mobile Safari/537.36'}),null);
  const userAgent='Macintosh Intel Mac OS X 10_15_7 Version/18.0 Safari/605.1.15';
  assert.equal(iosInstallHelp({userAgent}),null);
  assert.equal(iosInstallHelp({userAgent,maxTouchPoints:5}).route,'safari-share');
});
