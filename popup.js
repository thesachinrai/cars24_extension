const $ = (id) => document.getElementById(id);

// Bind all elements to match your popup.html
const els = {
  status: $("status"),
  vehicleCount: $("vehicleCount"),
  scrollCount: $("scrollCount"),
  progressFill: $("progressFill"),
  statusMessage: $("statusMessage"),
  startBtn: $("startBtn"),
  pauseBtn: $("pauseBtn"),
  stopBtn: $("stopBtn"),
  extractBtn: $("extractBtn"),
  exportJsonBtn: $("exportJsonBtn"),
  exportCsvBtn: $("exportCsvBtn"),
  visitDetails: $("visitDetails"),
  scrollDelayMin: $("scrollDelayMin"),
  scrollDelayMax: $("scrollDelayMax"),
  detailDelayMin: $("detailDelayMin"),
  detailDelayMax: $("detailDelayMax"),
  maxScrolls: $("maxScrolls"),
  fastModeHint: $("fastModeHint"),
  sheetsStatusText: $("sheetsStatusText"),
  sheetsSetup: $("sheetsSetup"),
  webhookUrl: $("webhookUrl"),
  connectWebhookBtn: $("connectWebhookBtn"),
  connectGoogleBtn: $("connectGoogleBtn"),
  sheetsActions: $("sheetsActions"),
  createSheetBtn: $("createSheetBtn"),
  sheetUrl: $("sheetUrl"),
  linkSheetBtn: $("linkSheetBtn"),
  oauthHint: $("oauthHint"),
  extensionId: $("extensionId"),
  sheetsAutoSync: $("sheetsAutoSync"),
  openSheetLink: $("openSheetLink"),
  syncAllBtn: $("syncAllBtn"),
  disconnectGoogleBtn: $("disconnectGoogleBtn"),
};

// Helper to communicate with background.js safely
async function sendToBackground(message) {
  try {
    const response = await chrome.runtime.sendMessage(message);
    if (chrome.runtime.lastError) {
      return { ok: false, error: chrome.runtime.lastError.message };
    }
    return response;
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function setRunningUI(running) {
  els.startBtn.disabled = running;
  els.pauseBtn.disabled = true; // Not used in background mode
  els.stopBtn.disabled = !running;
  els.status.textContent = running ? "Running" : "Idle";
  
  if (running) {
    els.progressFill.style.width = "50%";
    els.progressFill.style.transition = "width 100s linear";
  } else {
    els.progressFill.style.width = "100%";
    els.progressFill.style.transition = "width 0.5s ease";
  }
}

function setStatusMessage(msg) {
  els.statusMessage.textContent = msg;
}

// ─── Initialization ──────────────────────────────────────────────────────────

async function refreshState() {
  setStatusMessage("Ready to run Pan-India Background Crawl. You can browse other tabs.");

  // Fetch the new crawlCount as well
  const stored = await chrome.storage.local.get([
    "crawlVehicles",
    "crawlRunning",
    "crawlCount"
  ]);

  if (stored.crawlCount !== undefined) {
    els.vehicleCount.textContent = stored.crawlCount;
  } else if (stored.crawlVehicles) {
    els.vehicleCount.textContent = stored.crawlVehicles.length;
  }

  if (stored.crawlRunning) {
    setRunningUI(true);
    setStatusMessage("Background crawl is currently running...");
  }

  refreshSheetsStatus();
}

// ─── Core Controls ───────────────────────────────────────────────────────────

els.startBtn.addEventListener("click", async () => {
  setRunningUI(true);
  setStatusMessage("Running Pan-India Background Crawl... You can safely close this popup.");
  await chrome.storage.local.set({ crawlRunning: true, crawlCount: 0 });
  els.vehicleCount.textContent = "0"; // Instantly reset UI to 0

  const res = await sendToBackground({ type: "START_BACKGROUND_CRAWL" });
  
  if (!res?.ok) {
    setRunningUI(false);
    await chrome.storage.local.set({ crawlRunning: false });
    setStatusMessage(`Failed to start crawl: ${res?.error || "Unknown Error"}`);
  }
});

els.stopBtn.addEventListener("click", async () => {
  setRunningUI(false);
  await chrome.storage.local.set({ crawlRunning: false });
  setStatusMessage("Crawl stopped (UI reset).");
});

els.extractBtn.addEventListener("click", () => {
  setStatusMessage("Manual extract is disabled in Background API mode.");
});

// ─── LIVE UI LISTENER ────────────────────────────────────────────────────────
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === "local") {
    
    // Live update the number as the background script runs
    if (changes.crawlCount) {
      els.vehicleCount.textContent = changes.crawlCount.newValue;
    }

    // When the script completely finishes
    if (changes.crawlRunning && changes.crawlRunning.newValue === false) {
      setRunningUI(false);
      chrome.storage.local.get("crawlVehicles", (data) => {
        const count = data.crawlVehicles ? data.crawlVehicles.length : 0;
        setStatusMessage(`Crawl Complete! CSV Downloading...`);
        els.vehicleCount.textContent = count;
      });
    }
  }
});

// ─── Exports ─────────────────────────────────────────────────────────────────

async function handleExport(type) {
  setStatusMessage("Preparing export…");
  const res = await sendToBackground({ type });
  if (res?.ok) {
    setStatusMessage(`Exported ${res.count} vehicles → ${res.filename}`);
  } else {
    setStatusMessage(res?.error || "Export failed — reload extension and try again.");
  }
}

