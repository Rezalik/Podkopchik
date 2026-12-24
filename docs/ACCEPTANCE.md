# Acceptance criteria for Podkopchik 0.1.0-beta

AWG editor: changing one server port must preserve the other peers and secrets. Reject stale revisions, invalid ports/MTU and peer count changes. Native save must not restart tunnels or activate the candidate; apply it separately from Overview.
The save must tolerate brief Native watch contention, release the management lock while waiting and leave the profile untouched on timeout or pending Apply.

Public documentation must distinguish the currently verified Xiaomi Native
configuration from historical Legacy/preview results. The Russian README and
[user guide](GUIDE-RU.md) must explain selective routing, Apply confirmation,
installation/update/uninstall/recovery and the limits of physical acceptance.
The [publication checkpoint](PUBLICATION-20261108.md) excludes secrets, private
backups and generated test directories; incomplete 48-hour/QUIC/IPv6/VLESS
checks must not be promoted to a universal stable-release PASS.

## Native Portability Stage 1

The [portability contract](NATIVE-PORTABILITY.md) must be tested independently
of existing installer admission. Matching Flint 2, AX6000 and unknown-model
inventories can meet preliminary requirements, but no result may authorize
installation/activation or report physical/stability acceptance. Flint 2 must
still report a mismatch with the existing AX6000 candidate board guard.

Fixtures must cover missing/malformed observations, unvalidated releases,
architectures and kernels, missing commands, BusyBox ip, configured/live
offload, missing fw4, exact/below/unknown resource floors and optional versus
required AWG. Failure takes priority over unknown without hiding uncertainty.
Release metadata must never execute shell code. Unknown input fields, private
keys and profile URIs must not be reflected into the compatibility report.

The real ucode module and fixture CLI must run in an isolated OpenWrt VM when
the workstation lacks ucode. A SKIPPED workstation test or JS static check is
not a ucode PASS. No router deployment, Apply, service restart, package install,
emergency mechanism or wider device admission is part of stage 1.

## Native Portability Stages 2-5

- AX6000 and Flint lab archives are independently reproducible and have
  identical common and helper component digests but distinct board manifests.
- A crossed board, unknown board, inconsistent manifest, unsuitable kernel,
  failed or unreadable prerequisite refuses static admission.
- Static staging preserves UCI, profiles and issued-address state. The
  helper is additive; the launcher is published with the common files.
- Configuration review detects potential address, namespace and port
  conflicts, and does not disclose private observations or change state.
- VM and fixture evidence is distinct from physical Flint acceptance.

## Must exist

- Makefile
- README.md
- install.sh
- uninstall.sh
- root/etc/config/podkopchik
- root/etc/init.d/podkopchik
- root/usr/bin/podkopchikctl
- root/usr/libexec/podkopchik/generate.uc
- root/usr/libexec/podkopchik/parse_vless.uc
- root/usr/libexec/podkopchik/apply_rules.sh
- root/usr/libexec/podkopchik/cleanup_rules.sh
- root/usr/libexec/podkopchik/health_check.sh
- root/usr/share/luci/menu.d/luci-app-podkopchik.json
- root/usr/share/rpcd/acl.d/luci-app-podkopchik.json
- Five top-level LuCI entries: Overview, Connections, Rules, Devices and System. All twelve views and old bookmarks resolve under the Podkopchik ACL.
- Native Overview shows pending actions without expanding details. A configured group link opens its editor. Filtering by domain or CIDR never removes hidden rules; a validation error reveals the affected group.
- Check narrow screens: group fields, AWG actions and status text fit without horizontal scrolling. Role, availability and connection checks stay visible; deletion still requires confirmation.

## Functional requirements

- Add/edit/delete named VLESS links.
- Support VLESS TCP/REALITY.
- Support VLESS XHTTP/REALITY.
- Choose main/backup/disabled proxy roles in the simple Proxy Links UI.
- Maintain an internal automatic proxy group from proxy roles.
- Support strict_primary group mode.
- Support fixed_proxy group mode.
- Support manual override.
- Route domain groups to the automatic proxy group, a specific proxy, or direct.
- Route destination IP/CIDR to proxy groups.
- Add presets for Telegram, YouTube, Instagram, TikTok, X / Twitter, Discord, OpenAI / ChatGPT / Codex, Claude Code, Canva, Sony PlayStation, Gorilla Tag, and Roblox.
- Presets create ordinary editable `domain_rule` and `ip_rule` sections; they must not introduce a separate routing system.
- Presets must skip duplicates by rule type, value, and target, and report added and skipped counts.
- LuCI Save & Apply on routing-affecting pages, including Proxy Links, Domain Groups, IP Rules, Exclusions, LAN Devices, DNS, and Advanced settings, and Add preset on Presets, updates the active runtime state through the Podkopchik apply/cleanup path when routing is active; manual SSH apply is not required.
- Add manual Exclusions for domain, IP, and CIDR destinations that must go direct without port matching.
- Manual Exclusions Save & Apply must run the Podkopchik runtime apply path; manual SSH apply is not required.
- Route source LAN IP devices to proxy groups/direct.
- Store LAN device speed limit settings and expose diagnostics without enabling real `tc`/`ifb` enforcement.
- Use dnsmasq as default DNS.
- Optionally redirect LAN UDP/TCP 53 DNS to router DNS.
- Enable Xray sniffing.
- Do not enable FakeDNS by default.
- Implement health checks.
- Implement failover to backups.
- Implement auto-return to primary.
- Generate Xray config.
- Validate config before applying.
- Manage only Podkopchik nftables rules.
- Provide LuCI update page with `main` development branch updates and `stable` GitHub Release updates.
- Preserve /etc/config/podkopchik on update/uninstall unless purge is explicitly requested.
- Generate/apply repairs stale enabled routing targets to `auto_proxy_group` only when the internal automatic proxy group is valid; otherwise it reports the broken target and UCI section without replacing the active Xray config.
- Service is enabled and started by install.sh, while TPROXY interception remains inactive until a valid proxy/rule set is applied.
- `install.sh` performs system preflight, `/overlay` free-space checks, conflict detection, dependency installation, dependency validation, file installation, LuCI restart/cache cleanup, and post-install status checks in that order.
- `install.sh` installs missing `ip-full` itself; BusyBox `ip` must not be accepted as sufficient for fwmark policy routing.
- `install.sh` stops before package installation when `/overlay` has less than 15 MB free, and warns when less than 25 MB is free.
- `install.sh` stops by default when conflicting proxy applications are installed or active, including Podkop, sing-box, Passwall, OpenClash, Mihomo/Clash, v2rayA, or standalone Xray service/config.
- `install.sh` treats existing `/etc/config/podkopchik` as update mode and preserves it.
- Installer payload-directory normalization is tested with `0700` and `0775` source directories: installed parents are `0755`, private files retain `0600`, and unrelated private directories retain `0700` (`tests/install_payload_permissions_smoke.sh`).
- Health checks record real probe results when Xray plus curl probing is available; otherwise they report unknown with the reason and do not mark proxies up.
- Health-check cleanup removes stale temporary Xray processes using `/tmp/podkopchik/health-*.json` and never targets the main `/etc/podkopchik/config.json` Xray process.
- `podkopchikctl status` reports Xray as running only when the main process uses `/etc/podkopchik/config.json`; stale health probe processes must not be counted as the main service.
- If failover config apply cannot acquire the runtime apply path or fails validation/application, health state is not advanced to the new active proxy; the next health check can retry without drifting away from the active Xray config.

