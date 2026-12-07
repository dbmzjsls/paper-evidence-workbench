const state = {
  activeDocumentId: null,
  activeTab: "screen",
  screenReport: null,
  screenView: "list",
  selectedScreenDocumentId: null,
  queryResult: null,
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
  screenForm: document.querySelector("#screenForm"),
  topicInput: document.querySelector("#topicInput"),
  limitInput: document.querySelector("#limitInput"),
  includeKeywords: document.querySelector("#includeKeywords"),
  excludeKeywords: document.querySelector("#excludeKeywords"),
  screenBtn: document.querySelector("#screenBtn"),
  queryBtn: document.querySelector("#queryBtn"),
  screenResults: document.querySelector("#screenResults"),
  screenStatus: document.querySelector("#screenStatus"),
  screenSummary: document.querySelector("#screenSummary"),
  screenViews: document.querySelector("#screenViews"),
  screenViewButtons: document.querySelectorAll("[data-screen-view]"),
  screenItems: document.querySelector("#screenItems"),
  answerResults: document.querySelector("#answerResults"),
  queryMode: document.querySelector("#queryMode"),
  queryStatus: document.querySelector("#queryStatus"),
  queryResult: document.querySelector("#queryResult"),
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
    if (els.queryResult.contains(trigger)) {
      showTab("answer");
      const hits = trigger.closest("details");
      if (hits) hits.open = true;
    } else if (els.screenItems.contains(trigger)) {
      showTab("screen");
    }
    const replacement = [...els.documentList.querySelectorAll(".doc-item")]
      .find((button) => button.dataset.documentId === trigger?.dataset.documentId);
    (trigger?.isConnected ? trigger : replacement || els.refreshBtn).focus();
  }
  state.detailTrigger = null;
}

async function showDocument(trigger, source) {
  const documentId = source?.document_id ?? trigger.dataset.documentId;
  selectDocument(documentId);
  els.detailHint.textContent = source ? sourceLocation(source) || "Source excerpt" : "Loading paper…";
  els.detailContent.innerHTML = source ? renderSourceExcerpt(source, "Opening source…") : "";
  els.detailContent.scrollTop = 0;
  openDetail(trigger);
  const request = new AbortController();
  state.detailRequest = request;
  try {
    const detail = await api(`/documents/${encodeURIComponent(documentId)}`, { signal: request.signal });
    if (!request.signal.aborted) renderDocument(detail, source);
  } catch (error) {
    if (request.signal.aborted) return;
    if (source) {
      els.detailContent.querySelector("[role=status]").textContent = `Unable to open source. ${error.message}`;
    } else {
      els.detailHint.textContent = `Could not open the paper. ${error.message}`;
    }
  }
}

