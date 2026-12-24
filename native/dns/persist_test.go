package main

import (
	"bytes"
	"context"
	"errors"
	"net/netip"
	"os"
	"strconv"
	"testing"
	"time"
)

func persistentPublisher(t *testing.T) (*publisher, *bootStamp, *int) {
	t.Helper()
	c := testConfig()
	c.Persistent = true
	for i := range c.Groups {
		c.Groups[i].Policy = c.Groups[i].Names[0]
	}
	p, err := compile(c)
	if err != nil {
		t.Fatal(err)
	}
	s := &bootStamp{"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", time.Hour}
	p.stamp = func() (bootStamp, error) { return *s, nil }
	calls := new(int)
	w := &publisher{policy: p, ledger: testLedger(t, p), leases: map[bindingKey]binding{}, commit: func(context.Context, []binding, time.Time) error { *calls++; return nil }}
	return w, s, calls
}

func TestPersistentCapacityFailsBeforeCommitOrAllocation(t *testing.T) {
	for _, bound := range []string{"identities", "bytes"} {
		t.Run(bound, func(t *testing.T) {
			w, stamp, commits := persistentPublisher(t)
			if err := w.ledger.loadHistory(w.policy); err != nil {
				t.Fatal(err)
			}
			if bound == "bytes" {
				w.ledger.historyBytes = maxHistoryBytes
			} else {
				for i := 0; i < maxHistory; i++ {
					w.ledger.history[strconv.Itoa(i)] = savedBinding{Boot: stamp.Boot, Until: int64(stamp.Uptime + time.Minute)}
				}
			}
			before := w.ledger.data
			if _, err := w.publishName(context.Background(), 0, []netip.Addr{netip.MustParseAddr("203.0.113.80")}, 60, "protected.example"); err == nil || *commits != 0 || before != w.ledger.data {
				t.Fatal("capacity failure committed or consumed an address")
			}
		})
	}
}

func TestPersistentPressureKeepsLiveAndRenewedBindings(t *testing.T) {
	w, stamp, _ := persistentPublisher(t)
	// Fill the real journal to the byte limit before the identity limit.
	var journal bytes.Buffer
	real := netip.MustParseAddr("203.0.113.80")
	var saved []savedBinding
	for i := uint32(1); i <= maxHistory; i++ {
		fake, err := addressAt(w.policy.pools[true], i)
		if err != nil {
			t.Fatal(err)
		}
		v := savedBinding{
			Name:   "asset-" + strconv.Itoa(int(i)) + ".protected.example",
			Policy: w.policy.Groups[0].Policy, Real: real.String(), Fake: fake.String(),
			Boot: stamp.Boot, Until: int64(time.Millisecond * time.Duration(i)),
		}
		switch i {
		case 1:
			v.Until = int64(stamp.Uptime + time.Minute)
		case 2:
			v.Boot = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
			v.Until = int64(24 * time.Hour)
		}
		line := encodeRecord(v)
		if journal.Len()+len(line) > maxHistoryBytes {
			break
		}
		journal.Write(line)
		saved = append(saved, v)
	}
	next := w.ledger.data
	next.Next4 = uint32(len(saved) + 1)
	if len(saved) >= maxHistory {
		t.Fatal("expected to exercise the byte limit first")
	}
	if err := w.ledger.save(next); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(w.ledger.path+".bindings", journal.Bytes(), 0600); err != nil {
		t.Fatal(err)
	}
	// Renew one of the oldest expired entries in the same multi-address reply.
	ips := []netip.Addr{real, real.Next(), real.Next().Next()}
	t.Run("failed replacement", func(t *testing.T) {
		if err := w.ledger.loadHistory(w.policy); err != nil {
			t.Fatal(err)
		}
		// Force rename to fail without relying on process permissions.
		broken := *w.ledger
		broken.path = t.TempDir() + "/watermark"
		if err := os.Mkdir(broken.path+".bindings", 0700); err != nil {
			t.Fatal(err)
		}
		pub := &publisher{policy: w.policy, ledger: &broken, commit: func(context.Context, []binding, time.Time) error {
			t.Fatal("kernel commit attempted after failed compaction")
			return nil
		}}
		_, err := pub.publishName(context.Background(), 0, ips, 60, saved[2].Name)
		if err == nil || !pub.poisoned || broken.data != next || len(broken.history) != len(saved) || broken.historyBytes != int64(journal.Len()) {
			t.Fatal("failed compaction advanced allocator or discarded history", err)
		}
	})
	got, err := w.publishName(context.Background(), 0, ips, 60, saved[2].Name)
	if err != nil {
		t.Fatal(err)
	}
	if got[0].String() != saved[2].Fake || w.ledger.data.Next4 != next.Next4+2 {
		t.Fatal("refresh changed identity or rewound the allocation watermark")
	}
	w = reopenPublisher(t, w)
	var replayed []binding
	w.commit = func(_ context.Context, b []binding, _ time.Time) error {
		replayed = append(replayed, b...)
		return nil
	}
	if err := w.restore(); err != nil {
		t.Fatal(err)
	}
	if len(replayed) != 4 || w.ledger.historyBytes > maxHistoryBytes*3/4 {
		t.Fatal("live entries or compaction headroom lost after restart", len(replayed), w.ledger.historyBytes)
	}
	for _, i := range []int{0, 2, len(saved) - 1} {
		v := saved[i]
		if w.ledger.history[historyKey(v.Name, v.Policy, v.Real)].Fake != v.Fake {
			t.Fatal("lost live, renewed or recent identity", i)
		}
	}
	for _, i := range []int{1, 3} {
		v := saved[i]
		if _, ok := w.ledger.history[historyKey(v.Name, v.Policy, v.Real)]; ok {
			t.Fatal("obsolete history survived pressure", i)
		}
		again, err := w.publishName(context.Background(), 0, ips[:1], 60, v.Name)
		if err != nil || again[0].String() == v.Fake {
			t.Fatal("retired address reused", err)
		}
	}
}

