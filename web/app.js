const state = {
  activeDocumentId: null,
  activeTab: "screen",
  detailTrigger: null,
  detailRequest: null,
  libraryRequest: null,
  job: null,
};

const documentPageSize = 100;
const jobStatusLabels = {
  queued: "Queued",
  running: "Processing",
  completed: "Completed",
  partial: "Partially completed",
  failed: "Failed",
};

const els = {
  fileInput: document.querySelector("#fileInput"),
  uploadBtn: document.querySelector("#uploadBtn"),
  rebuildBtn: document.querySelector("#rebuildBtn"),
  refreshBtn: document.querySelector("#refreshBtn"),
  jobStatus: document.querySelector("#jobStatus"),
  retryJobBtn: document.querySelector("#retryJobBtn"),
  stats: document.querySelector("#stats"),
  libraryStatus: document.querySelector("#libraryStatus"),
  documentList: document.querySelector("#documentList"),
  libraryView: document.querySelector("#libraryView"),
  researchView: document.querySelector("#researchView"),
  viewButtons: document.querySelectorAll("[data-view]"),
  topicInput: document.querySelector("#topicInput"),
  limitInput: document.querySelector("#limitInput"),
  screenBtn: document.querySelector("#screenBtn"),
  queryBtn: document.querySelector("#queryBtn"),
  screenResults: document.querySelector("#screenResults"),
  answerResults: document.querySelector("#answerResults"),
  detailPanel: document.querySelector("#detailPanel"),
  detailTitle: document.querySelector("#detailTitle"),
  detailHint: document.querySelector("#detailHint"),
  detailContent: document.querySelector("#detailContent"),
  closeDetailBtn: document.querySelector("#closeDetailBtn"),
  tabs: document.querySelectorAll(".tabs [data-tab]"),
};

async function api(path, options = {}) {
  const response = await fetch(path, options);
  if (!response.ok) {
    const text = await response.text();
    let message = text;
    if (response.headers.get("content-type")?.includes("application/json")) {
      try {
        const { detail } = JSON.parse(text);
        if (typeof detail === "string") message = detail;
      } catch {
        // Keep the original response text if the error body is malformed.
      }
    }
    throw new Error(message || response.statusText || `HTTP ${response.status}`);
  }
  return response.json();
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function assetUrl(path) {
  if (!path) return "";
  const normalized = String(path).replaceAll("\\", "/");
  const marker = "/assets/";
  const index = normalized.lastIndexOf(marker);
  if (index >= 0) return `/assets/${normalized.slice(index + marker.length)}`;
  return "";
}

function setBusy(button, busy, label) {
  if (!button) return;
  button.disabled = busy;
  if (label) button.textContent = label;
}

async function refreshAll() {
  state.libraryRequest?.abort();
  const request = new AbortController();
  state.libraryRequest = request;
  setBusy(els.refreshBtn, true, "Refreshing…");
  try {
    const [stats, documents] = await Promise.all([
      api("/stats", { signal: request.signal }),
      loadDocuments(request.signal),
    ]);
    if (request.signal.aborted) return;
    renderStats(stats);
    renderDocuments(documents);
    els.libraryStatus.textContent = documents.length ? "" : "No papers indexed yet. Choose files to start your library.";
  } catch (error) {
    if (!request.signal.aborted) els.libraryStatus.textContent = `Could not refresh the library. ${error.message}`;
  } finally {
    if (state.libraryRequest === request) {
      state.libraryRequest = null;
      setBusy(els.refreshBtn, false, "Refresh library");
    }
  }
}

function renderStats(stats) {
  els.stats.innerHTML = [
    ["Papers", stats.document_count],
    ["Chunks", stats.chunk_count || 0],
    ["Assets", stats.asset_count || 0],
    ["Index MB", stats.index_size_mb || 0],
  ]
    .map(([label, value]) => `<div class="stat"><strong>${escapeHtml(value)}</strong><span>${label}</span></div>`)
    .join("");
}

async function loadDocuments(signal) {
  const documents = [];
  let offset = 0;
  for (;;) {
    const page = await api(`/documents?limit=${documentPageSize}&offset=${offset}`, { signal });
    documents.push(...page.documents);
    if (page.count < documentPageSize) return documents;
    offset += page.count;
  }
}

function renderDocuments(documents) {
  if (state.activeDocumentId && !documents.some((doc) => doc.document_id === state.activeDocumentId)) {
    closeDetail();
  }
  els.documentList.innerHTML = documents
    .map(
      (doc) => `
        <li>
          <button class="doc-item" type="button"
            data-document-id="${escapeHtml(doc.document_id)}"
            aria-pressed="${doc.document_id === state.activeDocumentId}">
            <strong>${escapeHtml(doc.title || doc.filename)}</strong>
            <span class="doc-type">${escapeHtml(doc.file_type.toUpperCase())}</span>
            <span class="doc-open">Open</span>
          </button>
        </li>
      `,
    )
    .join("");
}

function selectDocument(documentId) {
  state.activeDocumentId = documentId;
  els.documentList.querySelectorAll(".doc-item").forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.documentId === documentId);
  });
}

