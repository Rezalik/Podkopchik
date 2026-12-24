'use strict';
'require view';
'require fs';
'require ui';
'require uci';
'require rpc';
'require podkopchik.routing as routing';

function readAWGStatus() {
	return rpc.declare({ object: 'podkopchik.awg', method: 'list', expect: { '': {} } })().catch(function() { return null; });
}

var COLORS = {
	ok: {
		background: '#edf7ed',
		border: '#2e7d32',
		text: '#1b5e20'
	},
	warning: {
		background: '#fff8e1',
		border: '#f9a825',
		text: '#7a4f00'
	},
	error: {
		background: '#fdecea',
		border: '#c62828',
		text: '#8a1c1c'
	},
	inactive: {
		background: '#f3f4f6',
		border: '#9ca3af',
		text: '#374151'
	}
};

function runCommand(args) {
	return fs.exec_direct('/usr/bin/podkopchikctl', args).catch(function(err) {
		return err && err.message ? err.message : String(err);
	});
}

function asNumber(value) {
	var n = parseInt(value, 10);
	return isNaN(n) ? 0 : n;
}

function asFlag(value) {
	return value == '1' || value == 'true' || value == 'yes';
}

function proxyRole(p) {
	if (p.role == 'main' || p.role == 'backup' || p.role == 'disabled' || p.role == 'rules_only')
		return p.role;

	return p.enabled == '0' ? 'disabled' : 'backup';
}

function simpleProxyModel() {
	var model = {
		main: [],
		backups: [],
		labels: {}
	};

	(uci.sections('podkopchik', 'proxy') || []).forEach(function(p) {
		var tag = p.tag || p.name || '';
		var role = proxyRole(p);
		model.labels[tag] = (p.name || tag) + (p.protocol == 'amneziawg' ? ' · AmneziaWG' : ' · VLESS');

		if (!tag || role == 'disabled')
			return;

		if (role == 'main')
			model.main.push(tag);
		else if (role == 'backup')
			model.backups.push(tag);
	});

	return model;
}

function domainGroupModel() {
	var groups = {};
	var ruleCount = 0;

	(uci.sections('podkopchik', 'domain_rule') || []).forEach(function(rule) {
		if ((rule.enabled || '1') == '0')
			return;

		ruleCount++;
		groups[rule.group_tag || ('legacy:' + rule['.name'])] = true;
	});

	return {
		groupCount: Object.keys(groups).length,
		ruleCount: ruleCount
	};
}

function speedLimitModel() {
	var items = [];

	(uci.sections('podkopchik', 'lan_device') || []).forEach(function(device) {
		if ((device.enabled || '1') == '0' || device.speed_limit_enabled != '1')
			return;

		items.push({
			name: device.name || device.source_ip || _('LAN device'),
			sourceIp: device.source_ip || _('unknown IP'),
			download: device.download_mbit || '0',
			upload: device.upload_mbit || '0',
			mode: device.speed_limit_mode || 'always'
		});
	});

	return items;
}

function parseStatus(text) {
	var data = {
		raw: text || '',
		version: '',
		serviceEnabled: false,
		routingApplied: false,
		configuredProxies: 0,
		proxyGroups: 0,
		domainRules: 0,
		ipRules: 0,
		lanDeviceRules: 0,
		xray: 'not running',
		routingEngine: '',
		syntheticProtection: 'unknown',
		stateText: '',
		state: null,
		stateError: ''
	};

	var lines = data.raw.split('\n');
	var stateLines = [];
	var readingState = false;

	for (var i = 0; i < lines.length; i++) {
		var line = lines[i];

		if (readingState) {
			stateLines.push(line);
			continue;
		}

		var version = line.match(/^Podkopchik\s+(.+)$/);
		if (version) {
			data.version = version[1];
			continue;
		}

		if (line == 'State:') {
			readingState = true;
			continue;
		}

		var state = line.match(/^State:\s*(.*)$/);
		if (state) {
			data.stateText = state[1];
			continue;
		}

		var field = line.match(/^([^:]+):\s*(.*)$/);
		if (!field)
			continue;

		switch (field[1]) {
		case 'Service enabled':
			data.serviceEnabled = asFlag(field[2]);
			break;
		case 'Routing applied':
			data.routingApplied = asFlag(field[2]);
			break;
		case 'Configured proxies':
			data.configuredProxies = asNumber(field[2]);
			break;
		case 'Proxy groups':
			data.proxyGroups = asNumber(field[2]);
			break;
		case 'Domain rules':
			data.domainRules = asNumber(field[2]);
			break;
		case 'IP rules':
			data.ipRules = asNumber(field[2]);
			break;
		case 'LAN device rules':
			data.lanDeviceRules = asNumber(field[2]);
			break;
		case 'Xray':
			data.xray = field[2] || 'not running';
			break;
		case 'Routing engine':
			data.routingEngine = field[2];
			break;
		case 'Synthetic IP protection':
			data.syntheticProtection = field[2];
			break;
		}
	}

	if (stateLines.length)
		data.stateText = stateLines.join('\n').trim();

	if (data.stateText && data.stateText != 'not recorded yet') {
		try {
			data.state = JSON.parse(data.stateText);
		}
		catch (e) {
			data.stateError = e.message || String(e);
		}
	}

	return data;
}

