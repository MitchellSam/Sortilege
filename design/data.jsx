// data.jsx — mock proposal dataset + helpers (window.DATA)
(function () {
  // ---- placeholder "photo" generator (SVG landscapes; stand-ins for real images) ----
  function landscape(seed, dim) {
    const palettes = [
      ["#1e3a5f", "#2d6e8e", "#5aa9b8", "#e8c07d", "#f4d9a0"], // hawaii teal/sand
      ["#2b1f3a", "#4a3a6b", "#7b6ca8", "#d98a78", "#f0b59a"], // sunset
      ["#16302b", "#27513f", "#4e8c6a", "#a9c97e", "#dfe8b0"], // forest
    ];
    const p = palettes[seed % palettes.length];
    const dark = dim ? 0.82 : 1;
    return (
      `data:image/svg+xml;utf8,` + encodeURIComponent(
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
      )
    );
  }
  window.__landscape = landscape;

  const tax = (orig, name, dest, cat, sub, conf, tier, action, status, extra) => ({
    originalPath: orig, proposedName: name,
    destination: dest, category: cat, subcategory: sub,
    confidence: conf, tier, action, status: status || "pending",
    ...extra,
  });

  // ---- 15+ hero scenarios ----
  let hero = [
    tax("C:\\Users\\Mitchell\\Downloads\\scan_004.pdf", "2023_federal_tax_return.pdf",
      "financial/taxes/2023", "financial", "taxes", 96, 4, "move", "pending",
      { renamed: true, renameMode: "generate", size: "2.4 MB", type: "PDF", created: "2024-04-12", modified: "2024-04-15",
        notes: "Tier 4 vision pass read IRS Form 1040 header and tax year 2023. Noise-only source name → generated from classification signals." }),

    tax("C:\\Users\\Mitchell\\Documents\\resume_FINAL.docx", "mitchell_sam_resume_2023_a3f2.docx",
      "documents/career/resumes", "documents", "resumes", 88, 3, "move", "pending",
      { renamed: true, renameMode: "normalize", collision: true, size: "48 KB", type: "DOCX", created: "2023-09-01", modified: "2024-02-18",
        nearDupeGroup: "resume", notes: "Latest of a near-dupe group of 3 resume revisions (cosine 0.82). Name collision resolved with stable 4-char content-hash suffix a3f2." }),
    tax("C:\\Users\\Mitchell\\Desktop\\resume (2).docx", "mitchell_sam_resume_v2.docx",
      "documents/career/resumes", "documents", "resumes", 71, 3, "move", "pending",
      { renamed: true, renameMode: "normalize", size: "46 KB", type: "DOCX", created: "2023-06-20", modified: "2023-11-04",
        nearDupeGroup: "resume", notes: "Older revision in resume near-dupe group. Retained but flagged for review." }),
    tax("C:\\Users\\Mitchell\\OneDrive\\old\\resume_old.docx", "mitchell_sam_resume_v1.docx",
      "documents/career/resumes", "documents", "resumes", 58, 4, "manual", "pending",
      { renamed: true, renameMode: "normalize", size: "44 KB", type: "DOCX", created: "2022-12-11", modified: "2023-01-30",
        nearDupeGroup: "resume", manual: true, notes: "Oldest resume; confidence 0.58 < Tier 4 threshold 0.70. Routed to misc/unsorted — needs human decision." }),

    tax("C:\\Users\\Mitchell\\Pictures\\Camera\\IMG_2048.JPG", "hawaii_2018_08_IMG_2048.jpg",
      "photos/family/vacations/hawaii_2018", "photos", "family", 94, 2, "move", "pending",
      { renamed: true, renameMode: "generate", size: "5.1 MB", type: "JPG", created: "2018-07-22", modified: "2018-07-22",
        isImage: true, imgSeed: 0, gps: "21.2839° N, 157.8350° W",
        dupeOf: "IMG_2049.JPG", dupeType: "source", dupeImgSeed: 0, dupeSize: "5.0 MB", matchPct: 97,
        notes: "Tier 2 EXIF: GPS reverse-geocodes to Honolulu, HI; capture date 2018-08. Camera prefix applied. pHash found a near-identical source frame (IMG_2049) captured 2s later." }),

    tax("C:\\Users\\Mitchell\\Downloads\\wallpaper_4k_mountains.jpg", "mountain_wallpaper_3840x2160.jpg",
      "photos/downloaded/wallpapers", "photos", "downloaded", 67, 3, "move", "pending",
      { renamed: true, renameMode: "normalize", size: "1.8 MB", type: "JPG", created: "2024-01-03", modified: "2024-01-03",
        isImage: true, imgSeed: 2,
        notes: "No EXIF camera data; resolution token + filename suggest a downloaded desktop wallpaper, not a personal photo." }),

    tax("D:\\Backups\\2022\\invoices\\invoice_acme_0042.pdf", "invoice_acme_0042.pdf",
      "_duplicates", "financial", "invoices", 99, 1, "delete", "pending",
      { renameMode: "keep", size: "180 KB", type: "PDF", created: "2022-03-10", modified: "2022-03-10",
        dupeOf: "invoice_acme_0042.pdf", dupeType: "source", exact: true, hash: "sha256:9f2c…a71b",
        notes: "Byte-identical (matching SHA-256) to a copy in this batch under financial/invoices. Canonical = shortest move path. Safe delete candidate." }),
    tax("E:\\OldDrive\\backup_copy\\invoices\\invoice_acme_0042.pdf", "invoice_acme_0042.pdf",
      "_duplicates", "financial", "invoices", 99, 1, "delete", "pending",
      { renameMode: "keep", size: "180 KB", type: "PDF", created: "2022-03-10", modified: "2022-03-10",
        dupeOf: "invoice_acme_0042.pdf", dupeType: "destination", exact: true, hash: "sha256:9f2c…a71b",
        notes: "Tier 1 hash already present in E:\\organized\\ from a prior batch (destination_existing). Marked duplicate_of_destination without entering the cascade." }),

    tax("F:\\Media\\rips\\Interstellar.2014.1080p.mkv", "interstellar_2014.mkv",
      "media/movies", "media", "movies", 91, 2, "move", "pending",
      { renamed: true, renameMode: "normalize", size: "8.7 GB", type: "MKV", created: "2021-11-19", modified: "2021-11-19",
        notes: "Rules engine match on title + year token. Filename near-dupe check kept the 1080p file as canonical over a 720p copy." }),

    tax("C:\\Users\\Mitchell\\dev\\portfolio-site", "portfolio-site/",
      "_duplicates", "code", "projects", 84, 2, "delete", "pending",
      { renameMode: "keep", size: "312 MB", type: "FOLDER", created: "2023-05-02", modified: "2024-05-30",
        githubBacked: true, repo: "github.com/MitchellSam/portfolio-site",
        notes: "Project root detected (package.json + .git). Remote origin is github.com/MitchellSam/. git status clean, no unpushed commits → local copy flagged as delete candidate." }),

    tax("C:\\Users\\Mitchell\\Downloads\\misc\\untitled_3.dat", "untitled_3.dat",
      "misc/unsorted", "misc", "unsorted", 41, 4, "manual", "pending",
      { renameMode: "generate", size: "12 KB", type: "DAT", created: "2024-09-14", modified: "2024-09-14",
        manual: true, notes: "Unknown binary, no recognizable signature. Confidence 0.41 < 0.70 after Tier 4 → routed to misc/unsorted for manual review. Name could not be generated." }),

    tax("C:\\Users\\Mitchell\\Downloads\\node-v20.11.0-x64.msi", "node-v20.11.0-x64.msi",
      "review/executables", "misc", "executables", 79, 2, "manual", "pending",
      { renameMode: "keep", size: "27 MB", type: "MSI", created: "2024-02-01", modified: "2024-02-01",
        manual: true, notes: "Executable installer (.msi). Shallow rules-engine pass only; installers are never auto-moved → held in review/executables." }),

    tax("C:\\Users\\Mitchell\\Desktop\\Photoshop.lnk", "Photoshop.lnk",
      "review/shortcuts", "misc", "shortcuts", 100, 2, "manual", "pending",
      { renameMode: "keep", size: "2 KB", type: "LNK", created: "2023-08-19", modified: "2023-08-19",
        manual: true, lnkTarget: "C:\\Program Files\\Adobe\\Adobe Photoshop 2024\\Photoshop.exe",
        notes: "Windows shortcut — not followed, not hashed as its target. Target path extracted via LnkParse3 and logged so you can verify it is handled elsewhere." }),

    tax("C:\\Users\\Mitchell\\Downloads\\export_log.txt", "export_log.txt",
      "review/empty_files", "misc", "empty_files", 0, 1, "manual", "pending",
      { renameMode: "keep", size: "0 bytes", type: "TXT", created: "2024-07-02", modified: "2024-07-02",
        manual: true, emptyFile: true,
        notes: "0-byte file. Auto-skipped the cascade and routed to review/empty_files." }),

    tax("C:\\Users\\Mitchell\\Downloads\\project_assets.zip", "project_assets_2024.zip",
      "documents/archives", "documents", "archives", 64, 3, "move", "pending",
      { renamed: true, renameMode: "normalize", size: "144 MB", type: "ZIP", created: "2024-06-08", modified: "2024-06-08",
        notes: "Shallow archive listing only (no extraction). Medium confidence from filename + listing; escalated no further." }),

    tax("C:\\Users\\Mitchell\\Pictures\\screenshots\\Screenshot 2024-08-01 142233.png", "screenshot_2024_08_01.png",
      "photos/screenshots", "photos", "screenshots", 82, 2, "move", "pending",
      { renamed: true, renameMode: "normalize", size: "640 KB", type: "PNG", created: "2024-08-01", modified: "2024-08-01",
        notes: "Windows screenshot naming pattern detected; normalized to snake_case and routed to photos/screenshots." }),
  ];

  // ---- procedural fill to give the table real density ----
  const firsts = ["report", "draft", "notes", "budget", "photo", "clip", "export", "summary", "contract",
    "receipt", "logo", "track", "presentation", "dataset", "backup", "memo", "scan", "render"];
  const exts = [
    ["pdf", "documents", "general", "file-text", "move"],
    ["docx", "documents", "general", "file-text", "move"],
    ["jpg", "photos", "general", "image", "move"],
    ["png", "photos", "screenshots", "image", "move"],
    ["mp4", "media", "clips", "film", "move"],
    ["mp3", "media", "music", "film", "move"],
    ["xlsx", "financial", "spreadsheets", "file-text", "move"],
    ["zip", "documents", "archives", "archive", "move"],
    ["py", "code", "scripts", "code", "move"],
    ["dat", "misc", "unsorted", "file", "manual"],
  ];
  const srcDirs = ["C:\\Users\\Mitchell\\Downloads", "C:\\Users\\Mitchell\\Documents",
    "C:\\Users\\Mitchell\\Desktop", "D:\\Backups\\2023", "E:\\OldDrive\\misc"];
  function rnd(s) { return ((Math.sin(s * 99.7) + 1) / 2); }
  for (let i = 0; i < 120; i++) {
    const e = exts[Math.floor(rnd(i + 3) * exts.length) % exts.length];
    const base = firsts[Math.floor(rnd(i + 9) * firsts.length) % firsts.length];
    const dir = srcDirs[Math.floor(rnd(i + 1) * srcDirs.length) % srcDirs.length];
    const conf = Math.floor(38 + rnd(i + 5) * 60);
    const r = rnd(i + 7);
    let action = e[4], status = "pending";
    if (conf < 60) action = "manual";
    if (r > 0.9) action = "delete";
    if (r < 0.18) status = "approved";
    else if (r > 0.93) status = "rejected";
    const renamed = rnd(i + 2) > 0.45;
    const num = 1000 + i;
    const tierGuess = Math.min(4, 1 + Math.floor((100 - conf) / 22));
    hero.push(tax(
      `${dir}\\${base}_${num}.${e[0]}`,
      renamed ? `${base}_${e[1]}_${num}.${e[0]}` : `${base}_${num}.${e[0]}`,
      action === "delete" ? "_duplicates" : `${e[1]}/${e[2]}`,
      e[1], e[2], conf, tierGuess, action, status,
      { renamed, renameMode: renamed ? "normalize" : "keep",
        size: `${(rnd(i + 4) * 40 + 0.1).toFixed(1)} MB`, type: e[0].toUpperCase(),
        created: "2024-0" + (1 + (i % 9)) + "-1" + (i % 9), modified: "2024-0" + (1 + (i % 9)) + "-2" + (i % 7),
        manual: action === "manual", _ico: e[3],
        dupeOf: action === "delete" ? `${base}_${num}.${e[0]}` : undefined,
        dupeType: action === "delete" ? (r > 0.95 ? "destination" : "source") : undefined,
        exact: action === "delete",
        notes: "Auto-classified by tier " + tierGuess + " heuristics. Confidence " + conf + "%." }));
  }

  // finalize ids + icon mapping
  const iconForType = { PDF: "file-text", DOCX: "file-text", DOC: "file-text", TXT: "file-text",
    JPG: "image", JPEG: "image", PNG: "image", GIF: "image",
    MKV: "film", MP4: "film", MOV: "film", MP3: "film", WAV: "film",
    ZIP: "archive", RAR: "archive", "7Z": "archive",
    PY: "code", JS: "code", TS: "code", FOLDER: "folder",
    MSI: "package", EXE: "package", LNK: "git", DAT: "file", XLSX: "file-text" };
  hero.forEach((r, i) => {
    r.id = "f" + (i + 1);
    const parts = r.originalPath.replace(/\\$/, "").split("\\");
    r.originalName = parts[parts.length - 1];
    r.icon = r._ico || iconForType[r.type] || "file";
    r.needsAttention = r.action === "delete" || r.manual || r.confidence < 60
      || ["executables", "shortcuts", "empty_files", "unsorted"].includes(r.subcategory);
  });

  window.DATA = {
    rows: hero,
    user: "Mitchell",
    outputDrive: "E:\\organized",
    scannedTotal: 42318,
    scannedSize: "69 GB",
    recoverable: "11.3 GB",
    apiCost: 7.82,
    apiCostCeiling: 10.0,
    manifests: [
      { id: "a3f2c1", run: "Run 3", ts: "2026-06-07 09:14", files: 1247, note: "Desktop · Downloads · Documents" },
      { id: "7b9e44", run: "Run 2", ts: "2026-05-30 21:02", files: 980, note: "Downloads re-scan" },
      { id: "1c0da8", run: "Run 1", ts: "2026-05-22 18:40", files: 38110, note: "Initial full scan" },
    ],
    categories: [
      { key: "financial", label: "financial", color: "var(--cat-financial)", icon: "dollar",
        children: [["taxes", 312], ["invoices", 1840], ["spreadsheets", 604], ["statements", 922]] },
      { key: "documents", label: "documents", color: "var(--cat-documents)", icon: "file-text",
        children: [["career", 88], ["archives", 410], ["legal", 56], ["general", 3120]] },
      { key: "photos", label: "photos", color: "var(--cat-photos)", icon: "image",
        children: [["family", 6240], ["screenshots", 2104], ["downloaded", 880], ["wallpapers", 142]] },
      { key: "media", label: "media", color: "var(--cat-media)", icon: "film",
        children: [["movies", 214], ["music", 5820], ["clips", 1190]] },
      { key: "code", label: "code", color: "var(--cat-code)", icon: "code",
        children: [["projects", 92], ["scripts", 640], ["snippets", 1450]] },
      { key: "misc", label: "misc", color: "var(--cat-misc)", icon: "box",
        children: [["unsorted", 2870], ["executables", 64], ["shortcuts", 38], ["empty_files", 12]] },
    ],
    sources: [
      { path: "C:\\Users\\Mitchell\\Desktop", on: true },
      { path: "C:\\Users\\Mitchell\\Downloads", on: true },
      { path: "C:\\Users\\Mitchell\\Documents", on: true },
      { path: "E:\\OldDrive", on: false },
    ],
  };
})();
