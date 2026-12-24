'use strict';

const fs = require('fs');

const sourcePath = 'root/www/luci-static/resources/view/podkopchik/presets.js';
const source = fs.readFileSync(sourcePath, 'utf8');
const menu = JSON.parse(fs.readFileSync('root/usr/share/luci/menu.d/luci-app-podkopchik.json', 'utf8'));
const prefix = source.split('return view.extend')[0];

let sections = [];

const uci = {
	sections: function(_config, type) {
		return sections.filter(s => s['.type'] === type);
	},
	add: function(_config, type) {
		const sid = 'cfg' + String(sections.length + 1).padStart(6, '0');
		sections.push({ '.type': type, '.name': sid });
		return sid;
	},
	set: function(_config, sid, option, value) {
		const section = sections.find(s => s['.name'] === sid);
		if (!section)
			throw new Error('missing section ' + sid);
		section[option] = value;
	},
	unset: function(_config, sid, option) {
		const section = sections.find(s => s['.name'] === sid);
		if (section)
			delete section[option];
	}
};

function E() {}

const api = new Function('uci', 'E', '_',
	prefix + '\nreturn { PRESETS, PRESET_ORDER, addPresetToUci, domainValues };'
)(uci, E, s => s);

function assert(condition, message) {
	if (!condition)
		throw new Error(message);
}

function reset(initial) {
	sections = initial ? initial.slice() : [];
}

function domainRules() {
	return sections.filter(s => s['.type'] === 'domain_rule');
}

function ipRules() {
	return sections.filter(s => s['.type'] === 'ip_rule');
}

function domainsInRules() {
	let out = [];
	for (const rule of domainRules())
		out = out.concat(api.domainValues(rule));
	return out;
}

function sectionSignature() {
	return JSON.stringify(sections);
}

const expected = {
	telegram: { domains: 8, ips: 7 },
	youtube: { domains: 15, ips: 0 },
	instagram: { domains: 14, ips: 0 },
	tiktok: { domains: 14, ips: 0 },
	twitter: { domains: 19, ips: 0 },
	discord: { domains: 11, ips: 0 },
	openai: { domains: 16, ips: 0 },
	claude_code: { domains: 7, ips: 0 },
	canva: { domains: 10, ips: 0 },
	playstation: { domains: 3, ips: 0 },
	gorilla_tag: { domains: 2, ips: 0 },
	roblox: { domains: 3, ips: 1 }
};

for (const key of api.PRESET_ORDER) {
	reset();
	const result = api.addPresetToUci(key, 'auto_proxy_group');
	const preset = api.PRESETS[key];
	const domains = domainsInRules();

	assert(result.addedDomains === expected[key].domains, key + ' domain added count mismatch');
	assert(result.addedIps === expected[key].ips, key + ' IP added count mismatch');
	assert(result.added === expected[key].domains + expected[key].ips, key + ' total added count mismatch');
	assert(result.skipped === 0, key + ' should not skip on first add');
	assert(domainRules().length === (expected[key].domains ? 1 : 0), key + ' should create one editable domain group');
	assert(ipRules().length === expected[key].ips, key + ' IP rule count mismatch');

	for (const domain of preset.domains)
		assert(domains.indexOf(domain) >= 0, key + ' lost domain ' + domain);

	for (const rule of domainRules())
		assert(rule.target === 'auto_proxy_group', key + ' domain target mismatch');

	for (const rule of ipRules())
		assert(rule.target === 'auto_proxy_group', key + ' IP target mismatch');
}

reset();
let first = api.addPresetToUci('telegram', 'auto_proxy_group');
let before = sectionSignature();
let second = api.addPresetToUci('telegram', 'auto_proxy_group');
assert(first.added === 15, 'Telegram should add 15 total entries on first add');
assert(second.added === 0, 'Repeated Telegram preset must not add duplicates');
assert(second.skipped === 15, 'Repeated Telegram preset should report 15 skipped duplicates');
assert(sectionSignature() === before, 'Repeated Telegram preset changed UCI sections');