## Preset acceptance

- Telegram preset creates 8 domain entries and 7 IP CIDR entries.
- YouTube preset creates 15 domain entries and no IP entries.
- Instagram preset creates 14 domain entries and no IP entries.
- TikTok preset creates 14 domain entries and no IP entries.
- X / Twitter preset creates 19 domain entries and no IP entries.
- Discord preset creates 11 domain entries and no IP entries.
- OpenAI / ChatGPT / Codex preset creates 16 domain entries and no IP entries.
  Upgrading the 14-entry group on the same target adds only `oaistatsig.com`
  and `cdn.openaimerge.com`, preserving custom domains without duplicates.
- Claude Code creates one editable `claude_code` group with seven domain suffixes
  at the selected target. It covers the Anthropic API, browser sign-in and
  native downloads without adding IP rules or shared GitHub, npm or Google hosts.
- Canva preset creates 10 domain entries and no IP entries.
- Sony PlayStation creates one editable domain group for `playstation.com`,
  `playstation.net`, and `sonyentertainmentnetwork.com`, respects the selected
  target, and adds no IP rules or shared CDN domains.
- Gorilla Tag creates one editable `gorilla_tag` group on the selected target
  with only `gorillatagvr.com` and `63fdd.playfabapi.com`. Adding it twice
  must not duplicate rules or change PlayStation, Roblox, IP or device rules.
  Actual PS5 sign-in and multiplayer require separate live checks.
- Roblox creates one editable `roblox` group for `roblox.com`, `rbxcdn.com`,
  and `roblox-api.arkoselabs.com`, plus one `128.116.0.0/17` IP rule on the
  same target. Adding it must not change PlayStation or LAN device rules.
  Verify UDP replies separately from HTTPS and actual game entry.
- Re-applying the same preset to the same target adds no duplicates.
- Presets can target the automatic proxy group, an existing proxy group, a specific proxy outbound, or direct.
- OpenAI / ChatGPT / Codex, Canva, Discord, and CDN domain lists are editable starting points because service hostnames can change.

## FakeDNS MVP acceptance

FakeDNS is experimental and must remain disabled by default.

When explicitly enabled with:

```sh
uci set podkopchik.main.fakedns_enabled='1'
uci set podkopchik.main.fakedns_hijack_dns='1'
uci set podkopchik.main.fakedns_port='1053'
uci set podkopchik.main.fakedns_listen=''
uci set podkopchik.main.fakedns_pool_v4='198.18.0.0/15'
uci commit podkopchik
```

the router acceptance checklist is:

- `xray run -test -config /etc/podkopchik/config.generated.json` reports `Configuration OK`.
- nft table `inet podkopchik` contains `dns_prerouting`.
- Xray listens on port `1053`.
- active FakeDNS pool `198.18.0.0/15` is absent from nft `reserved4`.
- active FakeDNS pool `198.18.0.0/15` is absent from Xray private/reserved direct rule.
- a LAN client DNS query for `x.com` via router DNS returns `198.18.x.x` or `198.19.x.x`.
- X/Twitter app works on an iPhone LAN client.

The FakeDNS MVP must not add UDP TPROXY or UDP/443 blocking.

LuCI acceptance:

- Podkopchik -> System -> DNS exposes Enable FakeDNS, Hijack LAN DNS queries, FakeDNS port, FakeDNS IPv4 pool, FakeDNS pool size, and FakeDNS listen address.
- FakeDNS remains disabled by default.
- FakeDNS-dependent fields are shown only when FakeDNS is enabled.
- Save & Apply on the DNS page saves UCI and runs the Podkopchik runtime apply path.
- The DNS page warns that clients using Private DNS, DoH, iCloud Private Relay, or another VPN may bypass router DNS.

## Stability pass verified on GL-MT6000 / OpenWrt 24.10.4

This stability checkpoint was verified on a GL.iNet Flint 2 / GL-MT6000 router
running OpenWrt 24.10.4 after `podkopchikctl update-install` from GitHub
`main`.

The checkpoint covers:

- update-install from GitHub `main`
- `rpcd` and `uhttpd` restart after update
- `podkopchikctl validate`
- `podkopchikctl generate`
- `xray run -test -config /etc/podkopchik/config.generated.json`
- repeated `podkopchikctl apply` idempotency
- exactly one final main Xray process using `/etc/podkopchik/config.json`
- no stale `/tmp/podkopchik/health-*.json` Xray processes after health checks
- no stale health port locks after health checks
- nftables rule order with `reserved4/6` and `proxy_bypass4/6` before final TCP TPROXY
- FakeDNS with `dns_prerouting`, active pool in Xray FakeDNS, and active pool absent from Xray direct reserved rules and nft `reserved4`
- direct FakeDNS query to `127.0.0.1:1053` returning `198.18.x.x` or `198.19.x.x`
- Telegram IP rules in active Xray config for `91.108.*` and `149.154.160.0/20`
- Exclusions in UCI, nft `proxy_bypass4`, and Xray direct domain rules
- LuCI runtime apply path on the installed version

