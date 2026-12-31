// import { getProductLink } from './commerce.js';
import { getProductLink, rootLink } from './commerce.js';
const API_URL = 'https://3720626-382coralhamster-stage.adobeio-static.net/api/v1/web/RecentSalesNotification/get-recent-sales';

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function getPageType() {
  const { pathname } = window.location;
  if (pathname === rootLink('/')) return 'home';
  if (document.querySelector('main .product-details')) return 'product';
  if (document.querySelector('main .commerce-cart')) return 'cart';
  if (document.querySelector('main .commerce-checkout')) return 'checkout';
  if (document.querySelector('main .product-list-page') && !pathname.endsWith('/search')) return 'category';
  return 'other';
}
const COUNT_KEY = 'sales_notification_count';
const CLOSED_KEY = 'sales_notification_closed';
const memory = {};

// Session cookies are shared by all tabs and removed when the browser session ends
function readStore(key) {
  const match = document.cookie.match(new RegExp(`(?:^|; )${key}=([^;]*)`));
  return match ? match[1] : memory[key];
}

function writeStore(key, value) {
  memory[key] = String(value);
  document.cookie = `${key}=${value}; path=/; SameSite=Lax`;
}
export default async function initRecentSales() {
  if (window.recentSalesStarted) return;
  window.recentSalesStarted = true;
  try {
    const res = await fetch(API_URL);
    if (!res.ok) return;
    const data = await res.json();

    if (!data.enable || !Array.isArray(data.orders) || data.orders.length === 0) return;
    if (Array.isArray(data.pages) && !data.pages.includes(getPageType())) return;
    const maxPerSession = Number(data.maxpersession) || 5;
    const closeForSession = data.closeforsession !== false;
    const isStopped = () => (closeForSession && readStore(CLOSED_KEY) === '1')
    || (Number(readStore(COUNT_KEY)) || 0) >= maxPerSession;
    if (isStopped()) return;
    const position = data.position || 'bottom-left';
    const layout = data.layout || 'solidcolor';
    const intervalMs = Math.max(Number(data.ajaxcalltime) || 8000, 3000);
    const toast = document.createElement('div');
    toast.className = `recent-sales-toast pos-${position}`;
    if (layout === 'solidcolor' && data.bgcolor) {
      toast.style.backgroundColor = data.bgcolor;
    } else if (layout === 'image' && data.bgimage) {
      toast.style.backgroundImage = `url("${data.bgimage}")`;
      toast.style.backgroundSize = 'cover';
      toast.style.backgroundPosition = 'center';
    } else if (layout === 'template' && data.template) {
      const basePath = window.hlx?.codeBasePath || '';
      toast.style.backgroundImage = `url("${basePath}/images/templates/${escapeHtml(data.template)}.png")`;
      toast.style.backgroundSize = '100% 100%';
      toast.style.backgroundRepeat = 'no-repeat';
      toast.style.backgroundPosition = 'center';
    }
    if (data.textcolor) toast.style.color = data.textcolor;
    document.body.appendChild(toast);

      let timer;
      const showNext = (count) => {
      const order = data.orders[count % data.orders.length];
      const template = data.message || '{{customer_name}} from {{city}}, {{country_name}} just bought {{product_name}}';
      const rawText = template
        .replace('{{customer_name}}', escapeHtml(order.customer_name || ''))
        .replace('{{city}}', escapeHtml(order.city || ''))
        .replace('{{country_name}}', escapeHtml(order.country_name || ''))
        .replace('{{product_name}}', escapeHtml(order.product_name || ''));

      // Clean up empty comma/space artifacts if city or country is blank
      const text = rawText
        .replace(/\s*,\s*,\s*/g, ', ')
        .replace(/^\s*,\s*|\s*,\s*$/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();

      const iconColor = escapeHtml(data.iconcolor || '#ffffff');
      const imgHtml = order.product_image
        ? `<img class="recent-sales-thumb" src="${escapeHtml(order.product_image)}" alt="${escapeHtml(order.product_name || '')}" />`
        : '';
      const urlKey = order.product_url ? order.product_url.split('/')[2] : '';
      const link = urlKey ? getProductLink(urlKey, order.product_sku) : '';
      const openTag = link ? `<a class="recent-sales-link" href="${escapeHtml(link)}">` : '<div class="recent-sales-link">';
      const closeTag = link ? '</a>' : '</div>';

      toast.innerHTML = `
        <div class="recent-sales-content">
         ${openTag}
            ${imgHtml}
            <span class="recent-sales-text">${text}</span>
        ${closeTag}
          <button class="recent-sales-close" style="color: ${iconColor}" aria-label="Close">
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2 2L10 10M10 2L2 10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
          </button>
        </div>
      `;
      toast.querySelector('.recent-sales-close').onclick = () => {
        toast.classList.remove('visible');
        if (closeForSession) {
          writeStore(CLOSED_KEY, '1');
          clearInterval(timer);
        }
      };
      toast.classList.add('visible');

      setTimeout(() => toast.classList.remove('visible'), Math.min(intervalMs - 1500, 5000));
    };

   const showIfAllowed = () => {
  if (isStopped()) {
    clearInterval(timer);
    return;
  }
  const count = Number(readStore(COUNT_KEY)) || 0;
  showNext(count);
  writeStore(COUNT_KEY, count + 1);
};

const tick = () => {
  if (document.hidden) return; // don't count popups in a hidden tab
  // the lock stops two tabs from taking the same slot
  if (navigator.locks) navigator.locks.request('sales_notification', showIfAllowed);
  else showIfAllowed();
};

timer = setInterval(tick, intervalMs);
tick();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('Recent sales popup error:', err);
  }
}