reset([
	{ '.type': 'domain_rule', '.name': 'old1', enabled: '1', domain: [ 'telegram.org' ], target: 'auto_proxy_group', group_tag: 'telegram' },
	{ '.type': 'ip_rule', '.name': 'old2', enabled: '1', cidr: '91.108.4.0/22', target: 'auto_proxy_group' }
]);
let partial = api.addPresetToUci('telegram', 'auto_proxy_group');
assert(partial.added === 13, 'Partial Telegram preset should add only missing entries');
assert(partial.skipped === 2, 'Partial Telegram preset should skip existing domain and IP');
assert(domainRules().length === 1, 'Partial Telegram preset should append to existing preset domain group');
assert(api.domainValues(domainRules()[0]).length === 8, 'Partial Telegram domain group should contain all domains after append');
assert(ipRules().length === 7, 'Partial Telegram preset should create only missing IP rules');

reset();
api.addPresetToUci('youtube', 'gerwarp');
assert(domainRules()[0].target === 'gerwarp', 'Preset should preserve selected proxy target');
assert(domainRules()[0].group_name === 'YouTube', 'Preset domain group should have human-readable group name');

reset([
	{ '.type': 'domain_rule', '.name': 'other', enabled: '1', domain: [ 'example.com' ], target: 'direct', group_tag: 'youtube' }
]);
api.addPresetToUci('youtube', 'auto_proxy_group');
assert(domainRules().some(rule => rule.group_tag === 'youtube_2'), 'Preset should avoid duplicate domain group tags');

const previousOpenAI = [
	'openai.com', 'www.openai.com', 'chatgpt.com', 'chat.openai.com', 'auth.openai.com',
	'api.openai.com', 'platform.openai.com', 'cdn.openai.com', 'oaistatic.com', 'oaiusercontent.com',
	'chatgpt.livekit.cloud', 'intercom.io', 'intercomcdn.com', 'sentry.io'
];
reset([{
	'.type': 'domain_rule', '.name': 'existing', enabled: '1', group_tag: 'openai_chatgpt_codex',
	target: 'gerwarp', domain: previousOpenAI.concat('custom.example')
}]);
const upgrade = api.addPresetToUci('openai', 'gerwarp');
assert(upgrade.addedDomains === 2 && upgrade.skipped === 14 && upgrade.addedIps === 0,
	'OpenAI upgrade should only append the two missing suffixes');
assert(domainRules().length === 1 && domainRules()[0].target === 'gerwarp' && domainsInRules().includes('custom.example'),
	'OpenAI upgrade should retain the existing target and custom domains');
const matchesOpenAI = host => domainsInRules().some(d => host === d || host.endsWith('.' + d));
for (const host of ['api.oaistatsig.com', 'oaistatsig.com', 'cdn.openaimerge.com', 'ws.chatgpt.com', 'files.oaiusercontent.com'])
	assert(matchesOpenAI(host), 'OpenAI missing host: ' + host);
for (const host of ['other.openaimerge.com', 'challenges.cloudflare.com', 'js.stripe.com', 'humb.apple.com', 'cdn.workos.com'])
	assert(!matchesOpenAI(host), 'OpenAI should not capture unrelated or shared hosts: ' + host);
before = sectionSignature();
second = api.addPresetToUci('openai', 'gerwarp');
assert(second.added === 0 && second.skipped === 16 && sectionSignature() === before, 'OpenAI upgrade must be idempotent');

reset();
assert(api.PRESET_ORDER.includes('playstation'), 'Sony PlayStation should appear in the preset selector');
first = api.addPresetToUci('playstation', 'direct');
assert(first.added === 3 && first.addedIps === 0, 'Sony PlayStation should add only domain rules');
assert(domainRules()[0].target === 'direct', 'Sony PlayStation should honor the selected target');
assert(domainRules()[0].group_name === 'Sony PlayStation' && domainRules()[0].group_tag === 'playstation',
	'Sony PlayStation should create an editable group with a stable tag');
assert(domainsInRules().sort().join(',') === 'playstation.com,playstation.net,sonyentertainmentnetwork.com',
	'Sony PlayStation should only match the three PlayStation domain families');
before = sectionSignature();
second = api.addPresetToUci('playstation', 'direct');
assert(second.added === 0 && second.skipped === 3 && sectionSignature() === before,
	'Reapplying Sony PlayStation to the same target should not alter its rules');

