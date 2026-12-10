(function () {
  window.LabCore = window.LabCore || {};

  const BASE_SCALE = 32;
  const MIN_ZOOM = 0.05;
  const MAX_ZOOM = 50;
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
    const decimals = zoom >= 15 ? 4 : zoom >= 2.5 ? 3 : 2;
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

  function renderHoverCurvePoint(ctx, width, height, opts) {
    if (!opts) return;
    const view = opts.view;
    const zoom = view && Number.isFinite(view.zoom) ? view.zoom : 1;
    const { scale, cx, cy } = getCoordinateMetrics(width, height, view);
    const px = cx + opts.x * scale;
    const py = cy - opts.y * scale;

    if (px < -20 || px > width + 20 || py < -20 || py > height + 20) return;

    const isLight =
      typeof document !== "undefined" &&
      document.documentElement.dataset.theme === "light";
    const color = opts.color || DEFAULT_PLOT_COLOR;

    ctx.save();
    // Subtle contrast halo + smaller temporary indicator dot
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = isLight ? "#ffffff" : "#0b1120";
    ctx.beginPath();
    ctx.arc(px, py, 5.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, py, 3.6, 0, Math.PI * 2);
    ctx.fill();

    const labelText = `(${formatPointNumber(opts.x, zoom)}; ${formatPointNumber(opts.y, zoom)})`;
    ctx.font = "600 11px monospace";
    const textWidth = ctx.measureText(labelText).width;
    const padX = 6;
    const boxW = textWidth + padX * 2;
    const boxH = 19;

    let lx = px + 10;
    if (lx + boxW > width - 6) {
      lx = px - boxW - 10;
    }
    lx = Math.max(6, Math.min(width - boxW - 6, lx));

    let ly = py - boxH - 8;
    if (ly < 6) {
      ly = py + 10;
    }
    ly = Math.max(6, Math.min(height - boxH - 6, ly));

    drawRoundedRectPath(ctx, lx, ly, boxW, boxH, 5);
    ctx.fillStyle = isLight ? "rgba(255, 255, 255, 0.9)" : "rgba(15, 23, 42, 0.88)";
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.globalAlpha = 0.96;
    ctx.fillStyle = isLight ? "#0f172a" : "#e2e8f0";
    ctx.textBaseline = "middle";
    ctx.fillText(labelText, lx + padX, ly + boxH / 2 + 0.5);
    ctx.restore();
  }

  function isValidCurveX(topic, x, params) {
    if (!Number.isFinite(x)) return false;
    if (typeof topic.validateTrackerX === "function") {
      return Boolean(topic.validateTrackerX(x, params).valid);
    }
    return true;
  }

  function sameContinuousBranch(topic, params, x0, x1) {
    if (!Number.isFinite(x0) || !Number.isFinite(x1)) return false;
    if (topic.id === "reciprocal-explorer") {
      const s0 = x0 + params.b;
      const s1 = x1 + params.b;
      if (Math.abs(s0) < 1e-6 || Math.abs(s1) < 1e-6) return false;
      return (s0 > 0) === (s1 > 0);
    }
    if (topic.id === "tan-explorer" && window.TrigLabHelpers) {
      const omega = window.TrigLabHelpers.getOmega(params);
      if (Math.abs(omega) >= 1e-6) {
        const b0 = Math.floor((omega * x0 + params.phi - Math.PI / 2) / Math.PI);
        const b1 = Math.floor((omega * x1 + params.phi - Math.PI / 2) / Math.PI);
        return b0 === b1;
      }
    }
    return true;
  }

  function getTopicDomainBoundaries(topic, params) {
    const bounds = [];
    if (topic.id === "sqrt-explorer") {
      const signX = Number(params.signX) < 0 ? -1 : 1;
      bounds.push(-params.b / signX);
    } else if (
      (topic.id === "arcsin-explorer" || topic.id === "arccos-explorer") &&
      window.TrigLabHelpers
    ) {
      const omega = window.TrigLabHelpers.getOmega(params);
      if (Math.abs(omega) >= 1e-9) {
        bounds.push((-1 - params.phi) / omega, (1 - params.phi) / omega);
      }
    }
    return bounds;
  }

  function searchCurve2D(topic, params, width, height, view, mx, my, minPx, maxPx, anchorX) {
    if (!topic || typeof topic.evaluateAtX !== "function") return null;
    const { scale, cx, cy } = getCoordinateMetrics(width, height, view);
    const hasAnchor = Number.isFinite(anchorX);

    let best = null;
    function testX(x) {
      if (!isValidCurveX(topic, x, params)) return null;
      if (hasAnchor && !sameContinuousBranch(topic, params, anchorX, x)) return null;
      const y = topic.evaluateAtX(x, params);
      if (!Number.isFinite(y)) return null;
      const px = cx + x * scale;
      const py = cy - y * scale;
      if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
      const dx = px - mx;
      const dy = py - my;
      const distSq = dx * dx + dy * dy;
      const cand = { x, y, px, py, distSq };
      if (!best || distSq < best.distSq) {
        best = cand;
      }
      return cand;
    }

    if (hasAnchor) {
      testX(anchorX);
    }

    const spanPx = Math.max(1, maxPx - minPx);
    const baseCount = Math.max(48, Math.min(140, Math.ceil(spanPx / 1.5)));
    const steepPairs = [];

    let prev = null;
    for (let i = 0; i <= baseCount; i++) {
      const px = minPx + (spanPx * i) / baseCount;
      const x = (px - cx) / scale;
      const cur = testX(x);
      if (prev && cur && sameContinuousBranch(topic, params, prev.x, cur.x)) {
        const dpy = Math.abs(cur.py - prev.py);
        if (dpy > 3.5) {
          steepPairs.push([prev.x, cur.x, prev.py, cur.py]);
        }
      }
      prev = cur;
    }

    // Inject exact domain boundaries (for vertical-tangent endpoints like sqrt/arcsin/arccos)
    getTopicDomainBoundaries(topic, params).forEach(bx => {
      const bPx = cx + bx * scale;
      if (bPx >= minPx - 12 && bPx <= maxPx + 12) {
        testX(bx);
      }
    });

    // Subdivide steep intervals recursively so vertical curve walls stay 1:1 with cursor y
    function subdivide(x0, x1, depth) {
      const parts = 10;
      let last = null;
      for (let i = 0; i <= parts; i++) {
        const xi = x0 + ((x1 - x0) * i) / parts;
        const cur = testX(xi);
        if (depth > 1 && last && cur && sameContinuousBranch(topic, params, last.x, cur.x)) {
          const minY = Math.min(last.py, cur.py) - 36;
          const maxY = Math.max(last.py, cur.py) + 36;
          if (my >= minY && my <= maxY && Math.abs(cur.py - last.py) > 4) {
            subdivide(last.x, cur.x, depth - 1);
          }
        }
        last = cur;
      }
    }

    const bestDist = best ? Math.sqrt(best.distSq) : Infinity;
    for (let i = 0; i < steepPairs.length; i++) {
      const [x0, x1, py0, py1] = steepPairs[i];
      const pad = Math.min(200, bestDist + 48);
      if (my >= Math.min(py0, py1) - pad && my <= Math.max(py0, py1) + pad) {
        subdivide(x0, x1, 3);
      }
    }

    if (!best) return null;

    // Fine 2-pass local polish around the best candidate
    let radiusX = Math.max(1e-7, (spanPx / baseCount / scale) * 1.25);
    for (let pass = 0; pass < 3; pass++) {
      const center = best.x;
      for (let j = -5; j <= 5; j++) {
        testX(center + (radiusX * j) / 5);
      }
      radiusX *= 0.25;
    }

    const finalX =
      typeof topic.clampTrackerX === "function"
        ? topic.clampTrackerX(best.x, params)
        : best.x;
    const finalY = topic.evaluateAtX(finalX, params);
    const finalPx = cx + finalX * scale;
    const finalPy = cy - finalY * scale;
    return {
      x: finalX,
      y: finalY,
      px: finalPx,
      py: finalPy,
      dist: Math.hypot(finalPx - mx, finalPy - my)
    };
  }

  function findClosestCurvePoint(topic, params, width, height, view, mx, my, options) {
    const maxDist = (options && options.maxPixelDist) || 22;
    const minPx = Math.max(-24, mx - maxDist - 8);
    const maxPx = Math.min(width + 24, mx + maxDist + 8);
    const hit = searchCurve2D(topic, params, width, height, view, mx, my, minPx, maxPx, NaN);
    if (!hit || hit.dist > maxDist) return null;
    if (hit.py < -30 || hit.py > height + 30) return null;
    return hit;
  }

  function projectDragToCurve(topic, params, currentX, width, height, view, mx, my) {
    if (!topic || typeof topic.evaluateAtX !== "function") return currentX;
    const { scale, cx } = getCoordinateMetrics(width, height, view);
    const curPx = cx + currentX * scale;
    const minPx = Math.min(curPx, mx) - 48;
    const maxPx = Math.max(curPx, mx) + 48;
    const hit = searchCurve2D(topic, params, width, height, view, mx, my, minPx, maxPx, currentX);
    if (!hit) {
      const rawX = (mx - cx) / scale;
      return typeof topic.clampTrackerX === "function" ? topic.clampTrackerX(rawX, params) : rawX;
    }
    return hit.x;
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
    renderHoverCurvePoint,
    findClosestCurvePoint,
    projectDragToCurve,
    setPointHitTargetsMap,
    getWavePixelStep
  };
})();
