FROM ghcr.io/suwayomi/suwayomi-server:stable
COPY index.html app.css boot.js m1.js m2.js m3.js m4.js m5.js m6.js m7.js sw.js manifest.webmanifest icon.svg /home/suwayomi/.local/share/Tachidesk/webUI/
ENV WEB_UI_FLAVOR=Custom
ENV AUTH_MODE=basic_auth
ENV EXTENSION_STORES='["https://github.com/keiyoushi/extensions/raw/repo/index.pb"]'