function renderDocument(detail, source) {
  const doc = detail.document;
  els.detailHint.textContent = source ? sourceLocation({ ...source, filename: doc.filename }) : doc.filename;
  const elements = detail.elements || [];
  const chunk = source && detail.chunks?.find((chunk) => chunk.chunk_id === source.chunk_id);
  const elementIds = new Set(source?.element_ids?.length ? source.element_ids : chunk?.element_ids);
  let matches = elements.filter((element) => elementIds.has(element.element_id));
  if (source?.page != null && !matches.length) {
    matches = elements.filter((element) => element.page_idx === source.page - 1);
  }
  const highlighted = new Set(matches.map((element) => element.element_id));
  const start = matches.length ? Math.max(0, elements.indexOf(matches[0]) - 2) : 0;
  const end = matches.length ? elements.indexOf(matches.at(-1)) + 3 : 80;
  els.detailContent.innerHTML = `
    ${source ? renderSourceExcerpt({ ...source, title: source.title || doc.title }) : ""}
    <section class="evidence-block">
      <h3>${escapeHtml(doc.title)}</h3>
      <p>${escapeHtml(doc.filename)} · ${escapeHtml(doc.file_type)} · ${escapeHtml(doc.parser)}</p>
      <p>${detail.stats.elements} elements · ${detail.stats.chunks} chunks · ${detail.stats.assets} assets</p>
      ${source && !matches.length ? "<p>Source location is unavailable in the loaded text.</p>" : ""}
    </section>
    ${elements.slice(start, end)
      .map((element) => {
        const url = assetUrl(element.asset_path);
        return `
          <section class="element-row${highlighted.has(element.element_id) ? " source-element" : ""}">
            <div class="screen-meta">
              <span class="pill medium">${escapeHtml(element.type)}</span>
              <span>${element.page_idx == null ? "" : `page ${element.page_idx + 1}`}</span>
            </div>
            <p class="quote">${escapeHtml(element.text || element.caption || element.latex || element.html || "")}</p>
            ${url ? `<img class="asset-preview" src="${escapeHtml(url)}" alt="extracted asset" />` : ""}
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

function parseKeywords(value) {
  return value.split(/[,，、]/).map((keyword) => keyword.trim()).filter(Boolean);
}

async function runScreen(event) {
  event.preventDefault();
  if (els.screenBtn.disabled) return;
  const topic = els.topicInput.value.trim();
  showTab("screen");
  if (!topic) {
    els.screenStatus.classList.add("screen-error");
    els.screenStatus.textContent = "Enter a research topic.";
    els.topicInput.focus();
    return;
  }
  const conditions = {
    topic,
    limit: els.limitInput.valueAsNumber,
    include_keywords: parseKeywords(els.includeKeywords.value),
    exclude_keywords: parseKeywords(els.excludeKeywords.value),
  };
  setBusy(els.screenBtn, true, "Screening...");
  els.screenStatus.classList.remove("screen-error");
  els.screenStatus.textContent = "Screening papers…";
  try {
    const report = await api("/screen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(conditions),
    });
    state.screenReport = report;
    const selected = report.items.find((item) => item.document_id === state.selectedScreenDocumentId);
    state.selectedScreenDocumentId = selected?.document_id ?? null;
    const showingEvidence = !els.detailPanel.hidden && els.detailContent.querySelector("#screenEvidence");
    els.screenSummary.innerHTML = `
      <section class="screen-conditions">
        <h3>${escapeHtml(conditions.topic)}</h3>
        <p>${report.items.length} papers returned · Maximum ${conditions.limit}</p>
        ${conditions.include_keywords.length ? `<p>Included keywords: ${escapeHtml(conditions.include_keywords.join(", "))}</p>` : ""}
        ${conditions.exclude_keywords.length ? `<p>Excluded keywords: ${escapeHtml(conditions.exclude_keywords.join(", "))}</p>` : ""}
      </section>
      ${renderExecutionStatus(report)}
    `;
    els.screenSummary.classList.remove("hidden");
    els.screenStatus.textContent = "";
    renderScreen();
    if (showingEvidence && selected) showScreenEvidence(selected);
  } catch (error) {
    const previous = state.screenReport ? " Showing the last successful report." : "";
    els.screenStatus.classList.add("screen-error");
    els.screenStatus.textContent = `Screening failed. ${error.message}${previous}`;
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
        <span>Requested: ${escapeHtml(result.retrieval_mode_requested)} · Actual path: ${escapeHtml(result.retrieval_mode_used)}</span>
      </div>
      ${result.degradation_reason.map((reason) => `<p>${escapeHtml(reason.message)}</p>`).join("")}
    </section>
  `;
}

function renderScreen() {
  const { items } = state.screenReport;
  const detailPaperId = state.detailTrigger?.hasAttribute("data-screen-paper")
    ? state.detailTrigger.dataset.documentId : null;
  els.screenViews.classList.toggle("hidden", !items.length);
  if (!items.length) {
    if (detailPaperId) closeDetail();
    els.screenItems.innerHTML = `<p class="screen-item">No matching evidence found.</p>`;
    return;
  }
  els.screenViewButtons.forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.screenView === state.screenView);
  });
  els.screenItems.innerHTML = state.screenView === "comparison"
    ? renderComparison(items)
    : `<ul class="screen-paper-list">
        ${items.map((item) => `
          <li class="screen-item">
            <h3>${renderPaperButton(item)}</h3>
            <p>${escapeHtml(item.filename)}</p>
            <div class="screen-meta">
              <span class="ranking-score">Ranking score <strong>${item.relevance_score}</strong></span>
              <span class="pill medium">${escapeHtml(item.decision)}</span>
            </div>
            <p><strong>Contribution</strong> ${escapeHtml(item.core_contribution)}</p>
          </li>
        `).join("")}
      </ul>`;
  const paperButtons = [...els.screenItems.querySelectorAll("[data-screen-paper]")];
  if (detailPaperId) {
    const trigger = paperButtons.find((button) => button.dataset.documentId === detailPaperId);
    if (trigger) state.detailTrigger = trigger;
    else closeDetail();
  }
  paperButtons.forEach((button, index) => {
    button.addEventListener("click", () => {
      const item = items[index];
      state.selectedScreenDocumentId = item.document_id;
      updateScreenSelection();
      selectDocument(null);
      showScreenEvidence(item);
      openDetail(button);
    });
  });
  updateScreenSelection();
}

function renderPaperButton(item) {
  return `<button type="button" class="screen-paper" data-screen-paper data-document-id="${escapeHtml(item.document_id)}">
    ${escapeHtml(item.title)}
  </button>`;
}

function updateScreenSelection() {
  els.screenItems.querySelectorAll("[data-screen-paper]").forEach((button) => {
    const selected = button.dataset.documentId === state.selectedScreenDocumentId;
    button.setAttribute("aria-pressed", selected);
    button.closest("li, tr").classList.toggle("selected", selected);
  });
}

function renderComparison(items) {
  return `
    <div class="comparison-scroll" role="region" aria-label="Paper comparison" tabindex="0">
      <table class="comparison-table">
        <thead><tr>
          <th scope="col">Paper</th>
          <th scope="col">Methods and data</th>
          <th scope="col">Findings</th>
          <th scope="col">Limitations</th>
        </tr></thead>
        <tbody>
          ${items.map((item) => `
            <tr>
              <th scope="row">${renderPaperButton(item)}</th>
              <td>${renderComparisonText(item.methods_data, "No methods or data described in the retrieved evidence.")}</td>
              <td>${renderComparisonText(item.main_findings, "No findings described in the retrieved evidence.")}</td>
              <td>${renderComparisonText(item.limitations, "No limitations described in the retrieved evidence.")}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderComparisonText(value, placeholder) {
  const content = (value || "").trim();
  if (!content) return `<p class="comparison-missing">${placeholder}</p>`;
  const characters = Array.from(content);
  if (characters.length <= 90) return `<p>${escapeHtml(content)}</p>`;
  const preview = characters.slice(0, 90).join("").trimEnd();
  return `
    <details class="comparison-text">
      <summary>
        <span class="comparison-preview">${escapeHtml(preview)}…</span>
        <span class="comparison-more">Show more</span>
        <span class="comparison-less">Show less</span>
      </summary>
      <p>${escapeHtml(content)}</p>
    </details>
  `;
}

function showScreenEvidence(item) {
  els.detailHint.textContent = item.filename;
  els.detailContent.innerHTML = `
    <section id="screenEvidence" class="evidence-block">
      <h3>${escapeHtml(item.title)}</h3>
      <button type="button" class="ghost" id="openScreenPaper">Open paper</button>
      <h3>Paper citations</h3>
      ${item.citations?.length
        ? `<div class="evidence-links">${item.citations.map((citation) => renderCitationButton(citation, `${citation.citation_id} · ${citation.evidence_type}`)).join("")}</div>`
        : "<p>No citations in this report for this paper.</p>"}
      ${item.research_ideas?.length ? `
        <details>
          <summary>Research ideas</summary>
          ${item.research_ideas.map((idea) => `<p>${escapeHtml(idea)}</p>`).join("")}
        </details>
      ` : ""}
    </section>
  `;
  els.detailContent.scrollTop = 0;
  const evidence = els.detailContent.querySelector("#screenEvidence");
  evidence.querySelector("#openScreenPaper").addEventListener("click", () => {
    showDocument(state.detailTrigger);
  });
  bindCitationButtons(evidence, (citation) => showDocument(state.detailTrigger, citation));
}

function renderCitationButton(citation, label) {
  return `<button type="button" class="cite-btn" data-citation='${escapeHtml(JSON.stringify(citation))}'>${escapeHtml(label)}</button>`;
}

async function runQuery() {
  if (els.queryBtn.disabled) return;
  const question = els.topicInput.value.trim();
  showTab("answer");
  if (!question) {
    els.queryStatus.classList.add("query-error");
    els.queryStatus.textContent = "Enter a question.";
    els.topicInput.focus();
    return;
  }
  setBusy(els.queryBtn, true, "Asking...");
  els.queryStatus.classList.remove("query-error");
  els.queryStatus.textContent = "Searching corpus…";
  try {
    state.queryResult = await api("/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, mode: els.queryMode.value }),
    });
    if (els.queryResult.contains(state.detailTrigger)) closeDetail();
    renderQueryResult(state.queryResult);
    els.queryStatus.textContent = "";
  } catch (error) {
    const previous = state.queryResult ? " Showing the last successful answer." : "";
    els.queryStatus.classList.add("query-error");
    els.queryStatus.textContent = `Query failed. ${error.message}${previous}`;
  } finally {
    setBusy(els.queryBtn, false, "Ask corpus");
  }
}

function renderQueryResult(result) {
  const citations = result.citations || [];
  const contexts = result.contexts || [];
  const citationsById = new Map(citations.map((citation) => [`[${citation.citation_id}]`, citation]));
  const answer = (result.answer || "").split(/(\[C\d+\])/g).map((part) => {
    const citation = citationsById.get(part);
    return citation ? renderCitationButton(citation, part) : escapeHtml(part);
  }).join("");
  const hits = contexts.map((chunk) => {
    const citation = citations.find((citation) =>
      citation.document_id === chunk.document_id && citation.chunk_id === chunk.chunk_id
    );
    return {
      document_id: chunk.document_id,
      chunk_id: chunk.chunk_id,
      element_ids: chunk.element_ids,
      title: citation?.title || chunk.metadata?.title,
      filename: citation?.filename || chunk.metadata?.filename,
      section: chunk.section,
      page: chunk.page_start == null ? null : chunk.page_start + 1,
      quote: chunk.text,
      evidence_type: chunk.type,
      asset_path: chunk.metadata?.asset_path || citation?.asset_path,
    };
  });
  els.queryResult.innerHTML = `
    <h3 class="answer-question">${escapeHtml(result.question)}</h3>
    ${renderExecutionStatus(result)}
    <section class="answer-block">${answer}</section>
    ${hits.length ? `
      <details class="evidence-block query-hits">
        <summary>Retrieval hits (${hits.length})</summary>
        <ol>
          ${hits.map((hit, index) => `
            <li>
              <p>${escapeHtml(sourceLocation(hit) || hit.evidence_type)}</p>
              <p class="quote">${escapeHtml(hit.quote)}</p>
              <button type="button" class="cite-btn" data-query-hit="${index}"
                aria-label="Open source for hit ${index + 1}">Open source</button>
            </li>
          `).join("")}
        </ol>
      </details>
    ` : "<p>No retrieval hits.</p>"}
  `;
  bindCitationButtons(els.queryResult);
  els.queryResult.querySelectorAll("[data-query-hit]").forEach((button) => {
    button.addEventListener("click", () => showCitation(hits[Number(button.dataset.queryHit)], button));
  });
}

function bindCitationButtons(root, openCitation = showCitation) {
  root.querySelectorAll("[data-citation]").forEach((button) => {
    button.addEventListener("click", () => {
      const citation = JSON.parse(button.dataset.citation);
      openCitation(citation, button);
    });
  });
}

function sourceLocation(source) {
  return [source.filename, source.section, source.page == null ? "" : `page ${source.page}`]
    .filter(Boolean).join(" · ");
}

function showCitation(citation, trigger) {
  if (els.queryResult.contains(trigger)) {
    showDocument(trigger, citation);
    return;
  }
  selectDocument(null);
  els.detailHint.textContent = sourceLocation(citation) || "Source excerpt";
  els.detailContent.innerHTML = renderSourceExcerpt(citation);
  els.detailContent.scrollTop = 0;
  openDetail(trigger);
}

function renderSourceExcerpt(source, status) {
  const url = assetUrl(source.asset_path);
  return `
    <section class="evidence-block">
      <div class="screen-meta">
        ${source.citation_id ? `<span class="pill strong">${escapeHtml(source.citation_id)}</span>` : ""}
        <span class="pill medium">${escapeHtml(source.evidence_type)}</span>
      </div>
      <h3>${escapeHtml(source.title || "Source excerpt")}</h3>
      <p class="quote">${escapeHtml(source.quote)}</p>
      ${url ? `<img class="asset-preview" src="${escapeHtml(url)}" alt="evidence asset" />` : ""}
      ${status ? `<p role="status">${escapeHtml(status)}</p>` : ""}
    </section>
  `;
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
els.screenForm.addEventListener("submit", runScreen);
els.screenViewButtons.forEach((button) => {
  button.addEventListener("click", () => {
    if (state.screenView === button.dataset.screenView) return;
    state.screenView = button.dataset.screenView;
    renderScreen();
  });
});
els.queryBtn.addEventListener("click", runQuery);
els.tabs.forEach((tab) => tab.addEventListener("click", () => showTab(tab.dataset.tab)));

refreshAll();
