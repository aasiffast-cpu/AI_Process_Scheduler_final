/**
 * Zero-dependency HTML5 Canvas 3D Visualization Engine
 * Compatible with Chrome Extension Manifest V3 CSP, PWA & Flask Web Dashboard
 * Provides:
 *   1. Pie3DChart: Draggable, real-time interpolating 3D extruded Pie / Donut graph
 *   2. Terrain3DChart: Draggable 3D isometric/perspective bar terrain (Waiting Times / Load)
 */

(function (global) {
  "use strict";

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function hexToRgb(hex) {
    if (!hex || typeof hex !== "string") return { r: 255, g: 106, b: 61 };
    const clean = hex.trim();
    if (clean.startsWith("rgb")) {
      const m = clean.match(/\d+/g);
      if (m && m.length >= 3) {
        return { r: +m[0], g: +m[1], b: +m[2] };
      }
    }
    let h = clean.replace("#", "");
    if (h.length === 3) {
      h = h.split("").map((c) => c + c).join("");
    }
    if (h.length !== 6) return { r: 255, g: 106, b: 61 };
    const n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function shadeColor(color, factor, alpha = 1) {
    const { r, g, b } = hexToRgb(color);
    const nr = clamp(Math.round(r * factor), 0, 255);
    const ng = clamp(Math.round(g * factor), 0, 255);
    const nb = clamp(Math.round(b * factor), 0, 255);
    return alpha < 1 ? `rgba(${nr},${ng},${nb},${alpha})` : `rgb(${nr},${ng},${nb})`;
  }

  function resolveCssColor(tokenOrColor, fallback = "#ff6a3d") {
    if (!tokenOrColor) return fallback;
    const val = tokenOrColor.trim();
    if (val.startsWith("var(")) {
      const varName = val.slice(4, -1).split(",")[0].trim();
      const computed = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
      return computed || fallback;
    }
    return val;
  }

  function getThemeColors() {
    const cs = getComputedStyle(document.documentElement);
    const bg = cs.getPropertyValue("--bg").trim() || "#16110e";
    const surface = cs.getPropertyValue("--surface").trim() || "#211a15";
    const border = cs.getPropertyValue("--border").trim() || "#33291f";
    const text = cs.getPropertyValue("--text").trim() || "#f6eddc";
    const muted = cs.getPropertyValue("--text-muted").trim() || "#a89a88";
    const primary = cs.getPropertyValue("--primary").trim() || "#ff6a3d";
    const accent = cs.getPropertyValue("--accent").trim() || "#c8f23a";
    const warning = cs.getPropertyValue("--warning").trim() || "#ffc233";
    const danger = cs.getPropertyValue("--danger").trim() || "#ff4d97";
    const isLight = (() => {
      const { r, g, b } = hexToRgb(bg);
      return (r * 0.299 + g * 0.587 + b * 0.114) > 140;
    })();
    return { bg, surface, border, text, muted, primary, accent, warning, danger, isLight };
  }

  function setupHiDpiCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(120, Math.round(rect.width || canvas.clientWidth || 320));
    const h = Math.max(120, Math.round(rect.height || canvas.clientHeight || 240));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  // ========================================================================
  // 1. REAL-TIME INTERACTIVE 3D PIE / DONUT CHART
  // ========================================================================
  class Pie3DChart {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.tilt = options.tilt ?? 0.56; // vertical squash factor (0.35..0.95)
      this.depth = options.depth ?? 24; // 3D cylinder extrusion depth in px
      this.innerRatio = options.innerRatio ?? 0.42; // 0 for solid 3D pie, >0 for 3D donut
      this.autoSpin = options.autoSpin ?? true;
      this.spinSpeed = options.spinSpeed ?? 0.0045;
      this.rotation = options.rotation ?? -Math.PI / 2;
      this.centerLabel = options.centerLabel || "";
      this.centerSub = options.centerSub || "";
      this.onHover = options.onHover || null;

      this.targetSlices = [];
      this.renderSlices = [];
      this.hoverIndex = -1;
      this.dragging = false;
      this.lastX = 0;
      this.lastY = 0;
      this._destroyed = false;
      this._hitSlices = [];

      this._bindEvents();
      this._startLoop();
    }

    setData(slices, meta = {}) {
      if (meta.centerLabel !== undefined) this.centerLabel = meta.centerLabel;
      if (meta.centerSub !== undefined) this.centerSub = meta.centerSub;

      const clean = (slices || [])
        .filter((s) => Number(s.value) > 0)
        .map((s, idx) => ({
          key: s.key || s.label || `slice-${idx}`,
          label: String(s.label || `Item ${idx + 1}`),
          value: Math.max(0, Number(s.value) || 0),
          color: resolveCssColor(s.color, "#ff6a3d"),
          unit: s.unit || ""
        }));

      this.targetSlices = clean;

      // Match existing renderSlices by key for smooth real-time morphing
      const prevMap = new Map(this.renderSlices.map((s) => [s.key, s]));
      this.renderSlices = clean.map((s) => {
        const prev = prevMap.get(s.key);
        return {
          ...s,
          displayValue: prev ? prev.displayValue : Math.max(0.01, s.value * 0.15)
        };
      });
    }

    _bindEvents() {
      const cv = this.canvas;
      cv.style.cursor = "grab";
      cv.style.touchAction = "none";

      this._onDown = (e) => {
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        cv.style.cursor = "grabbing";
        if (cv.setPointerCapture) {
          try { cv.setPointerCapture(e.pointerId); } catch (_) {}
        }
      };

      this._onUp = () => {
        this.dragging = false;
        cv.style.cursor = "grab";
      };

      this._onMove = (e) => {
        if (this.dragging) {
          const dx = e.clientX - this.lastX;
          const dy = e.clientY - this.lastY;
          this.lastX = e.clientX;
          this.lastY = e.clientY;
          this.rotation += dx * 0.012;
          this.tilt = clamp(this.tilt + dy * 0.004, 0.34, 0.92);
          return;
        }
        // Hover hit-test
        const rect = cv.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        this._updateHover(mx, my);
      };

      this._onLeave = () => {
        this.hoverIndex = -1;
        this.dragging = false;
        cv.style.cursor = "grab";
        if (this.onHover) this.onHover(null);
      };

      cv.addEventListener("pointerdown", this._onDown);
      window.addEventListener("pointerup", this._onUp);
      cv.addEventListener("pointermove", this._onMove);
      cv.addEventListener("pointerleave", this._onLeave);
    }

    _updateHover(mx, my) {
      if (!this._geom || this.renderSlices.length === 0) {
        this.hoverIndex = -1;
        return;
      }
      const { cx, cy, rx, ry, innerRx, innerRy } = this._geom;
      const dx = mx - cx;
      const dy = my - cy;
      const normOuter = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
      const normInner = this.innerRatio > 0 ? (dx * dx) / (innerRx * innerRx) + (dy * dy) / (innerRy * innerRy) : 2;
      if (normOuter > 1.12 || normInner < 0.92) {
        if (this.hoverIndex !== -1) {
          this.hoverIndex = -1;
          if (this.onHover) this.onHover(null);
        }
        return;
      }
      let ang = Math.atan2(dy / this.tilt, dx);
      if (ang < 0) ang += Math.PI * 2;

      let found = -1;
      for (let i = 0; i < this._hitSlices.length; i++) {
        const hs = this._hitSlices[i];
        let a0 = ((hs.start % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        let span = hs.end - hs.start;
        let diff = ((ang - a0) + Math.PI * 2) % (Math.PI * 2);
        if (diff <= span) {
          found = i;
          break;
        }
      }
      this.hoverIndex = found;
      if (this.onHover) {
        this.onHover(found >= 0 ? this.renderSlices[found] : null, mx, my);
      }
    }

    _startLoop() {
      const frame = () => {
        if (this._destroyed) return;
        this.draw();
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }

    draw() {
      if (!this.canvas || !this.canvas.isConnected) return;
      const { ctx, w, h } = setupHiDpiCanvas(this.canvas);
      const theme = getThemeColors();
      ctx.clearRect(0, 0, w, h);

      if (this.autoSpin && !this.dragging && this.hoverIndex < 0) {
        this.rotation += this.spinSpeed;
      }

      // Smooth value interpolation toward target values
      let total = 0;
      for (let i = 0; i < this.renderSlices.length; i++) {
        const rs = this.renderSlices[i];
        const ts = this.targetSlices[i];
        if (ts) {
          rs.displayValue += (ts.value - rs.displayValue) * 0.14;
          rs.color = ts.color;
          rs.label = ts.label;
          rs.unit = ts.unit;
        }
        total += Math.max(0, rs.displayValue);
      }

      if (this.renderSlices.length === 0 || total <= 0.0001) {
        ctx.fillStyle = theme.muted;
        ctx.font = "600 12px var(--font-mono, monospace)";
        ctx.textAlign = "center";
        ctx.fillText("Awaiting live data...", w / 2, h / 2);
        return;
      }

      const depth = Math.round(this.depth * (1.15 - this.tilt * 0.45));
      const rx = Math.min(w * 0.39, (h - depth - 20) * 0.48 / this.tilt);
      const ry = rx * this.tilt;
      const innerRx = rx * this.innerRatio;
      const innerRy = ry * this.innerRatio;
      const cx = w / 2;
      const cy = (h - depth) / 2 + 2;
      this._geom = { cx, cy, rx, ry, innerRx, innerRy };

      // Ambient shadow beneath the 3D cylinder
      ctx.save();
      const shadowGrad = ctx.createRadialGradient(cx, cy + depth + 6, rx * 0.2, cx, cy + depth + 6, rx * 1.15);
      shadowGrad.addColorStop(0, theme.isLight ? "rgba(28, 22, 18, 0.20)" : "rgba(0, 0, 0, 0.55)");
      shadowGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy + depth + 8, rx * 1.08, ry * 1.08, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Build slice angles
      let cursor = this.rotation;
      const slices = this.renderSlices.map((s, idx) => {
        const span = (s.displayValue / total) * Math.PI * 2;
        const start = cursor;
        const end = cursor + span;
        cursor = end;
        const mid = (start + end) / 2;
        const isHovered = idx === this.hoverIndex;
        const explode = isHovered ? 10 : 0;
        const ox = Math.cos(mid) * explode;
        const oy = Math.sin(mid) * explode * this.tilt;
        return { ...s, idx, start, end, mid, ox, oy, isHovered };
      });
      this._hitSlices = slices;

      // Sort slices back-to-front by average Y on the ellipse for clean 3D painter's overlap
      const sorted = [...slices].sort((a, b) => Math.sin(a.mid) - Math.sin(b.mid));

      // Draw outer & inner extruded 3D walls + radial cut walls
      const stepsPerRad = 22;
      for (const sl of sorted) {
        const segs = Math.max(4, Math.ceil((sl.end - sl.start) * stepsPerRad));
        const scx = cx + sl.ox;
        const scy = cy + sl.oy;

        // 1) Outer curved side wall (visible when sin(theta) > -0.15)
        for (let k = 0; k < segs; k++) {
          const a0 = sl.start + (sl.end - sl.start) * (k / segs);
          const a1 = sl.start + (sl.end - sl.start) * ((k + 1) / segs);
          const amid = (a0 + a1) / 2;
          if (Math.sin(amid) < -0.15) continue;

          const x0 = scx + Math.cos(a0) * rx;
          const y0 = scy + Math.sin(a0) * ry;
          const x1 = scx + Math.cos(a1) * rx;
          const y1 = scy + Math.sin(a1) * ry;

          const light = 0.56 + 0.24 * Math.max(0, Math.sin(amid)) + 0.12 * Math.cos(amid + 0.5);
          ctx.fillStyle = shadeColor(sl.color, light);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.lineTo(x1, y1 + depth);
          ctx.lineTo(x0, y0 + depth);
          ctx.closePath();
          ctx.fill();
        }

        // 2) Inner donut hole curved wall (visible on the back side: sin(theta) < 0.15)
        if (this.innerRatio > 0) {
          for (let k = 0; k < segs; k++) {
            const a0 = sl.start + (sl.end - sl.start) * (k / segs);
            const a1 = sl.start + (sl.end - sl.start) * ((k + 1) / segs);
            const amid = (a0 + a1) / 2;
            if (Math.sin(amid) > 0.15) continue;

            const x0 = scx + Math.cos(a0) * innerRx;
            const y0 = scy + Math.sin(a0) * innerRy;
            const x1 = scx + Math.cos(a1) * innerRx;
            const y1 = scy + Math.sin(a1) * innerRy;

            ctx.fillStyle = shadeColor(sl.color, 0.45);
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.lineTo(x1, y1 + depth);
            ctx.lineTo(x0, y0 + depth);
            ctx.closePath();
            ctx.fill();
          }
        }

        // 3) Side cut walls (when hovered/exploded or thin gaps)
        if (sl.isHovered) {
          [sl.start, sl.end].forEach((edgeAng) => {
            const ix = scx + Math.cos(edgeAng) * innerRx;
            const iy = scy + Math.sin(edgeAng) * innerRy;
            const ox = scx + Math.cos(edgeAng) * rx;
            const oy = scy + Math.sin(edgeAng) * ry;
            ctx.fillStyle = shadeColor(sl.color, 0.52);
            ctx.beginPath();
            ctx.moveTo(ix, iy);
            ctx.lineTo(ox, oy);
            ctx.lineTo(ox, oy + depth);
            ctx.lineTo(ix, iy + depth);
            ctx.closePath();
            ctx.fill();
          });
        }
      }

      // 4) Top faces of all slices
      for (const sl of sorted) {
        const scx = cx + sl.ox;
        const scy = cy + sl.oy;
        const segs = Math.max(4, Math.ceil((sl.end - sl.start) * stepsPerRad));

        const topGrad = ctx.createLinearGradient(scx - rx, scy - ry, scx + rx, scy + ry);
        topGrad.addColorStop(0, shadeColor(sl.color, sl.isHovered ? 1.18 : 1.08));
        topGrad.addColorStop(1, shadeColor(sl.color, sl.isHovered ? 0.96 : 0.88));

        ctx.fillStyle = topGrad;
        ctx.strokeStyle = theme.surface;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let k = 0; k <= segs; k++) {
          const a = sl.start + (sl.end - sl.start) * (k / segs);
          const px = scx + Math.cos(a) * rx;
          const py = scy + Math.sin(a) * ry;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        if (this.innerRatio > 0) {
          for (let k = segs; k >= 0; k--) {
            const a = sl.start + (sl.end - sl.start) * (k / segs);
            const px = scx + Math.cos(a) * innerRx;
            const py = scy + Math.sin(a) * innerRy;
            ctx.lineTo(px, py);
          }
        } else {
          ctx.lineTo(scx, scy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Top % badge for large enough slices
        const pct = Math.round((sl.displayValue / total) * 100);
        if (pct >= 8) {
          const lr = this.innerRatio > 0 ? (rx + innerRx) * 0.52 : rx * 0.64;
          const lx = scx + Math.cos(sl.mid) * lr;
          const ly = scy + Math.sin(sl.mid) * lr * this.tilt;
          ctx.fillStyle = "#ffffff";
          ctx.font = "700 10px 'JetBrains Mono', monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.shadowColor = "rgba(0,0,0,0.55)";
          ctx.shadowBlur = 4;
          ctx.fillText(`${pct}%`, lx, ly);
          ctx.shadowBlur = 0;
        }
      }

      // 5) Center Donut Readout
      if (this.innerRatio > 0 && (this.centerLabel || this.hoverIndex >= 0)) {
        const active = this.hoverIndex >= 0 ? this.renderSlices[this.hoverIndex] : null;
        const mainTxt = active ? `${Math.round((active.displayValue / total) * 100)}%` : this.centerLabel;
        const subTxt = active ? active.label.slice(0, 14) : this.centerSub;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = theme.text;
        ctx.font = "800 15px var(--font-sans, sans-serif)";
        ctx.fillText(mainTxt, cx, cy - 4);
        if (subTxt) {
          ctx.fillStyle = theme.muted;
          ctx.font = "600 9.5px 'JetBrains Mono', monospace";
          ctx.fillText(subTxt, cx, cy + 12);
        }
      }
    }

    destroy() {
      this._destroyed = true;
      this.canvas.removeEventListener("pointerdown", this._onDown);
      window.removeEventListener("pointerup", this._onUp);
      this.canvas.removeEventListener("pointermove", this._onMove);
      this.canvas.removeEventListener("pointerleave", this._onLeave);
    }
  }

  // ========================================================================
  // 2. DRAGGABLE 3D BAR TERRAIN CHART (Waiting-Time / Algorithm Terrain)
  // ========================================================================
  class Terrain3DChart {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.yaw = options.yaw ?? 0.68;
      this.pitch = options.pitch ?? 0.52;
      this.autoSpin = options.autoSpin ?? true;
      this.spinSpeed = options.spinSpeed ?? 0.0038;
      this.selectedRow = options.selectedRow ?? 0;
      this.onHover = options.onHover || null;

      this.rows = []; // [{ label, color, values: [{ label, value }] }]
      this._displayValues = []; // 2D array matching rows x cols
      this.dragging = false;
      this.lastX = 0;
      this.lastY = 0;
      this._destroyed = false;
      this._projectedBars = [];
      this.hoverCell = null;

      this._bindEvents();
      this._startLoop();
    }

    setData(rows, selectedRow = 0) {
      this.selectedRow = selectedRow;
      const cleanRows = (rows || []).map((r, ri) => ({
        label: String(r.label || `Row ${ri + 1}`),
        color: resolveCssColor(r.color, "#ff6a3d"),
        values: (r.values || []).map((v, ci) => ({
          label: String(v.label || `P${ci + 1}`),
          value: Math.max(0, Number(v.value) || 0)
        }))
      }));

      this.rows = cleanRows;
      // Preserve smooth heights where dimensions match
      this._displayValues = cleanRows.map((r, ri) =>
        r.values.map((v, ci) => {
          const prev = this._displayValues[ri] && this._displayValues[ri][ci];
          return prev !== undefined ? prev : 0.05;
        })
      );
    }

    setSelectedRow(idx) {
      this.selectedRow = idx;
    }

    _bindEvents() {
      const cv = this.canvas;
      cv.style.cursor = "grab";
      cv.style.touchAction = "none";

      this._onDown = (e) => {
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        cv.style.cursor = "grabbing";
        if (cv.setPointerCapture) {
          try { cv.setPointerCapture(e.pointerId); } catch (_) {}
        }
      };

      this._onUp = () => {
        this.dragging = false;
        cv.style.cursor = "grab";
      };

      this._onMove = (e) => {
        if (this.dragging) {
          const dx = e.clientX - this.lastX;
          const dy = e.clientY - this.lastY;
          this.lastX = e.clientX;
          this.lastY = e.clientY;
          this.yaw += dx * 0.01;
          this.pitch = clamp(this.pitch + dy * 0.006, 0.24, 1.05);
          return;
        }
        const rect = cv.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        this._hitTest(mx, my);
      };

      this._onLeave = () => {
        this.dragging = false;
        this.hoverCell = null;
        cv.style.cursor = "grab";
        if (this.onHover) this.onHover(null);
      };

      cv.addEventListener("pointerdown", this._onDown);
      window.addEventListener("pointerup", this._onUp);
      cv.addEventListener("pointermove", this._onMove);
      cv.addEventListener("pointerleave", this._onLeave);
    }

    _hitTest(mx, my) {
      let hit = null;
      for (let i = this._projectedBars.length - 1; i >= 0; i--) {
        const b = this._projectedBars[i];
        if (mx >= b.minX && mx <= b.maxX && my >= b.minY && my <= b.maxY) {
          hit = b;
          break;
        }
      }
      this.hoverCell = hit ? { ri: hit.ri, ci: hit.ci } : null;
      if (this.onHover) {
        this.onHover(hit ? { rowLabel: hit.rowLabel, colLabel: hit.colLabel, value: hit.value, color: hit.color } : null, mx, my);
      }
    }

    _project(x, y, z, cx, cy, scale) {
      const cyw = Math.cos(this.yaw);
      const syw = Math.sin(this.yaw);
      const cph = Math.cos(this.pitch);
      const sph = Math.sin(this.pitch);

      const x1 = x * cyw - z * syw;
      const z1 = x * syw + z * cyw;
      const y2 = y * cph - z1 * sph;
      const z2 = y * sph + z1 * cph;

      const fov = 18;
      const persp = fov / (fov + z2 + 7.5);
      return {
        sx: cx + x1 * scale * persp,
        sy: cy - y2 * scale * persp,
        depth: z2
      };
    }

    _startLoop() {
      const frame = () => {
        if (this._destroyed) return;
        this.draw();
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }

    draw() {
      if (!this.canvas || !this.canvas.isConnected) return;
      const { ctx, w, h } = setupHiDpiCanvas(this.canvas);
      const theme = getThemeColors();
      ctx.clearRect(0, 0, w, h);

      if (this.autoSpin && !this.dragging && !this.hoverCell) {
        this.yaw += this.spinSpeed;
      }

      const numRows = this.rows.length;
      const numCols = numRows > 0 ? Math.max(...this.rows.map((r) => r.values.length), 1) : 0;

      if (numRows === 0 || numCols === 0) {
        ctx.fillStyle = theme.muted;
        ctx.font = "600 12px 'JetBrains Mono', monospace";
        ctx.textAlign = "center";
        ctx.fillText("Add tasks or run scheduler to render 3D terrain", w / 2, h / 2);
        return;
      }

      // Smoothly animate bar heights & find max value
      let maxVal = 1;
      for (let ri = 0; ri < numRows; ri++) {
        for (let ci = 0; ci < this.rows[ri].values.length; ci++) {
          const target = this.rows[ri].values[ci].value;
          this._displayValues[ri][ci] += (target - this._displayValues[ri][ci]) * 0.12;
          if (target > maxVal) maxVal = target;
        }
      }

      const cx = w * 0.5;
      const cy = h * 0.64;
      const scale = Math.min(w, h * 1.25) * 0.115;

      // 1) Draw 3D Floor Grid
      const gridHalf = Math.max(numCols, numRows) * 0.72 + 1.0;
      ctx.strokeStyle = theme.isLight ? "rgba(122, 109, 96, 0.25)" : "rgba(168, 154, 136, 0.16)";
      ctx.lineWidth = 1;
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const t = -gridHalf + (2 * gridHalf * i) / steps;
        const a = this._project(t, 0, -gridHalf, cx, cy, scale);
        const b = this._project(t, 0, gridHalf, cx, cy, scale);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();

        const c = this._project(-gridHalf, 0, t, cx, cy, scale);
        const d = this._project(gridHalf, 0, t, cx, cy, scale);
        ctx.beginPath();
        ctx.moveTo(c.sx, c.sy);
        ctx.lineTo(d.sx, d.sy);
        ctx.stroke();
      }

      // 2) Build 3D Bar Primitives & Sort Back-to-Front
      const spacingX = Math.min(1.18, 7.6 / Math.max(numCols, 2));
      const spacingZ = Math.min(1.45, 7.2 / Math.max(numRows, 2));
      const halfBar = Math.min(0.32, spacingX * 0.34);

      const bars = [];
      for (let ri = 0; ri < numRows; ri++) {
        const row = this.rows[ri];
        for (let ci = 0; ci < row.values.length; ci++) {
          const val = this._displayValues[ri][ci];
          const barH = Math.max(0.14, (val / maxVal) * 3.8);
          const bx = (ci - (row.values.length - 1) / 2) * spacingX;
          const bz = (ri - (numRows - 1) / 2) * spacingZ;
          const centerProj = this._project(bx, barH * 0.5, bz, cx, cy, scale);
          bars.push({
            ri,
            ci,
            bx,
            bz,
            barH,
            value: row.values[ci].value,
            rowLabel: row.label,
            colLabel: row.values[ci].label,
            color: row.color,
            isSelected: ri === this.selectedRow,
            isHovered: this.hoverCell && this.hoverCell.ri === ri && this.hoverCell.ci === ci,
            depth: centerProj.depth
          });
        }
      }

      bars.sort((a, b) => b.depth - a.depth);
      this._projectedBars = [];

      // 3) Render each 3D Box (only front-facing vertical faces + top face)
      for (const b of bars) {
        const { bx, bz, barH, color, isSelected, isHovered } = b;
        const alpha = isSelected || isHovered ? 0.98 : 0.44;
        const x0 = bx - halfBar, x1 = bx + halfBar;
        const z0 = bz - halfBar, z1 = bz + halfBar;

        const pts = [
          this._project(x0, 0, z0, cx, cy, scale),     // 0: bottom back-left
          this._project(x1, 0, z0, cx, cy, scale),     // 1: bottom back-right
          this._project(x1, 0, z1, cx, cy, scale),     // 2: bottom front-right
          this._project(x0, 0, z1, cx, cy, scale),     // 3: bottom front-left
          this._project(x0, barH, z0, cx, cy, scale),  // 4: top back-left
          this._project(x1, barH, z0, cx, cy, scale),  // 5: top back-right
          this._project(x1, barH, z1, cx, cy, scale),  // 6: top front-right
          this._project(x0, barH, z1, cx, cy, scale)   // 7: top front-left
        ];

        const drawQuad = (idxList, shade) => {
          ctx.fillStyle = shadeColor(color, shade, alpha);
          ctx.strokeStyle = isHovered ? "#ffffff" : shadeColor(color, 0.45, alpha);
          ctx.lineWidth = isHovered ? 1.5 : 0.7;
          ctx.beginPath();
          ctx.moveTo(pts[idxList[0]].sx, pts[idxList[0]].sy);
          for (let k = 1; k < idxList.length; k++) {
            ctx.lineTo(pts[idxList[k]].sx, pts[idxList[k]].sy);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        };

        // Determine visible side faces by camera view direction in XZ plane
        const camX = -Math.sin(this.yaw);
        const camZ = Math.cos(this.yaw);

        if (camZ < 0) drawQuad([0, 1, 5, 4], 0.64); // -Z face
        if (camZ >= 0) drawQuad([3, 2, 6, 7], 0.78); // +Z face
        if (camX < 0) drawQuad([0, 3, 7, 4], 0.54); // -X face
        if (camX >= 0) drawQuad([1, 2, 6, 5], 0.88); // +X face
        drawQuad([4, 5, 6, 7], isHovered ? 1.24 : 1.08); // Top face

        const xs = pts.map((p) => p.sx);
        const ys = pts.map((p) => p.sy);
        this._projectedBars.push({
          ...b,
          minX: Math.min(...xs),
          maxX: Math.max(...xs),
          minY: Math.min(...ys),
          maxY: Math.max(...ys)
        });
      }
    }

    destroy() {
      this._destroyed = true;
      this.canvas.removeEventListener("pointerdown", this._onDown);
      window.removeEventListener("pointerup", this._onUp);
      this.canvas.removeEventListener("pointermove", this._onMove);
      this.canvas.removeEventListener("pointerleave", this._onLeave);
    }
  }

  // ========================================================================
  // 3. REAL-TIME INTERACTIVE 3D CPU CORE WAVE / SURFACE MESH
  // ========================================================================
  class Surface3DWaveChart {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.maxHistory = options.maxHistory ?? 18;
      this.yaw = options.yaw ?? -0.58;
      this.pitch = options.pitch ?? 0.50;
      this.autoDrift = options.autoDrift ?? true;
      this.onHover = options.onHover || null;

      this.coreCount = 4;
      this.history = []; // array of snapshots (each is array of CPU% 0..100)
      this._displayGrid = [];
      this._projectedNodes = [];
      this.hoverNode = null;
      this.dragging = false;
      this.lastX = 0;
      this.lastY = 0;
      this._destroyed = false;

      this._bindEvents();
      this._startLoop();
    }

    pushSample(perCoreCpu) {
      const vals = (perCoreCpu && perCoreCpu.length ? perCoreCpu : [0, 0, 0, 0])
        .slice(0, 12)
        .map((v) => clamp(Number(v) || 0, 0, 100));
      if (vals.length !== this.coreCount) {
        this.coreCount = vals.length;
        this.history = Array.from({ length: this.maxHistory }, () => vals.slice());
        this._displayGrid = this.history.map((r) => r.slice());
        return;
      }
      this.history.push(vals);
      if (this.history.length > this.maxHistory) {
        this.history.shift();
      }
      while (this._displayGrid.length < this.history.length) {
        this._displayGrid.push(vals.slice());
      }
      if (this._displayGrid.length > this.maxHistory) {
        this._displayGrid.shift();
      }
    }

    _bindEvents() {
      const cv = this.canvas;
      cv.style.cursor = "grab";
      cv.style.touchAction = "none";

      this._onDown = (e) => {
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        cv.style.cursor = "grabbing";
        if (cv.setPointerCapture) {
          try { cv.setPointerCapture(e.pointerId); } catch (_) {}
        }
      };

      this._onUp = () => {
        this.dragging = false;
        cv.style.cursor = "grab";
      };

      this._onMove = (e) => {
        if (this.dragging) {
          const dx = e.clientX - this.lastX;
          const dy = e.clientY - this.lastY;
          this.lastX = e.clientX;
          this.lastY = e.clientY;
          this.yaw += dx * 0.01;
          this.pitch = clamp(this.pitch + dy * 0.006, 0.22, 1.05);
          return;
        }
        const rect = cv.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        this._hitTest(mx, my);
      };

      this._onLeave = () => {
        this.dragging = false;
        this.hoverNode = null;
        cv.style.cursor = "grab";
        if (this.onHover) this.onHover(null);
      };

      cv.addEventListener("pointerdown", this._onDown);
      window.addEventListener("pointerup", this._onUp);
      cv.addEventListener("pointermove", this._onMove);
      cv.addEventListener("pointerleave", this._onLeave);
    }

    _hitTest(mx, my) {
      let best = null;
      let bestD = 16;
      for (let i = 0; i < this._projectedNodes.length; i++) {
        const n = this._projectedNodes[i];
        const d = Math.hypot(mx - n.sx, my - n.sy);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
      this.hoverNode = best;
      if (this.onHover) {
        this.onHover(best ? { core: best.core, age: best.age, value: best.value } : null, mx, my);
      }
    }

    _project(x, y, z, cx, cy, scale) {
      const cyw = Math.cos(this.yaw);
      const syw = Math.sin(this.yaw);
      const cph = Math.cos(this.pitch);
      const sph = Math.sin(this.pitch);

      const x1 = x * cyw - z * syw;
      const z1 = x * syw + z * cyw;
      const y2 = y * cph - z1 * sph;
      const z2 = y * sph + z1 * cph;
      const persp = 5.2 / (5.2 + z2 * 0.42);
      return {
        sx: cx + x1 * scale * persp,
        sy: cy - y2 * scale * persp,
        depth: z2
      };
    }

    _heatColor(val, theme, alpha = 0.86) {
      const t = clamp(val / 100, 0, 1);
      const cLow = hexToRgb(theme.accent);
      const cMid = hexToRgb(theme.warning);
      const cHigh = hexToRgb(theme.danger);
      let r, g, b;
      if (t < 0.5) {
        const k = t * 2;
        r = Math.round(cLow.r + (cMid.r - cLow.r) * k);
        g = Math.round(cLow.g + (cMid.g - cLow.g) * k);
        b = Math.round(cLow.b + (cMid.b - cLow.b) * k);
      } else {
        const k = (t - 0.5) * 2;
        r = Math.round(cMid.r + (cHigh.r - cMid.r) * k);
        g = Math.round(cMid.g + (cHigh.g - cMid.g) * k);
        b = Math.round(cMid.b + (cHigh.b - cMid.b) * k);
      }
      return `rgba(${r},${g},${b},${alpha})`;
    }

    _startLoop() {
      const frame = () => {
        if (this._destroyed) return;
        this.draw();
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }

    draw() {
      if (!this.canvas || !this.canvas.isConnected) return;
      const { ctx, w, h } = setupHiDpiCanvas(this.canvas);
      const theme = getThemeColors();
      ctx.clearRect(0, 0, w, h);

      if (this.autoDrift && !this.dragging && !this.hoverNode) {
        this.yaw += 0.0012;
      }

      if (this.history.length === 0) {
        ctx.fillStyle = theme.muted;
        ctx.font = "600 12px var(--font-mono, monospace)";
        ctx.textAlign = "center";
        ctx.fillText("Waiting for live CPU core stream...", w / 2, h / 2);
        return;
      }

      // Smooth morph toward latest target history
      for (let ti = 0; ti < this.history.length; ti++) {
        if (!this._displayGrid[ti]) this._displayGrid[ti] = this.history[ti].slice();
        for (let ci = 0; ci < this.coreCount; ci++) {
          const target = this.history[ti][ci] || 0;
          const prev = this._displayGrid[ti][ci] || 0;
          this._displayGrid[ti][ci] = prev + (target - prev) * 0.18;
        }
      }

      const cx = w / 2;
      const cy = h * 0.68;
      const scale = Math.min(w * 0.25, h * 0.34);
      const rows = this._displayGrid.length;
      const cols = Math.max(2, this.coreCount);
      const spanX = 2.6;
      const spanZ = 2.2;
      const maxH = 1.65;

      // Base floor grid
      ctx.strokeStyle = theme.isLight ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.09)";
      ctx.lineWidth = 1;
      for (let g = 0; g <= 4; g++) {
        const gx = -spanX / 2 + (g / 4) * spanX;
        const p0 = this._project(gx, 0, -spanZ / 2, cx, cy, scale);
        const p1 = this._project(gx, 0, spanZ / 2, cx, cy, scale);
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.stroke();

        const gz = -spanZ / 2 + (g / 4) * spanZ;
        const q0 = this._project(-spanX / 2, 0, gz, cx, cy, scale);
        const q1 = this._project(spanX / 2, 0, gz, cx, cy, scale);
        ctx.beginPath();
        ctx.moveTo(q0.sx, q0.sy);
        ctx.lineTo(q1.sx, q1.sy);
        ctx.stroke();
      }

      // Compute 3D mesh vertices
      const gridPts = [];
      this._projectedNodes = [];
      for (let ti = 0; ti < rows; ti++) {
        const rowPts = [];
        const z = -spanZ / 2 + (rows > 1 ? (ti / (rows - 1)) * spanZ : 0);
        for (let ci = 0; ci < cols; ci++) {
          const val = this._displayGrid[ti][ci] || 0;
          const x = -spanX / 2 + (cols > 1 ? (ci / (cols - 1)) * spanX : 0);
          const y = Math.max(0.03, (val / 100) * maxH);
          const pt = this._project(x, y, z, cx, cy, scale);
          const node = { ...pt, core: ci, age: rows - 1 - ti, value: Math.round(val * 10) / 10 };
          rowPts.push(node);
          this._projectedNodes.push(node);
        }
        gridPts.push(rowPts);
      }

      // Painter-sorted 3D surface quads
      const quads = [];
      for (let ti = 0; ti < rows - 1; ti++) {
        for (let ci = 0; ci < cols - 1; ci++) {
          const p0 = gridPts[ti][ci];
          const p1 = gridPts[ti][ci + 1];
          const p2 = gridPts[ti + 1][ci + 1];
          const p3 = gridPts[ti + 1][ci];
          const avgVal = (p0.value + p1.value + p2.value + p3.value) / 4;
          const avgDepth = (p0.depth + p1.depth + p2.depth + p3.depth) / 4;
          quads.push({ pts: [p0, p1, p2, p3], val: avgVal, depth: avgDepth });
        }
      }
      quads.sort((a, b) => b.depth - a.depth);

      for (const q of quads) {
        ctx.fillStyle = this._heatColor(q.val, theme, 0.56);
        ctx.strokeStyle = this._heatColor(Math.min(100, q.val + 18), theme, 0.85);
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(q.pts[0].sx, q.pts[0].sy);
        ctx.lineTo(q.pts[1].sx, q.pts[1].sy);
        ctx.lineTo(q.pts[2].sx, q.pts[2].sy);
        ctx.lineTo(q.pts[3].sx, q.pts[3].sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Front ridge core labels & glowing dots for latest sample
      const latestRow = gridPts[rows - 1] || [];
      ctx.font = "700 10px var(--font-mono, monospace)";
      ctx.textAlign = "center";
      for (let ci = 0; ci < latestRow.length; ci++) {
        const pt = latestRow[ci];
        ctx.fillStyle = this._heatColor(pt.value, theme, 1);
        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        const basePt = this._project(
          -spanX / 2 + (cols > 1 ? (ci / (cols - 1)) * spanX : 0),
          0,
          spanZ / 2 + 0.16,
          cx,
          cy,
          scale
        );
        ctx.fillStyle = theme.muted;
        ctx.fillText(`C${ci}`, basePt.sx, basePt.sy + 4);
      }

      if (this.hoverNode) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(this.hoverNode.sx, this.hoverNode.sy, 6, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    destroy() {
      this._destroyed = true;
      this.canvas.removeEventListener("pointerdown", this._onDown);
      window.removeEventListener("pointerup", this._onUp);
      this.canvas.removeEventListener("pointermove", this._onMove);
      this.canvas.removeEventListener("pointerleave", this._onLeave);
    }
  }

  global.Charts3D = {
    Pie3DChart,
    Terrain3DChart,
    Surface3DWaveChart,
    getThemeColors,
    resolveCssColor
  };
})(window);