function proxyHealth(data) {
	var out = {
		total: data.configuredProxies,
		up: 0,
		down: 0,
		unknown: 0,
		items: []
	};

	var proxies = data.state && data.state.proxies ? data.state.proxies : {};
	var seen = 0;

	for (var tag in proxies) {
		if (!proxies.hasOwnProperty(tag))
			continue;

		var item = proxies[tag] || {};
		var status = item.status || 'unknown';
		if (status == 'up' && (!item.checked_at || Date.now() / 1000 - item.checked_at >= Number(item.valid_for || 300)))
			status = 'unknown';
		seen++;

		if (status == 'up')
			out.up++;
		else if (status == 'down')
			out.down++;
		else
			out.unknown++;

		out.items.push({
			tag: tag,
			status: status,
			latency: item.latency_ms,
			lastError: item.last_error || ''
		});
	}

	if (out.total < seen)
		out.total = seen;

	if (out.total > seen)
		out.unknown += out.total - seen;

	return out;
}

function healthByTag(health, tag) {
	for (var i = 0; i < health.items.length; i++)
		if (health.items[i].tag == tag)
			return health.items[i];

	return {
		tag: tag,
		status: 'unknown',
		lastError: ''
	};
}

function summaryState(data, health) {
	var hasProxy = data.configuredProxies > 0;
	var hasRules = data.domainRules + data.ipRules + data.lanDeviceRules > 0;

	if (!data.serviceEnabled)
		return {
			tone: 'inactive',
			title: _('Podkopchik is disabled'),
			detail: _('The service is disabled and will not route traffic.')
		};

	if (!hasProxy || !hasRules)
		return {
			tone: 'error',
			title: _('Podkopchik is not configured'),
			detail: _('Add at least one proxy link and one routing rule before applying traffic routing.')
		};

	if (!data.routingApplied)
		return {
			tone: 'warning',
			title: _('Settings are present, but traffic routing is not applied'),
			detail: _('Traffic is not currently routed through proxy.')
		};

	if (data.syntheticProtection == 'incomplete')
		return {
			tone: 'error',
			title: _('Podkopchik needs attention'),
			detail: _('Protection is incomplete')
		};

	if (data.xray != 'running' || health.down > 0)
		return {
			tone: 'error',
			title: _('Podkopchik needs attention'),
			detail: _('Traffic routing is enabled, but one or more required parts are not working.')
		};

	return {
		tone: 'ok',
		title: _('Podkopchik is working'),
		detail: _('Traffic routing is active.')
	};
}

function card(title, tone, body, detail) {
	var c = COLORS[tone] || COLORS.inactive;
	var children = [
		E('div', { 'style': 'display:flex; align-items:center; gap:8px; margin-bottom:8px' }, [
			E('span', { 'style': 'width:10px; height:10px; border-radius:50%; background:%s; display:inline-block'.format(c.border) }),
			E('strong', title)
		]),
		E('div', { 'style': 'font-size:15px; line-height:1.4; color:%s'.format(c.text) }, body)
	];

	if (detail)
		children.push(E('div', { 'style': 'margin-top:6px; color:#4b5563; line-height:1.4' }, detail));

	return E('div', {
		'class': 'cbi-section',
		'style': 'box-sizing:border-box; border-left:4px solid %s; background:%s; border-radius:8px; padding:14px; margin:0; min-height:118px'.format(c.border, c.background)
	}, children);
}

