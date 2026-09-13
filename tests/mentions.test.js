/*
 * Mentions tests. Run: node tests/mentions.test.js
 *
 * WHY THIS EXISTS
 *
 * The Mentions tab lists pages that link to cardioclowns.com, link to the
 * App Store listing, or say "Cardio Clowns". Everything on it was written by
 * somebody else's web page and scraped by a script, which makes the ways it
 * can go wrong unusually expensive and unusually quiet:
 *
 *   - An unescaped title is script injection into the one page that holds a
 *     decrypted CloudKit token in memory. A `javascript:` address that reaches
 *     an href is the same thing, one click later. Neither looks wrong.
 *
 *   - The kinds overlap on purpose — a page can link to the store AND say the
 *     name — while the headline counts pages. Sum the kinds and the number
 *     grows by itself.
 *
 *   - Our own site, the App Store listing and our profiles match every query.
 *     Let one through and the tab reports the app's own listing as somebody
 *     writing about us.
 *
 *   - `mentions.json` is written by scripts/web_mentions.py in the app repo.
 *     That is a contract between two repositories with nothing enforcing it,
 *     so its shape is checked here.
 *
 * Dependency-free on purpose: this repo is static files on GitHub Pages and
 * has no package.json. Keep it that way.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'stats', 'index.html'), 'utf8');

let failures = 0;
let checks = 0;

function check(name, problems) {
    checks++;
    if (problems.length === 0) {
        console.log(`  ok    ${name}`);
        return;
    }
    failures++;
    console.log(`  FAIL  ${name}`);
    for (const p of problems) console.log(`          ${p}`);
}

const eq = (name, actual, expected) => check(
    name,
    actual === expected ? [] : [`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`]
);

/* --------------------------------------------------------------------------
   Loading the code under test — the same seam tests/ratings.test.js uses.
   -------------------------------------------------------------------------- */

const START = 'const $ = (sel, root) =>';
const END = 'const state = {';
const from = PAGE.indexOf(START);
const to = PAGE.indexOf(END);
if (from < 0 || to < 0 || to <= from) {
    console.log('  FAIL  locate the page script in stats/index.html');
    process.exit(1);
}

const SECTION = PAGE.slice(from, to)
    + '\n;Object.assign(globalThis, { MENTION_KINDS, APP_STORE_ID });\n';

const stub = () => ({ style: {}, innerHTML: '', textContent: '', dataset: {}, appendChild() {}, closest: () => null });

function load(overrides) {
    const sandbox = Object.assign({
        console,
        Intl,
        URL,
        TextEncoder,
        TextDecoder,
        state: { days: 30, tab: 'mentions', mentions: null, mentionsKind: 'all' },
        document: { querySelector: stub, querySelectorAll: () => [], addEventListener() {}, createElement: stub },
        window: { addEventListener() {} },
        localStorage: { getItem: () => null, setItem() {} },
        fetch: () => Promise.reject(new Error('no fetch stub')),
    }, overrides);
    vm.createContext(sandbox);
    new vm.Script(SECTION).runInContext(sandbox);
    return sandbox;
}

const NOW = Math.floor(Date.now() / 1000);
const DAY = 86400;

const mention = (key, extra) => Object.assign({
    key,
    url: 'https://' + key,
    domain: key.split('/')[0],
    title: 'Title of ' + key,
    snippet: '',
    found: [],
    checked: 'page',
    sources: ['duckduckgo'],
    firstSeen: NOW - 30 * DAY,
    lastSeen: NOW,
    own: false,
}, extra);

const fileWith = (mentions, extra) => Object.assign({
    at: NOW,
    appStoreId: '6761773257',
    terms: ['Cardio Clowns'],
    sources: [{ id: 'duckduckgo', name: 'DuckDuckGo', covers: 'The open web', ok: true, error: '', hits: mentions.length }],
    mentions,
}, extra);

