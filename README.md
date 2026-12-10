# StudyFlow — учебный планировщик
Fullstack-версия фронтенда из предыдущих уроков. У каждого студента свой список задач. Предметы образуют общий редактируемый справочник. Стек — HTML, CSS, JavaScript, fetch, Node.js 24, Express 5, SQLite, Drizzle (описание схемы), scrypt и JWT.

## Первый запуск на Windows
1. Установите Node.js **24 LTS** с https://nodejs.org/. В PowerShell команда `node -v` должна вывести v24.x.
2. Скачайте ZIP именно из ветки fullstack-studyflow на GitHub и выберите «Извлечь всё». Откройте распакованную папку, где лежит START.bat.
3. Дважды нажмите START.bat. При первом запуске нужен интернет для npm. Когда в окне появится StudyFlow, откройте http://localhost:3000. Держите это окно открытым во время показа.
4. Для входа с пятью задачами используйте **student1@example.test** и **StudyFlow2026!**. Новый аккаунт начинается с пустого списка. Остановка — Ctrl+C. При повторном запуске записи сохраняются.

Ручной запуск из корня проекта в PowerShell:
```powershell
cd backend
Copy-Item .env.example .env
npm.cmd ci
npm.cmd start
```

## 1. База данных
В VS Code выберите «Файл → Открыть папку» и откройте распакованный проект. Сравните [описание Drizzle](backend/src/schema.js) и [SQL](backend/sql/schema.sql). [Тестовые данные](backend/sql/seed.sql) содержат по пять строк в каждой таблице. Сервер выполняет оба SQL-файла в одной транзакции при первом запуске. Файл базы — backend/data/studyflow.sqlite. Его можно открыть в DB Browser for SQLite → Open Database → Browse Data.

```mermaid
erDiagram
  users ||--o{ tasks : owns
  subjects ||--o{ tasks : classifies
  users {
    integer id PK
    text email UK
    text name
    text group_name
    text password_hash
  }
  subjects {
    integer id PK
    text name UK
  }
  tasks {
    integer id PK
    integer user_id FK
    integer subject_id FK
    text title
    text date
    text priority
    integer done
  }
```

Каждая строка описывает одну сущность. Поля атомарны и зависят от ключа таблицы. Имя владельца и название предмета хранятся отдельно от задачи, что исключает транзитивные зависимости (3НФ). Удаление пользователя каскадно удаляет его задачи. RESTRICT защищает используемый предмет от удаления.

## 2. REST API
Откройте backend/src/server.js. Для проверки запросов в браузере войдите и нажмите F12 → Network → Fetch/XHR, затем обновите страницу задач. В Postman выберите метод, введите http://localhost:3000 и путь из таблицы. Для тел выберите Body → raw → JSON. Для защищённых запросов выберите Authorization → Bearer Token.

| Метод | Путь | Действие |
|---|---|---|
| POST | /api/auth/register | Регистрация (201), поля name, email, password |
| POST | /api/auth/login | Вход (200), поля email, password |
| GET, PUT | /api/me | Чтение и обновление профиля (name, email, group) |
| GET | /api/tasks?q=макет | Свои задачи с названием предмета через JOIN, необязательный регистрозависимый поиск |
| POST | /api/tasks | Создать задачу |
| GET, PUT, DELETE | /api/tasks/:id | Прочитать, заменить или удалить свою задачу |
| GET, POST | /api/subjects | Получить справочник или создать предмет |
| GET, PUT, DELETE | /api/subjects/:id | Прочитать, переименовать или удалить предмет |

Тело POST/PUT для предмета: `{"name":"Физика"}`. Для задачи используйте существующий subjectId:
```json
{"title":"Подготовить доклад","subjectId":1,"date":"2027-01-15","priority":"high","done":false}
```
POST создания возвращает 201. Чтение, изменение и удаление — 200. Попробуйте дату 2026-02-30 (400), запрос без токена (401), отсутствующий номер задачи (404), повторную регистрацию или удаление занятого предмета (409).

## 3. Авторизация
Откройте http://localhost:3000/auth.html → «Создать аккаунт». Пароль — 8–128 символов. При регистрации сервер создаёт индивидуальную соль и вычисляет хеш scrypt. При входе сервер выдаёт подписанный JWT на два часа. Middleware проверяет подпись и срок действия. Для отдельной проверки в Postman отправьте POST /api/auth/login с телом:
```json
{"email":"student1@example.test","password":"StudyFlow2026!"}
```
Скопируйте значение token в Authorization → Bearer Token и отправьте GET /api/me. Ответ содержит id, имя, почту и группу. Нажмите No Auth и повторите запрос для демонстрации 401.

## 4. Фронтенд
Откройте http://localhost:3000/tasks.html → «Новая задача». Заполните поля и нажмите «Сохранить задачу». Перезагрузите страницу, измените задачу карандашом и отметьте выполненной. На экране «Обзор» обновятся счётчики. В «Профиле» можно изменить имя или группу. JS в frontend/js/api.js использует fetch и добавляет Authorization. Токен хранится в sessionStorage текущей вкладки. CORS настраивается через CORS_ORIGIN в backend/.env. Сервер раздаёт frontend по HTTP.

## 5. Репозиторий
Ветка fullstack-studyflow содержит папки [frontend](frontend) и [backend](backend). Откройте их на вкладке Code. Файлы старой статической версии в корне относятся к предыдущим занятиям. Полную версию запускает START.bat. GitHub Pages обслуживает статику, для API запустите Node.js локально. В .gitignore исключены .env, node_modules, pgdata и каталог базы с ключом подписи. Настройки для копирования находятся в backend/.env.example.
