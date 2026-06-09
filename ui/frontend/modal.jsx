// modal.jsx — delete confirmation dialog + toast
(function () {
  const { Icon } = window;

  function DeleteModal({ files, onCancel, onConfirm }) {
    const n = files.length;
    const shown = files.slice(0, 5);
    const more = n - shown.length;
    return (
      <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
        <div className="modal" role="dialog" aria-modal="true">
          <div className="modal-head">
            <div className="modal-ico"><Icon name="alert" size={20} /></div>
            <div className="modal-title">Confirm Deletion</div>
          </div>
          <div className="modal-body">
            You are marking <b>{n.toLocaleString()} file{n === 1 ? "" : "s"}</b> as confirmed delete candidates.
            These will be permanently deleted when you run the delete script. <b>This cannot be undone.</b>
            <div className="del-list">
              {shown.map((f) => (
                <div className="del-item" key={f.id}>
                  <span className="di"><Icon name="trash" size={12} /></span>
                  <span className="dpath" title={f.originalPath}>{f.originalPath}</span>
                </div>
              ))}
              {more > 0 && <div className="del-more">…and {more.toLocaleString()} more file{more === 1 ? "" : "s"}</div>}
            </div>
          </div>
          <div className="modal-foot">
            <button className="modal-btn modal-cancel" onClick={onCancel}>Cancel</button>
            <button className="modal-btn modal-confirm" onClick={onConfirm} autoFocus>
              <Icon name="trash" size={14} style={{ marginRight: 6, verticalAlign: "-2px" }} />Confirm Delete
            </button>
          </div>
        </div>
      </div>
    );
  }

  function Toast({ toast }) {
    if (!toast) return null;
    return (
      <div className="toast-wrap">
        <div className={"toast " + toast.kind}>
          <span className="ti"><Icon name={toast.kind === "ok" ? "check-circle" : "alert"} size={15} /></span>
          {toast.msg}
        </div>
      </div>
    );
  }

  Object.assign(window, { DeleteModal, Toast });
})();
