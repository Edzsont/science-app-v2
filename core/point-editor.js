(function () {
  window.LabCore = window.LabCore || {};

  const MAX_SAFE_COORD = 1e6;

  function formatEditorCoord(val) {
    if (!Number.isFinite(val)) return "0";
    if (Math.abs(val) < 1e-9) return "0";
    return Number(val.toFixed(4)).toString();
  }

  function createPointEditor(deps) {
    const pointLabelEditor = document.getElementById("pointLabelEditor");
    const pointEditorX = document.getElementById("pointEditorX");
    const pointEditorY = document.getElementById("pointEditorY");
    const { utils, canvas: canvasEngine } = window.LabCore;

    const state = {
      isOpen: false,
      tabIndex: -1,
      dirtyField: null,
      suppressBlur: false
    };

    function position() {
      if (!state.isOpen || !pointLabelEditor) return;
      const ctxData = deps.getContext();
      const { activeTopic, paramTabs, viewState, canvas } = ctxData;
      if (!activeTopic) return;
      const tab = paramTabs[state.tabIndex];
      if (!tab || typeof activeTopic.evaluateAtX !== "function") {
        close();
        return;
      }

      const width = canvas.parentElement.clientWidth;
      const height = canvas.parentElement.clientHeight;
      const { scale, cx, cy } = canvasEngine.getCoordinateMetrics(width, height, viewState);
      const tx =
        typeof activeTopic.clampTrackerX === "function"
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
      pointLabelEditor.style.borderColor =
        tab.params.plotColor || canvasEngine.DEFAULT_PLOT_COLOR;
    }

    function close() {
      if (!state.isOpen) return;
      state.suppressBlur = true;
      state.isOpen = false;
      state.tabIndex = -1;
      state.dirtyField = null;
      if (pointEditorX) pointEditorX.classList.remove("invalid");
      if (pointEditorY) pointEditorY.classList.remove("invalid");
      if (pointLabelEditor) pointLabelEditor.style.display = "none";
      state.suppressBlur = false;
      if (deps.onRenderNeeded) deps.onRenderNeeded();
    }

    function open(tabIdx, focusField) {
      if (!pointLabelEditor || !pointEditorX || !pointEditorY) return;
      const ctxData = deps.getContext();
      const { activeTopic, paramTabs, activeTabIndex } = ctxData;
      if (!activeTopic) return;
      const tab = paramTabs[tabIdx];
      if (!tab || typeof activeTopic.evaluateAtX !== "function") return;

      if (tabIdx !== activeTabIndex && deps.switchParamTab) {
        deps.switchParamTab(tabIdx);
      }

      const tx =
        typeof activeTopic.clampTrackerX === "function"
          ? activeTopic.clampTrackerX(tab.trackerX, tab.params)
          : tab.trackerX;
      const ty = activeTopic.evaluateAtX(tx, tab.params);

      state.suppressBlur = true;
      state.isOpen = true;
      state.tabIndex = tabIdx;
      state.dirtyField = null;

      pointEditorX.value = formatEditorCoord(tx);
      pointEditorY.value = formatEditorCoord(ty);
      pointEditorX.classList.remove("invalid");
      pointEditorY.classList.remove("invalid");

      pointLabelEditor.style.display = "inline-flex";
      position();

      const targetInput = focusField === "y" ? pointEditorY : pointEditorX;
      state.suppressBlur = false;
      targetInput.focus();
      targetInput.select();
      if (deps.onRenderNeeded) deps.onRenderNeeded();
    }

    function centerViewOnPoint(x, y) {
      const { activeTopic, viewState, canvas } = deps.getContext();
      if (
        !deps.supportsCoordinateZoom(activeTopic) ||
        !Number.isFinite(x) ||
        !Number.isFinite(y)
      ) {
        return;
      }
      const width = canvas.parentElement.clientWidth;
      const height = canvas.parentElement.clientHeight;
      const { scale, cx, cy } = canvasEngine.getCoordinateMetrics(width, height, viewState);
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

      viewState.offsetX = canvasEngine.clampOffset(-x * scale);
      viewState.offsetY = canvasEngine.clampOffset(y * scale);
    }

    function applyField(field) {
      if (!state.isOpen) return false;
      const { activeTopic, paramTabs } = deps.getContext();
      if (!activeTopic) return false;
      const tab = paramTabs[state.tabIndex];
      if (!tab || typeof activeTopic.evaluateAtX !== "function") return false;

      const inputEl = field === "y" ? pointEditorY : pointEditorX;
      const parsed = utils.parseNumericInput(inputEl.value);
      if (!Number.isFinite(parsed) || Math.abs(parsed) > MAX_SAFE_COORD) {
        inputEl.classList.add("invalid");
        return false;
      }

      let nextX;
      if (field === "x") {
        const check =
          typeof activeTopic.validateTrackerX === "function"
            ? activeTopic.validateTrackerX(parsed, tab.params)
            : { valid: Number.isFinite(parsed), x: parsed };
        if (!check.valid || !Number.isFinite(check.x) || Math.abs(check.x) > MAX_SAFE_COORD) {
          pointEditorX.classList.add("invalid");
          return false;
        }
        nextX = check.x;
      } else {
        const solved =
          typeof activeTopic.solveXForY === "function"
            ? activeTopic.solveXForY(parsed, tab.params, tab.trackerX)
            : { valid: false };
        if (!solved.valid || !Number.isFinite(solved.x) || Math.abs(solved.x) > MAX_SAFE_COORD) {
          pointEditorY.classList.add("invalid");
          return false;
        }
        nextX = solved.x;
      }

      const nextY = activeTopic.evaluateAtX(nextX, tab.params);
      if (!Number.isFinite(nextY) || Math.abs(nextY) > MAX_SAFE_COORD) {
        inputEl.classList.add("invalid");
        return false;
      }

      tab.trackerX = nextX;
      centerViewOnPoint(nextX, nextY);

      pointEditorX.value = formatEditorCoord(nextX);
      pointEditorY.value = formatEditorCoord(nextY);
      pointEditorX.classList.remove("invalid");
      pointEditorY.classList.remove("invalid");
      state.dirtyField = null;
      position();
      if (deps.onRenderNeeded) deps.onRenderNeeded();
      return true;
    }

    if (pointEditorX && pointEditorY) {
      [
        { el: pointEditorX, field: "x" },
        { el: pointEditorY, field: "y" }
      ].forEach(({ el, field }) => {
        el.addEventListener("input", () => {
          pointEditorX.classList.remove("invalid");
          pointEditorY.classList.remove("invalid");
          state.dirtyField = field;
        });

        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (applyField(field)) {
              close();
            }
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            close();
          }
        });

        el.addEventListener("blur", (e) => {
          if (!state.isOpen || state.suppressBlur) return;
          const nextTarget = e.relatedTarget;
          const movingToOtherInput =
            nextTarget === pointEditorX || nextTarget === pointEditorY;

          if (state.dirtyField === field) {
            const ok = applyField(field);
            if (ok) {
              if (movingToOtherInput) {
                requestAnimationFrame(() => {
                  if (state.isOpen) {
                    position();
                    nextTarget.select();
                  }
                });
              } else {
                close();
              }
            } else if (movingToOtherInput) {
              requestAnimationFrame(() => {
                if (state.isOpen) {
                  el.focus();
                  el.select();
                }
              });
            }
            return;
          }

          if (!movingToOtherInput) {
            close();
          }
        });
      });
    }

    return {
      isOpen: () => state.isOpen,
      getTabIndex: () => state.tabIndex,
      open,
      close,
      position
    };
  }

  window.LabCore.pointEditor = { create: createPointEditor };
})();
