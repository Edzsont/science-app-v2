window.registerTopic({
  id: "quadratic-explorer",
  categoryKey: "algebra",
  category: "Mathematics • Algebra",
  title: "Quadratic Function Explorer",
  genericFormula: String.raw`f(x) = a(x + b)^2 + c`,
  description: "Adjust parameters a, b, and c to explore f(x) = a(x + b)² + c, vertex shifts, vertical stretch, and reflections.",
  animated: false,
  sliders: [
    { id: "a", label: "a - vertical stretch", min: -3, max: 3, step: 0.05, default: 1, unit: "" },
    { id: "b", label: "b - horizontal shift", min: -8, max: 8, step: 0.1, default: 0, unit: "" },
    { id: "c", label: "c - vertical shift", min: -10, max: 10, step: 0.1, default: 0, unit: "" }
  ],
  getFormulaLatex(p) {
    const fmt = (n) => {
      const clean = Number(Number(n).toPrecision(8));
      return clean === 0 ? 0 : clean;
    };
    const a = fmt(p.a);
    const b = fmt(p.b);
    const c = fmt(p.c);

    const coeffA = a === 1 ? "" : a === -1 ? "-" : `${a}`;
    const quadTerm = b === 0
      ? "x^2"
      : `(x ${b >= 0 ? "+" : "-"} ${fmt(Math.abs(b))})^2`;
    const outer = c === 0 ? "" : ` ${c >= 0 ? "+" : "-"} ${fmt(Math.abs(c))}`;
    return String.raw`f(x) = ${coeffA}${quadTerm}${outer}`;
  },
  getLiveValuesHTML(p) {
    const vx = -p.b;
    const vy = p.c;
    const yInt = p.a * p.b * p.b + p.c;

    if (Math.abs(p.a) < 1e-6) {
      const rootText = Math.abs(p.c) < 1e-6
        ? window.t("math.xInterceptsAll")
        : window.t("math.noRealRoots");
      return `${window.t("math.constantLineA0")}<br>` +
             `y = ${p.c.toFixed(2)}<br>` +
             `${rootText}<br>` +
             `${window.t("math.yIntercept", { y: p.c.toFixed(2) })}`;
    }

    const rhs = -p.c / p.a;
    let rootsText = window.t("math.noRealRoots");
    if (rhs > 1e-9) {
      const delta = Math.sqrt(rhs);
      const r1 = vx - delta;
      const r2 = vx + delta;
      rootsText = window.t("math.rootsTwo", { r1: r1.toFixed(2), r2: r2.toFixed(2) });
    } else if (Math.abs(rhs) <= 1e-9) {
      rootsText = window.t("math.doubleRoot", { x: vx.toFixed(2) });
    }

    return `${window.t("math.vertex", { vx: vx.toFixed(2), vy: vy.toFixed(2) })}<br>` +
           `${window.t("math.axisOfSymmetry", { vx: vx.toFixed(2) })}<br>` +
           `${rootsText}<br>` +
           `${window.t("math.yIntercept", { y: yInt.toFixed(2) })}`;
  },
  getDefaultTrackerX(p) {
    return -p.b;
  },
  clampTrackerX(x) {
    return Number.isFinite(x) ? x : 0;
  },
  validateTrackerX(x) {
    if (!Number.isFinite(x)) return { valid: false };
    return { valid: true, x };
  },
  solveXForY(y, p, currentX) {
    if (!Number.isFinite(y)) return { valid: false };
    if (Math.abs(p.a) < 1e-9) {
      if (Math.abs(y - p.c) <= 1e-6) {
        return { valid: true, x: Number.isFinite(currentX) ? currentX : -p.b };
      }
      return { valid: false };
    }
    const rhs = (y - p.c) / p.a;
    if (rhs < -1e-9) return { valid: false };
    const delta = Math.sqrt(Math.max(0, rhs));
    return { valid: true, x: -p.b + delta };
  },
  transformTrackerX(x, prevP, nextP) {
    const prevX = Number.isFinite(x) ? x : -prevP.b;
    return prevX + prevP.b - nextP.b;
  },
  evaluateAtX(x, p) {
    const dx = x + p.b;
    return p.a * dx * dx + p.c;
  },
  renderBackground(ctx, width, height, view) {
    if (window.renderCoordinateGrid) {
      window.renderCoordinateGrid(ctx, width, height, view, true);
      return;
    }
    const scale = 32;
    const cx = width / 2;
    const cy = height / 2;
    const themeColors = window.getLabThemeColors
      ? window.getLabThemeColors()
      : { grid: "#1e293b", axes: "#64748b" };

    ctx.strokeStyle = themeColors.grid;
    ctx.lineWidth = 1;
    for (let x = cx % scale; x < width; x += scale) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
    }
    for (let y = cy % scale; y < height; y += scale) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }
    ctx.strokeStyle = themeColors.axes;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(width, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, height); ctx.stroke();
  },
  renderCurve(ctx, width, height, p, options) {
    const view = options && options.view;
    const metrics = window.getCoordinateMetrics
      ? window.getCoordinateMetrics(width, height, view)
      : { scale: 32, cx: width / 2, cy: height / 2 };
    const { scale, cx, cy } = metrics;
    const isActive = !options || options.isActive !== false;
    const isHovered = Boolean(options && options.isHovered);
    const isDragging = Boolean(options && options.isDragging);

    const plotColor = p.plotColor || "#38bdf8";

    // Plot Parabola: f(x) = a(x + b)^2 + c
    ctx.save();
    ctx.strokeStyle = plotColor;
    ctx.lineWidth = isActive ? 3 : 2.5;
    ctx.globalAlpha = isActive ? 1 : 0.82;
    ctx.beginPath();
    for (let px = 0; px <= width; px += 2) {
      const x = (px - cx) / scale;
      const dx = x + p.b;
      const y = p.a * dx * dx + p.c;
      const py = Math.max(-10000, Math.min(height + 10000, cy - y * scale));
      if (px === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    const tx = this.clampTrackerX(
      options && options.trackerX !== undefined ? options.trackerX : this.getDefaultTrackerX(p)
    );
    const ty = this.evaluateAtX(tx, p);

    if (window.renderCurvePoint) {
      window.renderCurvePoint(ctx, width, height, {
        x: tx,
        y: ty,
        color: plotColor,
        isActive,
        isHovered,
        isDragging,
        isLabelHovered: Boolean(options && options.isLabelHovered),
        hideLabel: Boolean(options && options.hideLabel),
        tabIndex: options && options.tabIndex,
        view
      });
    }

    return window.t("math.pointReadout", { x: tx.toFixed(2), y: ty.toFixed(2) });
  },
  render(ctx, width, height, p, _simState, view) {
    this.renderBackground(ctx, width, height, view);
    return this.renderCurve(ctx, width, height, p, {
      isActive: true,
      multi: false,
      view,
      trackerX: this.getDefaultTrackerX(p)
    });
  }
});