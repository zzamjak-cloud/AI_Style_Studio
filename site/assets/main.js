/**
 * AI Style Studio GitHub Pages 인터랙션 스크립트
 * - 다크/라이트 2-상태 토글 (OS 기본 추적 + 수동 오버라이드, 타 탭 동기화)
 * - 반응형 네비게이션 (인라인 ↔ 네이티브 Popover 자동 전환)
 * - 접근성 탭 (focusgroup 폴백 + hidden="until-found" beforematch 동기화)
 * - 스크롤스파이 (scroll-target-group + IntersectionObserver 폴백 + aria-current)
 * - 반응형 테이블 data-label 자동 주입
 * - 아코디언 모두 펼치기/접기 (Invoker Command + click 폴백)
 * - 프롬프트 코드 복사 버튼 + aria-live 안내
 */

// 1. Popover API 미지원 구형 브라우저 전용 폴리필 조건부 로드
if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
  import('https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js').catch(() => {});
}

// ============================================================================
// 2. 다크/라이트 2-상태 토글 (시스템 기본값 우선)
// ============================================================================
const COLOR_SCHEME_KEY = 'color-scheme';
const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
const darkSchemeMedia = window.matchMedia('(prefers-color-scheme: dark)');

function getSystemScheme() {
  return darkSchemeMedia.matches ? 'dark' : 'light';
}

function getStoredScheme() {
  try {
    const val = localStorage.getItem(COLOR_SCHEME_KEY);
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

function applyScheme(value) {
  if (!colorSchemeMeta) return;
  colorSchemeMeta.content = value ?? 'light dark';
}

const themeToggle = document.getElementById('theme-toggle');
if (themeToggle) {
  themeToggle.addEventListener('click', () => {
    const currentRendered = getStoredScheme() ?? getSystemScheme();
    const target = currentRendered === 'dark' ? 'light' : 'dark';
    const system = getSystemScheme();

    try {
      if (target === system) {
        // OS 기본값과 같아지면 저장값을 제거해 시스템 추적 복귀
        localStorage.removeItem(COLOR_SCHEME_KEY);
        applyScheme(null);
      } else {
        localStorage.setItem(COLOR_SCHEME_KEY, target);
        applyScheme(target);
      }
    } catch {
      applyScheme(target);
    }
  });
}

// 다른 탭에서 테마 변경 시 동기화
window.addEventListener('storage', (event) => {
  if (event.key === COLOR_SCHEME_KEY) {
    applyScheme(event.newValue === 'light' || event.newValue === 'dark' ? event.newValue : null);
  }
});

// ============================================================================
// 3. 반응형 네비게이션 (인라인 ↔ 네이티브 Popover 측정 전환)
// ============================================================================
const siteHeader = document.querySelector('.site-header');
const headerInner = siteHeader?.querySelector('.header-inner');
const siteMenu = document.getElementById('site-menu');

if (siteHeader && headerInner && siteMenu) {
  let lastCollapsedWidth = 0;

  const updateNavbarLayout = () => {
    const wasWide = siteHeader.classList.contains('is-wide');
    const currentWidth = headerInner.clientWidth;

    // 좁은 상태에서는 헤더가 커질 때만 재측정해 레이아웃 스래싱 방지
    if (!wasWide && currentWidth <= lastCollapsedWidth && lastCollapsedWidth > 0) {
      return;
    }

    const wasOpen = !wasWide && typeof siteMenu.matches === 'function' && siteMenu.matches(':popover-open');

    siteHeader.classList.add('is-measuring');
    siteMenu.removeAttribute('popover');
    siteHeader.classList.add('is-wide');

    const fitsInline = headerInner.scrollWidth <= headerInner.clientWidth + 1;

    if (fitsInline) {
      lastCollapsedWidth = 0;
    } else {
      siteHeader.classList.remove('is-wide');
      siteMenu.setAttribute('popover', 'auto');
      lastCollapsedWidth = currentWidth;
      if (wasOpen && typeof siteMenu.showPopover === 'function') {
        try {
          siteMenu.showPopover();
        } catch {}
      }
    }

    requestAnimationFrame(() => {
      siteHeader.classList.remove('is-measuring');
    });
  };

  // 모바일 팝오버 내 앵커 링크 클릭 시 자동 닫기
  siteMenu.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (link && !siteHeader.classList.contains('is-wide') && typeof siteMenu.hidePopover === 'function') {
      try {
        siteMenu.hidePopover();
      } catch {}
    }
  });

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => updateNavbarLayout());
    ro.observe(siteHeader);
    ro.observe(siteMenu);
  } else {
    window.addEventListener('resize', updateNavbarLayout);
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => updateNavbarLayout());
  }
  updateNavbarLayout();
}