Expected safe warnings:

- `health check skipped; another health check is already running` can appear during race sanity checks; this means the health lock worked.
- An active health probe Xray may be visible during a mid-check process snapshot; it is not stale if it disappears after the check completes.
- `ucode -V` can report `unrecognized option: V` on OpenWrt; this is not a Podkopchik failure.

Repeat the stability check on a router with:

```sh
podkopchikctl update-install
/etc/init.d/rpcd restart
/etc/init.d/uhttpd restart
podkopchikctl validate
podkopchikctl generate
xray run -test -config /etc/podkopchik/config.generated.json
podkopchikctl apply
sleep 2
podkopchikctl apply
sleep 2
podkopchikctl status
pgrep -a xray || true
pgrep -af '/etc/podkopchik/config.json' | wc -l
pgrep -af '/tmp/podkopchik/health-.*.json' || echo 'OK: no stale health Xray'
ls -d /tmp/podkopchik/health-port-*.lock /tmp/podkopchik/health-check.lock 2>/dev/null || echo 'OK: no stale health locks'
nft -a list table inet podkopchik | grep -nE 'proxy_bypass|reserved|dns_prerouting|tproxy|chain prerouting|chain dns_prerouting'
jsonfilter -q -i /etc/podkopchik/config.generated.json -e '@.fakedns.ipPool' || true
jsonfilter -q -i /etc/podkopchik/config.generated.json -e '@.routing.rules[@.outboundTag="direct"].ip[*]' | grep -Fx '198.18.0.0/15' && echo 'WARNING: FakeDNS pool direct-routed' || echo 'OK: FakeDNS pool not direct-routed'
nft list set inet podkopchik reserved4 | grep '198.18.0.0/15' && echo 'WARNING: FakeDNS pool in reserved4' || echo 'OK: FakeDNS pool not in reserved4'
nslookup -port=1053 x.com 127.0.0.1 || true
grep -oE '91\.108\.[0-9.]+/[0-9]+|149\.154\.[0-9.]+/[0-9]+' /etc/podkopchik/config.json | sort -u
uci show podkopchik | grep -iE 'bypass_rule|host|comment' || true
nft list set inet podkopchik proxy_bypass4 || true
```

## Xray Manager And Connection Checks

Local tests cover the following; actual core-update success is not asserted for
either physical router until the on-device checks below pass.

- Updates renders installed source/version, architecture, last check/status and
  separate package/official actions; all new strings have Russian translations.
- Package update targets only `xray-core` with `opkg upgrade` or `apk upgrade`
  (install/add if absent); package-owned executables
  are never replaced by manual copies.
- Official update uses XTLS metadata, matching architecture, SHA256, space and
  ELF checks; invalid config/checksum/architecture is rejected before activation.
- Shared selector is used by CLI, init and probes. Candidate validation precedes
  restart; failed startup or primary verification restores the old executable.
- Active config, nft rules, FakeDNS and policy routing must remain unchanged.
- No router reboot, kernel upgrade, default-route change, UDP TPROXY or UDP/443
  blocking is introduced.
- VLESS checks return measured HTTPS duration, external IP and timestamps; expired
  success becomes unknown. Failed checks allow saving. Private URI values never
  appear in command arguments or diagnostic responses.
- Probe timeout/error paths terminate the isolated process and release its lock;
  a busy listener cannot produce a false UP result.
- Existing VLESS ordered failover, thresholds and health cleanup continue to pass.
- The original Stage 1 configuration manager did not change routing. Experimental
  Stages 2–3 and their separate verification limits are recorded below.

Physical router acceptance (GL-MT6000 24.10.4/6.6.110 and Redmi AX6000
24.10.1/6.6.86 must each be tested separately, with explicit operator approval):

1. Record UCI, active config digest, nft table and policy route before updating.
2. Check package/official available versions in LuCI; verify matching arm64 asset.
3. Use a known working VLESS main proxy, active routing and optional FakeDNS.
4. Install the chosen Xray update; verify installed version, one main process,
   listeners, actual LAN routing and FakeDNS, with no changes to saved URI/rules.
5. Verify external IP and HTTPS latency from the same connection in Proxy Links.
6. Test Restore previous Xray, then recheck LAN traffic, FakeDNS and health.
7. Separately test failure recovery using a controlled unavailable main proxy
   and verify the previous runtime executable remains selected.

```sh
podkopchikctl xray-status
podkopchikctl xray-check package
podkopchikctl xray-check official
podkopchikctl validate-active
podkopchikctl status
nft -s list table inet podkopchik
ip rule show
ip route show table 10991
netstat -lnptu | grep -E '1053|12345'
```

Run `podkopchikctl xray-install official` (or `package`) and
`podkopchikctl xray-rollback` only during the approved physical test.

## Dual Package Manager Preparation

- OpenWrt 24.10 selects opkg; OpenWrt 25.12 selects apk, even if both are in PATH.
- A missing native manager or ambiguous unknown release fails clearly.
- Installer fresh/repeated install, conflict/space/dependency failures and UCI
  preservation pass the isolated test matrix for both managers.
- Normal and package-registered uninstall preserve UCI; failed removal restores
  it, and explicit purge removes it. No recursive removal flags are used.
- APK version queries use JSON, not description text or guessed version numbers.
- Package and official Xray updates, failed package mutation recovery, missing
  package installation and previous-executable rollback pass both mock paths.
- No unsigned/untrusted flags, full-system upgrade or manual package-binary
  replacement are introduced; package dependencies are not rolled back.
- All 20 declared dependencies exist in the recorded official 25.12.6 filogic
  feeds; the snapshot test rejects new unverified dependencies.
- `tools/verify-clean-openwrt.sh` is opt-in, limited to a disposable 25.12.6
  x86/64 VM, and refuses the physical Xiaomi target.
- Real clean-VM boot/install and physical AX6000 25.12.6 LAN/FakeDNS/egress
  acceptance remain pending. Mock tests and feed availability are not hardware
  acceptance. Do not contact/update GL-MT6000 for this migration.

