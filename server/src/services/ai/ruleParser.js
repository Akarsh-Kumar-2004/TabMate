// Built-in command parser, used when no LLM is configured (and as a fallback when it fails).
// It understands the common phrasings; anything else comes back as UNKNOWN rather than a guess.
import { parseRupees } from '../../utils/money.js';

const CURRENCY_AMOUNT = /(?:₹|\brs\.?|\binr)\s*(\d[\d,]*(?:\.\d{1,2})?)|\b(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rupees?|rs\b|bucks|₹)/i;
const BARE_AMOUNT = /\b(\d[\d,]*(?:\.\d{1,2})?)\b/;
const VERBS = /\b(had|ate|got|ordered|drank|took|shared)\b/gi;
const EVERYONE = /^(everyone|everybody|all|all of us|each of us|the group|us all|we all|we)$/i;
const SELF = /^(i|me|myself|my self)$/i;

const CATEGORY_WORDS = {
  Food: /dinner|lunch|breakfast|restaurant|food|pizza|cafe|coffee|chai|snack|meal|biryani|burger|dessert|pasta|nachos/i,
  Groceries: /grocer|vegetable|milk|bread|supermarket|kirana/i,
  Transport: /\b(cab|taxi|uber|ola|auto|petrol|fuel|diesel|metro|bus|parking|puncture)\b/i,
  Travel: /flight|train|trip|ticket|toll/i,
  Accommodation: /hotel|hostel|airbnb|room|stay|rent|villa/i,
  Entertainment: /movie|concert|netflix|spotify|game|party|drinks?/i,
  Utilities: /electric|water|wifi|internet|gas|recharge|bill payment|maintenance/i,
  Shopping: /shopping|clothes|shoes|gift|amazon/i,
};

