const { Plugin, PluginSettingTab, Setting } = require("obsidian");

const DEFAULTS = {
  palette: true,
  gradient: true,
  motion: true,
  markdown: true,
  glow: true,
  zebra: true,
  codeCard: true,
  progress: true,
  scrollbar: true,
  aurora: true,
  stars: true,
  shimmer: true,
  activeLine: true,
  borderFlow: false,
  texture: false,
  vignette: true,
  plate: true,
  speed: 60,
  intensity: 85,
  starDensity: 100,
};

const BODY_CLASSES = {
  palette: "adg-palette",
  gradient: "adg-bg",
  motion: "adg-motion",
  markdown: "adg-md",
  glow: "adg-glow",
  zebra: "adg-zebra",
  codeCard: "adg-codecard",
  scrollbar: "adg-scroll",
  aurora: "adg-aurora",
  shimmer: "adg-shimmer",
  activeLine: "adg-active-line",
  borderFlow: "adg-borderflow",
  texture: "adg-texture",
  vignette: "adg-vignette",
};

/* 极光帘幕（按极光照片的结构画）
   baseY  : 帘子底边在画面高度中的比例（0=顶 1=底），真实极光挂在天空中部偏上
   amp    : 底边横向起伏幅度
   freq   : 底边波浪数
   rayLen : 光柱向上延伸的长度比例
   rayFreq: 光柱长短的疏密（低频才平滑，高频会变成梳齿）
   alpha  : 整体亮度 */
const CURTAINS = [
  {
    baseY: 0.20,
    amp: 0.048,
    freq: 0.9,
    sway: 0.032,
    speed: 1,
    rayLen: 0.30,
    rayFreq: 0.9,
    alpha: 0.52,
    bottom: [150, 255, 205],
    mid: [46, 226, 150],
    top: [16, 96, 92],
  },
  {
    baseY: 0.47,
    amp: 0.042,
    freq: 1.4,
    sway: 0.028,
    speed: -0.7,
    rayLen: 0.26,
    rayFreq: 0.7,
    alpha: 0.40,
    bottom: [90, 240, 190],
    mid: [26, 176, 152],
    top: [10, 70, 76],
  },
  {
    baseY: 0.73,
    amp: 0.038,
    freq: 0.7,
    sway: 0.030,
    speed: 0.45,
    rayLen: 0.22,
    rayFreq: 0.6,
    alpha: 0.26,
    bottom: [186, 150, 255],
    mid: [128, 104, 226],
    top: [72, 62, 150],
  },
];

const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