See [the audit, VM procedure and post-sysupgrade recovery](OPENWRT-25.12-MIGRATION.md).

## AWG 3.1 Stage 1: Configuration Management

Local acceptance (not on-router deployment acceptance):

- Multiple valid synthetic 3.1 profiles import with independent IDs, including
  duplicate display/upload names; no artificial connection-count limit.
- Rename, replace, static revalidation and confirmed deletion work.
- Invalid keys, missing peers, invalid endpoints/IP/CIDR/ranges, overlapping
  headers, hooks, unsupported directives, unsafe paths and oversized files fail.
- Private keys never appear in metadata/list/RPC errors/notifications or UCI.
- Files are owner-only `0600`, storage directory `0700`; fixed storage and
  generated IDs prevent caller-selected filesystem paths.
- Native ucode tests cover real writes/flock, failed metadata commit preserving
  the previous config, and refusal of symlink configuration files.
- LuCI uses only authenticated rpcd methods with separate read/write ACLs,
  handles uploaded names as text and requires confirmation before deletion.
- List statuses indicate configuration validity only, never connected/UP.
- AWG backup inclusion and normal-uninstall preservation are verified.
- Existing VLESS, generator, FakeDNS, nft, health and routing code are unchanged.

Commands:

```sh
sh tests/awg_model_smoke.sh
node tests/awg_rpc_smoke.js
node tests/awg_ui_smoke.js
node tests/i18n_coverage_smoke.js
node tests/lmo_catalog_smoke.js
```

Native parser/storage/RPC tests require local ucode with fs; a SKIP is not PASS.
See [the historical Stage 1 plan](AWG-STAGE1.md).

## AWG 3.1 Stages 2–3: Verification Gates

Stage 4 supersedes the combined UDP/IPv6 control; see
[independent controls, failover hardening and verification limits](AWG-STAGE4.md).

- [x] Local LuCI mock uses actual boolean-attribute semantics: absent flags are
  unchecked; independent UDP/IPv6 values survive reload/new page instances.
- [x] Native ucode mocks require LAN IPv6, AWG IPv6 address/AllowedIPs/default
  route and a real-check command path; failed gates do not commit UCI.
- [x] Simulated AWG-main→VLESS-backup→AWG restore, consecutive thresholds,
  fresh successful backup requirement, cooldown and all-down blocked.
- [x] Local nft mock covers all four UDP/IPv6 combinations, DNS NAT precedence,
  bypass before TPROXY, ICMPv6 untouched, repeated apply and failure retention.
- [x] Protected deployment failure trap restores/reapplies through mocked calls;
  public overlay excludes private/default config and includes real LMO.
- [x] Stage4 native nft/Xray syntax, guarded r6 installation and canonical snapshot
  restore on the approved AX6000; subsequent explicit operator authorization.
- [x] Real LAN IPv4 HTTPS and STUN UDP through AWG and VLESS; real threshold
  selection AWG→VLESS→AWG without role/state fabrication; scoped all-down counters.
- [x] Independent procd watchdog survives SSH exit/worker restart, restores UCI
  exactly and cleans only its audit table. Unsafe parent-metadata snapshot
  regression found, repaired and prevented; see live report for full disclosure.
- [ ] Actual UDP via AWG/VLESS, IPv6-capable AWG, all-down WAN packet capture,
  and restart/reboot in an isolated network. Do not mark these PASS from mocks.

The preceding broad gate is only partly closed: IPv4 UDP and scoped counter-based
all-down tests passed live; IPv6, QUIC, exhaustive pcap, full restart/reboot and
signed APK remain pending. See [the full PASS/FAIL/SKIPPED report](AWG-STAGE4-LIVE-20261029.md).

Recovery regression: iproute2's trailing spaces/tabs are normalized before
strict policy ownership checks, for IPv4 and IPv6. Different devices, extra
routes and changed policy tokens remain rejected. Failed explicit recovery
retains the protected journal and token for retry; they are removed only after
the restored configuration applies successfully. Bounded apply stderr is kept
root600 in `/tmp/podkopchik/connection-last-apply-error`, never sent through RPC
or public health state. A successful rollback does not erase the last failure;
use its file timestamp when diagnosing it. Treat this file as potentially confidential.

- [x] Local native parser/storage, lifecycle ownership, role/UCI rollback and
  generated domain/IP/LAN mixed failover tests; no real network claims from mocks.
- [x] Main plus three ordered backups shared by VLESS/AWG, restore thresholds,
  all-down blocked, unavailable AWG outbounds blackholed, unmatched direct retained.
- [x] Separate alias assignment and numeric iproute2 type7 regression checks.
- [x] nft atomic batch, repeated apply, failed-batch retention and opt-in UDP/IPv6
  mocked checks. TCP-only and FakeDNS-off defaults retained; no UDP/443 block.
- [x] Read/write ACL, secret-free RPC/errors, JS UI/actions and Russian catalog tests.
- [x] Real AX6000 isolated kernel AWG handshake + HTTPS; temporary Xray-to-AWG
  HTTPS200 with certificate verification, main routing/nft unchanged.
- [x] New controller tested from private /tmp only: repeated start/check/stop,
  unreachable mark after stop and owned interface/both-family policy removal.
- [x] Actual Xray26.3.27 accepted synthetic mixed config; active config unchanged.
- [x] Actual nft dry-run accepted the replacement batch without changing the live
  table; real UDP/IPv6 enforcement is not inferred from this syntax check.
- [x] Actual native UCI role/group/rollback/delete against private /tmp fixtures,
  with mocked network/apply, preserved live UCI/delta/config/routes. No non-native
  cursor.section() assumption remains in production or its test adapter.
- [ ] New application deployment and full live VLESS→AWG→AWG→VLESS failover,
  auto-return, simultaneous rule targets and LAN all-down leak capture.
- [ ] Live multiple profiles without inner-address overlap, reboot recovery and
  complete protected code rollback; local mocks are not substitutes.
- [ ] Real UDP/IPv6, DNS leak capture and acceleration/throughput acceptance.
- [ ] Native signed APK build/install on the target SDK/device. Public overlay
  built/tested separately; never describe it as an APK.

