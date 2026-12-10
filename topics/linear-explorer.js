window.registerTopic({
  id: "linear-explorer",
  categoryKey: "algebra",
  category: "Mathematics • Algebra",
  title: "Linear Function",
  genericFormula: String.raw`f(x) = mx + b`,
  description: "Adjust slope m and y-intercept b to explore f(x) = mx + b, rate of change, intercepts, and monotonicity.",
  animated: false,
  sliders: [
    { id: "m", label: "m - slope", min: -10, max: 10, step: 0.1, default: 1, unit: "" },
    { id: "b", label: "b - y-intercept", min: -10, max: 10, step: 0.1, default: 0, unit: "" }
  ],
  getGenericFormulaLatex(_p, context) {
    return context && context.formulaStyle === "equation"
      ? String.raw`y = mx + b`
      : String.raw`f(x) = mx + b`;
  },
  getFormulaLatex(p, context) {
    const fmt = (n) => {
      const clean = Number(Number(n).toPrecision(8));
      return clean === 0 ? 0 : clean;
    };
    const lhs = context && context.formulaStyle === "equation" ? "y" : "f(x)";
    const m = fmt(p.m);
    const b = fmt(p.b);
    if (m === 0) {
      return String.raw`${lhs} = ${b}`;
    }
    const slopeTerm = m === 1 ? "x" : m === -1 ? "-x" : `${m}x`;
    const interceptTerm = b === 0 ? "" : ` ${b >= 0 ? "+" : "-"} ${fmt(Math.abs(b))}`;
    return String.raw`${lhs} = ${slopeTerm}${interceptTerm}`;
  },
  getLiveValuesHTML(p) {
    const fix = (n) => (window.formatLabFixed ? window.formatLabFixed(n, 2) : Number(n).toFixed(2));
    let xIntText = window.t("math.noXIntercept");
    if (Math.abs(p.m) >= 1e-6) {
      xIntText = window.t("math.xIntercept", { x: fix(-p.b / p.m) });
    } else if (Math.abs(p.b) < 1e-6) {
      xIntText = window.t("math.xInterceptAll");
    }
    const trend = p.m > 1e-6
      ? window.t("math.strictlyIncreasing")
      : p.m < -1e-6
      ? window.t("math.strictlyDecreasing")
      : window.t("math.constantHorizontal");
    return `${window.t("math.slope", { m: fix(p.m) })}<br>` +
           `${window.t("math.yIntercept", { y: fix(p.b) })}<br>` +
           `${xIntText}<br>` +
           `${trend}`;
  },
  getDefaultTrackerX() {
    return 0;
  },
  clampTrackerX(x) {
    return Number.isFinite(x) ? x : 0;
  },
  validateTrackerX(x) {
    return Number.isFinite(x) ? { valid: true, x } : { valid: false };
  },
  solveXForY(y, p, currentX) {
    if (!Number.isFinite(y)) return { valid: false };
    if (Math.abs(p.m) < 1e-9) {
      return Math.abs(y - p.b) <= 1e-6
        ? { valid: true, x: Number.isFinite(currentX) ? currentX : 0 }
        : { valid: false };
    }
    return { valid: true, x: (y - p.b) / p.m };
  },
  transformTrackerX(x) {
    return Number.isFinite(x) ? x : 0;
  },
  evaluateAtX(x, p) {
    return p.m * x + p.b;
  },
  renderBackground(ctx, width, height, view) {
    if (window.renderCoordinateGrid) {
      window.renderCoordinateGrid(ctx, width, height, view, true);
    }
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

    const x0 = (0 - cx) / scale;
    const x1 = (width - cx) / scale;
    const py0 = cy - this.evaluateAtX(x0, p) * scale;
    const py1 = cy - this.evaluateAtX(x1, p) * scale;

    ctx.save();
    ctx.strokeStyle = plotColor;
    ctx.lineWidth = isActive ? 3 : 2.5;
    ctx.globalAlpha = isActive ? 1 : 0.82;
    ctx.beginPath();
    ctx.moveTo(0, py0);
    ctx.lineTo(width, py1);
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

    const fix = (n) => (window.formatLabFixed ? window.formatLabFixed(n, 2) : Number(n).toFixed(2));
    return window.t("math.pointReadout", { x: fix(tx), y: fix(ty) });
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