els.exportJsonBtn.addEventListener("click", () => handleExport("EXPORT_JSON"));
els.exportCsvBtn.addEventListener("click", () => handleExport("EXPORT_CSV"));

// ─── Google Sheets UI ────────────────────────────────────────────────────────

function updateSheetsUI(status) {
  if (!status) return;

  if (status.extensionId) els.extensionId.textContent = status.extensionId;
  
  els.oauthHint.textContent = status.oauthConfigured
    ? "OAuth configured — you can use Google Account connect below."
    : "OAuth not configured — use Apps Script connect above instead.";

  if (status.connected) {
    const modeLabel = status.mode === "webhook" ? "Apps Script" : "OAuth";
    els.sheetsStatusText.textContent = `Connected (${modeLabel}) · ${status.syncedCount || 0} rows saved`;
    els.sheetsSetup.classList.add("hidden");
    els.sheetsActions.classList.remove("hidden");

    if (status.spreadsheetUrl) {
      els.openSheetLink.classList.remove("hidden");
      els.openSheetLink.href = status.spreadsheetUrl;
    } else {
      els.openSheetLink.classList.add("hidden");
    }

    if (status.webhookUrl) els.webhookUrl.value = status.webhookUrl;
    if (status.spreadsheetUrl) els.sheetUrl.value = status.spreadsheetUrl;
  } else {
    els.sheetsStatusText.textContent = "Connect a Google Sheet to auto-save crawled data";
    els.sheetsSetup.classList.remove("hidden");
    els.sheetsActions.classList.add("hidden");
    els.openSheetLink.classList.add("hidden");
  }

  els.sheetsAutoSync.checked = status.autoSync !== false;
}

async function refreshSheetsStatus() {
  const status = await sendToBackground({ type: "SHEETS_STATUS" });
  updateSheetsUI(status);
}

// ─── Google Sheets Listeners ─────────────────────────────────────────────────

els.connectWebhookBtn.addEventListener("click", async () => {
  const webhookUrl = els.webhookUrl.value.trim();
  const sheetUrl = els.sheetUrl.value.trim();
  if (!webhookUrl) return setStatusMessage("Paste your Apps Script Web App URL first.");
  
  setStatusMessage("Connecting to Google Sheet…");
  els.connectWebhookBtn.disabled = true;
  const res = await sendToBackground({ type: "SHEETS_CONNECT_WEBHOOK", webhookUrl, sheetUrl });
  els.connectWebhookBtn.disabled = false;
  
  if (res?.ok) {
    setStatusMessage("Sheet connected!");
    await refreshSheetsStatus();
  } else {
    setStatusMessage(res?.error || "Connect failed.");
  }
});

els.connectGoogleBtn.addEventListener("click", async () => {
  setStatusMessage("Connecting to Google…");
  const res = await sendToBackground({ type: "SHEETS_CONNECT" });
  if (res?.ok) {
    setStatusMessage("Google account connected! Now create or link a spreadsheet.");
    await refreshSheetsStatus();
  } else {
    setStatusMessage(res?.error || "Google connect failed.");
  }
});

els.createSheetBtn.addEventListener("click", async () => {
  setStatusMessage("Creating spreadsheet…");
  els.createSheetBtn.disabled = true;
  const res = await sendToBackground({ type: "SHEETS_CREATE" });
  els.createSheetBtn.disabled = false;
  if (res?.ok) {
    setStatusMessage("Spreadsheet created!");
    await refreshSheetsStatus();
  } else {
    setStatusMessage(res?.error || "Failed to create spreadsheet.");
  }
});

els.linkSheetBtn.addEventListener("click", async () => {
  const url = els.sheetUrl.value.trim();
  if (!url || !url.includes("spreadsheets")) return setStatusMessage("Paste a Google Sheet URL first.");
  
  setStatusMessage("Linking spreadsheet…");
  const res = await sendToBackground({ type: "SHEETS_LINK", url });
  if (res?.ok) {
    setStatusMessage("Sheet linked!");
    await refreshSheetsStatus();
  } else {
    setStatusMessage(res?.error || "Failed to link spreadsheet.");
  }
});

els.sheetsAutoSync.addEventListener("change", async () => {
  await sendToBackground({ type: "SHEETS_SET_AUTO_SYNC", enabled: els.sheetsAutoSync.checked });
});

els.syncAllBtn.addEventListener("click", async () => {
  setStatusMessage("Syncing all vehicles to sheet…");
  els.syncAllBtn.disabled = true;
  const res = await sendToBackground({ type: "SHEETS_SYNC_ALL" });
  els.syncAllBtn.disabled = false;
  if (res?.ok) {
    setStatusMessage(`Synced ${res.synced} new rows (${res.skipped} already in sheet).`);
    await refreshSheetsStatus();
  } else {
    setStatusMessage(res?.error || "Sync failed.");
  }
});

els.disconnectGoogleBtn.addEventListener("click", async () => {
  await sendToBackground({ type: "SHEETS_DISCONNECT" });
  setStatusMessage("Google account disconnected.");
  els.sheetUrl.value = "";
  await refreshSheetsStatus();
});

// Boot up
document.addEventListener("DOMContentLoaded", refreshState);