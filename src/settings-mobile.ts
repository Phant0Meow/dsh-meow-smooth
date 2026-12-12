/**
 * meow-smooth — 手机端设置页改造模块（需求 16：窄屏设置面板可用化）。
 *
 * 零 dsh 本体改动，纯 client 侧：CSS 注入 + 事件委托 + 面板属性状态机 +
 * 面板 grid 模板重排（0.2.x 起官方窄屏把设置页签横铺在顶部整行，只压 nav
 * 宽度会得到一条残条，必须改模板，见 applyGrid）。
 * 只作用于窄屏（< 1024px，dsh 布局断点 SIDEBAR_AUTO_COLLAPSE）；桌面宽屏
 * 不注入属性、不拦截点击，官方原样。
 *
 * 行为（仅窄屏）：
 *  1. 设置浮层全窗口显示（面板铺满 viewport，无上下左右空隙）。
 *  2. 左侧 sidebar 收成一竖列，宽度与 dsh 主界面边栏收起时一致（56px
 *     rail：36x36 控件 + 10px 侧边距），只显示图标。
 *  3. 右侧内容本就占满，无需改动。
 *  4. 点左侧边栏图标：不切换标签页，rail 展开成 168px 浮层（向右滑出，
 *     覆盖在内容上，右侧内容不重排），完整显示图标和文字标签。
 *  5. 边栏完整状态下点边栏按钮：正常切换标签页。
 *  6. 边栏完整状态下点右侧空间（非交互元素）：不切换标签页，边栏收回
 *     细细的版本。
 *  7. 边栏完整状态下切换标签页（点边栏按钮切换右侧分区）：切换完成后
 *     边栏自动折回细细的版本，不用再手动点空白收回。
 *
 * 状态机：挂在设置面板元素上的 data-meow-smooth-settings 属性
 *   absent    = 桌面/宽屏，官方原样；
 *   collapsed = 窄屏默认态：56px 图标竖列；
 *   expanded  = 窄屏展开态：188px 完整边栏。
 * 属性随面板挂载/卸载由 MutationObserver 重置（面板关闭重开必回默认），
 * 跨断点由 matchMedia 监听切换。
 */

/** 设置面板状态属性（值：collapsed / expanded；缺席 = 桌面原样）。 */
const SETTINGS_ATTR = 'data-meow-smooth-settings'
/** 初始落位压制动画标记（面板刚插入时属性后置会触发 188→56 闪动动画）。 */
const NOANIM_ATTR = 'data-meow-smooth-settings-noanim'
/** 本模块注入的 <style> 标记（调试/排障用）。 */
const STYLE_ATTR = 'data-meow-smooth-settings-css'
/** 窄屏判定：与 dsh 布局断点 SIDEBAR_AUTO_COLLAPSE（1024）一致。 */
const BREAKPOINT = '(max-width: 1023px)'

