'use strict';
// Run with ucode -L root/usr/libexec/podkopchik tests/native_readmission_smoke.uc [runtime.uc]
import { readfile } from 'fs';
const source = readfile(ARGV[0] || 'root/usr/libexec/podkopchik/native_runtime.uc');
function section(start, end) {
	let a = index(source, 'function ' + start + '('), b = index(source, 'function ' + end + '(');
	assert(a >= 0 && b > a);
	return substr(source, a, b-a);
}

// Exercise the real inventory and pool checks without router services or a network.
const run = loadstring('return function(ctx, settings, jrun, data, resolve, fail) {\n' +
	'const awg=require("awg"), guard=require("fakedns_guard"), CONF="/fixture";\n' +
	section('endpoint_addresses', 'fw4_rules') + section('readmit', 'preflight') +
	'return {inventory,readmit,endpoint_addresses}; };')();
let saved, calls = 0, online = true, lan = '192.0.2.1', route = 'default';
const host = 'direct.example', ips = ['203.0.113.1', '2001:db8::1'];
function ctx() {
	return { foreach: function(name, kind, cb) {
		if (kind == 'bypass_rule') cb({host});
	} };
}
function jrun(args) {
	if (index(args, 'addr') >= 0) return [{ifname:'br-lan',addr_info:[{family:'inet',local:lan,prefixlen:24}]}];
	if (index(args, 'route') >= 0) return [{dst:route}];
	return [];
}
const runtime = run(ctx, () => ({}), jrun, path => path == 'g/spec.json' ? saved : null,
	name => { assert(name == host); calls++; return online ? ips : []; }, reason => die(reason));
function refused(fn, message) {
	let err = '';
	try { fn(); } catch(e) { err = e.message; }
	assert(index(err, message) >= 0, 'expected ' + message + ', got: ' + err);
}

const pool = {pools:['198.18.0.0/15'],epoch:'0011223344556677'};
saved = runtime.inventory('g', pool, {pins:{fixture:16777216}});
assert(calls == 1);
online = false;
runtime.readmit('g');
assert(calls == 1, 'boot must not query DNS');
refused(() => runtime.inventory('g', pool, saved), 'bootstrap failed');
assert(calls == 2, 'new candidate must resolve even with old pins');
for (let bad in [null, [], ['not-an-ip'], ['192.0.2.8']]) {
	saved.endpoint_pins[host] = bad;
	refused(() => runtime.readmit('g'), 'frozen');
}
saved.endpoint_pins[host] = ips;
for (let literal in ['192.0.2.5', '2001:db8::2', '192.0.2.0/24']) {
	let spec = {endpoint_pins:{}};
	spec.endpoint_pins[literal] = [literal];
	assert(runtime.endpoint_addresses(literal, spec)[0] == literal);
	spec.endpoint_pins[literal] = ['192.0.2.6'];
	refused(() => runtime.endpoint_addresses(literal, spec), 'frozen');
}
route = '198.18.0.0/24';
refused(() => runtime.readmit('g'), 'non-overlapping');
route = 'default';
lan = '192.0.2.2';
refused(() => runtime.readmit('g'), 'LAN addresses changed');
assert(calls == 2);
print('Native readmission PASS: offline boot, fresh Apply, pin integrity, live LAN and route conflicts\n');
