#!/bin/sh
# Escribe /config.js con las variables PUBLIC_* del contenedor.
set -eu
cat > /usr/share/nginx/html/config.js <<EOF
window.__LOCALIDAD__ = {
  apiUrl: "${PUBLIC_API_URL:-}",
  portalUrl: "${PUBLIC_PORTAL_URL:-}",
  siteUrlTemplate: "${PUBLIC_SITE_URL_TEMPLATE:-}",
  panelUrl: "${PUBLIC_PANEL_URL:-}",
  monitoringUrl: "${PUBLIC_MONITORING_URL:-}",
  remotes: {
    catalog: "${PUBLIC_MFE_CATALOG_URL:-}",
    promos: "${PUBLIC_MFE_PROMOS_URL:-}",
    reservations: "${PUBLIC_MFE_RESERVATIONS_URL:-}",
    orders: "${PUBLIC_MFE_ORDERS_URL:-}",
    loyalty: "${PUBLIC_MFE_LOYALTY_URL:-}"
  }
};
EOF
