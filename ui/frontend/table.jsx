// table.jsx — dense, sortable, resizable proposal table
(function () {
  const { useState, useRef, useCallback } = React;
  const { Icon, Checkbox, CategoryPill, ActionBadge, StatusBadge, Tier, Confidence } = window;

  const COLS = [
    { id: "originalPath", label: "Original Path", w: 300, min: 120 },
    { id: "proposedName", label: "Proposed Name", w: 240, min: 120 },
    { id: "destination", label: "Destination", w: 178, min: 90 },
    { id: "category", label: "Category", w: 120, min: 84 },
    { id: "confidence", label: "Confidence", w: 134, min: 96 },
    { id: "tier", label: "Tier", w: 62, min: 48, align: "center" },
    { id: "action", label: "Action", w: 116, min: 88 },
    { id: "status", label: "Status", w: 118, min: 88 },
  ];
  const CBX_W = 40;

  function Row({ r, selected, active, onToggle, onOpen }) {
    let tint = "";
    if (r.action === "delete") tint = "tint-del";
    else if (r.action === "manual") tint = "tint-manual";
    const done = r.status !== "pending";
    return (
      <tr className={[selected ? "sel" : "", active ? "active" : "", tint, done ? "done" : ""].join(" ")}
        onClick={() => onOpen(r.id)}>
        <td className="td-cbx"><Checkbox on={selected} onClick={() => onToggle(r.id)} /></td>
        <td>
          <div className="path-cell" title={r.originalPath}>
            <span className="fico"><Icon name={r.icon} size={14} /></span>
            <span className="path-txt">{r.originalPath}</span>
          </div>
        </td>
        <td>
          {r.renamed ? (
            <div className="name-diff">
              <span className="name-old">{r.originalName}</span>
              <span className="name-new">{r.proposedName}</span>
            </div>
          ) : <span className="name-plain">{r.proposedName}</span>}
        </td>
        <td><span className="dest-cell" title={r.destination}>{r.destination}</span></td>
        <td><CategoryPill cat={r.category} /></td>
        <td><Confidence value={r.confidence} /></td>
        <td style={{ textAlign: "center" }}><Tier t={r.tier} /></td>
        <td><ActionBadge action={r.action} /></td>
        <td><StatusBadge status={r.status} /></td>
      </tr>
    );
  }

  function Table({ rows, selectedSet, activeId, sort, setSort, onToggle, onOpen, headState, onHeadToggle }) {
    const [widths, setWidths] = useState(() => Object.fromEntries(COLS.map((c) => [c.id, c.w])));
    const drag = useRef(null);

    const onGripDown = useCallback((e, col) => {
      e.preventDefault();
      e.stopPropagation();
      drag.current = { id: col.id, min: col.min, startX: e.clientX, startW: widths[col.id] };
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      const move = (ev) => {
        const d = drag.current;
        if (!d) return;
        const next = Math.max(d.min, d.startW + (ev.clientX - d.startX));
        setWidths((w) => (w[d.id] === next ? w : { ...w, [d.id]: next }));
      };
      const up = () => {
        drag.current = null;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        window.removeEventListener("mousemove", move);
        window.removeEventListener("mouseup", up);
      };
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", up);
    }, [widths]);

    const total = CBX_W + COLS.reduce((s, c) => s + widths[c.id], 0);

    return (
      <table className="tbl" style={{ width: total, tableLayout: "fixed" }}>
        <colgroup>
          <col style={{ width: CBX_W }} />
          {COLS.map((c) => <col key={c.id} style={{ width: widths[c.id] }} />)}
        </colgroup>
        <thead>
          <tr>
            <th className="td-cbx">
              <Checkbox on={headState === "all"} indeterminate={headState === "some"} onClick={onHeadToggle} />
            </th>
            {COLS.map((c) => {
              const activeSort = sort.col === c.id;
              return (
                <th key={c.id} className="sortable" style={c.align ? { textAlign: c.align } : null}
                  onClick={() => setSort((s) => ({ col: c.id, dir: s.col === c.id && s.dir === "asc" ? "desc" : "asc" }))}>
                  <span className="th-inner" style={c.align === "center" ? { justifyContent: "center" } : null}>
                    {c.label}
                    <span className={"sort-ind " + (activeSort ? "" : "dim")}>
                      <Icon name={activeSort && sort.dir === "asc" ? "arrow-up" : "arrow-down"} size={12} sw={2.2} />
                    </span>
                  </span>
                  <span className="col-grip" title="Drag to resize" onMouseDown={(e) => onGripDown(e, c)}
                    onClick={(e) => e.stopPropagation()} />
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <Row key={r.id} r={r} selected={selectedSet.has(r.id)} active={activeId === r.id}
              onToggle={onToggle} onOpen={onOpen} />
          ))}
        </tbody>
      </table>
    );
  }

  window.FileTable = Table;
})();