class DeepGradientPlugin extends Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULTS, await this.loadData());
    this.stars = null;
    this.applySettings();
    this.setupProgressBar();
    this.addSettingTab(new DeepGradientSettingTab(this.app, this));
  }

  onunload() {
    this.stopSky();
    for (const cls of Object.values(BODY_CLASSES)) {
      document.body.classList.remove(cls);
    }
    document.body.classList.remove("adg-noplate");
    const root = document.documentElement;
    for (const v of ["--adg-speed", "--adg-i"]) {
      root.style.removeProperty(v);
    }
    for (const id of ["adg-progress-track", "adg-aurora"]) {
      const el = document.getElementById(id);
      if (el) el.remove();
    }
  }

  applySettings() {
    const s = this.settings;
    const body = document.body;
    for (const [key, cls] of Object.entries(BODY_CLASSES)) {
      body.classList.toggle(cls, !!s[key]);
    }
    body.classList.toggle("adg-noplate", !s.plate);
    body.classList.toggle("adg-aurora", !!(s.aurora || s.stars));
    const root = document.documentElement;
    root.style.setProperty("--adg-speed", String(s.speed || 60) + "s");
    root.style.setProperty("--adg-i", String((s.intensity ?? 85) / 100));
    this.updateProgress();
    this.syncSky();
  }

  /* ---------------- 夜空画布 ---------------- */

  prefersReducedMotion() {
    return (
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  skyEnabled() {
    return !!this.settings.aurora || !!this.settings.stars;
  }

  syncSky() {
    if (!this.skyEnabled()) {
      this.stopSky();
      if (this.canvas) this.canvas.style.display = "none";
      return;
    }
    this.mountSky();
    if (this.canvas) this.canvas.style.display = "block";
    if (!this.settings.motion || this.prefersReducedMotion()) {
      this.stopSky();
      this.paint(0);
      return;
    }
    this.startSky();
  }

  mountSky() {
    if (this.canvas && this.canvas.isConnected) return;
    // 画布挂到 body 最前面：标题栏、标签栏这些独立底色的区域也在它之上，
    // 只要那些地方背景透明，极光就能铺到窗口每个角落
    const host = document.body;
    const canvas = document.createElement("canvas");
    canvas.id = "adg-aurora";
    host.prepend(canvas);
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: true });
    this.resizeCanvas();
    this.buildStars();

    if (!this._skyBound) {
      this._skyBound = true;
      this.registerDomEvent(window, "resize", () => {
        this.resizeCanvas();
        this.buildStars();
        this.paint(this._lastT || 0);
      });
      this.registerDomEvent(document, "visibilitychange", () => {
        if (document.hidden) this.stopSky();
        else if (this.skyEnabled() && this.settings.motion) this.startSky();
      });
    }
  }

  resizeCanvas() {
    if (!this.canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    // 用 getBoundingClientRect 取真实显示尺寸，避免位图被浏览器缩放拉糊（星星看起来变大的根源）
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight));
    this.canvas.width = Math.max(1, Math.floor(w * dpr));
    this.canvas.height = Math.max(1, Math.floor(h * dpr));
    this._dpr = dpr;
    this.buildNoise();
  }

  /* 每列一个随机量，让光柱长短、亮度参差不齐，避免像梳子一样整齐 */
  buildNoise() {
    const N = 512;
    this.noise = CURTAINS.map(() => {
      const arr = new Float32Array(N);
      for (let i = 0; i < N; i++) arr[i] = Math.random();
      return arr;
    });
  }

  buildStars() {
    const density = Math.max(10, Math.min(200, Number(this.settings.starDensity) || 100));
    const count = Math.round((300 * density) / 100);
    const stars = [];
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random(),
        // 疏密：整体随机，只对靠近地平线的略作稀疏，避免整齐排列
        y: Math.pow(Math.random(), 1.06) * 0.92,
        // 亚像素抖动：打散像素网格对齐，星点不会排成方块阵列
        jx: Math.random(),
        jy: Math.random(),
        r: 0.5 + Math.random() * 1.1,
        base: 0.45 + Math.random() * 0.55,
        // 每颗星自己的显隐周期：5~18 秒之间随机，且相位随机
        period: 5 + Math.random() * 13,
        offset: Math.random(),
        warm: Math.random() < 0.2,
      });
    }
    this.stars = stars;
  }

  startSky() {
    if (!this.canvas || this.raf) return;
    const loop = (ts) => {
      if (!this.skyEnabled() || !this.settings.motion) {
        this.raf = null;
        return;
      }
      if (!this._lastPaint || ts - this._lastPaint >= 30) {
        this._lastPaint = ts;
        this._lastT = ts;
        this.paint(ts);
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stopSky() {
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
  }

  /* 低分辨率离屏画布画极光，再放大贴回主画布：
     天然柔化，省算力，也避免逐列硬边变成梳齿 */
  ensureOff(w, h) {
    const scale = 0.34;
    const ow = Math.max(2, Math.floor(w * scale));
    const oh = Math.max(2, Math.floor(h * scale));
    if (!this.off) this.off = document.createElement("canvas");
    if (this.off.width !== ow || this.off.height !== oh) {
      this.off.width = ow;
      this.off.height = oh;
    }
    return this.off;
  }

  paint(ts) {
    const canvas = this.canvas;
    const ctx = this.ctx;
    if (!canvas || !ctx) return;

    const dpr = this._dpr || 1;
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    if (w < 2 || h < 2) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const seconds = (ts || 0) / 1000;
    const intensity = Math.max(0, Math.min(1, (this.settings.intensity ?? 85) / 100));
    const period = Math.max(8, Number(this.settings.speed) || 60);
    const cycle = (seconds / period) * Math.PI * 2;

    /* 1. 夜空底色：不再填纯黑，四个角也要有底光 */
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#081323");
    sky.addColorStop(0.35, "#071020");
    sky.addColorStop(0.62, "#060c19");
    sky.addColorStop(1, "#050a14");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    /* 2. 全窗环境光：均匀铺满整块画面（含四角），并随极光一起明暗起伏 */
    ctx.globalCompositeOperation = "lighter";
    const amb = (0.040 + 0.035 * (0.5 + 0.5 * Math.sin(cycle * 0.85))) * intensity;

    // 2a. 平铺层：四角与中心同等亮度，解决“只有中间亮、角落发黑”
    ctx.fillStyle = rgba([44, 178, 148], amb * 0.62);
    ctx.fillRect(0, 0, w, h);

    // 2b. 竖向层次：上青、中绿、下深，叠在平铺层之上
    const wash = ctx.createLinearGradient(0, 0, 0, h);
    wash.addColorStop(0, rgba([64, 196, 172], amb * 0.42));
    wash.addColorStop(0.45, rgba([42, 190, 150], amb * 0.30));
    wash.addColorStop(1, rgba([28, 120, 120], amb * 0.22));
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";

    /* 3. 星星：各自按 5~18 秒的随机周期渐渐隐去、渐渐浮现 */
    if (this.settings.stars && this.stars) {
      ctx.globalCompositeOperation = "lighter";
      for (const s of this.stars) {
        // k 走完一圈：0 时全暗、0.5 时最亮、1 时又回到全暗
        const k = (seconds / s.period + s.offset) % 1;
        const fade = Math.pow(Math.sin(k * Math.PI), 1.35);
        const a = s.base * fade;
        if (a < 0.012) continue;

        const x = s.x * w + s.jx;
        const y = s.y * h + s.jy;

        // 画成圆形（小圆点 + 抗锯齿），不是方块
        const rr = s.r * 0.62;
        ctx.beginPath();
        ctx.fillStyle = s.warm ? rgba([255, 233, 200], a) : rgba([212, 232, 255], a);
        ctx.arc(x, y, Math.max(0.35, rr), 0, Math.PI * 2);
        ctx.fill();

        // 只有最亮的少数带一圈很小的柔晕
        if (s.r > 1.35 && a > 0.72) {
          const halo = 2.6;
          const g = ctx.createRadialGradient(x, y, 0, x, y, halo);
          g.addColorStop(0, s.warm ? rgba([255, 235, 205], a * 0.24) : rgba([210, 235, 255], a * 0.22));
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, halo, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    /* 3. 极光：离屏低分辨率绘制后放大 */
    if (this.settings.aurora) {
      const off = this.ensureOff(w, h);
      const octx = off.getContext("2d");
      const ow = off.width;
      const oh = off.height;
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.clearRect(0, 0, ow, oh);
      octx.globalCompositeOperation = "lighter";
      octx.lineCap = "butt";

      for (const c of CURTAINS) {
        const phase = cycle * c.speed;
        const swayY = Math.sin(phase * 0.78) * oh * c.sway;
        const edge = (u) =>
          oh * c.baseY + oh * c.amp * Math.sin(u * Math.PI * 2 * c.freq + phase) + swayY;

        /* 3a. 帘子背后的整体辉光，中心跟着摆动移动（压淡，避免糊成一片） */
        const gy = oh * c.baseY + swayY;
        const glow = octx.createRadialGradient(ow * 0.46, gy, oh * 0.05, ow * 0.46, gy, oh * 0.66);
        glow.addColorStop(0, rgba(c.mid, 0.22 * c.alpha * intensity));
        glow.addColorStop(0.45, rgba(c.mid, 0.075 * c.alpha * intensity));
        glow.addColorStop(1, "rgba(0,0,0,0)");
        octx.fillStyle = glow;
        octx.fillRect(0, 0, ow, oh);

        // 沿帘子横向移动的亮脉，让极光“活”起来
        const flow = (u) =>
          0.55 + 0.45 * (0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 1.4 - seconds * 0.55 + phase * 0.25));

        /* 3b. 丝绸主体：宽笔触 + 低透明度，靠后面的模糊揉成一整片柔光，
       不再是“一条线”，而是有宽度的布 */
        const step = 6;
        const nz = this.noise ? this.noise[CURTAINS.indexOf(c)] : null;
        const nAt = (u) => {
          if (!nz) return 0.5;
          const i = Math.floor(((u % 1) + 1) % 1 * nz.length) % nz.length;
          return nz[i];
        };

        for (let x = -step; x <= ow + step; x += step) {
          const u = x / ow;
          const by = edge(u);
          const n1 = nAt(u);
          const n2 = nAt(u * 3.7 + 0.31);
          const fold =
            0.58 +
            0.24 * Math.sin(u * Math.PI * 2 * c.rayFreq + phase * 1.15) +
            0.12 * Math.sin(u * Math.PI * 2 * c.rayFreq * 2.3 - phase * 0.5 + 1.7) +
            0.08 * Math.sin(seconds * 0.22 + u * 2.4) +
            0.16 * (n1 - 0.5);
          const len = oh * c.rayLen * Math.max(0.28, fold);
          const tipY = by - len;
          const f = flow(u) * (0.82 + 0.36 * n2);

          const g = octx.createLinearGradient(0, by, 0, tipY);
          g.addColorStop(0, rgba(c.bottom, 0.68 * c.alpha * intensity * f));
          g.addColorStop(0.35, rgba(c.mid, 0.46 * c.alpha * intensity * f));
          g.addColorStop(1, rgba(c.top, 0));
          octx.strokeStyle = g;
          octx.lineWidth = step * 2.8;
          octx.beginPath();
          octx.moveTo(x, by);
          octx.lineTo(x, tipY);
          octx.stroke();
        }

        /* 3c. 底边：不做成硬线，改成一条宽而淡的柔光带 */
        const coreStep = 3;
        for (let x = -coreStep; x <= ow + coreStep; x += coreStep) {
          const u = x / ow;
          const by = edge(u);
          const f = flow(u);
          const a =
            (0.10 + 0.16 * (0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 1.6 + phase * 1.4))) *
            c.alpha *
            intensity *
            f;
          octx.strokeStyle = rgba(c.bottom, Math.min(0.6, a));
          octx.lineWidth = Math.max(8, oh * 0.034);
          octx.beginPath();
          octx.moveTo(x, by - oh * 0.012);
          octx.lineTo(x, by + oh * 0.012);
          octx.stroke();
        }
      }

      /* 放大贴回，分两遍压：
         先来一遍大半径高斯模糊当辉光（极光的“发光”主要靠这一层），
         再来一遍清晰画面，保留光柱结构 */
      ctx.globalCompositeOperation = "lighter";
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      const canBlur = typeof ctx.filter === "string";
      if (canBlur) {
        // 大半径：环境光，铺满但不至于把光带糊没
        ctx.filter = `blur(${Math.round(Math.max(20, h * 0.042))}px)`;
        ctx.globalAlpha = 0.5;
        ctx.drawImage(off, 0, 0, w, h);
        // 中半径：丝绸的褶皱层次
        ctx.filter = `blur(${Math.round(Math.max(12, h * 0.026))}px)`;
        ctx.globalAlpha = 0.85;
        ctx.drawImage(off, 0, 0, w, h);
        // 小半径：保住布的轮廓
        ctx.filter = `blur(${Math.round(Math.max(6, h * 0.010))}px)`;
        ctx.globalAlpha = 0.62;
        ctx.drawImage(off, 0, 0, w, h);
        ctx.filter = "none";
        ctx.globalAlpha = 1;
      } else {
        ctx.globalAlpha = 0.8;
        ctx.drawImage(off, 0, 0, w, h);
        ctx.globalAlpha = 1;
      }

      // 清晰层：保住丝绸上的纹理与亮部
      ctx.globalAlpha = 0.5;
      ctx.drawImage(off, 0, 0, w, h);
      ctx.globalAlpha = 1;
    }

    ctx.globalCompositeOperation = "source-over";
  }

  /* ---------------- 阅读进度条 ---------------- */

  setupProgressBar() {
    let track = document.getElementById("adg-progress-track");
    if (!track) {
      track = document.createElement("div");
      track.id = "adg-progress-track";
      document.body.appendChild(track);
    }
    if (!document.getElementById("adg-progress-bar")) {
      const bar = document.createElement("div");
      bar.id = "adg-progress-bar";
      track.appendChild(bar);
    }

    this.registerDomEvent(document, "scroll", () => this.updateProgress(), true);
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.updateProgress()));
    this.registerEvent(this.app.workspace.on("layout-change", () => this.updateProgress()));
    this.registerEvent(this.app.workspace.on("file-open", () => this.updateProgress()));
  }

  updateProgress() {
    const track = document.getElementById("adg-progress-track");
    const bar = document.getElementById("adg-progress-bar");
    if (!track || !bar) return;

    if (!this.settings.progress) {
      track.classList.remove("is-on");
      return;
    }
    track.classList.add("is-on");

    const leaf = document.querySelector(".workspace-leaf.mod-active");
    const scroller =
      (leaf && leaf.querySelector(".cm-scroller")) ||
      (leaf && leaf.querySelector(".markdown-preview-view")) ||
      (leaf && leaf.querySelector(".view-content"));

    if (!scroller) {
      bar.style.width = "0%";
      return;
    }
    const max = scroller.scrollHeight - scroller.clientHeight;
    const ratio = max > 0 ? Math.min(1, Math.max(0, scroller.scrollTop / max)) : 0;
    bar.style.width = (ratio * 100).toFixed(2) + "%";
  }

  queueSave() {
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(async () => {
      this._saveTimer = null;
      await this.saveData(this.settings);
      this.applySettings();
    }, 200);
  }
}

class DeepGradientSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "深邃渐变" });
    containerEl.createEl("p", {
      text: "改动即时生效。想看全部效果，打开 tinyjob 里的主题演示文档。",
    });

    const toggle = (name, desc, key) =>
      new Setting(containerEl)
        .setName(name)
        .setDesc(desc)
        .addToggle((t) =>
          t.setValue(!!this.plugin.settings[key]).onChange((v) => {
            this.plugin.settings[key] = v;
            this.plugin.queueSave();
          })
        );

    const slider = (name, desc, key, min, max, step) =>
      new Setting(containerEl)
        .setName(name)
        .setDesc(desc)
        .addSlider((sl) =>
          sl
            .setLimits(min, max, step)
            .setValue(this.plugin.settings[key] ?? min)
            .setDynamicTooltip()
            .onChange((v) => {
              this.plugin.settings[key] = v;
              this.plugin.queueSave();
            })
        );

    containerEl.createEl("h3", { text: "夜空" });

    toggle(
      "极光帘幕",
      "挂在天空中部偏上：青绿光柱组成的帘子，底边最亮，缓慢起伏，辉光跟着走",
      "aurora"
    );
    toggle("星空", "星星缓慢闪烁，亮星带十字光芒", "stars");
    slider("星星密度", "星星数量", "starDensity", 20, 200, 10);
    toggle("标题流光", "标题渐变缓慢流动；实时预览里是呼吸光晕", "shimmer");
    toggle("卡片流光描边", "Callout 和代码块边缘有一道光绕圈", "borderFlow");
    toggle("当前行光晕", "实时预览里光标所在行带左侧光条与内发光", "activeLine");

    containerEl.createEl("h3", { text: "背景与可读性" });

    toggle("点阵纹理", "18px 点阵（星空下一般不需要）", "texture");
    toggle("四周压暗", "窗口边缘压暗，让内容区像浮在深处", "vignette");
    toggle(
      "阅读底板",
      "正文下面垫一块深色底板。关掉夜空最通透，但长时间阅读更费眼",
      "plate"
    );
    toggle("渐变背景", "笔记区背后一层柔光，缓慢漂移", "gradient");

    containerEl.createEl("h3", { text: "配色" });

    toggle("统一配色", "用同一套深蓝灰改写 Obsidian 的界面色变量", "palette");
    toggle("动画", "总开关：关掉后夜空停在当前这一帧", "motion");
    slider("强度", "极光与星光的浓淡", "intensity", 0, 100, 5);
    slider("极光周期", "帘子起伏一次所需秒数，越大越慢", "speed", 20, 240, 5);

    containerEl.createEl("h3", { text: "Markdown 排版" });

    toggle("Markdown 美化", "标题、正文、链接、列表、引用、表格、代码块的整体排版", "markdown");
    toggle("标题微光", "标题渐变着色并带柔光", "glow");
    toggle("表格斑马纹", "表格隔行底色 + 首行固定底色 + 圆角", "zebra");
    toggle("代码块卡片", "代码块加圆角、底色与内边距，行内代码做成胶囊", "codeCard");

    containerEl.createEl("h3", { text: "细节" });

    toggle("阅读进度条", "窗口顶部细线，随当前笔记滚动", "progress");
    toggle("滚动条着色", "滚动条滑块换成低饱和蓝紫渐变", "scrollbar");
  }
}

module.exports = DeepGradientPlugin;