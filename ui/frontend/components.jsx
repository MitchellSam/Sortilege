// components.jsx — shared atoms (badges, pills, bars, checkbox)
(function () {
  const { Icon } = window;

  const CAT = {
    financial: "var(--cat-financial)", documents: "var(--cat-documents)",
    photos: "var(--cat-photos)", media: "var(--cat-media)",
    code: "var(--cat-code)", misc: "var(--cat-misc)"
  };
  window.CAT_COLOR = CAT;

  function Checkbox({ on, indeterminate, onClick }) {
    return (
      <button className={"cbx " + (indeterminate ? "indet" : on ? "on" : "")}
      onClick={(e) => {e.stopPropagation();onClick && onClick(e);}}
      aria-pressed={!!on}>
        {indeterminate ? <Icon name="x" size={11} sw={3} style={{ transform: "rotate(45deg)" }} /> :
        on ? <Icon name="check" size={11} sw={3} /> : null}
      </button>);

  }

  function CategoryPill({ cat }) {
    const c = CAT[cat] || "var(--muted)";
    return (
      <span className="pill" style={{ background: `color-mix(in srgb, ${c} 14%, transparent)`, color: c }}>
        <span className="pdot" style={{ background: c }} />{cat}
      </span>);

  }

  function ActionBadge({ action }) {
    if (action === "delete") return <span className="badge badge-delete"><Icon name="trash" size={11} />Delete</span>;
    if (action === "manual") return <span className="badge badge-manual"><Icon name="alert" size={11} />Manual</span>;
    return <span className="badge badge-move"><Icon name="move" size={11} />Move</span>;
  }

  function StatusBadge({ status }) {
    if (status === "approved") return <span className="badge badge-approved"><Icon name="check" size={11} sw={2.4} />Approved</span>;
    if (status === "rejected") return <span className="badge badge-rejected"><Icon name="x" size={11} sw={2.4} />Rejected</span>;
    return <span className="badge badge-pending">Pending</span>;
  }

  const TIER_COLOR = { 1: "var(--success)", 2: "var(--cat-code)", 3: "var(--warning)", 4: "var(--cat-photos)" };
  function Tier({ t }) {
    const c = TIER_COLOR[t] || "var(--muted)";
    return (
      <span className="tier" title={"Tier " + t}
        style={{ color: c, background: `color-mix(in srgb, ${c} 14%, transparent)`, borderColor: `color-mix(in srgb, ${c} 30%, transparent)` }}>
        {t}
      </span>);

  }

  function Confidence({ value }) {
    const cls = value >= 80 ? "conf-hi" : value >= 60 ? "conf-mid" : "conf-lo";
    return (
      <div className={"conf " + cls}>
        <div className="conf-bar"><div className="conf-fill" style={{ width: value + "%" }} /></div>
        <span className="conf-num">{value}%</span>
      </div>);

  }

  Object.assign(window, { Checkbox, CategoryPill, ActionBadge, StatusBadge, Tier, Confidence });
})();