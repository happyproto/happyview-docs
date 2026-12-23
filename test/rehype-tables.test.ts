import { expect, test } from 'bun:test';
import type { Element, Root } from 'hast';
import { rehypeTables } from '../src/lib/rehype-tables';

const el = (tagName: string, children: Element['children'] = []): Element => ({ type: 'element', tagName, properties: {}, children });
const cell = (tagName: 'th' | 'td', value: string) => el(tagName, [{ type: 'text', value }]);

test('a table with two or more columns stacks in its wrap, with roles and labels', () => {
  const table = el('table', [
    el('thead', [el('tr', [cell('th', 'Variable'), cell('th', 'Default')])]),
    el('tbody', [el('tr', [cell('td', 'PORT'), cell('td', '3000')])]),
  ]);
  const tree: Root = { type: 'root', children: [el('h2', [{ type: 'text', value: 'Server' }]), table] };
  rehypeTables()(tree);

  const wrap = tree.children[1] as Element;
  expect(wrap.properties).toMatchObject({ className: ['table-scroll', 'hv-table-wrap'], role: 'region', ariaLabel: 'Table: Server' });
  expect(table.properties).toMatchObject({ className: ['hv-table', 'hv-table--stack-container'], role: 'table' });
  const [thead, tbody] = table.children as Element[];
  expect((thead!.children[0] as Element).children.map((c) => (c as Element).properties.role)).toEqual(['columnheader', 'columnheader']);
  const row = tbody!.children[0] as Element;
  expect(row.properties.role).toBe('row');
  expect(row.children.map((c) => (c as Element).properties.dataLabel)).toEqual(['Variable', 'Default']);
});

test('a one-column table stays a plain table', () => {
  const table = el('table', [el('thead', [el('tr', [cell('th', 'Name')])]), el('tbody', [el('tr', [cell('td', 'a')])])]);
  rehypeTables()({ type: 'root', children: [table] });
  expect(table.properties).toEqual({ className: ['hv-table'] });
});
