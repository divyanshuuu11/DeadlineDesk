"use strict";

/**
 * DeadlineDesk OS — Lazy-loaded 3D Deadline Universe
 * Uses Three.js WebGL when available and automatically falls back
 * to a lightweight 2D-projected Canvas orbital engine when WebGL or
 * network ESM loading is unavailable.
 */
(function () {
  const THREE_CDN = "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";
  // Touch screens use the lightweight interactive orbital projection.
  const mobileLite = window.matchMedia("(max-width: 1024px) and (pointer: coarse)").matches;

  function canUseWebGL() {
    try {
      const c = document.createElement("canvas");
      return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
    } catch {
      return false;
    }
  }

  function urgencySpec(item, dayDiffFn) {
    if (item.done) {
      return { tier: "done", radius: 8.6, color: 0x6b7d99, hex: "#6B7D99", size: 0.34, speed: 0.08, ring: false, label: "Completed" };
    }
    const diff = dayDiffFn(item.due);
    if (Number.isNaN(diff) || diff > 7) {
      return { tier: "calm", radius: 7.2, color: 0xdde7ff, hex: "#DDE7FF", size: 0.44, speed: 0.14, ring: false, label: Number.isNaN(diff) ? "Upcoming" : "In " + diff + "d" };
    }
    if (diff <= 1) {
      return {
        tier: "urgent",
        radius: 3.5,
        color: 0xff9068,
        hex: "#FF9068",
        size: 0.62,
        speed: 0.28,
        ring: true,
        label: diff < 0 ? Math.abs(diff) + "d overdue" : diff === 0 ? "Due today" : "Due tomorrow"
      };
    }
    return { tier: "soon", radius: 5.3, color: 0x4169e1, hex: "#4169E1", size: 0.52, speed: 0.2, ring: false, label: "In " + diff + "d" };
  }

  function createUniverseController(options) {
    const { stage, tooltip, engineBadge, loadingEl, onSelect, dayDifference, prefersReducedMotion } = options;

    let items = [];
    let active = false;
    let orbitPaused = false;
    let destroyed = false;
    let engine = null;
    let stageVisible = true;
    function syncActivity() {
      engine?.setActive(active && stageVisible && !document.hidden);
    }
    function onVisibilityChange() { syncActivity(); }
    document.addEventListener("visibilitychange", onVisibilityChange);
    const stageObserver = typeof IntersectionObserver === "function"
      ? new IntersectionObserver(entries => {
          stageVisible = Boolean(entries[0]?.isIntersecting);
          syncActivity();
        }, { threshold: 0.01 })
      : null;
    stageObserver?.observe(stage);

    function showTooltip(item, x, y, label) {
      if (!tooltip) return;
      tooltip.replaceChildren();
      const title = document.createElement("strong");
      title.textContent = item.title;
      const meta = document.createElement("small");
      meta.textContent = item.subject + " · " + label;
      tooltip.append(title, meta);
      const box = stage.getBoundingClientRect();
      const left = Math.max(10, Math.min(box.width - 220, x + 14));
      const top = Math.max(10, Math.min(box.height - 68, y - 16));
      tooltip.style.left = left + "px";
      tooltip.style.top = top + "px";
      tooltip.hidden = false;
    }

    function hideTooltip() {
      if (tooltip) tooltip.hidden = true;
    }

    async function init() {
      if (loadingEl) loadingEl.hidden = false;
      if (engineBadge) engineBadge.textContent = "Loading 3D…";

      if (!mobileLite && canUseWebGL() && location.protocol !== "file:") {
        try {
          const THREE = await import(THREE_CDN);
          if (destroyed) return;
          engine = buildThreeEngine(THREE);
          if (engineBadge) engineBadge.textContent = "Three.js WebGL";
          if (loadingEl) loadingEl.hidden = true;
          engine.setItems(items);
          syncActivity();
          return;
        } catch {
          /* Fall through to lightweight Canvas orbital engine */
        }
      }

      if (destroyed) return;
      engine = buildCanvasFallbackEngine();
      if (engineBadge) engineBadge.textContent = mobileLite ? "Orbit · Lite" : "2D Orbital";
      if (loadingEl) loadingEl.hidden = true;
      engine.setItems(items);
      syncActivity();
    }

    function buildThreeEngine(THREE) {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.setAttribute("aria-label", "Interactive 3D Deadline Universe");
      stage.append(renderer.domElement);

      const scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x0c1526, 0.026);

      const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 120);
      let camTheta = 0.45, camPhi = 1.05, camRadius = 15.5;
      let targetTheta = camTheta, targetPhi = camPhi, targetRadius = camRadius;
      let pointerNX = 0, pointerNY = 0;

      const ambient = new THREE.AmbientLight(0xdde7ff, 0.92);
      scene.add(ambient);

      const keyLight = new THREE.DirectionalLight(0xf8f7f3, 1.45);
      keyLight.position.set(8, 13, 9);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(512, 512);
      scene.add(keyLight);

      const coreLight = new THREE.PointLight(0xdde7ff, 2.2, 22);
      coreLight.position.set(0, 0.6, 0);
      scene.add(coreLight);

      const warmRim = new THREE.PointLight(0xff9068, 1.25, 24);
      warmRim.position.set(-7, -3, -5);
      scene.add(warmRim);

      // Subtle starfield dust
      const starGeo = new THREE.BufferGeometry();
      const starCount = 240;
      const starPos = new Float32Array(starCount * 3);
      for (let i = 0; i < starCount; i++) {
        starPos[i * 3] = (Math.random() - 0.5) * 46;
        starPos[i * 3 + 1] = (Math.random() - 0.5) * 28;
        starPos[i * 3 + 2] = (Math.random() - 0.5) * 46;
      }
      starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
      const starMat = new THREE.PointsMaterial({ color: 0xdde7ff, size: 0.11, transparent: true, opacity: 0.55 });
      scene.add(new THREE.Points(starGeo, starMat));

      // Central DeadlineDesk Core
      const coreGroup = new THREE.Group();
      const coreMesh = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.35, 0),
        new THREE.MeshStandardMaterial({
          color: 0x4169e1,
          emissive: 0x182b49,
          roughness: 0.26,
          metalness: 0.36
        })
      );
      coreMesh.castShadow = true;
      coreGroup.add(coreMesh);

      const coreWire = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.56, 0),
        new THREE.MeshBasicMaterial({ color: 0xdde7ff, wireframe: true, transparent: true, opacity: 0.34 })
      );
      coreGroup.add(coreWire);

      [3.5, 5.3, 7.2].forEach((r, idx) => {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(r - 0.025, r + 0.025, 72),
          new THREE.MeshBasicMaterial({
            color: idx === 0 ? 0xff9068 : idx === 1 ? 0x4169e1 : 0xdde7ff,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: idx === 0 ? 0.36 : 0.22
          })
        );
        ring.rotation.x = Math.PI / 2;
        scene.add(ring);
      });

      scene.add(coreGroup);

      const planetGroup = new THREE.Group();
      scene.add(planetGroup);
      let planetNodes = [];
      let hoveredNode = null;

      function rebuildPlanets() {
        while (planetGroup.children.length) {
          const child = planetGroup.children.pop();
          child.traverse(obj => {
            if (obj.geometry) obj.geometry.dispose();
            if (obj.material) obj.material.dispose();
          });
        }
        planetNodes = [];

        const grouped = { urgent: [], soon: [], calm: [], done: [] };
        items.forEach(item => {
          const spec = urgencySpec(item, dayDifference);
          grouped[spec.tier].push({ item, spec });
        });

        Object.values(grouped).forEach(bucket => {
          bucket.forEach((entry, idx) => {
            const { item, spec } = entry;
            const angle = (Math.PI * 2 * idx) / Math.max(1, bucket.length) + (spec.radius * 0.4);
            const node = new THREE.Group();
            const mesh = new THREE.Mesh(
              new THREE.SphereGeometry(spec.size, 24, 24),
              new THREE.MeshStandardMaterial({
                color: spec.color,
                emissive: spec.tier === "urgent" ? 0x702d18 : 0x182b49,
                emissiveIntensity: spec.tier === "urgent" ? 0.55 : 0.35,
                roughness: 0.32,
                metalness: 0.22
              })
            );
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.userData.planetRef = null;
            node.add(mesh);

            if (spec.ring) {
              const halo = new THREE.Mesh(
                new THREE.TorusGeometry(spec.size * 1.48, 0.035, 10, 40),
                new THREE.MeshBasicMaterial({ color: 0xf9dec4, transparent: true, opacity: 0.72 })
              );
              halo.rotation.x = Math.PI / 2.4;
              node.add(halo);
            }

            const yOffset = ((idx % 3) - 1) * 0.48;
            node.position.set(Math.cos(angle) * spec.radius, yOffset, Math.sin(angle) * spec.radius);
            planetGroup.add(node);

            const record = { node, mesh, item, spec, angle, yOffset, scale: 1 };
            mesh.userData.planetRef = record;
            planetNodes.push(record);
          });
        });
      }

      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let dragging = false;
      let dragStartX = 0, dragStartY = 0;
      let dragMoved = false;

      function resize() {
        const w = stage.clientWidth || 640;
        const h = stage.clientHeight || 420;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
      resize();
      window.addEventListener("resize", resize);

      const dom = renderer.domElement;
      dom.addEventListener("pointerdown", e => {
        dragging = true;
        dragMoved = false;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
      });
      window.addEventListener("pointerup", () => { dragging = false; });

      dom.addEventListener("pointermove", e => {
        const rect = dom.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        pointerNX = pointer.x * 0.14;
        pointerNY = pointer.y * 0.1;

        if (dragging) {
          const dx = e.clientX - dragStartX;
          const dy = e.clientY - dragStartY;
          if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragMoved = true;
          dragStartX = e.clientX;
          dragStartY = e.clientY;
          targetTheta -= dx * 0.008;
          targetPhi = Math.max(0.35, Math.min(1.42, targetPhi - dy * 0.006));
          hideTooltip();
          return;
        }

        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(planetNodes.map(n => n.mesh), false);
        const hit = hits[0]?.object?.userData?.planetRef || null;
        hoveredNode = hit;
        dom.style.cursor = hit ? "pointer" : "grab";
        if (hit) {
          showTooltip(hit.item, e.clientX - rect.left, e.clientY - rect.top, hit.spec.label);
        } else {
          hideTooltip();
        }
      });

      dom.addEventListener("pointerleave", () => {
        hoveredNode = null;
        hideTooltip();
      });

      dom.addEventListener("click", e => {
        if (dragMoved) return;
        const rect = dom.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(planetNodes.map(n => n.mesh), false);
        const hit = hits[0]?.object?.userData?.planetRef;
        if (hit) {
          targetRadius = Math.max(9.5, hit.spec.radius + 5.5);
          onSelect(hit.item.id);
        }
      });

      dom.addEventListener("wheel", e => {
        e.preventDefault();
        targetRadius = Math.max(7.5, Math.min(24, targetRadius + e.deltaY * 0.01));
      }, { passive: false });

      let raf = 0;
      let lastTime = performance.now();

      function renderFrame(now) {
        raf = 0;
        if (destroyed || !active || document.hidden) return;
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        const reduce = prefersReducedMotion();
        if (!reduce) {
          coreMesh.rotation.y += dt * 0.42;
          coreMesh.rotation.x += dt * 0.16;
          coreWire.rotation.y -= dt * 0.25;
        }

        planetNodes.forEach(p => {
          if (!reduce && !orbitPaused && hoveredNode !== p) {
            p.angle += dt * p.spec.speed;
          }
          p.node.position.x = Math.cos(p.angle) * p.spec.radius;
          p.node.position.z = Math.sin(p.angle) * p.spec.radius;
          p.node.position.y = p.yOffset + (reduce ? 0 : Math.sin(now * 0.0018 + p.angle) * 0.16);
          const targetScale = hoveredNode === p ? 1.28 : 1;
          p.scale += (targetScale - p.scale) * 0.16;
          p.node.scale.setScalar(p.scale);
        });

        const ease = reduce ? 1 : 0.09;
        camTheta += (targetTheta + pointerNX - camTheta) * ease;
        camPhi += (targetPhi + pointerNY - camPhi) * ease;
        camRadius += (targetRadius - camRadius) * ease;

        camera.position.set(
          camRadius * Math.sin(camPhi) * Math.sin(camTheta),
          camRadius * Math.cos(camPhi),
          camRadius * Math.sin(camPhi) * Math.cos(camTheta)
        );
        camera.lookAt(0, 0, 0);

        renderer.render(scene, camera);
        raf = requestAnimationFrame(renderFrame);
      }

      return {
        setItems(nextItems) {
          items = nextItems;
          rebuildPlanets();
          if (active && !raf) {
            lastTime = performance.now();
            raf = requestAnimationFrame(renderFrame);
          }
        },
        setActive(isActive) {
          if (isActive && !raf) {
            resize();
            lastTime = performance.now();
            raf = requestAnimationFrame(renderFrame);
          } else if (!isActive && raf) {
            cancelAnimationFrame(raf);
            raf = 0;
          }
        },
        resetCamera() {
          targetTheta = 0.45;
          targetPhi = 1.05;
          targetRadius = 15.5;
        },
        destroy() {
          if (raf) cancelAnimationFrame(raf);
          window.removeEventListener("resize", resize);
          renderer.dispose();
          dom.remove();
        }
      };
    }

    function buildCanvasFallbackEngine() {
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-label", "Interactive Deadline Universe Orbital Fallback");
      stage.append(canvas);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        canvas.remove();
        if (engineBadge) engineBadge.textContent = "Use the assignment list below";
        return { setItems() {}, setActive() {}, resetCamera() {}, destroy() {} };
      }
      // A touch on the canvas is an orbit gesture, not a request to scroll the page.
      // Keep touch handling scoped to the 3D viewport, so the rest of the page scrolls normally.
      canvas.style.touchAction = "none";

      let rotY = 0.4, tiltX = 0.45, zoom = 1;
      let targetRotY = rotY, targetTiltX = tiltX, targetZoom = zoom;
      let dragging = false, lastX = 0, lastY = 0, dragMoved = false;
      let startX = 0, startY = 0;
      const pointers = new Map();
      let pinchStartDistance = 0, pinchStartZoom = 1;
      let suppressNextClick = false;
      let projectedNodes = [];
      let hovered = null;
      let nodes = [];
      let raf = 0;
      let lastTime = performance.now();

      function rebuildNodes() {
        const grouped = { urgent: [], soon: [], calm: [], done: [] };
        items.forEach(item => {
          const spec = urgencySpec(item, dayDifference);
          grouped[spec.tier].push({ item, spec });
        });
        nodes = [];
        Object.values(grouped).forEach(bucket => {
          bucket.forEach((entry, idx) => {
            nodes.push({
              item: entry.item,
              spec: entry.spec,
              angle: (Math.PI * 2 * idx) / Math.max(1, bucket.length),
              yOff: ((idx % 3) - 1) * 18
            });
          });
        });
      }

      function resize() {
        const dpr = mobileLite ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
        const w = stage.clientWidth || 640;
        const h = stage.clientHeight || 420;
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      resize();
      window.addEventListener("resize", resize);

      function pickPlanet(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        const x = clientX - rect.left, y = clientY - rect.top;
        // Drawn planets overlap; pick the visually frontmost one and give touch
        // targets at least a 44px diameter for reliable selection on a phone.
        return projectedNodes.slice().sort((a, b) => b.depth - a.depth).find(n =>
          Math.hypot(x - n.sx, y - n.sy) <= Math.max(n.sr + 8, mobileLite ? 22 : 12));
      }

      function pinchDistance() {
        const pts = [...pointers.values()];
        return pts.length === 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
      }

      canvas.addEventListener("pointerdown", e => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        suppressNextClick = false;
        if (e.pointerType === "touch") e.preventDefault();
        try { canvas.setPointerCapture?.(e.pointerId); } catch { /* not available */ }
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        dragging = true;
        if (pointers.size === 1) {
          dragMoved = false;
          startX = lastX = e.clientX;
          startY = lastY = e.clientY;
        } else if (pointers.size === 2) {
          pinchStartDistance = pinchDistance();
          pinchStartZoom = targetZoom;
          dragMoved = true;
          hovered = null;
          hideTooltip();
        }
      });

      canvas.addEventListener("pointermove", e => {
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        if (pointers.has(e.pointerId)) {
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pointers.size === 2) {
            const distance = pinchDistance();
            if (pinchStartDistance > 10) {
              targetZoom = Math.max(0.65, Math.min(1.8, pinchStartZoom * distance / pinchStartDistance));
            }
            dragMoved = true;
          } else if (pointers.size === 1) {
            const dx = e.clientX - lastX;
            const dy = e.clientY - lastY;
            if (Math.hypot(e.clientX - startX, e.clientY - startY) > 8) dragMoved = true;
            targetRotY += dx * 0.008;
            targetTiltX = Math.max(0.18, Math.min(1.15, targetTiltX + dy * 0.006));
          }
          lastX = e.clientX;
          lastY = e.clientY;
          hovered = null;
          hideTooltip();
          return;
        }
        if (e.pointerType === "touch") return;
        hovered = pickPlanet(e.clientX, e.clientY) || null;
        canvas.style.cursor = hovered ? "pointer" : "grab";
        if (hovered) showTooltip(hovered.item, mx, my, hovered.spec.label);
        else hideTooltip();
      });

      function finishPointer(e, cancelled) {
        if (!pointers.has(e.pointerId)) return;
        const wasSingle = pointers.size === 1;
        const isTap = wasSingle && !cancelled && !dragMoved &&
          Math.hypot(e.clientX - startX, e.clientY - startY) <= 8;
        // Mobile Safari may not emit a synthesized click after touch capture;
        // resolve the planet from the pointer-up coordinates instead.
        if (e.pointerType === "touch") {
          suppressNextClick = true;
          if (isTap) {
            const selected = pickPlanet(e.clientX, e.clientY);
            if (selected) onSelect(selected.item.id);
          }
        }
        pointers.delete(e.pointerId);
        try { if (canvas.hasPointerCapture?.(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } catch {}
        if (pointers.size === 1) {
          const remaining = pointers.values().next().value;
          lastX = startX = remaining.x;
          lastY = startY = remaining.y;
          dragMoved = true; // Completing a pinch cannot trigger a tap.
        } else if (!pointers.size) {
          dragging = false;
          pinchStartDistance = 0;
        }
      }

      const onPointerUp = e => finishPointer(e, false);
      const onPointerCancel = e => finishPointer(e, true);
      canvas.addEventListener("pointerup", onPointerUp);
      canvas.addEventListener("pointercancel", onPointerCancel);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerCancel);
      canvas.addEventListener("pointerleave", e => {
        if (!pointers.has(e.pointerId)) { hovered = null; hideTooltip(); }
      });
      canvas.addEventListener("click", e => {
        if (suppressNextClick) { suppressNextClick = false; return; }
        if (dragMoved) return;
        const selected = pickPlanet(e.clientX, e.clientY);
        if (selected) onSelect(selected.item.id);
      });
      canvas.addEventListener("wheel", e => {
        e.preventDefault();
        targetZoom = Math.max(0.65, Math.min(1.6, targetZoom - e.deltaY * 0.001));
      }, { passive: false });

      function draw(now) {
        raf = 0;
        if (destroyed || !active || document.hidden) return;
        // Keep the mobile orbit around 30 FPS to leave time for touch and scroll.
        if (mobileLite && now - lastTime < 1000 / 30) {
          raf = requestAnimationFrame(draw);
          return;
        }
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        const w = stage.clientWidth || 640;
        const h = stage.clientHeight || 420;
        const cx = w / 2, cy = h / 2;
        const reduce = prefersReducedMotion();

        rotY += (targetRotY - rotY) * (reduce ? 1 : 0.1);
        tiltX += (targetTiltX - tiltX) * (reduce ? 1 : 0.1);
        zoom += (targetZoom - zoom) * (reduce ? 1 : 0.1);

        ctx.clearRect(0, 0, w, h);

        // Orbit rings
        const scale = Math.min(w, h) * 0.05 * zoom;
        [3.5, 5.3, 7.2].forEach((r, idx) => {
          ctx.beginPath();
          ctx.ellipse(cx, cy, r * scale, r * scale * Math.sin(tiltX), 0, 0, Math.PI * 2);
          ctx.strokeStyle = idx === 0 ? "rgba(255, 144, 104, 0.4)" : idx === 1 ? "rgba(65, 105, 225, 0.35)" : "rgba(221, 231, 255, 0.22)";
          ctx.lineWidth = 1.4;
          ctx.stroke();
        });

        // Project nodes
        projectedNodes = nodes.map(n => {
          if (!reduce && !orbitPaused && hovered?.item?.id !== n.item.id) {
            n.angle += dt * n.spec.speed;
          }
          const a = n.angle + rotY;
          const rx = Math.cos(a) * n.spec.radius * scale;
          const rz = Math.sin(a) * n.spec.radius * scale;
          const sy = cy + rz * Math.sin(tiltX) + n.yOff * zoom;
          const depth = rz * Math.cos(tiltX);
          const persp = 420 / (420 - depth * 0.45);
          return {
            item: n.item,
            spec: n.spec,
            sx: cx + rx * persp,
            sy,
            sr: n.spec.size * 22 * zoom * persp,
            depth
          };
        });

        // Central Core
        const coreGrad = ctx.createRadialGradient(cx - 6, cy - 6, 4, cx, cy, 34 * zoom);
        coreGrad.addColorStop(0, "#DDE7FF");
        coreGrad.addColorStop(0.55, "#4169E1");
        coreGrad.addColorStop(1, "#182B49");

        const drawQueue = [
          ...projectedNodes.map(p => ({ kind: "planet", depth: p.depth, p })),
          { kind: "core", depth: 0 }
        ].sort((a, b) => a.depth - b.depth);

        drawQueue.forEach(entry => {
          if (entry.kind === "core") {
            ctx.beginPath();
            ctx.arc(cx, cy, 28 * zoom, 0, Math.PI * 2);
            ctx.fillStyle = coreGrad;
            ctx.fill();
            ctx.strokeStyle = "rgba(221, 231, 255, 0.72)";
            ctx.lineWidth = 1.5;
            ctx.stroke();
          } else {
            const p = entry.p;
            const isHover = hovered?.item?.id === p.item.id;
            const r = p.sr * (isHover ? 1.24 : 1);
            const pGrad = ctx.createRadialGradient(p.sx - r * 0.3, p.sy - r * 0.3, r * 0.12, p.sx, p.sy, r);
            pGrad.addColorStop(0, "#ffffff");
            pGrad.addColorStop(0.28, p.spec.hex);
            pGrad.addColorStop(1, "#0c1526");
            ctx.beginPath();
            ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
            ctx.fillStyle = pGrad;
            ctx.fill();
            if (p.spec.ring || isHover) {
              ctx.beginPath();
              ctx.arc(p.sx, p.sy, r + 5, 0, Math.PI * 2);
              ctx.strokeStyle = isHover ? "#F8F7F3" : "rgba(255, 144, 104, 0.78)";
              ctx.lineWidth = 1.5;
              ctx.stroke();
            }
            if (typeof ctx.fillText === "function") {
              const titleText = String(p.item.title || "").slice(0, 16) + (String(p.item.title || "").length > 16 ? "…" : "");
              ctx.font = (isHover ? "700 11.5px" : "600 10.5px") + " system-ui, -apple-system, sans-serif";
              ctx.textAlign = "center";
              ctx.fillStyle = "rgba(241, 245, 249, 0.94)";
              ctx.fillText(titleText, p.sx, p.sy + r + 15);
              ctx.font = "500 9.5px system-ui, -apple-system, sans-serif";
              ctx.fillStyle = p.spec.tier === "urgent" ? "#ffb499" : "rgba(191, 219, 254, 0.78)";
              ctx.fillText(p.spec.label, p.sx, p.sy + r + 27);
            }
          }
        });

        raf = requestAnimationFrame(draw);
      }

      return {
        setItems(nextItems) {
          items = nextItems;
          rebuildNodes();
        },
        setActive(isActive) {
          if (isActive && !raf) {
            resize();
            lastTime = performance.now();
            raf = requestAnimationFrame(draw);
          } else if (!isActive && raf) {
            cancelAnimationFrame(raf);
            raf = 0;
          }
        },
        resetCamera() {
          targetRotY = 0.4;
          targetTiltX = 0.45;
          targetZoom = 1;
        },
        destroy() {
          if (raf) cancelAnimationFrame(raf);
          window.removeEventListener("resize", resize);
          window.removeEventListener("pointerup", onPointerUp);
          window.removeEventListener("pointercancel", onPointerCancel);
          canvas.remove();
        }
      };
    }

    init();

    return {
      updateItems(nextItems) {
        items = Array.isArray(nextItems) ? nextItems : [];
        if (engine) engine.setItems(items);
      },
      setActive(nextActive) {
        active = Boolean(nextActive);
        syncActivity();
      },
      setPaused(paused) {
        orbitPaused = Boolean(paused);
      },
      resetCamera() {
        if (engine) engine.resetCamera();
      },
      destroy() {
        destroyed = true;
        stageObserver?.disconnect();
        document.removeEventListener("visibilitychange", onVisibilityChange);
        if (engine) engine.destroy();
      }
    };
  }

  window.DeadlineUniverse = { create: createUniverseController };
})();