Details of initial isolated development: [AWG-STAGE23.md](AWG-STAGE23.md).
That initial work did not deploy an application. Subsequent explicit operator
authorization and the r6 live deployment are recorded in the Stage4 live report.
Broader multi-profile/IPv6/reboot gates remain separate; do not infer them from
the narrower live pass. GL-MT6000 was not accessed and must not be used.

## Stage 4 r7 Stability Fix Gates (2026-11-04)

Local regression acceptance was followed by a separately authorized r7 live
installation. See [initial diagnosis and regression tests](AWG-STABILITY-FIXES-20261104.md)
and [the r7 live report](AWG-STAGE4-R7-LIVE-20261104.md). The live pass does not
close the isolated failure-injection/reboot gates below.

- [x] Missing connection/rule and invalid candidate leave the old active JSON,
  nft table and persisted routing intention unchanged; no AWG sync/restart.
- [x] Mocked nft commit and core startup failures restore the last-working pair;
  failed first activation retains the LAN forward guard rather than claiming UP.
- [x] Init nft failure refuses the candidate Xray, retains bounded diagnostics,
  and recovers a last-working snapshot when available.
- [x] Guard is forward-only and owned; a foreign same-name table is refused.
  It conservatively blocks all affected LAN forwarding, not just domain rules.
- [x] Old core PIDs/health probes cannot satisfy new core listener readiness.
- [x] Mocked explicit Cleanup persists OFF; a fresh boot invocation starts health
  only, with no Xray/interception. Deployment also preserves OFF.
- [x] Recovery after simulated `/tmp` loss uses the private persistent checkpoint.
- [x] Native ucode simulated AWG/VLESS UP, AWG DOWN/VLESS UP, all-down blocked,
  AWG restore, fresh backup/threshold/cooldown checks continue to pass.
- [x] Separate Xray/curl diagnostics preserve the safe original cause, redact
  credentials, bound retained logs and clean temporary files/processes/locks.
- [x] Curl 28 without an Xray dial error is not labelled TCP connect failure.
- [x] r7 controlled live deployment with canonical backups on router/Mac,
  independent procd watchdog and46 installed file hashes verified.
- [x] Existing OFF preserved byte-for-byte through installation, then explicitly
  authorized recovery through a freshly measured-UP current main AWG. Roles,
  private configurations and all network settings preserved; UDP1/IPv60 retained.
- [x] Real LAN YouTube/X HTTPS200, UDP/TCP DNS hijack/FakeDNS, Telegram IP rules,
  scoped AWG/WAN counters, unmatched direct and endpoint bypass observed.
- [x] Two repeated normal Applies keep identical JSON/nft and one policy rule;
  short observation retains routing1 and main PID; stale health resources are absent.
- [x] Test counter table and deployment/watchdog services removed after commit.
- [ ] Isolated failed Apply/startup injection and full r7-to-r6 runtime restore.
- [ ] Physical reboot/manual-OFF persistence and exhaustive WAN-leak capture
  with accelerated forwarding tested in an isolated network. Mocked no-leak
  assertions and native nft syntax checks are not these acceptance gates.

Read-only router check (do not enable routing or run destructive tests):

```sh
ubus call system board
uci -q get podkopchik.main.routing_enabled
podkopchikctl status
pgrep -a xray || true
ip route
ip rule
nft list tables
logread -e podkopchik | tail -60
```

Future deployments/restores still require operator authorization; an existing
OFF state is not itself permission to enable routing. The r7 pass clarified
intent with the operator before restoration. See the linked live report for
which backup restores original OFF versus known-working r7 ON.

## Full-Cone UDP Reply-Cache Candidate (2026-11-05)

See [the initial diagnosis](XRAY-UDP-RETENTION-20261105.md) and
[the root-cause reproduction and source fix](XRAY-UDP-CACHE-FIX-20261105.md).
The earlier cone-disabling candidate was withdrawn. The main router has not
been switched to the patched core; isolated acceptance is not production PASS.

- [x] Main startup/recovery must not disable full-cone. No periodic restart,
  threshold-triggered kill, UDP443 block or further FD-limit increase is added.
- [x] Original PacketWriter kernel reproduction retains 199/391/583 FD under
  three rounds of new loopback directions; the patch stays at135/135/135 and
  preserves all576 source-address-correct replies, then returns to7FD on close.
- [x] Real 120s idle retirement occurs while the full-cone parent stays active;
  default-source replies can be recreated after expiry/eviction.
- [x] Cache budget/error/idle/timer/race/blocked-write close tests pass; source
  patch applies to both pinned cores and latest core builds reproducibly.
- [x] Owned/hash-approved local-core install and rollback are mocked for opkg
  and apk; package-owned executable/config are preserved. No new write ACL.
- [x] LuCI source/cache diagnostics and stock-update warning are translated.
- [x] Native mixed generator/failover, FakeDNS/nft mocks, safe Apply and recovery
  regressions pass without modifying routing/generator/health code.
- [ ] Guarded production deployment with independent rollback, real LAN TCP/UDP,
  AWG failover and full-cone-sensitive application acceptance.
- [ ] Sustained source/destination churn followed by an idle period shows UDP
  inode retirement and bounded FD/RSS; no renewed EMFILE under the old workload.
- [ ] Complete LAN TPROXY/QUIC/IPv6/failure-injection WAN capture and native signed
  APK acceptance. Real PacketWriter sockets are not a full firewall/LAN test.

## AX6000 Live UDP Cache Pilot: HELD (2026-11-05)

See [the measurements, rollback and boundary finding](XRAY-UDP-LIVE-PILOT-20261105.md).

- [x] Nine cache review cases pass ten race-enabled runs, including protected
  in-flight entries, retry after factory failure and recently used-peer retention.
- [x] Independent procd watchdog fixture test, actual main-core promotion,
  active-config validation and operator-triggered rollback preserve original state.
- [x] LAN UDP/TCP FakeDNS, public YouTube HTTPS/TCP TPROXY and all three current
  AWG interface HTTPS probes pass. Marked AWG WAN counters remain zero.
- [x] Short live measurement shows UDP230->199 and205/230 old inode retirement
  over183s; no inference of multi-hour stability is made from this short window.
