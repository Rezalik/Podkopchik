'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const menu = require('../root/usr/share/luci/menu.d/luci-app-podkopchik.json');
const root = 'admin/services/podkopchik';

function children(path) {
	return Object.keys(menu).filter(name => menu[name].title && name.slice(0, name.lastIndexOf('/')) === path)
		.sort((a, b) => menu[a].order - menu[b].order);
}

function resolve(path, seen = new Set()) {
	assert(!seen.has(path), 'Circular navigation: ' + path);
	seen.add(path);
	const action = menu[path].action;
	if (action.type === 'firstchild') return resolve(children(path)[0], seen);
	if (action.type === 'alias') return resolve(action.path, seen);
	assert.equal(action.type, 'view');
	assert(fs.existsSync('root/www/luci-static/resources/view/' + action.path + '.js'));
	return action.path;
}

assert.deepEqual(menu[root].depends.acl, ['luci-app-podkopchik']);
assert.deepEqual(children(root).map(path => menu[path].title),
	['Overview', 'Connections', 'Rules', 'Devices', 'System']);
assert.equal(resolve(root), 'podkopchik/status');
for (const [section, pages] of Object.entries({
	connections: ['awg', 'proxies'],
	rules: ['domain-rules', 'presets', 'ip-rules', 'bypass-rules'],
	system: ['advanced', 'dns', 'updates', 'logs']
})) {
	const path = root + '/' + section;
	assert.equal(resolve(path), 'podkopchik/' + pages[0]);
	assert.deepEqual(children(path), pages.map(page => path + '/' + page));
	for (const page of pages) {
		assert.equal(resolve(path + '/' + page), 'podkopchik/' + page);
		assert.equal(resolve(root + '/' + page), 'podkopchik/' + page);
	}
}
assert.equal(resolve(root + '/lan-devices'), 'podkopchik/lan-devices');
console.log('LuCI navigation OK: five sections, twelve views and old bookmarks');
