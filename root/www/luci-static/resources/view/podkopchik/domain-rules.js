'use strict';
'require view';
'require fs';
'require ui';
'require podkopchik.routing as routing';
'require uci';
'require validation';

var AUTO_GROUP_TAG = 'auto_proxy_group';

function runApply() {
	return fs.exec_direct('/usr/bin/podkopchikctl', [ 'apply' ]);
}

function cleanTag(value) {
	var tag = (value || '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').substr(0, 48);

	if (!tag)
		return '';

	if (/^[0-9]/.test(tag))
		tag = 'g_' + tag;

	return tag;
}

function domainLooksValid(domain) {
	var d = (domain || '').replace(/^\*\./, '');
	var labels = d.split('.');

	if (d.length < 3 || d.length > 253 || labels.length < 2)
		return false;

	for (var i = 0; i < labels.length; i++) {
		if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(labels[i]))
			return false;
	}

	return true;
}

function normalizeDomains(text) {
	var seen = {};
	var out = [];
	var tokens = (text || '').split(/[\s,;]+/);

	for (var i = 0; i < tokens.length; i++) {
		var raw = tokens[i].trim();
		var domain = raw.toLowerCase();

		if (!domain)
			continue;

		if (!domainLooksValid(domain))
			throw new Error(_('Invalid domain value %d: %s').format(i + 1, raw));

		if (!seen[domain]) {
			seen[domain] = true;
			out.push(domain);
		}
	}

	return out;
}

function domainValues(rule) {
	var value = rule.domain;
	var values = Array.isArray(value) ? value : (value ? [ value ] : []);
	var out = [];

	for (var i = 0; i < values.length; i++) {
		var tokens = String(values[i] || '').split(/[\s,;]+/);

		for (var j = 0; j < tokens.length; j++) {
			var domain = tokens[j].trim().toLowerCase();

			if (domain)
				out.push(domain);
		}
	}

	return out;
}

function addUniqueDomains(group, domains) {
	group.domainSeen = group.domainSeen || {};

	for (var i = 0; i < domains.length; i++) {
		if (!group.domainSeen[domains[i]]) {
			group.domainSeen[domains[i]] = true;
			group.domains.push(domains[i]);
		}
	}
}

function proxyOptions() {
	var out = [];

	(uci.sections('podkopchik', 'proxy_group') || []).forEach(function(g) {
		var tag = g.tag || g.name;
		if (tag && tag != AUTO_GROUP_TAG)
			out.push({ tag: tag, label: (g.name || tag) + ' (' + _('group') + ')' });
	});

	(uci.sections('podkopchik', 'proxy') || []).forEach(function(p) {
		var tag = p.tag || p.name;

		if (tag)
			out.push({
				tag: tag,
				label: p.name || tag
			});
	});

	return out;
}

function targetInfo(target) {
	if (target == 'direct')
		return { mode: 'direct', proxy: '' };

	if (target == AUTO_GROUP_TAG || !target)
		return { mode: 'auto', proxy: '' };

	return { mode: 'proxy', proxy: target };
}

function groupSort(a, b) {
	if (a.order != b.order)
		return a.order - b.order;

	return a.name < b.name ? -1 : (a.name > b.name ? 1 : 0);
}

