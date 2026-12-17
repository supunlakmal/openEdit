FROM caddy:2-alpine

WORKDIR /usr/share/caddy

COPY index.html apps.html help.html apps.json styles.css ./
COPY robots.txt sitemap.xml sitemap.txt ./
COPY pdf/index.html pdf/styles.css pdf/script.js pdf/sw.js pdf/manifest.json pdf/favicon.ico pdf/apple-touch-icon.png ./pdf/
COPY pdf/icons/ ./pdf/icons/
COPY pdf/modules/ ./pdf/modules/
COPY gantt/index.html gantt/style.css gantt/script.js gantt/project.json gantt/developers.json gantt/tasks.json ./gantt/

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget --quiet --tries=1 --spider http://127.0.0.1/ || exit 1