function statusLabel(status) {
	if (status == 'up')
		return _('Proxy is available');

	if (status == 'down')
		return _('Proxy is unavailable');

	return _('Proxy has not been checked yet');
}

function countText(n, one, many) {
	return n == 1 ? one : many.format(n);
}

function mainProxySummary(model, health) {
	if (model.main.length == 0)
		return card(_('Main proxy'), 'error', _('Select one main proxy.'), _('Select one main connection in Proxy Links or AmneziaWG.'));

	if (model.main.length > 1)
		return card(_('Main proxy'), 'error', _('Only one main proxy can be selected.'), _('Select one main connection in Proxy Links or AmneziaWG.'));

	var item = healthByTag(health, model.main[0]);

	if (item.status == 'up')
		return card(_('Main proxy'), 'ok', _('Main proxy is available'),
			(model.labels?.[model.main[0]] || model.main[0]) + (item.latency != null ? ' · ' + Number(item.latency) + ' ms' : ''));

	if (item.status == 'down')
		return card(_('Main proxy'), 'error', _('Main proxy is unavailable'),
			(model.labels?.[model.main[0]] || model.main[0]) + '. ' + _('Open technical details to see the raw proxy error.'));

	return card(
		_('Primary proxy check'),
		'inactive',
		_('Proxy availability check has not been updated yet.'),
		(model.labels?.[model.main[0]] || model.main[0]) + '. ' +
		_('Routing can work if Xray is running and an active proxy is selected. Click "Check proxy availability" to refresh the status.')
	);
}

function backupProxySummary(model, health) {
	var up = 0;
	var down = 0;
	var unknown = 0;
	var names = model.backups.map(function(tag) { return model.labels?.[tag] || tag; }).join(', ');

	for (var i = 0; i < model.backups.length; i++) {
		var item = healthByTag(health, model.backups[i]);

		if (item.status == 'up')
			up++;
		else if (item.status == 'down')
			down++;
		else
			unknown++;
	}

	if (model.backups.length == 0)
		return card(_('Backup proxies'), 'inactive', _('No backup proxies selected.'), _('Backups are optional, but they help keep routing working if the main proxy is unavailable.'));

	if (up > 0)
		return card(_('Backup proxies'), 'ok', countText(model.backups.length, _('1 backup proxy selected'), _('%d backup proxies selected')), _('%d backup proxies are available').format(up) + ' · ' + names);

	if (down == model.backups.length)
		return card(_('Backup proxies'), 'error', _('All backup proxies are unavailable'), names + '. ' + _('Open technical details to see the raw proxy errors.'));

	return card(_('Backup proxies'), 'warning', countText(model.backups.length, _('1 backup proxy selected'), _('%d backup proxies selected')), names + '. ' + (unknown > 0 ? _('Some backup proxies have not been checked yet.') : _('Backup proxies need attention.')));
}

function ruleDetails(data) {
	var parts = [];

	if (data.domainRules > 0)
		parts.push(countText(data.domainRules, _('1 domain routing rule configured'), _('%d domain routing rules configured')));

	if (data.ipRules > 0)
		parts.push(countText(data.ipRules, _('1 IP routing rule configured'), _('%d IP routing rules configured')));

	if (data.lanDeviceRules > 0)
		parts.push(countText(data.lanDeviceRules, _('1 LAN device rule configured'), _('%d LAN device rules configured')));

	return parts.join('\n');
}

function speedLimitSummary(items) {
	if (!items.length)
		return card(_('Speed limits'), 'inactive', _('No speed limits configured'), _('Speed limit diagnostics are available with podkopchikctl shaping-status.'));

	var names = items.map(function(item) {
		return '%s (%s, %s)'.format(item.name, item.sourceIp, _('diagnostics only'));
	}).join(', ');

	return card(_('Speed limits'), 'warning',
		countText(items.length, _('1 speed limit rule configured'), _('%d speed limit rules configured')),
		[
			_('Speed limits configured, diagnostics only'),
			_('Enforcement is not active in this beta.'),
			_('Configured devices: %s').format(names)
		].join('\n'));
}

