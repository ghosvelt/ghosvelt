GHOSVELT — финальная сборка сайта

Содержимое:
- index.html — главная страница
- style.css и social-override.css — оформление
- style-addon.css — пустой файл совместимости; не подключать
- app.js — логика каталога, плеера, эффектов и аналитики
- tracks.js — каталог 16 релизов
- lyrics.js — тексты песен (без изменения содержания)
- stats-config.js — публичная конфигурация Supabase
- favicon.svg — иконка сайта
- supabase-setup.sql — базовая схема для новой установки
- supabase-geo-update.sql — расширенная миграция с геоданными и приватными логами

Публикация:
1. Загрузите файлы сайта в корневую папку хостинга, сохранив структуру.
2. Сохраните существующие каталоги assets: covers/ и audio/ — сами обложки и MP3 в эту загрузку не входили.
3. Для уже работающего проекта выполните supabase-geo-update.sql в Supabase SQL Editor.
4. Для совершенно новой базы сначала выполните supabase-setup.sql, затем supabase-geo-update.sql.
5. Проверьте, что Supabase URL и publishable/anon key в stats-config.js принадлежат вашему проекту.

Безопасность:
- В браузере используется только публичный Supabase anon/publishable key.
- service_role/secret key в сайт не добавлять.
- Приватные таблицы логов закрыты RLS и не имеют клиентских SELECT/INSERT/UPDATE/DELETE grants.
- Публичная кнопка экспорта логов отсутствует.


IMPORTANT: Production uses a single classic app.js bundle (no ES-module imports), so tracks, lyrics and site config do not depend on separate module MIME/CORS handling. The separate tracks.js / lyrics.js / stats-config.js files are retained as editable source copies; if you edit them, rebuild the standalone app.js bundle before deployment.