function collectDomainGroups() {
	var groups = {};
	var list = [];
	var index = 0;

	(uci.sections('podkopchik', 'domain_rule') || []).forEach(function(rule) {
		var sid = rule['.name'];
		var domains = domainValues(rule);
		var firstDomain = domains[0] || '';
		var tag = rule.group_tag || '';
		var name = rule.group_name || rule.name || firstDomain || _('Domain group');
		var key = tag ? 'group:' + tag : (rule.group_name ? 'name:' + rule.group_name : 'legacy:' + sid);
		var info = targetInfo(rule.target || AUTO_GROUP_TAG);

		if (!groups[key]) {
			groups[key] = {
				key: key,
				sids: [],
				enabled: rule.enabled != '0',
				name: name,
				tag: tag || cleanTag(rule.tag || rule.group_name || rule.name || firstDomain || sid),
				domains: [],
				domainSeen: {},
				source443: '',
				networks443: [],
				targetMode: info.mode,
				targetProxy: info.proxy,
				order: parseInt(rule.group_order || rule['.index'] || index, 10) || index
			};
			list.push(groups[key]);
		}

		var group = groups[key];
		if (rule.native_443_source || rule.native_443_cidr) {
			if ((group.source443 && group.source443 !== rule.native_443_source) ||
			    group.targetMode !== info.mode || group.targetProxy !== info.proxy || group.enabled !== (rule.enabled != '0'))
				group.conflict443 = true;
			group.source443 = rule.native_443_source || '';
			group.networks443 = group.networks443.concat(rule.native_443_cidr || []);
		}
		groups[key].sids.push(sid);
		addUniqueDomains(groups[key], domains);

		index++;
	});

	list.sort(groupSort);
	return list;
}

var fieldIndex = 0;

function field(labelText, input) {
	input.id = 'pkc-domain-field-' + (++fieldIndex);
	return E('div', { 'class': 'cbi-value', 'data-field-row': input.getAttribute('data-field'), 'style': 'margin-bottom:12px' }, [
		E('label', { 'class': 'cbi-value-title', 'for': input.id }, labelText),
		E('div', { 'class': 'cbi-value-field' }, input)
	]);
}

function selectOption(value, text, selected) {
	return E('option', { 'value': value, 'selected': selected ? 'selected' : null }, [text]);
}

function updateProxySelectVisibility(card) {
	var mode = card.querySelector('[data-field="target-mode"]').value;
	var proxyRow = card.querySelector('[data-field-row="target-proxy"]');

	proxyRow.style.display = mode == 'proxy' ? '' : 'none';
}