/** 设置面板专用的移动端 CSS：全窗口 + 边栏收起/展开状态机。 */
const SETTINGS_CSS = `
/* 需求 16：手机端设置页改造。属性由 settings-mobile.ts 管理；桌面（宽屏、Windows/macOS 标题栏客户端及非粗指针桌面）
   不生效，避免设置弹窗在窄桌面窗口压住标题栏与窗口控件。 */
@media (max-width: 1023px) {
  /* 1. 浮层全窗口：面板铺满 overlay（fixed inset:0 的 flex 容器），
     无上下左右空隙；圆角/阴影不再需要。 */
  html:not([data-windows-titlebar]):not([data-platform="darwin"]) div[role="dialog"][${SETTINGS_ATTR}] {
    width: 100% !important;
    height: 100% !important;
    max-width: none !important;
    border-radius: 0 !important;
    box-shadow: none !important;
  }
  /* 2. 收起态标题「设置」让位给 rail：视觉隐藏但保留在无障碍树（dialog
     aria-labelledby 指向它，display:none 会丢无障碍名）。两种状态都隐藏——
     0.2.x 把 navTitle 移出 <nav> 成面板直接子级，留它会在左列顶出一条空带。 */
  html:not([data-windows-titlebar]):not([data-platform="darwin"]) div[role="dialog"][${SETTINGS_ATTR}] > div:first-child {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    padding: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
  /* 3. rail 本体永远脱离文档流（绝对定位）：网格第一列固定 56px 只是给它
     让出位置，展开时它覆盖到内容上（168px 浮层），右侧内容不重排——手机屏
     只有 375px 宽，让内容跟着挤会被压成竖排字（实测）。 */
  html:not([data-windows-titlebar]):not([data-platform="darwin"]) div[role="dialog"][${SETTINGS_ATTR}] > nav {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    z-index: 20;
    width: 56px;
    min-width: 0;
    padding: 22px 10px 0;
    overflow: hidden;
    /* 面板底色（nav 自身透明）：浮层盖住内容时必须不透明，inherit 跟随面板。 */
    background-color: inherit;
    transition: width 220ms cubic-bezier(0.2, 0.8, 0.3, 1),
                padding 220ms cubic-bezier(0.2, 0.8, 0.3, 1);
  }
  /* 4. 页签列表：官方窄屏是横排（flex-direction: row），这里改竖列。
     官方给列表留的 padding 12px 16px 14px 是横排用的，竖列下清零。 */
  html:not([data-windows-titlebar]):not([data-platform="darwin"]) div[role="dialog"][${SETTINGS_ATTR}] > nav > div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    height: 100%;
    padding: 0;
    overflow: auto hidden;
  }
  /* 5. 页签按钮：竖列里不许再纵向拉伸（官方窄屏给的是 flex: 1 0 auto），
     官方还给 navCell 设了 min-width: 108px（横排页签的宽度），收起态必须解开。 */
  html:not([data-windows-titlebar]):not([data-platform="darwin"]) div[role="dialog"][${SETTINGS_ATTR}] > nav > div > button {
    flex: 0 0 auto;
    min-width: 0;
  }
  /* 6. 首帧落位不播动画：面板刚插入时属性后置会让浏览器把首次收窄也当过渡播。 */
  html:not([data-windows-titlebar]):not([data-platform="darwin"]) div[role="dialog"][${SETTINGS_ATTR}][${NOANIM_ATTR}] > nav {
    transition: none;
  }
  /* 7. rail 右缘 1px 边线：伪元素不占布局宽度，随宽度动画贴右缘移动。 */
  html:not([data-windows-titlebar]):not([data-platform="darwin"]) div[role="dialog"][${SETTINGS_ATTR}] > nav::after {
    content: '';
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: 1px;
    background: var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.08));
  }
  /* 收起态按钮：36x36 圆钮（与主界面 rail 控件同形），只留图标居中。 */
  html:not([data-windows-titlebar]):not([data-platform="darwin"]) div[role="dialog"][${SETTINGS_ATTR}="collapsed"] > nav > div > button {
    width: 36px;
    height: 36px;
    margin: 0 auto;
    padding: 0;
    gap: 0;
    justify-content: center;
    border-radius: 50%;
  }
  /* 收起态标签：宽度与透明度同时归零（展开时按 transition 反向动画）。 */
  html:not([data-windows-titlebar]):not([data-platform="darwin"]) div[role="dialog"][${SETTINGS_ATTR}="collapsed"] > nav > div > button > span[class*="navLabel"] {
    flex: 0;
    max-width: 0;
    opacity: 0;
  }
  /* 展开态：168px 浮层 rail + 图标文字（375px 屏下约占 45%，切页后自动折回）。 */
  html:not([data-windows-titlebar]):not([data-platform="darwin"]) div[role="dialog"][${SETTINGS_ATTR}="expanded"] > nav {
    width: 168px;
    padding: 22px 12px 0;
    border-radius: 0 12px 12px 0;
    box-shadow: 8px 0 24px rgba(0, 0, 0, 0.28);
  }
  html:not([data-windows-titlebar]):not([data-platform="darwin"]) div[role="dialog"][${SETTINGS_ATTR}="expanded"] > nav > div > button {
    width: 100%;
    padding: 0 8px;
    gap: 8px;
    justify-content: flex-start;
    border-radius: 8px;
  }
  html:not([data-windows-titlebar]):not([data-platform="darwin"]) div[role="dialog"][${SETTINGS_ATTR}="expanded"] > nav > div > button > span[class*="navLabel"] {
    flex: 1;
    max-width: 200px;
    opacity: 1;
  }
  /* 标签动画：宽度与透明度联动（收起归零、展开滑出）。 */
  html:not([data-windows-titlebar]):not([data-platform="darwin"]) div[role="dialog"][${SETTINGS_ATTR}] > nav > div > button > span[class*="navLabel"] {
    transition: max-width 220ms cubic-bezier(0.2, 0.8, 0.3, 1),
                opacity 150ms ease;
  }
  html:not([data-windows-titlebar]):not([data-platform="darwin"]) div[role="dialog"][${SETTINGS_ATTR}][${NOANIM_ATTR}] > nav > div > button > span[class*="navLabel"] {
    transition: none;
  }
}
`

