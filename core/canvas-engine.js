(function () {
  window.LabCore = window.LabCore || {};

  const BASE_SCALE = 32;
  const MIN_ZOOM = 0.15;
  const MAX_ZOOM = 8;
  const ZOOM_STEP_FACTOR = 1.25;
  const DEFAULT_PLOT_COLOR = "#38bdf8";
  const MAX_SAFE_VIEW_OFFSET = 1e8;

  function clampOffset(val) {
    if (!Number.isFinite(val)) return 0;
    return Math.max(-MAX_SAFE_VIEW_OFFSET, Math.min(MAX_SAFE_VIEW_OFFSET, val));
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
    if (!Number.isFinite(val) || Math.abs(val) < 1e-9) return "0";
    return Number(val.toPrecision(6)).toString();
  }

  function formatPointNumber(val, zoom) {
    const decimals = zoom >= 2.5 ? 3 : 2;
    return window.formatLabFixed
      ? window.formatLabFixed(val, decimals)
      : Number(val).toFixed(decimals);
  }

  function getCoordinateMetrics(width, height, view) {
    const zoom = view && Number.isFinite(view.zoom) ? view.zoom : 1;
    const offsetX = view && Number.isFinite(view.offsetX) ? clampOffset(view.offsetX) : 0;
    const offsetY = view && Number.isFinite(view.offsetY) ? clampOffset(view.offsetY) : 0;
    return {
      scale: BASE_SCALE * zoom,
      cx: width / 2 + offsetX,
      cy: height / 2 + offsetY
    };
  }

  function renderCoordinateGrid(ctx, width, height, view, showTicks) {
    const { scale, cx, cy } = getCoordinateMetrics(width, height, view);
    const themeColors = window.getLabThemeColors
      ? window.getLabThemeColors()
      : { grid: "#1e293b", axes: "#64748b", ticks: "#64748b" };

    const step = getNiceGridStep(scale);
    const xMin = (0 - cx) / scale;
    const xMax = (width - cx) / scale;
    const yMin = (cy - height) / scale;
    const yMax = cy / scale;

    const maxLinesX = Math.ceil(width / 16) + 8;
    const maxLinesY = Math.ceil(height / 16) + 8;

    const kXStart = Math.floor(xMin / step);
    const kXEnd = Math.min(kXStart + maxLinesX, Math.ceil(xMax / step));
    const kYStart = Math.floor(yMin / step);
    const kYEnd = Math.min(kYStart + maxLinesY, Math.ceil(yMax / step));

    // Grid lines using integer index stepping to prevent float-precision infinite loops
    ctx.strokeStyle = themeColors.grid;
    ctx.lineWidth = 1;
    for (let k = kXStart; k <= kXEnd; k++) {
      const ux = k * step;
      const px = cx + ux * scale;
      if (px < -1 || px > width + 1) continue;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
      ctx.stroke();
    }
    for (let k = kYStart; k <= kYEnd; k++) {
      const uy = k * step;
      const py = cy - uy * scale;
      if (py < -1 || py > height + 1) continue;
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
      for (let k = kXStart; k <= kXEnd; k++) {
        const ux = k * step;
        if (Math.abs(ux) < step * 1e-4) continue;
        const px = cx + ux * scale;
        if (px > 18 && px < width - 18) {
          ctx.fillText(formatAxisTick(ux), px - 8, xLabelY);
        }
      }

      const yLabelX = Math.min(Math.max(cx + 6, 6), width - 38);
      for (let k = kYStart; k <= kYEnd; k++) {
        const uy = k * step;
        if (Math.abs(uy) < step * 1e-4) continue;
        const py = cy - uy * scale;
        if (py > 14 && py < height - 10) {
          ctx.fillText(formatAxisTick(uy), yLabelX, py + 4);
        }
      }
    }
  }

  function renderAsymptotes(ctx, width, height, view, asymptotes) {
    if (!asymptotes) return;
    const { scale, cx, cy } = getCoordinateMetrics(width, height, view);
    const isLight =
      typeof document !== "undefined" &&
      document.documentElement.dataset.theme === "light";
    const stroke =
      asymptotes.color ||
      (isLight ? "rgba(100, 116, 139, 0.5)" : "rgba(148, 163, 184, 0.38)");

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

  let activeHitTargets = {};

  function setPointHitTargetsMap(mapObj) {
    activeHitTargets = mapObj || {};
  }

  function renderCurvePoint(ctx, width, height, opts) {
    if (!opts) return;
    const view = opts.view;
    const zoom = view && Number.isFinite(view.zoom) ? view.zoom : 1;
    const { scale, cx, cy } = getCoordinateMetrics(width, height, view);
    const px = cx + opts.x * scale;
    const py = cy - opts.y * scale;

    if (px < -30 || px > width + 30 || py < -30 || py > height + 30) return;

    const isLight =
      typeof document !== "undefined" &&
      document.documentElement.dataset.theme === "light";
    const color = opts.color || DEFAULT_PLOT_COLOR;
    const isActive = opts.isActive !== false;
    const emphasized = Boolean(opts.isHovered || opts.isDragging);
    const labelEmphasized = Boolean(opts.isLabelHovered);
    const radius = emphasized ? 7.5 : isActive ? 6 : 5;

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
      activeHitTargets[opts.tabIndex] = { px, py, radius, lx, ly, boxW, boxH };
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
  }

  // Adaptive horizontal pixel stride prevents aliasing on high-frequency trig curves
  function getWavePixelStep(omega, scale) {
    const cyclesPerPx = (Math.abs(omega) * 1.5) / Math.max(scale, 1);
    if (cyclesPerPx <= 0.18) return 1.5;
    return Math.max(0.25, Math.min(1.5, (0.18 * Math.max(scale, 1)) / Math.max(Math.abs(omega), 1e-6)));
  }

  window.getCoordinateMetrics = getCoordinateMetrics;
  window.renderCoordinateGrid = renderCoordinateGrid;
  window.renderAsymptotes = renderAsymptotes;
  window.renderCurvePoint = renderCurvePoint;

  window.LabCore.canvas = {
    BASE_SCALE,
    MIN_ZOOM,
    MAX_ZOOM,
    ZOOM_STEP_FACTOR,
    DEFAULT_PLOT_COLOR,
    MAX_SAFE_VIEW_OFFSET,
    clampOffset,
    getCoordinateMetrics,
    renderCoordinateGrid,
    renderAsymptotes,
    renderCurvePoint,
    setPointHitTargetsMap,
    getWavePixelStep
  };
})();
