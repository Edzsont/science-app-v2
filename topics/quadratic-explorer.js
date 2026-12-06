window.registerTopic({
  id: "quadratic-explorer",
  category: "Mathematics • Algebra",
  title: "Quadratic Function Explorer",
  genericFormula: String.raw`f(x) = ax^2 + bx + c`,
  description: "Adjust coefficients a, b, and c to see how the parabola opens, shifts, and intersects the x-axis.",
  animated: false,
  sliders: [
    { id: "a", label: "a - curvature", min: -3, max: 3, step: 0.05, default: 1, unit: "" },
    { id: "b", label: "b - linear slope", min: -8, max: 8, step: 0.1, default: 0, unit: "" },
    { id: "c", label: "c - y-intercept", min: -10, max: 10, step: 0.1, default: 0, unit: "" }
  ],
  getFormulaLatex(p) {
    const signB = p.b >= 0 ? "+" : "-";
    const signC = p.c >= 0 ? "+" : "-";
    return `f(x) = ${p.a}x^2 ${signB} ${Math.abs(p.b)}x ${signC} ${Math.abs(p.c)}`;
  },
  getLiveValuesHTML(p) {
    if (Math.abs(p.a) < 1e-6) {
      return `Linear line (a = 0)<br>y-intercept: (0, ${p.c})`;
    }
    const vx = -p.b / (2 * p.a);
    const vy = p.a * vx * vx + p.b * vx + p.c;
    const disc = p.b * p.b - 4 * p.a * p.c;
    let rootsText = "No real roots (Δ < 0)";
    if (disc > 0) {
      const r1 = (-p.b - Math.sqrt(disc)) / (2 * p.a);
      const r2 = (-p.b + Math.sqrt(disc)) / (2 * p.a);
      rootsText = `Roots: x₁ = ${r1.toFixed(2)}, x₂ = ${r2.toFixed(2)}`;
    } else if (Math.abs(disc) < 1e-6) {
      rootsText = `Double root: x = ${vx.toFixed(2)}`;
    }
    return `Vertex: (${vx.toFixed(2)}, ${vy.toFixed(2)})<br>Discriminant Δ = ${disc.toFixed(2)}<br>${rootsText}`;
  },
  getDefaultTrackerX(p) {
    return Math.abs(p.a) >= 1e-6 ? -p.b / (2 * p.a) : 0;
  },
  clampTrackerX(x) {
    return Number.isFinite(x) ? x : 0;
  },
  evaluateAtX(x, p) {
    return p.a * x * x + p.b * x + p.c;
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

    // Plot Parabola
    ctx.save();
    ctx.strokeStyle = plotColor;
    ctx.lineWidth = isActive ? 3 : 2.5;
    ctx.globalAlpha = isActive ? 1 : 0.82;
    ctx.beginPath();
    for (let px = 0; px <= width; px += 2) {
      const x = (px - cx) / scale;
      const y = p.a * x * x + p.b * x + p.c;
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
        view
      });
    }

    return `Point: (${tx.toFixed(2)}; ${ty.toFixed(2)})`;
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