function lastCheckText(data) {
	if (data.state && data.state.updated_at)
		return _('Last proxy check: %s').format(new Date(data.state.updated_at * 1000).toLocaleString());

	if (data.stateText && data.stateText != 'not recorded yet')
		return _('Last check data is not readable.');

	return _('Proxy availability has not been checked yet.');
}

function technicalDetails(data, health) {
	var rows = [];

	if (health.items.length) {
		rows.push(E('h4', _('Proxy details')));
		rows.push(E('ul', { 'style': 'margin-top:0' }, health.items.map(function(item) {
			var text = '%s: %s'.format(item.tag, statusLabel(item.status));
			if (item.lastError)
				text += ' - %s: %s'.format(_('Technical details'), item.lastError);
			return E('li', text);
		})));
	}

	if (data.stateError)
		rows.push(E('p', [ _('State data could not be parsed.'), ' ', data.stateError ]));

	rows.push(E('h4', _('Raw status output')));
	rows.push(E('pre', { 'style': 'white-space:pre-wrap; overflow:auto; max-height:240px' }, data.raw || ''));

	if (data.stateText && data.stateText != 'not recorded yet') {
		rows.push(E('h4', _('Raw state JSON')));
		rows.push(E('pre', { 'style': 'white-space:pre-wrap; overflow:auto; max-height:320px' }, data.stateText));
	}

	return rows;
}

function configuredRoutes(model) {
	var labels = Object.assign(Object.create(null), model.labels);
	(uci.sections('podkopchik', 'proxy_group') || []).forEach(function(group) {
		labels[group.tag || group.name] = group.name || group.tag;
	});
	labels.auto_proxy_group = _('Automatic');
	labels.direct = _('Direct');
	var seen = Object.create(null);
	var rows = [];
	(uci.sections('podkopchik', 'domain_rule') || []).forEach(function(rule) {
		var target = rule.target || 'auto_proxy_group';
		var tag = rule.group_tag || '';
		// Older configurations have one UCI section per domain.
		var key = JSON.stringify([tag || rule.group_name, target, rule.enabled == '0']);
		if ((tag || rule.group_name) && seen[key]) return;
		seen[key] = true;
		var name = rule.group_name || rule.name || tag || [].concat(rule.domain || [])[0] || _('Domain group');
		var anchor = /^[a-z0-9_]+$/.test(tag) ? '#group-' + tag : '';
		rows.push(E('div', { 'class': 'pkc-route' }, [
			E('a', { href: routing.pageUrl('rules/domain-rules') + anchor }, [name]),
			E('span', {}, [rule.enabled == '0' ? _('Disabled') : labels[target] || target])
		]));
	});
	return E('div', { 'class': 'pkc-routes' }, [
		E('div', { 'class': 'pkc-tools' }, [
			E('h3', { style: 'margin:0;flex:1' }, _('Configured domain routes')),
			E('a', { href: routing.pageUrl('rules/presets') }, _('Add preset'))
		]),
		rows.length ? E('div', { 'class': 'pkc-route-list' }, rows) : E('p', _('No domain groups configured.'))
	]);
}

function metric(title, value) {
	return E('div', { style: 'min-width:0;overflow-wrap:anywhere' }, [
		E('div', { style: 'font-size:0.92em;margin-bottom:4px' }, title),
		E('strong', {}, [value])
	]);
}

