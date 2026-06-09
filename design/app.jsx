// app.jsx — composes the workspace, owns all state
(function () {
  const { useState, useMemo, useEffect, useCallback, useRef } = React;
  const { Sidebar, Toolbar, FileTable, DetailPanel, DeleteModal, Toast, Icon } = window;

  function App() {
    const [rows, setRows] = useState(() => window.DATA.rows.map((r) => ({ ...r })));
    const [sources, setSources] = useState(() => window.DATA.sources.map((s) => ({ ...s })));
    const [preset, setPreset] = useState("attention");
    const [search, setSearch] = useState("");
    const [filters, setFilters] = useState({ category: "all", action: "all", tier: "all", status: "all", conf: "all" });
    const [sort, setSort] = useState({ col: "confidence", dir: "asc" });
    const [selected, setSelected] = useState(() => new Set());
    const [activeId, setActiveId] = useState(null);
    const [pendingDelete, setPendingDelete] = useState(null); // {ids, files, after}
    const [toast, setToast] = useState(null);
    const toastTimer = useRef(null);

    const flash = useCallback((msg, kind = "ok") => {
      setToast({ msg, kind });
      clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 2600);
    }, []);

    // ---- derived stats (from full dataset) ----
    const stats = useMemo(() => {
      const s = { all: rows.length, pending: 0, approved: 0, rejected: 0, delete: 0, manual: 0, unsorted: 0, attention: 0 };
      rows.forEach((r) => {
        if (r.status === "pending") s.pending++;
        if (r.status === "approved") s.approved++;
        if (r.status === "rejected") s.rejected++;
        if (r.action === "delete") s.delete++;
        if (r.manual) s.manual++;
        if (r.subcategory === "unsorted" || r.category === "misc") s.unsorted++;
        if (r.needsAttention) s.attention++;
      });
      return s;
    }, [rows]);

    // ---- filtering ----
    const filtered = useMemo(() => {
      let out = rows;
      if (preset === "attention") out = out.filter((r) => r.needsAttention);
      else if (preset === "approved") out = out.filter((r) => r.status === "approved");
      else if (preset === "delete") out = out.filter((r) => r.action === "delete");
      else if (preset === "manual") out = out.filter((r) => r.manual);
      else if (preset === "unsorted") out = out.filter((r) => r.subcategory === "unsorted" || r.category === "misc");

      const q = search.trim().toLowerCase();
      if (q) out = out.filter((r) => r.originalPath.toLowerCase().includes(q) || r.proposedName.toLowerCase().includes(q));
      if (filters.category !== "all") out = out.filter((r) => r.category === filters.category);
      if (filters.action !== "all") out = out.filter((r) => r.action === filters.action);
      if (filters.tier !== "all") out = out.filter((r) => String(r.tier) === filters.tier);
      if (filters.status !== "all") out = out.filter((r) => r.status === filters.status);
      if (filters.conf !== "all") out = out.filter((r) =>
        filters.conf === "hi" ? r.confidence >= 80 : filters.conf === "mid" ? (r.confidence >= 60 && r.confidence < 80) : r.confidence < 60);

      const dir = sort.dir === "asc" ? 1 : -1;
      const col = sort.col;
      out = [...out].sort((a, b) => {
        let av = a[col], bv = b[col];
        if (typeof av === "string") { av = av.toLowerCase(); bv = String(bv).toLowerCase(); }
        if (av < bv) return -1 * dir;
        if (av > bv) return 1 * dir;
        return 0;
      });
      return out;
    }, [rows, preset, search, filters, sort]);

    const filteredIds = useMemo(() => new Set(filtered.map((r) => r.id)), [filtered]);
    // selection scoped to currently-visible rows
    const visibleSelected = useMemo(() => {
      const s = new Set();
      selected.forEach((id) => { if (filteredIds.has(id)) s.add(id); });
      return s;
    }, [selected, filteredIds]);

    const headState = visibleSelected.size === 0 ? "none"
      : visibleSelected.size === filtered.length ? "all" : "some";

    const activeRow = useMemo(() => rows.find((r) => r.id === activeId) || null, [rows, activeId]);

    // ---- actions ----
    const setStatus = useCallback((ids, status) => {
      const idSet = new Set(ids);
      setRows((rs) => rs.map((r) => idSet.has(r.id) ? { ...r, status } : r));
    }, []);

    const applyApprove = useCallback((ids) => {
      const deleteOnes = rows.filter((r) => ids.includes(r.id) && r.action === "delete" && r.status !== "approved");
      const proceed = () => {
        setStatus(ids, "approved");
        setSelected(new Set());
        flash(`Approved ${ids.length.toLocaleString()} proposal${ids.length === 1 ? "" : "s"}`, "ok");
      };
      if (deleteOnes.length) {
        setPendingDelete({ ids, files: deleteOnes, after: proceed });
      } else proceed();
    }, [rows, setStatus, flash]);

    const applyReject = useCallback((ids, reset) => {
      setStatus(ids, reset ? "pending" : "rejected");
      setSelected(new Set());
      if (!reset) flash(`Rejected ${ids.length.toLocaleString()} proposal${ids.length === 1 ? "" : "s"}`, "no");
    }, [setStatus, flash]);

    const toggleRow = useCallback((id) => {
      setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
    }, []);

    const headToggle = useCallback(() => {
      setSelected((s) => {
        if (visibleSelected.size === filtered.length && filtered.length) {
          const n = new Set(s); filtered.forEach((r) => n.delete(r.id)); return n;
        }
        const n = new Set(s); filtered.forEach((r) => n.add(r.id)); return n;
      });
    }, [filtered, visibleSelected]);

    // ---- keyboard ----
    useEffect(() => {
      const h = (e) => {
        if (e.key === "/" && document.activeElement.tagName !== "INPUT") {
          e.preventDefault(); document.querySelector(".search input")?.focus();
        }
        if (e.key === "Escape") { setActiveId(null); setPendingDelete(null); }
        if (activeRow && activeRow.status === "pending" && document.activeElement.tagName !== "INPUT") {
          if (e.key.toLowerCase() === "a") applyApprove([activeRow.id]);
          if (e.key.toLowerCase() === "r") applyReject([activeRow.id]);
        }
      };
      window.addEventListener("keydown", h);
      return () => window.removeEventListener("keydown", h);
    }, [activeRow, applyApprove, applyReject]);

    const selCount = visibleSelected.size;

    return (
      <div className="app">
        <Sidebar data={window.DATA} stats={stats} preset={preset} setPreset={(p) => { setPreset(p); setSelected(new Set()); }}
          sources={sources} setSources={setSources} />

        <div className="workspace">
          <Toolbar
            search={search} setSearch={setSearch}
            filters={filters} setFilters={setFilters}
            selCount={selCount} shown={filtered.length} total={rows.length}
            onBulkApprove={() => applyApprove([...visibleSelected])}
            onBulkReject={() => applyReject([...visibleSelected])}
          />

          <div className="table-wrap">
            <FileTable
              rows={filtered} selectedSet={visibleSelected} activeId={activeId}
              sort={sort} setSort={setSort}
              onToggle={toggleRow} onOpen={setActiveId}
              headState={headState} onHeadToggle={headToggle}
            />
            {filtered.length === 0 && (
              <div className="empty">
                <div className="empty-ico"><Icon name="inbox" size={26} /></div>
                <h3>No files match this filter</h3>
                <p>Try a different preset, clear the search, or reset the filters.</p>
                <button onClick={() => { setSearch(""); setFilters({ category: "all", action: "all", tier: "all", status: "all", conf: "all" }); setPreset("all"); }}>
                  Reset filters
                </button>
              </div>
            )}
          </div>

          {activeRow && (
            <DetailPanel r={activeRow} onClose={() => setActiveId(null)}
              onApprove={(id) => applyApprove([id])}
              onReject={(id, reset) => applyReject([id], reset)} />
          )}
        </div>

        {pendingDelete && (
          <DeleteModal files={pendingDelete.files}
            onCancel={() => setPendingDelete(null)}
            onConfirm={() => { const a = pendingDelete.after; setPendingDelete(null); a(); }} />
        )}

        <Toast toast={toast} />
      </div>
    );
  }

  ReactDOM.createRoot(document.getElementById("root")).render(<App />);
})();
