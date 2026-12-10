const priorities = { high: 'Высокий', normal: 'Обычный', low: 'Низкий' };
const priorityOrder = { high: 0, normal: 1, low: 2 };

// Локальная календарная дата без сдвига часового пояса через toISOString().
function localDate(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00`);
  return !Number.isNaN(date.getTime()) && value === `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

let notificationTimeout;
function notify(message) {
  const notification = document.querySelector('#notification');
  if (!notification) return;
  clearTimeout(notificationTimeout);
  notification.textContent = message;
  notificationTimeout = setTimeout(() => { notification.textContent = ''; }, 6000);
}

let tasks=[], profile, subjectRows=[];
async function refresh() {
  [tasks,profile,subjectRows]=await Promise.all([api('tasks'),api('me'),api('subjects')]);
  renderProfile(); renderStats(); renderTasks(); renderUpcoming();
}
function isOverdue(task) { return !task.done && task.date < localDate(); }
function formatDate(value) {
  return new Date(`${value}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}
function renderStats() {
  const done = tasks.filter(task => task.done).length;
  const values = { total: tasks.length, active: tasks.length - done, done, overdue: tasks.filter(isOverdue).length };
  document.querySelectorAll('[data-stat]').forEach(node => { node.textContent = values[node.dataset.stat]; });
  const progress = document.querySelector('#study-progress');
  if (progress) {
    const percent = tasks.length ? Math.round(done / tasks.length * 100) : 0;
    progress.value = percent;
    progress.textContent = `${percent}%`;
    document.querySelector('#progress-value').textContent = `${percent}%`;
    document.querySelector('#progress-caption').textContent = `Выполнено ${done} из ${tasks.length} задач`;
  }
}

function renderProfile() {
  document.querySelectorAll('[data-user-name]').forEach(node => { node.textContent = profile.name.split(' ')[0]; });
  document.querySelectorAll('[data-full-name]').forEach(node => { node.textContent = profile.name; });
  document.querySelectorAll('[data-group]').forEach(node => { node.textContent = profile.group || 'Группа не указана'; });
  document.querySelectorAll('[data-initials]').forEach(node => {
    node.textContent = profile.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  });
}

// Пользовательские строки вставляются через textContent: они не становятся HTML.
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function taskCard(task, showActions) {
  const card = element('article', `task-card${task.done ? ' is-done' : ''}`);
  const checkbox = element('input', 'task-check');
  checkbox.type = 'checkbox';
  checkbox.checked = task.done;
  checkbox.id = `check-${task.id}`;
  checkbox.setAttribute('aria-label', `${task.done ? 'Вернуть в работу' : 'Отметить выполненной'}: ${task.title}`);
  checkbox.addEventListener('change', async () => {
    checkbox.disabled=true;
    try { await api('tasks/'+task.id,'PUT',{...task,done:checkbox.checked}); await refresh(); }
    catch(e) { checkbox.checked=task.done; checkbox.disabled=false; notify(e.message); }
  });
  const content = element('div', 'task-content');
  const title = element('label', 'task-title', task.title);
  title.htmlFor = checkbox.id;
  const meta = element('div', 'task-meta');
  const date = element('time', isOverdue(task) ? 'overdue-date' : '', `${isOverdue(task) ? 'Просрочено · ' : ''}${formatDate(task.date)}`);
  date.dateTime = task.date;
  meta.append(element('span', 'subject-badge', task.subject), date, element('span', task.priority === 'high' ? 'priority-high' : '', `${priorities[task.priority]} приоритет`));
  content.append(title, meta);
  card.append(checkbox, content);
  if (showActions) {
    const actions = element('div', 'task-actions');
    const edit = element('button', 'icon-button', '✎');
    edit.type = 'button';
    edit.setAttribute('aria-label', `Изменить: ${task.title}`);
    edit.addEventListener('click', () => openTaskDialog(task));
    const remove = element('button', 'icon-button', '×');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Удалить: ${task.title}`);
    remove.addEventListener('click', () => openDeleteDialog(task));
    actions.append(edit, remove);
    card.append(actions);
  }
  return card;
}