(async function main() {

/* ==========================================================================
   1. No scraped address becomes a dangerous link
   ========================================================================== */

console.log('\nonly http(s) reaches an href');
{
    const { safeHref } = load();
    eq('an ordinary article keeps its address', safeHref('https://example.com/a?b=1'), 'https://example.com/a?b=1');
    eq('plain http is still a web page', safeHref('http://example.com/'), 'http://example.com/');
    eq('javascript: is dropped', safeHref('javascript:alert(1)'), '');
    eq('  …in any case', safeHref('JaVaScRiPt:alert(1)'), '');
    eq('data: is dropped', safeHref('data:text/html,<script>alert(1)</script>'), '');
    eq('a protocol-relative address has no scheme to trust', safeHref('//evil.example/'), '');
    eq('nothing at all is nothing', safeHref(null), '');
}

/* ==========================================================================
   2. What gets listed, and what gets counted
   ========================================================================== */

console.log('\nthe log sorts into listed, gone, not-us and our own');
{
    const { mentionSummary, mentionMatches } = load();
    const file = fileWith([
        mention('apps.apple.com/us/app/id6761773257', { own: true, found: ['name'] }),
        mention('teamnames.example/heart-walk', { notUs: 'A walking-team name list', found: ['name'] }),
        mention('gone.example/post', { found: [] }),
        mention('blog.example/review', { found: ['store', 'name'], published: NOW - 2 * DAY }),
        mention('news.ycombinator.com/item?id=1', { found: ['site'], checked: 'feed', published: NOW - DAY }),
        mention('paywalled.example/story', { found: [], checked: 'none', http: 403, published: NOW - 9 * DAY }),
    ]);
    const s = mentionSummary(file, NOW * 1000);

    eq('three pages are listed', s.listed.length, 3);
    eq('our own listing is never one of them', s.listed.some((m) => m.own), false);
    eq('  …but it is counted as ours', s.own.length, 1);
    eq('a page about something else is set aside', s.notUs.length, 1);
    eq('a page that dropped the mention is set aside', s.gone.length, 1);
    eq('links to the site', s.site, 1);
    eq('links to the store', s.store, 1);
    eq('says the name', s.name, 1);
    eq('a page nobody could open is unconfirmed, not dropped', s.unconfirmed, 1);
    check('the kinds overlap, so they never add up to the headline',
        s.site + s.store + s.name + s.unconfirmed !== s.listed.length ? [] : ['kinds summed to the page count — the fixture no longer has an overlapping page']);
    eq('newest first, by publish date', s.listed.map((m) => m.key).join(' '),
        'news.ycombinator.com/item?id=1 blog.example/review paywalled.example/story');
    eq('distinct sites', s.domains, 3);

    eq('the store filter keeps a page that also says the name', mentionMatches(file.mentions[3], 'store'), true);
    eq('the name filter keeps it too', mentionMatches(file.mentions[3], 'name'), true);
    eq('unconfirmed means nothing was found', mentionMatches(file.mentions[5], 'unconfirmed'), true);
    eq('  …and never a confirmed page', mentionMatches(file.mentions[3], 'unconfirmed'), false);
}

console.log('\n"new this week" is honest about a young log');
{
    const { mentionSummary } = load();
    const young = mentionSummary(fileWith([mention('a.example/x', { found: ['name'], firstSeen: NOW })]), NOW * 1000);
    eq('everything is new on the first run', young.fresh, 1);
    eq('  …and the tab is told why', young.youngLog, true);

    const old = mentionSummary(fileWith([
        mention('a.example/x', { found: ['name'], firstSeen: NOW - 20 * DAY }),
        mention('b.example/y', { found: ['name'], firstSeen: NOW - 2 * DAY }),
    ]), NOW * 1000);
    eq('only pages first seen this week count as new', old.fresh, 1);
    eq('an old log is not called young', old.youngLog, false);
}

/* ==========================================================================
   3. The panel escapes everything a stranger wrote
   ========================================================================== */

console.log('\nthe panel renders scraped text as text');
{
    const hostile = fileWith([
        mention('evil.example/a', {
            url: 'javascript:alert(1)',
            title: '<img src=x onerror=alert(1)>',
            snippet: '<script>alert(2)</script>',
            domain: '"><svg onload=alert(3)>',
            found: [],
            checked: 'none',
            http: '<i>403</i>',
            sources: ['<b>unknown</b>'],
        }),
        mention('quote.example/b', {
            url: 'https://quote.example/"onmouseover="alert(4)',
            found: ['name'],
        }),
        mention('notus.example/c', { found: ['name'], notUs: '<script>alert(5)</script>' }),
        mention('gone.example/d', { found: [], title: '<iframe src=//evil>' }),
    ], {
        terms: ['<script>alert(6)</script>'],
        sources: [{ id: 'duckduckgo', name: '<marquee>DDG</marquee>', covers: '<style>*{}</style>', ok: false, error: '<img src=y>', hits: 0 }],
    });
    const sb = load();
    sb.state.mentions = hostile;
    const out = sb.panelMentions();

    const raw = ['<img', '<script', '<svg', '<b>unknown', '<i>403', '<iframe', '<marquee', '<style'];
    check('no scraped markup survives', raw.filter((r) => out.includes(r)).map((r) => `found raw ${r}`));
    check('a javascript: address is shown but never linked',
        /href="javascript/i.test(out) ? ['javascript: reached an href'] : []);
    check('a quote inside an address cannot open a new attribute',
        /"onmouseover=/.test(out) ? ['the address broke out of its href'] : []);
    check('links open away from the dashboard without a referrer',
        out.includes('rel="noopener noreferrer"') ? [] : ['external links are missing rel="noopener noreferrer"']);
}

console.log('\nthe panel lists what the filter asks for');
{
    const sb = load();
    sb.state.mentions = fileWith([
        mention('apps.apple.com/us/app/id6761773257', { own: true, found: ['store'], title: 'OUR OWN LISTING' }),
        mention('store.example/a', { found: ['store'], title: 'STORE LINKER' }),
        mention('site.example/b', { found: ['site'], title: 'SITE LINKER' }),
    ]);
    sb.state.mentionsKind = 'store';
    const out = sb.panelMentions();
    check('the store filter shows the store link', out.includes('STORE LINKER') ? [] : ['missing']);
    check('  …and not the site link', out.includes('SITE LINKER') ? ['site link shown under the store filter'] : []);
    check('our own listing appears under no filter', out.includes('OUR OWN LISTING') ? ['own page rendered'] : []);
}

console.log('\nno file is said plainly');
{
    const sb = load();
    const out = sb.panelMentions();
    check('names the file and the script that writes it',
        out.includes('mentions.json') && out.includes('scripts/web_mentions.py') ? [] : ['empty state does not say how to fix it']);
}

console.log('\nloading the file');
{
    const ok = await load({ fetch: async () => ({ ok: true, json: async () => ({ mentions: [] }) }) }).loadMentions();
    check('a file with a mention list loads', ok && Array.isArray(ok.mentions) ? [] : ['returned ' + JSON.stringify(ok)]);
    eq('a 404 is no file', await load({ fetch: async () => ({ ok: false, json: async () => ({}) }) }).loadMentions(), null);
    eq('the wrong shape is no file', await load({ fetch: async () => ({ ok: true, json: async () => ({ stores: [] }) }) }).loadMentions(), null);
    eq('a network error is no file', await load({ fetch: async () => { throw new Error('offline'); } }).loadMentions(), null);
}

/* ==========================================================================
   4. Wiring outside the testable slice
   ========================================================================== */

console.log('\nthe tab is wired in');
{
    check('registered as a standalone tab',
        /\{\s*id:\s*"mentions",[^}]*render:\s*panelMentions,\s*standalone:\s*true\s*\}/.test(PAGE) ? [] : ['no standalone mentions entry in TABS']);
    const panel = PAGE.slice(PAGE.indexOf('function renderPanel()'));
    const standalone = panel.indexOf('if (tab.standalone)');
    const token = panel.indexOf('if (state.needsToken)');
    check('renders before any CloudKit state can replace it',
        standalone > 0 && standalone < token ? [] : ['renderPanel checks CloudKit state before the standalone branch']);
    check('the file is loaded at boot', /loadMentions\(\)\.then/.test(PAGE) ? [] : ['boot never calls loadMentions()']);
    check('the filter buttons have a click handler', PAGE.includes('closest("button.kindbtn")') ? [] : ['no handler for button.kindbtn']);
}

/* ==========================================================================
   5. The committed file matches what the panel reads
   ========================================================================== */

console.log('\nthe committed mentions.json');
{
    const file = path.join(ROOT, 'stats', 'mentions.json');
    if (!fs.existsSync(file)) {
        check('a committed mentions.json carries what the panel reads', ['no stats/mentions.json yet — run scripts/web_mentions.py in the app repo']);
    } else {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        const sb = load();
        const kinds = new Set(sb.MENTION_KINDS.map((k) => k.id));
        const problems = [];
        if (typeof data.at !== 'number') problems.push('`at` is not a number');
        if (data.appStoreId !== sb.APP_STORE_ID) problems.push(`mentions.json is for app ${data.appStoreId}, the page is for ${sb.APP_STORE_ID}`);
        if (!Array.isArray(data.sources) || !data.sources.length) problems.push('no `sources`');
        const ids = new Set((data.sources || []).map((s) => s.id));
        for (const s of data.sources || []) {
            if (!s.id || !s.name || typeof s.ok !== 'boolean' || typeof s.hits !== 'number') problems.push(`source ${JSON.stringify(s.id)} is missing id/name/ok/hits`);
        }
        if (!Array.isArray(data.mentions)) problems.push('no `mentions` array');
        for (const m of data.mentions || []) {
            const who = m.key || m.url;
            if (!m.key) problems.push(`${who}: no key`);
            if (!sb.safeHref(m.url)) problems.push(`${who}: url is not http(s)`);
            if (!Array.isArray(m.found) || m.found.some((k) => !kinds.has(k))) problems.push(`${who}: found ${JSON.stringify(m.found)}`);
            if (!Array.isArray(m.sources) || !m.sources.length || m.sources.some((id) => !ids.has(id))) problems.push(`${who}: sources ${JSON.stringify(m.sources)}`);
            if (typeof m.firstSeen !== 'number') problems.push(`${who}: firstSeen is not a number`);
            if (!['page', 'feed', 'none'].includes(m.checked)) problems.push(`${who}: checked is ${JSON.stringify(m.checked)}`);
        }
        check('the committed mentions.json carries what the panel reads', problems.slice(0, 10));
    }
}

console.log(`\n${checks - failures} of ${checks} checks passed`);
process.exit(failures ? 1 : 0);

})();
