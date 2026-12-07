export const linkPreviewLabels = Object.freeze({
  preview: 'Предпросмотр ссылки',
  copy: 'Копировать ссылку',
  copied: 'Ссылка скопирована',
  copyError: 'Не удалось скопировать ссылку',
});
export type LinkPreviewLabels = { -readonly [K in keyof typeof linkPreviewLabels]: string };
export interface LinkProps {
  href: string;
  target?: string | undefined;
  rel?: string | undefined;
  variant?: 'accent' | 'neutral' | undefined;
  underline?: 'always' | 'hover' | undefined;
  underlineStyle?: 'solid' | 'dashed' | undefined;
  external?: boolean | undefined;
  preview?: boolean | undefined;
  previewLabels?: Partial<LinkPreviewLabels> | undefined;
}
/** Explicit opener cannot defeat the new-tab isolation contract. */
export function resolveLinkRel(target?: string, rel?: string): string | undefined {
  if(target?.toLowerCase() !== '_blank') return rel;
  const tokens=(rel?.trim().split(/\s+/).filter(Boolean)??[]).filter(token=>token.toLowerCase()!=='opener');
  if(!tokens.some(token=>token.toLowerCase()==='noopener'))tokens.push('noopener');
  return tokens.join(' ');
}
/** Only network URLs are eligible for preview. No fetch or metadata lookup is performed. */
export function resolveLinkPreviewAddress(href: string, baseURI: string): string {
  if(!href.trim())return '';
  try{const url=new URL(href,baseURI);return url.protocol==='https:'||url.protocol==='http:'?url.href:'';}catch{return '';}
}
