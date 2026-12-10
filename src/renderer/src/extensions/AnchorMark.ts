import {
  Mark,
  mergeAttributes,
  type JSONContent,
  type MarkdownLexerConfiguration,
  type MarkdownParseHelpers,
  type MarkdownRendererHelpers,
  type MarkdownToken
} from '@tiptap/core';

export interface AnchorMarkAttributes {
  anchorId: string | null;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    anchorMark: {
      setAnchorMark: (anchorId: string) => ReturnType;
      unsetAnchorMark: () => ReturnType;
    };
  }
}

export const AnchorMark = Mark.create({
  name: 'anchorMark',
  priority: 90,
  inclusive: false,
  excludes: '',

  addAttributes() {
    return {
      anchorId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-anchor'),
        renderHTML: (attributes) => {
          if (!attributes.anchorId) return {};
          return { 'data-anchor': attributes.anchorId };
        }
      }
    };
  },

  parseHTML() {
    return [
      {
        tag: 'mark[data-anchor]',
        getAttrs: (node) => {
          if (typeof node === 'string') return false;
          const id = node.getAttribute('data-anchor');
          return id ? { anchorId: id } : false;
        }
      }
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'mark',
      mergeAttributes(HTMLAttributes, {
        class: 'editor-anchor-mark'
      }),
      0
    ];
  },

  markdownTokenName: 'anchorMark',

  markdownTokenizer: {
    name: 'anchorMark',
    level: 'inline' as const,
    start: '<mark',
    tokenize(src: string, _tokens: MarkdownToken[], lexer: MarkdownLexerConfiguration) {
      const match = src.match(/^<mark\b[^>]*data-anchor=["']([^"']+)["'][^>]*>([\s\S]*?)<\/mark>/i);
      if (!match) return undefined;
      return {
        type: 'anchorMark',
        raw: match[0],
        anchorId: match[1],
        tokens: lexer.inlineTokens(match[2])
      };
    }
  },

  parseMarkdown(token: MarkdownToken, helpers: MarkdownParseHelpers) {
    const anchorId =
      typeof (token as { anchorId?: unknown }).anchorId === 'string'
        ? (token as { anchorId: string }).anchorId
        : null;
    return helpers.applyMark('anchorMark', helpers.parseInline(token.tokens ?? []), {
      anchorId
    });
  },

  renderMarkdown(node: JSONContent, helpers: MarkdownRendererHelpers) {
    const inner = helpers.renderChildren(node);
    const anchorId = node.attrs?.anchorId as string | undefined;
    if (!anchorId) return inner;
    return `<mark data-anchor="${anchorId}">${inner}</mark>`;
  },

  addCommands() {
    return {
      setAnchorMark:
        (anchorId: string) =>
        ({ commands }) => {
          return commands.setMark(this.name, { anchorId });
        },
      unsetAnchorMark:
        () =>
        ({ commands }) => {
          return commands.unsetMark(this.name);
        }
    };
  }
});
