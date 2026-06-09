// sidebar.jsx — left rail: stats, filter presets, category tree, source dirs
// Modified from design: RunSelect accepts onSelect callback for manifest switching
(function () {
  const { useState, useRef, useEffect } = React;
  const { Icon, Checkbox } = window;

  function fmt(n) { return n.toLocaleString("en-US"); }

  function RunSelect({ manifests, selectedId, onSelect }) {
    const cur = manifests.find((m) => m.id === selectedId) || manifests[0];
    const [open, setOpen] = useState(false);
    const ref = useRef(null);
    useEffect(() => {
      if (!open) return;
      const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
      document.addEventListener("mousedown", h);
      return () => document.removeEventListener("mousedown", h);
    }, [open]);
    if (!cur) return null;
    return (
      <div className="run-select" ref={ref}>
        <button className="run-btn" onClick={() => setOpen((o) => !o)}>
          <span className="run-ico"><Icon name="layers" size={13} /></span>
          <span className="run-text">
            <span className="run-name">{cur.run} · manifest {cur.id}</span>
            <span className="run-meta">{cur.ts} · {fmt(cur.files)} files</span>
          </span>
          <Icon name="chevron-down" size={13} />
        </button>
        {open && (
          <div className="menu" style={{ top: 44, left: 0, right: 0, minWidth: 0 }}>
            {manifests.map((m) => (
              <button key={m.id} className={"menu-item " + (m.id === (cur && cur.id) ? "sel" : "")}
                onClick={() => { onSelect && onSelect(m.id); setOpen(false); }}
                style={{ alignItems: "flex-start" }}>
                <span style={{ display: "flex", flexDirection: "column", gap: 2, textAlign: "left" }}>
                  <span>{m.run} · {m.id}</span>
                  <span style={{ fontSize: 10.5, color: "var(--muted)", fontFamily: "var(--mono)" }}>
                    {m.ts} · {fmt(m.files)} files · {m.note}
                  </span>
                </span>
                {m.id === (cur && cur.id) && <Icon name="check" size={13} />}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  function Stat({ val, lbl, cls }) {
    return (
      <div className="stat">
        <div className={"stat-val " + (cls || "")}>{val}</div>
        <div className="stat-lbl">{lbl}</div>
      </div>
    );
  }

  function CategoryTree({ categories }) {
    const [open, setOpen] = useState({ photos: true });
    return (
      <div>
        {categories.map((c) => {
          const isOpen = open[c.key];
          const total = c.children.reduce((s, ch) => s + ch[1], 0);
          return (
            <div key={c.key}>
              <button className="tree-row" onClick={() => setOpen((o) => ({ ...o, [c.key]: !o[c.key] }))}>
                <span className={"tree-chev " + (isOpen ? "open" : "")}><Icon name="chevron" size={13} /></span>
                <span className="tree-dot" style={{ background: c.color }} />
                <span className="tree-name">{c.label}</span>
                <span className="tree-count">{fmt(total)}</span>
              </button>
              {isOpen && c.children.map((ch) => (
                <button className="tree-row child" key={ch[0]}>
                  <span className="tree-name">{ch[0]}</span>
                  <span className="tree-count">{fmt(ch[1])}</span>
                </button>
              ))}
            </div>
          );
        })}
      </div>
    );
  }

  function Sources({ sources, setSources, onSaveSource }) {
    const [adding, setAdding] = useState(false);
    const [val, setVal] = useState("");
    const commit = () => {
      const v = val.trim();
      if (v) {
        const next = [...sources, { path: v, on: true }];
        setSources(next);
        onSaveSource && onSaveSource(next);
      }
      setVal(""); setAdding(false);
    };
    const toggle = (i) => {
      const next = sources.map((x, j) => j === i ? { ...x, on: !x.on } : x);
      setSources(next);
      onSaveSource && onSaveSource(next);
    };
    const remove = (i) => {
      const next = sources.filter((_, j) => j !== i);
      setSources(next);
      onSaveSource && onSaveSource(next);
    };
    return (
      <div className="sources">
        <div className="sb-label" style={{ padding: "0 4px 8px" }}>Source Directories</div>
        {sources.map((s, i) => (
          <div className={"src-row " + (s.on ? "" : "off")} key={i}>
            <Checkbox on={s.on} onClick={() => toggle(i)} />
            <span className="src-path" title={s.path}>{s.path}</span>
            <button className="src-x" onClick={() => remove(i)} title="Remove">
              <Icon name="x" size={13} />
            </button>
          </div>
        ))}
        {adding ? (
          <div className="src-input-wrap">
            <input className="src-input" autoFocus placeholder="C:\\path\\to\\folder" value={val}
              onChange={(e) => setVal(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") { setAdding(false); setVal(""); } }}
              onBlur={commit} />
          </div>
        ) : (
          <button className="src-add" onClick={() => setAdding(true)}>
            <Icon name="plus" size={14} />Add Directory
          </button>
        )}
      </div>
    );
  }

  function Section({ title, defaultOpen = true, right, children }) {
    const [open, setOpen] = useState(defaultOpen);
    return (
      <div className="sb-section">
        <button className="sb-toggle" onClick={() => setOpen((o) => !o)}>
          <span className={"sec-chev " + (open ? "open" : "")}><Icon name="chevron" size={11} /></span>
          <span className="sb-toggle-title">{title}</span>
          {right && <span className="sb-toggle-right">{right}</span>}
        </button>
        {open && <div className="sb-section-body">{children}</div>}
      </div>
    );
  }

  function Sidebar({ data, stats, preset, setPreset, sources, setSources,
                     selectedManifestId, onManifestChange, onSaveSource }) {
    const presets = [
      { key: "attention", label: "Needs Attention", icon: "alert", count: stats.attention },
      { key: "all", label: "All Files", icon: "layers", count: stats.all },
      { key: "approved", label: "Approved", icon: "check-circle", count: stats.approved },
      { key: "delete", label: "Delete Candidates", icon: "trash", count: stats.delete },
      { key: "manual", label: "Manual Review", icon: "alert", count: stats.manual },
      { key: "unsorted", label: "Unsorted", icon: "inbox", count: stats.unsorted },
    ];
    return (
      <aside className="sidebar">
        <div className="sb-head">
          <div className="sb-logo"><Icon name="folder-open" size={16} sw={1.9} /></div>
          <div>
            <div className="sb-title">Sortilege</div>
            <div className="sb-sub">review · localhost:8000</div>
          </div>
        </div>

        <div className="sb-run">
          <div className="sb-label" style={{ padding: "0 2px 6px" }}>Reviewing Run</div>
          <RunSelect manifests={data.manifests || []} selectedId={selectedManifestId}
            onSelect={onManifestChange} />
        </div>

        <div className="sb-scroll">
          <Section title="Run Summary">
            <div className="stat-grid">
              <div className="stat wide">
                <div>
                  <div className="stat-val">{fmt(data.scannedTotal || 0)}</div>
                  <div className="stat-lbl">Files scanned</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div className="stat-val" style={{ fontSize: 14 }}>{data.scannedSize || "—"}</div>
                  <div className="stat-lbl">On disk</div>
                </div>
              </div>
              <Stat val={fmt(stats.pending)} lbl="Awaiting review" cls="warn" />
              <Stat val={fmt(stats.approved)} lbl="Approved" cls="ok" />
              <Stat val={fmt(stats.rejected)} lbl="Rejected" cls="no" />
              <Stat val={fmt(stats.delete)} lbl="Delete candidates" cls="del" />
              <div className="stat wide" style={{ display: "block" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <div>
                    <span className="stat-val" style={{ fontSize: 14 }}>${(data.apiCost || 0).toFixed(2)}</span>
                    <span style={{ fontSize: 11, color: "var(--muted)", marginLeft: 6 }}>/ ${(data.apiCostCeiling || 10).toFixed(2)} ceiling</span>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div className="stat-val" style={{ fontSize: 14, color: "#fb7185" }}>{data.recoverable || "—"}</div>
                  </div>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
                  <span className="stat-lbl">API cost</span>
                  <span className="stat-lbl">recoverable</span>
                </div>
                <div className="cost-bar" style={{ marginTop: 7 }}>
                  <div style={{ width: Math.min(100, ((data.apiCost || 0) / (data.apiCostCeiling || 10)) * 100) + "%" }} />
                </div>
              </div>
            </div>
          </Section>

          <Section title="Filters">
            {presets.map((p) => (
              <button key={p.key} className={"preset " + (preset === p.key ? "active" : "")}
                onClick={() => setPreset(p.key)}>
                <span className="ico"><Icon name={p.icon} size={15} /></span>
                <span className="preset-name">{p.label}</span>
                <span className="preset-count">{fmt(p.count)}</span>
              </button>
            ))}
          </Section>

          <Section title="Proposed Taxonomy">
            <CategoryTree categories={data.categories || []} />
          </Section>
        </div>

        <Sources sources={sources} setSources={setSources} onSaveSource={onSaveSource} />
      </aside>
    );
  }

  window.Sidebar = Sidebar;
})();
