/**
 * Service worker — export, persistence, detail fetching, Google Sheets sync.
 * UPGRADED: Pan-India Background API Crawler with Auto-CSV Export & LIVE UI COUNT
 */

importScripts("sheets.js");

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const handlers = {
    EXPORT_JSON: () => exportData("json"),
    EXPORT_CSV: () => exportData("csv"),
    FETCH_DETAIL: () => fetchDetailPage(msg.url, msg.delayMs),
    SHEETS_STATUS: () => getSheetsStatus(),
    SHEETS_CONNECT: () => connectGoogleAccount(),
    SHEETS_DISCONNECT: () => disconnectGoogleAccount(),
    SHEETS_CREATE: () => createSpreadsheet(),
    SHEETS_LINK: () => linkSpreadsheet(msg.url),
    SHEETS_CONNECT_WEBHOOK: () => connectViaWebhook(msg.webhookUrl, msg.sheetUrl),
    SHEETS_OAUTH_STATUS: () => getOAuthSetupStatus(),
    SHEETS_APPEND_VEHICLE: () => appendVehicleToSheet(msg.vehicle),
    SHEETS_SYNC_ALL: () => syncAllVehiclesToSheet(),
    SHEETS_SET_AUTO_SYNC: () => chrome.storage.local.set({ sheetsAutoSync: msg.enabled }).then(() => ({ ok: true })),
    
    // FIRE AND FORGET CRAWL
    START_BACKGROUND_CRAWL: async () => {
      runBackgroundApiCrawl().catch(err => console.error("[Background] Fatal crawl error:", err));
      return { ok: true, status: "started" };
    },
  };

  const handler = handlers[msg.type];
  if (handler) {
    handler()
      .then(sendResponse)
      .catch((err) => {
        console.error(`[Background] Error handling ${msg.type}:`, err);
        sendResponse({ ok: false, error: err.message });
      });
    return true; 
  }
});

// ─── NEW PAN-INDIA API CRAWLER ────────────────────────────────────────────────

async function runBackgroundApiCrawl() {
  console.log("[Background] Starting Pan-India API Crawl...");
  let allVehicles = [];
  
  try {
    // Reset the live counter to 0 when starting
    await chrome.storage.local.set({ crawlRunning: true, crawlCount: 0 });

    const homeRes = await fetch("https://www.cars24.com/");
    const homeHtml = await homeRes.text();
    
    const matches = [...homeHtml.matchAll(/"cityId"\s*:\s*(\d+)/g)];
    let cityIds = [...new Set(matches.map(m => m[1]))];

    if (cityIds.length === 0) {
      cityIds = [2, 5, 134, 2378, 4709, 2423, 3686, 5732, 777, 1692, 2920, 7323, 666, 62, 6];
    }

    for (const cityId of cityIds) {
      let hasMore = true;
      let searchAfterCursor = null; 
      
      const API_URL = "https://car-catalog-gateway-in.c24.tech/listing/v1/buy-used-car";

      while (hasMore) {
        try {
          const payload = {
            cityId: String(cityId),
            filterVersion: 4,
            searchFilter: [],
            size: 20, 
            sort: "bestmatch"
          };

          if (searchAfterCursor) {
            payload.searchAfter = searchAfterCursor;
          }

          const response = await fetch(API_URL, {
            method: "POST",
            headers: { 
              "Accept": "application/json",
              "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
          });

          if (!response.ok) {
            break; 
          }

          const json = await response.json();
          const cars = json?.content || json?.data?.content || []; 

          if (cars.length === 0) {
            hasMore = false; 
            break;
          }

          for (const car of cars) {
            allVehicles.push({
              vehicleId: car.appointmentId || car.carId,
              title: `${car.year} ${car.make} ${car.model}`,
              make: car.make,
              model: car.model,
              variant: car.variant,
              year: car.year,
              mileage: car.odometer?.display || null, 
              fuel: car.fuelType,
              transmission: car.transmissionType?.display || null,
              rto: car.cityRto || null,
              price: car.listingPrice ? `₹${car.listingPrice.toLocaleString('en-IN')}` : null,
              originalPrice: car.originalPrice ? `₹${car.originalPrice.toLocaleString('en-IN')}` : null,
              imageUrl: car.listingImage?.uri || car.detailImage?.uri || car.mainImage || car.imagePath || null, 
              location: `City ID: ${cityId}`,
              source: "background_api",
              scrapedAt: new Date().toISOString()
            });
          }

          // LIVE UI UPDATE: Update the storage counter after every page so the popup sees it!
          await chrome.storage.local.set({ crawlCount: allVehicles.length });

          searchAfterCursor = json?.searchAfter || json?.data?.searchAfter || json?.meta?.searchAfter || null;

          if (!searchAfterCursor && cars.length > 0) {
            const lastCar = cars[cars.length - 1];
            searchAfterCursor = lastCar?.sort || lastCar?.sortValues || null;
          }

          if (!searchAfterCursor && cars.length > 0) {
            const lastCar = cars[cars.length - 1];
            const sortScore = lastCar?.score || null;
            const sortId = lastCar?.appointmentId || lastCar?.carId || null;

            if (sortScore && sortId) {
              searchAfterCursor = [sortScore, String(sortId)];
            }
          }

          if (!searchAfterCursor) {
             hasMore = false;
          }

          await new Promise(resolve => setTimeout(resolve, 600)); 

        } catch (error) {
          console.error(`[Background] Fetch error for city ${cityId}:`, error);
          break; 
        }
      }
    }

    console.log(`[Background] Crawl complete. Found ${allVehicles.length} vehicles.`);
    
    // Save final data to storage
    await chrome.storage.local.set({ 
      crawlVehicles: allVehicles,
      crawlRunning: false 
    });

    if (allVehicles.length > 0) {
      await exportData("csv");
    }
    
    return allVehicles.length;

  } catch (globalError) {
    await chrome.storage.local.set({ crawlRunning: false });
    throw globalError;
  }
}

// ─── ORIGINAL HELPER FUNCTIONS (UNCHANGED) ────────────────────────────────────

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function waitForTabComplete(tabId, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(check);
      reject(new Error("Detail page load timed out"));
    }, timeoutMs);

    const check = (id, info) => {
      if (id === tabId && info.status === "complete") {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(check);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(check);
    chrome.tabs.get(tabId).then((tab) => {
      if (tab.status === "complete") {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(check);
        resolve();
      }
    }).catch((err) => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(check);
      reject(err);
    });
  });
}