function renderDomainGroup(group, onRemove) {
	group = group || {
		sids: [],
		enabled: true,
		name: '',
		tag: '',
		domains: [],
		targetMode: 'auto',
		targetProxy: '',
		order: 0
	};

	var targetMode = E('select', {
		'class': 'cbi-input-select',
		'data-field': 'target-mode',
		'change': function(ev) {
			updateProxySelectVisibility(ev.currentTarget.closest('.podkopchik-domain-group'));
		}
	}, [
		selectOption('auto', _('Automatic: main + backups'), group.targetMode == 'auto'),
		selectOption('proxy', _('Specific proxy'), group.targetMode == 'proxy'),
		selectOption('direct', _('Direct'), group.targetMode == 'direct')
	]);

	var options = proxyOptions();
	if (group.targetProxy && !options.some(function(p) { return p.tag == group.targetProxy; }))
		options.push({ tag: group.targetProxy, label: group.targetProxy + ' (' + _('Unavailable') + ')' });
	var proxySelect = E('select', { 'class': 'cbi-input-select', 'data-field': 'target-proxy' },
		options.map(function(p) {
			return selectOption(p.tag, p.label, group.targetProxy == p.tag);
		}));

	var title = E('strong');
	var count = E('span');
	var target = E('span');
	var status = E('span');
	var anchor = group.tag && 'group-' + group.tag;
	var card = E('details', {
		'class': 'podkopchik-domain-group',
		'id': anchor || null,
		'open': !group.sids.length || window.location.hash === '#' + anchor ? 'open' : null,
		'data-sids': group.sids.join(','),
		'data-conflict-443': group.conflict443 ? '1' : null
	}, [
		E('summary', {}, [
			E('span', { 'class': 'pkc-group-summary' }, [title, count, target, status])
		]),
		field(_('Enabled'), E('input', {
			'type': 'checkbox',
			'data-field': 'enabled',
			'checked': group.enabled ? 'checked' : null
		})),
		field(_('Name'), E('input', {
			'class': 'cbi-input-text',
			'data-field': 'name',
			'value': group.name || '',
			'placeholder': _('YouTube')
		})),
		field(_('Tag'), E('input', {
			'class': 'cbi-input-text',
			'data-field': 'tag',
			'value': group.tag || '',
			'placeholder': 'youtube'
		})),
		field(_('Target'), targetMode),
		field(_('Specific proxy'), proxySelect),
		field(_('Domains'), E('textarea', {
			'class': 'cbi-input-textarea',
			'data-field': 'domains',
			'rows': 5,
			'placeholder': 'youtube.com\nyoutu.be\ngooglevideo.com\nytimg.com'
		}, group.domains.join('\n')))
	]);

	var configured = group.source443 || (group.networks443 || []).length;
	if (configured || uci.get('podkopchik', 'main', 'routing_engine') === 'native') {
		card.appendChild(E('details', {}, [
			E('summary', {}, _('Native Compatible: real IPs on TCP/UDP 443')),
			E('p', { 'class': 'cbi-value-description' }, _('For the selected source, all services sharing these addresses use the group target on port 443, even without a domain match.')),
			field(_('Source IP or CIDR'), E('input', {
				'class': 'cbi-input-text', 'data-field': 'source443', 'value': group.source443 || ''
			})),
			field(_('Destination networks (CIDR)'), E('textarea', {
				'class': 'cbi-input-textarea', 'data-field': 'networks443', 'rows': 4
			}, (group.networks443 || []).join('\n')))
		]));
	}
	card.appendChild(E('button', {
		'class': 'btn cbi-button cbi-button-remove',
		'click': function(ev) {
			ev.preventDefault();
			card.remove();
			onRemove();
		}
	}, _('Remove')));

	function updateSummary() {
		function value(key) {
			var input = card.querySelector('[data-field="' + key + '"]');
			return input ? input.value.trim() : '';
		}
		var domains = value('domains');
		var networks = value('networks443');
		var selected = proxySelect.options[proxySelect.selectedIndex];
		var enabled = card.querySelector('[data-field="enabled"]').checked;
		title.textContent = value('name') || _('New domain group');
		count.textContent = _('Domains') + ': ' + domains.split(/[\s,;]+/).filter(Boolean).length +
			(networks ? ' · IP (443): ' + networks.split(/[\s,;]+/).filter(Boolean).length : '');
		target.textContent = targetMode.value === 'auto' ? _('Automatic') :
			targetMode.value === 'direct' ? _('Direct') : selected ? selected.textContent : _('None');
		status.textContent = enabled ? _('Enabled') : _('Disabled');
		status.className = enabled ? 'pkc-enabled' : '';
		card.setAttribute('data-search', [title.textContent, value('tag'), target.textContent, domains,
			value('source443'), networks].join(' ').toLowerCase());
	}
	card.addEventListener('input', updateSummary);
	card.addEventListener('change', updateSummary);
	updateSummary();
	updateProxySelectVisibility(card);
	return card;
}

function networkFamily(value) {
	var parts = value.split('/');
	var family = validation.parseIPv4(parts[0]) ? 4 : (validation.parseIPv6(parts[0]) ? 6 : 0);
	if (parts.length > 2 || (parts.length === 2 &&
	    (!/^[1-9][0-9]{0,2}$/.test(parts[1]) || +parts[1] > (family === 4 ? 32 : 128))))
		return 0;
	return family;
}

function readGroupsFromPage(reveal) {
	var groups = [];
	var tags = {};
	var cards = document.querySelectorAll('.podkopchik-domain-group');

	for (var i = 0; i < cards.length; i++) {
		try {
			groups.push(readGroup(cards[i], i, tags));
		}
		catch (err) {
			if (reveal) reveal(cards[i]);
			throw err;
		}
	}
	return groups;
}