/** 窄屏媒体查询（install 时初始化；跨断点变化时重设面板状态）。 */
let narrowQuery: MediaQueryList | null = null
/** 当前设置面板元素（null = 未打开）。 */
let panel: HTMLElement | null = null

/** 是否启用移动端设置弹窗改造（仅窄屏粗指针且非 Windows/macOS 标题栏桌面端）。 */
function shouldUseSettingsMobile(): boolean {
  if (narrowQuery?.matches !== true) return false
  const coarse = typeof window.matchMedia === 'function'
    ? window.matchMedia('(pointer: coarse)').matches
    : false
  const root = document.documentElement
  return coarse
    && !root.hasAttribute('data-windows-titlebar')
    && root.getAttribute('data-platform') !== 'darwin'
}

/**
 * 定位设置面板：官方 SettingsRoot 的 dialog 独有结构——`role="dialog"`
 * 的直接子级是 nav（Modal 系 dialog 直接子级是 content/footer，不命中）。
 */
function findSettingsPanel(): HTMLElement | null {
  const nav = document.querySelector('div[role="dialog"] > nav')
  return nav !== null ? (nav.parentElement ?? null) : null
}

/**
 * 手机版两列网格：把官方面板的 grid 模板重排成「左 rail / 右 header+内容」。
 *
 * 0.2.x 官方窄屏布局是 grid +「顶部横向页签」：
 *   grid-template-areas: "title header" "nav nav" "options options"
 * 想得到左侧竖条 rail，必须改模板——只压 nav 宽度会得到一条 56px 的残条
 * （2026-12-12 猫猫截图实测）。
 *
 * 区域名是 CSS Modules 哈希（AnXs9G_nav 之类），不能硬编码：这里从各子元素
 * 的运行态 grid-area 里读出来再组模板，官方换类名/换结构时只要 grid 还在
 * 就能对上；读不到（gridArea 为 auto，说明官方已经不是这套结构）就放弃
 * 重排，退回属性态 CSS（至少不会把面板搞坏）。
 */
