(function() {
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
  const playPauseBtn = document.getElementById("playPauseBtn");
  const resetSimBtn = document.getElementById("resetSimBtn");
  const pointLabelEditor = document.getElementById("pointLabelEditor");
  const pointEditorX = document.getElementById("pointEditorX");
  const pointEditorY = document.getElementById("pointEditorY");
  const langSelect = document.getElementById("langSelect");

  function t(key, vars) {
    return typeof window.t === "function" ? window.t(key, vars) : key;
  }

  function translateOrFallback(key, fallback) {
    if (!key) return fallback || "";
    const val = t(key);
    return val !== key ? val : (fallback || "");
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

  const STORAGE_KEY = "mathPhysicsLab.activeTopicId";
  const SIDEBAR_GROUPS_KEY = "mathPhysicsLab.sidebarGroups";
  const THEME_STORAGE_KEY = "mathPhysicsLab.theme";
  const COLOR_STORAGE_PREFIX = "mathPhysicsLab.plotColor.";
  const DEFAULT_PLOT_COLOR = "#38bdf8";
  const PRESET_COLORS = [
    "#38bdf8", // Sky Blue
    "#34d399", // Emerald
    "#f59e0b", // Amber
    "#f472b6", // Pink
    "#a78bfa", // Violet
    "#f87171"  // Coral Red
  ];

  const BASE_SCALE = 32;
  const MIN_ZOOM = 0.15;
  const MAX_ZOOM = 8;
  const ZOOM_STEP_FACTOR = 1.25;

  let activeTopic = null;
  let paramTabs = [];
  let activeTabIndex = 0;
  let nextTabNumber = 1;
  let params = {};
  let simState = {};
  let isPlaying = true;
  let lastTimestamp = 0;
  let syncParamUI = {};
  let viewState = { zoom: 1, offsetX: 0, offsetY: 0 };
  let pointHitTargets = {};
  const pointEditor = {
    isOpen: false,
    tabIndex: -1,
    dirtyField: null,
    suppressBlur: false
  };

  // Resize canvas cleanly for crisp HiDPI rendering
  function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resizeCanvas);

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

  function renderMathTo(el, latex) {
    if (!el) return;
    if (!latex) {
      el.textContent = "";
      return;
    }
    if (window.katex) {
      window.katex.render(latex, el, { throwOnError: false });
    } else {
      el.textContent = latex;
    }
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
    const groups = topicNav.querySelectorAll(".nav-group");
    groups.forEach(groupEl => {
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

  // Build Sidebar Navigation grouped into collapsible family submodules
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
          document.getElementById("sidebar").classList.remove("open");
        });
        itemsContainer.appendChild(btn);
      });

      groupEl.appendChild(toggleBtn);
      groupEl.appendChild(itemsContainer);
      topicNav.appendChild(groupEl);
    });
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

    const byId = window.LAB_TOPICS.findIndex(t => t.id === savedId);
    if (byId !== -1) return byId;

    const asNum = Number(savedId);
    if (!Number.isNaN(asNum) && asNum >= 0 && asNum < window.LAB_TOPICS.length) {
      return asNum;
    }
    return 0;
  }

  function getSavedPlotColor(topic) {
    const fallback = topic.defaultColor || DEFAULT_PLOT_COLOR;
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
    return Boolean(topic && !topic.animated && typeof topic.renderBackground === "function");
  }

  function updateZoomUI() {
    const enabled = supportsCoordinateZoom(activeTopic);
    if (canvasZoomControls) {
      canvasZoomControls.style.display = enabled ? "flex" : "none";
    }
    if (zoomResetBtn) {
      zoomResetBtn.textContent = `${Math.round(viewState.zoom * 100)}%`;
    }
    canvas.style.cursor = enabled ? "grab" : "default";
  }

  function resetView() {
    viewState = { zoom: 1, offsetX: 0, offsetY: 0 };
    updateZoomUI();
  }

  function zoomAt(factor, anchorX, anchorY) {
    if (!supportsCoordinateZoom(activeTopic)) return;
    const width = canvas.parentElement.clientWidth;
    const height = canvas.parentElement.clientHeight;
    const ax = anchorX !== undefined ? anchorX : width / 2;
    const ay = anchorY !== undefined ? anchorY : height / 2;
    const oldZoom = viewState.zoom;
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, oldZoom * factor));
    if (Math.abs(nextZoom - oldZoom) < 1e-6) return;

    const ratio = nextZoom / oldZoom;
    const oldCx = width / 2 + viewState.offsetX;
    const oldCy = height / 2 + viewState.offsetY;
    const newCx = ax - (ax - oldCx) * ratio;
    const newCy = ay - (ay - oldCy) * ratio;

    viewState.zoom = nextZoom;
    viewState.offsetX = newCx - width / 2;
    viewState.offsetY = newCy - height / 2;
    updateZoomUI();
  }

  function getNiceGridStep(scalePx) {
    const minPx = 48;
    const raw = minPx / Math.max(scalePx, 1);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    if (norm <= 1) return 1 * mag;
    if (norm <= 2) return 2 * mag;
    if (norm <= 5) return 5 * mag;
    return 10 * mag;
  }

  function formatAxisTick(val) {
    if (Math.abs(val) < 1e-9) return "0";
    return Number(val.toPrecision(6)).toString();
  }

  window.getCoordinateMetrics = function (width, height, view) {
    const zoom = view && Number.isFinite(view.zoom) ? view.zoom : 1;
    const offsetX = view && Number.isFinite(view.offsetX) ? view.offsetX : 0;
    const offsetY = view && Number.isFinite(view.offsetY) ? view.offsetY : 0;
    return {
      scale: BASE_SCALE * zoom,
      cx: width / 2 + offsetX,
      cy: height / 2 + offsetY
    };
  };

  window.renderCoordinateGrid = function (ctx, width, height, view, showTicks) {
    const { scale, cx, cy } = window.getCoordinateMetrics(width, height, view);
    const themeColors = window.getLabThemeColors
      ? window.getLabThemeColors()
      : { grid: "#1e293b", axes: "#64748b", ticks: "#64748b" };

    const step = getNiceGridStep(scale);
    const xMin = (0 - cx) / scale;
    const xMax = (width - cx) / scale;
    const yMin = (cy - height) / scale;
    const yMax = cy / scale;

    const startXUnit = Math.floor(xMin / step) * step;
    const startYUnit = Math.floor(yMin / step) * step;

    // Grid lines
    ctx.strokeStyle = themeColors.grid;
    ctx.lineWidth = 1;
    for (let ux = startXUnit; ux <= xMax + step * 0.5; ux += step) {
      const px = cx + ux * scale;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
      ctx.stroke();
    }
    for (let uy = startYUnit; uy <= yMax + step * 0.5; uy += step) {
      const py = cy - uy * scale;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
      ctx.stroke();
    }

    // Axes
    ctx.strokeStyle = themeColors.axes;
    ctx.lineWidth = 2;
    if (cy >= 0 && cy <= height) {
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.lineTo(width, cy);
      ctx.stroke();
    }
    if (cx >= 0 && cx <= width) {
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, height);
      ctx.stroke();
    }

    // Adaptive axis ticks
    if (showTicks !== false) {
      ctx.fillStyle = themeColors.ticks;
      ctx.font = "11px monospace";

      const xLabelY = Math.min(Math.max(cy + 14, 14), height - 6);
      for (let ux = startXUnit; ux <= xMax + step * 0.5; ux += step) {
        if (Math.abs(ux) < step * 1e-4) continue;
        const px = cx + ux * scale;
        if (px > 18 && px < width - 18) {
          ctx.fillText(formatAxisTick(ux), px - 8, xLabelY);
        }
      }

      const yLabelX = Math.min(Math.max(cx + 6, 6), width - 38);
      for (let uy = startYUnit; uy <= yMax + step * 0.5; uy += step) {
        if (Math.abs(uy) < step * 1e-4) continue;
        const py = cy - uy * scale;
        if (py > 14 && py < height - 10) {
          ctx.fillText(formatAxisTick(uy), yLabelX, py + 4);
        }
      }
    }
  };

  window.renderAsymptotes = function (ctx, width, height, view, asymptotes) {
    if (!asymptotes) return;
    const { scale, cx, cy } = window.getCoordinateMetrics(width, height, view);
    const isLight = document.documentElement.dataset.theme === "light";
    const stroke = asymptotes.color || (isLight ? "rgba(100, 116, 139, 0.5)" : "rgba(148, 163, 184, 0.38)");

    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([6, 5]);

    if (Array.isArray(asymptotes.vertical)) {
      asymptotes.vertical.forEach(vx => {
        if (!Number.isFinite(vx)) return;
        const px = cx + vx * scale;
        if (px < -10 || px > width + 10) return;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, height);
        ctx.stroke();
      });
    }

    if (Array.isArray(asymptotes.horizontal)) {
      asymptotes.horizontal.forEach(hy => {
        if (!Number.isFinite(hy)) return;
        const py = cy - hy * scale;
        if (py < -10 || py > height + 10) return;
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(width, py);
        ctx.stroke();
      });
    }

    ctx.restore();
  };

  function formatPointNumber(val, zoom) {
    const decimals = zoom >= 2.5 ? 3 : 2;
    const threshold = Math.pow(10, -decimals) * 0.5;
    const clean = Math.abs(val) < threshold ? 0 : val;
    return clean.toFixed(decimals);
  }

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  window.renderCurvePoint = function (ctx, width, height, opts) {
    if (!opts) return;
    const view = opts.view;
    const zoom = view && Number.isFinite(view.zoom) ? view.zoom : 1;
    const { scale, cx, cy } = window.getCoordinateMetrics(width, height, view);
    const px = cx + opts.x * scale;
    const py = cy - opts.y * scale;

    if (px < -30 || px > width + 30 || py < -30 || py > height + 30) return;

    const isLight = document.documentElement.dataset.theme === "light";
    const color = opts.color || DEFAULT_PLOT_COLOR;
    const isActive = opts.isActive !== false;
    const emphasized = Boolean(opts.isHovered || opts.isDragging);
    const labelEmphasized = Boolean(opts.isLabelHovered);
    const radius = emphasized ? 7.5 : (isActive ? 6 : 5);

    ctx.save();
    ctx.globalAlpha = isActive || emphasized ? 1 : 0.88;

    // Contrast halo separating point from its same-colored curve
    ctx.fillStyle = isLight ? "#ffffff" : "#0b1120";
    ctx.beginPath();
    ctx.arc(px, py, radius + 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Curve-colored point fill
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();

    if (emphasized || isActive) {
      ctx.strokeStyle = isLight ? "rgba(15, 23, 42, 0.35)" : "rgba(255, 255, 255, 0.6)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Floating (x; y) coordinate pill next to the point
    const labelText = `(${formatPointNumber(opts.x, zoom)}; ${formatPointNumber(opts.y, zoom)})`;
    ctx.font = "600 12px monospace";
    const textWidth = ctx.measureText(labelText).width;
    const padX = 8;
    const boxW = textWidth + padX * 2;
    const boxH = 22;

    let lx = px + 12;
    if (lx + boxW > width - 6) {
      lx = px - boxW - 12;
    }
    lx = Math.max(6, Math.min(width - boxW - 6, lx));

    let ly = py - boxH - 10;
    if (ly < 6) {
      ly = py + 12;
    }
    ly = Math.max(6, Math.min(height - boxH - 6, ly));

    if (opts.tabIndex !== undefined && opts.tabIndex !== null) {
      pointHitTargets[opts.tabIndex] = { px, py, radius, lx, ly, boxW, boxH };
    }

    if (!opts.hideLabel) {
      drawRoundedRectPath(ctx, lx, ly, boxW, boxH, 6);
      ctx.fillStyle = isLight ? "rgba(255, 255, 255, 0.94)" : "rgba(15, 23, 42, 0.92)";
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = isActive || emphasized || labelEmphasized ? 1.8 : 1.1;
      ctx.stroke();

      ctx.fillStyle = isLight ? "#0f172a" : "#f1f5f9";
      ctx.textBaseline = "middle";
      ctx.fillText(labelText, lx + padX, ly + boxH / 2 + 0.5);
    }

    ctx.restore();
  };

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
    const used = new Set(paramTabs.map(t => (t.params.plotColor || "").toLowerCase()));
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
      dot.style.backgroundColor = tab.params.plotColor || DEFAULT_PLOT_COLOR;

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
    if (pointEditor.isOpen && pointEditor.tabIndex !== tabIdx) {
      closePointLabelEditor();
    }
    activeTabIndex = tabIdx;
    params = paramTabs[activeTabIndex].params;
    renderParamTabs();
    renderParamControls();
    updateFormulaAndReadout();
  }

  function removeParamTab(tabIdx) {
    if (paramTabs.length <= 1) return;
    closePointLabelEditor();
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
  }

  if (resetParamsBtn) {
    resetParamsBtn.addEventListener("click", () => {
      if (!activeTopic || !Array.isArray(activeTopic.sliders)) return;
      closePointLabelEditor();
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
      if (activeTopic.onParamChange) {
        activeTopic.onParamChange(params, simState);
      }
      const activeTab = paramTabs[activeTabIndex];
      if (activeTab) {
        activeTab.trackerX = getInitialTrackerX(activeTopic, params);
      }
      if (activeTopic.animated && activeTopic.init) {
        simState = activeTopic.init(params);
      }
      renderParamControls();
      updateFormulaAndReadout();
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
        label: `Graph ${num}`,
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
          currentIdx = (currentIdx + 1) % orderedOptions.length;
          const nextOpt = orderedOptions[currentIdx];
          params[s.id] = nextOpt.value;
          if (activeTopic.onParamChange) {
            activeTopic.onParamChange(params, simState);
          }
          updateActiveTabTrackerOnParamChange(prevParams);
          refreshAllParamUI();
          updateFormulaAndReadout();
        }

        // Clicking anywhere on the toggle panel cycles to the next state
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
        const prevParams = { ...params };
        params[s.id] = val;
        if (activeTopic.onParamChange) {
          activeTopic.onParamChange(params, simState);
        }
        updateActiveTabTrackerOnParamChange(prevParams);
        if (source !== "range") {
          if (val < parseFloat(rangeInput.min)) rangeInput.min = val;
          if (val > parseFloat(rangeInput.max)) rangeInput.max = val;
          rangeInput.value = val;
        }
        if (source !== "text") {
          textInput.value = val;
        }
        textInput.classList.remove("invalid");
        refreshAllParamUI();
        updateFormulaAndReadout();
      }

      rangeInput.addEventListener("input", () => {
        applyValue(parseFloat(rangeInput.value), "range");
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

        let parsed = Number(normalized);
        if (Number.isNaN(parsed) && window.math) {
          try {
            const evaluated = window.math.evaluate(normalized);
            if (typeof evaluated === "number" && Number.isFinite(evaluated)) {
              parsed = Number(evaluated.toPrecision(8));
            }
          } catch (_) {}
        }

        if (!Number.isNaN(parsed) && Number.isFinite(parsed)) {
          applyValue(parsed, "text");
        } else {
          textInput.classList.add("invalid");
        }
      });

      textInput.addEventListener("blur", () => {
        textInput.classList.remove("invalid");
        textInput.value = params[s.id];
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

  function selectTopic(index) {
    closePointLabelEditor();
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

    // Reset parameter tabs for each topic (starts with 1 default tab)
    activeTabIndex = 0;
    nextTabNumber = 1;
    const firstNum = nextTabNumber++;
    const initialParams = createDefaultParams(activeTopic, getSavedPlotColor(activeTopic));
    paramTabs = [
      {
        id: firstNum,
        label: `Graph ${firstNum}`,
        params: initialParams,
        trackerX: getInitialTrackerX(activeTopic, initialParams)
      }
    ];
    params = paramTabs[0].params;

    renderParamTabs();
    renderParamControls();
    resetView();

    // Show Play/Pause/Reset only for animated physics topics
    simTransportControls.style.display = activeTopic.animated ? "flex" : "none";
    simTransportControls.style.gap = "8px";
    isPlaying = true;
    playPauseBtn.textContent = t("ui.pause");

    simState = activeTopic.init ? activeTopic.init(params) : {};
    updateFormulaAndReadout();
    resizeCanvas();
  }

  let lastCanvasFormulaKey = "";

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
      : [{ id: 1, label: "Formula", params }];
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
      dot.style.backgroundColor = tab.params.plotColor || DEFAULT_PLOT_COLOR;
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
  }

  function updateFormulaAndReadout() {
    if (!activeTopic) return;
    renderGenericFormula();
    renderMath(activeTopic.getFormulaLatex(params));
    liveValuesDisplay.innerHTML = activeTopic.getLiveValuesHTML
      ? activeTopic.getLiveValuesHTML(params, simState)
      : "";
    renderCanvasFormulas();
  }

  playPauseBtn.addEventListener("click", () => {
    isPlaying = !isPlaying;
    playPauseBtn.textContent = isPlaying ? t("ui.pause") : t("ui.play");
  });

  resetSimBtn.addEventListener("click", () => {
    if (activeTopic && activeTopic.init) {
      simState = activeTopic.init(params);
      updateFormulaAndReadout();
    }
  });

  if (zoomInBtn) {
    zoomInBtn.addEventListener("click", () => zoomAt(ZOOM_STEP_FACTOR));
  }
  if (zoomOutBtn) {
    zoomOutBtn.addEventListener("click", () => zoomAt(1 / ZOOM_STEP_FACTOR));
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

  let isPanning = false;
  let draggingTabIndex = -1;
  let hoveredTabIndex = -1;
  let hoveredLabelTabIndex = -1;
  let panLastX = 0;
  let panLastY = 0;

  function formatEditorCoord(val) {
    if (!Number.isFinite(val)) return "0";
    if (Math.abs(val) < 1e-9) return "0";
    return Number(val.toFixed(4)).toString();
  }

  function parseCoordinateInput(raw) {
    const normalized = String(raw || "").trim().replace(/,/g, ".");
    if (!normalized) return NaN;
    let parsed = Number(normalized);
    if (Number.isNaN(parsed) && window.math) {
      try {
        const evaluated = window.math.evaluate(normalized);
        if (typeof evaluated === "number" && Number.isFinite(evaluated)) {
          parsed = evaluated;
        }
      } catch (_) {}
    }
    return Number.isFinite(parsed) ? parsed : NaN;
  }

  function centerViewOnPoint(x, y) {
    if (!supportsCoordinateZoom(activeTopic) || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const width = canvas.parentElement.clientWidth;
    const height = canvas.parentElement.clientHeight;
    const { scale, cx, cy } = window.getCoordinateMetrics(width, height, viewState);
    const px = cx + x * scale;
    const py = cy - y * scale;
    const marginX = Math.min(36, width * 0.15);
    const marginY = Math.min(36, height * 0.15);

    if (
      px >= marginX &&
      px <= width - marginX &&
      py >= marginY &&
      py <= height - marginY
    ) {
      return;
    }

    viewState.offsetX = -x * scale;
    viewState.offsetY = y * scale;
  }

  function positionPointLabelEditor() {
    if (!pointEditor.isOpen || !pointLabelEditor || !activeTopic) return;
    const tab = paramTabs[pointEditor.tabIndex];
    if (!tab || typeof activeTopic.evaluateAtX !== "function") {
      closePointLabelEditor();
      return;
    }

    const width = canvas.parentElement.clientWidth;
    const height = canvas.parentElement.clientHeight;
    const { scale, cx, cy } = window.getCoordinateMetrics(width, height, viewState);
    const tx = typeof activeTopic.clampTrackerX === "function"
      ? activeTopic.clampTrackerX(tab.trackerX, tab.params)
      : tab.trackerX;
    const ty = activeTopic.evaluateAtX(tx, tab.params);
    const px = cx + tx * scale;
    const py = cy - ty * scale;

    const editorW = pointLabelEditor.offsetWidth || 156;
    const editorH = pointLabelEditor.offsetHeight || 30;

    let lx = px + 12;
    if (lx + editorW > width - 6) {
      lx = px - editorW - 12;
    }
    lx = Math.max(6, Math.min(width - editorW - 6, lx));

    let ly = py - editorH - 10;
    if (ly < 6) {
      ly = py + 12;
    }
    ly = Math.max(6, Math.min(height - editorH - 6, ly));

    pointLabelEditor.style.left = `${lx}px`;
    pointLabelEditor.style.top = `${ly}px`;
    pointLabelEditor.style.borderColor = tab.params.plotColor || DEFAULT_PLOT_COLOR;
  }

  function closePointLabelEditor() {
    if (!pointEditor.isOpen) return;
    pointEditor.suppressBlur = true;
    pointEditor.isOpen = false;
    pointEditor.tabIndex = -1;
    pointEditor.dirtyField = null;
    if (pointEditorX) pointEditorX.classList.remove("invalid");
    if (pointEditorY) pointEditorY.classList.remove("invalid");
    if (pointLabelEditor) pointLabelEditor.style.display = "none";
    pointEditor.suppressBlur = false;
  }

  function openPointLabelEditor(tabIdx, focusField) {
    if (!pointLabelEditor || !pointEditorX || !pointEditorY || !activeTopic) return;
    const tab = paramTabs[tabIdx];
    if (!tab || typeof activeTopic.evaluateAtX !== "function") return;

    if (tabIdx !== activeTabIndex) {
      switchParamTab(tabIdx);
    }

    const tx = typeof activeTopic.clampTrackerX === "function"
      ? activeTopic.clampTrackerX(tab.trackerX, tab.params)
      : tab.trackerX;
    const ty = activeTopic.evaluateAtX(tx, tab.params);

    pointEditor.suppressBlur = true;
    pointEditor.isOpen = true;
    pointEditor.tabIndex = tabIdx;
    pointEditor.dirtyField = null;

    pointEditorX.value = formatEditorCoord(tx);
    pointEditorY.value = formatEditorCoord(ty);
    pointEditorX.classList.remove("invalid");
    pointEditorY.classList.remove("invalid");

    pointLabelEditor.style.display = "inline-flex";
    positionPointLabelEditor();

    const targetInput = focusField === "y" ? pointEditorY : pointEditorX;
    pointEditor.suppressBlur = false;
    targetInput.focus();
    targetInput.select();
  }

  function applyPointEditorField(field) {
    if (!pointEditor.isOpen || !activeTopic) return false;
    const tab = paramTabs[pointEditor.tabIndex];
    if (!tab || typeof activeTopic.evaluateAtX !== "function") return false;

    const inputEl = field === "y" ? pointEditorY : pointEditorX;
    const parsed = parseCoordinateInput(inputEl.value);
    if (!Number.isFinite(parsed)) {
      inputEl.classList.add("invalid");
      return false;
    }

    let nextX;
    if (field === "x") {
      const check = typeof activeTopic.validateTrackerX === "function"
        ? activeTopic.validateTrackerX(parsed, tab.params)
        : { valid: Number.isFinite(parsed), x: parsed };
      if (!check.valid) {
        pointEditorX.classList.add("invalid");
        return false;
      }
      nextX = check.x;
    } else {
      const solved = typeof activeTopic.solveXForY === "function"
        ? activeTopic.solveXForY(parsed, tab.params, tab.trackerX)
        : { valid: false };
      if (!solved.valid) {
        pointEditorY.classList.add("invalid");
        return false;
      }
      nextX = solved.x;
    }

    const nextY = activeTopic.evaluateAtX(nextX, tab.params);
    tab.trackerX = nextX;
    centerViewOnPoint(nextX, nextY);

    pointEditorX.value = formatEditorCoord(nextX);
    pointEditorY.value = formatEditorCoord(nextY);
    pointEditorX.classList.remove("invalid");
    pointEditorY.classList.remove("invalid");
    pointEditor.dirtyField = null;
    positionPointLabelEditor();
    return true;
  }

  function setupPointEditorEvents() {
    if (!pointEditorX || !pointEditorY) return;

    [
      { el: pointEditorX, field: "x" },
      { el: pointEditorY, field: "y" }
    ].forEach(({ el, field }) => {
      el.addEventListener("input", () => {
        pointEditorX.classList.remove("invalid");
        pointEditorY.classList.remove("invalid");
        pointEditor.dirtyField = field;
      });

      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const ok = applyPointEditorField(field);
          if (ok) {
            closePointLabelEditor();
          }
        } else if (e.key === "Escape") {
          e.preventDefault();
          closePointLabelEditor();
        }
      });

      el.addEventListener("blur", (e) => {
        if (!pointEditor.isOpen || pointEditor.suppressBlur) return;
        const nextTarget = e.relatedTarget;
        const movingToOtherInput = nextTarget === pointEditorX || nextTarget === pointEditorY;

        if (pointEditor.dirtyField === field) {
          const ok = applyPointEditorField(field);
          if (ok) {
            if (movingToOtherInput) {
              requestAnimationFrame(() => {
                if (pointEditor.isOpen) {
                  positionPointLabelEditor();
                  nextTarget.select();
                }
              });
            } else {
              closePointLabelEditor();
            }
          } else if (movingToOtherInput) {
            requestAnimationFrame(() => {
              if (pointEditor.isOpen) {
                el.focus();
                el.select();
              }
            });
          }
          return;
        }

        if (!movingToOtherInput) {
          closePointLabelEditor();
        }
      });
    });
  }
  setupPointEditorEvents();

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
    const { scale, cx, cy } = window.getCoordinateMetrics(width, height, viewState);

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

  canvas.addEventListener("pointerdown", (e) => {
    if (!supportsCoordinateZoom(activeTopic) || e.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const hitIdx = findPointAtScreenPos(mx, my);
    if (hitIdx !== -1) {
      closePointLabelEditor();
      draggingTabIndex = hitIdx;
      hoveredTabIndex = hitIdx;
      hoveredLabelTabIndex = -1;
      if (hitIdx !== activeTabIndex) {
        switchParamTab(hitIdx);
      }
      canvas.style.cursor = "grabbing";
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (_) {}
      return;
    }

    const labelHitIdx = findLabelAtScreenPos(mx, my);
    if (labelHitIdx !== -1) {
      e.preventDefault();
      const target = pointHitTargets[labelHitIdx];
      const focusField = target && mx > target.lx + target.boxW * 0.52 ? "y" : "x";
      openPointLabelEditor(labelHitIdx, focusField);
      return;
    }

    if (pointEditor.isOpen) {
      return;
    }

    isPanning = true;
    panLastX = e.clientX;
    panLastY = e.clientY;
    canvas.style.cursor = "grabbing";
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {}
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!supportsCoordinateZoom(activeTopic)) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (draggingTabIndex !== -1) {
      const tab = paramTabs[draggingTabIndex];
      if (!tab) return;
      const width = canvas.parentElement.clientWidth;
      const height = canvas.parentElement.clientHeight;
      const { scale, cx } = window.getCoordinateMetrics(width, height, viewState);
      const rawX = (mx - cx) / scale;
      tab.trackerX = typeof activeTopic.clampTrackerX === "function"
        ? activeTopic.clampTrackerX(rawX, tab.params)
        : rawX;
      return;
    }

    if (isPanning) {
      const dx = e.clientX - panLastX;
      const dy = e.clientY - panLastY;
      panLastX = e.clientX;
      panLastY = e.clientY;
      viewState.offsetX += dx;
      viewState.offsetY += dy;
      return;
    }

    hoveredTabIndex = findPointAtScreenPos(mx, my);
    hoveredLabelTabIndex = hoveredTabIndex === -1 ? findLabelAtScreenPos(mx, my) : -1;
    if (hoveredTabIndex !== -1) {
      canvas.style.cursor = "pointer";
    } else if (hoveredLabelTabIndex !== -1) {
      canvas.style.cursor = "text";
    } else {
      canvas.style.cursor = "grab";
    }
  });

  function endPointerAction(e) {
    if (draggingTabIndex === -1 && !isPanning) return;
    draggingTabIndex = -1;
    isPanning = false;
    if (supportsCoordinateZoom(activeTopic)) {
      if (hoveredTabIndex !== -1) canvas.style.cursor = "pointer";
      else if (hoveredLabelTabIndex !== -1) canvas.style.cursor = "text";
      else canvas.style.cursor = "grab";
    } else {
      canvas.style.cursor = "default";
    }
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch (_) {}
  }

  canvas.addEventListener("pointerup", endPointerAction);
  canvas.addEventListener("pointercancel", endPointerAction);
  canvas.addEventListener("pointerleave", () => {
    if (draggingTabIndex === -1 && !isPanning) {
      hoveredTabIndex = -1;
      hoveredLabelTabIndex = -1;
      if (supportsCoordinateZoom(activeTopic)) {
        canvas.style.cursor = "grab";
      }
    }
  });

  // Main 60fps Render Loop
  function loop(timestamp) {
    const dt = Math.min((timestamp - lastTimestamp) / 1000, 0.05) || 0.016;
    lastTimestamp = timestamp;

    if (activeTopic) {
      const width = canvas.parentElement.clientWidth;
      const height = canvas.parentElement.clientHeight;

      if (activeTopic.animated && isPlaying && activeTopic.step) {
        activeTopic.step(dt, params, simState, width, height);
        updateFormulaAndReadout();
      }

      ctx.clearRect(0, 0, width, height);
      pointHitTargets = {};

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
              hideLabel: pointEditor.isOpen && pointEditor.tabIndex === idx,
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
            hideLabel: pointEditor.isOpen && pointEditor.tabIndex === activeTabIndex,
            tabIndex: activeTabIndex
          }
        );
        overlayReadout.textContent = multi && activeTab && readoutText
          ? `${getTabLabel(activeTab)} • ${readoutText}`
          : (readoutText || "");

        if (pointEditor.isOpen) {
          positionPointLabelEditor();
        }
      } else {
        const readoutText = activeTopic.render(ctx, width, height, params, simState);
        overlayReadout.textContent = readoutText || "";
      }
    }

    requestAnimationFrame(loop);
  }

  // Scientific Calculator Logic (using Math.js)
  const calcDrawer = document.getElementById("calculatorDrawer");
  const calcInput = document.getElementById("calcInput");
  const calcResult = document.getElementById("calcResult");
  const calcHistory = document.getElementById("calcHistory");

  document.getElementById("calcToggleBtn").addEventListener("click", () => {
    calcDrawer.classList.toggle("hidden");
    if (!calcDrawer.classList.contains("hidden")) calcInput.focus();
  });

  document.getElementById("closeCalcBtn").addEventListener("click", () => {
    calcDrawer.classList.add("hidden");
  });

  function evaluateCalc() {
    const expr = calcInput.value.trim();
    if (!expr) return;
    try {
      const res = window.math.evaluate(expr);
      const formatted = typeof res === "number" ? Number(res.toPrecision(10)).toString() : res.toString();
      calcResult.dataset.isError = "false";
      calcResult.textContent = `= ${formatted}`;
      const entry = document.createElement("div");
      entry.textContent = `${expr} = ${formatted}`;
      calcHistory.appendChild(entry);
      calcHistory.scrollTop = calcHistory.scrollHeight;
    } catch (err) {
      calcResult.dataset.isError = "true";
      calcResult.textContent = t("ui.calcError");
    }
  }

  calcInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") evaluateCalc();
  });

  document.querySelectorAll(".calc-keypad button").forEach(btn => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.action;
      const insert = btn.dataset.insert;
      if (action === "clear") {
        calcInput.value = "";
        calcResult.dataset.isError = "false";
        calcResult.textContent = "= 0";
      } else if (action === "eval") {
        evaluateCalc();
      } else if (insert) {
        calcInput.value += insert;
        calcInput.focus();
      }
    });
  });

  // Theme Toggle (Light / Dark)
  const themeToggleBtn = document.getElementById("themeToggleBtn");

  window.getLabThemeColors = function () {
    const isLight = document.documentElement.dataset.theme === "light";
    return isLight
      ? {
          isLight: true,
          grid: "#e2e8f0",
          axes: "#64748b",
          ticks: "#475569",
          accentPoint: "#059669",
          ground: "#94a3b8",
          fieldStroke: "rgba(71, 85, 105, 0.32)",
          fieldFill: "rgba(71, 85, 105, 0.45)"
        }
      : {
          isLight: false,
          grid: "#1e293b",
          axes: "#64748b",
          ticks: "#64748b",
          accentPoint: "#34d399",
          ground: "#475569",
          fieldStroke: "rgba(148, 163, 184, 0.25)",
          fieldFill: "rgba(148, 163, 184, 0.35)"
        };
  };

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

  // Mobile sidebar toggle
  document.getElementById("menuToggle").addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("open");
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
      playPauseBtn.textContent = isPlaying ? t("ui.pause") : t("ui.play");
      renderParamTabs();
      renderParamControls();
      lastCanvasFormulaKey = "";
      updateFormulaAndReadout();
    }

    if (calcResult && calcResult.dataset.isError === "true") {
      calcResult.textContent = t("ui.calcError");
    }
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
  // Ensure KaTeX renders formulas once deferred KaTeX script finishes loading
  if (!window.katex) {
    window.addEventListener("load", () => {
      renderGenericFormula();
      if (activeTopic) {
        renderMath(activeTopic.getFormulaLatex(params));
        renderCanvasFormulas();
      }
    });
  }
  requestAnimationFrame(loop);
})();