- [ ] Overall fake-address WAN boundary: FAIL. Late TCP/UDP counters to the fake
  pool were nonzero; the original core also made contained synthetic direct attempts.
- [ ] Six-hour comparable-load acceptance: SKIPPED after the boundary failure.
- [ ] Authenticated apps/video, HTTP3/QUIC and destructive AWG failure/WAN/DNS
  capture: SKIPPED; no working AWG/network configuration was changed for testing.
- [x] Original package core/helper restored, test tables/services/RAM staging
  cleaned, configs/rules/routes unchanged and private backups retained.

Do not advertise this pilot as a stable release. The later automatic WAN-abort
extension in operator tooling has static coverage only and needs its own live gate.

## Universal Routing Preview Gate

The [AX6000 preview report](UNIVERSAL-ROUTING-20261105.md) records isolated
packet captures for FakeDNS quarantine and the native AWG planner. This is not
production acceptance. Promotion requires a DNS reply/commit failure test,
real AWG and available VLESS tests, physical WAN capture with a working direct
control, protected Apply and rollback, and a sustained load/resource comparison.
An ordinary WAN path must continue working when every transport is down.

For the [native DNS laboratory](UNIVERSAL-DNS-20261106.md), verify that an
unacknowledged protected answer returns SERVFAIL, a rejected batch leaves no
partial map entry, and direct DNS remains usable. Verify actual timeout of
IPv4/IPv6 map entries, stale client packets, and an established DNAT flow with
classification removed. Virtual-WAN captures must have a positive direct
control. Native forwarding without Xray and a separate Xray/VLESS test are
necessary but do not replace physical AWG, fw4 and mixed-adapter acceptance.

With firewall4 active in the VM, verify that an otherwise rejected tunnel
route works only with the scoped marked-egress include and that a firewall4
rule reapply retains DNS mappings. Test LAN UDP/TCP port 53 using both the
router and an alternate IPv4/IPv6 DNS address. Stop the managed listener and
remove just its redirect; neither case may fall back to stock or WAN DNS.
An explicit DNS rollback must restore dnsmasq without releasing old pools.

For [release qualification](UNIVERSAL-RELEASE-VM-20261106.md), also verify:

- Automatic procd startup after an actual VM reboot; stale IPv4 and IPv6 must
  remain quarantined even before managed DNS starts.
- Stop/start and SIGKILL recovery without a DNS fallback; no reuse of previously
  issued synthetic addresses after reboot. Concurrent DNS requests must keep
  working during repeated policy changes.
- Read-only admission rejects both configured offload and a live flowtable.
  MediaTek PPE behavior and real netifd WAN hotplug require physical tests.
- An independent watchdog restores verified stock DNS without SSH, retaining
  the quarantine. Early, expired and prior-boot confirmation must be rejected.
- Rebuild the ARM64 review archive twice and compare bytes. The archive does
  not install or activate native routing; physical canary and rollback tests
  are required before production promotion.
- For [mixed transport](UNIVERSAL-MIXED-CANARY-20261106.md), reject overlap
  with the entire prior FakeDNS pool and with live network inventory. Verify
  direct/AWG/VLESS policies sharing a CDN IP, native dual-stack QUIC, a TCP
  failover to stock Xray, unsupported VLESS UDP drop, and a strict canary that
  denies cached real-IP forwarding. Never use the lab prefixes on a router
  without a separate approved inventory and ownership check.
- For [AX6000 acceptance](UNIVERSAL-AX6000-ACCEPTANCE.md), prove a held TCP
  connection survives unchanged Apply but does not cross to another adapter,
  and distinguish DNS expiry from policy revocation: an admitted established
  DNAT tuple retains its valid transport pin after TTL expiry, while new
  expired-address flows remain blocked. Transport failure or removal of the
  classifier must still revoke the established path. This supersedes the old
  requirement to kill an admitted connection merely because DNS expired; see
  [the session-lifetime regression](NATIVE-SESSION-TTL-20261108.md). The
  recovery watchdog must keep quarantine and DNS interception if an nft restore
  is rejected. WAN capture must exclude all synthetic and inner tunnel-source
  packets, including locally generated TCP resets. Hardware acceptance and
  physical rollout are separate gates.
- For the [AX6000 wired canary](UNIVERSAL-AX6000-PILOT.md), verify explicit
  private /24 admission, no leakage or real DNS answer on lease exhaustion,
  and recovery after owner loss, procd worker failure and VM reboot. Compare
  home UCI, DNS/Xray PIDs and routes before and after restoring lan4. Physical
  DSA, firewall reload behavior and WAN capture remain separate gates.
- The [AX6000 virtual canary](UNIVERSAL-AX6000-VIRTUAL-PILOT.md) must use only
  owned veth/namespace state. Verify deadline cleanup after owner loss,
  watchdog respawn and refusal to delete a mis-scoped firewall4 rule. Do not
  reuse a shared AWG/FakeDNS guard unscoped on the physical router.
- The isolated data-plane fixture must prove UDP/TCP DNS, TCP/UDP/QUIC via
  the selected interface, mark and route ownership, and WAN isolation after
  loss of DNS redirect, DNAT map, route or classifier. Keep separate direct
  and household positive controls. Never infer physical WAN results from a VM.

## Required commands

FD capacity regression: the shared main Xray instance must request
`nofile=16384 16384` on core restart and last-working startup recovery. The
health-only disabled-routing path must not acquire that limit. Regression
coverage: `tests/xray_instance_restart_smoke.sh` and
`tests/startup_safety_smoke.sh`. Raising the cap is not acceptance of a leak fix;
live FD/UDP turnover and EMFILE checks are recorded in
[the AX6000 FD report](XRAY-FD-20261105.md).