function renderCards(statusText, awg) {
	if (statusText.indexOf('Routing engine: native') >= 0) {
		var native;
		try { native = JSON.parse(statusText.substring(statusText.indexOf('{'))); }
		catch (e) { return [card(_('Universal Routing Engine'), 'error', _('Native routing status is unavailable.'))]; }
		var allDown = native.automatic && native.automatic.active === 'blocked';
		var disabled = native.phase === 'disabled';
		var policyLive = ['active', 'recovery'].indexOf(native.phase) >= 0;
		var policy = routing.activePolicy(native);
		var configuredPolicy = native.configured_classification;
		var model = simpleProxyModel();
		var tone = disabled ? 'inactive' : native.ready && !allDown && native.phase !== 'recovery' ? 'ok' : 'warning';
		var state = disabled ? _('Disabled') : allDown ? _('Protected transports are unavailable; protected traffic is blocked.') :
			native.phase === 'recovery' ? _('Protected DNS recovery is active without exact domain mappings. Apply again to restore domain policies.') :
			native.ready ? _('Native routing is ready.') : _('Native routing is not ready. Check the transaction status.');
		var metrics = [
			metric(_('Active routing policy'), disabled ? _('Disabled') : policyLive ? routing.label(policy) : _('Routing policy is not confirmed as active.')),
			metric(_('Connection for proxy rules'), !policyLive || allDown ? _('None') :
				model.labels[native.automatic?.active] || native.automatic?.active || _('None'))
		];
		if (native.rules)
			metrics.push(metric(_('Routing rules'),
				_('Domains: %d, IP rules: %d, LAN rules: %d').format(native.rules.domains || 0, native.rules.ips || 0, native.rules.clients || 0)));
		var children = [
			E('div', { 'class': 'pkc-tools' }, [
				E('span', { style: 'border-radius:50%;width:10px;height:10px;background:' + COLORS[tone].border }),
				E('strong', { style: 'flex:1' }, state)
			]),
			E('div', { 'class': 'pkc-metrics' }, metrics)
		];
		if (policyLive)
			children.push(E('details', {}, [
				E('summary', {}, _('Technical details')),
				E('p', {}, routing.description(policy)),
				policy && policy.unknown === 'direct' ? E('p', {}, _('This connection handles matching rules and protected DNS, not all LAN traffic.')) : '',
				E('p', {}, native.xray_required ? _('Xray is required by the selected proxy transport.') : _('AWG Native does not require Xray.'))
			]));
		var limits = speedLimitModel();
		if (limits.length) children.push(speedLimitSummary(limits));
		if (routing.differs(policy, configuredPolicy))
			children.push(card(_('Saved routing policy'), 'warning', routing.label(configuredPolicy),
				_('Saved routing policy differs from the active policy. Apply is required.')));
		if (Object.prototype.hasOwnProperty.call(native, 'configured_classification') && !configuredPolicy)
			children.push(card(_('Saved routing policy'), 'error', _('Saved routing policy is invalid.')));
		if (native.configured_engine && native.configured_engine !== native.engine)
			children.push(card(_('Saved routing engine'), 'warning',
				native.configured_engine === 'native' ? _('Universal Routing Engine') : _('Legacy'),
				_('Saved routing engine differs from the active engine. Apply is required.')));
		if (native.pending) {
			var pending = [E('p', {}, native.recovery_policy === 'repair'
				? _('Native Apply is pending. Open Overview, verify connectivity and confirm. Emergency recovery remains active.')
				: _('Check DNS and internet access, then confirm before the rollback deadline.'))];
			['native-confirm', 'native-abort'].forEach(function(command) {
				var emergency = command === 'native-abort' && native.recovery_policy === 'repair';
				function submit() {
					return fs.exec_direct('/usr/bin/podkopchikctl', [command, native.pending]).then(function() { window.location.reload(); })
						.catch(function(err) { ui.addNotification(_('Apply'), E('p', {}, err.message || String(err)), 'error'); });
				}
				pending.push(E('button', {
					'class': command === 'native-confirm' ? 'btn cbi-button cbi-button-apply' : 'btn cbi-button cbi-button-negative',
					'disabled': command === 'native-confirm' && !native.ready,
					'click': ui.createHandlerFn(null, function() {
						if (!emergency) return submit();
						ui.showModal(_('Request emergency recovery'), [
							E('p', {}, _('This restores the verified previous protected configuration and may interrupt connections. It is not a routine undo.')),
							E('div', { 'class': 'right' }, [
								E('button', { 'class': 'btn', click: ui.hideModal }, _('Cancel')),
								' ', E('button', { 'class': 'btn cbi-button-negative', click: ui.createHandlerFn(null, function() {
									ui.hideModal(); return submit();
								}) }, _('Request emergency recovery'))
							])
						]);
					})
				}, command === 'native-confirm' ? _('Confirm Native Apply') : emergency ? _('Request emergency recovery') : _('Roll back Native Apply')));
			});
			children.unshift(E('div', { 'class': 'alert-message warning pkc-tools' }, pending));
		}
		children.push(configuredRoutes(model));
		return children;
	}
	var data = parseStatus(statusText);
	if (awg && awg.ok) {
		data.state = data.state || {};
		(awg.connections || []).forEach(function(connection) {
			var enabled = (uci.sections('podkopchik', 'proxy') || []).some(function(p) {
				return p.protocol == 'amneziawg' && p.awg_id == connection.id && p.enabled != '0';
			});
			if (!enabled) return;
			var runtime = connection.runtime || {};
			data.state.proxies = data.state.proxies || {};
			data.state.proxies[connection.tag] = {
				status: runtime.status || 'unknown', checked_at: runtime.checked_at || 0,
				last_error: runtime.reason || '', latency_ms: runtime.latency_ms
			};
		});
	}
	var health = proxyHealth(data);
	var model = simpleProxyModel();
	var activeTag = data.state?.groups?.auto_proxy_group?.active_proxy || (model.main.length == 1 ? model.main[0] : null);
	var activeHealth = healthByTag(health, activeTag).status;
	var domainGroups = domainGroupModel();
	var speedLimits = speedLimitModel();
	var summary = summaryState(data, health);
	var hasRules = data.domainRules + data.ipRules + data.lanDeviceRules > 0;
	var xrayTone = data.xray == 'running' ? 'ok' : (data.routingApplied ? 'error' : 'inactive');
	var technical = E('div', { 'style': 'display:none; margin-top:12px' }, technicalDetails(data, health));
	var techButton = E('button', {
		'class': 'btn cbi-button',
		'click': function() {
			var hidden = technical.style.display == 'none';
			technical.style.display = hidden ? '' : 'none';
			techButton.textContent = hidden ? _('Hide technical details') : _('Show technical details');
		}
	}, _('Show technical details'));

	return E([
		card(_('Overall status'), summary.tone, summary.title, summary.detail),
		E('div', {
			'style': 'display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px; margin:12px 0'
		}, [
			card(_('Service'), data.serviceEnabled ? 'ok' : 'inactive',
				data.serviceEnabled ? _('Podkopchik service is enabled') : _('Podkopchik service is disabled'),
				data.serviceEnabled ? _('The background service can start when needed.') : _('Enable the service before applying traffic routing.')),
			card(_('Traffic routing'), data.routingApplied ? 'ok' : (hasRules ? 'warning' : 'inactive'),
				data.routingApplied ? _('Traffic routing is active') : _('Traffic is not currently routed through proxy'),
				data.routingApplied ? _('LAN traffic is handled by the active routing engine.') : _('Settings exist, but traffic routing is not applied.')),
			data.routingEngine == 'legacy' ? card(_('Routing engine'), 'inactive', _('Legacy routing through Xray'), '') : null,
			card(_('Synthetic IP protection'), data.syntheticProtection == 'active' ? 'ok' :
				data.syntheticProtection == 'incomplete' ? 'error' : 'inactive',
				data.syntheticProtection == 'active' ? _('Protection is installed') :
				data.syntheticProtection == 'incomplete' ? _('Protection is incomplete') :
				data.syntheticProtection == 'inactive' ? _('No synthetic pools are registered') : _('Protection could not be verified'), ''),
			card(_('Xray'), xrayTone,
				data.xray == 'running' ? _('Xray is running') : (data.routingApplied ? _('Xray is not running although routing is enabled') : _('Xray is stopped; this is normal while routing is disabled')),
				data.xray == 'running' ? _('Proxy traffic can be handled by Xray.') : ''),
			mainProxySummary(model, health),
			card(_('Active connection'), activeTag == 'blocked' || activeHealth == 'down' ? 'error' : activeHealth == 'up' ? 'ok' : 'inactive',
				activeTag == 'blocked' ? _('Matching traffic is blocked') :
				(model.labels[activeTag] || _('No active connection selected.')),
				_('Unmatched traffic keeps its normal direct route.')),
			backupProxySummary(model, health),
			card(_('Domain groups'), domainGroups.groupCount > 0 ? 'ok' : 'inactive',
				domainGroups.groupCount > 0 ? countText(domainGroups.groupCount, _('1 domain group configured'), _('%d domain groups configured')) : _('No domain groups configured.'),
				_('Traffic for domains without rules goes direct by default.')),
				card(_('Routing rules'), hasRules ? 'ok' : 'error',
					hasRules ? ruleDetails(data) : _('No routing rules configured.'),
					hasRules ? _('Only matching traffic is routed through proxy.') : _('Add a domain, IP, or LAN device rule before applying traffic routing.')),
				speedLimitSummary(speedLimits)
			]),
		card(_('Last check'), data.state && data.state.updated_at ? (health.down > 0 ? 'error' : 'ok') : 'inactive',
			lastCheckText(data),
			data.state && data.state.events && data.state.events.length ? data.state.events.join('\n') : ''),
		E('div', { 'class': 'cbi-section', 'style': 'margin-top:12px' }, [
			techButton,
			technical
		])
	]);
}