function applyGrid(on: boolean): void {
  const el = panel
  if (el === null) return
  if (!on) {
    el.style.removeProperty('grid-template-areas')
    el.style.removeProperty('grid-template-columns')
    el.style.removeProperty('grid-template-rows')
    return
  }
  const nav = el.querySelector<HTMLElement>(':scope > nav')
  const header = nav?.nextElementSibling as HTMLElement | null | undefined
  const options = header?.nextElementSibling as HTMLElement | null | undefined
  if (nav == null || header == null || options == null) return
  const navArea = getComputedStyle(nav).gridArea
  const headerArea = getComputedStyle(header).gridArea
  const optionsArea = getComputedStyle(options).gridArea
  const named = (a: string): boolean => a !== '' && a !== 'auto' && !a.includes(' ')
  if (!named(navArea) || !named(headerArea) || !named(optionsArea)) return
  // header 区高度沿用官方当前值（375px 下 48px；不同版本可能不同）。
  const headerH = Math.round(header.getBoundingClientRect().height) || 48
  el.style.setProperty('grid-template-areas',
    `"${navArea} ${headerArea}" "${navArea} ${optionsArea}"`, 'important')
  // 第一列固定 56px：rail 自己绝对定位、展开时浮层覆盖，不参与列宽计算。
  el.style.setProperty('grid-template-columns', '56px minmax(0, 1fr)', 'important')
  el.style.setProperty('grid-template-rows', `${headerH}px minmax(0, 1fr)`, 'important')
}

/** 按当前屏宽与平台把面板状态机复位（桌面/宽屏 = 移除属性，官方原样）。 */
function applyMode(): void {
  if (panel === null) return
  if (shouldUseSettingsMobile()) {
    panel.setAttribute(SETTINGS_ATTR, 'collapsed')
    applyGrid(true)
  } else {
    panel.removeAttribute(SETTINGS_ATTR)
    panel.removeAttribute(NOANIM_ATTR)
    applyGrid(false)
  }
}

/** 交互元素判定：展开态点这些元素不收回边栏（避免误收与布局抖动）。 */
function isInteractive(target: Element): boolean {
  return target.closest(
    'button, a, input, select, textarea, label, [contenteditable="true"], '
    + '[role="button"], [role="menuitem"], [role="menuitemcheckbox"], '
    + '[role="menuitemradio"], [role="tab"], [role="switch"], [role="checkbox"], '
    + '[role="radio"], [role="link"], [role="slider"]',
  ) !== null
}

/**
 * 点击拦截（document capture，先于 React 根容器委托）：
 * 收起态点边栏按钮 → stopPropagation 让官方 onSelect 收不到 → 只展开；
 * 展开态点右侧空白 → 只收回，不切页。
 */
function onSettingsClickCapture(event: MouseEvent): void {
  const el = panel
  if (el === null || !shouldUseSettingsMobile()) return
  const state = el.getAttribute(SETTINGS_ATTR)
  if (state !== 'collapsed' && state !== 'expanded') return
  const target = event.target
  if (!(target instanceof Element) || !el.contains(target)) return
  const nav = el.querySelector(':scope > nav')
  const inNav = nav !== null && nav.contains(target)
  if (state === 'collapsed') {
    // 点边栏任意处（按钮或背景）→ 只展开，不切换标签页（capture 拦截在
    // React 委托之前，stopPropagation 让官方 onSelect 收不到这次点击）。
    if (inNav) {
      event.preventDefault()
      event.stopPropagation()
      el.setAttribute(SETTINGS_ATTR, 'expanded')
    }
    return
  }
  // 展开态：点右侧非交互空间 → 收回细细的版本。
  if (!inNav && !isInteractive(target)) {
    event.preventDefault()
    event.stopPropagation()
    el.setAttribute(SETTINGS_ATTR, 'collapsed')
  }
}

/** 面板挂载/卸载观察（打开即收起态；关闭/重开自动复位）。 */
const panelObserver = new MutationObserver(() => {
  const next = findSettingsPanel()
  if (next === panel) return
  const fresh = panel === null && next !== null
  panel = next
  if (fresh && shouldUseSettingsMobile()) {
    // 初始落位：直接钉到收起态并压制首帧动画（见 NOANIM_ATTR CSS）。
    // 下一帧摘除标记，之后的收起/展开照常播动画。
    next.setAttribute(SETTINGS_ATTR, 'collapsed')
    next.setAttribute(NOANIM_ATTR, 'true')
    applyGrid(true)
    requestAnimationFrame(() => { next.removeAttribute(NOANIM_ATTR) })
  } else {
    applyMode()
  }
})

