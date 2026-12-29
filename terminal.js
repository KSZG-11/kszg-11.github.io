// A tiny, fixed vocabulary of site links. Input remains plain text in this tab.
(() => {
  'use strict';
  const box = document.getElementById('terminal');
  if (!box?.showModal) return;
  const input = box.querySelector('input');
  const log = box.querySelector('.console-out');
  const suggestions = box.querySelector('.console-suggest');
  const triggers = document.querySelectorAll('.console-open, .console-link');
  const life = document.body.classList.contains('life');
  const t = (zh, en) => (document.documentElement.lang === 'en' ? en : zh);
  const combo = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
  const commands = {
    about: ['个人简介', 'Profile'],
    papers: ['学术论文', 'Publications'],
    life: ['生活', 'Life'],
    lake: ['西湖四时', 'West Lake'],
    soccer: ['射门战术板', 'Soccer tactics'],
    camera: ['虚拟相机', 'Camera'],
    piano: ['弹奏钢琴', 'Piano'],
    guitar: ['吉他指法', 'Guitar'],
    pong: ['乒乓球对战', 'Table tennis'],
    timeline: ['成长时间轴', 'Milestones'],
    education: ['教育', 'Education'],
    projects: ['项目', 'Projects'],
    awards: ['荣誉', 'Honors'],
    contact: ['联系方式', 'Contact'],
    theme: ['切换外观', 'Toggle theme'],
    lang: ['切换语言', 'Switch language'],
    help: ['全部命令', 'All commands'],
    clear: ['清屏', 'Clear'],
    exit: ['退出', 'Exit'],
  };
  const interests = ['soccer', 'camera', 'piano', 'guitar', 'pong'];
  const routes = ['timeline', 'education', 'projects', 'awards', 'papers'];
  const aliases = {
    football: 'soccer',
    research: 'papers',
    home: 'about',
    tabletennis: 'pong',
    '?': 'help',
    ls: 'help',
    quit: 'exit',
    关于: 'about',
    论文: 'papers',
    生活: 'life',
    钢琴: 'piano',
    吉他: 'guitar',
    足球: 'soccer',
    乒乓球: 'pong',
    摄影: 'camera',
    相机: 'camera',
    西湖: 'lake',
    帮助: 'help',
    时间轴: 'timeline',
  };
  const history = [];
  let historyIndex = 0;
  function shortcut(key, description = false) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = key;
    b.title = t(...commands[key]);
    if (description) {
      const note = document.createElement('span');
      note.textContent = b.title;
      b.append(note);
    }
    b.addEventListener('click', () => run(key));
    return b;
  }
  function line(value, type = '') {
    const p = document.createElement('p');
    p.className = type;
    p.textContent = value;
    log.append(p);
    if (log.childElementCount > 42) log.firstElementChild.remove();
    return p;
  }
  function matches() {
    const q = input.value.trim().toLowerCase();
    return Object.keys(commands).filter((key) => key.startsWith(q) || commands[key][0].includes(q));
  }
  function suggest() {
    const options = matches().slice(0, 9);
    suggestions.replaceChildren(...(options.length ? options : ['help']).map((s) => shortcut(s)));
  }
  function init() {
    input.value = '';
    input.placeholder = t('输入命令或点选下方建议', 'Type a command');
    historyIndex = history.length;
    log.replaceChildren();
    line(t('你好，我是陈凯伟。', 'Hello, I’m Kaiwei Chen.'), 'welcome');
    line(
      t(
        '输入 help 查看所有命令，Tab 补全，↑ ↓ 翻阅历史。',
        'Try help for all commands. Tab completes a word. ↑ ↓ recall history.'
      )
    );
    suggest();
  }
  function navigate(hash, goLife) {
    box.close();
    if (life === goLife) {
      if (hash === 'lake') {
        document.querySelector('.lake-clock').click();
        return;
      }
      if (interests.includes(hash)) {
        document.dispatchEvent(new CustomEvent('choose-interest', { detail: hash }));
        requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView({ block: 'start' }));
        return;
      }
      location.hash = hash;
      document.getElementById(hash)?.scrollIntoView({ block: 'start' });
      return;
    }
    const url = new URL(goLife ? 'life.html' : 'index.html', location.href);
    const params = new URLSearchParams(location.search);
    for (const name of ['theme', 'weather', 'season'])
      if (params.has(name)) url.searchParams.set(name, params.get(name));
    url.searchParams.set('lang', t('zh', 'en'));
    url.hash = hash;
    location.assign(url);
  }
  function run(value) {
    const raw = value.trim().slice(0, 80);
    if (!raw) return;
    let key = raw.toLowerCase();
    if (Object.hasOwn(aliases, key)) key = aliases[key];
    if (history.at(-1) !== raw) history.push(raw);
    if (history.length > 48) history.shift();
    historyIndex = history.length;
    line('$ ' + raw, 'echo');
    input.value = '';
    if (key === 'exit') {
      box.close();
      return;
    }
    if (key === 'life' || interests.includes(key)) {
      navigate(key === 'life' ? 'top' : key, true);
      return;
    }
    if (key === 'lake' || routes.includes(key)) {
      navigate(key, false);
      return;
    }
    if (key === 'lang' || key === 'theme') {
      box.close();
      document.querySelector(key === 'lang' ? '.language' : '.appearance').click();
      return;
    }
    if (key === 'about') {
      line(
        t('陈凯伟 · 浙江大学控制科学与工程学院博士生', 'Kaiwei Chen · PhD student at Zhejiang University'),
        'welcome'
      );
      line(
        t(
          '方向包括计算机视觉、具身智能和 Physical AI。',
          'Computer vision, embodied intelligence and Physical AI.'
        )
      );
      const b = document.createElement('button');
      b.textContent = t('打开学术主页 →', 'Open research page →');
      b.onclick = () => navigate('top', false);
      log.append(b);
    } else if (key === 'contact') {
      const a = document.createElement('a');
      a.href = 'mailto:12632067@zju.edu.cn';
      a.textContent = '12632067@zju.edu.cn';
      log.append(a);
      const gh = document.createElement('a');
      gh.href = 'https://github.com/KSZG-11';
      gh.target = '_blank';
      gh.rel = 'noopener noreferrer';
      gh.textContent = 'GitHub ↗';
      log.append(gh);
    } else if (key === 'help') {
      const list = document.createElement('div');
      list.className = 'command-list';
      for (const k of Object.keys(commands)) list.append(shortcut(k, true));
      log.append(list);
      requestAnimationFrame(() => (log.scrollTop = list.offsetTop - 28));
    } else if (key === 'clear') log.replaceChildren();
    else
      line(
        t(
          '没有这个命令。输入 help 查看可用选项。',
          'Unknown command. Type help to see the available options.'
        )
      );
    input.focus({ preventScroll: true });
    suggest();
    log.scrollTop = log.scrollHeight;
  }
  function open() {
    if (document.querySelector('dialog[open]')) return;
    document.dispatchEvent(new Event('studio-interrupt'));
    init();
    box.showModal();
    input.focus();
  }
  for (const b of triggers) {
    b.hidden = false;
    b.title = t('个人终端', 'Terminal') + ' · ' + combo;
    b.addEventListener('click', open);
  }
  document.querySelectorAll('.key-combo').forEach((k) => (k.textContent = combo));
  box.querySelector('.console-close').onclick = () => box.close();
  box.addEventListener('click', (e) => {
    if (e.target !== box) return;
    const b = box.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) box.close();
  });
  box.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    run(input.value);
  });
  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.code !== 'KeyK') return;
    if (!box.open && document.querySelector('dialog[open]')) return;
    event.preventDefault();
    if (!event.repeat) box.open ? box.close() : open();
  });
  document.addEventListener('languagechange', () => {
    for (const b of triggers) b.title = t('个人终端', 'Terminal') + ' · ' + combo;
  });
  input.addEventListener('input', suggest);
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      historyIndex = Math.max(0, Math.min(history.length, historyIndex + (e.key === 'ArrowUp' ? -1 : 1)));
      input.value = history[historyIndex] || '';
      suggest();
    }
    if (e.key === 'Tab' && !e.shiftKey && input.value && matches()[0] && matches()[0] !== input.value) {
      e.preventDefault();
      input.value = matches()[0];
      suggest();
    }
  });
  if (location.hash === '#terminal') open();
  if (!life && location.hash === '#lake') document.querySelector('.lake-clock')?.click();
})();