// ============================================================================
// 4. 접근성 탭 위젯 (focusgroup 폴백 + beforematch 동기화)
// ============================================================================
document.querySelectorAll('[data-tabs]').forEach((widget) => {
  const tablist = widget.querySelector('[role="tablist"]');
  const tabs = Array.from(widget.querySelectorAll('[role="tab"]'));
  const panels = Array.from(widget.querySelectorAll('[role="tabpanel"]'));
  if (!tablist || tabs.length === 0) return;

  const hasNativeFocusgroup = Object.hasOwn(HTMLElement.prototype, 'focusGroup');

  const selectTab = (selectedTab, { shouldFocus = false, shouldScroll = true } = {}) => {
    tabs.forEach((tab, idx) => {
      const isSelected = tab === selectedTab;
      tab.setAttribute('aria-selected', String(isSelected));
      tab.toggleAttribute('focusgroupstart', isSelected);
      if (!hasNativeFocusgroup) {
        tab.tabIndex = isSelected ? 0 : -1;
      }

      const panel = panels[idx];
      if (panel) {
        if (isSelected) {
          panel.hidden = false;
          panel.tabIndex = 0;
        } else {
          panel.hidden = 'until-found';
          panel.removeAttribute('tabindex');
        }
      }
    });

    if (shouldFocus) {
      selectedTab.focus();
    }

    if (shouldScroll) {
      selectedTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  // 초기 탭 세팅 시에는 페이지 스크롤을 이동시키지 않는다
  const initialSelected = tabs.find((t) => t.getAttribute('aria-selected') === 'true') ?? tabs[0];
  selectTab(initialSelected, { shouldScroll: false });

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => selectTab(tab));

    // focusgroup 미지원 브라우저용 키보드 방향키(선택이 포커스를 따름)
    tab.addEventListener('keydown', (event) => {
      if (hasNativeFocusgroup) return;
      const index = tabs.indexOf(tab);
      let nextIndex = -1;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = tabs.length - 1;

      if (nextIndex !== -1) {
        event.preventDefault();
        selectTab(tabs[nextIndex], { shouldFocus: true });
      }
    });
  });

  // 브라우저 페이지 내 찾기(Ctrl+F)로 숨겨진 패널이 열릴 때 탭 동기화
  panels.forEach((panel, idx) => {
    panel.addEventListener('beforematch', () => {
      if (tabs[idx]) selectTab(tabs[idx]);
    });
  });
});

// ============================================================================
// 5. 스크롤스파이 (사용 설명서 TOC)
// ============================================================================
const tocNav = document.querySelector('.toc-nav');
if (tocNav) {
  const tocLinks = Array.from(tocNav.querySelectorAll('a[href^="#"]'));
  const targetSections = tocLinks
    .map((link) => document.getElementById(link.getAttribute('href').slice(1)))
    .filter(Boolean);

  const supportsScrollTargetGroup = CSS.supports('scroll-target-group: auto');

  if (supportsScrollTargetGroup) {
    const syncAriaCurrent = () => {
      const currentLink = tocNav.querySelector('a:target-current');
      tocLinks.forEach((link) => {
        if (link === currentLink) {
          link.setAttribute('aria-current', 'true');
        } else {
          link.removeAttribute('aria-current');
        }
      });
    };
    syncAriaCurrent();
    document.addEventListener('scrollend', syncAriaCurrent, { passive: true });
  } else if (targetSections.length > 0 && typeof IntersectionObserver !== 'undefined') {
    const setActive = (id) => {
      tocLinks.forEach((link) => {
        const isActive = link.getAttribute('href') === `#${id}`;
        link.classList.toggle('target-current', isActive);
        if (isActive) {
          link.setAttribute('aria-current', 'true');
        } else {
          link.removeAttribute('aria-current');
        }
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          setActive(visible[0].target.id);
        }
      },
      { rootMargin: '-18% 0px -68% 0px', threshold: 0 }
    );

    targetSections.forEach((sec) => observer.observe(sec));
    setActive(targetSections[0].id);
  }
}