Native routing is a separate acceptance track. Follow the
[permanent whole-LAN Apply checks](UNIVERSAL-PERMANENT-APPLY.md); historical
[scoped Native Apply checks](UNIVERSAL-NATIVE-APPLY.md) alone do not qualify it.
Both native classification modes, migration restriction, explicit direct
consent and source-isolated DNS cache decisions are covered by the
[classification matrix](NATIVE-CLASSIFICATION.md). Its scoped grant passes
must not be substituted for the original shared-CDN per-domain regression.
Normal selective-policy acceptance requires matching UCI/LuCI/generator defaults
(`compatible`, migration restriction off): unselected IPv4/IPv6 TCP/UDP traffic
uses Direct while enabled preset/domain/IP/LAN rules keep their targets. Main
and Backup roles alone must not turn unrelated traffic into protected fallback.
Tests retain explicit Strict/migration fixtures and check that omitted user
options select Direct without losing configured rules or hiding DNS-cache/DoH
limitations. Explicit Strict settings must not be migrated silently.
For optional real-IP 443 rules check LuCI round-trip and clearing, disabled
groups, same-family constraints, conflicting scopes, and TCP/UDP matches only
for the chosen source and destinations. Check explicit IP/client precedence,
unchanged Strict/migration, denial on health loss and VLESS UDP, and recovery
without rebuilding sets. Packet matches alone do not prove video playback.

The 2026-11-08 Xiaomi correction passed ordinary confirmed Apply with all 81
domain names, seven IP rules and AWG roles preserved: protected HTTPS remained
on synthetic routes, both Roblox UDP controls passed directly on physical WAN
with zero matching main-AWG packets, and the user confirmed gameplay/error-279
recovery. The intentional DNS restart splits the ongoing resource observation
into distinct PID/policy segments; it is not a new 48-hour stability verdict.
LuCI/runtime alignment regression checks:

- Selective/Strict/migration descriptions match the generator contract; an
  enabled migration restriction never claims unmatched traffic goes Direct.
- Saved and active policies are separate; invalid/unavailable state does not
  claim success. Main/Backup labels do not imply all LAN traffic uses a proxy.
- Native DNS uses Native UCI fields and live listener/pool values; Legacy
  retains its FakeDNS controls with FakeDNS off by default.
- Every Save & Apply/preset path calls the existing backend action and surfaces
  pending confirmation. Overview refresh accepts Native's list of DOM nodes.
- Confirmation stays manual; repair-mode emergency recovery needs an explicit
  second confirmation and is not described as ordinary timer rollback.
- Russian coverage includes the shared LuCI module and the rebuilt real LMO.

The [2026-11-08 scoped Xiaomi deployment](LUCI-NATIVE-ALIGNMENT-20261108.md)
passed static install/restore in a disposable VM, payload/backup SHA256, real
Native validation and confirmed Apply. UCI, AWG profiles/roles, default route,
policy rules and boot identity stayed unchanged. Client DNS UDP/TCP, protected
YouTube/Instagram/X HTTPS, Direct TCP and two Roblox UDP controls passed.
Interactive browser acceptance remained SKIPPED at an untrusted-certificate
interstitial; it was not bypassed. This maintenance creates another intentional
DNS PID segment, not a completed continuous 48-hour stability result.
The subsequent [explicit retirement and cleanup](AX6000-CLEANUP-20261108.md)
confirmed transactional Apply before removing the independent emergency service.
Native validation, protected/direct controls and all three AWG stayed healthy;
the real observer continued sampling without requiring the absent capsule.

Strict acceptance requires a cached real-address connection to stay on a
suitable protected transport (or be denied), explicit whole-client/address
direct controls to remain usable, and all-down/unsupported UDP never to use
WAN. A successful protected fallback is not a domain match.
Native-to-Native rollback must restore the last confirmed policy, not simply
remove DNS interception. Initial Strict migration recovery must restore stock
DNS under a protected kernel policy, never legacy implicit direct fallback.
Issued-pool quarantine and allocator watermarks must survive both paths.

Permanent Native release gates:

- Ordinary Apply covers all configured LAN clients, domain groups, named
  groups, IP/CIDR and client policies; malformed Apply leaves runtime unchanged.
- Fixed procd deadline, explicit token confirmation, timer rollback and a
  reboot during pending Apply restore a confirmed generation without SSH.
- DNS UDP/TCP, IPv4/IPv6, HTTPS, bidirectional UDP and QUIC work through the
  kernel path; AWG-only has no main Xray process.
- Actual VLESS/Reality adapter selection starts Xray only when needed;
  unsupported UDP never falls back to WAN.
- Threshold/cooldown health failover, all-down, primary return, classifier and
  supervisor SIGKILL, fw4 reload and injected nft cutover failure are covered.
- Same-boot lease restore, cross-boot fresh validation, TTL expiry, stable
  identities, torn journals, pool exhaustion and shared-CDN cached-IP controls
  preserve Strict; DNS failure must not issue an unclassified protected IP.
- At the history ceiling, a multi-address reply must preserve live and renewed
  bindings across compaction and restart. A failed journal replacement or a
  full live set must not advance the watermark or publish nft entries.
- Owned cleanup/manual OFF persists at boot. Old/new synthetic addresses are
  absent on virtual WAN, with positive direct/tunnel capture controls.
- Reproducible ARM64 artifacts, manifest, file ownership, LMO and full source
  regressions pass. Physical AWG/WAN and long-duration tests stay separate.

These commands must exist:

Permanent Native protected-DNS and repair-policy acceptance:

- Verified TLS DNS through each physical AWG, provider fallback, certificate
  rejection, stale interface rejection, all-down and recovery without restart.
- Client DNS never uses ISP DNS; positive AWG capture and zero matching DNS
  packets on physical WAN are required, not just nft counters.
- IPv4-only DNS does not advertise unsupported AAAA; IPv6 cached traffic has
  no unprotected fallback. VLESS numeric bootstrap retains Reality settings.
- An ordinary DNS or injected nft failure does not restore legacy in repair
  mode. Invalid correction preserves the journal; a corrected full Apply
  repairs it in place while protected forwarding remains guarded.
- Independent procd management deadline is tested detached from SSH; inactive
  rehearsal retains household PIDs. Actual emergency restore retains both
  synthetic quarantines and protected legacy transport, not implicit Direct.
- The default transactional mode still passes reboot/rollback tests. Physical
  emergency and whole-LAN acceptance must be reported separately from VM tests.

Household Native RC, Xiaomi AX6000 / OpenWrt 25.12.6, 2026-11-07:

- [x] Whole br-lan ordinary Apply explicitly confirmed in Strict/repair mode;
  AWG-only runs without Xray. Network, Wi-Fi, DHCP and AWG profiles retained.
