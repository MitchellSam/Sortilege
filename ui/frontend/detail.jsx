// detail.jsx — right slide-in panel with image-comparison hero
(function () {
  const { Icon, CategoryPill, ActionBadge, StatusBadge, Tier, Confidence } = window;

  function KV({ k, v, path }) {
    return (
      <div className="kv">
        <span className="kv-k">{k}</span>
        <span className={"kv-v " + (path ? "path" : "")}>{v}</span>
      </div>
    );
  }

  function ImageCompare({ r }) {
    const orig = window.__landscape(r.imgSeed, false);
    const dupe = window.__landscape(r.dupeImgSeed != null ? r.dupeImgSeed : r.imgSeed, true);
    return (
      <div className="dt-block">
        <div className="dt-block-title"><Icon name="copy" size={12} />Visual Comparison
          <span className="badge" style={{ marginLeft: "auto", background: "var(--warning-dim)", color: "#fbbf24" }}>of source · pHash</span>
        </div>
        <div className="img-compare">
          <div className="img-card">
            <div className="img-tag orig"><span className="tree-dot" style={{ background: "var(--accent-bright)" }} />Original</div>
            <div className="img-frame orig">
              <img className="ph-img" src={orig} alt="original" />
              <span className="img-badge">keep</span>
            </div>
            <div className="img-fname" title={r.originalName}>{r.originalName}</div>
            <div className="img-fsize">{r.size}</div>
          </div>
          <div className="img-card">
            <div className="img-tag dupe"><span className="tree-dot" style={{ background: "#fb7185" }} />Duplicate</div>
            <div className="img-frame dupe">
              <img className="ph-img" src={dupe} alt="duplicate" />
              <span className="img-badge">candidate</span>
            </div>
            <div className="img-fname" title={r.dupeOf}>{r.dupeOf}</div>
            <div className="img-fsize">{r.dupeSize || r.size}</div>
          </div>
        </div>
        {r.matchPct && (
          <div className="match-meter">
            <span className="mlabel">Similarity</span>
            <div className="match-bar"><div style={{ width: r.matchPct + "%" }} /></div>
            <span className="match-pct">{r.matchPct}%</span>
          </div>
        )}
      </div>
    );
  }

  const RENAME_LABEL = { keep: "Keep name", normalize: "Normalized", generate: "Generated" };
  function RenameChip({ mode }) {
    if (!mode) return null;
    const c = mode === "generate" ? "var(--cat-photos)" : mode === "normalize" ? "var(--accent-bright)" : "var(--muted)";
    return (
      <span className="pill" style={{ background: `color-mix(in srgb, ${c} 14%, transparent)`, color: c }}>
        <Icon name="terminal" size={11} />{RENAME_LABEL[mode]}
      </span>
    );
  }
  function fullDest(r) {
    if (r.action === "delete") return null;
    return "E:\\organized\\" + r.destination.replace(/\//g, "\\") + "\\";
  }

  function DetailPanel({ r, onClose, onApprove, onReject }) {
    if (!r) return null;
    const decided = r.status !== "pending";
    const dest = fullDest(r);
    return (
      <aside className="detail">
        <div className="dt-head">
          <div className="dt-fileico" style={{ color: window.CAT_COLOR[r.category] }}>
            <Icon name={r.icon} size={18} />
          </div>
          <div className="dt-htext">
            <div className="dt-name">{r.proposedName}</div>
            <div className="dt-meta">{r.type} · {r.size}</div>
          </div>
          <button className="dt-close" onClick={onClose} title="Close (Esc)"><Icon name="x" size={16} /></button>
        </div>

        <div className="dt-scroll">
          {r.isImage && r.dupeOf && <ImageCompare r={r} />}

          <div className="dt-block">
            <div className="dt-block-title"><Icon name="file" size={12} />File Info</div>
            <KV k="Original path" v={r.originalPath} />
            <KV k="Size" v={r.size} />
            <KV k="Type" v={r.type} />
            <KV k="Created" v={r.created} />
            <KV k="Modified" v={r.modified} />
            <KV k="Tier used" v={<Tier t={r.tier} />} />
            {r.gps && <KV k="GPS (EXIF)" v={r.gps} />}
            {r.hash && <KV k="Hash" v={r.hash} />}
          </div>

          <div className="dt-block">
            <div className="dt-block-title"><Icon name="move" size={12} />Proposed Action</div>
            <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
              <ActionBadge action={r.action} />
              <CategoryPill cat={r.category} />
              <RenameChip mode={r.renameMode} />
              <StatusBadge status={r.status} />
            </div>
            {dest
              ? <KV k="Destination" v={dest} path />
              : <KV k="Destination" v={<span style={{ color: "#fb7185" }}>delete candidate — not moved</span>} />}
            <KV k="Proposed name" v={r.proposedName} />
            {r.collision && <KV k="Collision" v={<span style={{ color: "var(--warning)" }}>resolved · hash suffix</span>} />}
            {!r.emptyFile && r.confidence > 0 ? (
              <div className="kv"><span className="kv-k">Confidence</span>
                <span style={{ width: 120 }}><Confidence value={r.confidence} /></span></div>
            ) : (
              <KV k="Confidence" v={<span style={{ color: "var(--muted)" }}>n/a · {r.emptyFile ? "0-byte" : "rules"}</span>} />
            )}
            <div className="notes">
              <span className="nlabel">AI notes — </span>{r.notes}
            </div>
          </div>

          {r.dupeOf && !r.isImage && (
            <div className="dt-block">
              <div className="dt-block-title"><Icon name="copy" size={12} />Duplicate
                <span className="badge" style={{ marginLeft: "auto", background: r.dupeType === "destination" ? "var(--accent-dim)" : "var(--warning-dim)", color: r.dupeType === "destination" ? "var(--accent-bright)" : "#fbbf24" }}>
                  {r.dupeType === "destination" ? "of destination" : "of source"}
                </span>
              </div>
              <div className="dup-callout">
                <span className="dico"><Icon name="copy" size={18} /></span>
                <div className="dup-text">
                  {r.exact ? "Exact duplicate of " : "Duplicate of "}<a>{r.dupeOf}</a>.
                  {r.dupeType === "destination"
                    ? " Already present in E:\\organized\\ from a prior batch."
                    : " Another copy in this batch was kept as canonical."}
                </div>
              </div>
            </div>
          )}

          {r.lnkTarget && (
            <div className="dt-block">
              <div className="dt-block-title"><Icon name="git" size={12} />Shortcut Target</div>
              <div className="notes">Not followed or hashed. Extracted target:
                <div style={{ marginTop: 6, color: "var(--accent-bright)", wordBreak: "break-all" }}>{r.lnkTarget}</div>
              </div>
            </div>
          )}

          {r.githubBacked && (
            <div className="dt-block">
              <div className="dt-block-title"><Icon name="git" size={12} />Backup Status</div>
              <div className="dup-callout" style={{ background: "var(--success-dim)", borderColor: "rgba(34,197,94,0.25)" }}>
                <span className="dico" style={{ color: "#4ade80" }}><Icon name="git" size={18} /></span>
                <div className="dup-text">Fully pushed to <a style={{ color: "#86efac" }}>{r.repo}</a>. Local copy is reproducible.</div>
              </div>
            </div>
          )}

          {r.nearDupeGroup && (
            <div className="dt-block">
              <div className="dt-block-title"><Icon name="layers" size={12} />Near-duplicate Group</div>
              <div className="notes">Part of a group of similar files (<b style={{ color: "var(--text)" }}>{r.nearDupeGroup}</b>). The pipeline kept the most recent revision and flagged older ones.</div>
            </div>
          )}
        </div>

        <div className="dt-actions">
          {decided ? (
            <div className="dt-decided">
              {r.status === "approved"
                ? <><Icon name="check-circle" size={15} style={{ color: "var(--success)" }} />Approved</>
                : <><Icon name="x" size={15} style={{ color: "var(--danger)" }} />Rejected</>}
              <button className="dt-undo" onClick={() => onReject(r.id, true)}>Reset</button>
            </div>
          ) : (
            <>
              <button className="dt-btn dt-reject" onClick={() => onReject(r.id)}>
                <Icon name="x" size={16} sw={2.2} />Reject
              </button>
              <button className="dt-btn dt-approve" onClick={() => onApprove(r.id)}>
                <Icon name="check" size={16} sw={2.4} />Approve
              </button>
            </>
          )}
        </div>
      </aside>
    );
  }

  window.DetailPanel = DetailPanel;
})();
