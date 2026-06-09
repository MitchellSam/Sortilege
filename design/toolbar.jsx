// toolbar.jsx — search, filter dropdowns, select-all, bulk actions, counts
(function () {
  const { useState, useRef, useEffect } = React;
  const { Icon, CAT_COLOR } = window;

  function fmt(n) { return n.toLocaleString("en-US"); }

  function Dropdown({ label, value, options, onChange }) {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);
    useEffect(() => {
      if (!open) return;
      const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
      document.addEventListener("mousedown", h);
      return () => document.removeEventListener("mousedown", h);
    }, [open]);
    const cur = options.find((o) => o.val === value);
    const isSet = value !== "all";
    return (
      <div style={{ position: "relative" }} ref={ref}>
        <button className={"fdrop " + (isSet ? "set" : "")} onClick={() => setOpen((o) => !o)}>
          <span className="lbl-muted">{label}:</span>
          <span>{cur ? cur.label : "All"}</span>
          <Icon name="chevron-down" size={13} />
        </button>
        {open && (
          <div className="menu" style={{ top: 38, left: 0 }}>
            {options.map((o) => (
              <button key={o.val} className={"menu-item " + (o.val === value ? "sel" : "")}
                onClick={() => { onChange(o.val); setOpen(false); }}>
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {o.color && <span className="menu-dot" style={{ background: o.color }} />}
                  {o.label}
                </span>
                {o.val === value && <Icon name="check" size={13} />}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  function Toolbar({ search, setSearch, filters, setFilters, selCount, shown, total,
    onBulkApprove, onBulkReject }) {
    const catOpts = [{ val: "all", label: "All categories" },
      ...Object.keys(CAT_COLOR).map((k) => ({ val: k, label: k, color: CAT_COLOR[k] }))];
    const actOpts = [
      { val: "all", label: "All actions" },
      { val: "move", label: "Move", color: "var(--accent)" },
      { val: "delete", label: "Delete Candidate", color: "var(--danger)" },
      { val: "manual", label: "Manual Review", color: "var(--warning)" },
    ];
    const tierOpts = [{ val: "all", label: "All tiers" }, ...[1, 2, 3, 4].map((t) => ({ val: String(t), label: "Tier " + t }))];
    const statusOpts = [
      { val: "all", label: "All statuses" },
      { val: "pending", label: "Pending", color: "var(--muted)" },
      { val: "approved", label: "Approved", color: "var(--success)" },
      { val: "rejected", label: "Rejected", color: "var(--danger)" },
    ];
    const confOpts = [
      { val: "all", label: "Any confidence" },
      { val: "hi", label: "High (≥80%)", color: "var(--success)" },
      { val: "mid", label: "Medium (60–79%)", color: "var(--warning)" },
      { val: "lo", label: "Low (<60%)", color: "var(--danger)" },
    ];
    const set = (k) => (v) => setFilters((f) => ({ ...f, [k]: v }));

    return (
      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={15} style={{ color: "var(--muted)" }} />
          <input placeholder="Filter by filename or path…" value={search}
            onChange={(e) => setSearch(e.target.value)} />
          {search ? (
            <button className="src-x" onClick={() => setSearch("")}><Icon name="x" size={13} /></button>
          ) : <kbd>/</kbd>}
        </div>

        <div className="filters">
          <Dropdown label="Category" value={filters.category} options={catOpts} onChange={set("category")} />
          <Dropdown label="Action" value={filters.action} options={actOpts} onChange={set("action")} />
          <Dropdown label="Tier" value={filters.tier} options={tierOpts} onChange={set("tier")} />
          <Dropdown label="Status" value={filters.status} options={statusOpts} onChange={set("status")} />
          <Dropdown label="Confidence" value={filters.conf} options={confOpts} onChange={set("conf")} />
        </div>

        <div className="spacer" />

        <span className="count-display">Showing <b>{fmt(shown)}</b> of {fmt(total)} files</span>

        <button className="btn btn-reject" disabled={selCount === 0} onClick={onBulkReject}>
          <Icon name="x" size={14} sw={2.2} />Reject{selCount > 0 && <> <span className="btn-cnt">{fmt(selCount)}</span> files</>}
        </button>
        <button className="btn btn-approve" disabled={selCount === 0} onClick={onBulkApprove}>
          <Icon name="check" size={14} sw={2.4} />Approve{selCount > 0 && <> <span className="btn-cnt">{fmt(selCount)}</span> files</>}
        </button>
      </div>
    );
  }

  window.Toolbar = Toolbar;
})();
