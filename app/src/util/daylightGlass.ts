import {genUUID} from "./genID";

const edgeWidth = 12;
const textures = new Map<string, {displacement: string, light: string}>();

// 用同一个圆角矩形的法线绘制两张图。位移图的红绿通道记录偏移，蓝通道记录细节增强权重。
export const paintDaylightGlass = (map: ImageData, light: ImageData, width: number, height: number, radius: number) => {
    const band = Math.min(edgeWidth, radius);
    const corner = Math.ceil(radius * map.width / width);
    const pixels = map.data;
    const reflection = light.data;
    // 透明黑会让中心产生偏移。平面使用不透明的中性色，光照图保持透明。
    for (let i = 0; i < pixels.length; i += 4) {
        pixels[i] = pixels[i + 1] = 128;
        pixels[i + 3] = 255;
    }
    for (let y = 0; y < map.height; y++) {
        const dy = (y + .5) * height / map.height - height / 2;
        const ny = Math.sign(dy) * Math.max(0, Math.abs(dy) - height / 2 + radius);
        for (let x = 0; x < map.width; x++) {
            // 跳过两条直边之间的平面部分。
            if (!ny && x === corner) {
                x = Math.max(x, map.width - corner);
            }
            const dx = (x + .5) * width / map.width - width / 2;
            const nx = Math.sign(dx) * Math.max(0, Math.abs(dx) - width / 2 + radius);
            const length = Math.hypot(nx, ny);
            const distance = radius - length;
            if (distance <= 0 || distance >= band) {
                continue;
            }
            const i = 4 * (y * map.width + x);
            const depth = distance / band;
            const weight = Math.sin(Math.PI * depth) ** 1.25;
            const normalX = nx / length;
            const normalY = ny / length;
            // 以切向偏移为主，压低法向拉伸，内外两端的位移和斜率都归零。
            pixels[i] = 128 - 127 * weight * (.22 * normalX - .97 * normalY);
            pixels[i + 1] = 128 - 127 * weight * (.22 * normalY + .97 * normalX);
            pixels[i + 2] = 255 * weight;

            // 左上方的光源在迎光面形成亮边，背光面有较暗的内沿和一道次反光。
            // 用视线与曲面法线夹角的余弦近似菲涅尔反射，越接近平面反射越弱。
            const facing = -.6 * normalX - .8 * normalY;
            const lit = Math.max(0, facing);
            const shade = Math.max(0, -facing);
            const viewCos = Math.sin(depth * Math.PI / 2);
            const fresnel = (1 - viewCos) ** 5;
            const highlight = (.54 + .4 * lit) * fresnel + .52 * lit ** 5 * Math.exp(-(((distance - 1.7) / 1.1) ** 2));
            const inner = (.07 + .12 * shade) * Math.exp(-(((distance - 3.4) / 1.9) ** 2));
            const bounce = (.18 + .34 * shade ** 4) * Math.exp(-(((distance - 5.6) / 1.4) ** 2));
            const value = highlight - inner + bounce;
            reflection[i] = value > 0 ? 255 : 65;
            reflection[i + 1] = value > 0 ? 255 : 89;
            reflection[i + 2] = value > 0 ? 255 : 120;
            reflection[i + 3] = 255 * Math.abs(value);
        }
    }
};