return view.extend({
	load: function() {
		return Promise.all([
			runCommand([ 'status' ]),
			uci.load('podkopchik'),
			readAWGStatus()
		]);
	},

	render: function(data) {
		var status = data[0];
		var content = E('div', renderCards(status, data[2]));

		function refresh() {
			return Promise.all([runCommand([ 'status' ]), readAWGStatus()]).then(function(next) {
				while (content.firstChild)
					content.removeChild(content.firstChild);
				content.appendChild(E('div', {}, renderCards(next[0], next[1])));
			});
		}

		function action(args) {
			return fs.exec_direct('/usr/bin/podkopchikctl', args).then(function(res) {
				if (args[0] === 'apply') routing.notifyApply(res);
				else ui.addNotification(null, E('pre', { 'style': 'white-space: pre-wrap' }, res));
				return refresh();
			}).catch(function(err) {
				ui.addNotification(_('Apply'), E('pre', { 'style': 'white-space: pre-wrap' }, err.message || String(err)), 'error');
				return refresh();
			});
		}

		function commandButton(command, title, style) {
			return E('button', {
				'class': 'btn cbi-button ' + (style || ''),
				click: ui.createHandlerFn(null, action, [command])
			}, title);
		}

		return E('div', { 'class': 'pkc-overview' }, [
			E('style', {}, [
				'.pkc-overview .pkc-tools{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:12px 0}',
				'.pkc-overview .btn{max-width:100%;height:auto;white-space:normal;overflow-wrap:anywhere}',
				'.pkc-overview summary{cursor:pointer;padding:8px 0}',
				'.pkc-metrics,.pkc-route-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:16px}',
				'.pkc-metrics{padding:14px 0;border-block:1px solid var(--border-color-medium,#bbb)}',
				'.pkc-route-list{grid-template-columns:repeat(auto-fit,minmax(min(100%,350px),1fr));gap:0 28px}',
				'.pkc-route{display:grid;grid-template-columns:2fr 3fr;gap:10px;align-items:center;overflow-wrap:anywhere;padding:10px 0;border-bottom:1px solid var(--border-color-medium,#bbb)}',
				'.pkc-route span{text-align:right}.pkc-routes{margin:18px 0}',
				'.pkc-routes h3{line-height:1.3;overflow-wrap:anywhere}',
				'@media(max-width:520px){.pkc-overview .pkc-tools{gap:8px}.pkc-overview .btn{flex-grow:1}.pkc-routes h3{font-size:16px}}'
			].join('\n')),
			E('div', { 'class': 'pkc-tools' }, [
				E('h2', { style: 'margin:0;flex:1' }, _('Podkopchik')),
				E('button', { 'class': 'btn cbi-button', click: ui.createHandlerFn(this, refresh) }, _('Refresh')),
				commandButton('health', _('Check proxy availability')),
				commandButton('apply', _('Apply settings'), 'cbi-button-apply')
			]),
			content,
			E('details', {}, [
				E('summary', {}, _('Service actions')),
				E('div', { 'class': 'pkc-tools' }, [
					commandButton('restart', _('Restart service')),
					commandButton('cleanup', _('Disable traffic routing'), 'cbi-button-remove')
				])
			])
		]);
	}
});