function readGroup(card, i, tags) {
	var name = card.querySelector('[data-field="name"]').value.trim();
	var tag = cleanTag(card.querySelector('[data-field="tag"]').value || name);
	var domains = normalizeDomains(card.querySelector('[data-field="domains"]').value);
	var targetMode = card.querySelector('[data-field="target-mode"]').value;
	var proxy = card.querySelector('[data-field="target-proxy"]').value;
	var source443 = (card.querySelector('[data-field="source443"]') || { value: '' }).value.trim();
	var networks443 = (card.querySelector('[data-field="networks443"]') || { value: '' }).value.split(/[\s,;]+/).filter(Boolean);

	if (!name)
		throw new Error(_('Domain group name is required.'));

	if (!tag)
		throw new Error(_('Domain group tag is required.'));

	if (tags[tag])
		throw new Error(_('Duplicate domain group tag: %s').format(tag));

	if (domains.length == 0)
		throw new Error(_('Add at least one domain to %s.').format(name));

	if (targetMode == 'proxy' && !proxy)
		throw new Error(_('Select a proxy for %s.').format(name));

	if (card.getAttribute('data-conflict-443') === '1')
		throw new Error(_('Conflicting legacy port 443 rules in %s.').format(name));
	if (source443 || networks443.length) {
		var family = networkFamily(source443);
		if (!family || !networks443.length || networks443.length > 64 || targetMode === 'direct' ||
		    networks443.some(function(cidr) { return networkFamily(cidr) !== family; }))
			throw new Error(_('For port 443 in %s, select a proxy, a source and 1 to 64 destinations of the same IP family, or clear both fields.').format(name));
	}

	tags[tag] = true;

	return {
		sids: (card.getAttribute('data-sids') || '').split(',').filter(function(sid) { return sid; }),
		enabled: card.querySelector('[data-field="enabled"]').checked,
		name: name,
		tag: tag,
		domains: domains,
		source443: source443,
		networks443: networks443,
		target: targetMode == 'direct' ? 'direct' : (targetMode == 'proxy' ? proxy : AUTO_GROUP_TAG),
		order: i
	};
}

function writeGroupsToUci(groups) {
	var keep = {};
	var original = {};
	var container = document.getElementById('podkopchik-domain-groups');
	var originalSids = ((container && container.getAttribute('data-original-sids')) || '').split(',');

	for (var o = 0; o < originalSids.length; o++)
		if (originalSids[o])
			original[originalSids[o]] = true;

	for (var i = 0; i < groups.length; i++) {
		var group = groups[i];
		var sid = group.sids[0] || uci.add('podkopchik', 'domain_rule');
		var target = group.target || (group.targetMode == 'direct' ? 'direct' : (group.targetMode == 'proxy' ? group.targetProxy : AUTO_GROUP_TAG));

		keep[sid] = true;
		uci.set('podkopchik', sid, 'enabled', group.enabled ? '1' : '0');
		uci.unset('podkopchik', sid, 'domain');
		uci.set('podkopchik', sid, 'domain', group.domains);
		uci.set('podkopchik', sid, 'target', target);
		if (group.source443) {
			uci.set('podkopchik', sid, 'native_443_source', group.source443);
			uci.set('podkopchik', sid, 'native_443_cidr', group.networks443);
		}
		else {
			uci.unset('podkopchik', sid, 'native_443_source');
			uci.unset('podkopchik', sid, 'native_443_cidr');
		}
		uci.set('podkopchik', sid, 'group_name', group.name);
		uci.set('podkopchik', sid, 'group_tag', group.tag);
		uci.set('podkopchik', sid, 'group_order', String(group.order));

		for (var k = 1; k < group.sids.length; k++)
			uci.remove('podkopchik', group.sids[k]);
	}

	(uci.sections('podkopchik', 'domain_rule') || []).forEach(function(rule) {
		var sid = rule['.name'];

		if (original[sid] && !keep[sid])
			uci.remove('podkopchik', sid);
	});
}