let statusFilter = 'all';
function renderTasks() {
  const target = document.querySelector('#task-list');
  if (!target) return;
  const query = document.querySelector('#search').value.trim().toLocaleLowerCase('ru-RU');
  const subject = document.querySelector('#subject-filter').value;
  const sort = document.querySelector('#sort').value;
  const visible = tasks.filter(task =>
    `${task.title} ${task.subject}`.toLocaleLowerCase('ru-RU').includes(query)
    && (subject === 'all' || task.subject === subject)
    && (statusFilter === 'all' || (statusFilter === 'active' && !task.done)
      || (statusFilter === 'done' && task.done) || (statusFilter === 'overdue' && isOverdue(task))));
  visible.sort((a, b) => {
    if (sort === 'priority') return priorityOrder[a.priority] - priorityOrder[b.priority] || a.date.localeCompare(b.date);
    if (sort === 'title') return a.title.localeCompare(b.title, 'ru');
    return a.date.localeCompare(b.date);
  });
  target.replaceChildren(...visible.map(task => taskCard(task, true)));
  document.querySelector('#results-count').textContent = `Показано ${visible.length} из ${tasks.length} задач`;
  if (!visible.length) {
    const empty = element('div', 'empty-state');
    empty.append(element('strong', '', tasks.length ? 'Ничего не найдено' : 'Твой план начинается здесь'), element('p', '', tasks.length ? 'Измени поиск или фильтры.' : 'Нажми «Новая задача», чтобы добавить первое задание.'));
    target.append(empty);
  }
}

function renderUpcoming() {
  const target = document.querySelector('#upcoming-list');
  if (!target) return;
  const upcoming = tasks.filter(task => !task.done).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
  target.replaceChildren(...upcoming.map(task => taskCard(task, false)));
  if (!upcoming.length) target.append(element('p', 'empty-state', 'Все задачи выполнены. Можно выдохнуть!'));
}

const menuButton = document.querySelector('.menu-button');
menuButton.addEventListener('click', () => {
  const open = menuButton.getAttribute('aria-expanded') !== 'true';
  menuButton.setAttribute('aria-expanded', String(open));
  document.querySelector('#navigation').classList.toggle('is-open', open);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menuButton.getAttribute('aria-expanded') === 'true') {
    menuButton.setAttribute('aria-expanded', 'false');
    document.querySelector('#navigation').classList.remove('is-open');
    menuButton.focus();
  }
});

const taskDialog = document.querySelector('#task-dialog');
let editingId = null;
let deleteId = null;
function clearErrors(form, output) {
  output.textContent = '';
  form.querySelectorAll('[aria-invalid]').forEach(field => field.removeAttribute('aria-invalid'));
}
function fieldError(field, output, message) {
  field.setAttribute('aria-invalid', 'true');
  field.setAttribute('aria-describedby', output.id);
  output.textContent = message;
  field.focus();
}
function openTaskDialog(task = null) {
  const form = document.querySelector('#task-form');
  form.reset();
  clearErrors(form, document.querySelector('#task-error'));
  editingId = task ? task.id : null;
  document.querySelector('#dialog-title').textContent = task ? 'Изменить задачу' : 'Новая задача';
  form.elements.title.value = task ? task.title : '';
  form.elements.subject.value = task ? task.subject : subjectRows[0]?.name || '';
  form.elements.date.value = task ? task.date : localDate(1);
  form.elements.priority.value = task ? task.priority : 'normal';
  taskDialog.showModal();
  form.elements.title.focus();
}
function openDeleteDialog(task) {
  deleteId = task.id;
  document.querySelector('#delete-description').textContent = `«${task.title}» будет удалена. Отменить удаление нельзя.`;
  document.querySelector('#delete-dialog').showModal();
  document.querySelector('#cancel-delete').focus();
}

