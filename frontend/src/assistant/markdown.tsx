import { Fragment, type ReactNode } from 'react';

/**
 * Minimal Markdown for the assistant: paragraphs, `- ` lists, **bold**, `code` and http(s) links.
 * Everything becomes React elements, so nothing is ever interpreted as HTML.
 */

const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g;
const LINK = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/;

function inline(text: string, keyPrefix: string): ReactNode[] {
  return text.split(INLINE).map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={key}>{part.slice(1, -1)}</code>;
    const link = LINK.exec(part);
    if (link) {
      return (
        <a key={key} href={link[2]} target="_blank" rel="noopener noreferrer">
          {link[1]}
        </a>
      );
    }
    return <Fragment key={key}>{part}</Fragment>;
  });
}

function lines(block: string[], keyPrefix: string): ReactNode[] {
  return block.flatMap((line, index) => (index === 0 ? inline(line, `${keyPrefix}-0`) : [<br key={`${keyPrefix}-br${index}`} />, ...inline(line, `${keyPrefix}-${index}`)]));
}

const BULLET = /^\s*[-*]\s+(.*)$/;

export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length > 0) blocks.push(<p key={`p${blocks.length}`}>{lines(paragraph, `p${blocks.length}`)}</p>);
    paragraph = [];
  };
  const flushList = () => {
    if (list.length > 0) {
      const key = `l${blocks.length}`;
      blocks.push(
        <ul key={key}>
          {list.map((item, index) => (
            <li key={`${key}-${index}`}>{inline(item, `${key}-${index}`)}</li>
          ))}
        </ul>,
      );
    }
    list = [];
  };

  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const bullet = BULLET.exec(line);
    if (bullet) {
      flushParagraph();
      list.push(bullet[1]);
    } else if (line.trim() === '') {
      flushParagraph();
      flushList();
    } else {
      flushList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();

  return <div className="gw-assistant__markdown">{blocks}</div>;
}