function openDetail(trigger) {
  state.detailRequest?.abort();
  state.detailTrigger = trigger;
  els.detailPanel.hidden = false;
  els.detailTitle.focus();
}

function closeDetail(restoreFocus = false) {
  state.detailRequest?.abort();
  state.detailRequest = null;
  selectDocument(null);
  els.detailPanel.hidden = true;
  if (restoreFocus) {
    const trigger = state.detailTrigger;
    const replacement = [...els.documentList.querySelectorAll(".doc-item")]
      .find((button) => button.dataset.documentId === trigger?.dataset.documentId);
    (trigger?.isConnected ? trigger : replacement || els.refreshBtn).focus();
  }
  state.detailTrigger = null;
}

async function showDocument(button) {
  const { documentId } = button.dataset;
  selectDocument(documentId);
  els.detailHint.textContent = "Loading paper…";
  els.detailContent.replaceChildren();
  openDetail(button);
  const request = new AbortController();
  state.detailRequest = request;
  try {
    const detail = await api(`/documents/${encodeURIComponent(documentId)}`, { signal: request.signal });
    if (!request.signal.aborted) renderDocument(detail);
  } catch (error) {
    if (!request.signal.aborted) els.detailHint.textContent = `Could not open the paper. ${error.message}`;
  }
}

function renderDocument(detail) {
  const doc = detail.document;
  els.detailHint.textContent = doc.filename;
  const elements = (detail.elements || []).slice(0, 80);
  els.detailContent.innerHTML = `
    <section class="evidence-block">
      <h3>${escapeHtml(doc.title)}</h3>
      <p>${escapeHtml(doc.filename)} · ${escapeHtml(doc.file_type)} · ${escapeHtml(doc.parser)}</p>
      <p>${detail.stats.elements} elements · ${detail.stats.chunks} chunks · ${detail.stats.assets} assets</p>
    </section>
    ${elements
      .map((element) => {
        const url = assetUrl(element.asset_path);
        return `
          <section class="element-row">
            <div class="screen-meta">
              <span class="pill medium">${escapeHtml(element.type)}</span>
              <span>${element.page_idx == null ? "" : `page ${element.page_idx + 1}`}</span>
            </div>
            <p class="quote">${escapeHtml(element.text || element.caption || element.latex || element.html || "")}</p>
            ${url ? `<img class="asset-preview" src="${url}" alt="extracted asset" />` : ""}
          </section>
        `;
      })
      .join("")}
  `;
}

async function upload() {
  const files = Array.from(els.fileInput.files || []);
  if (!files.length) {
    showJobStatus("Choose files first.");
    return;
  }
  const form = new FormData();
  files.forEach((file) => form.append("files", file));
  await submitJob("/documents/upload", "Import", form);
}

function showJobStatus(message) {
  els.jobStatus.hidden = false;
  els.jobStatus.textContent = message;
}

function setIngestionBusy(busy) {
  els.fileInput.disabled = busy;
  els.uploadBtn.disabled = busy;
  els.rebuildBtn.disabled = busy;
}