- [x] Protected DoT through each real AWG, bad-certificate/stale-interface
  rejection and provider fallback; matching physical WAN DNS capture is empty.
- [x] Real client HTTPS and iPhone applications work; user reports improvement
  after MSS repair. Captured tunnel SYN MSS changes from 1460 to 1240 at MTU 1280.
- [x] Probe-only physical fault triggers three-failure AWG failover, HTTPS on
  backup, independent fault removal and two-success automatic primary return.
- [x] Unknown/retired synthetic pools denied; bounded physical WAN capture
  contains no matching synthetic packets. Private recovery kit retained.
- [ ] Physical controlled UDP echo and QUIC remain unconfirmed: remote echo
  has no answering independent AWG control; HTTP/3 controls also time out.
- [ ] Many-hour resource stability, actual household reboot, physical VLESS,
  native IPv6 transport and full physical emergency restore remain separate.

See [the measured pilot and limitations](UNIVERSAL-NATIVE-HOUSEHOLD-20261107.md).

Native package/update acceptance, 2026-11-08:

- [x] Native check/install dispatch never chooses Legacy/main source archives.
- [x] Dedicated prerelease/digest/target contract and staged explicit Apply.
- [x] Native Legacy-code rollback refused; profiles/ledger/generations preserved.
- [ ] Actual GitHub Actions publication and remote LuCI update on Xiaomi.

VM and local measured results: [local release workflow](LOCAL-RELEASE-WORKFLOW.md).
These packaging checks do not certify QUIC, video stability or a new physical Apply.

Native portability stages 6-8, local/no-NIC VM:

- [x] Readiness does not create runtime state and refuses the real VM platform
  identity. LuCI shows the reason and does not offer an unvalidated migration.
- [x] Invalid deadline, occupied DNS port and concurrent Legacy Apply refuse
  migration without changing Legacy UCI, nftables or RPDB.
- [x] Candidate validation leaves the working Legacy settings in place.
  Starting the transition and confirming it are separate actions.
- [x] Confirmed migration retires the owned Legacy nft table and IPv4/IPv6
  policy routes, preserves unrelated nft/RPDB objects, and answers UDP/TCP DNS.
- [x] Aborting the first active trial leaves protected Native DNS/routing
  recovery, not unrestricted Legacy forwarding. Its token cannot be confirmed.
- [x] VM protected traffic passes dual-stack HTTPS/UDP/QUIC over virtual
  transports, fails closed when both transports are down, and has zero
  matching packets on the virtual WAN. Explicit Direct remains usable.
- [x] An injected nft transaction error restored the last confirmed Native
  generation on a separate run with a sufficient VM wait budget.
- [x] Expiry of a real 60-second confirmation window restored the previous
  confirmed generation and its DNS answer. The expired token was rejected.
- [ ] The mixed AWG/VLESS VM case is not a PASS: IPv4 HTTPS through VLESS
  succeeded, but IPv6 HTTPS exceeded the fixture's three-second deadline.
  The cause and the remaining mixed-case assertions are not established.
- [x] Updates select only the exact board asset. No matching Flint release
  disables the install button; AX6000 and source archives are not fallbacks.
- [x] Verified package statically installed on Flint 2. The later authorized
  Native migration was confirmed only after primary AWG and IPv4 LAN checks.
  UDP/TCP DNS, protected YouTube HTTPS, ordinary example.com HTTPS, active
  validation and synthetic guard passed. User rules and profiles were kept.
- [ ] Flint VLESS backup, forced failover, IPv6 forwarding, physical QUIC,
  reboot and long-duration stability remain unverified.

See the [matrix and its scope](NATIVE-PORTABILITY.md#matrix).

Protected DNS outage repair, 2026-11-19:

- [x] Same-provider, same-tunnel HTTPS retry with blocked DoT in a no-NIC VM;
  zero virtual WAN packets and unchanged FD count after 20 queries.
- [x] TLS and DNS/HTTP validation, response/deadline bounds, no redirects or
  proxy/system fallback, unchanged custom DoT endpoint policy.
- [x] Complete Go race suite and actual ARM64 protected DNS tests.
- [x] Recovery selects the latest confirmed generation and retains its error
  while still in recovery.
- [x] Scoped correction installed and confirmed on Xiaomi. Original primary
  AWG restored without override; LAN UDP/TCP DNS, complete protected/ordinary
  HTTPS, active validation and synthetic guard passed. Settings and profiles
  were preserved; no emergency service or physical reboot was used.
- [ ] Full physical reboot and many-hour stability after this correction.

See [incident evidence and scope](NATIVE-DNS-HTTPS-20261119.md).

Native endpoint re-admission (`tests/native_readmission_smoke.uc`):

- [x] In an isolated OpenWrt VM, simulate unavailable bootstrap DNS after
  admitting a Direct hostname. Re-admission performs no DNS lookup; a fresh
  candidate still fails without an answer.
- [x] Reject missing, malformed or changed pins, a live route overlapping the
  synthetic pool and a changed LAN address.
- [ ] Physical cold boot with delayed WAN after this change.

Operational observation, 2026-11-07:

- [x] Separate tmpfs-only collector, 48-hour monotonic deadline, two 512 KiB
  logs, bounded summary and no production configuration/service mutation.
- [x] PID-aware FD/UDP and CPU measurements, private output, hourly read-only
  review, independent UDP DNS/QUIC controls and explicit test limitations.
- [ ] Complete 24-hour resource/availability assessment.
- [ ] Complete 48-hour resource/availability assessment and final verdict.

See [window, measurements and report procedure](NATIVE-OBSERVATION-20261107.md).

```sh
podkopchikctl status
podkopchikctl generate
podkopchikctl validate
podkopchikctl fakedns-guard-status
podkopchikctl apply
podkopchikctl restart
podkopchikctl cleanup
podkopchikctl health
podkopchikctl shaping-status
podkopchikctl update-check
podkopchikctl update-install
podkopchikctl rollback
podkopchikctl xray-status
podkopchikctl xray-check package
podkopchikctl xray-check official
podkopchikctl xray-install official
podkopchikctl xray-install package
podkopchikctl xray-rollback
```