/**
 * 标签页切换自动折叠观察（需求 16 补充）：展开态下切了设置分区就折回。
 * 切换信号 = 左侧 nav 按钮的 aria-current 标记移动——官方用它在按钮间
 * 标记当前激活分区（e2e 亦以它断言切页），且与右侧分区内容渲染同属
 * React commit，marker 动 = 右侧区域标签页确实已切换。此时直接折回，
 * 用户无需再手动点空白。
 *
 * 为何选 aria-current 而不是"点完按钮延时收起"：
 *  - 点击当前已激活分区（aria-current 不动）属于"没切换"，边栏应保持；
 *  - 收起态点按钮只展开不切页（capture 拦截），同样不触发；
 *  - marker 变化是切页完成的确定性落点，不依赖切页耗时与定时器猜时机。
 */
const tabObserver = new MutationObserver((records) => {
  if (panel === null) return
  if (!shouldUseSettingsMobile()) {
    // 跨断点/切到桌面：属性与内联网格一起复位，官方原样。
    applyMode()
    return
  }
  if (panel.getAttribute(SETTINGS_ATTR) !== 'expanded') return
  const nav = panel.querySelector(':scope > nav')
  if (nav === null) return
  for (const record of records) {
    // 只认 nav 内的 aria-current 变化（右侧内容区或页面其它元素的同名
    // 属性变化不理会）；任一条命中即切页完成 → 折叠。
    if (record.attributeName === 'aria-current' && nav.contains(record.target)) {
      panel.setAttribute(SETTINGS_ATTR, 'collapsed')
      return
    }
  }
})

/**
 * 安装手机端设置页改造（client.ts apply 调用）。返回拆除函数（样式/
 * matchMedia/面板观察者/点击拦截）——client.ts 单实例拆除协议登记用，
 * 模块热替换时旧实例资源随协议整体清理，不再堆积。
 */
export function installSettingsMobile(): () => void {
  // 先移除上一份同标记样式（热替换重装时避免 <head> 无限堆积副本）。
  document.querySelector('style[data-meow-smooth-settings-css]')?.remove()
  const style = document.createElement('style')
  style.dataset.meowSettingsCss = 'true'
  // 0.1.6 模块加载器认领无主 <style> 并在其他插件热替换时连坐删除——必须
  // 自报家门（同 client.ts 主样式表，左下角鲸鱼按钮 bug 根因）。
  style.dataset.plugin = 'meow-smooth'
  style.textContent = SETTINGS_CSS
  document.head.appendChild(style)

  const mq = window.matchMedia(BREAKPOINT)
  narrowQuery = mq
  const onNarrowChange = (): void => { applyMode() }
  mq.addEventListener('change', onNarrowChange)
  panelObserver.observe(document.body, { subtree: true, childList: true })
  // 标签页切换折叠观察：全文档监听 aria-current（nav 动态挂载，无法直接
  // 挂在 nav 上），回调内按"target 是否在 nav 内"过滤，见 tabObserver。
  tabObserver.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-current'],
  })
  document.addEventListener('click', onSettingsClickCapture, { capture: true })

  // 初始扫描：插件在设置面板已打开时热重载的兜底。
  panel = findSettingsPanel()
  applyMode()

  return (): void => {
    style.remove()
    // 内联网格是写在面板元素上的，拆样式表不会清——热替换/卸载时一并复位。
    applyGrid(false)
    mq.removeEventListener('change', onNarrowChange)
    panelObserver.disconnect()
    tabObserver.disconnect()
    document.removeEventListener('click', onSettingsClickCapture, { capture: true })
  }
}
