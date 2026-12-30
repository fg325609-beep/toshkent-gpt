// ============================================================
// Kod bo'limi: AI bajargan amallarni oddiy odam tilida ko'rsatish.
// [davom etyapti, bajarildi, nomi] — buyruq va kod emas, nima bo'layotgani.
// ============================================================

export const ACTION_TEXT = {
  system_info: ['Kompyuter tekshirilyapti', 'Kompyuter tekshirildi', 'Kompyuterni tekshirish'],
  list_apps: ['Ilovalar koʻrilyapti', 'Ilovalar koʻrildi', 'Ilovalarni koʻrish'],
  open_app: ['Ilova ochilyapti', 'Ilova ochildi', 'Ilovani ochish'],
  open_url: ['Sahifa ochilyapti', 'Sahifa ochildi', 'Sahifani ochish'],
  open_settings: ['Sozlamalar ochilyapti', 'Sozlamalar ochildi', 'Sozlamalarni ochish'],
  open_path: ['Ochilyapti', 'Ochildi', 'Ochish'],
  list_dir: ['Papka koʻrilyapti', 'Papka koʻrildi', 'Papkani koʻrish'],
  find_files: ['Fayllar qidirilyapti', 'Fayllar qidirildi', 'Fayllarni qidirish'],
  read_file: ['Fayl oʻqilyapti', 'Fayl oʻqildi', 'Faylni oʻqish'],
  write_file: ['Fayl yozilyapti', 'Fayl yozildi', 'Faylni yozish'],
  move_files: ['Fayllar joylanyapti', 'Fayllar joylandi', 'Fayllarni joylash'],
  delete_files: ['Savatga olinyapti', 'Savatga olindi', 'Savatga olish'],
  run_command: ['Kompyuterda bajarilyapti', 'Bajarildi', 'Kompyuterda bajarish'],
  run_js: ['Hisoblanyapti', 'Hisoblandi', 'Hisoblash'],
  device_info: ['Qurilma koʻrilyapti', 'Qurilma koʻrildi', 'Qurilmani koʻrish'],
  create_agent: ['Agent yaratilyapti', 'Agent yaratildi', 'Agent yaratish'],
  list_agents: ['Agentlar koʻrilyapti', 'Agentlar koʻrildi', 'Agentlarni koʻrish'],
  run_agent: ['Agent sinalyapti', 'Agent ishladi', 'Agentni sinash'],
  remove_agent: ['Agent oʻchirilyapti', 'Agent oʻchirildi', 'Agentni oʻchirish'],
  notify: ['Eslatma yuborilyapti', 'Eslatma yuborildi', 'Eslatma yuborish'],
  remember: ['Eslab qolinyapti', 'Eslab qolindi', 'Eslab qolish'],
  recall: ['Xotira koʻrilyapti', 'Xotira koʻrildi', 'Xotirani koʻrish'],
  forget: ['Xotiradan oʻchirilyapti', 'Xotiradan oʻchirildi', 'Xotiradan oʻchirish'],
  computer: ['Ekranda ishlayapman', 'Ekranda bajarildi', 'Ekranda ishlash'],
  clipboard: ['Matn olinyapti', 'Matn olindi', 'Matnni olish'],
  screen_effect: ['Ekran bezatilyapti', 'Ekran bezatildi', 'Ekranni bezatish'],
  web_search: ['Internetdan qidirilyapti', 'Internetdan qidirildi', 'Internetdan qidirish'],
  read_web: ['Sahifa oʻqilyapti', 'Sahifa oʻqildi', 'Sahifani oʻqish'],
  gmail_search: ['Pochta koʻrilyapti', 'Pochta koʻrildi', 'Pochtani koʻrish'],
  gmail_read: ['Xat oʻqilyapti', 'Xat oʻqildi', 'Xatni oʻqish'],
  gmail_send: ['Xat yuborilyapti', 'Xat yuborildi', 'Xat yuborish'],
  calendar_list: ['Kalendar koʻrilyapti', 'Kalendar koʻrildi', 'Kalendarni koʻrish'],
  calendar_create: ['Kalendarga yozilyapti', 'Kalendarga yozildi', 'Kalendarga yozish'],
  calendar_delete: ['Tadbir oʻchirilyapti', 'Tadbir oʻchirildi', 'Tadbirni oʻchirish'],
  drive_search: ['Google Drive koʻrilyapti', 'Google Drive koʻrildi', 'Google Drive’ni koʻrish'],
  drive_read: ['Hujjat oʻqilyapti', 'Hujjat oʻqildi', 'Hujjatni oʻqish'],
  notion_search: ['Notion koʻrilyapti', 'Notion koʻrildi', 'Notion’ni koʻrish'],
  notion_read: ['Notion sahifasi oʻqilyapti', 'Notion sahifasi oʻqildi', 'Notion sahifasini oʻqish'],
  notion_create_page: ['Notion’ga yozilyapti', 'Notion’ga yozildi', 'Notion’ga yozish'],
  analyze_data: ['Jadval tahlil qilinyapti', 'Jadval tahlil qilindi', 'Jadvalni tahlil qilish'],
};

