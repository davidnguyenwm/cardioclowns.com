/*
 * Google Play links and the Android invite hand-off. Run: node tests/playstore.test.js
 *
 * An Android invitee who installs from the join page should land in the group
 * without typing the code. That only works if the Play link carries the code
 * in the install referrer in the shape the app parses (code=…&ref=…&sid=…),
 * and if nothing but the code's own alphabet ever gets in there.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
let failures = 0;
function check(name, ok, detail) {
    if (ok) console.log(`  ok    ${name}`);
    else { failures++; console.log(`  FAIL  ${name}${detail ? ' — ' + detail : ''}`); }
}

const sandbox = { navigator: { userAgent: '' } };
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'playstore.js'), 'utf8'), sandbox);
const P = sandbox.CCPlay;

const referrer = (u) => decodeURIComponent(new URL(u).searchParams.get('referrer'));

check('Android and iPhone are told apart',
    P.isAndroid('Mozilla/5.0 (Linux; Android 16; Pixel 7a)') && !P.isAndroid('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)'));

const invite = P.url('web_join_invite', { code: 'K7Q2ZP', ref: 'ab12cd34', sid: 'Xy_9' });
check('the Play listing for this app', invite.startsWith('https://play.google.com/store/apps/details?id=com.davidnguyen.cardioclowns&referrer='), invite);
const r = referrer(invite);
check('the referrer starts with the group code, as the app reads it', r.startsWith('code=K7Q2ZP&'), r);
check('ref, sid and the campaign ride along', /&ref=ab12cd34/.test(r) && /&sid=Xy_9/.test(r) && /utm_campaign=web_join_invite/.test(r), r);

const hostile = referrer(P.url('web_join_invite', { code: 'k7q2zp&evil=1', ref: 'x"><script>', sid: 'a&b' }));
check('nothing outside the code alphabet gets into the referrer', !/evil|script|code=|ref=|sid=/.test(hostile), hostile);

check('no invite, no code', !/code=/.test(referrer(P.url('web_home'))));

check('not live until flipped: Android visitors keep today\'s links', P.isLive() === false);

const join = fs.readFileSync(path.join(ROOT, 'join/index.html'), 'utf8');
check('the join page loads playstore.js and points Android visitors at Play', /src="\/playstore.js"/.test(join) && /CCPlay\.point\(/.test(join));

const links = JSON.parse(fs.readFileSync(path.join(ROOT, '.well-known/assetlinks.json'), 'utf8'));
const target = links[0] && links[0].target;
check('assetlinks.json lets the app open cardioclowns.com/join links',
    target && target.package_name === 'com.davidnguyen.cardioclowns' && target.sha256_cert_fingerprints.every((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f)));

if (failures) { console.log(`\n${failures} failed`); process.exit(1); }
