// app.jsx — composes the workspace, owns all state
// API-connected version: fetches real manifest data from FastAPI backend
(function () {
  const { useState, useMemo, useEffect, useCallback, useRef } = React;
  const { Sidebar, Toolbar, FileTable, DetailPanel, DeleteModal, Toast, Icon } = window;

  // Placeholder image generator (used when real thumbnails unavailable)
  function landscape(seed, dim) {
    const palettes = [
      ["#1e3a5f","#2d6e8e","#5aa9b8","#e8c07d","#f4d9a0"],
      ["#2b1f3a","#4a3a6b","#7b6ca8","#d98a78","#f0b59a"],
      ["#16302b","#27513f","#4e8c6a","#a9c97e","#dfe8b0"],
    ];
    const p = palettes[seed % palettes.length];
    const dark = dim ? 0.82 : 1;
    return `data:image/svg+xml;utf8,` + encodeURIComponent(
      `<svg xmlns='http://www.w3.org/2000/svg' width='320' height='240' viewBox='0 0 320 240'>
        <defs><linearGradient id='s' x1='0' y1='0' x2='0' y2='1'>
          <stop offset='0' stop-color='${p[1]}'/><stop offset='0.55' stop-color='${p[2]}'/><stop offset='1' stop-color='${p[4]}'/>
        </linearGradient></defs>
        <rect width='320' height='240' fill='url(#s)'/>
        <circle cx='${dim ? 232 : 240}' cy='62' r='26' fill='${p[4]}' opacity='0.85'/>
        <path d='M0 150 L70 96 L120 138 L170 92 L230 150 Z' fill='${p[0]}' opacity='0.92'/>
        <path d='M150 168 L210 110 L260 150 L320 104 L320 180 Z' fill='${p[1]}'/>
        <rect y='168' width='320' height='72' fill='${p[3]}' opacity='0.9'/>
        <rect width='320' height='240' fill='black' opacity='${1 - dark}'/>
      </svg>`
    );
  }
  window.__landscape = landscape;

  // ---------------------------------------------------------------------------
  // Loading / error screens
  // ---------------------------------------------------------------------------
  function LoadingScreen() {
    return (
      <div style={{
        display: "flex", flexDirection: "column", alignItems: "center",
        justifyContent: "center", height: "100vh", gap: 16,
        color: "var(--muted)", background: "var(--bg)",
      }}>
        <div style={{
          width: 48, height: 48, borderRadius: 12,
          background: "linear-gradient(150deg, var(--accent), #4f46e5)",
          display: "grid", placeItems: "center", color: "#fff",
        }}>
          <Icon name="folder-open" size={24} sw={1.8} />
        </div>
        <div style={{ fontSize: 14, color: "var(--text-2)" }}>Loading manifest…</div>
      </div>
    );
  }

  function EmptyScreen({ onRetry }) {
    return (
      <div style={{
        display: "flex", flexDirection: "column", alignItems: "center",
        justifyContent: "center", height: "100vh", gap: 16,
        color: "var(--muted)", background: "var(--bg)",
      }}>
        <div className="empty-ico"><Icon name="inbox" size={26} /></div>
        <h3 style={{ margin: 0, fontSize: 16, color: "var(--text-2)" }}>No manifests found</h3>
        <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", textAlign: "center", maxWidth: 340 }}>
          Run the pipeline first to generate a manifest file, then refresh.
        </p>
        <div style={{ fontFamily: "var(--mono)", fontSize: 11, background: "var(--surface)",
          border: "1px solid var(--border)", borderRadius: 6, padding: "12px 16px",
          color: "var(--text-2)", lineHeight: 1.7 }}>
          <div style={{ color: "var(--muted)", marginBottom: 4 }}># Quick start</div>
          <div><span style={{ color: "var(--accent-bright)" }}>python</span> 1_scan.py</div>
          <div><span style={{ color: "var(--accent-bright)" }}>python</span> 2_dedupe.py</div>
          <div><span style={{ color: "var(--accent-bright)" }}>python</span> 3_classify.py --tier-max 2</div>
          <div><span style={{ color: "var(--accent-bright)" }}>python</span> 4_manifest.py</div>
        </div>
        <button onClick={onRetry} style={{
          background: "var(--surface)", border: "1px solid var(--border)",
          color: "var(--accent-bright)", padding: "8px 16px",
          borderRadius: 6, fontSize: 13, cursor: "pointer",
        }}>Refresh</button>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Main App
  // ---------------------------------------------------------------------------
  function App() {
    const [rows, setRows] = useState([]);
    const [sources, setSources] = useState([]);
    const [appData, setAppData] = useState({
      manifests: [], user: "", outputDrive: "",
      scannedTotal: 0, scannedSize: "—", recoverable: "—",
      apiCost: 0, apiCostCeiling: 10.0, categories: [],
    });
    const [selectedManifestId, setSelectedManifestId] = useState(null);
    const [loading, setLoading] = useState(true);
    const [hasData, setHasData] = useState(false);

    const [preset, setPreset] = useState("attention");
    const [search, setSearch] = useState("");
    const [filters, setFilters] = useState({ category: "all", action: "all", tier: "all", status: "all", conf: "all" });
    const [sort, setSort] = useState({ col: "confidence", dir: "asc" });
    const [selected, setSelected] = useState(() => new Set());
    const [activeId, setActiveId] = useState(null);
    const [pendingDelete, setPendingDelete] = useState(null);
    const [toast, setToast] = useState(null);
    const toastTimer = useRef(null);

    const flash = useCallback((msg, kind = "ok") => {
      setToast({ msg, kind });
      clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 2600);
    }, []);

    // ---- load manifest from API ----
    const loadManifest = useCallback((manifestId) => {
      setLoading(true);
      fetch(`/api/manifest/${manifestId}`)
        .then((r) => r.json())
        .then((data) => {
          const rows = (data.files || []).map((r) => ({ ...r }));
          setRows(rows);
          setSources(data.sources || []);
          setSelectedManifestId(manifestId);
          setAppData({
            manifests: data.manifests || [],
            scannedTotal: (data.meta || {}).scannedTotal || 0,
            scannedSize: (data.meta || {}).scannedSize || "—",
            recoverable: (data.meta || {}).recoverable || "—",
            apiCost: (data.meta || {}).apiCost || 0,
            apiCostCeiling: (data.meta || {}).apiCostCeiling || 10.0,
            categories: data.categories || [],
          });
          setHasData(true);
          setLoading(false);
        })
        .catch(() => setLoading(false));
    }, []);

    // ---- initial load ----
    useEffect(() => {
      fetch("/api/status")
        .then((r) => r.json())
        .then((data) => {
          if (data.has_data && data.manifests && data.manifests.length > 0) {
            loadManifest(data.manifests[0].id);
          } else {
            setHasData(false);
            setLoading(false);
          }
        })
        .catch(() => { setHasData(false); setLoading(false); });
    }, [loadManifest]);

    // ---- persist decisions to API ----
    const persistDecisions = useCallback((ids, status) => {
      if (!selectedManifestId) return;
      fetch(`/api/manifest/${selectedManifestId}/decisions`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decisions: ids.map((id) => ({ id, status })) }),
      }).catch((e) => console.error("Failed to persist decisions:", e));
    }, [selectedManifestId]);

    // ---- persist source changes to API ----
    const saveSourceDirectories = useCallback((newSources) => {
      const dirs = newSources.filter((s) => s.on).map((s) => s.path);
      fetch("/api/config/sources", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source_directories: dirs }),
      }).catch((e) => console.error("Failed to save sources:", e));
    }, []);

    // ---- derived stats ----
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
      if (q) out = out.filter((r) =>
        (r.originalPath || "").toLowerCase().includes(q) || (r.proposedName || "").toLowerCase().includes(q));
      if (filters.category !== "all") out = out.filter((r) => r.category === filters.category);
      if (filters.action !== "all") out = out.filter((r) => r.action === filters.action);
      if (filters.tier !== "all") out = out.filter((r) => String(r.tier) === filters.tier);
      if (filters.status !== "all") out = out.filter((r) => r.status === filters.status);
      if (filters.conf !== "all") out = out.filter((r) =>
        filters.conf === "hi" ? r.confidence >= 80 :
        filters.conf === "mid" ? (r.confidence >= 60 && r.confidence < 80) :
        r.confidence < 60);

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
      persistDecisions(ids, status);
    }, [persistDecisions]);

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

    if (loading) return <LoadingScreen />;
    if (!hasData) return <EmptyScreen onRetry={() => window.location.reload()} />;

    const selCount = visibleSelected.size;

    return (
      <div className="app">
        <Sidebar
          data={appData}
          stats={stats}
          preset={preset}
          setPreset={(p) => { setPreset(p); setSelected(new Set()); }}
          sources={sources}
          setSources={setSources}
          selectedManifestId={selectedManifestId}
          onManifestChange={loadManifest}
          onSaveSource={saveSourceDirectories}
        />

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
                <button onClick={() => {
                  setSearch("");
                  setFilters({ category: "all", action: "all", tier: "all", status: "all", conf: "all" });
                  setPreset("all");
                }}>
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
