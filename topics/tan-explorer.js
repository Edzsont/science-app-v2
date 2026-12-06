(function () {
  const T = window.TrigLabHelpers;

  function getVisibleAsymptotes(xMin, xMax, omega, phi) {
    if (Math.abs(omega) < 1e-6) return [];
    const argMin = omega * Math.min(xMin, xMax) + phi;
    const argMax = omega * Math.max(xMin, xMax) + phi;
    const lowArg = Math.min(argMin, argMax);
    const highArg = Math.max(argMin, argMax);
    const mStart = Math.ceil((lowArg - Math.PI / 2) / Math.PI);
    const mEnd = Math.floor((highArg - Math.PI / 2) / Math.PI);
    if (mEnd - mStart > 80) return [];
    const list = [];
    for (let m = mStart; m <= mEnd; m++) {
      list.push((Math.PI / 2 + m * Math.PI - phi) / omega);
    }
    return list;
  }

  window.registerTopic({
    id: "tan-explorer",
    category: "Mathematics • Trigonometry",
    title: "Tangent (tan)",
    description: "Explore y = A·tan(ωx + φ) + c (or 2πfx + φ) with vertical asymptotes, period π/|ω|, and principal-branch solving.",
    animated: false,
    sliders: T.makeTrigSliders("A - vertical stretch"),
    onParamChange(p) {
      T.syncFreqMode(p);
    },
    getGenericFormulaLatex(p) {
      return T.getGenericWaveLatex(String.raw`\tan`, p);
    },
    getFormulaLatex(p) {
      return T.formatWaveLatex(String.raw`\tan`, p);
    },
    getLiveValuesHTML(p) {
      const omega = T.getOmega(p);
      const periodText = Math.abs(omega) >= 1e-6
        ? `Period: T = ${(Math.PI / Math.abs(omega)).toFixed(2)}`
        : "Constant (ω = 0)";
      const asymText = Math.abs(omega) >= 1e-6
        ? `Asymptotes: x = ${((Math.PI / 2 - p.phi) / omega).toFixed(2)} + k·${(Math.PI / Math.abs(omega)).toFixed(2)}`
        : (Math.abs(Math.cos(p.phi)) < 1e-4 ? "Undefined everywhere" : "No asymptotes");
      return `Scale: A = ${p.A.toFixed(2)}<br>` +
             `${T.formatFreqSummary(p)}<br>` +
             `${periodText}<br>` +
             `${asymText}<br>` +
             `Range: ${Math.abs(p.A) >= 1e-6 ? "(-∞, +∞)" : `{${p.c.toFixed(2)}}`}`;
    },
    getDefaultTrackerX(p) {
      const omega = T.getOmega(p);
      if (Math.abs(omega) < 1e-9) return 0;
      return -p.phi / omega;
    },
    clampTrackerX(x, p) {
      if (!Number.isFinite(x)) return this.getDefaultTrackerX(p);
      const omega = T.getOmega(p);
      const arg = omega * x + p.phi;
      if (Math.abs(Math.cos(arg)) < 1e-4 && Math.abs(omega) >= 1e-9) {
        return x + 1e-4 / omega;
      }
      return x;
    },
    validateTrackerX(x, p) {
      if (!Number.isFinite(x)) return { valid: false };
      const arg = T.getOmega(p) * x + p.phi;
      if (Math.abs(Math.cos(arg)) < 1e-4) return { valid: false };
      return { valid: true, x };
    },
    solveXForY(y, p, currentX) {
      if (!Number.isFinite(y)) return { valid: false };
      const omega = T.getOmega(p);
      if (Math.abs(p.A) < 1e-9) {
        return Math.abs(y - p.c) <= 1e-6
          ? { valid: true, x: Number.isFinite(currentX) ? currentX : this.getDefaultTrackerX(p) }
          : { valid: false };
      }
      if (Math.abs(omega) < 1e-9) {
        if (Math.abs(Math.cos(p.phi)) < 1e-4) return { valid: false };
        const y0 = p.A * Math.tan(p.phi) + p.c;
        return Math.abs(y - y0) <= 1e-6
          ? { valid: true, x: Number.isFinite(currentX) ? currentX : 0 }
          : { valid: false };
      }
      const arg = Math.atan((y - p.c) / p.A);
      return { valid: true, x: (arg - p.phi) / omega };
    },
    transformTrackerX(x, prevP, nextP) {
      return this.clampTrackerX(T.transformWaveTrackerX(x, prevP, nextP), nextP);
    },
    evaluateAtX(x, p) {
      const arg = T.getOmega(p) * x + p.phi;
      if (Math.abs(Math.cos(arg)) < 1e-6) return p.c;
      return p.A * Math.tan(arg) + p.c;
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

      const omega = T.getOmega(p);
      const xMin = (0 - cx) / scale;
      const xMax = (width - cx) / scale;
      if (window.renderAsymptotes) {
        window.renderAsymptotes(ctx, width, height, view, {
          vertical: getVisibleAsymptotes(xMin, xMax, omega, p.phi)
        });
      }

      ctx.save();
      ctx.strokeStyle = plotColor;
      ctx.lineWidth = isActive ? 3 : 2.5;
      ctx.globalAlpha = isActive ? 1 : 0.82;
      ctx.beginPath();

      let started = false;
      let prevBranch = null;
      let prevPy = null;
      for (let px = 0; px <= width; px += 1.5) {
        const x = (px - cx) / scale;
        const arg = omega * x + p.phi;
        if (Math.abs(Math.cos(arg)) < 1e-3) {
          started = false;
          prevBranch = null;
          prevPy = null;
          continue;
        }
        const branch = Math.floor((arg - Math.PI / 2) / Math.PI);
        const y = p.A * Math.tan(arg) + p.c;
        const py = Math.max(-10000, Math.min(height + 10000, cy - y * scale));
        if (!started || (prevBranch !== null && branch !== prevBranch) || (prevPy !== null && Math.abs(py - prevPy) > height * 1.25)) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
        prevBranch = branch;
        prevPy = py;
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
})();