if (taskDialog) {
  document.querySelector('#add-task').addEventListener('click', () => openTaskDialog());
  document.querySelector('#close-dialog').addEventListener('click', () => taskDialog.close());
  ['search', 'subject-filter', 'sort'].forEach(id => {
    document.getElementById(id).addEventListener(id === 'search' ? 'input' : 'change', renderTasks);
  });
  document.querySelectorAll('[data-filter]').forEach(button => {
    button.addEventListener('click', () => {
      statusFilter = button.dataset.filter;
      document.querySelectorAll('[data-filter]').forEach(node => node.setAttribute('aria-pressed', String(node === button)));
      renderTasks();
    });
  });
  document.querySelector('#task-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const error = document.querySelector('#task-error');
    clearErrors(form, error);
    const title = form.elements.title.value.trim();
    const date = form.elements.date.value;
    if (title.length < 3 || title.length > 80) return fieldError(form.elements.title, error, 'Название должно содержать от 3 до 80 символов.');
    if (!validDate(date)) return fieldError(form.elements.date, error, 'Укажи корректный срок выполнения.');
    const previous=tasks.find(t=>t.id===editingId);
    const subjectId=subjectRows.find(s=>s.name===form.elements.subject.value)?.id;
    try {
      await api(previous?'tasks/'+editingId:'tasks',previous?'PUT':'POST',
        {title,date,subjectId,priority:form.elements.priority.value,done:previous?.done||false});
      taskDialog.close(); await refresh(); notify('Задача сохранена.');
    } catch(e) { error.textContent=e.message; return; }
    document.querySelector('#add-task').focus();
  });
  document.querySelector('#cancel-delete').addEventListener('click', () => document.querySelector('#delete-dialog').close());
  document.querySelector('#confirm-delete').addEventListener('click', async () => {
    try { await api('tasks/'+deleteId,'DELETE'); document.querySelector('#delete-dialog').close(); await refresh(); }
    catch(e) { document.querySelector('#delete-description').textContent=e.message; }
    document.querySelector('#add-task').focus();
  });
}

const profileForm = document.querySelector('#profile-form');
if (profileForm) {
  profileForm.addEventListener('submit', async event => {
    event.preventDefault();
    const error = document.querySelector('#profile-error');
    clearErrors(profileForm, error);
    const name = profileForm.elements.name.value.trim();
    const email = profileForm.elements.email.value.trim();
    const group = profileForm.elements.group.value.trim();
    if (name.length < 2 || name.length > 40) return fieldError(profileForm.elements.name, error, 'Имя должно содержать от 2 до 40 символов.');
    profileForm.elements.email.value = email;
    if (!email || !profileForm.elements.email.validity.valid || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fieldError(profileForm.elements.email, error, 'Укажи корректный email, например student@example.com.');
    if (group.length > 30) return fieldError(profileForm.elements.group, error, 'Название группы не должно превышать 30 символов.');
    try { profile=await api('me','PUT',{name,email,group}); renderProfile(); notify('Профиль сохранён.'); }
    catch(e) { error.textContent=e.message; }
  });
}

const today = document.querySelector('#today');
if (today) today.textContent = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
async function start() {
  await refresh();
  for(const id of ['task-subject','subject-filter']) {
    const field=document.getElementById(id);
    if(field) {
      field.replaceChildren(...subjectRows.map(s=>new Option(s.name,s.name)));
      if(id==='subject-filter') { field.prepend(new Option('Все предметы','all')); field.value='all'; }
    }
  }
  if(profileForm) {
  profileForm.elements.name.value = profile.name;
  profileForm.elements.email.value = profile.email;
  profileForm.elements.group.value = profile.group;
  }
  renderTasks();
}
document.querySelector('#logout').onclick=()=>{sessionStorage.removeItem('studyflow.token');location.href='auth.html';};
start().catch(e=>notify(e.message));
