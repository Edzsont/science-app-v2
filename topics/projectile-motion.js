(function () {
  function computeKinematics(p) {
    const x0 = Number.isFinite(Number(p.x0)) ? Number(p.x0) : 0;
    const y0 = Number.isFinite(Number(p.y0)) ? Math.max(0, Number(p.y0)) : 0;
    const v0 = Number.isFinite(Number(p.v0)) ? Number(p.v0) : 25;
    const angle = Number.isFinite(Number(p.angle)) ? Number(p.angle) : 45;
    const g = Number.isFinite(Number(p.g)) ? Math.max(0.1, Number(p.g)) : 9.8;

    const rad = (angle * Math.PI) / 180;
    const vx = v0 * Math.cos(rad);
    const vy = v0 * Math.sin(rad);
    const tPeak = Math.max(0, vy / g);
    const xPeak = x0 + vx * tPeak;
    const maxH = y0 + (vy * vy) / (2 * g);
    const tFlight = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * y0))) / g;
    const dxTotal = vx * tFlight;
    const xLand = x0 + dxTotal;

    return { x0, y0, v0, angle, g, vx, vy, tPeak, xPeak, maxH, tFlight, dxTotal, xLand };
  }

  window.registerTopic({
    id: "projectile-motion",
    categoryKey: "kinematics",
    category: "Physics • Kinematics",
    title: "Projectile Motion in Gravity",
    defaultColor: "#f59e0b",
    description: "Launch a projectile from (x₀; y₀) under uniform downward gravity and observe its parabolic trajectory, range, and peak height.",
    animated: true,
    sliders: [
      { id: "x0", label: "Initial Position (x₀)", min: -30, max: 30, step: 1, default: 0, unit: "m" },
      { id: "y0", label: "Initial Height (y₀ ≥ 0)", min: 0, max: 30, step: 0.5, default: 0, unit: "m", strictMin: 0 },
      { id: "v0", label: "Initial Speed (v₀)", min: 5, max: 45, step: 1, default: 25, unit: "m/s" },
      { id: "angle", label: "Launch Angle (θ)", min: 10, max: 85, step: 1, default: 45, unit: "°" },
      { id: "g", label: "Gravity (g)", min: 1.6, max: 20, step: 0.1, default: 9.8, unit: "m/s²" }
    ],
    init(p) {
      const k = computeKinematics(p || {});
      return { t: 0, trail: [{ x: k.x0, y: k.y0 }] };
    },
    onParamChange(p, state) {
      if (p && p.y0 < 0) p.y0 = 0;
      const k = computeKinematics(p || {});
      state.t = 0;
      state.trail = [{ x: k.x0, y: k.y0 }];
    },
    getDefaultView(width, height, p) {
      const k = computeKinematics(p || {});
      const bounds = {
        minX: Math.min(0, k.x0) - 3,
        maxX: Math.max(4, k.xLand) + 5,
        minY: -2,
        maxY: Math.max(6, k.maxH) + 3
      };
      return window.LabCore.canvas.computeAutoFramedView(width, height, bounds, {
        padLeft: 62,
        padRight: 78,
        padTop: 74,
        padBottom: 56,
        minSpan: 12
      });
    },
    getGenericFormulaLatex() {
      return [
        String.raw`x(t) = x_0 + v_0\cos(\theta)t`,
        String.raw`y(t) = y_0 + v_0\sin(\theta)t - \frac{1}{2}gt^2`
      ].join("\n");
    },
    getFormulaLatex(p) {
      const k = computeKinematics(p || {});
      const xShift = k.x0 === 0 ? "" : `${k.x0} + `;
      const yShift = k.y0 === 0 ? "" : `${k.y0} + `;
      return [
        String.raw`x(t) = ${xShift}${k.v0}\cos(${k.angle}^\circ)t`,
        String.raw`y(t) = ${yShift}${k.v0}\sin(${k.angle}^\circ)t - \frac{1}{2}(${k.g})t^2`
      ].join("\n");
    },
    getLiveValuesHTML(p) {
      const k = computeKinematics(p || {});
      return `${window.t("physics.maxHeight", { val: k.maxH.toFixed(2) })}<br>` +
             `${window.t("physics.totalRange", { val: k.dxTotal.toFixed(2) })}<br>` +
             `${window.t("physics.flightTime", { val: k.tFlight.toFixed(2) })}`;
    },
    step(dt, p, state) {
      const k = computeKinematics(p || {});
      if (k.tFlight <= 0) {
        state.t = 0;
        state.trail = [{ x: k.x0, y: k.y0 }];
        return;
      }

      state.t += dt;
      if (state.t > k.tFlight) {
        state.t = 0;
        state.trail = [{ x: k.x0, y: k.y0 }];
      }

      const x = k.x0 + k.vx * state.t;
      const y = Math.max(0, k.y0 + k.vy * state.t - 0.5 * k.g * state.t * state.t);
      state.trail.push({ x, y });
    },
    renderBackground(ctx, width, height, view) {
      window.renderCoordinateGrid(ctx, width, height, view);
    },
    render(ctx, width, height, p, state, options) {
      const canvasEngine = window.LabCore.canvas;
      const view = (options && options.view) || { zoom: 1, offsetX: 0, offsetY: 0 };
      const { scale, cx, cy } = canvasEngine.getCoordinateMetrics(width, height, view);
      const previewParams = (options && options.previewParams) || p;
      const plotColor = previewParams.plotColor || p.plotColor || "#f59e0b";

      const themeColors = window.getLabThemeColors
        ? window.getLabThemeColors()
        : { ground: "#475569", accentPoint: "#34d399" };

      // Highlight ground axis at y = 0
      if (cy >= -4 && cy <= height + 4) {
        ctx.save();
        ctx.strokeStyle = themeColors.ground;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, cy);
        ctx.lineTo(width, cy);
        ctx.stroke();
        ctx.restore();
      }

      function drawPredictedArc(simP, dash, alpha) {
        const sk = computeKinematics(simP);
        if (!Number.isFinite(sk.tFlight) || sk.tFlight <= 0) return;

        ctx.save();
        ctx.strokeStyle = plotColor;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 2;
        ctx.setLineDash(dash);
        ctx.beginPath();
        const samples = 80;
        for (let i = 0; i <= samples; i++) {
          const t = (sk.tFlight * i) / samples;
          const wx = sk.x0 + sk.vx * t;
          const wy = Math.max(0, sk.y0 + sk.vy * t - 0.5 * sk.g * t * t);
          const px = cx + wx * scale;
          const py = cy - wy * scale;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Current trajectory dashed line is always visible
      drawPredictedArc(p, [7, 6], 0.38);

      // Add lighter dashed preview line while sliders differ from committed state
      const k = computeKinematics(p);
      const pk = computeKinematics(previewParams);
      const hasPreviewDiff =
        Math.abs(pk.x0 - k.x0) > 1e-6 ||
        Math.abs(pk.y0 - k.y0) > 1e-6 ||
        Math.abs(pk.v0 - k.v0) > 1e-6 ||
        Math.abs(pk.angle - k.angle) > 1e-6 ||
        Math.abs(pk.g - k.g) > 1e-6;
      if (hasPreviewDiff) {
        drawPredictedArc(previewParams, [3, 5], 0.28);
      }

      // Key Trajectory Markers on Committed Path
      canvasEngine.renderKeyMarker(ctx, width, height, {
        x: k.x0,
        y: k.y0,
        color: themeColors.accentPoint,
        view,
        label: window.t("physics.startMarker", {
          x: window.formatLabFixed(k.x0, 1),
          y: window.formatLabFixed(k.y0, 1)
        }),
        align: "right",
        valign: "below"
      });

      canvasEngine.renderKeyMarker(ctx, width, height, {
        x: k.xPeak,
        y: k.maxH,
        color: themeColors.accentPoint,
        view,
        guideTo: { x: k.xPeak, y: 0 },
        label: window.t("physics.maxHeightMarker", {
          val: window.formatLabFixed(k.maxH, 2)
        }),
        align: "center",
        valign: "above"
      });

      canvasEngine.renderKeyMarker(ctx, width, height, {
        x: k.xLand,
        y: 0,
        color: themeColors.accentPoint,
        view,
        label: k.y0 > 1e-6
          ? window.t("physics.deltaXMarker", { val: window.formatLabFixed(k.dxTotal, 2) })
          : window.t("physics.rangeMarker", { val: window.formatLabFixed(k.dxTotal, 2) }),
        align: "left",
        valign: "below"
      });

      // Solid Motion Trail
      if (state.trail && state.trail.length > 1) {
        ctx.save();
        ctx.strokeStyle = plotColor;
        ctx.globalAlpha = 0.78;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        state.trail.forEach((pt, idx) => {
          const px = cx + pt.x * scale;
          const py = cy - pt.y * scale;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.restore();
      }

      // Projectile Ball
      const x = k.x0 + k.vx * state.t;
      const y = Math.max(0, k.y0 + k.vy * state.t - 0.5 * k.g * state.t * state.t);
      const bx = cx + x * scale;
      const by = cy - y * scale;

      ctx.save();
      ctx.fillStyle = themeColors.isLight ? "#ffffff" : "#0b1120";
      ctx.beginPath();
      ctx.arc(bx, by, 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = plotColor;
      ctx.beginPath();
      ctx.arc(bx, by, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Live Coordinate Badge on Moving Projectile
      canvasEngine.renderMovingObjectLabel(ctx, width, height, {
        x,
        y,
        color: plotColor,
        view,
        unit: "m"
      });

      return window.t("physics.projectileOverlay", {
        t: state.t.toFixed(2),
        x: window.formatLabFixed(x, 1),
        y: window.formatLabFixed(y, 1)
      });
    }
  });
})();