export const SERVICE_LABEL = { gmail: 'Gmail', calendar: 'Google Calendar', drive: 'Google Drive', notion: 'Notion' };

const fmtWhen = (v) => {
  const s = String(v || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.split('-').reverse().join('.');
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}, soat ${m[4]}` : s;
};

/** Birovga boradigan yoki o'zgartiradigan amal: foydalanuvchi mazmunini ko'rib "Ha" deydi. null — tasdiq shart emas. */
export function confirmCard(name, a = {}) {
  const row = (k, v) => (v ? [`${k}: ${v}`] : []);
  switch (name) {
    case 'gmail_send':
      return { kind: 'confirm', title: 'Shu xat yuborilsinmi?', yes: 'Yuborish', warn: true, rows: [...row('Kimga', a.to), ...row('Nusxa', a.cc), ...row('Mavzu', a.subject)], body: String(a.body || '') };
    case 'calendar_create':
      return { kind: 'confirm', title: 'Kalendarga qoʻshilsinmi?', yes: 'Qoʻshish', rows: [...row('Nima', a.title), ...row('Qachon', [fmtWhen(a.start), fmtWhen(a.end)].filter(Boolean).join(' dan ') + (a.end ? ' gacha' : '')), ...row('Qayerda', a.place), ...row('Taklif boradi', a.guests)], body: String(a.notes || '') };
    case 'calendar_delete':
      return { kind: 'confirm', title: 'Kalendardan oʻchirilsinmi?', yes: 'Oʻchirish', warn: true, rows: row('Tadbir', a.title), body: '' };
    case 'notion_create_page':
      return { kind: 'confirm', title: 'Notion’da sahifa ochilsinmi?', yes: 'Ochish', rows: row('Nomi', a.title), body: String(a.content || '') };
    default:
      return null;
  }
}

const SCREEN_NOTE = { screenshot: 'ekranga qarayapman', zoom: 'yaqinroq qarayapman', left_click: 'bosyapman', right_click: 'bosyapman', middle_click: 'bosyapman', double_click: 'ochyapman', triple_click: 'belgilayapman', left_click_drag: 'suryapman', mouse_move: 'sichqoncha', scroll: 'pastga-tepaga suryapman', type: 'yozyapman', key: 'tugma', hold_key: 'tugma', wait: 'kutyapman' };

const FAIL_TEXT = { denied: 'ruxsat berilmadi', blocked: 'xavfsizlik uchun taqiqlangan', error: 'bajarilmadi', cancelled: 'toʻxtatildi' };

export function actionTitle(name, state) {
  const t = ACTION_TEXT[name] || ['Bajarilyapti', 'Bajarildi', 'Amal'];
  if (state === 'running') return t[0];
  if (state === 'ok') return t[1];
  return `${t[2]}: ${FAIL_TEXT[state] || 'toʻxtadi'}`;
}

/** Bu amallar faqat ko'radi — kompyuter ruxsat so'ramaydi. */
export const READ_ONLY = new Set(['system_info', 'list_apps', 'list_dir', 'find_files', 'list_agents', 'notify', 'device_info', 'run_js', 'screen_effect', 'web_search', 'read_web', 'gmail_search', 'gmail_read', 'gmail_send', 'calendar_list', 'calendar_create', 'calendar_delete', 'drive_search', 'drive_read', 'notion_search', 'notion_read', 'notion_create_page']);

const WEEKDAY_UZ = { mon: 'dushanba', tue: 'seshanba', wed: 'chorshanba', thu: 'payshanba', fri: 'juma', sat: 'shanba', sun: 'yakshanba' };

function scheduleText(s) {
  if (!s || typeof s !== 'object') return '';
  if (s.kind === 'daily') return `har kuni ${s.time || ''}`.trim();
  if (s.kind === 'weekly') return `har ${WEEKDAY_UZ[String(s.weekday || '').slice(0, 3)] || 'hafta'} ${s.time || ''}`.trim();
  if (s.kind === 'interval' || s.kind === 'hourly') return `har ${s.kind === 'hourly' ? 60 : s.minutes || 60} daqiqada`;
  if (s.kind === 'startup') return 'kompyuter yoqilganda';
  return '';
}

const base = (p) => String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || String(p || '');

export function argSummary(name, a = {}) {
  switch (name) {
    case 'run_command':
      return { note: a.explanation, code: a.command, badge: a.admin ? 'administrator' : '' };
    case 'run_js':
      return { note: a.explanation, code: a.code };
    case 'open_app':
      return { note: a.name };
    case 'open_url':
      return { note: a.url };
    case 'open_settings':
      return { note: a.page };
    case 'open_path':
    case 'list_dir':
    case 'read_file':
      return { note: base(a.path) };
    case 'write_file':
      return { note: base(a.path), code: typeof a.content === 'string' ? a.content.slice(0, 1500) : '' };
    case 'move_files':
    case 'delete_files':
      return { note: a.explanation };
    case 'find_files':
      return { note: [a.pattern, a.minSizeMB ? `${a.minSizeMB} MB dan katta` : '', a.root ? base(a.root) : ''].filter(Boolean).join(', ') };
    case 'create_agent':
      return { note: [a.name, scheduleText(a.schedule)].filter(Boolean).join(' — '), code: a.script };
    case 'remember':
      return { note: a.text };
    case 'recall':
      return { note: a.query };
    case 'analyze_data':
      return { note: base(a.path || a.file) };
    case 'computer':
      return { note: a.action === 'type' ? `yozyapman: «${String(a.text || '').replace(/\s+/g, ' ').slice(0, 60)}»` : a.action === 'key' ? `tugma: ${a.text}` : SCREEN_NOTE[a.action] || '' };
    case 'screen_effect':
      return { note: a.op === 'stop' ? 'toʻxtatish' : a.text || '' };
    case 'web_search':
    case 'gmail_search':
    case 'drive_search':
    case 'notion_search':
      return { note: a.query };
    case 'read_web': {
      let host = '';
      try {
        host = new URL(a.url).hostname.replace(/^www\./, '');
      } catch {}
      return { note: host };
    }
    case 'gmail_send':
      return { note: a.to };
    case 'calendar_create':
    case 'calendar_delete':
    case 'notion_create_page':
      return { note: a.title };
    case 'notify':
      return { note: a.body };
    case 'list_apps':
      return { note: a.query || '' };
    default:
      return {};
  }
}

export function resultSummary(name, r) {
  if (!r) return { text: '' };
  if (!r.ok) return { text: r.denied || r.cancelled ? '' : r.error || '' };
  const v = r.result || {};
  switch (name) {
    case 'system_info': {
      const disks = (v.disks || [])
        .slice(0, 2)
        .map((d) => `${d.mount === '/' ? 'diskda' : `${d.mount} diskda`} ${d.freeGB} GB boʻsh`)
        .join(', ');
      return {
        text: [v.model, v.memory && `xotira ${v.memory.usedPercent}% band`, disks].filter(Boolean).join(', '),
        output: [
          [v.model, v.osName, v.cpu?.model && `${v.cpu.model} (${v.cpu.cores} yadro)`, v.memory && `RAM ${v.memory.totalGB} GB`].filter(Boolean).join('\n'),
          v.topCpu?.length ? `Protsessorni band qilayotganlar: ${v.topCpu.slice(0, 5).map((p) => `${p.name} ${p.cpu}%`).join(', ')}` : '',
          v.topMemory?.length ? `Xotirani band qilayotganlar: ${v.topMemory.slice(0, 5).map((p) => `${p.name} ${p.memMB} MB`).join(', ')}` : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
      };
    }
    case 'screen_effect':
      return { text: v.running ? `${v.seconds >= 120 ? `${Math.round(v.seconds / 60)} daqiqa` : `${v.seconds} soniya`} turadi, ${v.stopKeys} bilan oʻchadi` : '' };
    case 'web_search':
      return { text: '', output: (v.sources || []).map((x) => `${x.title || ''}\n${x.url}`).join('\n\n') };
    case 'read_web':
      return { text: '', output: String(v.text || '').slice(0, 3000) };
    case 'gmail_search':
      return { text: `${v.count ?? 0} ta xat`, output: (v.messages || []).map((m) => `${m.unread ? '● ' : ''}${m.from}\n${m.subject}`).join('\n\n') };
    case 'gmail_read':
      return { text: v.subject || '', output: String(v.text || '').slice(0, 3000) };
    case 'calendar_list':
      return { text: `${(v.events || []).length} ta tadbir`, output: (v.events || []).map((e) => `${fmtWhen(e.start)}  ${e.title}`).join('\n') };
    case 'drive_search':
      return { text: `${(v.files || []).length} ta fayl`, output: (v.files || []).map((f) => f.name).join('\n') };
    case 'drive_read':
      return { text: v.name || '', output: String(v.text || '').slice(0, 3000) };
    case 'run_command':
      return { text: v.ok ? '' : 'xato bilan tugadi', output: v.output, warn: !v.ok };
    case 'run_js':
      return { text: '', output: typeof v === 'string' ? v.slice(0, 3000) : JSON.stringify(v, null, 2)?.slice(0, 3000) };
    case 'list_dir':
      return { text: `${v.total ?? (v.entries || []).length} ta narsa bor`, output: (v.entries || []).slice(0, 80).map((e) => `${e.name}${e.type === 'dir' ? '/' : ''}${e.size ? `  (${e.size})` : ''}`).join('\n') };
    case 'find_files':
      return { text: `${v.found ?? (v.results || []).length} ta topildi`, output: (v.results || []).slice(0, 80).map((x) => `${x.path}${x.size ? `  (${x.size})` : ''}`).join('\n') };
    case 'list_apps':
      return { text: v.query ? (v.best ? v.best : 'topilmadi') : `${v.total} ta ilova` };
    case 'read_file':
      return { text: v.size || '', output: v.text ? v.text.slice(0, 3000) : '' };
    case 'write_file':
      return { text: v.created ? 'yangi fayl' : 'yangilandi' };
    case 'move_files':
    case 'delete_files':
      return { text: `${v.done} ta fayl${v.failed?.length ? `, ${v.failed.length} tasi qoldi` : ''}`, output: (v.failed || []).map((f) => `${f.path}: ${f.error}`).join('\n'), warn: Boolean(v.failed?.length) };
    case 'create_agent':
      return { text: v.schedule || '' };
    case 'run_agent':
      return { text: v.exitCode ? 'xato bilan tugadi' : '', output: v.output, warn: Boolean(v.exitCode) };
    case 'list_agents':
      return { text: `${(v.agents || []).length} ta agent` };
    default:
      return { text: '' };
  }
}
