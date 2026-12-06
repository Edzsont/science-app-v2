window.registerTopic({
  id: "sqrt-explorer",
  categoryKey: "algebra",
  category: "Mathematics • Algebra",
  title: "Square Root Function Explorer",
  genericFormula: String.raw`f(x) = \pm a\sqrt{\pm x + b} + c`,
  description: "Adjust parameters a, b, and c and toggle ±a or ±x to explore f(x) = ±a√(±x + b) + c, reflections, shifts, endpoint, and domain/range.",
  animated: false,
  sliders: [
    {
      id: "signA",
      type: "toggle",
      label: "sign of a - vertical reflection",
      default: 1,
      options: [
        { label: "-a", value: -1 },
        { label: "+a", value: 1 }
      ]
    },
    { id: "a", label: "a - vertical stretch", min: -5, max: 5, step: 0.05, default: 1, unit: "" },
    {
      id: "signX",
      type: "toggle",
      label: "sign of x - horizontal reflection",
      default: 1,
      options: [
        { label: "-x", value: -1 },
        { label: "+x", value: 1 }
      ]
    },
    { id: "b", label: "b - horizontal shift", min: -8, max: 8, step: 0.5, default: 0, unit: "" },
    { id: "c", label: "c - vertical shift", min: -8, max: 8, step: 0.5, default: 0, unit: "" }
  ],
  onParamChange(p) {
    if (p._lastSignA === undefined) p._lastSignA = 1;
    if (p._lastA === undefined) p._lastA = 1;

    if (p.signA !== p._lastSignA) {
      // User toggled -a / +a: flip 'a' to match the selected sign
      if (p.signA < 0 && p.a > 0) p.a = -p.a;
      else if (p.signA > 0 && p.a < 0) p.a = -p.a;
    } else if (p.a !== p._lastA) {
      // User moved slider or typed a number for 'a': sync the toggle
      if (p.a < 0) p.signA = -1;
      else if (p.a > 0) p.signA = 1;
    }

    p._lastSignA = p.signA;
    p._lastA = p.a;
  },
  getFormulaLatex(p) {
    const effA = p.a === 0 ? 0 : p.a;
    const coeffA = effA === 1 ? "" : effA === -1 ? "-" : `${Number(effA.toPrecision(8))}`;
    const xTerm = p.signX === -1 ? "-x" : "x";
    const signB = p.b >= 0 ? "+" : "-";
    const signC = p.c >= 0 ? "+" : "-";
    const inner = p.b === 0 ? xTerm : `${xTerm} ${signB} ${Math.abs(p.b)}`;
    const outer = p.c === 0 ? "" : ` ${signC} ${Math.abs(p.c)}`;
    return String.raw`f(x) = ${coeffA}\sqrt{${inner}}${outer}`;
  },
  getLiveValuesHTML(p) {
    const effA = p.a;
    const startX = -p.b / p.signX;
    const startY = p.c;

    const domainText = p.signX > 0
      ? `[${startX.toFixed(2)}, +∞)`
      : `(-∞, ${startX.toFixed(2)}]`;

    const rangeText = effA > 0
      ? `[${startY.toFixed(2)}, +∞)`
      : effA < 0
      ? `(-∞, ${startY.toFixed(2)}]`
      : `{${startY.toFixed(2)}}`;

    let xInterceptText = window.t("math.noXIntercept");
    if (Math.abs(effA) >= 1e-6) {
      const target = -p.c / effA;
      if (target >= 0) {
        const xInt = (target * target - p.b) / p.signX;
        xInterceptText = window.t("math.xIntercept", { x: xInt.toFixed(2) });
      }
    } else if (Math.abs(p.c) < 1e-6) {
      xInterceptText = window.t("math.allXInDomain", { domain: domainText });
    }

    const yInterceptText = p.b >= 0
      ? window.t("math.yIntercept", { y: (effA * Math.sqrt(p.b) + p.c).toFixed(2) })
      : window.t("math.noRealYInterceptSqrt");

    return `${window.t("math.endpoint", { x: startX.toFixed(2), y: startY.toFixed(2) })}<br>` +
           `${window.t("math.domain", { val: domainText })}<br>` +
           `${window.t("math.range", { val: rangeText })}<br>` +
           `${xInterceptText}<br>${yInterceptText}`;
  },
  getDefaultTrackerX(p) {
    return -p.b / p.signX;
  },
  clampTrackerX(x, p) {
    const startX = -p.b / p.signX;
    if (!Number.isFinite(x)) return startX;
    return p.signX > 0 ? Math.max(startX, x) : Math.min(startX, x);
  },
  validateTrackerX(x, p) {
    if (!Number.isFinite(x)) return { valid: false };
    const rad = p.signX * x + p.b;
    if (rad < -1e-9) return { valid: false };
    const cleanX = rad < 0 ? -p.b / p.signX : x;
    return { valid: true, x: cleanX };
  },
  solveXForY(y, p, currentX) {
    if (!Number.isFinite(y)) return { valid: false };
    if (Math.abs(p.a) < 1e-9) {
      if (Math.abs(y - p.c) <= 1e-6) {
        return {
          valid: true,
          x: Number.isFinite(currentX) ? this.clampTrackerX(currentX, p) : this.getDefaultTrackerX(p)
        };
      }
      return { valid: false };
    }
    const t = (y - p.c) / p.a;
    if (t < -1e-9) return { valid: false };
    const rootTerm = Math.max(0, t);
    const rad = rootTerm * rootTerm;
    return { valid: true, x: (rad - p.b) / p.signX };
  },
  transformTrackerX(x, prevP, nextP) {
    const prevX = Number.isFinite(x) ? x : this.getDefaultTrackerX(prevP);
    const u = prevP.signX * prevX + prevP.b;
    const nextX = (u - nextP.b) / nextP.signX;
    return this.clampTrackerX(nextX, nextP);
  },
  evaluateAtX(x, p) {
    const rad = p.signX * x + p.b;
    if (rad < 0) return p.c;
    return p.a * Math.sqrt(rad) + p.c;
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
      : { grid: "#1e293b", axes: "#64748b", ticks: "#64748b" };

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
    const effA = p.a;
    const view = options && options.view;
    const metrics = window.getCoordinateMetrics
      ? window.getCoordinateMetrics(width, height, view)
      : { scale: 32, cx: width / 2, cy: height / 2 };
    const { scale, cx, cy } = metrics;
    const isActive = !options || options.isActive !== false;
    const isHovered = Boolean(options && options.isHovered);
    const isDragging = Boolean(options && options.isDragging);

    const plotColor = p.plotColor || "#38bdf8";

    // Plot f(x) = effA * sqrt(signX * x + b) + c
    const startX = -p.b / p.signX;
    const endPx = cx + startX * scale;
    const endPy = cy - p.c * scale;

    ctx.save();
    ctx.strokeStyle = plotColor;
    ctx.lineWidth = isActive ? 3 : 2.5;
    ctx.globalAlpha = isActive ? 1 : 0.82;
    ctx.beginPath();

    if (p.signX > 0) {
      let started = false;
      if (endPx >= 0 && endPx <= width) {
        ctx.moveTo(endPx, endPy);
        started = true;
      }
      const minPx = Math.max(0, Math.ceil(endPx));
      for (let px = minPx; px <= width; px += 1.5) {
        const x = (px - cx) / scale;
        const rad = x + p.b;
        if (rad < 0) continue;
        const y = effA * Math.sqrt(rad) + p.c;
        const py = Math.max(-10000, Math.min(height + 10000, cy - y * scale));
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
    } else {
      let started = false;
      const maxPx = Math.min(width, Math.floor(endPx));
      for (let px = 0; px <= maxPx; px += 1.5) {
        const x = (px - cx) / scale;
        const rad = -x + p.b;
        if (rad < 0) continue;
        const y = effA * Math.sqrt(rad) + p.c;
        const py = Math.max(-10000, Math.min(height + 10000, cy - y * scale));
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      if (endPx >= 0 && endPx <= width) {
        if (!started) ctx.moveTo(endPx, endPy);
        else ctx.lineTo(endPx, endPy);
      }
    }
    ctx.stroke();
    ctx.restore();

    const tx = this.clampTrackerX(
      options && options.trackerX !== undefined ? options.trackerX : this.getDefaultTrackerX(p),
      p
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

    const dirSymbol = p.signX > 0 ? "≥" : "≤";
    return window.t("math.pointWithDomain", {
      x: tx.toFixed(2),
      y: ty.toFixed(2),
      domain: `x ${dirSymbol} ${startX.toFixed(2)}`
    });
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