// ============================================================================
// 6. 반응형 테이블 모바일 라벨(data-label) 자동 주입
// ============================================================================
document.querySelectorAll('.table-wrapper table').forEach((table) => {
  const headers = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent.trim());
  if (headers.length === 0) return;

  table.querySelectorAll('tbody tr').forEach((row) => {
    Array.from(row.children).forEach((cell, idx) => {
      if (cell.tagName === 'TD' && headers[idx]) {
        cell.setAttribute('data-label', headers[idx]);
      }
    });
  });
});

// ============================================================================
// 7. 아코디언 모두 펼치기 / 접기 (Invoker Commands + 폴백)
// ============================================================================
function toggleAccordionAll(accordion, button) {
  const expand = button.getAttribute('aria-expanded') !== 'true';
  accordion.querySelectorAll(':scope > details').forEach((details) => {
    details.open = expand;
  });
  button.setAttribute('aria-expanded', String(expand));
}

const supportsInvokerCommands = Object.hasOwn(HTMLButtonElement.prototype, 'commandForElement');

if (supportsInvokerCommands) {
  document.addEventListener(
    'command',
    (event) => {
      if (event.command !== '--toggle-all') return;
      toggleAccordionAll(event.target, event.source);
    },
    { capture: true }
  );
} else {
  document.querySelectorAll('[command="--toggle-all"][commandfor]').forEach((button) => {
    button.addEventListener('click', () => {
      const targetId = button.getAttribute('commandfor');
      const target = targetId ? document.getElementById(targetId) : null;
      if (target) toggleAccordionAll(target, button);
    });
  });
}

document.addEventListener(
  'toggle',
  (event) => {
    if (!(event.target instanceof HTMLDetailsElement)) return;
    const accordion = event.target.parentElement;
    if (!accordion || !accordion.classList.contains('accordion')) return;
    const button = document.querySelector(`[command="--toggle-all"][commandfor="${CSS.escape(accordion.id)}"]`);
    if (!button) return;
    const items = Array.from(accordion.querySelectorAll(':scope > details'));
    const allOpen = items.length > 0 && items.every((d) => d.open);
    button.setAttribute('aria-expanded', String(allOpen));
  },
  { capture: true }
);

// ============================================================================
// 8. 프롬프트 복사 버튼 + 스크린 리더용 라이브 리전
// ============================================================================
const copyButtons = document.querySelectorAll('[data-copy-target]');
if (copyButtons.length > 0) {
  const liveRegion = document.createElement('div');
  liveRegion.className = 'visually-hidden';
  liveRegion.setAttribute('aria-live', 'polite');
  document.body.appendChild(liveRegion);

  copyButtons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = btn.getAttribute('data-copy-target');
      const codeEl = targetId ? document.getElementById(targetId) : null;
      if (!codeEl) return;

      try {
        await navigator.clipboard.writeText(codeEl.textContent ?? '');
        const original = btn.textContent;
        btn.textContent = '복사됨';
        liveRegion.textContent = '프롬프트 예시가 클립보드에 복사되었습니다.';
        setTimeout(() => {
          btn.textContent = original;
          liveRegion.textContent = '';
        }, 1800);
      } catch {
        btn.textContent = '복사 실패';
      }
    });
  });
}

// ============================================================================
// 9. 네이티브 <dialog> 스크린샷/GIF 라이트박스 (배경 클릭 라이트 디스미스 포함)
// ============================================================================
const lightbox = document.getElementById('media-lightbox');
const lightboxImg = document.getElementById('lightbox-img');
const lightboxCaption = document.getElementById('lightbox-caption');
const lightboxClose = document.getElementById('lightbox-close');

if (lightbox && lightboxImg && lightboxCaption) {
  document.querySelectorAll('[data-lightbox-src]').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const src = trigger.getAttribute('data-lightbox-src');
      const caption = trigger.getAttribute('data-lightbox-caption') ?? '';
      const nestedImg = trigger.querySelector('img');
      if (!src) return;

      lightboxImg.src = src;
      lightboxImg.alt = nestedImg?.alt ?? caption;
      lightboxCaption.textContent = caption;
      if (typeof lightbox.showModal === 'function') {
        lightbox.showModal();
      } else {
        lightbox.setAttribute('open', '');
      }
    });
  });

  lightboxClose?.addEventListener('click', () => lightbox.close());

  // 다이얼로그 바깥(backdrop) 클릭 시 닫기
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox) {
      lightbox.close();
    }
  });
}
