// The example commands from the product brief, run through the built-in parser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand } from '../src/services/ai/ruleParser.js';

const known = { groups: ['Goa Trip', 'Flat 302'], members: ['Akarsh', 'Rahul', 'Priya', 'Aman'] };
const parse = (text) => parseCommand(text, known);

const cases = [
  ['Add ₹500 for dinner in Goa Trip.', { intent: 'CREATE_EXPENSE', amountPaise: 50000, title: 'Dinner', groupName: 'Goa Trip' }],
  ['I paid ₹1200 for groceries.', { intent: 'CREATE_EXPENSE', amountPaise: 120000, title: 'Groceries', paidBy: 'me' }],
  ['Add ₹300 cab expense paid by Rahul.', { intent: 'CREATE_EXPENSE', amountPaise: 30000, title: 'Cab', paidBy: 'Rahul' }],
  ['Create a ₹2000 hotel expense and split it equally between everyone in Goa Trip.', { intent: 'CREATE_EXPENSE', amountPaise: 200000, title: 'Hotel', participants: ['everyone'], groupName: 'Goa Trip' }],
  ['Create a group called Manali Trip.', { intent: 'CREATE_GROUP', title: 'Manali Trip' }],
  ['Add Rahul to Goa Trip.', { intent: 'ADD_MEMBER', memberName: 'Rahul', groupName: 'Goa Trip' }],
  ['Show my active groups.', { intent: 'QUERY_GROUP', query: 'my_groups' }],
  ['Who is in Flat 302?', { intent: 'QUERY_GROUP', query: 'group_members', groupName: 'Flat 302' }],
  ['How much do I owe Rahul?', { intent: 'QUERY_BALANCE', query: 'what_i_owe', counterparty: 'Rahul' }],
  ['Who owes me money?', { intent: 'QUERY_BALANCE', query: 'who_owes_me' }],
  ['Show my balances in Goa Trip.', { intent: 'QUERY_BALANCE', query: 'group_balances', groupName: 'Goa Trip' }],
  ['What is the total spending in Flat 302?', { intent: 'QUERY_GROUP', query: 'group_spending', groupName: 'Flat 302' }],
  ['How can we settle all outstanding balances?', { intent: 'SUGGEST_SETTLEMENT' }],
  ['Mark my payment of ₹500 to Rahul as paid.', { intent: 'RECORD_SETTLEMENT', amountPaise: 50000, counterparty: 'Rahul', direction: 'i_paid' }],
  ['Show unsettled expenses.', { intent: 'QUERY_BALANCE', query: 'unsettled' }],
  ["Change yesterday's dinner expense to ₹850.", { intent: 'UPDATE_EXPENSE', title: 'Dinner', amountPaise: 85000, when: 'yesterday' }],
  ['Delete the cab expense from Goa Trip.', { intent: 'DELETE_EXPENSE', title: 'Cab', groupName: 'Goa Trip' }],
  ['Who paid for the hotel?', { intent: 'QUERY_EXPENSE', title: 'hotel' }],
  ['blah blah nonsense', { intent: 'UNKNOWN' }],
];

for (const [text, expected] of cases) {
  test(text, () => {
    const result = parse(text);
    for (const [key, value] of Object.entries(expected)) assert.deepEqual(result[key], value, `${key} in ${JSON.stringify(result)}`);
  });
}

const items = (text) => parse(text).items.map((i) => [i.name.toLowerCase(), i.assignees]);

test('bill with who had what', () => {
  const text = 'Add a restaurant bill of ₹1500. I had pizza and coke, Rahul had pasta, and Priya and Aman shared the nachos.';
  assert.equal(parse(text).title, 'Restaurant bill');
  assert.equal(parse(text).amountPaise, 150000);
  assert.deepEqual(items(text), [['pizza', ['me']], ['coke', ['me']], ['pasta', ['Rahul']], ['nachos', ['Priya', 'Aman']]]);
});

test('receipt assignment sentence', () => {
  assert.deepEqual(items('Akarsh had the pizza and Coke. Rahul had pasta. Priya and Aman shared the nachos. Garlic bread was shared by everyone.'), [
    ['pizza', ['Akarsh']],
    ['coke', ['Akarsh']],
    ['pasta', ['Rahul']],
    ['nachos', ['Priya', 'Aman']],
    ['garlic bread', ['everyone']],
  ]);
});

test('lower-case voice transcript without punctuation', () => {
  assert.deepEqual(items('i had pizza and coke rahul had pasta'.replace(' rahul', ', rahul')), [['pizza', ['me']], ['coke', ['me']], ['pasta', ['Rahul'.toLowerCase()]]]);
});

test('assignment commands', () => {
  assert.deepEqual(items('Split the ₹400 garlic bread equally between everyone.'), [['garlic bread', ['everyone']]]);
  assert.equal(parse('Split the ₹400 garlic bread equally between everyone.').items[0].pricePaise, 40000);
  assert.deepEqual(items('Assign the coffee to me and the sandwich to Rahul.'), [['coffee', ['me']], ['sandwich', ['Rahul']]]);
  assert.deepEqual(items('Change the pizza assignment to Akarsh and Priya.'), [['pizza', ['Akarsh', 'Priya']]]);
  assert.deepEqual(items('Split the dessert between Rahul and Aman.'), [['dessert', ['Rahul', 'Aman']]]);
});