export const guessCategory = (title) => Object.entries(CATEGORY_WORDS).find(([, re]) => re.test(title))?.[0] || 'Other';

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const capitalise = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const clean = (s) => s.replace(/[?!.,"“”]+$/g, '').replace(/\s+/g, ' ').trim();

export function readAmount(text, { allowBare = true } = {}) {
  const match = text.match(CURRENCY_AMOUNT) || (allowBare && text.match(BARE_AMOUNT));
  if (!match) return { paise: 0, raw: '' };
  return { paise: parseRupees(match[1] || match[2]) || 0, raw: match[0] };
}

function normalisePerson(value) {
  const name = clean(value).replace(/^(and|with|by)\s+/i, '').replace(/\s+(equally|too|as well)$/i, '');
  if (SELF.test(name)) return 'me';
  if (EVERYONE.test(name)) return 'everyone';
  return name;
}

export function readPeople(value) {
  return clean(value).split(/\s*(?:,|\band\b|&)\s*/i).map(normalisePerson).filter(Boolean);
}

const cleanItem = (value) =>
  clean(value)
    .replace(/(?:₹|\brs\.?)\s*[\d,.]+/gi, '')
    .trim()
    .replace(/^(and|then|also)\s+/i, '')
    .replace(/^(the|a|an|some|my)\s+/i, '')
    .replace(/\s+(and|too|as well|equally)$/i, '')
    .trim();

/** "I had pizza and coke, Rahul had pasta" and "Garlic bread was shared by everyone". */
function readConsumption(text, members) {
  const items = [];
  const known = (token) =>
    SELF.test(token) || EVERYONE.test(token) || members.some((m) => [m, m.split(' ')[0]].some((n) => n.toLowerCase() === token.toLowerCase()));

  for (const sentence of text.split(/[.;!?\n]+(?!\d)/)) {
    const passive = sentence.match(/^(.*?)\s+(?:was|were|is|are)\s+(?:shared|split|had|eaten)\s+(?:equally\s+)?(?:by|between|among|amongst)\s+(.+)$/i);
    if (passive) {
      items.push({ name: cleanItem(passive[1].split(',').pop()), pricePaise: 0, assignees: readPeople(passive[2]) });
      continue;
    }
    const verbs = [...sentence.matchAll(VERBS)];
    if (!verbs.length) continue;
    let subject = sentence.slice(0, verbs[0].index);
    subject = subject.split(/\b(?:bill|expense)\b/i).pop();
    verbs.forEach((verb, i) => {
      const end = i + 1 < verbs.length ? verbs[i + 1].index : sentence.length;
      let object = sentence.slice(verb.index + verb[0].length, end).trimEnd();
      let nextSubject = '';
      if (i + 1 < verbs.length) {
        // The tail of this stretch is the next clause's subject: peel people off the end.
        const parts = object.split(/(\s*,\s*and\s+|\s*,\s*|\s+and\s+)/i);
        const people = [];
        while (parts.length > 2 && known(clean(parts.at(-1)))) {
          people.unshift(clean(parts.pop()));
          parts.pop();
        }
        if (!people.length && parts.length > 2 && /^[A-Z][a-z]+$/.test(clean(parts.at(-1)))) {
          people.unshift(clean(parts.pop()));
          parts.pop();
        }
        object = parts.join('');
        nextSubject = people.join(' and ');
      }
      const assignees = readPeople(subject);
      const shared = verb[0].toLowerCase() === 'shared';
      const names = shared ? [object] : object.split(/\s*(?:,|\band\b|&)\s*/i);
      if (assignees.length) {
        names.map(cleanItem).filter(Boolean).forEach((name) => items.push({ name, pricePaise: 0, assignees }));
      }
      subject = nextSubject;
    });
  }
  return items;
}

/** "Assign the coffee to me and the sandwich to Rahul", "Split the dessert between Rahul and Aman". */
function readAssignCommand(text) {
  const body = clean(text).match(/\b(?:assign|split|share|give|change|move|set)\b\s+(.+)$/i)?.[1];
  if (!body) return [];
  return body
    .split(/\s*(?:,|\band\b)\s*(?=(?:the|a|an)\s)/i)
    .map((piece) => {
      const match = piece.match(/^(.+?)(?:'s)?(?:\s+assignment)?\s+(?:equally\s+)?(?:between|among|amongst|to|with|for|on)\s+(.+)$/i);
      if (!match) return null;
      return { name: cleanItem(match[1]), pricePaise: readAmount(match[1], { allowBare: false }).paise, assignees: readPeople(match[2]) };
    })
    .filter((i) => i && i.name && i.assignees.length);
}

function findGroup(text, groups) {
  const found = [...groups].sort((a, b) => b.length - a.length).find((g) => new RegExp(`(^|\\W)${escape(g)}($|\\W)`, 'i').test(text));
  if (found) {
    const phrase = new RegExp(`(?:\\b(?:in|to|from|for|of)\\s+(?:the\\s+)?)?(?:group\\s+)?${escape(found)}(?:\\s+group)?`, 'i');
    return { groupName: found, rest: text.replace(phrase, ' ').replace(/\s+/g, ' ').replace(/\s+([.?!,])/g, '$1').trim() };
  }
  // An unknown name is still reported, so the user hears "no such group" instead of a silent guess.
  const guess = text.match(/\b(?:in|from)\s+(?:the\s+)?([A-Z][\w']*(?:\s+(?:[A-Z][\w']*|\d+))*)(?:\s+group)?[?.!]*$/);
  if (guess) return { groupName: guess[1], rest: text.replace(guess[0], ' ').trim() };
  return { groupName: '', rest: text };
}

function expenseTitle(text) {
  const patterns = [
    /\b(?:a|an)\s+(?:₹\s*[\d,.]+\s+)?(.+?)\s+(?:expense|payment)\b/i,
    /(?:₹|rs\.?\s*)\s*[\d,.]+\s+(?:for\s+)?(?:a\s+|the\s+)?(.+?)\s+expense\b/i,
    /\bfor\s+(?:a\s+|the\s+|our\s+)?(.+?)(?=\s+(?:paid|split|between|among|with|yesterday|today)\b|[.,;]|$)/i,
    /\b(?:a|an)\s+(.+?\bbill)\b/i,
    /\b([a-z]+)\s+(?:expense|bill)\b/i,
    /(?:₹|rs\.?\s*)\s*[\d,.]+\s+(?:on\s+)?(?!for\b|paid\b|in\b|split\b)([a-z][a-z ]*?)(?=\s+(?:paid|split|between|among|with)\b|[.,;]|$)/i,
    /\bon\s+(?:a\s+|the\s+)?([a-z][a-z ]*?)(?=\s+(?:paid|split|between|among|with)\b|[.,;]|$)/i,
  ];
  for (const re of patterns) {
    const value = text.match(re)?.[1];
    if (!value) continue;
    const title = clean(value.replace(/(?:₹|\brs\.?)\s*[\d,.]+/gi, '').trim().replace(/^(new|an?|the)\s+/i, ''));
    if (title && !/^(expense|new|it|me|everyone|an?)$/i.test(title)) return capitalise(title);
  }
  return '';
}

export function parseCommand(input, { groups = [], members = [] } = {}) {
  const original = input.replace(/\s+/g, ' ').trim();
  const lower = original.toLowerCase();
  const { groupName, rest } = findGroup(original, groups);
  const r = rest.toLowerCase();
  const when = /\byesterday/.test(lower) ? 'yesterday' : /\btoday/.test(lower) ? 'today' : '';
  const out = (intent, extra = {}) => ({ intent, groupName, when, ...extra });
  let m;

  if (/\b(create|make|start|new|set up)\b[^.]*\bgroup\b/.test(lower) && !/\bexpense|\bbill\b/.test(lower)) {
    m = original.match(/\bgroup\s+(?:called|named|for)?\s*["“]?(.+?)["”]?[.!?]*$/i) || original.match(/\b(?:create|make|start)\s+(?:a\s+)?(?:new\s+)?(.+?)\s+group\b/i);
    const name = clean(m?.[1] || '').replace(/^(a|new)\s+/i, '');
    return { intent: 'CREATE_GROUP', title: /^(a|new|group)?$/i.test(name) ? '' : name };
  }

  // Payments between people
  if (/\bunsettled\b/.test(lower)) return out('QUERY_BALANCE', { query: 'unsettled' });
  if (/\b(?:mark|record|log)\b.*?\b(?:payment|paid|settlement)\b/i.test(rest) || /\bi (?:have |just )?(?:paid|sent|gave|transferred)\b(?!.*\bfor\b).*\bto\b/i.test(rest) || /\b(?:paid|sent) me\b/i.test(rest)) {
    const theyPaid = rest.match(/\b([A-Za-z]+)\s+(?:has\s+)?(?:paid|sent)\s+me\b/i) || rest.match(/\bpayment\b.*?\bfrom\s+([A-Za-z]+)/i);
    const iPaid = rest.match(/\bto\s+([A-Za-z]+)/i);
    return out('RECORD_SETTLEMENT', {
      amountPaise: readAmount(rest).paise,
      counterparty: theyPaid?.[1] || iPaid?.[1] || '',
      direction: theyPaid ? 'they_paid' : 'i_paid',
    });
  }
  if ((m = rest.match(/\bi (?:have |just )?(?:paid|sent|gave)\s+([A-Za-z]+)\s+(?:back\s+)?(?:₹|rs\.?\s*)?\d/i)) && !/\bfor\b/i.test(rest)) {
    return out('RECORD_SETTLEMENT', { counterparty: m[1], amountPaise: readAmount(rest).paise, direction: 'i_paid' });
  }
  if (/\bhow (?:can|do|should|would) we settle|\bsettle (?:up|all|everything|outstanding)|\bsuggest.*(?:settle|payment)|\breimburse/.test(r)) return out('SUGGEST_SETTLEMENT');

  // Questions
  if ((m = rest.match(/\bwho paid\s+(?:for\s+)?(?:the\s+|our\s+)?(.+?)[?.!]*$/i))) {
    return out('QUERY_EXPENSE', { query: 'who_paid', title: clean(m[1].replace(/\b(expense|bill|yesterday'?s?|today'?s?)\b/gi, '')) });
  }
  if ((m = rest.match(/\bhow much (?:do|did) i owe\s*([A-Za-z]*)/i))) return out('QUERY_BALANCE', { query: 'what_i_owe', counterparty: /^(in|money)?$/i.test(m[1]) ? '' : m[1] });
  if ((m = rest.match(/\bhow much (?:does|do) ([A-Za-z]+) owe/i))) return out('QUERY_BALANCE', { query: 'who_owes_me', counterparty: m[1] });
  if (/\bwho owes me\b|\bowed to me\b|\bam i owed\b/.test(r)) return out('QUERY_BALANCE', { query: 'who_owes_me' });
  if (/\bwhat do i owe\b|\bwho do i owe\b/.test(r)) return out('QUERY_BALANCE', { query: 'what_i_owe' });
  if (/\bbalances?\b|\bwho owes (?:what|whom|who)\b/.test(r) && !/\b(add|delete|change)\b/.test(r)) return out('QUERY_BALANCE', { query: 'group_balances' });
  if (/\b(?:total )?(?:spending|spent|expenditure)\b|\btotal expenses?\b/.test(r) && /\b(what|how much|show|total)\b/.test(r)) return out('QUERY_GROUP', { query: 'group_spending' });
  if (/\b(?:show|list|what are)\b.*\bgroups\b|^my groups/.test(r)) return out('QUERY_GROUP', { query: 'my_groups' });
  if (/\bwho(?:'s| is| are)(?: all)? in\b|\bmembers\b/.test(lower)) return out('QUERY_GROUP', { query: 'group_members' });

  // Destructive
  if (/^(?:please\s+)?(?:delete|remove|erase)\b/.test(r)) {
    if (!/\b(expense|bill)\b/.test(r) && groupName && /\bfrom\b/.test(lower)) {
      return out('REMOVE_MEMBER', { memberName: clean(rest.replace(/^(please\s+)?(delete|remove|erase)\s+/i, '')) });
    }
    const title = clean(rest.replace(/^(please\s+)?(delete|remove|erase)\s+/i, '').replace(/\b(the|my|our|expense|bill|yesterday'?s?|today'?s?)\b/gi, ''));
    return out('DELETE_EXPENSE', { title: capitalise(title) });
  }

  // Item assignment edits
  if (/\bassignment\b|^(?:please\s+)?(?:assign|move|give)\b/.test(r) || (/^(?:please\s+)?(?:split|share)\b/.test(r) && !/^(?:please\s+)?split (?:it|this|that)\b/.test(r))) {
    const items = readAssignCommand(rest);
    if (items.length) return out('ASSIGN_ITEMS', { items });
  }

  // Expense edits
  if ((m = rest.match(/^(?:please\s+)?(?:change|update|edit|set|correct)\s+(.+?)\s+(?:to|as)\s+(?:₹|rs\.?\s*)?(\d[\d,]*(?:\.\d{1,2})?)\b/i))) {
    const title = clean(m[1].replace(/\b(the|my|our|expense|bill|amount|of|yesterday'?s?|today'?s?)\b/gi, ''));
    return out('UPDATE_EXPENSE', { title: capitalise(title), amountPaise: parseRupees(m[2]) || 0 });
  }

  // Adding people
  if ((m = rest.match(/^(?:please\s+)?(?:add|invite)\s+(.+?)(?:\s+to\b.*)?$/i)) && groupName && !/\d|\bexpense\b|\bbill\b|\bfor\b/i.test(m[1]) && /\bto\b/.test(lower)) {
    return out('ADD_MEMBER', { memberName: clean(m[1]) });
  }

  // New expenses
  const wantsExpense = /\b(add|create|record|log|paid|spent|new)\b/.test(r) || /\b(expense|bill)\b/.test(r);
  const consumed = readConsumption(rest, members);
  const amount = readAmount(rest);
  if (wantsExpense) {
    const payer = rest.match(/\bpaid by\s+([A-Za-z]+)/i)?.[1] || rest.match(/^([A-Z][a-z]+)\s+paid\b/)?.[1] || (/\bi (?:have |just )?(?:paid|spent)\b/i.test(rest) ? 'me' : '');
    const firstSentence = rest.split(/\.(?!\d)/)[0];
    const between = firstSentence.match(/\b(?:between|among|amongst|with)\s+(.+?)$/i)?.[1];
    const title = expenseTitle(firstSentence);
    return out('CREATE_EXPENSE', {
      amountPaise: amount.paise,
      title,
      category: title ? guessCategory(title) : '',
      paidBy: payer ? normalisePerson(payer) : '',
      participants: between ? readPeople(between) : [],
      items: consumed,
    });
  }
  if (consumed.length) return out('ASSIGN_ITEMS', { items: consumed });
  return out('UNKNOWN');
}
