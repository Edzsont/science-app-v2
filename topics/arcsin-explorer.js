(function () {
  const T = window.TrigLabHelpers;

  function getDomainBounds(p) {
    const omega = T.getOmega(p);
    if (Math.abs(omega) < 1e-9) {
      return Math.abs(p.phi) <= 1 ? { bounded: false, empty: false } : { bounded: false, empty: true };
    }
    const a = (-1 - p.phi) / omega;
    const b = (1 - p.phi) / omega;
    return { bounded: true, empty: false, min: Math.min(a, b), max: Math.max(a, b) };
  }

  window.registerTopic({
    id: "arcsin-explorer",
    categoryKey: "trigonometry",
    category: "Mathematics • Trigonometry",
    title: "Arcsine (arcsin)",
    description: "Explore y = A·arcsin(ωx + φ) + c (or 2πfx + φ) with bounded domain, range, and inverse point solving.",
    animated: false,
    sliders: T.makeTrigSliders("A_stretch"),
    onParamChange(p) {
      T.syncFreqMode(p);
    },
    getGenericFormulaLatex(p) {
      return T.getGenericWaveLatex(String.raw`\arcsin`, p);
    },
    getFormulaLatex(p) {
      return T.formatWaveLatex(String.raw`\arcsin`, p);
    },
    getLiveValuesHTML(p) {
      const dom = getDomainBounds(p);
      const halfRange = Math.abs(p.A) * (Math.PI / 2);
      const domText = dom.empty
        ? window.t("math.domainEmptyPhi")
        : dom.bounded
        ? `[${dom.min.toFixed(2)}, ${dom.max.toFixed(2)}]`
        : "(-∞, +∞)";
      const rangeText = dom.empty
        ? window.t("math.empty")
        : `[${(p.c - halfRange).toFixed(2)}, ${(p.c + halfRange).toFixed(2)}]`;
      return `${window.t("math.scaleA", { val: p.A.toFixed(2) })}<br>` +
             `${T.formatFreqSummary(p)}<br>` +
             `${window.t("math.domain", { val: domText })}<br>` +
             `${window.t("math.range", { val: rangeText })}`;
    },
    getDefaultTrackerX(p) {
      const dom = getDomainBounds(p);
      if (dom.empty) return 0;
      return T.getDefaultWaveTrackerX(p);
    },
    clampTrackerX(x, p) {
      const dom = getDomainBounds(p);
      if (dom.empty) return 0;
      if (!Number.isFinite(x)) return T.getDefaultWaveTrackerX(p);
      if (!dom.bounded) return x;
      return Math.max(dom.min, Math.min(dom.max, x));
    },
    validateTrackerX(x, p) {
      if (!Number.isFinite(x)) return { valid: false };
      const arg = T.getOmega(p) * x + p.phi;
      if (Math.abs(arg) > 1 + 1e-9) return { valid: false };
      return { valid: true, x: this.clampTrackerX(x, p) };
    },
    solveXForY(y, p, currentX) {
      if (!Number.isFinite(y)) return { valid: false };
      const dom = getDomainBounds(p);
      if (dom.empty) return { valid: false };
      const omega = T.getOmega(p);
      if (Math.abs(p.A) < 1e-9) {
        return Math.abs(y - p.c) <= 1e-6
          ? { valid: true, x: Number.isFinite(currentX) ? this.clampTrackerX(currentX, p) : this.getDefaultTrackerX(p) }
          : { valid: false };
      }
      const t = (y - p.c) / p.A;
      if (Math.abs(t) > Math.PI / 2 + 1e-9) return { valid: false };
      const clampedT = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, t));
      if (Math.abs(omega) < 1e-9) {
        const y0 = p.A * Math.asin(Math.max(-1, Math.min(1, p.phi))) + p.c;
        return Math.abs(y - y0) <= 1e-6
          ? { valid: true, x: Number.isFinite(currentX) ? currentX : 0 }
          : { valid: false };
      }
      const arg = Math.sin(clampedT);
      return { valid: true, x: (arg - p.phi) / omega };
    },
    transformTrackerX(x, prevP, nextP) {
      return this.clampTrackerX(T.transformWaveTrackerX(x, prevP, nextP), nextP);
    },
    evaluateAtX(x, p) {
      const arg = T.getOmega(p) * x + p.phi;
      const clamped = Math.max(-1, Math.min(1, arg));
      return p.A * Math.asin(clamped) + p.c;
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

      const dom = getDomainBounds(p);
      if (!dom.empty) {
        ctx.save();
        ctx.strokeStyle = plotColor;
        ctx.lineWidth = isActive ? 3 : 2.5;
        ctx.globalAlpha = isActive ? 1 : 0.82;
        ctx.beginPath();

        if (dom.bounded) {
          const steps = 160;
          for (let i = 0; i <= steps; i++) {
            const x = dom.min + ((dom.max - dom.min) * i) / steps;
            const y = this.evaluateAtX(x, p);
            const px = cx + x * scale;
            const py = cy - y * scale;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
        } else {
          const yVal = this.evaluateAtX(0, p);
          const py = cy - yVal * scale;
          ctx.moveTo(0, py);
          ctx.lineTo(width, py);
        }
        ctx.stroke();
        ctx.restore();
      }

      const tx = this.clampTrackerX(
        options && options.trackerX !== undefined ? options.trackerX : this.getDefaultTrackerX(p),
        p
      );
      const ty = this.evaluateAtX(tx, p);

      if (!dom.empty && window.renderCurvePoint) {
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

      return dom.empty
        ? window.t("math.undefinedPhiGt1")
        : window.t("math.pointReadout", { x: tx.toFixed(2), y: ty.toFixed(2) });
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
})();
