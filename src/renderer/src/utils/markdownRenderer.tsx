import React from 'react';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeReact from 'rehype-react';
import { visit } from 'unist-util-visit';

interface MdastNode {
  type: string;
  value?: string;
  children?: MdastNode[];
  position?: {
    start?: { offset?: number };
    end?: { offset?: number };
  };
  data?: {
    hName?: string;
    hProperties?: Record<string, unknown>;
  };
}

const INLINE_WRAPPER_TYPES = new Set(['strong', 'emphasis', 'delete', 'inlineCode', 'link']);

function remarkWithSourceOffsets() {
  return (tree: MdastNode) => {
    visit(tree as never, (node: MdastNode, index: number | undefined, parent: MdastNode | undefined) => {
      const start = node.position?.start?.offset;
      const end = node.position?.end?.offset;
      if (typeof start !== 'number' || typeof end !== 'number') return;

      if (INLINE_WRAPPER_TYPES.has(node.type)) {
        node.data = {
          ...node.data,
          hProperties: {
            ...(node.data?.hProperties ?? {}),
            'data-md-start': start,
            'data-md-end': end
          }
        };
        return;
      }

      if (node.type === 'text' && parent && typeof index === 'number' && parent.type !== 'mdOffsetText') {
        parent.children![index] = {
          type: 'mdOffsetText',
          data: {
            hName: 'span',
            hProperties: {
              'data-md-start': start,
              'data-md-end': end
            }
          },
          children: [node]
        };
      }
    });
  };
}

export interface CardMarkdownRenderOptions {
  highlightedAnchorId: string | null;
  onAnchorClick?: (anchorId: string, event: React.MouseEvent) => void;
  onAnchorHover?: (anchorId: string | null) => void;
}

export function renderReadonlyCardMarkdown(
  markdown: string,
  options: CardMarkdownRenderOptions
): React.ReactNode {
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkWithSourceOffsets)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeReact, {
      Fragment,
      jsx: jsx as never,
      jsxs: jsxs as never,
      components: {
        mark: (props: React.HTMLAttributes<HTMLElement> & { 'data-anchor'?: string }) => {
          const anchorId = props['data-anchor'];
          if (!anchorId) {
            return <mark {...props} />;
          }
          const isHighlighted = options.highlightedAnchorId === anchorId;
          return (
            <mark
              {...props}
              className={`card-anchor-mark ${isHighlighted ? 'is-active' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                options.onAnchorClick?.(anchorId, e);
              }}
              onMouseEnter={() => options.onAnchorHover?.(anchorId)}
              onMouseLeave={() => options.onAnchorHover?.(null)}
            />
          );
        },
        a: (props: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
          <a
            {...props}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => {
              e.stopPropagation();
            }}
          />
        )
      }
    });

  const file = processor.processSync(markdown || '');
  return file.result as React.ReactNode;
}