async function submitJob(path, name, body) {
  setIngestionBusy(true);
  showJobStatus(name === "Import" ? "Uploading files…" : "Submitting rebuild…");
  try {
    const result = await api(path, { method: "POST", body });
    state.job = { id: result.job_id, name };
    if (body) els.fileInput.value = "";
    showJobStatus(`${name} ${result.job_id} · Queued`);
    startPolling();
  } catch (error) {
    showJobStatus(`${name} could not start. ${error.message}`);
    setIngestionBusy(false);
  }
}

function startPolling() {
  const { id, name } = state.job;
  const label = `${name} ${id}`;
  let failures = 0;
  els.retryJobBtn.hidden = true;

  async function poll() {
    try {
      const job = await api(`/jobs/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(10000) });
      failures = 0;
      const files = job.total_files === 1 ? "file" : "files";
      showJobStatus(
        `${label} · ${jobStatusLabels[job.status] || job.status} · ${job.processed_files} processed, ${job.failed_files} failed · ${job.total_files} ${files}`,
      );
      if (["completed", "failed", "partial"].includes(job.status)) {
        state.job = null;
        setIngestionBusy(false);
        refreshAll();
        return;
      }
    } catch {
      failures += 1;
      if (failures >= 3) {
        showJobStatus(`${label} · Could not check job status. Retry to check this job again.`);
        els.retryJobBtn.hidden = false;
        return;
      }
    }
    setTimeout(poll, 1600);
  }

  poll();
}

async function runScreen() {
  const topic = els.topicInput.value.trim();
  if (!topic) return;
  setBusy(els.screenBtn, true, "Screening...");
  showTab("screen");
  try {
    const report = await api("/screen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topic,
        limit: Number(els.limitInput.value || 10),
      }),
    });
    renderScreen(report);
  } catch (error) {
    els.screenResults.innerHTML = `<section class="screen-item"><p>${escapeHtml(error.message)}</p></section>`;
  } finally {
    setBusy(els.screenBtn, false, "Screen papers");
  }
}

function renderExecutionStatus(result) {
  if (typeof result.retrieval_mode_requested !== "string" ||
      typeof result.retrieval_mode_used !== "string" ||
      !result.retrieval_mode_used || result.retrieval_mode_used === "unknown" ||
      typeof result.degraded !== "boolean" || !Array.isArray(result.degradation_reason)) return "";
  return `
    <section class="evidence-block">
      <div class="screen-meta">
        <span class="pill ${result.degraded ? "weak" : "strong"}">${result.degraded ? "Degraded" : "Normal"}</span>
        <span>Requested: ${escapeHtml(result.retrieval_mode_requested)} · Used: ${escapeHtml(result.retrieval_mode_used)}</span>
      </div>
      ${result.degradation_reason.map((reason) => `<p>${escapeHtml(reason.message)}</p>`).join("")}
    </section>
  `;
}

function renderScreen(report) {
  const items = report.items || [];
  const status = renderExecutionStatus(report);
  if (!items.length) {
    els.screenResults.innerHTML = `${status}<section class="screen-item"><p>No matching evidence found.</p></section>`;
    return;
  }
  els.screenResults.innerHTML = status + items
    .map((item, index) => {
      const strength = item.relevance_score >= 0.68 ? "strong" : item.relevance_score >= 0.38 ? "medium" : "weak";
      return `
        <article class="screen-item">
          <div>
            <h3>${index + 1}. ${escapeHtml(item.title)}</h3>
            <p>${escapeHtml(item.filename)}</p>
          </div>
          <div class="screen-meta">
            <span class="pill ${strength}">${Math.round(item.relevance_score * 100)}%</span>
            <span class="pill medium">${escapeHtml(item.decision)}</span>
          </div>
          <p><strong>Contribution:</strong> ${escapeHtml(item.core_contribution)}</p>
          <p><strong>Methods/Data:</strong> ${escapeHtml(item.methods_data)}</p>
          <p><strong>Findings:</strong> ${escapeHtml(item.main_findings)}</p>
          <p><strong>Limitations:</strong> ${escapeHtml(item.limitations)}</p>
          <p><strong>Ideas:</strong> ${escapeHtml((item.research_ideas || []).join(" "))}</p>
          <div class="evidence-links">
            ${(item.citations || [])
              .map(
                (citation) => `
                  <button class="cite-btn" data-citation='${escapeHtml(JSON.stringify(citation))}'>
                    ${escapeHtml(citation.citation_id)} · ${escapeHtml(citation.evidence_type)}
                  </button>
                `,
              )
              .join("")}
          </div>
        </article>
      `;
    })
    .join("");
  bindCitationButtons(els.screenResults);
}

async function runQuery() {
  const question = els.topicInput.value.trim();
  if (!question) return;
  setBusy(els.queryBtn, true, "Asking...");
  showTab("answer");
  try {
    const result = await api("/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
    els.answerResults.innerHTML = `
      ${renderExecutionStatus(result)}
      <section class="answer-block">${escapeHtml(result.answer || "")}</section>
      <section class="evidence-links">
        ${(result.citations || [])
          .map(
            (citation) => `
              <button class="cite-btn" data-citation='${escapeHtml(JSON.stringify(citation))}'>
                ${escapeHtml(citation.citation_id)} · ${escapeHtml(citation.evidence_type)}
              </button>
            `,
          )
          .join("")}
      </section>
    `;
    bindCitationButtons(els.answerResults);
  } catch (error) {
    els.answerResults.innerHTML = `<section class="answer-block">${escapeHtml(error.message)}</section>`;
  } finally {
    setBusy(els.queryBtn, false, "Ask corpus");
  }
}

function bindCitationButtons(root) {
  root.querySelectorAll(".cite-btn").forEach((button) => {
    button.addEventListener("click", () => {
      const citation = JSON.parse(button.dataset.citation);
      showCitation(citation, button);
    });
  });
}

function showCitation(citation, button) {
  const url = assetUrl(citation.asset_path);
  els.detailHint.textContent = `${citation.filename}${citation.page ? ` · page ${citation.page}` : ""}`;
  els.detailContent.innerHTML = `
    <section class="evidence-block">
      <div class="screen-meta">
        <span class="pill strong">${escapeHtml(citation.citation_id)}</span>
        <span class="pill medium">${escapeHtml(citation.evidence_type)}</span>
      </div>
      <h3>${escapeHtml(citation.title)}</h3>
      <p>${escapeHtml(citation.section || citation.filename || "")}</p>
      <p class="quote">${escapeHtml(citation.quote)}</p>
      ${url ? `<img class="asset-preview" src="${url}" alt="evidence asset" />` : ""}
    </section>
  `;
  openDetail(button);
}

function showTab(tabName) {
  state.activeTab = tabName;
  els.tabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.tab === tabName));
  els.screenResults.classList.toggle("hidden", tabName !== "screen");
  els.answerResults.classList.toggle("hidden", tabName !== "answer");
}

els.uploadBtn.addEventListener("click", upload);
els.rebuildBtn.addEventListener("click", () => submitJob("/documents/rebuild", "Rebuild"));
els.retryJobBtn.addEventListener("click", () => {
  showJobStatus(`${state.job.name} ${state.job.id} · Checking status…`);
  startPolling();
});
els.refreshBtn.addEventListener("click", refreshAll);
els.documentList.addEventListener("click", (event) => {
  const button = event.target.closest(".doc-item");
  if (button) showDocument(button);
});
els.closeDetailBtn.addEventListener("click", () => closeDetail(true));
els.viewButtons.forEach((button) => button.addEventListener("click", () => {
  if (button.getAttribute("aria-pressed") === "true") return;
  const library = button.dataset.view === "library";
  els.libraryView.hidden = !library;
  els.researchView.hidden = library;
  els.viewButtons.forEach((item) => item.setAttribute("aria-pressed", item === button));
  closeDetail();
}));
els.screenBtn.addEventListener("click", runScreen);
els.queryBtn.addEventListener("click", runQuery);
els.tabs.forEach((tab) => tab.addEventListener("click", () => showTab(tab.dataset.tab)));

refreshAll();