assert(api.PRESET_ORDER.includes('roblox'), 'Roblox should appear in the preset selector');
first = api.addPresetToUci('roblox', 'game_awg');
const roblox = domainRules().find(rule => rule.group_tag === 'roblox');
assert(roblox && roblox.group_name === 'Roblox' && roblox.target === 'game_awg' && roblox.enabled === '1',
	'Roblox should create an enabled editable group on the selected target');
assert(api.domainValues(roblox).sort().join(',') === 'rbxcdn.com,roblox-api.arkoselabs.com,roblox.com',
	'Roblox should only route its own domains and dedicated challenge endpoint');
assert(ipRules().length === 1 && ipRules()[0].cidr === '128.116.0.0/17' &&
	ipRules()[0].target === roblox.target && ipRules()[0].enabled === '1',
	'Literal Roblox game and STUN addresses should use the same target');
assert(domainRules().length === 2 && domainRules()[0].target === 'direct' && sections.length === 3,
	'Roblox should leave PlayStation routing alone and not add a device override');
before = sectionSignature();
second = api.addPresetToUci('roblox', 'game_awg');
assert(second.added === 0 && second.skipped === 4 && sectionSignature() === before,
	'Reapplying Roblox should not duplicate domain or network rules');

assert(api.PRESET_ORDER.includes('gorilla_tag'), 'Gorilla Tag should appear in the preset selector');
first = api.addPresetToUci('gorilla_tag', 'vr_awg');
const gorilla = domainRules().find(rule => rule.group_tag === 'gorilla_tag');
assert(gorilla && gorilla.group_name === 'Gorilla Tag' && gorilla.target === 'vr_awg' && gorilla.enabled === '1',
	'Gorilla Tag should create an editable domain group on the selected target');
assert(api.domainValues(gorilla).sort().join(',') === '63fdd.playfabapi.com,gorillatagvr.com',
	'Gorilla Tag must not cover PSN or shared multiplayer service domains');
assert(first.addedIps === 0 && JSON.stringify(sections.filter(s => s !== gorilla)) === before,
	'Gorilla Tag must leave PlayStation, Roblox and device routing untouched');
before = sectionSignature();
second = api.addPresetToUci('gorilla_tag', 'vr_awg');
assert(second.added === 0 && second.skipped === 2 && sectionSignature() === before,
	'Reapplying Gorilla Tag should not duplicate or change the rules');

reset();
assert(api.PRESET_ORDER.includes('claude_code'), 'Claude Code should appear in the preset selector');
first = api.addPresetToUci('claude_code', 'gerwarp');
const claudeGroup = domainRules()[0];
assert(claudeGroup.group_name === 'Claude Code' && claudeGroup.group_tag === 'claude_code' && claudeGroup.target === 'gerwarp',
	'Claude Code should create a named group on the selected target');
const suffixes = domainsInRules();
const matchesClaude = host => suffixes.some(suffix => host === suffix || host.endsWith('.' + suffix));
for (const host of ['api.anthropic.com', 'claude.ai', 'platform.claude.com', 'sso.claude.com', 'downloads.claude.ai',
	'assets-proxy.anthropic.com', 'mcp-proxy.anthropic.com', 'bridge.claudeusercontent.com', 'test.frame.claudeusercontent.com'])
	assert(matchesClaude(host), 'Claude Code missing host: ' + host);
for (const host of ['github.com', 'registry.npmjs.org', 'storage.googleapis.com', 'unrelated.anthropic.com', 'unrelated.claudeusercontent.com'])
	assert(!matchesClaude(host), 'Claude Code should not reroute ' + host);
before = sectionSignature();
second = api.addPresetToUci('claude_code', 'gerwarp');
assert(second.added === 0 && second.skipped === first.added && sectionSignature() === before,
	'Reapplying Claude Code to the same target should not alter its rules');

assert(/fs\.exec_direct\('\/usr\/bin\/podkopchikctl',\s*\[\s*'apply'\s*\]\)/.test(source), 'Preset page must call podkopchikctl apply');
assert(/ui\.changes\.apply/.test(source), 'Preset page must apply LuCI UCI changes');
assert(menu['admin/services/podkopchik/presets'], 'Menu must expose Presets page');

console.log('Presets model smoke OK');
