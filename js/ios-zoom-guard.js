// js/ios-zoom-guard.js
// iPhone / iPad Safari zooms the page into a text field whose font is under 16px (styles.css makes every field 16px, and phone-check fails the
// build if one is smaller). Belt and braces: if the page is still zoomed in after a field loses focus, snap back to 100% by setting
// maximum-scale=1 for a moment, then restore the normal viewport so the person can still pinch-zoom. iOS only; nothing happens elsewhere.
const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const FIELD = 'input, textarea, select';

export const IosZoomGuard = {
    init: () => {
        if (!isIos() || !window.visualViewport) return;
        const meta = document.querySelector('meta[name="viewport"]');
        if (!meta) return;
        const normal = meta.getAttribute('content');
        let busy = false;
        document.addEventListener('focusout', (e) => {
            if (!e.target.matches || !e.target.matches(FIELD) || busy) return;
            setTimeout(() => {
                if (document.activeElement && document.activeElement.matches && document.activeElement.matches(FIELD)) return;   // moved to another field
                if (window.visualViewport.scale <= 1.02) return;
                busy = true;
                meta.setAttribute('content', normal + ', maximum-scale=1');
                setTimeout(() => { meta.setAttribute('content', normal); busy = false; }, 350);
            }, 150);
        });
    }
};