return view.extend({
	load: function() {
		return uci.load('podkopchik');
	},

	render: function() {
		var groups = collectDomainGroups();
		var originalSids = [];

		for (var i = 0; i < groups.length; i++)
			originalSids = originalSids.concat(groups[i].sids);

		var search = E('input', {
			'type': 'search', 'class': 'cbi-input-text', 'input': filter,
			'placeholder': _('Search groups, domains, IPs or connections'),
			'aria-label': _('Search groups, domains, IPs or connections'),
			'style': 'flex:1 1 270px;min-width:0;max-width:100%'
		});
		var container = E('div', {
			'id': 'podkopchik-domain-groups',
			'data-original-sids': originalSids.join(',')
		}, groups.map(function(group) { return renderDomainGroup(group, filter); }));
		var empty = E('p', { 'role': 'status' });

		function filter() {
			var query = search.value.trim().toLowerCase();
			var matches = 0;
			Array.prototype.forEach.call(container.children, function(card) {
				card.hidden = card.getAttribute('data-search').indexOf(query) < 0;
				if (!card.hidden) matches++;
			});
			empty.textContent = matches ? '' : query ? _('No matching groups.') : _('No domain groups configured.');
			empty.hidden = matches > 0;
		}
		function reveal(card) {
			search.value = '';
			filter();
			card.open = true;
			card.scrollIntoView({ block: 'nearest' });
		}
		this.revealInvalid = function(card) {
			var extra = card.querySelector('details');
			if (extra) extra.open = true;
			reveal(card);
		};
		filter();
		var linked = container.querySelector('details[open]');
		if (linked) window.requestAnimationFrame(function() { linked.scrollIntoView({ block: 'nearest' }); });

		return E([
			E('style', {}, [
				'.podkopchik-domain-group{border-bottom:1px solid var(--border-color-medium,#bbb);scroll-margin-top:5rem}',
				'.podkopchik-domain-group summary{cursor:pointer;padding:14px 0;overflow-wrap:anywhere}',
				'.podkopchik-domain-group[open]{padding-bottom:14px}',
				'.podkopchik-domain-group .cbi-value-field{min-width:0}',
				'.podkopchik-domain-group [data-field]{max-width:100%;min-width:0;box-sizing:border-box}',
				'.podkopchik-domain-group select,.podkopchik-domain-group .cbi-input-text{width:min(100%,360px)}',
				'.podkopchik-domain-group textarea{width:100%;resize:vertical}',
				'.pkc-group-summary{display:inline-grid;width:calc(100% - 2em);vertical-align:middle;align-items:center;gap:6px 12px;grid-template-columns:1.2fr 1fr 1.4fr 1fr}',
				'.pkc-group-summary span:last-child{text-align:right}',
				'.pkc-enabled:before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:#359659;margin-right:6px}',
				'@media(max-width:760px){',
				'.pkc-group-summary{grid-template-columns:1fr 1fr}.pkc-group-summary span:nth-child(2){text-align:right}',
				'.podkopchik-domain-group .cbi-value:not([data-field-row="enabled"]){display:block}',
				'.podkopchik-domain-group .cbi-value label.cbi-value-title{display:block;float:none;text-align:left;width:auto;flex-basis:auto;padding:0 10px 4px 0}',
				'.podkopchik-domain-group .cbi-value-field{margin:0;padding:0}',
				'}'
			].join('\n')),
			E('h2', _('Domain Groups')),
			E('div', { 'style': 'display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:12px' }, [
				search,
				E('button', {
					'class': 'btn cbi-button cbi-button-add',
					'click': function(ev) {
						ev.preventDefault();
						var card = renderDomainGroup(null, filter);
						container.appendChild(card);
						reveal(card);
						card.querySelector('[data-field="name"]').focus();
					}
				}, _('Add domain group'))
			]),
			container,
			empty
		]);
	},

	handleSave: function() {
		try {
			writeGroupsToUci(readGroupsFromPage(this.revealInvalid));
		}
		catch (e) {
			ui.addNotification(_('Validation error'), E('p', e.message || String(e)), 'error');
			return Promise.reject(e);
		}

		return uci.save();
	},

	handleSaveApply: function(ev, mode) {
		return this.handleSave(ev).then(function() {
			return ui.changes.apply(mode == '0');
		}).then(function() {
			return runApply();
		}).then(function(res) {
			return routing.notifyApply(res);
		}).catch(function(err) {
			var message = err && err.message ? err.message : String(err);
			ui.addNotification(_('Apply'), E('pre', { 'style': 'white-space: pre-wrap' }, message), 'error');
			return Promise.reject(err);
		});
	},

	handleReset: function() {
		window.location.reload();
	}
});