const getTextures = (width: number, height: number, radius: number) => {
    const key = `${width}/${height}/${radius}`;
    const cached = textures.get(key);
    if (cached) {
        return cached;
    }
    // 按 CSS 像素采样，大窗口限制临时画布大小。缓存中只有几何和光照，不含窗口内容。
    const scale = Math.min(1, 2048 / Math.max(width, height), Math.sqrt(1048576 / (width * height)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const context = canvas.getContext("2d");
    if (!context) {
        return;
    }
    const map = context.createImageData(canvas.width, canvas.height);
    const light = context.createImageData(canvas.width, canvas.height);
    paintDaylightGlass(map, light, width, height, radius);
    context.putImageData(map, 0, 0);
    const displacement = canvas.toDataURL();
    context.putImageData(light, 0, 0);
    const result = {displacement, light: canvas.toDataURL()};
    if (textures.size >= 12) {
        textures.delete(textures.keys().next().value);
    }
    textures.set(key, result);
    return result;
};

// 指针只改变边缘反光的位置，不更新位移图。停止移动后不再请求动画帧。
const trackLight = (element: HTMLElement, surface = element) => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let x: number;
    let y: number;
    const reset = () => {
        cancelAnimationFrame(frame);
        frame = 0;
        surface.style.removeProperty("--daylight-pointer");
    };
    const move = (event: PointerEvent) => {
        if (reduced.matches || event.pointerType === "touch" || event.buttons) {
            return;
        }
        if (surface === element && (event.target as Element).closest(".daylight-glass, .daylight-shell") !== element) {
            reset();
            return;
        }
        x = event.clientX;
        y = event.clientY;
        if (!frame) {
            frame = requestAnimationFrame(() => {
                frame = 0;
                const rect = surface.getBoundingClientRect();
                surface.style.setProperty("--daylight-pointer", `${x - rect.left}px ${y - rect.top}px`);
            });
        }
    };
    reduced.addEventListener("change", reset);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerleave", reset);
    element.addEventListener("pointerdown", reset);
    return () => {
        reset();
        reduced.removeEventListener("change", reset);
        element.removeEventListener("pointermove", move);
        element.removeEventListener("pointerleave", reset);
        element.removeEventListener("pointerdown", reset);
    };
};

const isDaylightDesktop = () =>
    document.documentElement.matches('[data-frontend="desktop"][data-theme-mode="light"][data-light-theme="daylight"]') &&
    !document.body.classList.contains("body--settings");

export const attachDaylightGlass = (element: HTMLElement) => {
    if (isDaylightDesktop() && !element.querySelector(".config__panel")) {
        return attachSurface(element, false);
    }
};

const attachSurface = (element: HTMLElement, shell: boolean) => {
    const id = "daylight-glass-" + genUUID();
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.setAttribute("aria-hidden", "true");
    svg.style.position = "absolute";
    // 窄带内只增强比邻域暗的细线，防止亮色重影。位移后平滑，中心保持轻微磨砂。
    svg.innerHTML = `<defs><filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" color-interpolation-filters="sRGB">
    <feImage x="0" y="0" preserveAspectRatio="none" result="map"/>
    <feColorMatrix in="map" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0" result="rim"/>
    <feGaussianBlur in="SourceGraphic" stdDeviation="2" edgeMode="duplicate" result="localMean"/>
    <feComposite in="SourceGraphic" in2="localMean" operator="arithmetic" k2="9" k3="-8" result="sharp"/>
    <feBlend in="sharp" in2="SourceGraphic" mode="darken" result="detail"/>
    <feComposite in="detail" in2="rim" operator="in" result="edge"/>
    <feComposite in="edge" in2="SourceGraphic" operator="over" result="glass"/>
    <feDisplacementMap in="glass" in2="map" scale="9.5" xChannelSelector="R" yChannelSelector="G" result="bent"/>
    <feGaussianBlur in="bent" stdDeviation="0.6" edgeMode="duplicate"/>
</filter></defs>`;
    const filter = svg.querySelector("filter");
    const image = filter.querySelector("feImage");
    const className = shell ? "daylight-shell" : "daylight-glass";
    element.classList.add(className);
    const stopTracking = trackLight(element);
    const render = () => {
        // 外壳取边框盒，浮层取伪元素，避免页签的左右内边距挤偏位移图。
        const style = getComputedStyle(element, shell ? null : "::before");
        const bounds = shell ? element.getBoundingClientRect() : null;
        const width = bounds ? bounds.width : parseFloat(style.width);
        const height = bounds ? bounds.height : parseFloat(style.height);
        const radius = Math.min(parseFloat(style.borderTopLeftRadius), width / 2, height / 2);
        if (!(radius > 0) || (shell && Math.min(width, height) < edgeWidth * 2)) {
            if (shell) {
                svg.remove();
                image.removeAttribute("href");
            }
            return;
        }
        const maps = getTextures(width, height, radius);
        if (!maps) {
            return;
        }
        // Chromium 的背景滤镜按视口解析 feImage 百分比，两处都指定玻璃的实际尺寸。
        for (const node of [filter, image]) {
            node.setAttribute("width", String(width));
            node.setAttribute("height", String(height));
        }
        image.setAttribute("href", maps.displacement);
        element.style.setProperty("--daylight-light", `url("${maps.light}")`);
        if (!svg.isConnected) {
            document.body.append(svg);
        }
        element.style.setProperty("--daylight-backdrop", `url("#${id}")`);
    };
    // 拖动分隔条或缩放窗口时暂用静态底色，停下后只生成最终尺寸的两张图。
    let timer = 0;
    const observer = new ResizeObserver(() => {
        if (!shell) {
            render();
            return;
        }
        window.clearTimeout(timer);
        element.style.removeProperty("--daylight-backdrop");
        element.style.removeProperty("--daylight-light");
        timer = window.setTimeout(render, 90);
    });
    observer.observe(element, {box: "border-box"});
    return () => {
        window.clearTimeout(timer);
        observer.disconnect();
        stopTracking();
        svg.remove();
        element.style.removeProperty("--daylight-light");
        element.style.removeProperty("--daylight-backdrop");
        element.classList.remove(className);
    };
};

// 只观察布局骨架的直接子节点。正文输入、滚动、菜单开关都不触发外壳重建。
export const initDaylightShell = () => {
    const layouts = document.getElementById("layouts");
    if (!layouts || document.body.classList.contains("body--settings")) {
        return;
    }
    const active = new Map<HTMLElement, {surface: HTMLElement, release: () => void}>();
    const refresh = () => {
        observer.disconnect();
        observer.observe(document.documentElement, {attributes: true, attributeFilter: ["data-theme-mode", "data-light-theme"]});
        const next = new Map<HTMLElement, HTMLElement>();
        if (isDaylightDesktop()) {
            const watchClass = {attributes: true, attributeFilter: ["class"], attributeOldValue: true};
            observer.observe(document.body, watchClass);
            observer.observe(layouts, {childList: true});
            const toolbar = document.getElementById("toolbar");
            if (toolbar) {
                next.set(toolbar, toolbar);
            }
            const merged = toolbar && document.body.classList.contains("body--toolbar-hide");
            const panels = layouts.querySelectorAll<HTMLElement>('.layout__dockl, .layout__dockr, .layout__center [data-type="wnd"] > .fn__flex:first-child');
            panels.forEach(panel => {
                const wnd = panel.parentElement.dataset.type === "wnd" ? panel.parentElement.parentElement : null;
                if (wnd) {
                    observer.observe(wnd, {...watchClass, childList: true});
                }
                for (let parent = (wnd || panel).parentElement; parent && parent !== layouts; parent = parent.parentElement) {
                    observer.observe(parent, {childList: true});
                }
                // 融合页签没有独立的玻璃层，将反光坐标交给整条顶栏。
                next.set(panel, merged && wnd?.classList.contains("layout__wnd--center") ? toolbar : panel);
            });
        }
        active.forEach(({surface, release}, panel) => {
            if (next.get(panel) !== surface) {
                release();
                active.delete(panel);
            }
        });
        next.forEach((surface, panel) => {
            if (!active.has(panel)) {
                const release = panel === surface ? attachSurface(panel, true) : trackLight(panel, surface);
                active.set(panel, {surface, release});
            }
        });
    };
    const observer = new MutationObserver(records => {
        // 忽略按键状态、焦点等无关的 class 变动，避免在编辑时反复查询布局。
        if (records.some(record => {
            if (record.attributeName !== "class") {
                return true;
            }
            const name = record.target === document.body ? "body--toolbar-hide" : "layout__wnd--center";
            return (record.oldValue || "").split(/\s+/).includes(name) !== (record.target as Element).classList.contains(name);
        })) {
            refresh();
        }
    });
    refresh();
};
