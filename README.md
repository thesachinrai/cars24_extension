# Vehicle Listing Data Collector (Chrome Extension)

A **Manifest V3 Chrome Extension** built to demonstrate background service worker architecture, cursor-based REST API pagination (`searchAfter`), real-time UI state synchronization, and automated export pipelines to CSV, JSON, and Google Sheets.

---

## Features

- **Manifest V3 Service Worker Architecture:** Runs asynchronous API fetching and data normalization in the background (`background.js`), allowing you to close the popup or browse other tabs while a job runs.
- **Cursor-Based Pagination:** Uses composite `searchAfter` cursor pagination (`[score, id]`) with configurable rate-limiting delays to iterate through paginated REST endpoints cleanly without offset drift.
- **Deduplication & Normalization:** Keys collected items by unique vehicle ID using a `Map` to prevent duplicate rows across pages or regions, normalizing nested JSON fields into flat, export-ready schemas.
- **Real-Time Progress UI:** Uses `chrome.storage.local` and `chrome.storage.onChanged` listeners to push live vehicle counts and run status updates directly to `popup.js`.
- **DOM Fallback Crawler:** Includes a content script (`content.js`) with viewport-aware scrolling, lazy-load handling, and visual card highlighting for standard DOM-based extraction when needed.
- **Dual-Mode Export Pipeline:**
  - One-click **CSV** and **JSON** downloads via the Chrome Downloads API.
  - **Google Sheets Sync** supporting both **Apps Script Webhooks** (zero OAuth setup required) and **Google OAuth 2.0** (Sheets API v4) with batch appending and duplicate tracking.

---

## Project Structure

```text
├── manifest.json       # MV3 configuration, permissions, and host permissions
├── background.js       # Service worker: API crawler, pagination, CSV/JSON export
├── content.js          # Content script: DOM extraction fallback & card highlighting
├── sheets.js           # Google Sheets integration (Apps Script webhook & OAuth 2.0)
├── popup.html          # Extension popup UI layout
├── popup.css           # Extension popup styling
├── popup.js            # Popup controls, settings, and live storage listeners
└── icons/              # Extension icons (16px, 48px, 128px)
```

---

## Installation (Developer Mode)

1. Clone or download this repository:
   ```bash
   git clone https://github.com/thesachinrai/<your-repo-name>.git
   ```
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked** and select the cloned project folder.
5. Pin the **Vehicle Listing Data Collector** extension to your toolbar for easy access.

---

## Usage

### 1. Background API Collection
1. Open the extension popup.
2. Click **Start Crawl** to begin the background service worker.
3. The live counter updates automatically as each page is fetched and normalized. You can safely close the popup while it runs.
4. Once finished (or stopped), click **Export CSV** or **Export JSON** to save the collected dataset locally.

### 2. Google Sheets Integration (Optional)

#### Option A: Apps Script Webhook (Recommended)
1. Create a new Google Sheet via [sheets.new](https://sheets.new).
2. Go to **Extensions → Apps Script**, add your `doPost(e)` handler, and deploy it as a **Web App** (accessible to *Anyone*).
3. Paste the **Web App URL** and **Google Sheet URL** into the extension's Google Sheets section and click **Connect Sheet via Apps Script**.

#### Option B: Google OAuth 2.0 (Advanced)
1. Create an OAuth 2.0 Client ID (Chrome Extension type) in the Google Cloud Console with the **Google Sheets API** enabled.
2. Replace the placeholder `client_id` inside `manifest.json` with your real Client ID.
3. Reload the extension and use the **Advanced: OAuth connect** panel in the popup.

---

## Tech Stack

- **Core:** JavaScript (ES6+), HTML5, CSS3
- **Platform:** Chrome Extensions API (**Manifest V3**)
- **APIs Used:** REST APIs (Cursor Pagination), Chrome Storage API, Chrome Downloads API, Chrome Scripting & Tabs API, Google Sheets API v4, Google Apps Script Webhooks

---

## Educational Disclaimer

This project is intended strictly for **educational and portfolio purposes** to showcase Manifest V3 extension engineering, asynchronous JavaScript patterns, cursor-based pagination, and cloud spreadsheet synchronization. Always respect the Terms of Service and rate limits of any website or API you interact with.

---

## License

This project is licensed under the MIT License.