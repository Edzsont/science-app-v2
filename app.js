(function () {
  const { utils, canvas: canvasEngine, pointEditor: pointEditorModule, calc: calcModule } = window.LabCore;
  const { t, translateOrFallback, parseNumericInput, renderMathTo } = utils;

  const canvas = document.getElementById("labCanvas");
  const ctx = canvas.getContext("2d");
  const topicNav = document.getElementById("topicNav");
  const topicTitle = document.getElementById("topicTitle");
  const topicCategoryBadge = document.getElementById("topicCategoryBadge");
  const topicDescription = document.getElementById("topicDescription");
  const genericFormulaDisplay = document.getElementById("genericFormulaDisplay");
  const formulaDisplay = document.getElementById("formulaDisplay");
  const liveValuesDisplay = document.getElementById("liveValuesDisplay");
  const slidersContainer = document.getElementById("slidersContainer");
  const resetParamsBtn = document.getElementById("resetParamsBtn");
  const addParamTabBtn = document.getElementById("addParamTabBtn");
  const paramTabsBar = document.getElementById("paramTabsBar");
  const overlayReadout = document.getElementById("canvasOverlayReadout");
  const canvasFormulaOverlay = document.getElementById("canvasFormulaOverlay");
  const canvasZoomControls = document.getElementById("canvasZoomControls");
  const zoomInBtn = document.getElementById("zoomInBtn");
  const zoomResetBtn = document.getElementById("zoomResetBtn");
  const zoomOutBtn = document.getElementById("zoomOutBtn");
  const simTransportControls = document.getElementById("simTransportControls");
  const simPlayBtn = document.getElementById("simPlayBtn");
  const simPauseBtn = document.getElementById("simPauseBtn");
  const simStopBtn = document.getElementById("simStopBtn");
  const simSpeedInput = document.getElementById("simSpeedInput");
  const simSpeedCustomWrap = simSpeedInput ? simSpeedInput.closest(".sim-speed-custom") : null;
  const simSpeedPresetBtns = Array.from(document.querySelectorAll(".sim-speed-btn"));
  const langSelect = document.getElementById("langSelect");
  const themeToggleBtn = document.getElementById("themeToggleBtn");
  const sidebarEl = document.getElementById("sidebar");
  const menuToggleBtn = document.getElementById("menuToggle");

  const STORAGE_KEY = "mathPhysicsLab.activeTopicId";
  const SIDEBAR_GROUPS_KEY = "mathPhysicsLab.sidebarGroups";
  const THEME_STORAGE_KEY = "mathPhysicsLab.theme";
  const COLOR_STORAGE_PREFIX = "mathPhysicsLab.plotColor.";
  const PRESET_COLORS = [
    "#38bdf8", // Sky Blue
    "#34d399", // Emerald
    "#f59e0b", // Amber
    "#f472b6", // Pink
    "#a78bfa", // Violet
    "#f87171"  // Coral Red
  ];

  let activeTopic = null;
  let paramTabs = [];
  let activeTabIndex = 0;
  let nextTabNumber = 1;
  let params = {};
  let committedSimParams = {};
  let hasPendingSimCommit = false;
  let simState = {};
  let playbackStatus = "playing"; // "playing" | "paused" | "stopped"
  let isPlaying = true;
  let simPlaybackSpeed = 1;
  const MIN_SIM_SPEED = 0.05;
  const MAX_SIM_SPEED = 10;
  let lastTimestamp = 0;
  let syncParamUI = {};
  let viewState = { zoom: 1, offsetX: 0, offsetY: 0 };
  let pointHitTargets = {};
  let lastCanvasFormulaKey = "";
  let lastLiveValuesHTML = "";
  let canvasLogicalWidth = 800;
  let canvasLogicalHeight = 500;
  let isDraggingRangeSlider = false;
  let hasPendingLiveDetailsUpdate = false;

  // Pointer & touch gesture state (RMB desktop pan, 2-finger touch pan, LMB point edit)
  let panMode = null; // null | "rmb" | "touch2"
  let draggingTabIndex = -1;
  let hoveredTabIndex = -1;
  let hoveredLabelTabIndex = -1;
  let hoverCurvePoint = null;
  let panLastX = 0;
  let panLastY = 0;
  const activeTouches = new Map();

  // On-demand render scheduler: continuous RAF runs only for active animated simulations
  let rafId = null;
  let needsRender = true;

  function shouldAnimateContinuously() {
    return Boolean(activeTopic && activeTopic.animated && isPlaying);
  }

  function scheduleLoop() {
    if (rafId === null) {
      lastTimestamp = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function requestRender() {
    needsRender = true;
    scheduleLoop();
  }

  function getTopicCategoryKey(topic) {
    return (topic && (topic.categoryKey || topic.category)) || "";
  }

  function getTopicCategoryLabel(topic) {
    if (!topic) return "";
    if (topic.categoryKey) {
      return translateOrFallback(`categories.${topic.categoryKey}`, topic.category);
    }
    return topic.category || "";
  }

  function getTopicTitle(topic) {
    if (!topic) return "";
    return topic.id
      ? translateOrFallback(`topics.${topic.id}.title`, topic.title)
      : (topic.title || "");
  }

  function getTopicDescription(topic) {
    if (!topic) return "";
    return topic.id
      ? translateOrFallback(`topics.${topic.id}.description`, topic.description)
      : (topic.description || "");
  }

  function getSliderLabel(topic, slider, currentParams) {
    if (!slider) return "";
    if (typeof slider.getLabel === "function") {
      return slider.getLabel(currentParams);
    }
    if (slider.labelKey) {
      return translateOrFallback(slider.labelKey, slider.label);
    }
    if (topic && topic.id && slider.id) {
      return translateOrFallback(`topics.${topic.id}.sliders.${slider.id}`, slider.label);
    }
    return slider.label || "";
  }

  function getTabLabel(tab) {
    const n = tab && tab.id !== undefined ? tab.id : 1;
    return t("ui.graphTabLabel", { n });
  }

  function updateCanvasHudAvoidRects() {
    if (!canvas || !canvas.parentElement || typeof canvasEngine.setHudAvoidRects !== "function") {
      return;
    }
    const parentRect = canvas.parentElement.getBoundingClientRect();
    const rects = [];
    [overlayReadout, canvasFormulaOverlay, canvasZoomControls].forEach(el => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        rects.push({
          x: r.left - parentRect.left,
          y: r.top - parentRect.top,
          w: r.width,
          h: r.height
        });
      }
    });
    canvasEngine.setHudAvoidRects(rects);
  }

  function resizeCanvas() {
    if (!canvas || !canvas.parentElement) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    canvasLogicalWidth = Math.max(1, rect.width);
    canvasLogicalHeight = Math.max(1, rect.height);
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      requestRender();
    }
    updateCanvasHudAvoidRects();
  }

  let resizeRafId = null;
  function scheduleResize() {
    if (resizeRafId !== null) return;
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = null;
      resizeCanvas();
    });
  }

  window.addEventListener("resize", scheduleResize);
  if (typeof ResizeObserver === "function" && canvas.parentElement) {
    const stageResizeObserver = new ResizeObserver(() => {
      scheduleResize();
    });
    stageResizeObserver.observe(canvas.parentElement);
  }

  function getGenericFormulaLatex(topic, currentParams) {
    if (typeof topic.getGenericFormulaLatex === "function") {
      try {
        return topic.getGenericFormulaLatex(currentParams || params || {});
      } catch (_) {}
    }
    if (topic.genericFormula) return topic.genericFormula;
    if (typeof topic.getFormulaLatex === "function" && Array.isArray(topic.sliders)) {
      const defaults = {};
      topic.sliders.forEach(s => { defaults[s.id] = s.default; });
      try {
        return topic.getFormulaLatex(defaults);
      } catch (_) {}
    }
    return "";
  }

  function renderMath(latex) {
    renderMathTo(formulaDisplay, latex);
  }

  function renderGenericFormula() {
    if (!activeTopic || !genericFormulaDisplay) return;
    const latex = getGenericFormulaLatex(activeTopic, params);
    genericFormulaDisplay.style.display = latex ? "" : "none";
    renderMathTo(genericFormulaDisplay, latex);
  }

  function loadSidebarGroupState() {
    try {
      const raw = localStorage.getItem(SIDEBAR_GROUPS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch (_) {}
    return {};
  }

  function saveSidebarGroupState(state) {
    try {
      localStorage.setItem(SIDEBAR_GROUPS_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function setGroupCollapsed(groupEl, toggleBtn, collapsed) {
    groupEl.classList.toggle("collapsed", collapsed);
    toggleBtn.setAttribute("aria-expanded", String(!collapsed));
  }

  function ensureTopicGroupExpanded(categoryKey) {
    if (!categoryKey || !topicNav) return;
    topicNav.querySelectorAll(".nav-group").forEach(groupEl => {
      if (groupEl.dataset.categoryKey === categoryKey) {
        const toggleBtn = groupEl.querySelector(".nav-group-toggle");
        if (toggleBtn && groupEl.classList.contains("collapsed")) {
          setGroupCollapsed(groupEl, toggleBtn, false);
          const state = loadSidebarGroupState();
          state[categoryKey] = true;
          saveSidebarGroupState(state);
        }
      }
    });
  }

  function buildSidebar() {
    const groups = {};
    const groupOrder = [];
    window.LAB_TOPICS.forEach((topic, idx) => {
      const catKey = getTopicCategoryKey(topic);
      if (!groups[catKey]) {
        groups[catKey] = {
          key: catKey,
          label: getTopicCategoryLabel(topic),
          legacyCategory: topic.category,
          items: []
        };
        groupOrder.push(catKey);
      }
      groups[catKey].items.push({ topic, idx });
    });

    const savedState = loadSidebarGroupState();
    topicNav.innerHTML = "";
    groupOrder.forEach(catKey => {
      const group = groups[catKey];
      const savedVal = savedState[catKey] !== undefined
        ? savedState[catKey]
        : savedState[group.legacyCategory];
      const isExpanded = savedVal !== false;

      const groupEl = document.createElement("div");
      groupEl.className = "nav-group" + (isExpanded ? "" : " collapsed");
      groupEl.dataset.categoryKey = catKey;

      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "nav-group-toggle";
      toggleBtn.setAttribute("aria-expanded", String(isExpanded));

      const labelSpan = document.createElement("span");
      labelSpan.className = "nav-group-label";
      labelSpan.textContent = group.label;

      const chevronSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      chevronSvg.setAttribute("viewBox", "0 0 16 16");
      chevronSvg.setAttribute("fill", "none");
      chevronSvg.setAttribute("class", "nav-group-chevron");
      chevronSvg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M4 6l4 4 4-4");
      path.setAttribute("stroke", "currentColor");
      path.setAttribute("stroke-width", "1.8");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      chevronSvg.appendChild(path);

      toggleBtn.appendChild(labelSpan);
      toggleBtn.appendChild(chevronSvg);

      const itemsContainer = document.createElement("div");
      itemsContainer.className = "nav-group-items";

      toggleBtn.addEventListener("click", () => {
        const nextCollapsed = !groupEl.classList.contains("collapsed");
        setGroupCollapsed(groupEl, toggleBtn, nextCollapsed);
        const state = loadSidebarGroupState();
        state[catKey] = !nextCollapsed;
        saveSidebarGroupState(state);
      });

      group.items.forEach(({ topic, idx }) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "topic-btn";
        const titleText = getTopicTitle(topic);
        btn.textContent = titleText;
        btn.title = titleText;
        btn.dataset.index = idx;
        btn.dataset.topicId = topic.id || String(idx);

        btn.addEventListener("click", () => {
          selectTopic(idx);
          if (sidebarEl) sidebarEl.classList.remove("open");
        });
        itemsContainer.appendChild(btn);
      });

      groupEl.appendChild(toggleBtn);
      groupEl.appendChild(itemsContainer);
      topicNav.appendChild(groupEl);
    });
  }

  function persistActiveTopic(topic, index) {
    const id = topic.id || String(index);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch (_) {}
    try {
      if (window.location.hash !== `#${encodeURIComponent(id)}`) {
        window.history.replaceState(null, "", `#${encodeURIComponent(id)}`);
      }
    } catch (_) {}
  }

  function getSavedTopicIndex() {
    let savedId = "";
    if (window.location.hash && window.location.hash.length > 1) {
      savedId = decodeURIComponent(window.location.hash.slice(1));
    }
    if (!savedId) {
      try {
        savedId = localStorage.getItem(STORAGE_KEY) || "";
      } catch (_) {}
    }
    if (!savedId) return 0;

    const byId = window.LAB_TOPICS.findIndex(item => item.id === savedId);
    if (byId !== -1) return byId;

    const asNum = Number(savedId);
    if (!Number.isNaN(asNum) && asNum >= 0 && asNum < window.LAB_TOPICS.length) {
      return asNum;
    }
    return 0;
  }

  function getSavedPlotColor(topic) {
    const fallback = (topic && topic.defaultColor) || canvasEngine.DEFAULT_PLOT_COLOR;
    if (!topic || !topic.id) return fallback;
    try {
      return localStorage.getItem(COLOR_STORAGE_PREFIX + topic.id) || fallback;
    } catch (_) {
      return fallback;
    }
  }

  function savePlotColor(topic, color) {
    if (!topic || !topic.id) return;
    try {
      localStorage.setItem(COLOR_STORAGE_PREFIX + topic.id, color);
    } catch (_) {}
  }

  function refreshAllParamUI() {
    Object.keys(syncParamUI).forEach(id => {
      syncParamUI[id]();
    });
  }

  function supportsMultiTabs(topic) {
    return Boolean(topic && !topic.animated);
  }

  function supportsCoordinateZoom(topic) {
    return Boolean(topic && typeof topic.renderBackground === "function");
  }

  function supportsCurvePointEditing(topic) {
    return Boolean(topic && !topic.animated && typeof topic.evaluateAtX === "function");
  }

  function updateIdleCursor() {
    if (!supportsCurvePointEditing(activeTopic)) {
      canvas.style.cursor = "default";
      return;
    }
    if (hoveredTabIndex !== -1 || hoverCurvePoint) {
      canvas.style.cursor = "pointer";
    } else if (hoveredLabelTabIndex !== -1) {
      canvas.style.cursor = "text";
    } else {
      canvas.style.cursor = "default";
    }
  }

  function updateZoomUI() {
    const enabled = supportsCoordinateZoom(activeTopic);
    if (canvasZoomControls) {
      canvasZoomControls.style.display = enabled ? "flex" : "none";
    }
    if (zoomResetBtn) {
      zoomResetBtn.textContent = `${Math.round(viewState.zoom * 100)}%`;
    }
    updateIdleCursor();
  }

  function resetView() {
    hoverCurvePoint = null;
    if (activeTopic && typeof activeTopic.getDefaultView === "function") {
      const width = (canvas.parentElement && canvas.parentElement.clientWidth) || 800;
      const height = (canvas.parentElement && canvas.parentElement.clientHeight) || 500;
      const viewParams = activeTopic.animated ? committedSimParams : params;
      viewState = activeTopic.getDefaultView(width, height, viewParams);
    } else {
      viewState = { zoom: 1, offsetX: 0, offsetY: 0 };
    }
    updateZoomUI();
    requestRender();
  }

  function zoomAt(factor, anchorX, anchorY) {
    if (!supportsCoordinateZoom(activeTopic)) return;
    const width = canvas.parentElement.clientWidth;
    const height = canvas.parentElement.clientHeight;
    const ax = anchorX !== undefined ? anchorX : width / 2;
    const ay = anchorY !== undefined ? anchorY : height / 2;
    const oldZoom = viewState.zoom;
    const nextZoom = Math.min(canvasEngine.MAX_ZOOM, Math.max(canvasEngine.MIN_ZOOM, oldZoom * factor));
    if (Math.abs(nextZoom - oldZoom) < 1e-6) return;

    const ratio = nextZoom / oldZoom;
    const oldCx = width / 2 + viewState.offsetX;
    const oldCy = height / 2 + viewState.offsetY;
    const newCx = ax - (ax - oldCx) * ratio;
    const newCy = ay - (ay - oldCy) * ratio;

    hoverCurvePoint = null;
    viewState.zoom = nextZoom;
    viewState.offsetX = canvasEngine.clampOffset(newCx - width / 2);
    viewState.offsetY = canvasEngine.clampOffset(newCy - height / 2);
    updateZoomUI();
    requestRender();
  }

  function getInitialTrackerX(topic, tabParams) {
    if (topic && typeof topic.getDefaultTrackerX === "function") {
      return topic.getDefaultTrackerX(tabParams);
    }
    return 0;
  }

  function updateActiveTabTrackerOnParamChange(prevParams) {
    const activeTab = paramTabs[activeTabIndex];
    if (!activeTab || !activeTopic) return;
    if (typeof activeTopic.transformTrackerX === "function" && prevParams) {
      activeTab.trackerX = activeTopic.transformTrackerX(activeTab.trackerX, prevParams, params);
    }
    if (typeof activeTopic.clampTrackerX === "function") {
      activeTab.trackerX = activeTopic.clampTrackerX(activeTab.trackerX, params);
    }
  }

  function createDefaultParams(topic, plotColor) {
    const p = {
      plotColor: plotColor || getSavedPlotColor(topic)
    };
    topic.sliders.forEach(s => {
      p[s.id] = s.default;
    });
    if (topic.id === "sqrt-explorer") {
      p._lastSignA = p.signA;
      p._lastA = p.a;
    }
    if (p.freqMode !== undefined) {
      p._lastFreqMode = p.freqMode;
    }
    return p;
  }

  function getNextTabColor() {
    const used = new Set(paramTabs.map(tab => (tab.params.plotColor || "").toLowerCase()));
    const unused = PRESET_COLORS.find(hex => !used.has(hex.toLowerCase()));
    return unused || PRESET_COLORS[paramTabs.length % PRESET_COLORS.length];
  }

  function renderParamTabs() {
    if (!paramTabsBar) return;
    const multiEnabled = supportsMultiTabs(activeTopic);
    if (addParamTabBtn) {
      addParamTabBtn.style.display = multiEnabled ? "inline-flex" : "none";
    }
    paramTabsBar.style.display = multiEnabled ? "flex" : "none";
    paramTabsBar.innerHTML = "";
    if (!multiEnabled) return;

    paramTabs.forEach((tab, idx) => {
      const tabEl = document.createElement("div");
      tabEl.className = "param-tab" + (idx === activeTabIndex ? " active" : "");

      const selectBtn = document.createElement("button");
      selectBtn.type = "button";
      selectBtn.className = "param-tab-select";
      selectBtn.setAttribute("role", "tab");
      selectBtn.setAttribute("aria-selected", String(idx === activeTabIndex));

      const dot = document.createElement("span");
      dot.className = "param-tab-dot";
      dot.style.backgroundColor = tab.params.plotColor || canvasEngine.DEFAULT_PLOT_COLOR;

      const tabLabel = getTabLabel(tab);
      const label = document.createElement("span");
      label.textContent = tabLabel;

      selectBtn.appendChild(dot);
      selectBtn.appendChild(label);
      selectBtn.addEventListener("click", () => {
        if (idx !== activeTabIndex) {
          switchParamTab(idx);
        }
      });

      tabEl.appendChild(selectBtn);

      if (paramTabs.length > 1) {
        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "param-tab-close";
        closeBtn.innerHTML = "&times;";
        const removeText = t("ui.removeTabTitle", { label: tabLabel });
        closeBtn.title = removeText;
        closeBtn.setAttribute("aria-label", removeText);
        closeBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          removeParamTab(idx);
        });
        tabEl.appendChild(closeBtn);
      }

      paramTabsBar.appendChild(tabEl);
    });
  }

  function switchParamTab(tabIdx) {
    if (tabIdx < 0 || tabIdx >= paramTabs.length) return;
    if (pointEditorCtrl.isOpen() && pointEditorCtrl.getTabIndex() !== tabIdx) {
      pointEditorCtrl.close();
    }
    hoveredTabIndex = -1;
    hoveredLabelTabIndex = -1;
    hoverCurvePoint = null;
    activeTabIndex = tabIdx;
    params = paramTabs[activeTabIndex].params;
    renderParamTabs();
    renderParamControls();
    updateFormulaAndReadout();
    updateIdleCursor();
    requestRender();
  }

  function removeParamTab(tabIdx) {
    if (paramTabs.length <= 1) return;
    pointEditorCtrl.close();
    hoveredTabIndex = -1;
    hoveredLabelTabIndex = -1;
    hoverCurvePoint = null;
    paramTabs.splice(tabIdx, 1);
    if (activeTabIndex >= paramTabs.length) {
      activeTabIndex = paramTabs.length - 1;
    } else if (tabIdx < activeTabIndex) {
      activeTabIndex -= 1;
    }
    params = paramTabs[activeTabIndex].params;
    renderParamTabs();
    renderParamControls();
    updateFormulaAndReadout();
    updateIdleCursor();
    requestRender();
  }

  function commitSimulationParams() {
    if (!activeTopic || !activeTopic.animated) return;
    hasPendingSimCommit = false;
    committedSimParams = { ...params };
    if (activeTopic.onParamChange) {
      activeTopic.onParamChange(committedSimParams, simState);
    }
    updateFormulaAndReadout();
    requestRender();
  }

  if (resetParamsBtn) {
    resetParamsBtn.addEventListener("click", () => {
      if (!activeTopic || !Array.isArray(activeTopic.sliders)) return;
      pointEditorCtrl.close();
      hoverCurvePoint = null;
      activeTopic.sliders.forEach(s => {
        params[s.id] = s.default;
      });
      if (activeTopic.id === "sqrt-explorer") {
        params._lastSignA = params.signA;
        params._lastA = params.a;
      }
      if (params.freqMode !== undefined) {
        params._lastFreqMode = params.freqMode;
      }
      hasPendingSimCommit = false;
      hasPendingLiveDetailsUpdate = false;
      isDraggingRangeSlider = false;
      committedSimParams = { ...params };
      if (activeTopic.onParamChange) {
        activeTopic.onParamChange(activeTopic.animated ? committedSimParams : params, simState);
      }
      const activeTab = paramTabs[activeTabIndex];
      if (activeTab) {
        activeTab.trackerX = getInitialTrackerX(activeTopic, params);
      }
      if (activeTopic.animated && activeTopic.init) {
        simState = activeTopic.init(committedSimParams);
      }
      renderParamControls();
      updateFormulaAndReadout();
      requestRender();
    });
  }

  if (addParamTabBtn) {
    addParamTabBtn.addEventListener("click", () => {
      if (!supportsMultiTabs(activeTopic)) return;
      const num = nextTabNumber++;
      const nextColor = getNextTabColor();
      const tabParams = createDefaultParams(activeTopic, nextColor);
      paramTabs.push({
        id: num,
        params: tabParams,
        trackerX: getInitialTrackerX(activeTopic, tabParams)
      });
      switchParamTab(paramTabs.length - 1);
    });
  }

  function renderParamControls() {
    if (!activeTopic) return;
    syncParamUI = {};
    slidersContainer.innerHTML = "";

    activeTopic.sliders.forEach(s => {
      const initialVal = params[s.id] !== undefined ? params[s.id] : s.default;
      params[s.id] = initialVal;

      const item = document.createElement("div");
      item.className = "slider-item";

      if (s.type === "toggle") {
        const row = document.createElement("div");
        row.className = "slider-label-row toggle-row";

        const labelSpan = document.createElement("span");
        labelSpan.textContent = getSliderLabel(activeTopic, s, params);

        const toggleGroup = document.createElement("div");
        toggleGroup.className = "toggle-switch-group";
        toggleGroup.setAttribute("role", "button");
        toggleGroup.tabIndex = 0;

        // Ensure negative / minus option is always on the left
        const orderedOptions = [...s.options].sort((a, b) => {
          const aNeg = (typeof a.value === "number" && a.value < 0) || String(a.label).trim().startsWith("-");
          const bNeg = (typeof b.value === "number" && b.value < 0) || String(b.label).trim().startsWith("-");
          if (aNeg && !bNeg) return -1;
          if (!aNeg && bNeg) return 1;
          return 0;
        });

        let currentIdx = Math.max(0, orderedOptions.findIndex(opt => opt.value === initialVal));

        const optionEls = orderedOptions.map(opt => {
          const optSpan = document.createElement("span");
          optSpan.className = "toggle-option-btn" + (opt.value === initialVal ? " active" : "");
          optSpan.textContent = opt.label;
          toggleGroup.appendChild(optSpan);
          return optSpan;
        });

        syncParamUI[s.id] = () => {
          const idx = orderedOptions.findIndex(opt => opt.value === params[s.id]);
          if (idx !== -1) currentIdx = idx;
          optionEls.forEach((el, i) => {
            el.classList.toggle("active", i === currentIdx);
          });
        };

        function cycleToggle() {
          const prevParams = { ...params };
          hoverCurvePoint = null;
          currentIdx = (currentIdx + 1) % orderedOptions.length;
          params[s.id] = orderedOptions[currentIdx].value;
          if (activeTopic && activeTopic.animated) {
            commitSimulationParams();
          } else if (activeTopic.onParamChange) {
            activeTopic.onParamChange(params, simState);
          }
          updateActiveTabTrackerOnParamChange(prevParams);
          refreshAllParamUI();
          updateFormulaAndReadout();
          requestRender();
        }

        toggleGroup.addEventListener("click", cycleToggle);
        toggleGroup.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            cycleToggle();
          }
        });

        row.appendChild(labelSpan);
        row.appendChild(toggleGroup);
        item.appendChild(row);
        slidersContainer.appendChild(item);
        return;
      }

      const row = document.createElement("div");
      row.className = "slider-label-row";

      const getLabel = () => getSliderLabel(activeTopic, s, params);
      const labelSpan = document.createElement("span");
      labelSpan.textContent = getLabel();

      const inputGroup = document.createElement("div");
      inputGroup.className = "param-input-group";

      const textInput = document.createElement("input");
      textInput.type = "text";
      textInput.inputMode = "decimal";
      textInput.className = "param-num-input";
      textInput.id = `num-${s.id}`;
      textInput.value = initialVal;
      textInput.setAttribute("aria-label", t("ui.paramValueAria", { label: getLabel() }));

      inputGroup.appendChild(textInput);

      if (s.unit) {
        const unitSpan = document.createElement("span");
        unitSpan.className = "param-unit";
        unitSpan.textContent = s.unit;
        inputGroup.appendChild(unitSpan);
      }

      row.appendChild(labelSpan);
      row.appendChild(inputGroup);

      const rangeInput = document.createElement("input");
      rangeInput.type = "range";
      rangeInput.min = Math.min(s.min, initialVal);
      rangeInput.max = Math.max(s.max, initialVal);
      rangeInput.step = s.step;
      rangeInput.value = initialVal;

      syncParamUI[s.id] = () => {
        const nextLabel = getLabel();
        labelSpan.textContent = nextLabel;
        textInput.setAttribute("aria-label", t("ui.paramValueAria", { label: nextLabel }));
        const val = params[s.id];
        if (val < parseFloat(rangeInput.min)) rangeInput.min = val;
        if (val > parseFloat(rangeInput.max)) rangeInput.max = val;
        rangeInput.value = val;
        if (document.activeElement !== textInput) {
          textInput.value = val;
          textInput.classList.remove("invalid");
        }
      };

      function applyValue(val, source) {
        let clampedVal = val;
        if (typeof s.strictMin === "number" && clampedVal < s.strictMin) {
          clampedVal = s.strictMin;
        }
        if (typeof s.strictMax === "number" && clampedVal > s.strictMax) {
          clampedVal = s.strictMax;
        }
        const prevParams = { ...params };
        hoverCurvePoint = null;
        params[s.id] = clampedVal;
        if (activeTopic && activeTopic.animated) {
          hasPendingSimCommit = true;
        } else {
          if (activeTopic.onParamChange) {
            activeTopic.onParamChange(params, simState);
          }
          updateActiveTabTrackerOnParamChange(prevParams);
        }
        if (source !== "range") {
          if (clampedVal < parseFloat(rangeInput.min)) rangeInput.min = clampedVal;
          if (clampedVal > parseFloat(rangeInput.max)) rangeInput.max = clampedVal;
          rangeInput.value = clampedVal;
        }
        if (source !== "text") {
          textInput.value = clampedVal;
        }
        textInput.classList.remove("invalid");
        refreshAllParamUI();
        if (source === "range") {
          hasPendingLiveDetailsUpdate = true;
        } else {
          updateFormulaAndReadout();
        }
        requestRender();
      }

      rangeInput.addEventListener("pointerdown", () => {
        isDraggingRangeSlider = true;
      });

      rangeInput.addEventListener("input", () => {
        applyValue(parseFloat(rangeInput.value), "range");
      });

      rangeInput.addEventListener("change", () => {
        isDraggingRangeSlider = false;
        const hadPending = hasPendingLiveDetailsUpdate;
        hasPendingLiveDetailsUpdate = false;
        if (activeTopic && activeTopic.animated) {
          if (hasPendingSimCommit || hadPending) {
            commitSimulationParams();
          }
        } else if (hadPending) {
          updateFormulaAndReadout();
        }
      });

      textInput.addEventListener("input", () => {
        const raw = textInput.value.trim();
        const normalized = raw.replace(/,/g, ".");
        if (
          normalized === "" ||
          normalized === "-" ||
          normalized === "." ||
          normalized === "-."
        ) {
          textInput.classList.remove("invalid");
          return;
        }

        const parsed = parseNumericInput(normalized);
        if (Number.isFinite(parsed)) {
          const outOfStrictBounds =
            (typeof s.strictMin === "number" && parsed < s.strictMin) ||
            (typeof s.strictMax === "number" && parsed > s.strictMax);
          if (outOfStrictBounds) {
            textInput.classList.add("invalid");
          } else {
            applyValue(Number(parsed.toPrecision(8)), "text");
          }
        } else {
          textInput.classList.add("invalid");
        }
      });

      textInput.addEventListener("blur", () => {
        textInput.classList.remove("invalid");
        textInput.value = params[s.id];
        if (activeTopic && activeTopic.animated && hasPendingSimCommit) {
          commitSimulationParams();
        }
      });

      textInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          textInput.blur();
        }
      });

      item.appendChild(row);
      item.appendChild(rangeInput);
      slidersContainer.appendChild(item);
    });

    // Color Selector row at the bottom of Parameters
    const colorRow = document.createElement("div");
    colorRow.className = "color-control-row";

    const colorLabel = document.createElement("span");
    colorLabel.textContent = t("ui.plotColor");

    const colorGroup = document.createElement("div");
    colorGroup.className = "color-picker-group";

    const colorInput = document.createElement("input");
    colorInput.type = "color";
    colorInput.className = "param-color-input";
    colorInput.value = params.plotColor;
    colorInput.setAttribute("aria-label", t("ui.customColorAria"));

    const swatchEls = PRESET_COLORS.map(hex => {
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.className = "color-swatch-btn";
      swatch.style.backgroundColor = hex;
      swatch.title = hex;
      swatch.setAttribute("aria-label", t("ui.selectColorAria", { hex }));
      swatch.addEventListener("click", () => {
        setPlotColor(hex);
      });
      colorGroup.appendChild(swatch);
      return { hex, el: swatch };
    });

    function setPlotColor(hex) {
      params.plotColor = hex;
      if (activeTopic && activeTopic.animated) {
        committedSimParams.plotColor = hex;
      }
      colorInput.value = hex;
      if (activeTabIndex === 0) {
        savePlotColor(activeTopic, hex);
      }
      swatchEls.forEach(({ hex: h, el }) => {
        el.classList.toggle("active", h.toLowerCase() === hex.toLowerCase());
      });
      if (paramTabsBar) {
        const activeDot = paramTabsBar.querySelector(".param-tab.active .param-tab-dot");
        if (activeDot) {
          activeDot.style.backgroundColor = hex;
        }
      }
      renderCanvasFormulas();
      requestRender();
    }

    colorInput.addEventListener("input", () => {
      setPlotColor(colorInput.value);
    });

    colorGroup.appendChild(colorInput);
    colorRow.appendChild(colorLabel);
    colorRow.appendChild(colorGroup);
    slidersContainer.appendChild(colorRow);

    setPlotColor(params.plotColor);
  }

  function renderCanvasFormulas() {
    if (!canvasFormulaOverlay || !activeTopic) return;
    if (typeof activeTopic.getFormulaLatex !== "function") {
      canvasFormulaOverlay.innerHTML = "";
      lastCanvasFormulaKey = "";
      return;
    }

    const multi = supportsMultiTabs(activeTopic) && paramTabs.length > 1;
    const entries = supportsMultiTabs(activeTopic)
      ? paramTabs
      : [{ id: 1, params: activeTopic.animated ? committedSimParams : params }];
    const activeLang = window.LabI18n ? window.LabI18n.getLanguage() : "en";

    const renderKey = [
      activeLang,
      activeTopic.id,
      activeTabIndex,
      Boolean(window.katex),
      ...entries.map(tab => `${tab.id}:${tab.params.plotColor || ""}:${activeTopic.getFormulaLatex(tab.params)}`)
    ].join("|");

    if (renderKey === lastCanvasFormulaKey) return;
    lastCanvasFormulaKey = renderKey;
    canvasFormulaOverlay.innerHTML = "";

    entries.forEach((tab, idx) => {
      const badge = document.createElement("div");
      const isActive = idx === activeTabIndex;
      badge.className = "canvas-formula-badge" + (isActive ? " active" : "") + (multi ? " clickable" : "");

      const dot = document.createElement("span");
      dot.className = "canvas-formula-dot";
      dot.style.backgroundColor = tab.params.plotColor || canvasEngine.DEFAULT_PLOT_COLOR;
      badge.appendChild(dot);

      if (multi) {
        const tag = document.createElement("span");
        tag.className = "canvas-formula-tag";
        tag.textContent = getTabLabel(tab);
        badge.appendChild(tag);

        badge.addEventListener("click", () => {
          if (idx !== activeTabIndex) {
            switchParamTab(idx);
          }
        });
      }

      const mathEl = document.createElement("span");
      mathEl.className = "canvas-formula-math";
      renderMathTo(mathEl, activeTopic.getFormulaLatex(tab.params));
      badge.appendChild(mathEl);

      canvasFormulaOverlay.appendChild(badge);
    });
    updateCanvasHudAvoidRects();
  }

  function updateLiveValuesOnly() {
    if (!activeTopic || isDraggingRangeSlider) return;
    const liveParams = activeTopic.animated ? committedSimParams : params;
    const nextLiveHTML = activeTopic.getLiveValuesHTML
      ? activeTopic.getLiveValuesHTML(liveParams, simState)
      : "";
    if (nextLiveHTML !== lastLiveValuesHTML) {
      lastLiveValuesHTML = nextLiveHTML;
      liveValuesDisplay.innerHTML = nextLiveHTML;
    }
  }

  function updateFormulaAndReadout() {
    if (!activeTopic) return;
    renderGenericFormula();
    renderMath(activeTopic.getFormulaLatex(params));
    updateLiveValuesOnly();
    renderCanvasFormulas();
  }

  function endRangeSliderDrag() {
    if (!isDraggingRangeSlider) return;
    isDraggingRangeSlider = false;
    const hadPending = hasPendingLiveDetailsUpdate;
    hasPendingLiveDetailsUpdate = false;
    if (activeTopic && activeTopic.animated) {
      if (hasPendingSimCommit || hadPending) {
        commitSimulationParams();
      }
    } else if (hadPending) {
      updateFormulaAndReadout();
    }
  }

  window.addEventListener("pointerup", endRangeSliderDrag);
  window.addEventListener("pointercancel", endRangeSliderDrag);

  function updateTransportUI() {
    isPlaying = playbackStatus === "playing";
    if (simPlayBtn) {
      const active = playbackStatus === "playing";
      simPlayBtn.classList.toggle("active", active);
      simPlayBtn.setAttribute("aria-pressed", String(active));
      const label = t("ui.play");
      simPlayBtn.title = label;
      simPlayBtn.setAttribute("aria-label", label);
    }
    if (simPauseBtn) {
      const active = playbackStatus === "paused";
      simPauseBtn.classList.toggle("active", active);
      simPauseBtn.setAttribute("aria-pressed", String(active));
      const label = t("ui.pause");
      simPauseBtn.title = label;
      simPauseBtn.setAttribute("aria-label", label);
    }
    if (simStopBtn) {
      const active = playbackStatus === "stopped";
      simStopBtn.classList.toggle("active", active);
      simStopBtn.setAttribute("aria-pressed", String(active));
      const label = t("ui.stop");
      simStopBtn.title = label;
      simStopBtn.setAttribute("aria-label", label);
    }
  }

  function selectTopic(index) {
    pointEditorCtrl.close();
    activeTouches.clear();
    panMode = null;
    draggingTabIndex = -1;
    hoveredTabIndex = -1;
    hoveredLabelTabIndex = -1;
    hoverCurvePoint = null;
    isDraggingRangeSlider = false;
    hasPendingLiveDetailsUpdate = false;

    activeTopic = window.LAB_TOPICS[index];
    if (!activeTopic) return;

    persistActiveTopic(activeTopic, index);
    ensureTopicGroupExpanded(getTopicCategoryKey(activeTopic));

    document.querySelectorAll(".topic-btn").forEach(b => {
      b.classList.toggle("active", Number(b.dataset.index) === index);
    });

    topicCategoryBadge.textContent = getTopicCategoryLabel(activeTopic);
    topicTitle.textContent = getTopicTitle(activeTopic);
    topicDescription.textContent = getTopicDescription(activeTopic);

    renderGenericFormula();

    activeTabIndex = 0;
    nextTabNumber = 1;
    const firstNum = nextTabNumber++;
    const initialParams = createDefaultParams(activeTopic, getSavedPlotColor(activeTopic));
    paramTabs = [
      {
        id: firstNum,
        params: initialParams,
        trackerX: getInitialTrackerX(activeTopic, initialParams)
      }
    ];
    params = paramTabs[0].params;
    committedSimParams = { ...params };
    hasPendingSimCommit = false;

    renderParamTabs();
    renderParamControls();
    resetView();

    simTransportControls.style.display = activeTopic.animated ? "flex" : "none";
    simTransportControls.style.gap = "8px";
    playbackStatus = "playing";
    updateTransportUI();

    lastLiveValuesHTML = "";
    simState = activeTopic.init ? activeTopic.init(committedSimParams) : {};
    updateFormulaAndReadout();
    resizeCanvas();
    requestRender();
  }

  const pointEditorCtrl = pointEditorModule.create({
    getContext: () => ({ activeTopic, paramTabs, activeTabIndex, viewState, canvas }),
    supportsCoordinateZoom,
    switchParamTab,
    onRenderNeeded: requestRender
  });

  const calcDrawerCtrl = calcModule.init();

  function syncSimSpeedUI(fromTextInput) {
    simSpeedPresetBtns.forEach(btn => {
      const btnSpeed = Number(btn.dataset.speed);
      const isActive = Math.abs(btnSpeed - simPlaybackSpeed) < 1e-4;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    });
    if (simSpeedInput && !fromTextInput) {
      simSpeedInput.value = String(Number(simPlaybackSpeed.toPrecision(4)));
    }
    if (simSpeedCustomWrap) {
      simSpeedCustomWrap.classList.remove("invalid");
    }
  }

  function setSimPlaybackSpeed(rawVal, source) {
    if (!Number.isFinite(rawVal)) return;
    const clamped = Math.min(MAX_SIM_SPEED, Math.max(MIN_SIM_SPEED, Number(rawVal.toPrecision(4))));
    simPlaybackSpeed = clamped;
    syncSimSpeedUI(source === "text");
  }

  simSpeedPresetBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      const val = Number(btn.dataset.speed);
      if (Number.isFinite(val)) {
        setSimPlaybackSpeed(val, "preset");
      }
    });
  });

  if (simSpeedInput) {
    simSpeedInput.addEventListener("input", () => {
      const raw = simSpeedInput.value.trim();
      const normalized = raw.replace(/,/g, ".");
      if (normalized === "" || normalized === ".") {
        if (simSpeedCustomWrap) simSpeedCustomWrap.classList.remove("invalid");
        return;
      }
      const parsed = parseNumericInput(normalized);
      if (Number.isFinite(parsed) && parsed > 0) {
        setSimPlaybackSpeed(parsed, "text");
      } else if (simSpeedCustomWrap) {
        simSpeedCustomWrap.classList.add("invalid");
      }
    });

    simSpeedInput.addEventListener("blur", () => {
      syncSimSpeedUI(false);
    });

    simSpeedInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        simSpeedInput.blur();
      }
    });
  }

  syncSimSpeedUI(false);

  if (simPlayBtn) {
    simPlayBtn.addEventListener("click", () => {
      playbackStatus = "playing";
      lastTimestamp = performance.now();
      updateTransportUI();
      requestRender();
    });
  }

  if (simPauseBtn) {
    simPauseBtn.addEventListener("click", () => {
      playbackStatus = "paused";
      updateTransportUI();
      requestRender();
    });
  }

  if (simStopBtn) {
    simStopBtn.addEventListener("click", () => {
      if (activeTopic && activeTopic.init) {
        playbackStatus = "stopped";
        isDraggingRangeSlider = false;
        hasPendingSimCommit = false;
        hasPendingLiveDetailsUpdate = false;
        committedSimParams = { ...params };
        simState = activeTopic.init(committedSimParams);
        updateTransportUI();
        updateFormulaAndReadout();
        requestRender();
      }
    });
  }

  if (zoomInBtn) {
    zoomInBtn.addEventListener("click", () => zoomAt(canvasEngine.ZOOM_STEP_FACTOR));
  }
  if (zoomOutBtn) {
    zoomOutBtn.addEventListener("click", () => zoomAt(1 / canvasEngine.ZOOM_STEP_FACTOR));
  }
  if (zoomResetBtn) {
    zoomResetBtn.addEventListener("click", resetView);
  }

  canvas.addEventListener("wheel", (e) => {
    if (!supportsCoordinateZoom(activeTopic)) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = Math.min(1.35, Math.max(0.75, Math.pow(1.0015, -e.deltaY)));
    zoomAt(factor, mx, my);
  }, { passive: false });

  function getTouchCentroid() {
    let sx = 0;
    let sy = 0;
    let count = 0;
    activeTouches.forEach(pt => {
      sx += pt.x;
      sy += pt.y;
      count++;
    });
    return count > 0 ? { x: sx / count, y: sy / count, count } : null;
  }

  function getTabCheckOrder() {
    const checkOrder = [];
    if (activeTabIndex >= 0 && activeTabIndex < paramTabs.length) {
      checkOrder.push(activeTabIndex);
    }
    for (let i = paramTabs.length - 1; i >= 0; i--) {
      if (i !== activeTabIndex) checkOrder.push(i);
    }
    return checkOrder;
  }

  function findPointAtScreenPos(mx, my) {
    if (
      !supportsCoordinateZoom(activeTopic) ||
      typeof activeTopic.evaluateAtX !== "function"
    ) {
      return -1;
    }
    const width = canvas.parentElement.clientWidth;
    const height = canvas.parentElement.clientHeight;
    const { scale, cx, cy } = canvasEngine.getCoordinateMetrics(width, height, viewState);

    for (const idx of getTabCheckOrder()) {
      const tab = paramTabs[idx];
      const tx = typeof activeTopic.clampTrackerX === "function"
        ? activeTopic.clampTrackerX(tab.trackerX, tab.params)
        : tab.trackerX;
      const ty = activeTopic.evaluateAtX(tx, tab.params);
      const px = cx + tx * scale;
      const py = cy - ty * scale;
      if (Math.hypot(mx - px, my - py) <= 16) {
        return idx;
      }
    }
    return -1;
  }

  function findLabelAtScreenPos(mx, my) {
    if (!supportsCoordinateZoom(activeTopic)) return -1;
    for (const idx of getTabCheckOrder()) {
      const target = pointHitTargets[idx];
      if (!target) continue;
      if (
        mx >= target.lx &&
        mx <= target.lx + target.boxW &&
        my >= target.ly &&
        my <= target.ly + target.boxH
      ) {
        return idx;
      }
    }
    return -1;
  }

  canvas.addEventListener("contextmenu", (e) => {
    if (supportsCoordinateZoom(activeTopic)) {
      e.preventDefault();
    }
  });

  canvas.addEventListener("pointerdown", (e) => {
    if (!supportsCoordinateZoom(activeTopic)) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (e.pointerType === "touch") {
      activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouches.size >= 2) {
        draggingTabIndex = -1;
        hoverCurvePoint = null;
        panMode = "touch2";
        const centroid = getTouchCentroid();
        if (centroid) {
          panLastX = centroid.x;
          panLastY = centroid.y;
        }
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (_) {}
        requestRender();
        return;
      }

      if (!supportsCurvePointEditing(activeTopic)) return;

      const hitIdx = findPointAtScreenPos(mx, my);
      if (hitIdx !== -1) {
        pointEditorCtrl.close();
        draggingTabIndex = hitIdx;
        hoveredTabIndex = hitIdx;
        hoveredLabelTabIndex = -1;
        hoverCurvePoint = null;
        if (hitIdx !== activeTabIndex) {
          switchParamTab(hitIdx);
        }
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (_) {}
        requestRender();
        return;
      }

      const labelHitIdx = findLabelAtScreenPos(mx, my);
      if (labelHitIdx !== -1) {
        e.preventDefault();
        hoverCurvePoint = null;
        const target = pointHitTargets[labelHitIdx];
        const focusField = target && mx > target.lx + target.boxW * 0.52 ? "y" : "x";
        pointEditorCtrl.open(labelHitIdx, focusField);
        return;
      }

      const activeTab = paramTabs[activeTabIndex];
      if (activeTab) {
        const width = canvas.parentElement.clientWidth;
        const height = canvas.parentElement.clientHeight;
        const snap = canvasEngine.findClosestCurvePoint(
          activeTopic,
          activeTab.params,
          width,
          height,
          viewState,
          mx,
          my,
          { maxPixelDist: 26 }
        );
        if (snap) {
          pointEditorCtrl.close();
          activeTab.trackerX = snap.x;
          draggingTabIndex = activeTabIndex;
          hoveredTabIndex = activeTabIndex;
          hoveredLabelTabIndex = -1;
          hoverCurvePoint = null;
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch (_) {}
          requestRender();
        }
      }
      return;
    }

    // Desktop / pen: RMB pans the coordinate system
    if (e.button === 2) {
      e.preventDefault();
      pointEditorCtrl.close();
      draggingTabIndex = -1;
      hoverCurvePoint = null;
      panMode = "rmb";
      panLastX = e.clientX;
      panLastY = e.clientY;
      canvas.style.cursor = "grabbing";
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (_) {}
      return;
    }

    // LMB handles point dragging, label editing, and click-to-snap on active static curves
    if (e.button !== 0 || !supportsCurvePointEditing(activeTopic)) return;

    const hitIdx = findPointAtScreenPos(mx, my);
    if (hitIdx !== -1) {
      pointEditorCtrl.close();
      draggingTabIndex = hitIdx;
      hoveredTabIndex = hitIdx;
      hoveredLabelTabIndex = -1;
      hoverCurvePoint = null;
      if (hitIdx !== activeTabIndex) {
        switchParamTab(hitIdx);
      }
      canvas.style.cursor = "grabbing";
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (_) {}
      requestRender();
      return;
    }

    const labelHitIdx = findLabelAtScreenPos(mx, my);
    if (labelHitIdx !== -1) {
      e.preventDefault();
      hoverCurvePoint = null;
      const target = pointHitTargets[labelHitIdx];
      const focusField = target && mx > target.lx + target.boxW * 0.52 ? "y" : "x";
      pointEditorCtrl.open(labelHitIdx, focusField);
      return;
    }

    const activeTab = paramTabs[activeTabIndex];
    if (activeTab) {
      const width = canvas.parentElement.clientWidth;
      const height = canvas.parentElement.clientHeight;
      const snap = canvasEngine.findClosestCurvePoint(
        activeTopic,
        activeTab.params,
        width,
        height,
        viewState,
        mx,
        my,
        { maxPixelDist: 22 }
      );
      if (snap) {
        pointEditorCtrl.close();
        activeTab.trackerX = snap.x;
        draggingTabIndex = activeTabIndex;
        hoveredTabIndex = activeTabIndex;
        hoveredLabelTabIndex = -1;
        hoverCurvePoint = null;
        canvas.style.cursor = "grabbing";
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (_) {}
        requestRender();
      }
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!supportsCoordinateZoom(activeTopic)) return;

    if (e.pointerType === "touch") {
      if (activeTouches.has(e.pointerId)) {
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (panMode === "touch2" && activeTouches.size >= 2) {
        const centroid = getTouchCentroid();
        if (centroid) {
          const dx = centroid.x - panLastX;
          const dy = centroid.y - panLastY;
          panLastX = centroid.x;
          panLastY = centroid.y;
          viewState.offsetX = canvasEngine.clampOffset(viewState.offsetX + dx);
          viewState.offsetY = canvasEngine.clampOffset(viewState.offsetY + dy);
          requestRender();
        }
        return;
      }
      if (activeTouches.size >= 2) return;
    }

    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (draggingTabIndex !== -1) {
      const tab = paramTabs[draggingTabIndex];
      if (!tab) return;
      const width = canvas.parentElement.clientWidth;
      const height = canvas.parentElement.clientHeight;
      const curX = typeof activeTopic.clampTrackerX === "function"
        ? activeTopic.clampTrackerX(tab.trackerX, tab.params)
        : tab.trackerX;
      const nextX = canvasEngine.projectDragToCurve(
        activeTopic,
        tab.params,
        curX,
        width,
        height,
        viewState,
        mx,
        my
      );
      tab.trackerX = typeof activeTopic.clampTrackerX === "function"
        ? activeTopic.clampTrackerX(nextX, tab.params)
        : nextX;
      hoverCurvePoint = null;
      requestRender();
      return;
    }

    if (panMode === "rmb") {
      const dx = e.clientX - panLastX;
      const dy = e.clientY - panLastY;
      panLastX = e.clientX;
      panLastY = e.clientY;
      viewState.offsetX = canvasEngine.clampOffset(viewState.offsetX + dx);
      viewState.offsetY = canvasEngine.clampOffset(viewState.offsetY + dy);
      requestRender();
      return;
    }

    if (!supportsCurvePointEditing(activeTopic)) {
      if (hoveredTabIndex !== -1 || hoveredLabelTabIndex !== -1 || hoverCurvePoint) {
        hoveredTabIndex = -1;
        hoveredLabelTabIndex = -1;
        hoverCurvePoint = null;
        updateIdleCursor();
      }
      return;
    }

    const nextHovered = findPointAtScreenPos(mx, my);
    const nextLabelHovered = nextHovered === -1 ? findLabelAtScreenPos(mx, my) : -1;
    let nextHoverCurve = null;
    if (
      nextHovered === -1 &&
      nextLabelHovered === -1 &&
      e.pointerType !== "touch" &&
      !pointEditorCtrl.isOpen()
    ) {
      const activeTab = paramTabs[activeTabIndex];
      if (activeTab) {
        const width = canvas.parentElement.clientWidth;
        const height = canvas.parentElement.clientHeight;
        const hit = canvasEngine.findClosestCurvePoint(
          activeTopic,
          activeTab.params,
          width,
          height,
          viewState,
          mx,
          my,
          { maxPixelDist: 22 }
        );
        if (hit) {
          nextHoverCurve = { x: hit.x, y: hit.y, tabIndex: activeTabIndex };
        }
      }
    }

    const curveHoverChanged =
      Boolean(hoverCurvePoint) !== Boolean(nextHoverCurve) ||
      (hoverCurvePoint &&
        nextHoverCurve &&
        (hoverCurvePoint.tabIndex !== nextHoverCurve.tabIndex ||
          Math.abs(hoverCurvePoint.x - nextHoverCurve.x) > 1e-7 ||
          Math.abs(hoverCurvePoint.y - nextHoverCurve.y) > 1e-7));

    if (
      nextHovered !== hoveredTabIndex ||
      nextLabelHovered !== hoveredLabelTabIndex ||
      curveHoverChanged
    ) {
      hoveredTabIndex = nextHovered;
      hoveredLabelTabIndex = nextLabelHovered;
      hoverCurvePoint = nextHoverCurve;
      requestRender();
    }

    updateIdleCursor();
  });

  function endPointerAction(e) {
    if (e.pointerType === "touch") {
      activeTouches.delete(e.pointerId);
      if (panMode === "touch2" && activeTouches.size >= 2) {
        const centroid = getTouchCentroid();
        if (centroid) {
          panLastX = centroid.x;
          panLastY = centroid.y;
        }
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch (_) {}
        return;
      }
    }

    if (draggingTabIndex === -1 && panMode === null) {
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch (_) {}
      return;
    }

    draggingTabIndex = -1;
    panMode = null;
    updateIdleCursor();
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch (_) {}
    requestRender();
  }

  canvas.addEventListener("pointerup", endPointerAction);
  canvas.addEventListener("pointercancel", endPointerAction);
  canvas.addEventListener("pointerleave", () => {
    if (draggingTabIndex === -1 && panMode === null) {
      const hadHover = hoveredTabIndex !== -1 || hoveredLabelTabIndex !== -1 || Boolean(hoverCurvePoint);
      hoveredTabIndex = -1;
      hoveredLabelTabIndex = -1;
      hoverCurvePoint = null;
      updateIdleCursor();
      if (hadHover) requestRender();
    }
  });

  function drawScene(dt, continuous) {
    if (!activeTopic) return;
    const width = canvasLogicalWidth;
    const height = canvasLogicalHeight;

    if (continuous && activeTopic.step) {
      activeTopic.step(dt * simPlaybackSpeed, committedSimParams, simState, width, height);
      updateLiveValuesOnly();
    }

    ctx.clearRect(0, 0, width, height);
    pointHitTargets = {};
    canvasEngine.setPointHitTargetsMap(pointHitTargets);
    if (typeof canvasEngine.clearPlacedLabels === "function") {
      canvasEngine.clearPlacedLabels();
    }

    if (
      supportsMultiTabs(activeTopic) &&
      typeof activeTopic.renderBackground === "function" &&
      typeof activeTopic.renderCurve === "function"
    ) {
      activeTopic.renderBackground(ctx, width, height, viewState);
      const multi = paramTabs.length > 1;
      paramTabs.forEach((tab, idx) => {
        if (idx !== activeTabIndex) {
          activeTopic.renderCurve(ctx, width, height, tab.params, {
            isActive: false,
            multi,
            view: viewState,
            trackerX: tab.trackerX,
            isHovered: idx === hoveredTabIndex,
            isDragging: idx === draggingTabIndex,
            isLabelHovered: idx === hoveredLabelTabIndex,
            hideLabel: pointEditorCtrl.isOpen() && pointEditorCtrl.getTabIndex() === idx,
            tabIndex: idx
          });
        }
      });
      const activeTab = paramTabs[activeTabIndex];
      const readoutText = activeTopic.renderCurve(
        ctx,
        width,
        height,
        activeTab ? activeTab.params : params,
        {
          isActive: true,
          multi,
          view: viewState,
          trackerX: activeTab ? activeTab.trackerX : 0,
          isHovered: activeTabIndex === hoveredTabIndex,
          isDragging: activeTabIndex === draggingTabIndex,
          isLabelHovered: activeTabIndex === hoveredLabelTabIndex,
          hideLabel: pointEditorCtrl.isOpen() && pointEditorCtrl.getTabIndex() === activeTabIndex,
          tabIndex: activeTabIndex
        }
      );
      overlayReadout.textContent = multi && activeTab && readoutText
        ? `${getTabLabel(activeTab)} • ${readoutText}`
        : (readoutText || "");

      if (
        hoverCurvePoint &&
        hoverCurvePoint.tabIndex === activeTabIndex &&
        activeTab &&
        draggingTabIndex === -1 &&
        !pointEditorCtrl.isOpen()
      ) {
        canvasEngine.renderHoverCurvePoint(ctx, width, height, {
          x: hoverCurvePoint.x,
          y: hoverCurvePoint.y,
          color: activeTab.params.plotColor || canvasEngine.DEFAULT_PLOT_COLOR,
          view: viewState
        });
      }

      if (pointEditorCtrl.isOpen()) {
        pointEditorCtrl.position();
      }
    } else {
      if (typeof activeTopic.renderBackground === "function") {
        activeTopic.renderBackground(ctx, width, height, viewState);
      }
      const simParams = activeTopic.animated ? committedSimParams : params;
      const readoutText = activeTopic.render(ctx, width, height, simParams, simState, {
        previewParams: params,
        view: viewState,
        playbackSpeed: simPlaybackSpeed
      });
      overlayReadout.textContent = readoutText || "";
    }
  }

  function renderFrame(timestamp) {
    rafId = null;
    const rawDt = lastTimestamp > 0 ? (timestamp - lastTimestamp) / 1000 : 0.016;
    const dt = Math.min(Math.max(rawDt, 0), 0.25);
    lastTimestamp = timestamp;
    const continuous = shouldAnimateContinuously();

    if (needsRender || continuous) {
      needsRender = false;
      drawScene(dt, continuous);
    }

    if (continuous || needsRender) {
      scheduleLoop();
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      lastTimestamp = performance.now();
    }
  });

  // Theme Toggle (Light / Dark)
  function applyTheme(theme) {
    const next = theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch (_) {}
    if (themeToggleBtn) {
      themeToggleBtn.setAttribute("aria-checked", String(next === "light"));
      themeToggleBtn.querySelectorAll("[data-theme-opt]").forEach(el => {
        el.classList.toggle("active", el.dataset.themeOpt === next);
      });
    }
    requestRender();
  }

  function getSavedTheme() {
    if (document.documentElement.dataset.theme === "light") return "light";
    if (document.documentElement.dataset.theme === "dark") return "dark";
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch (_) {}
    return "dark";
  }

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener("click", (e) => {
      const opt = e.target.closest("[data-theme-opt]");
      const current = document.documentElement.dataset.theme === "light" ? "light" : "dark";
      if (opt && opt.dataset.themeOpt !== current) {
        applyTheme(opt.dataset.themeOpt);
      } else {
        applyTheme(current === "light" ? "dark" : "light");
      }
    });
  }

  if (menuToggleBtn && sidebarEl) {
    menuToggleBtn.addEventListener("click", () => {
      sidebarEl.classList.toggle("open");
    });
  }

  // Escape keyboard dismissal for inline point editor, calculator drawer, and mobile sidebar
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (pointEditorCtrl.isOpen()) {
      pointEditorCtrl.close();
      return;
    }
    if (calcDrawerCtrl.isOpen()) {
      calcDrawerCtrl.close();
      return;
    }
    if (sidebarEl && sidebarEl.classList.contains("open")) {
      sidebarEl.classList.remove("open");
    }
  });

  window.addEventListener("hashchange", () => {
    const idx = getSavedTopicIndex();
    if (window.LAB_TOPICS[idx] && window.LAB_TOPICS[idx] !== activeTopic) {
      selectTopic(idx);
    }
  });

  function switchLanguage(langCode) {
    if (!window.LabI18n) return;
    const applied = window.LabI18n.setLanguage(langCode, { persist: true });
    if (langSelect) {
      langSelect.value = applied;
    }

    buildSidebar();
    const activeIdx = window.LAB_TOPICS.indexOf(activeTopic);
    if (activeIdx !== -1) {
      document.querySelectorAll(".topic-btn").forEach(b => {
        b.classList.toggle("active", Number(b.dataset.index) === activeIdx);
      });
    }

    if (activeTopic) {
      topicCategoryBadge.textContent = getTopicCategoryLabel(activeTopic);
      topicTitle.textContent = getTopicTitle(activeTopic);
      topicDescription.textContent = getTopicDescription(activeTopic);
      updateTransportUI();
      renderParamTabs();
      renderParamControls();
      lastCanvasFormulaKey = "";
      lastLiveValuesHTML = "";
      updateFormulaAndReadout();
    }

    calcDrawerCtrl.refreshLocale();
    requestRender();
  }

  function initLocalization() {
    if (!window.LabI18n) return;
    const initialLang = window.LabI18n.detectInitialLanguage();
    window.LabI18n.setLanguage(initialLang, { persist: false });

    if (langSelect) {
      langSelect.innerHTML = "";
      window.LabI18n.getAvailableLocales().forEach(loc => {
        const opt = document.createElement("option");
        opt.value = loc.code;
        opt.textContent = loc.nativeName;
        langSelect.appendChild(opt);
      });
      langSelect.value = initialLang;
      langSelect.addEventListener("change", () => {
        switchLanguage(langSelect.value);
      });
    }
  }

  // Boot app
  initLocalization();
  applyTheme(getSavedTheme());
  buildSidebar();
  if (window.LAB_TOPICS.length > 0) {
    selectTopic(getSavedTopicIndex());
  }
  if (!window.katex) {
    window.addEventListener("load", () => {
      renderGenericFormula();
      if (activeTopic) {
        renderMath(activeTopic.getFormulaLatex(params));
        renderCanvasFormulas();
      }
    });
  }
})();