async function fetchDetailPage(url, delayMs = 2500) {
  let tabId = null;
  try {
    const tab = await chrome.tabs.create({ url, active: false });
    tabId = tab.id;
    await waitForTabComplete(tabId, 30000);
    await sleep(Math.min(delayMs, 10000));
    const [result] = await chrome.scripting.executeScript({ target: { tabId }, func: parseDetailPageInTab });
    if (!result?.result) return { ok: false, error: "Could not parse detail page" };
    return { ok: true, data: result.result };
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    if (tabId != null) {
      try { await chrome.tabs.remove(tabId); } catch (_) {}
    }
  }
}

function parseDetailPageInTab() {
  const VEHICLE_ID_RE = /-(\d{8,})\/?$/;
  const url = window.location.href.split("?")[0];
  const idMatch = url.match(VEHICLE_ID_RE);
  if (!idMatch) return null;
  const h1 = document.querySelector("h1");
  const title = h1?.innerText?.trim() || document.title.split("|")[0].trim();
  const yearMatch = title.match(/\b(19|20)\d{2}\b/);
  const specs = {};
  document.querySelectorAll("li, span, [class*='spec'], [class*='detail']").forEach((el) => {
    const t = el.innerText?.trim();
    if (!t || t.length > 80) return;
    if (/^\d[\d,]*\s*km$/i.test(t)) specs.mileage = t;
    if (/^(Petrol|Diesel|CNG|Electric|Hybrid)$/i.test(t)) specs.fuel = t;
    if (/^(Manual|Automatic|Auto|AMT|CVT|DCT)$/i.test(t)) specs.transmission = t;
    if (/^[A-Z]{2}-\d{1,2}[A-Z]?$/.test(t)) specs.rto = t;
    if (/^\d{1,2}(st|nd|rd|th)\s+Owner$/i.test(t)) specs.owners = t;
  });
  const priceEl = document.querySelector("[class*='price'], [class*='Price']");
  const price = priceEl?.innerText?.trim() || null;
  const images = [...document.querySelectorAll("img[src*='media.cars24.com'], img[src*='cars24']")].map((img) => img.src).filter((src, i, arr) => arr.indexOf(src) === i).slice(0, 10);
  return { vehicleId: idMatch[1], detailUrl: url, title, year: yearMatch ? parseInt(yearMatch[0], 10) : null, mileage: specs.mileage || null, fuel: specs.fuel || null, transmission: specs.transmission || null, rto: specs.rto || null, owners: specs.owners || null, price, images, detailScrapedAt: new Date().toISOString(), source: "detail" };
}

function toDownloadDataUrl(content, mimeType) {
  const bytes = new TextEncoder().encode(content);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `data:${mimeType};base64,${btoa(binary)}`;
}

async function exportData(format) {
  const { crawlVehicles = [] } = await chrome.storage.local.get("crawlVehicles");
  if (crawlVehicles.length === 0) return { ok: false, error: "No vehicles collected yet." };
  let content, mimeType, filename;
  if (format === "csv") {
    content = vehiclesToCsv(crawlVehicles);
    mimeType = "text/csv;charset=utf-8";
    filename = `cars24-vehicles-${dateStamp()}.csv`;
  } else {
    content = JSON.stringify(crawlVehicles, null, 2);
    mimeType = "application/json;charset=utf-8";
    filename = `cars24-vehicles-${dateStamp()}.json`;
  }
  const url = toDownloadDataUrl(content, mimeType);
  const downloadId = await chrome.downloads.download({ url, filename, saveAs: true });
  return { ok: true, count: crawlVehicles.length, filename, downloadId };
}

function dateStamp() { return new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-"); }

function vehiclesToCsv(vehicles) {
  const fields = ["vehicleId", "title", "make", "model", "variant", "year", "detailUrl", "price", "originalPrice", "emi", "mileage", "fuel", "transmission", "rto", "owners", "location", "badge", "imageUrl", "scrapedAt", "detailScrapedAt", "source", "fetchError"];
  const escape = (val) => {
    const str = val == null ? "" : String(val);
    if (str.includes(",") || str.includes('"') || str.includes("\n")) return `"${str.replace(/"/g, '""')}"`;
    return str;
  };
  const header = fields.join(",");
  const rows = vehicles.map((v) => fields.map((f) => escape(v[f])).join(","));
  return [header, ...rows].join("\n");
}