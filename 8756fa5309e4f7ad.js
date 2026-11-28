try{globalThis.SmartRekEngine=/* SmartRek engine 20261128-fixes1: красные флаги, разбор по полям, числа. */
(function(){
"use strict";
/**
 * СмартРек — поиск красных флагов (тревожных признаков) в тексте приёма.
 *
 * Что исправлено по сравнению со сборкой 20261110-webspeech1:
 *  1. В JavaScript \w не знает кириллицу, поэтому «одышка в покое», «внезапная
 *     слабость», «температура без причины» не находились. Здесь используется \p{L}.
 *  2. «Боли в груди», «крови в мокроте» (другие падежи) теперь находятся.
 *  3. Отрицание ищется и ПЕРЕД словом («нет боли в груди»), и ПОСЛЕ («судорог не было»),
 *     но только в той же части предложения. Прежний код смотрел на 20 символов вперёд
 *     и из-за слов вроде «Не курит» в следующем предложении терял настоящий флаг.
 *  4. Вопросы врача («Была ли кровь в мокроте?») флагом не считаются.
 *  5. Цитата — предложение целиком, а для речи без знаков препинания — окно из слов
 *     вокруг находки, а не весь текст.
 *
 * Это подсказка для врача, а не диагноз.
 */

const L = "\\p{L}";
const START = "(?:^|[^\\p{L}\\d])"; // начало слова без lookbehind (Safari до 16.4 его не понимает); \b с кириллицей не работает

const re = (src) => new RegExp(src, "iu");

const SWEAT_WORD = `пот(?:ею|еет|еть|ела|ел|ели|ливост${L}*|н${L}*)`;

const RED_FLAGS = [
  {
    id: "weight",
    label: "Потеря веса",
    pattern: re(
      `${START}(?:похуд${L}*|худе(?:ю|ет|ть|ли)(?!${L})|(?:потер${L}*|снижени${L}*|сброс${L}*)\\s+(?:${L}+\\s+){0,2}(?:вес${L}*|массы тела))`
    ),
  },
  {
    id: "sweat",
    label: "Ночная потливость",
    pattern: re(
      `${START}ноч${L}*[^.!?\\n]{0,30}?${START}${SWEAT_WORD}|${START}${SWEAT_WORD}[^.!?\\n]{0,24}?${START}ноч${L}*`
    ),
  },
  {
    id: "fever",
    label: "Лихорадка без ясной причины",
    pattern: re(
      `${START}(?:лихорадк${L}*|субфебрил${L}*|температур${L}*\\s+без\\s+(?:видимой\\s+|ясной\\s+|явной\\s+)?причин${L}*)`
    ),
  },
  {
    id: "hemoptysis",
    label: "Кровохарканье",
    pattern: re(
      `${START}(?:кровохарк${L}*|кров${L}*\\s+(?:в|при|с)\\s+(?:мокрот${L}*|кашл${L}*)|харка${L}*\\s+кров${L}*|мокрот${L}*\\s+(?:с\\s+|(?:${L}+\\s+){0,2})кров${L}*)`
    ),
  },
  {
    id: "blood-stool",
    label: "Кровь в стуле",
    pattern: re(
      `${START}(?:кров${L}*\\s+(?:в|со?|на)\\s+(?:кал${L}*|стул${L}*)|(?:черн${L}*|дегтеобразн${L}*)\\s+(?:кал|стул)${L}*|мелен${L}*|стул${L}*\\s+(?:с\\s+|(?:${L}+\\s+){0,2})кров${L}*)`
    ),
  },
  {
    id: "blood-urine",
    label: "Кровь в моче",
    pattern: re(
      `${START}(?:кров${L}*\\s+(?:в|с)\\s+моч${L}*|гематур${L}*|моч${L}*\\s+(?:с\\s+кров${L}*|красн${L}*|цвета\\s+мясных|(?:${L}+\\s+){0,2}кров${L}*))`
    ),
  },
  {
    id: "neuro",
    label: "Очаговая неврология",
    pattern: re(
      `${START}(?:перекос${L}*\\s+лица|нарушени${L}*\\s+речи|невнятн${L}*\\s+реч${L}*|онемени${L}*\\s+(?:лица|руки|ноги|половин${L}*)|внезапн${L}*\\s+(?:слабост${L}*|онемени${L}*)|слабост${L}*\\s+в\\s+(?:правой\\s+|левой\\s+)?(?:руке|ноге))`
    ),
  },
  {
    id: "chest",
    label: "Боль в груди",
    pattern: re(
      `${START}(?:бол(?:ь|и|ью|ит|ят)(?!${L})[^.!?\\n]{0,14}?груд${L}*|давит\\s+(?:в|на)\\s+груд${L}*|жмет\\s+(?:в|за)\\s+груд${L}*|давящ${L}*\\s+бол${L}*\\s+за\\s+грудин${L}*)`
    ),
  },
  {
    id: "dyspnea",
    label: "Одышка в покое",
    pattern: re(
      `${START}(?:одышк${L}*\\s+(?:в\\s+покое|при\\s+минимальн${L}*|постоянн${L}*)|задыха${L}*|не\\s+хватает\\s+воздуха|тяжело\\s+дышать|нечем\\s+дышать)`
    ),
  },
  {
    id: "syncope",
    label: "Потеря сознания",
    pattern: re(
      `${START}(?:потер${L}*\\s+сознани${L}*|(?:теря${L}*|потеря${L}*|терял${L}*)\\s+сознани${L}*|обморок${L}*)`
    ),
  },
  {
    id: "seizure",
    label: "Судороги",
    pattern: re(`${START}(?:судорог${L}*|припадк${L}*|эпилептическ${L}*)`),
  },
];

/* ---------- отрицания ---------- */

const NEG_WORDS = new Set([
  "нет", "нету", "не", "без", "отрицает", "отрицаю", "отрицает.", "отсутствует",
  "отсутствуют", "исключает", "исключено",
]);
// «судорог не было», «боли нет», «обморока тоже нет»
const NEG_AFTER = new RegExp(
  `^[\\s,]*(?:(?:тоже|также|вообще|никогда|ранее)\\s+)?(?:нет|нету|отсутствует|отсутствуют|отрицает|отрицаю|не\\s+(?:было|бывает|бывало|отмечает${L}*|отмечал${L}*|наблюда${L}*|беспокоит|беспокоили|замечал${L}*|жалуется|жалуюсь))(?!${L})`,
  "iu"
);

function wordsBefore(s, n) {
  const m = s.match(new RegExp(`(?:${L}+[^${L}]*){0,${n}}$`, "u"));
  return (m ? m[0] : "").toLowerCase().match(new RegExp(`${L}+`, "gu")) || [];
}

// В длинной речи без знаков препинания «нет» из предыдущей фразы нельзя отличить от «нет»
// перед находкой («одышки в покое нет ночью потею»). Там смотрим только на слова
// «не / без / отрицает» вплотную к находке: лучше лишний флаг, чем пропущенный.
const LOOSE_NEG_WORDS = new Set(["не", "без", "отрицает", "отрицаю"]);

function isNegated(clause, start, end, loose = false) {
  // отрицание ПЕРЕД находкой: «нет боли в груди», «без судорог», «не было крови в моче»
  const before = wordsBefore(clause.slice(0, start), loose ? 2 : 3);
  const negs = loose ? LOOSE_NEG_WORDS : NEG_WORDS;
  if (before.some((w) => negs.has(w))) return true;
  // отрицание ПОСЛЕ находки: «судорог не было», «боли в груди нет»
  return NEG_AFTER.test(clause.slice(end));
}

/* ---------- сегментация ---------- */

function normalizeText(text) {
  // замены 1:1 по длине, чтобы позиции в исходном и нормализованном тексте совпадали
  return String(text || "")
    .replace(/\r\n?/g, "\n")
    .replace(/ё/g, "е")
    .replace(/Ё/g, "Е")
    .replace(/[\u2010-\u2015]/g, "-"); // «из‑за» с неразрывным дефисом
}

function splitSentences(text) {
  return text
    .replace(/([.!?])\s+/g, "$1\n")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const CLAUSE_SPLIT = /[,;]|\s+(?:но|однако|зато)\s+/iu;

function makeQuote(sentence, matchStartInSentence, matchEndInSentence, maxLen = 170) {
  const s = sentence.trim();
  if (s.length <= maxLen) return s;
  // длинная фраза (речь без знаков препинания): окно из слов вокруг находки
  const words = [...s.matchAll(/\S+/g)];
  let a = 0, b = words.length - 1;
  words.forEach((w, i) => {
    if (w.index <= matchStartInSentence) a = i;
    if (w.index < matchEndInSentence) b = i;
  });
  const from = Math.max(0, a - 8);
  const to = Math.min(words.length - 1, b + 8);
  const piece = s.slice(words[from].index, words[to].index + words[to][0].length);
  return (from > 0 ? "… " : "") + piece + (to < words.length - 1 ? " …" : "");
}

/**
 * @param {string} text  расшифровка, с метками «Врач:»/«Пациент:» или без них
 * @returns {{id:string,label:string,quote:string,speaker:"doctor"|"patient"|null}[]}
 */
/** Возвращает цитату с исходной буквой «ё», если она находится в исходном тексте. */
function restoreYo(quote, normalizedFull, originalFull) {
  const core = quote.replace(/^…\s*/, "").replace(/\s*…$/, "");
  const idx = normalizedFull.indexOf(core);
  if (idx < 0) return quote;
  const original = originalFull.slice(idx, idx + core.length);
  return quote.replace(core, original);
}

function detectRedFlags(text) {
  const original = String(text || "").replace(/\r\n?/g, "\n");
  const src = normalizeText(text);
  if (!src.trim()) return [];

  // реплики с метками, если они есть
  const turns = [];
  for (const line of src.replace(/(\S)\s+(?=(?:Врач|Пациент)\s*:)/giu, "$1\n").split(/\n+/)) {
    const m = line.match(/^(Врач|Пациент)\s*:\s*(.*)$/iu);
    if (m) turns.push({ speaker: /^в/i.test(m[1]) ? "doctor" : "patient", text: m[2] });
    else if (line.trim()) {
      if (turns.length) turns[turns.length - 1].text += " " + line.trim();
      else turns.push({ speaker: null, text: line.trim() });
    }
  }
  if (!turns.length) turns.push({ speaker: null, text: src });

  const found = [];
  for (const flag of RED_FLAGS) {
    let hit = null;
    outer: for (const turn of turns) {
      for (const sentence of splitSentences(turn.text)) {
        if (sentence.endsWith("?")) continue; // вопрос врача — не находка
        // части предложения: отрицание действует только внутри своей части
        let offset = 0;
        const parts = [];
        for (const piece of sentence.split(new RegExp(CLAUSE_SPLIT.source, "giu"))) {
          const idx = sentence.indexOf(piece, offset);
          parts.push({ text: piece, offset: idx });
          offset = idx + piece.length;
        }
        for (const part of parts) {
          const g = new RegExp(flag.pattern.source, "giu");
          let m;
          while ((m = g.exec(part.text))) {
            const loose = part.text.split(/\s+/).length > 25; // речь без знаков препинания
            const lead0 = m[0].length && /^[^\p{L}\d]/u.test(m[0]) ? 1 : 0;
            if (isNegated(part.text, m.index + lead0, m.index + m[0].length, loose)) continue;
            // шаблон может захватить один символ перед словом (замена lookbehind)
            const lead = m[0].length && /^[^\p{L}\d]/u.test(m[0]) ? 1 : 0;
            const abs = part.offset + m.index + lead;
            hit = {
              id: flag.id,
              label: flag.label,
              quote: restoreYo(makeQuote(sentence, abs, part.offset + m.index + m[0].length), src, original),
              speaker: turn.speaker,
            };
            break outer;
          }
        }
      }
    }
    if (hit) found.push(hit);
  }
  return found;
}
/**
 * Числа словами → цифры и разбор показателей (давление, пульс, температура и т.д.).
 * Браузерное распознавание речи часто пишет «сто сорок на девяносто» словами.
 */

const UNITS = { ноль:0, один:1, одна:1, одно:1, два:2, две:2, три:3, четыре:4, пять:5, шесть:6, семь:7, восемь:8, девять:9 };
const TEENS = { десять:10, одиннадцать:11, двенадцать:12, тринадцать:13, четырнадцать:14, пятнадцать:15, шестнадцать:16, семнадцать:17, восемнадцать:18, девятнадцать:19 };
const TENS = { двадцать:20, тридцать:30, сорок:40, пятьдесят:50, шестьдесят:60, семьдесят:70, восемьдесят:80, девяносто:90 };
const HUNDREDS = { сто:100, двести:200, триста:300, четыреста:400, пятьсот:500, шестьсот:600, семьсот:700, восемьсот:800, девятьсот:900 };

const kind = (w) =>
  w in HUNDREDS ? "h" : w in TENS ? "t" : w in TEENS ? "e" : w in UNITS ? "u" : null;
const val = (w) => HUNDREDS[w] ?? TENS[w] ?? TEENS[w] ?? UNITS[w];

// какие слова рядом показывают, что «N и M» — десятичная дробь («тридцать семь и четыре»)
const DECIMAL_CONTEXT = /температур|сахар|глюкоз|гемоглобин|холестерин|ттг|креатинин|мочевин/i;

/**
 * Заменяет числа, написанные словами, на цифры.
 * «сто сорок на девяносто» → «140 на 90», «тридцать семь и четыре» → «37,4».
 */
function numbersToDigits(text) {
  const parts = String(text).split(/(\s+)/); // пробелы сохраняем
  const out = [];
  let i = 0;
  const wordOf = (tok) => {
    const m = tok.match(/^([«"(]*)(\p{L}+)([.,;:!?»")]*)$/u);
    return m ? { pre: m[1], w: m[2].toLowerCase().replace(/ё/g, "е"), post: m[3] } : null;
  };

  while (i < parts.length) {
    const tok = parts[i];
    const info = wordOf(tok);
    if (!info || !kind(info.w)) { out.push(tok); i++; continue; }

    // собираем одно число: сотни? десятки? единицы?
    let total = 0, j = i, last = info, stage = 0; // 0 старт, 1 после сотен, 2 после десятков/teens, 3 после единиц
    let consumed = 0;
    while (j < parts.length) {
      const t = parts[j];
      if (/^\s+$/.test(t)) { j++; continue; }
      const w = wordOf(t);
      if (!w || !kind(w.w)) break;
      const k = kind(w.w);
      const ok =
        (k === "h" && stage === 0) ||
        (k === "t" && stage <= 1) ||
        (k === "e" && stage <= 1) ||
        (k === "u" && (stage === 1 || stage === 2 && TENS[last.w] !== undefined || stage === 0));
      if (!ok) break;
      total += val(w.w);
      stage = k === "h" ? 1 : k === "t" ? 2 : k === "e" ? 3 : 3;
      last = w;
      consumed = j;
      if (w.post) break; // знак препинания закрывает число
      j++;
    }
    let digits = String(total);
    let end = consumed;

    // десятичная дробь: «тридцать семь и четыре»
    const ctx = out.join("").slice(-60);
    const rest = parts.slice(end + 1, end + 6);
    if (rest.length >= 3 && /^\s+$/.test(rest[0]) && rest[1].toLowerCase() === "и" && /^\s+$/.test(rest[2])) {
      const nxt = wordOf(rest[3] || "");
      if (nxt && UNITS[nxt.w] !== undefined && UNITS[nxt.w] > 0 &&
          (DECIMAL_CONTEXT.test(ctx) || (total >= 35 && total <= 42))) {
        digits = `${total},${UNITS[nxt.w]}`;
        end = end + 4;
        last = nxt;
      }
    }
    out.push(`${info.pre}${digits}${last.post}`);
    i = end + 1;
  }
  return out.join("");
}

/* ---------- показатели ---------- */

const num = (s) => parseFloat(String(s).replace(",", "."));
const WORDS = "(?:\\p{L}+\\s+)";

/**
 * Ищет в тексте показатели. Это проверка ввода, а не интерпретация:
 * для каждого значения возвращается ok=false, если оно физически невозможно
 * (например, АД 300/20 или температура 48) — «проверьте значение».
 */
function extractVitals(text) {
  const t = numbersToDigits(String(text)).replace(/ё/g, "е");
  const v = {};

  let m = t.match(/(?:давлени\p{L}*|\bад\b)[^.!?\n]{0,20}?(\d{2,3})\s*(?:на|\/)\s*(\d{2,3})/iu)
       || t.match(/(?:^|[^\d])(\d{2,3})\s*(?:на|\/)\s*(\d{2,3})(?!\d)/u);
  if (m) {
    const sys = +m[1], dia = +m[2];
    v.bp = { sys, dia, text: `${sys}/${dia}`, ok: sys >= 70 && sys <= 260 && dia >= 40 && dia <= 160 && sys > dia };
  }
  m = t.match(new RegExp(`пульс\\p{L}*\\s*${WORDS}{0,2}(\\d{2,3})`, "iu"));
  if (m) { const x = +m[1]; v.pulse = { value: x, text: `${x} уд/мин`, ok: x >= 30 && x <= 220 }; }

  m = t.match(new RegExp(`температур\\p{L}*\\s*${WORDS}{0,3}?(\\d{2}(?:[.,]\\d)?)`, "iu"));
  if (m) { const x = num(m[1]); v.temp = { value: x, text: `${String(x).replace(".", ",")} °C`, ok: x >= 34 && x <= 42 }; }

  m = t.match(new RegExp(`сатурац\\p{L}*\\s*${WORDS}{0,2}(\\d{2,3})`, "iu"));
  if (m) { const x = +m[1]; v.spo2 = { value: x, text: `${x} %`, ok: x >= 50 && x <= 100 }; }

  m = t.match(new RegExp(`(?:сахар|глюкоз\\p{L}*)\\s*${WORDS}{0,4}?(\\d{1,2}(?:[.,]\\d)?)`, "iu"));
  if (m) { const x = num(m[1]); v.glucose = { value: x, text: `${String(x).replace(".", ",")} ммоль/л`, ok: x >= 1 && x <= 40 }; }

  const h = t.match(/рост\s*(\d{3})/iu);
  const w = t.match(/(?:^|[^\p{L}])вес\s*(\d{2,3})/iu);
  if (h) v.height = { value: +h[1], text: `${h[1]} см`, ok: +h[1] >= 100 && +h[1] <= 230 };
  if (w) v.weight = { value: +w[1], text: `${w[1]} кг`, ok: +w[1] >= 20 && +w[1] <= 350 };
  if (v.height && v.weight && v.height.ok && v.weight.ok) {
    const bmi = v.weight.value / Math.pow(v.height.value / 100, 2);
    v.bmi = { value: Math.round(bmi * 10) / 10, text: `ИМТ ${bmi.toFixed(1).replace(".", ",")}`, ok: true };
  }
  return v;
}

/**
 * Разбор расшифровки приёма по полям шаблона.
 *
 * Что исправлено по сравнению со сборкой 20261110-webspeech1:
 *  - речь без знаков препинания и без меток больше не попадает целиком в каждое поле
 *    (берётся окно из слов вокруг ключевого слова);
 *  - одна фраза попадает в ОДНО самое подходящее поле (+ в «Жалобы», если это слова пациента),
 *    а не в 2–3 поля сразу;
 *  - числа словами переводятся в цифры («сто сорок на девяносто» → «140 на 90»);
 *  - реплики без метки внутри диалога присоединяются к предыдущей, а не теряются;
 *  - показатели (АД, пульс, температура, сатурация, сахар, ИМТ) собираются отдельно
 *    и проверяются на физическую возможность.
 *
 * @param {string} transcript
 * @param {string} visitType      id типа приёма: "primary" | "followup" | "checkup"
 * @param {Record<string, any[]>} TEMPLATES  шаблоны из вашего проекта
 */

const FIELD_KEYWORDS = {
  complaints: ["кашел", "мокрот", "пот", "похуд", "худе", "голов", "головокруж", "слабост", "сердц", "колот", "пришел", "профосмотр", "беспокоит", "болит", "боль", "жалоб", "жажд", "сухость во рту"],
  cough: ["кашел", "мокрот", "сух", "влажн"],
  temperature: ["температур", "лихорад", "субфебр"],
  auscultation: ["дыхани", "хрип", "сатурац", "легк", "тоны сердца"],
  history: ["дней", "недел", "месяц", "началось", "появил", "сначала", "вчера"],
  life: ["аллерг", "давлен", "хронич", "пачк", "кури", "курю", "алкогол", "операци", "наследствен"],
  status: ["пульс", "живот", "ритм", "отек", "отеки", "тоны", "ад ", "давление сегодня", "кожа", "лимфоузл"],
  diagnosis: ["предварительн", "диагноз", "бронхит", "подозр"],
  exams: ["рентген", "анализ", "экг", "обследова", "узи", "кт ", "мрт", "гемоглобин", "консультаци"],
  plan: ["обильн", "питье", "контрол", "схем", "продолжа", "рекоменд", "назнач", "принимать", "препарат", "ограничива"],
  follow: ["явк", "через ", "повторн", "приходите", "контрольн"],
  dynamics: ["реже", "стал", "раньше", "сниз", "лучше", "хуже", "прошл"],
  advice: ["соль", "дневник", "явк", "диет", "режим", "нагрузк"],
  exam: ["легк", "живот", "пульс", "хрип", "ад ", "осмотр"],
  findings: ["отклонен", "патолог", "изменени"],
  conclusion: ["годен", "заключен", "ограничен"],
};

const WINDOW_BEFORE = 3;
const WINDOW_AFTER = 7;
const WINDOW_MAX = 16; // слов в одном окне
const MAX_PER_FIELD = 5;

/* ---------- реплики и фразы ---------- */

function parseTurns(text) {
  const withBreaks = text.replace(/(\S)\s+(?=(?:Врач|Пациент)\s*:)/giu, "$1\n");
  const turns = [];
  for (const line of withBreaks.split(/\n+/)) {
    const m = line.match(/^(Врач|Пациент)\s*:\s*(.*)$/iu);
    if (m) turns.push({ speaker: /^в/i.test(m[1]) ? "doctor" : "patient", text: m[2].trim() });
    else if (line.trim() && turns.length) turns[turns.length - 1].text += " " + line.trim(); // продолжение реплики
    else if (line.trim()) turns.push({ speaker: null, text: line.trim() });
  }
  return turns.filter((t) => t.text);
}

function splitClauses(text) {
  return text
    .replace(/([.!?])\s+/g, "$1\n")
    .split("\n")
    .filter((s) => !s.trim().endsWith("?")) // вопросы врача («Курите?») в поля не попадают
    .flatMap((s) => s.split(/,\s+/))
    .map((s) => s.replace(/[.,!?…]+$/g, "").trim())
    .filter((s) => s.length >= 6);
}

const wordCount = (s) => (s.match(/\S+/g) || []).length;
// десятичная запятая («37,4») и точка («37.4») знаками препинания не считаются
const looksUnpunctuated = (s) => wordCount(s) > 25 && !/[.!?](?=\s|$)|,\s/.test(s);

/** Для длинной речи без знаков препинания: окна из слов вокруг ключевых слов. */
function kwicClauses(text, keywords) {
  const words = text.split(/\s+/).filter(Boolean);
  const low = words.map((w) => w.toLowerCase().replace(/ё/g, "е"));
  const marks = [];
  low.forEach((w, i) => {
    if (keywords.some((k) => !k.includes(" ") && w.includes(k.trim()))) marks.push(i);
  });
  // склеиваем пересекающиеся окна
  const windows = [];
  for (const i of marks) {
    const a = Math.max(0, i - WINDOW_BEFORE), b = Math.min(words.length - 1, i + WINDOW_AFTER);
    const last = windows[windows.length - 1];
    if (last && a <= last[1] && Math.max(last[1], b) - last[0] + 1 <= WINDOW_MAX) last[1] = Math.max(last[1], b);
    else windows.push(last && a <= last[1] ? [last[1] + 1, Math.max(b, last[1] + 1)] : [a, b]);
  }
  return windows.map(([a, b]) => words.slice(a, b + 1).join(" "));
}

/* ---------- основной разбор ---------- */

function parseTranscript(transcript, visitType, TEMPLATES) {
  const template = TEMPLATES[visitType] || [];
  const fields = Object.fromEntries(template.map((f) => [f.id, ""]));
  const fieldQuotes = {};

  const prepared = numbersToDigits(String(transcript || "").replace(/\r\n?/g, "\n"));
  const turns = parseTurns(prepared);
  const usedSpeakerMarks = turns.some((t) => t.speaker);

  const buckets = Object.fromEntries(template.map((f) => [f.id, []]));
  const seen = new Set();

  const roleOk = (f, speaker) => !speaker || f.id === "life" || !f.from || f.from === speaker;
  const hits = (clauseLow, f) => (FIELD_KEYWORDS[f.id] || []).filter((k) => clauseLow.includes(k)).length;

  const place = (clause, speaker, onlyFields = null) => {
    const low = clause.toLowerCase().replace(/ё/g, "е");
    const key = low.replace(/\s+/g, " ");
    if (seen.has(key)) return;
    let best = null, bestScore = 0;
    for (const f of template) {
      if (onlyFields && !onlyFields.includes(f.id)) continue;
      if (!roleOk(f, speaker)) continue;
      if (f.id === "status" && /не повыш|аллерги/.test(low)) continue;
      const s = hits(low, f);
      if (s > bestScore) { best = f; bestScore = s; }
    }
    if (!best) return;
    seen.add(key);
    if (buckets[best.id].length < MAX_PER_FIELD) buckets[best.id].push(clause);
    // слова пациента относятся и к другим «пациентским» полям (жалобы, характер кашля, анамнез):
    // кладём туда же, но не больше чем в два дополнительных поля
    if (speaker !== "doctor" && best.from === "patient") {
      const extras = template
        .filter((f) => f.from === "patient" && f.id !== best.id && hits(low, f) > 0)
        .sort((a, b) => hits(low, b) - hits(low, a))
        .slice(0, 2);
      for (const f of extras) if (buckets[f.id].length < MAX_PER_FIELD) buckets[f.id].push(clause);
    }
  };

  for (const turn of turns) {
    if (looksUnpunctuated(turn.text)) {
      // речь без знаков: для каждого поля берём окна вокруг его ключевых слов
      for (const f of template) {
        if (!roleOk(f, turn.speaker)) continue;
        for (const piece of kwicClauses(turn.text, FIELD_KEYWORDS[f.id] || [])) {
          const key = f.id + "|" + piece.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          if (buckets[f.id].length < MAX_PER_FIELD) buckets[f.id].push(piece);
        }
      }
    } else {
      for (const clause of splitClauses(turn.text)) place(clause, turn.speaker);
    }
  }

  for (const f of template) {
    const text = buckets[f.id].join(", ");
    if (text) { fields[f.id] = text; fieldQuotes[f.id] = text; }
  }

  const redFlags = detectRedFlags(prepared);
  return {
    fields,
    fieldQuotes,
    redFlags,
    vitals: extractVitals(prepared),
    patientMemo: buildPatientMemo(fields, redFlags),
    usedSpeakerMarks,
  };
}

/* ---------- памятка пациенту (логика прежняя) ---------- */

const uniq = (...xs) => {
  const parts = xs.flatMap((x) => (x ? x.split(", ") : [])).map((s) => s.trim()).filter(Boolean);
  return parts.filter((p, i) => parts.indexOf(p) === i).join(", ");
};

function buildPatientMemo(f, flags) {
  const r = [];
  const a = uniq(f.complaints, f.dynamics);
  if (a) r.push(`Что обсудили: ${a}`);
  const b = uniq(f.plan, f.advice, f.exams);
  if (b) r.push(`Что сделать: ${b}`);
  if (f.follow) r.push(`Когда прийти: ${f.follow}`);
  if (f.conclusion) r.push(`Заключение врача: ${f.conclusion}`);
  if (flags.length) {
    r.push(`На приёме прозвучало: ${flags.map((x) => x.label.toLowerCase()).join(", ")}. Если это усилится, прийти раньше назначенного срока.`);
  }
  return r.length ? [...r, "Текст собрал врач из разговора. Это не назначение программы."].join("\n") : "";
}

/**
 * Безопасное применение результата разбора: ручные правки врача не затираются.
 * @param {Record<string,string>} current  поля сейчас
 * @param {Record<string,string>} parsed   поля из parseTranscript
 * @param {Set<string>|string[]}  touched  id полей, которые врач правил руками
 */
function mergeParsedFields(current, parsed, touched = []) {
  const t = new Set(touched);
  const out = { ...current };
  for (const [id, value] of Object.entries(parsed)) {
    if (t.has(id) && (current[id] || "").trim()) continue; // не трогаем ручную правку
    if (value && value.trim()) out[id] = value;            // пустым результатом не стираем
    else if (!(current[id] || "").trim()) out[id] = value;
  }
  return out;
}

/* ---------- склейка с исходным приложением ---------- */

// Каждая итоговая фраза распознавания речи — это пауза; ставим точку на её конце.
function joinSpeech(prev, next) {
  const n = String(next || "").trim();
  const p = String(prev || "").trim();
  if (!n) return p;
  const cap = n.charAt(0).toUpperCase() + n.slice(1);
  if (!p) return cap;
  if (/[:]\s*$/.test(p)) return p + " " + cap; // после метки «Врач:» точку не ставим
  return p.replace(/[.!?…]?\s*$/, ". ") + cap;
}

function vitalsLine(v) {
  const parts = [];
  const add = (label, x) => { if (x) parts.push(label + " " + x.text + (x.ok === false ? " (проверьте значение)" : "")); };
  add("АД", v.bp); add("пульс", v.pulse); add("t", v.temp); add("SpO2", v.spo2);
  add("сахар", v.glucose); add("рост", v.height); add("вес", v.weight);
  if (v.bmi) parts.push(v.bmi.text);
  return parts.join(", ");
}

// parseTranscript + показатели (давление, пульс и т.д.) в поле «Объективный статус / Осмотр»
function parse(transcript, visitType, TEMPLATES) {
  const r = parseTranscript(transcript, visitType, TEMPLATES);
  const line = vitalsLine(r.vitals || {});
  if (line) {
    const target = (TEMPLATES[visitType] || []).find((f) => f.id === "status" || f.id === "exam");
    if (target) {
      const old = (r.fields[target.id] || "").trim();
      r.fields[target.id] = old ? line + ". " + old : line;
      r.fieldQuotes[target.id] = r.fields[target.id];
    }
  }
  return r;
}

const hasText = (x) => typeof x === "string" && x.trim().length > 0;

// Применение нового разбора: пустой результат не стирает записи врача;
// если в заполненных полях текст отличается — спрашиваем.
function mergeWithConfirm(current, parsed, ask) {
  const cur = current || {};
  const out = { ...parsed };
  const conflicts = [];
  for (const id of Object.keys(cur)) {
    if (!hasText(cur[id])) continue;
    if (!hasText(parsed[id])) { out[id] = cur[id]; continue; }
    if (cur[id].trim() !== parsed[id].trim()) conflicts.push(id);
  }
  if (conflicts.length) {
    const ok = typeof ask === "function"
      ? ask(conflicts.length)
      : (typeof window !== "undefined" && typeof window.confirm === "function"
          ? window.confirm("В заполненных полях (" + conflicts.length + ") текст отличается от нового разбора.\nОК — заменить результатом разбора.\nОтмена — оставить мои записи.")
          : true);
    if (!ok) for (const id of conflicts) out[id] = cur[id];
  }
  return out;
}

function hasContent(visit) {
  if (!visit) return false;
  if (hasText(visit.transcript)) return true;
  return Object.values(visit.fields || {}).some(hasText);
}

return { version: "20261128-fixes1", parse, detectRedFlags, parseTranscript, extractVitals, numbersToDigits, joinSpeech, mergeWithConfirm, hasContent };
})()}catch(_){console.warn("SmartRekEngine load failed",_)}
(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,86270,e=>{"use strict";e.s(["default",()=>R],86270);var t=e.i(43476),r=e.i(71645),n=e.i(18566),i=e.i(22016),a=e.i(71737);let l=[{id:"cough",title:"Кашель, 5 дней",visitType:"primary",patientName:"Петров И.А.",patientAge:"42",transcript:"Врач: Что вас беспокоит?\nПациент: Кашель уже пять дней, сначала сухой, вчера появилась мокрота светлая. Температура вечером 37.4. Одышки в покое нет. Ночью сильно потею последнюю неделю, и за месяц похудел на четыре килограмма без диеты.\nВрач: Курите?\nПациент: Пачку в день, лет пятнадцать.\nВрач: Аллергии нет, давление не повышалось. В лёгких дыхание жёстковатое, хрипов нет. Сатурация 98. Предварительно — острый бронхит, но из‑за потери веса и ночной потливости нужен рентген органов грудной клетки. Обильное питьё, контроль температуры, явка с снимком через три дня."},{id:"htn",title:"Повторный, давление",visitType:"followup",patientAge:"61",patientName:"Сидорова Н.В.",transcript:"Врач: Как себя чувствуете после прошлого приёма?\nПациент: Головные боли стали реже. Давление утром 138 на 86, раньше было 160. Головокружения нет, слабости нет.\nВрач: Давление сегодня 140 на 88, пульс 72, ритм правильный. Тоны сердца приглушены. Отёков нет. Продолжаем ту же схему, соль ограничиваем, дневник давления, явка через месяц."},{id:"checkup",title:"Профосмотр",visitType:"checkup",patientName:"Козлов А.П.",patientAge:"35",transcript:"Врач: Есть жалобы?\nПациент: Нет, пришёл на профосмотр с работы. Иногда после кофе сердце колотится, быстро проходит.\nВрач: Лёгкие без хрипов, живот мягкий, АД 128 на 82, пульс 76. Отклонений по осмотру нет. Рекомендую общий анализ крови и ЭКГ, заключение — годен к работе без ограничений, кардиология планово при сохранении перебоев."}];function s(){let e=arguments.length>0&&void 0!==arguments[0]?arguments[0]:"undefined"!=typeof navigator?navigator.userAgent:"";return/YaBrowser|YaSearchBrowser|YaApp_|YaMobileBrowser/i.test(e)}function o(e){let t=null!=e?e:navigator.userAgent,r=s(t),n=function(){let e=arguments.length>0&&void 0!==arguments[0]?arguments[0]:"undefined"!=typeof navigator?navigator.userAgent:"";return/Android/i.test(e)}(t),i=function(){let e=arguments.length>0&&void 0!==arguments[0]?arguments[0]:"undefined"!=typeof navigator?navigator.userAgent:"";return/iPhone|iPad|iPod/i.test(e)||/Macintosh/i.test(e)&&"undefined"!=typeof navigator&&navigator.maxTouchPoints>1}(t),a=!!navigator.mediaDevices,l=!!(window.SpeechRecognition||window.webkitSpeechRecognition),o=!(!l||function(){let e=arguments.length>0&&void 0!==arguments[0]?arguments[0]:"undefined"!=typeof navigator?navigator.userAgent:"";return s(e)||/Brave/i.test(e)||/SamsungBrowser/i.test(e)||/OPR\/|Opera/i.test(e)||/Vivaldi/i.test(e)||/MiuiBrowser|HuaweiBrowser|HeyTapBrowser|UCBrowser|Puffin/i.test(e)}(t))&&!!(/Edg\//i.test(t)||/Chrome\//i.test(t)||/Chromium\//i.test(t)||/CriOS\//i.test(t)||/Safari\//i.test(t)&&!/Chrome\//i.test(t)&&!/Chromium\//i.test(t));return{secureContext:window.isSecureContext,mediaDevices:a,getUserMedia:!!(a&&"function"==typeof navigator.mediaDevices.getUserMedia),mediaRecorder:"undefined"!=typeof MediaRecorder,speechRecognition:l,speechRecognitionReliable:o,yandex:r,android:n,ios:i,browserLabel:function(){let e=arguments.length>0&&void 0!==arguments[0]?arguments[0]:"undefined"!=typeof navigator?navigator.userAgent:"";return s(e)?"Яндекс.Браузер":/SamsungBrowser/i.test(e)?"Samsung Internet":/OPR\/|Opera/i.test(e)?"Opera":/Edg\//i.test(e)?"Edge":/Firefox\//i.test(e)?"Firefox":!/Safari\//i.test(e)||/Chrome\//i.test(e)||/Chromium\//i.test(e)||/CriOS\//i.test(e)?/Chrome\//i.test(e)||/Chromium\//i.test(e)||/CriOS\//i.test(e)?"Chrome":"этот браузер":"Safari"}(t)}}function c(e,t){return t?"Живое распознавание речи недоступно. Микрофон пишет звук — после «Стоп» попробуем серверную расшифровку. Или демо / вставка. Надёжнее Chrome.":"Микрофон открыт, но этот браузер не пишет речь в текст. После «Стоп» — демо или вставка. Надёжнее Chrome / Safari."}let u=[{id:"weight",label:"Потеря веса",pattern:/похуд|худе(ет|ю|л)|снижение веса|потер[яи].{0,16}вес/i},{id:"sweat",label:"Ночная потливость",pattern:/ноч(н\w*|ью).{0,30}пот|поте(ю|ет|л).{0,24}ноч/i},{id:"fever",label:"Лихорадка без ясной причины",pattern:/лихорадк|температур\w* без/i},{id:"hemoptysis",label:"Кровохарканье",pattern:/кровохарк|кровь.{0,10}мокрот|кровь.{0,8}кашл/i},{id:"blood-stool",label:"Кровь в стуле",pattern:/кровь.{0,10}стул|чёрный стул|мелен/i},{id:"blood-urine",label:"Кровь в моче",pattern:/кровь.{0,8}моч|гематур/i},{id:"neuro",label:"Очаговая неврология",pattern:/перекос лица|нарушение речи|внезапн\w* слабость/i},{id:"chest",label:"Боль в груди",pattern:/боль.{0,10}груд|давит в груд/i},{id:"dyspnea",label:"Одышка в покое",pattern:/одышк\w* в покое|задыха/i},{id:"syncope",label:"Потеря сознания",pattern:/потер[яи] сознания|обморок/i},{id:"seizure",label:"Судороги",pattern:/судорог/i}];var d=e.i(98457);let m={complaints:["кашель","мокрот","пот","похуд","худе","голов","головокруж","слабост","сердц","колот","пришёл","профосмотр"],cough:["кашель","мокрот","сух"],temperature:["температур","37","38","лихорад"],auscultation:["дыхани","хрип","сатурац","лёгк"],history:["дней"],life:["аллерг","давлен","хронич","пачк","кури"],status:["дыхани","хрип","сатурац","тоны","отёк","пульс","живот","ритм","давлен"],diagnosis:["предварительн","бронхит","диагноз"],exams:["рентген","анализ","экг","обследова"],plan:["пить","контрол","схем","продолжа","рекоменд"],follow:["явк","через"],dynamics:["реже","стал","раньше","сниз"],advice:["соль","дневник","явк"],exam:["лёгк","живот","пульс","хрип","ад "],findings:["отклонен"],conclusion:["годен","заключен","ограничен"]};function p(e){return e.replace(/\r\n?/g,"\n").replace(RegExp("(?<=\\S)\\s+(?=(?:Врач|Пациент)\\s*:)","gi"),"\n").trim()}function f(e){return e.split(RegExp("(?<=[.!?])\\s+")).flatMap(e=>e.split(/,\s+/)).map(e=>e.replace(/[.,!?…]+$/g,"").trim()).filter(e=>e.length>=8)}function h(e,t){try{var E=globalThis.SmartRekEngine;if(E&&E.parse){var r=E.parse(e,t,d.TEMPLATES);if(r&&r.fields)return r}}catch(_){console.warn("SmartRekEngine failed, legacy parser used",_)}return h_legacy(e,t)}function h_legacy(e,t){let r=(0,d.emptyFields)(t),n={},i=function(e){let t=[];for(let r of p(e).split(/\n+/)){let e=r.match(/^(Врач|Пациент)\s*:\s*(.*)$/i);if(!e)continue;let n=e[1].toLowerCase().startsWith("врач")?"doctor":"patient",i=e[2].trim();i&&t.push({speaker:n,text:i})}return t}(e);for(let l of d.TEMPLATES[t]){var a;let t=null!=(a=m[l.id])?a:[],s=(function(e,t,r,n){return t.length?t.filter(e=>"life"===r||e.speaker===n).flatMap(e=>f(e.text)):f(e.replace(/\n+/g,". "))})(e,i,l.id,l.from).filter(e=>{let r=e.toLowerCase();return!("status"===l.id&&/не повыш|аллерги/.test(r))&&t.some(e=>r.includes(e))}).slice(0,5);if(!s.length)continue;let o=s.join(", ");r[l.id]=o,n[l.id]=o}let l=function(e){if(!e.trim())return[];let t=[];for(let r of u){let n=e.match(r.pattern);if(!n||void 0===n.index)continue;let i=n.index,a=e.slice(i,i+n[0].length+20).toLowerCase();if(/нет|не\s/.test(a.slice(n[0].length)))continue;let l=Math.max(e.lastIndexOf(".",i),e.lastIndexOf("\n",i)),s=Math.min(...[".","!","?","\n"].map(t=>e.indexOf(t,i+n[0].length)).filter(e=>e>=0),e.length),o=e.slice(l+1,s).trim();t.push({id:r.id,label:r.label,quote:o})}return t}(e);return{fields:r,fieldQuotes:n,redFlags:l,patientMemo:function(e,t){let r=[],n=x(e.complaints,e.dynamics);n&&r.push("Что обсудили: ".concat(n));let i=x(e.plan,e.advice,e.exams);if(i&&r.push("Что сделать: ".concat(i)),e.follow&&r.push("Когда прийти: ".concat(e.follow)),e.conclusion&&r.push("Заключение врача: ".concat(e.conclusion)),t.length){let e=t.map(e=>e.label.toLowerCase()).join(", ");r.push("На приёме прозвучало: ".concat(e,". Если это усилится, прийти раньше назначенного срока."))}return r.length?(r.push("Текст собрал врач из разговора. Это не назначение программы."),r.join("\n")):""}(r,l),usedSpeakerMarks:i.length>0}}function x(){for(var e=arguments.length,t=Array(e),r=0;r<e;r++)t[r]=arguments[r];let n=t.flatMap(e=>e?e.split(", "):[]).map(e=>e.trim()).filter(Boolean);return n.filter((e,t)=>n.findIndex(t=>t===e)===t).join(", ")}var g=e.i(47167);function b(){var e;let t=null==(e=g.default.env.NEXT_PUBLIC_TRANSCRIBE_URL)?void 0:e.trim();return t?t.replace(/\/$/,""):null}async function v(e){let t=arguments.length>1&&void 0!==arguments[1]?arguments[1]:"ru",r=b();if(!r)throw Error("transcription_unavailable");let n=new FormData,i=e.type||"audio/webm",a=i.includes("mp4")?"mp4":i.includes("ogg")?"ogg":"webm";n.append("file",e,"visit.".concat(a)),n.append("language",t);let l=await fetch(r,{method:"POST",body:n});if(!l.ok)throw Error("transcribe_http_".concat(l.status));return((await l.json()).text||"").trim()}async function w(e){var t;let r=arguments.length>1&&void 0!==arguments[1]?arguments[1]:{},n=r.language||"ru";if(!b())throw Error("transcription_unavailable");null==(t=r.onProgress)||t.call(r,{phase:"cloud",detail:"server"});let i=await v(e,n);if(!i)throw Error("empty_transcript");return{text:i,source:"cloud"}}function j(e){let{open:r,onClose:n,micHint:i,yandex:a=!1}=e;return r?(0,t.jsx)("div",{className:"fixed inset-0 z-40 flex items-center justify-center bg-[#12202a]/45 px-3",role:"dialog","aria-modal":"true","aria-labelledby":"dictate-help-title",onClick:n,children:(0,t.jsxs)("div",{className:"max-h-[min(85dvh,720px)] w-full max-w-[380px] overflow-y-auto rounded-[24px] bg-white p-5 shadow-[0_20px_50px_rgba(18,56,72,0.28)]",onClick:e=>e.stopPropagation(),children:[(0,t.jsx)("p",{id:"dictate-help-title",className:"text-lg font-semibold text-ink",children:"Как диктовать приём"}),(0,t.jsxs)("ol",{className:"mt-3 list-decimal space-y-2.5 pl-4 text-sm leading-snug text-ink",children:[(0,t.jsx)("li",{children:"Нажмите «Слушать приём» и разрешите микрофон, если браузер спросит."}),(0,t.jsx)("li",{children:"Говорите с пациентом как обычно. Метки «Врач:» и «Пациент:» не нужны — непрерывная речь подходит."}),(0,t.jsx)("li",{children:"Называйте по делу жалобы, осмотр, диагноз, обследования, рекомендации и явку: по этим словам шаблон заполняет поля карты."}),(0,t.jsx)("li",{children:"Когда диалог закончен — нажмите «Стоп». Тогда текст разложится по полям. Пока идёт запись, поля не обновляются."})]}),(0,t.jsxs)("div",{className:"mt-4 rounded-2xl border border-line bg-[#f5fafc] p-3 text-xs leading-snug text-muted",children:[(0,t.jsx)("p",{className:"font-medium text-ink",children:a?"Яндекс.Браузер":"Компьютер и телефон"}),(0,t.jsx)("p",{className:"mt-1",children:i}),(0,t.jsx)("p",{className:"mt-2",children:a?"«Слушать» может писать звук через MediaRecorder (эта подсказка открывается только кнопкой «Как диктовать», не при старте записи). Живой речь→текст в Яндексе обычно недоступен — для диктовки откройте Chrome. Иначе — демо или вставка текста.":"Надёжнее всего Chrome или Safari (iPhone): речь→текст через Web Speech. На Android Chrome — без параллельной записи MediaRecorder. Если текст не пишется — демо или вставка и «Разобрать текст по полям»."})]}),(0,t.jsxs)("details",{className:"mt-3 rounded-2xl border border-line bg-white px-3 py-2 text-xs leading-snug text-muted",children:[(0,t.jsx)("summary",{className:"cursor-pointer select-none font-medium text-teal-deep",children:"как разрешить микрофон"}),(0,t.jsx)("p",{className:"mt-2 pb-1",children:function(){let e=arguments.length>0&&void 0!==arguments[0]&&arguments[0];return e?"Замок слева от адреса → Настройки сайта → Микрофон → Разрешить. Или Меню → Настройки → Сайты → Разрешения → Микрофон.":"Замок рядом с адресом → Настройки сайта → Микрофон → Разрешить."}(a)})]}),(0,t.jsx)("button",{type:"button",onClick:n,className:"cta mt-4 w-full rounded-full py-3 text-white",children:"Понятно"})]})}):null}var y=e.i(95749);function N(e){let{active:r}=e;return(0,t.jsxs)("div",{className:"relative mx-auto flex h-[148px] w-[82%] items-center justify-center",children:[(0,t.jsxs)("svg",{viewBox:"0 0 320 140",className:"h-full w-full",children:[(0,t.jsx)("defs",{children:(0,t.jsxs)("linearGradient",{id:"smartrek-wave",x1:"0",y1:"0",x2:"1",y2:"0",children:[(0,t.jsx)("stop",{offset:"0%",stopColor:"#3aa6c4"}),(0,t.jsx)("stop",{offset:"45%",stopColor:"#3ec9c2"}),(0,t.jsx)("stop",{offset:"100%",stopColor:"#4ad6a6"})]})}),(0,t.jsx)("path",{d:"M16 70   C 36 70 46 28 64 28   C 86 28 96 112 118 112   C 140 112 150 28 172 28   C 194 28 204 112 226 112   C 248 112 258 42 286 42   C 298 42 306 70 312 70",fill:"none",stroke:"url(#smartrek-wave)",strokeWidth:"10",strokeLinecap:"round",strokeLinejoin:"round",opacity:r?1:.92})]}),r?(0,t.jsx)("div",{className:"absolute inset-x-8 flex h-full items-center justify-center gap-1",children:Array.from({length:18}).map((e,r)=>(0,t.jsx)("span",{className:"wave-bar w-[3px] rounded-full bg-teal/25",style:{height:18+17*r%40,animationDelay:"".concat(.04*r,"s")}},r))}):null]})}function C(e){var n,s,u;let{initial:m}=e,[f,x]=(0,r.useState)(m),[g,v]=(0,r.useState)(!1),[C,k]=(0,r.useState)(!1),[R,T]=(0,r.useState)(""),[E,M]=(0,r.useState)(null),[A,P]=(0,r.useState)(null),[B,O]=(0,r.useState)(!1),[_,F]=(0,r.useState)(null),[L,U]=(0,r.useState)("idle"),D=(0,r.useRef)(null),H=(0,r.useRef)(null),W=(0,r.useRef)(null),z=(0,r.useRef)([]),I=(0,r.useRef)("audio/webm"),Q=(0,r.useRef)(!1),Y=(0,r.useRef)(!1),G=(0,r.useRef)("idle"),K=(0,r.useRef)(!1),V=(0,r.useRef)(!1),$=(0,r.useRef)(!1),q=(0,r.useRef)(""),X=(0,r.useRef)(""),Z=(0,r.useRef)(f);function J(e){let t=arguments.length>1&&void 0!==arguments[1]?arguments[1]:"",r=e.trim(),n=t.trim(),i=n?"".concat(r," ").concat(n).trim():r;i&&x(e=>{let t={...e,transcript:i};return Z.current=t,t})}function ee(){let e="".concat(q.current," ").concat(X.current).trim();e&&(J(e),X.current="")}Z.current=f;let et=d.TEMPLATES[f.visitType],er="".concat(f.transcript," ").concat(Object.values(f.fields).join(" ")).toLowerCase(),en=!!b(),ei=_?(u=_).secureContext?u.getUserMedia?u.yandex?u.android?"Яндекс на Android: MediaRecorder может писать звук, но живой Web Speech обычно недоступен — текст после «Стоп» не появится. Для речи→текст откройте кабинет в Chrome.":"Яндекс.Браузер (ПК): облачный Web Speech обычно падает (network). Для речи→текст лучше Chrome; иначе демо / вставка текста.":u.speechRecognitionReliable?u.android?"Chrome на Android: речь→текст через Web Speech без параллельного MediaRecorder (иначе микрофон «съедается» и текст пустой). Нужны HTTPS и разрешение микрофона.":u.ios?"iPhone/Safari: речь→текст через Web Speech. Нужны HTTPS и разрешение микрофона.":"Микрофон поддерживается. Лучше Chrome — он пишет речь в текст.":u.speechRecognition?"".concat(u.browserLabel,": конструктор речи есть, но облачный STT часто недоступен. Пишем звук через MediaRecorder; для текста — Chrome, демо или вставка."):u.android?"На этом Android-браузере микрофон пишем через MediaRecorder; живой текст часто недоступен — демо / вставка или Chrome.":"Микрофон можно включить, но этот браузер не пишет речь в текст (часто Firefox). Демо / вставка или Chrome.":"Этот браузер не отдаёт микрофон странице. Откройте кабинет в Chrome (компьютер или Android).":"Микрофон доступен только по HTTPS или на localhost. Откройте кабинет по защищённой ссылке.":"На компьютере и телефоне нужен Chrome с разрешённым микрофоном (HTTPS или localhost).";function ea(e){G.current=e,U(e)}function el(e){let t={...Z.current,...e};Z.current=t,x(t),(0,a.updateVisit)(t.id,e)}function es(e){let t=arguments.length>1&&void 0!==arguments[1]?arguments[1]:Z.current.visitType;k(!0);let r=h(e,t),n=Object.values(r.fields).some(e=>e.trim()),__m=globalThis.SmartRekEngine&&globalThis.SmartRekEngine.mergeWithConfirm?globalThis.SmartRekEngine.mergeWithConfirm(Z.current.fields,r.fields):r.fields;if(el({transcript:e,visitType:t,fields:__m,fieldQuotes:r.fieldQuotes,patientMemo:r.patientMemo,redFlags:r.redFlags}),k(!1),n&&!r.usedSpeakerMarks)T("Черновик собран по шаблону без меток «Врач:» / «Пациент:». Браузер не разделяет два голоса — проверьте поля.");else!n&&e.trim()&&!/(?:^|\n)\s*(Врач|Пациент)\s*:/im.test(p(e))?T("По ключевым словам поля не заполнились. Добавьте метки «Врач:» и «Пациент:» или откройте демо-сценарий."):n&&T("Диалог разобран по шаблону. Проверьте поля.")}async function eo(e){let t=l.find(t=>t.id===e);if(!t)return;if(globalThis.SmartRekEngine&&globalThis.SmartRekEngine.hasContent&&globalThis.SmartRekEngine.hasContent(Z.current)&&!window.confirm("Демо-диалог заменит имя, возраст, текст и поля этого приёма. Продолжить?"))return;k(!0);let r=h(t.transcript,t.visitType);el({patientName:t.patientName,patientAge:t.patientAge,visitType:t.visitType,transcript:t.transcript,fields:r.fields,fieldQuotes:r.fieldQuotes,patientMemo:r.patientMemo,redFlags:r.redFlags}),k(!1),T("Демо-диалог разобран. Проверьте поля.")}function ec(){var e;null==(e=H.current)||e.getTracks().forEach(e=>e.stop()),H.current=null,D.current=null}function eu(){let e=W.current;if(W.current=null,e)try{e.onresult=null,e.onerror=null,e.onend=null,e.stop()}catch(e){}}async function ed(){var e,t;if(!Y.current)return;Y.current=!1,V.current=!1,$.current=!1,ee(),eu(),ec(),ea("idle");let r=Z.current.transcript.trim();if(r){es(r),z.current=[],q.current="",X.current="";return}let n=z.current.length?new Blob(z.current,{type:I.current||"audio/webm"}):null;if(z.current=[],q.current="",X.current="",en&&n&&n.size>0){k(!0),T("Расшифровываю запись…");try{let{text:e}=await w(n,{onProgress:e=>T("Расшифровываю запись…")});if(k(!1),e)return void es(e);T("Расшифровка не вернула текст. Разберите демо ниже или вставьте текст вручную.");return}catch(e){k(!1),T("Не удалось расшифровать запись. Разберите демо ниже или вставьте текст.");return}}T((e=null!=_?_:o(),t=en,e.yandex?t?"Текст не распознан: Web Speech в Яндексе недоступен, серверная расшифровка не вернула текст. Демо ниже или вставка / Chrome.":"Текст не распознан: Яндекс.Браузер не даёт облачный Web Speech. Демо / вставка или Chrome.":e.speechRecognitionReliable?e.android?"Текст не распознан. На Android Chrome говорите громче рядом с телефоном; дождитесь появления текста в «Расшифровке», затем «Стоп». Или демо / вставка.":"Текст не распознан. Говорите громче, проверьте микрофон или разберите демо / вставьте расшифровку.":t?"Текст не распознан: браузер записал звук, но расшифровка не вернула текст. Демо или вставка.":"Текст не распознан: этот браузер пишет звук без речи→текст. Демо / вставка или Chrome / Safari."))}async function em(e){var t,r,n;let i=arguments.length>1&&void 0!==arguments[1]?arguments[1]:{},a=function(e){let t={audio:{echoCancellation:!0,noiseSuppression:!0}},r={audio:!0};return e.yandex||e.android?[r,{audio:{echoCancellation:!1,noiseSuppression:!1,autoGainControl:!1}},t]:[t,r]}(e),l=null,s=null!=(n=null==(r=navigator.mediaDevices)||null==(t=r.getUserMedia)?void 0:t.bind(navigator.mediaDevices))?n:null;if(s)for(let e of a)try{return await s(e)}catch(r){l=r;let t=r&&"object"==typeof r&&"name"in r?String(r.name):"";if("NotAllowedError"===t||"PermissionDeniedError"===t||"SecurityError"===t||"NotFoundError"===t||"DevicesNotFoundError"===t)break;if("NotReadableError"===t||"TrackStartError"===t||"AbortError"===t){await new Promise(e=>window.setTimeout(e,280));try{return await s(e)}catch(t){l=t;let e=t&&"object"==typeof t&&"name"in t?String(t.name):"";if("NotAllowedError"===e||"PermissionDeniedError"===e||"SecurityError"===e)break}}}if(e.yandex||e.android||!s){let e=navigator,t=e.getUserMedia||e.webkitGetUserMedia;if("function"==typeof t)try{return await new Promise((e,r)=>{t.call(navigator,{audio:!0},e,r)})}catch(e){l=e}}return i.lastErrorOut&&(i.lastErrorOut.current=l),null}async function ep(e){var t,r;if(K.current=!0,$.current=!1,eu(),T(e),O(!1),D.current||(null==(t=H.current)?void 0:t.active)){!D.current&&(null==(r=H.current)?void 0:r.active)&&ef(H.current),Q.current=!0,v(!0),ea("recorder");return}let n=null!=_?_:o(),i=await em(n);if(i){if(H.current=i,ef(i)||i.active){Q.current=!0,v(!0),ea("recorder");return}ec()}Q.current=!1,V.current=!1,v(!1),ea("idle")}function ef(e){if(z.current=[],"undefined"==typeof MediaRecorder)return!1;try{let t=null;for(let r of["audio/webm;codecs=opus","audio/webm","audio/mp4","audio/ogg",""])try{I.current=(t=r?new MediaRecorder(e,{mimeType:r}):new MediaRecorder(e)).mimeType||r||"audio/webm";break}catch(e){t=null}if(!t)return!1;return t.ondataavailable=e=>{e.data&&e.data.size>0&&z.current.push(e.data)},t.onstop=()=>{},t.start(1e3),D.current=t,!0}catch(e){return D.current=null,!1}}async function eh(){var e,t;if(g){Q.current=!1,V.current=!1,v(!1),Y.current=!0,ee();try{D.current&&"inactive"!==D.current.state&&D.current.stop()}catch(e){}let t=W.current;if(t){W.current=null;try{t.onend=()=>{ee(),ed()},t.stop()}catch(e){ed()}window.setTimeout(()=>{ee(),ed()},$.current||null!=(e=null==_?void 0:_.android)&&e?1400:700)}else ed();return}let r=o();if(F(r),K.current=!1,$.current=!1,z.current=[],q.current="",X.current="",V.current=!0,!r.secureContext){V.current=!1,T("Микрофон на компьютере и телефоне работает только по HTTPS или на localhost. Откройте кабинет по защищённой ссылке.");return}let n=r.speechRecognitionReliable,i=r.getUserMedia||r.yandex||r.android;if(!n&&!i){V.current=!1,T("Этот браузер не открывает микрофон странице. На компьютере используйте Chrome (или Edge), либо возьмите демо-сценарий.");return}let a=!!n&&function(e){if(!e)return!1;let t=window.SpeechRecognition||window.webkitSpeechRecognition;if(!t)return!1;q.current=Z.current.transcript.trim(),X.current="";let r=new t;r.lang="ru-RU",r.continuous=!0,r.interimResults=!0,r.maxAlternatives=1,r.onresult=e=>{K.current=!1;let t=q.current,r="";for(let a=e.resultIndex;a<e.results.length;a+=1){var n,i;let l=null!=(i=null==(n=e.results[a][0])?void 0:n.transcript)?i:"";l&&(e.results[a].isFinal?t=globalThis.SmartRekEngine&&globalThis.SmartRekEngine.joinSpeech?globalThis.SmartRekEngine.joinSpeech(t,l):"".concat(t," ").concat(l).trim():r="".concat(r," ").concat(l).trim())}q.current=t,X.current=r,J(t,r)},r.onerror=e=>{var t,r;let n=function(e){let t=e&&"object"==typeof e&&"error"in e?String(e.error):e&&"object"==typeof e&&"name"in e?String(e.name):"";return"not-allowed"===t?{kind:"fatal-permission",message:"Браузер запретил доступ к микрофону. Откройте «Как диктовать» → «как разрешить микрофон», затем нажмите «Слушать» снова."}:"audio-capture"===t?{kind:"fatal-capture",message:"Нет сигнала с микрофона. Проверьте устройство ввода в системе и в настройках сайта."}:"network"===t||"service-not-allowed"===t?{kind:"speech-unavailable",message:null}:("no-speech"===t,{kind:"ignore",message:null})}(e),i=!!((null==(t=H.current)?void 0:t.active)||D.current&&"inactive"!==D.current.state||Q.current&&H.current||Q.current&&$.current&&W.current&&!K.current)||V.current&&!$.current;if("fatal-permission"===n.kind||"fatal-capture"===n.kind)return(r=n.kind,"fatal-permission"!==r&&"fatal-capture"!==r||i)?void ep(c(null!=_?_:o(),en)):(Q.current=!1,V.current=!1,$.current=!1,v(!1),Y.current=!1,eu(),ec(),ea("idle"),T(n.message||"Ошибка микрофона."),void 0);if("speech-unavailable"===n.kind)return void ep(c(null!=_?_:o(),en));Q.current||(Y.current=!0,ed())},r.onend=()=>{if(!Q.current){ee(),ed();return}if("speech"===G.current&&!K.current)try{r.start()}catch(e){ep(c(null!=_?_:o(),en))}};try{r.start()}catch(e){return!1}return W.current=r,!0}(!0);if(a&&!K.current&&(t=r).android&&t.speechRecognitionReliable){$.current=!0,Q.current=!0,v(!0),O(!1),ea("speech"),T("Слушаю диалог на Android (речь→текст). Текст появится в «Расшифровке»; затем нажмите «Стоп».");return}let l={current:null},s=await em(r,{lastErrorOut:l});if(!s){if(a&&!K.current&&W.current){$.current=!0,Q.current=!0,v(!0),O(!1),ea("speech"),T("Слушаю диалог (речь→текст). Текст появится в «Расшифровке»; затем нажмите «Стоп».");return}V.current=!1,Q.current=!1,$.current=!1,eu(),T(function(e){arguments.length>1&&void 0!==arguments[1]&&arguments[1];let t=e&&"object"==typeof e&&"name"in e?String(e.name):"";return"NotAllowedError"===t||"PermissionDeniedError"===t?"Доступ к микрофону запрещён. Откройте «Как диктовать» → «как разрешить микрофон», затем нажмите «Слушать» снова.":"NotFoundError"===t||"DevicesNotFoundError"===t?"Микрофон не найден. Подключите микрофон компьютера или выберите его в настройках системы / браузера.":"NotReadableError"===t||"TrackStartError"===t||"AbortError"===t?"Микрофон занят другой программой. Закройте Zoom/Teams/диктофон и попробуйте снова.":"OverconstrainedError"===t||"ConstraintNotSatisfiedError"===t?"Браузер не принял настройки микрофона. Нажмите «Слушать» снова; если повторится — Chrome на Android.":"SecurityError"===t||"NotSupportedError"===t?"Браузер блокирует микрофон вне HTTPS/localhost. Откройте кабинет по защищённой ссылке в Chrome.":window.isSecureContext?"Не удалось открыть микрофон. Разрешите доступ в браузере или разберите демо-текст.":"Страница не в защищённом контексте. Нужен HTTPS или localhost, иначе микрофон на компьютере не откроется."}(l.current,r.yandex));return}H.current=s;let u=ef(s);if(Q.current=!0,v(!0),O(!1),a&&!K.current&&r.speechRecognitionReliable){ea("speech"),T("Слушаю диалог (компьютер и телефон). Говорите как обычно — после «Стоп» поля заполнятся по шаблону.");return}if(u||s.active){(!a||K.current)&&eu(),ea(a&&!K.current?"speech":"recorder"),T(a&&!K.current?"Слушаю диалог (компьютер и телефон). Говорите как обычно — после «Стоп» поля заполнятся по шаблону.":c(r,en));return}V.current=!1,$.current=!1,eu(),ec(),Q.current=!1,v(!1),ea("idle"),T("Не удалось начать слушание. Разрешите микрофон или разберите демо / вставьте расшифровку.")}async function ex(e){let t="memo"===e?f.patientMemo:["".concat(f.patientName).concat(f.patientAge?", ".concat(f.patientAge," лет"):""),(0,d.visitTypeLabel)(f.visitType),"",...et.map(e=>"".concat(e.label,": ").concat(f.fields[e.id]||"—")),f.patientMemo?"\nПамятка пациенту:\n".concat(f.patientMemo):"",f.transcript?"\nРасшифровка:\n".concat(f.transcript):""].join("\n");await navigator.clipboard.writeText(t),M(e),setTimeout(()=>M(null),1500)}return(0,r.useEffect)(()=>{F(o())},[]),(0,t.jsxs)("main",{className:"relative pb-10",children:[(0,t.jsx)(j,{open:B,onClose:function(){O(!1)},micHint:ei,yandex:!!(null==_?void 0:_.yandex)}),(0,t.jsxs)("header",{className:"flex items-center justify-between px-4 pt-2",children:[(0,t.jsx)(i.default,{href:"/home",className:"grid h-10 w-10 place-items-center text-[22px] text-ink","aria-label":"На главную",children:"☰"}),(0,t.jsxs)("div",{className:"flex items-center gap-2",children:[(0,t.jsx)(y.Logo,{size:28}),(0,t.jsx)("p",{className:"text-[20px] font-semibold text-teal",children:"СмартРек"})]}),(0,t.jsx)(i.default,{href:"/profile",className:"grid h-9 w-9 place-items-center rounded-full bg-[#d7eef1] text-xs font-semibold text-teal-deep",children:"Вр"})]}),(0,t.jsxs)("section",{className:"relative mx-3 mt-2 min-h-[380px] rounded-[28px] bg-[radial-gradient(circle_at_50%_45%,#ffffff_0%,#f3fbff_70%)] px-2 pb-24 pt-6",children:[(0,t.jsx)(S,{className:"left-3 top-8",children:"«Жалобы»"}),(0,t.jsx)(S,{className:"right-3 top-8",children:"«Анамнез»"}),(0,t.jsx)("div",{className:"pt-12",children:(0,t.jsx)(N,{active:g})}),(0,t.jsx)(S,{className:"bottom-[92px] left-5",children:"«Диагноз»"}),(0,t.jsx)(S,{className:"bottom-[92px] right-4",children:"«Рекомендации»"}),(0,t.jsx)("button",{onClick:eh,className:"cta absolute bottom-4 left-1/2 z-20 w-[78%] -translate-x-1/2 rounded-full py-3.5 text-white",children:g?"Стоп":"Слушать приём"})]}),(0,t.jsx)("div",{className:"mt-3 flex justify-center px-5",children:(0,t.jsx)("button",{type:"button",onClick:()=>O(!0),className:"rounded-full border border-line bg-white px-4 py-2 text-sm font-medium text-teal-deep",children:"Как диктовать"})}),g&&"recorder"===L?(0,t.jsx)("p",{className:"px-5 pt-2 text-center text-[11px] leading-snug text-teal-deep",children:"Идёт запись звука без живого текста. После «Стоп» расшифруем запись или возьмите демо / вставку."}):null,(0,t.jsx)("p",{className:"px-5 pt-2 text-center text-[11px] leading-snug text-muted",children:"Учебная запись. Перед стартом скажите пациенту, что диалог пишется в черновик карты."}),(0,t.jsx)("p",{className:"px-5 pt-1 text-center text-[11px] leading-snug text-muted",children:"СмартРек не ставит диагноз и не назначает лечение. Врач проверяет все данные."}),(0,t.jsxs)("div",{className:"mt-4 px-5",children:[(0,t.jsxs)("p",{className:"text-sm font-medium",children:[f.patientName,f.patientAge?", ".concat(f.patientAge," лет"):""," · ",(0,d.visitTypeLabel)(f.visitType)]}),R?(0,t.jsx)("p",{className:"mt-2 text-sm text-teal-deep",children:R}):null,C?(0,t.jsx)("p",{className:"mt-2 text-sm text-muted",children:"Разбираю речь…"}):null,(0,t.jsx)("p",{className:"mt-5 text-sm font-medium",children:"Демо без микрофона"}),(0,t.jsx)("div",{className:"mt-2 flex flex-wrap gap-2",children:l.map(e=>(0,t.jsx)("button",{onClick:()=>eo(e.id),className:"rounded-full border border-line bg-white px-3 py-1.5 text-xs",children:e.title},e.id))}),(0,t.jsxs)("div",{className:"mt-5 flex items-center justify-between gap-3",children:[(0,t.jsx)("label",{className:"block text-sm font-medium",children:"Расшифровка"}),(0,t.jsx)("button",{type:"button",className:"shrink-0 rounded-full border border-line bg-white px-3 py-1 text-xs font-medium text-teal-deep disabled:opacity-40",disabled:!f.transcript.trim()||g||C,onClick:()=>{q.current="",X.current="",el({transcript:""}),T("Расшифровка очищена — можно диктовать или вставить текст заново.")},children:"Очистить"})]}),(0,t.jsx)("p",{className:"mt-0.5 text-xs leading-snug text-muted",children:"Непрерывная речь без меток ролей тоже раскладывается по полям после «Стоп» или кнопки ниже."}),(0,t.jsx)("textarea",{className:"mt-1 min-h-28 w-full rounded-2xl border border-line bg-white p-3 text-sm",value:f.transcript,onChange:e=>x({...f,transcript:e.target.value}),onBlur:()=>el({transcript:f.transcript}),placeholder:"Текст диалога появится здесь — или вставьте расшифровку вручную"}),(0,t.jsx)("button",{className:"mt-2 text-sm text-teal",onClick:()=>es(f.transcript),disabled:!f.transcript.trim()||C,children:"Разобрать текст по полям"}),f.redFlags.length>0?(0,t.jsxs)("div",{className:"mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3",children:[(0,t.jsx)("p",{className:"text-sm font-semibold text-amber-900",children:"Обратить внимание"}),(0,t.jsx)("ul",{className:"mt-2 space-y-2 text-sm",children:f.redFlags.map(e=>(0,t.jsxs)("li",{children:[(0,t.jsxs)("span",{className:"font-medium",children:[e.label,"."]})," «",e.quote,"»"]},e.id))})]}):null,(0,t.jsx)("div",{className:"mt-5 space-y-3",children:et.map(e=>{var r,n,i;let a=null==(r=e.hintKeywords)?void 0:r.some(e=>er.includes(e)),l=null==(n=f.fieldQuotes)?void 0:n[e.id];return(0,t.jsxs)("div",{children:[(0,t.jsx)("span",{className:"text-sm font-medium",children:e.label}),(0,t.jsx)("span",{className:"mt-0.5 block text-xs leading-snug text-muted",children:e.instruction}),a&&e.hint?(0,t.jsx)("span",{className:"mt-0.5 block text-xs text-teal",children:e.hint}):null,(0,t.jsx)("textarea",{className:"mt-1 min-h-20 w-full rounded-2xl border p-3 text-sm ".concat(a?"border-teal bg-[#f3fbfb]":"border-line bg-white"),value:null!=(i=f.fields[e.id])?i:"",placeholder:e.placeholder,onChange:t=>x({...f,fields:{...f.fields,[e.id]:t.target.value}}),onBlur:()=>el({fields:f.fields})}),l?(0,t.jsxs)("span",{className:"mt-1 block",children:[(0,t.jsx)("button",{type:"button",className:"text-xs text-teal",onClick:()=>P(A===e.id?null:e.id),children:A===e.id?"Скрыть фразу":"Фраза из диалога"}),A===e.id?(0,t.jsxs)("span",{className:"mt-1 block text-xs leading-snug text-muted",children:["«",l,"»"]}):null]}):null]},e.id)})}),(0,t.jsx)("label",{className:"mt-5 block text-sm font-medium",children:"Памятка пациенту"}),(0,t.jsx)("p",{className:"mt-0.5 text-xs text-muted",children:"Текст для копирования. Напоминания и личный кабинет пациента сюда не входят."}),(0,t.jsx)("textarea",{className:"mt-1 min-h-28 w-full rounded-2xl border border-line bg-white p-3 text-sm",value:null!=(s=f.patientMemo)?s:"",placeholder:"Появится после разбора диалога",onChange:e=>x({...f,patientMemo:e.target.value}),onBlur:()=>el({patientMemo:f.patientMemo})}),(0,t.jsx)("button",{onClick:()=>ex("memo"),disabled:!(null==(n=f.patientMemo)?void 0:n.trim()),className:"mt-2 w-full rounded-full border border-line py-3 disabled:opacity-50",children:"memo"===E?"Памятка скопирована":"Копировать памятку"}),(0,t.jsx)("button",{onClick:function(){el({status:"saved"}),T("Карта сохранена в этом браузере. Это черновик, его подтверждает врач.")},className:"cta mt-6 w-full rounded-full py-3.5 text-white",children:"Сохранить карту"}),(0,t.jsx)("button",{onClick:()=>ex("card"),className:"mt-2 w-full rounded-full border border-line py-3",children:"card"===E?"Скопировано":"Копировать карту"})]})]})}function S(e){let{children:r,className:n}=e;return(0,t.jsx)("div",{className:"absolute z-10 rounded-2xl bg-white px-3.5 py-2 text-[15px] shadow-[0_8px_24px_rgba(28,70,90,0.10)] ".concat(n),children:r})}function k(){var e;let i=null!=(e=(0,n.useSearchParams)().get("id"))?e:"",[l,s]=(0,r.useState)(void 0);return((0,r.useEffect)(()=>{s(i?(0,a.getVisit)(i):null)},[i]),void 0===l)?(0,t.jsx)("p",{className:"p-6 text-sm text-muted",children:"Открываю карту…"}):l?(0,t.jsx)(C,{initial:l}):(0,t.jsx)("p",{className:"p-6 text-sm text-muted",children:"Приём не найден в этом браузере."})}function R(){return(0,t.jsx)(r.Suspense,{fallback:(0,t.jsx)("p",{className:"p-6 text-sm text-muted",children:"Открываю карту…"}),children:(0,t.jsx)(k,{})})}}]);