// Starlight's asides, drawn as HappyUI's callouts: the same <aside>, its title
// and its content, with the kind as data-tone and Starlight's icon dropped.
import type { Element, Root } from 'hast';
import { visit } from 'unist-util-visit';
import type { CalloutTone } from '@happyview/design-system/astro/Callout.astro';

const TONES = new Set<string>(['note', 'tip', 'caution', 'danger'] satisfies CalloutTone[]);

const classes = (node: Element): string[] => {
  const value = node.properties.className;
  return Array.isArray(value) ? value.map(String) : value ? String(value).split(/\s+/) : [];
};

const isTone = (name: string | undefined): name is CalloutTone => name !== undefined && TONES.has(name);

export function rehypeCallouts() {
  return (tree: Root) => {
    visit(tree, 'element', (node) => {
      if (node.tagName !== 'aside') return;
      const tone = classes(node)
        .map((name) => /^starlight-aside--(\w+)$/.exec(name)?.[1])
        .find(Boolean);
      if (!isTone(tone)) return;
      node.properties.className = [...classes(node), 'hv-callout'];
      node.properties.dataTone = tone;
      for (const child of node.children) {
        if (child.type !== 'element') continue;
        if (classes(child).includes('starlight-aside__content')) child.properties.className = [...classes(child), 'hv-callout-body'];
        if (!classes(child).includes('starlight-aside__title')) continue;
        child.properties.className = [...classes(child), 'hv-callout-title'];
        child.children = child.children.filter(
          (part) => !(part.type === 'element' && (part.tagName === 'svg' || classes(part).includes('starlight-aside__icon'))),
        );
      }
    });
  };
}
