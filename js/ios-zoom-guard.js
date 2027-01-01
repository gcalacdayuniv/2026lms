// js/ios-zoom-guard.js
// iPhone / iPad Safari zooms the page into a text field whose font is under 16px (styles.css makes every field 16px, and phone-check fails the
// build if one is smaller). On iOS the viewport also gets maximum-scale=1: iOS Safari ignores it for pinch-zoom (people can still zoom the page)
// but it stops the automatic zoom into a focused field. If the page is still zoomed after a field loses focus, it is nudged back to 100%.
// iOS only; nothing happens elsewhere.
const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const FIELD = 'input, textarea, select';

export const IosZoomGuard = {
    init: () => {
        if (!isIos() || !window.visualViewport) return;
        const meta = document.querySelector('meta[name="viewport"]');
        if (!meta) return;
        const normal = meta.getAttribute('content');
        // iOS Safari ignores maximum-scale for pinch-zoom (people can still zoom the page) but it stops the automatic zoom into a field on focus.
        if (!/maximum-scale/.test(normal)) meta.setAttribute('content', normal + ', maximum-scale=1');
        const fixed = meta.getAttribute('content');
        let busy = false;
        document.addEventListener('focusout', (e) => {
            if (!e.target.matches || !e.target.matches(FIELD) || busy) return;
            setTimeout(() => {
                if (document.activeElement && document.activeElement.matches && document.activeElement.matches(FIELD)) return;   // moved to another field
                if (window.visualViewport.scale <= 1.02) return;
                busy = true;
                meta.setAttribute('content', fixed.replace(/,\s*maximum-scale=1/, '') + ', maximum-scale=1.0001');
                setTimeout(() => { meta.setAttribute('content', fixed); busy = false; }, 350);
            }, 150);
        });
    }
};
