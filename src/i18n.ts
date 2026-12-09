export type Language='en'|'ru'|'uk';
const labels={
  projects:['Projects','Проекты','Проєкти'], preview:['Preview','Предпросмотр','Попередній перегляд'],
  templates:['Template library','Шаблоны','Шаблони'], importScript:['Import JavaScript','Импорт JavaScript','Імпорт JavaScript'],
  send:['Send to iPhone','На iPhone','На iPhone'], run:['Run','Запуск','Запуск'], stop:['Stop','Остановить','Зупинити'],
  commands:['Command palette','Палитра команд','Палітра команд'], compatibility:['API compatibility','Совместимость API','Сумісність API'],
  assistant:['Coding assistant','Помощник','Помічник'], notifications:['Notifications','Уведомления','Сповіщення'],
  settings:['Settings','Настройки','Налаштування'], newProject:['New project','Новый проект','Новий проєкт'],
  search:['Search project','Поиск по проекту','Пошук у проєкті'], runSettings:['Run settings','Настройки запуска','Налаштування запуску'],
  history:['File history','История файла','Історія файлу'], save:['Save','Сохранить','Зберегти'], exportScript:['Export JavaScript','Экспорт JavaScript','Експорт JavaScript'],
  format:['Format file','Форматировать файл','Форматувати файл'], find:['Find in file','Найти в файле','Знайти у файлі'],
  replace:['Replace in file','Заменить в файле','Замінити у файлі'],
  saved:['Saved locally','Сохранено локально','Збережено локально'], saving:['Saving changes','Сохраняю изменения','Зберігаю зміни'],
  autoOn:['Auto preview on','Автопросмотр включён','Автоперегляд увімкнено'], autoOff:['Auto preview off','Автопросмотр выключен','Автоперегляд вимкнено'],
  language:['Language','Язык','Мова'], appearance:['Appearance','Оформление','Оформлення'], accent:['Accent','Акцент','Акцент'],
  workspace:['Workspace','Рабочая область','Робоча область'], close:['Close','Закрыть','Закрити'],
  toggleProjects:['Toggle project panel','Панель проектов','Панель проєктів'], togglePreview:['Toggle preview panel','Панель предпросмотра','Панель попереднього перегляду'],
  openViews:['Open projects','Открытые проекты','Відкриті проєкти'], exportProject:['Export project','Экспорт проекта','Експорт проєкту'],
  importProject:['Import project','Импорт проекта','Імпорт проєкту'], newFile:['New file','Новый файл','Новий файл'],
  light:['Light','Светлая','Світла'], dark:['Dark','Тёмная','Темна'], oled:['OLED','OLED','OLED'],
  minimap:['Editor minimap','Мини-карта редактора','Мінікарта редактора'], reset:['Reset panel sizes','Сбросить размеры панелей','Скинути розміри панелей'],
  noResults:['No matches','Совпадений нет','Збігів немає'], enterCommand:['Find a command','Найти команду','Знайти команду'],
  enterSearch:['Search the active project','Поиск в текущем проекте','Пошук в активному проєкті'], noNotifications:['No notifications','Нет уведомлений','Немає сповіщень'],
  console:['Console','Консоль','Консоль'], problems:['Problems','Проблемы','Проблеми'], network:['Network','Сеть','Мережа'],
  cancel:['Cancel','Отмена','Скасувати'], create:['Create','Создать','Створити'], delete:['Delete','Удалить','Видалити'],
} as const;
export type Label=keyof typeof labels;
export type Translate=(key:Label)=>string;
export const translate=(language:Language):Translate=>key=>labels[key][language==='ru'?1:language==='uk'?2:0];