func reopenPublisher(t *testing.T, w *publisher) *publisher {
	t.Helper()
	w.ledger.lock.Close()
	l, err := openLedger(w.ledger.path, w.policy.key, false)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.lock.Close() })
	return &publisher{policy: w.policy, ledger: l, leases: map[bindingKey]binding{}, commit: w.commit}
}

func TestPersistentIdentityAndBootSafety(t *testing.T) {
	w, stamp, commits := persistentPublisher(t)
	ip := []netip.Addr{netip.MustParseAddr("203.0.113.80")}
	first, err := w.publishName(context.Background(), 0, ip, 60, "protected.example")
	if err != nil {
		t.Fatal(err)
	}
	cursor := w.ledger.data.Next4
	w = reopenPublisher(t, w)
	before := *commits
	if err := w.restore(); err != nil || *commits != before+1 {
		t.Fatal("valid same-boot lease not replayed", err)
	}
	stamp.Uptime += time.Hour
	w = reopenPublisher(t, w)
	before = *commits
	if err := w.restore(); err != nil || *commits != before {
		t.Fatal("expired lease replayed", err)
	}
	again, err := w.publishName(context.Background(), 0, ip, 60, "protected.example")
	if err != nil || again[0] != first[0] || w.ledger.data.Next4 != cursor {
		t.Fatal("fresh lookup changed sticky identity", err)
	}
	stamp.Boot = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
	stamp.Uptime = time.Minute
	w = reopenPublisher(t, w)
	before = *commits
	if err := w.restore(); err != nil || *commits != before {
		t.Fatal("previous-boot mapping trusted", err)
	}
	again, err = w.publishName(context.Background(), 0, ip, 60, "protected.example")
	if err != nil || again[0] != first[0] {
		t.Fatal("revalidated mapping lost stable address", err)
	}
	other, err := w.publishName(context.Background(), 1, ip, 60, "other.example")
	if err != nil || other[0] == first[0] {
		t.Fatal("shared CDN identity crossed policy", err)
	}
}

func TestPersistentCommitFailureAndCorruptionFailClosed(t *testing.T) {
	w, _, _ := persistentPublisher(t)
	w.commit = func(context.Context, []binding, time.Time) error { return errors.New("nft failure") }
	_, err := w.publishName(context.Background(), 0, []netip.Addr{netip.MustParseAddr("203.0.113.80")}, 60, "protected.example")
	if err == nil || len(w.ledger.history) != 0 || w.ledger.data.Next4 != 2 {
		t.Fatal("failed nft commit was acknowledged or reused")
	}
	f, err := os.OpenFile(w.ledger.path+".bindings", os.O_WRONLY|os.O_APPEND, 0600)
	if err != nil {
		t.Fatal(err)
	}
	f.WriteString("{invalid}\n")
	f.Close()
	w = reopenPublisher(t, w)
	for i := 0; i < 2; i++ {
		if err := w.restore(); err == nil {
			t.Fatal("corrupt journal accepted on retry")
		}
	}
}

func TestPersistentTornTailDoesNotReassignAddress(t *testing.T) {
	w, _, _ := persistentPublisher(t)
	ips := []netip.Addr{netip.MustParseAddr("203.0.113.80")}
	first, err := w.publishName(context.Background(), 0, ips, 60, "protected.example")
	if err != nil {
		t.Fatal(err)
	}
	f, err := os.OpenFile(w.ledger.path+".bindings", os.O_WRONLY|os.O_APPEND, 0600)
	if err != nil {
		t.Fatal(err)
	}
	f.WriteString("{torn")
	f.Close()
	w = reopenPublisher(t, w)
	if err := w.restore(); err != nil {
		t.Fatal(err)
	}
	other, err := w.publishName(context.Background(), 1, ips, 60, "other.example")
	if err != nil || other[0] == first[0] {
		t.Fatal("torn tail reused issued identity", err)
	}
}
